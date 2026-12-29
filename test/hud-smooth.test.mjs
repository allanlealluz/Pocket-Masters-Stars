// node test/hud-smooth.test.mjs — HUD atualiza no lugar (sem recriar o DOM a cada tique).
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

const html = `<!doctype html><html><body>
    <div id="stage"></div><div id="hud-me"></div><div id="hud-foe"></div>
</body></html>`;
const dom = new JSDOM(html, { url: 'http://localhost/pages/luta.html', pretendToBeVisual: true });
const { window } = dom;
Object.assign(globalThis, { window, document: window.document, localStorage: window.localStorage, sessionStorage: window.sessionStorage });
window.Element.prototype.animate = () => ({ cancel() {}, set onfinish(f) {} });
globalThis.alert = () => {};
sessionStorage.setItem('myPocketTeam', JSON.stringify([1, 2, 3].map(i => ({ name: `Alfa${i}`, hp: 100, maxHp: 100 }))));

const { state } = await import('../js/game/state.js');
const { renderHud } = await import('../js/ui/ui-hud.js');
const { resetWound, trackWounds } = await import('../js/ui/ui-wound.js');

const skill = (name, cost, extra = {}) => ({ name, cost, type: 'dmg', mult: 1, hits: 1, critBonus: 0, critMult: 1, effects: [], ...extra });
const fighter = () => ({ name: 'Alfa', hp: 100, maxHp: 100, atk: 10, crit: 5, eva: 5, role: 'Lutador', types: ['Fogo'], image: '', skills: [skill('Golpe', 40), skill('Roxa', 60, { channel: true })] });
const side = () => ({
    team: [fighter()], activeIdx: 0, energy: 10, status: {}, buffs: {}, switchCd: 0,
    mult: { atk: 1, crit: 1, eva: 1, cost: 1 }, mods: [], aux: { name: 'Reator', icon: '⚡', desc: 'teste', charge: 20, active: false }
});
const draw = () => { trackWounds(); renderHud('hud-me', 'p1', true); renderHud('hud-foe', 'p2', false); };
const t = (name, fn) => { fn(); console.log('ok -', name); };

Object.assign(state, { running: true, time: 0, logs: [], cues: [], boxes: [], p1: side(), p2: side() });
resetWound();
draw();

t('barra de energia: mesmo nó e largura acompanha a energia', () => {
    const bar = document.querySelector('#hud-me .energy');
    const fill = bar.querySelector('.e-fill');
    const mark = bar.querySelector('.e-mark');
    assert.equal(bar.parentElement.id, 'hud-me', 'barra é filha direta do HUD');
    assert.equal(bar.querySelector('.energy'), null, 'sem wrapper .energy duplicado');
    state.p1.energy = 25; draw();
    assert.equal(document.querySelector('#hud-me .energy'), bar, 'nó da barra preservado');
    assert.equal(bar.querySelector('.energy'), null, 'sem wrapper duplicado após atualizar');
    assert.equal(bar.querySelector('.e-fill'), fill, 'nó do preenchimento preservado');
    assert.equal(fill.style.width, '25%');
    assert.equal(fill.style.transition, '', 'gasto não deixa transição inline presa');
    assert.equal(mark.classList.contains('ok'), false);
    state.p1.energy = 45; draw();
    assert.equal(bar.querySelector('.e-fill'), fill);
    assert.equal(fill.style.width, '45%');
    assert.equal(mark.classList.contains('ok'), true, 'marcador 1 acende ao passar o custo');
    assert.equal(bar.querySelectorAll('.e-mark')[1].classList.contains('ok'), false);
    state.p1.energy = 15; draw();
    assert.equal(bar.querySelector('.e-fill'), fill, 'gasto também preserva o nó');
    assert.equal(fill.style.width, '15%');
    assert.equal(mark.classList.contains('ok'), false, 'marcador apaga ao gastar');
    assert.equal(fill.style.transition, '', 'transição inline limpa depois do gasto');
});

t('skills: botão preservado durante mudanças de energia (toque não perde o nó)', () => {
    const btn = document.querySelector('#hud-me .skill');
    const skillsRoot = document.querySelector('#hud-me .skills');
    state.p1.energy = 70; draw();
    assert.equal(document.querySelector('#hud-me .skills'), skillsRoot);
    assert.equal(document.querySelector('#hud-me .skill'), btn, 'botão não é recriado');
    assert.equal(btn.classList.contains('ready'), true);
    state.p1.energy = 5; draw();
    assert.equal(document.querySelector('#hud-me .skill'), btn);
    assert.equal(btn.classList.contains('ready'), false);
    assert.match(btn.getAttribute('style'), /--fill:\s*12\.5%/);
});

t('conjuração: progresso roxo e barra da skill animam no mesmo nó', () => {
    state.p1.energy = 40;
    state.p1.status.channel = { idx: 1, name: 'Roxa', from: 40, target: 100, prog: 10 };
    draw();
    const cast = document.querySelector('#hud-me .e-cast');
    const castSkill = document.querySelectorAll('#hud-me .skill')[1];
    const prog = castSkill.querySelector('.s-prog i');
    assert.ok(cast, 'trecho de conjuração criado');
    assert.ok(prog, 'progresso da skill criado');
    assert.equal(cast.style.width, '6%');
    assert.equal(prog.style.width, '10%');
    state.p1.status.channel.prog = 60; draw();
    assert.equal(document.querySelector('#hud-me .e-cast'), cast, 'cast preservado');
    assert.equal(document.querySelectorAll('#hud-me .skill')[1], castSkill, 'botão em conjuração preservado');
    assert.equal(castSkill.querySelector('.s-prog i'), prog, 'barra de progresso preservada');
    assert.equal(cast.style.width, '36%');
    assert.equal(prog.style.width, '60%');
    state.p1.status.channel = null; draw();
    assert.equal(document.querySelector('#hud-me .e-cast'), null, 'conjuração some ao terminar');
});

t('vida: largura e ferida atualizam no mesmo nó', () => {
    state.p1.energy = 40; draw();
    const track = document.querySelector('#hud-me .hp-track');
    const fill = track.querySelector('.hp-fill');
    state.p1.team[0].hp = 55; draw();
    assert.equal(document.querySelector('#hud-me .hp-track'), track);
    assert.equal(track.querySelector('.hp-fill'), fill);
    assert.equal(parseFloat(fill.style.width).toFixed(2), '55.00');
    state.logs.unshift({ t: '[0:05]', m: '🩸 Alfa sofreu FERIDA: -25 de vida máxima (total 20%)!', c: '#f00', ts: Date.now() });
    state.p1.team[0].maxHp = 80; state.p1.team[0].hp = 40;
    trackWounds(); draw();
    assert.equal(document.querySelector('#hud-me .hp-track'), track);
    assert.equal(track.querySelector('.hp-fill'), fill);
    assert.equal(fill.style.width, '40%');
    assert.equal(track.querySelector('.hp-wound').style.left, '80%');
});

t('auxiliar: barra de carga atualiza no mesmo nó', () => {
    const aux = document.querySelector('#hud-me .aux');
    const bar = aux.querySelector('.aux-bar i');
    state.p1.aux.charge = 63.5; draw();
    assert.equal(document.querySelector('#hud-me .aux'), aux);
    assert.equal(aux.querySelector('.aux-bar i'), bar);
    assert.equal(bar.style.width, '63.5%');
    assert.match(aux.textContent, /63%/);
    state.p1.aux.charge = 100; draw();
    assert.equal(document.querySelector('#hud-me .aux'), aux);
    assert.equal(aux.classList.contains('ready'), true);
    assert.equal(aux.getAttribute('onpointerdown'), "useAux('p1')");
});

t('roster: imagem do time é preservada quando HP/atributos mudam', () => {
    const img0 = document.querySelector('#hud-me .team-roster img');
    assert.ok(img0, 'ícone do roster existe');
    state.p1.team[0].image = 'img/aither_pixelart.png';
    state.p1.buffs.atk = 8;
    draw();
    const img = document.querySelector('#hud-me .team-roster img');
    assert.equal(img, img0, 'trocar a imagem reutiliza o mesmo nó');
    assert.equal(img.getAttribute('src'), 'img/aither_pixelart.png');
    state.p1.team[0].hp = 33;
    draw();
    assert.equal(document.querySelector('#hud-me .team-roster img'), img, 'HP/atributos não recriam a imagem');
    assert.match(img.getAttribute('title'), /33\/\d+ HP/);
    assert.match(document.querySelector('#hud-me .hud-stats').textContent, /18/);

    state.p1.team.push({ ...state.p1.team[0], name: 'Beta', hp: 50, maxHp: 100, image: 'img/allmight_pixelart.png' });
    draw();   // adicionar alguém ao time muda a quantidade de slots: remonta o roster uma vez
    const two = document.querySelectorAll('#hud-me .team-roster img');
    assert.equal(two.length, 2);
    state.p1.activeIdx = 1;
    draw();
    assert.equal(document.querySelectorAll('#hud-me .team-roster img')[0], two[0], 'troca de ativo preserva os ícones');
    assert.equal(two[1].classList.contains('active'), true);
    assert.equal(two[1].hasAttribute('onpointerdown'), false, 'quem está em campo não tem handler de troca');
    assert.equal(two[0].hasAttribute('onpointerdown'), true, 'reserva continua clicável para trocar');
});

console.log('\nhud-smooth: tudo ok');
process.exit(0);
