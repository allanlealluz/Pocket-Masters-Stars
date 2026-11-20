// node test/juice.test.mjs — efeitos visuais da batalha: derivados do snapshot, sem tocar nas regras.
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

const html = `<!doctype html><html><body>
    <button id="fx-link" type="button"></button>
    <div id="screen-arena"><div id="stage"></div></div>
</body></html>`;
const dom = new JSDOM(html, { url: 'http://localhost/pages/luta.html', pretendToBeVisual: true });
const { window } = dom;
Object.assign(globalThis, {
    window, document: window.document,
    localStorage: window.localStorage, sessionStorage: window.sessionStorage
});
window.alert = () => {};

const team = (prefix) => [1, 2, 3].map(i => ({ name: `${prefix}${i}`, hp: 100, maxHp: 100 }));
sessionStorage.setItem('myPocketTeam', JSON.stringify(team('mine')));

const { state } = await import('../js/game/state.js');
const juice = await import('../js/ui/ui-juice.js');

const stage = document.getElementById('stage');
stage.innerHTML = `<div class="fighter me"><div class="f-sprite"><img alt=""></div></div>`
    + `<div class="fighter foe"><div class="f-sprite"><img alt=""></div></div>`;

const t = (name, fn) => { fn(); console.log('ok -', name); };
const q = (s) => stage.querySelectorAll(s);
const fighter = (role) => stage.querySelector(`.fighter.${role}`);
let cueId = 0;
const cue = (o) => ({ id: ++cueId, t: state.time, ...o });

function setup() {
    localStorage.setItem('pocketBattleFx', 'full');
    cueId = 0;
    Object.assign(state, {
        time: 0, cues: [], logs: [], winner: undefined, running: true,
        p1: { team: team('A'), activeIdx: 0, energy: 40 },
        p2: { team: team('B'), activeIdx: 0, energy: 40 }
    });
    juice.resetJuice();
}

t('baseline não cria números quando não houve dano', () => {
    setup();
    juice.renderJuice('p1', 'p2');
    assert.equal(q('.j-pop').length, 0);
    assert.equal(stage.querySelector('#juice-layer'), null, 'camada criada só quando há efeito');
});

t('dano gera número grande, flash/shake e partículas; crítico casa com o aviso', () => {
    state.time = 100;
    state.p2.team[0].hp = 88;
    state.cues.push(cue({ key: 'p2', side: 'b', kind: 'tag', text: '💥 CRÍTICO!', tone: 'bad' }));
    juice.renderJuice('p1', 'p2');
    assert.ok(stage.querySelector('#juice-layer'), 'camada de efeitos criada');
    const crit = [...q('.j-pop.j-crit')].find(e => e.textContent === '-12');
    assert.ok(crit, 'número de dano crítico -12');
    assert.ok([...q('.j-pop.j-status')].some(e => /CRÍTICO/.test(e.textContent)));
    assert.ok(q('.j-flash').length > 0 && q('.j-spark').length > 0);
    assert.ok(fighter('foe').classList.contains('j-shake'));
});

t('golpes repetidos variam posição, ângulo e tempo em vez de copiar o mesmo efeito', () => {
    setup();
    juice.renderJuice('p1', 'p2');
    state.time = 100;
    state.p2.team[0].hp = 90;
    juice.renderJuice('p1', 'p2');
    state.time = 200;
    state.p2.team[0].hp = 75;
    juice.renderJuice('p1', 'p2');
    const pops = [...q('.j-pop.j-dmg')];
    assert.equal(pops.length, 2, 'dois números de dano');
    const v = (el, p) => el.style.getPropertyValue(p);
    for (const prop of ['--j-rise', '--j-tilt', '--j-pop-dur']) {
        assert.ok(v(pops[0], prop), `${prop} preenchido`);
        assert.notEqual(v(pops[0], prop), v(pops[1], prop), `${prop} muda entre golpes`);
    }
    const sparks = [...q('.j-spark')];
    assert.ok(sparks.length >= 4, 'partículas dos dois golpes');
    assert.notEqual(v(sparks[0], '--j-dur'), v(sparks.at(-1), '--j-dur'));
    assert.notEqual(v(sparks[0], '--j-rot'), v(sparks.at(-1), '--j-rot'));
});

t('segundo golpe consecutivo acende o contador de combo do atacante', () => {
    setup();
    juice.renderJuice('p1', 'p2');                 // establish baseline after reset
    state.time = 100;
    state.p2.team[0].hp = 90;
    juice.renderJuice('p1', 'p2');
    state.time = 200;
    state.p2.team[0].hp = 70;
    juice.renderJuice('p1', 'p2');
    const combo = fighter('me').querySelector('.j-combo');
    assert.ok(combo, 'contador de combo no lutador que acertou');
    assert.equal(combo.textContent, 'x2 COMBO!');
});

t('cura gera burst verde; banner de skill gera aura e anel', () => {
    state.time = 300;
    state.p1.team[0].hp = 108;
    state.cues.push(cue({ key: 'p1', side: 'a', kind: 'banner', text: 'Bola de Fogo', tone: 'dmg' }));
    juice.renderJuice('p1', 'p2');
    assert.ok([...q('.j-pop.j-heal')].some(e => e.textContent === '+8'));
    assert.ok(fighter('me').querySelector('img').classList.contains('j-cast'));
    assert.ok(q('.j-ring').length > 0);
});

t('morte aplica fade; troca não é contada como dano', () => {
    state.time = 400;
    state.p2.team[0].hp = 0;
    juice.renderJuice('p1', 'p2');
    assert.ok(fighter('foe').classList.contains('j-faint'));
    const popsBefore = q('.j-pop').length;
    state.time = 500;
    state.p2.activeIdx = 1;
    juice.renderJuice('p1', 'p2');
    assert.equal(q('.j-pop').length, popsBefore, 'troca não gera número');
    assert.ok(!fighter('foe').classList.contains('j-faint'), 'fade limpo na entrada do novo lutador');
});

t('modo reduzido esconde partículas e mantém só o número', () => {
    setup();
    localStorage.setItem('pocketBattleFx', 'reduced');
    juice.resetJuice();
    assert.ok(document.body.classList.contains('j-fx-reduced'));
    assert.equal(document.getElementById('fx-link').textContent, '🔇');
    juice.renderJuice('p1', 'p2');                 // baseline após o reset
    state.time = 100;
    state.p2.team[0].hp = 80;
    juice.renderJuice('p1', 'p2');
    assert.ok([...q('.j-pop')].some(e => e.textContent === '-20'));
    assert.equal(q('.j-spark').length, 0);
    assert.equal(q('.j-flash').length, 0);
});

t('vitória tem flourish; reset limpa os elementos temporários', () => {
    const overlay = document.createElement('div');
    overlay.id = 'result-overlay';
    overlay.innerHTML = '<h1>🏆 VOCÊ VENCEU!</h1>';
    document.body.appendChild(overlay);
    juice.victoryFlourish(overlay, true);
    assert.ok(overlay.querySelector('.j-win-layer'));
    assert.ok(overlay.querySelector('h1').classList.contains('j-win-glow'));
    assert.equal(overlay.querySelectorAll('.j-spark').length, 0, 'sem confete no modo reduzido');
    juice.resetJuice();
    assert.equal(q('.j-pop,.j-flash,.j-ring,.j-spark,.j-combo').length, 0);
});

console.log('juice ok');
process.exit(0);
