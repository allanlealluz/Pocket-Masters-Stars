// node test/wound-bar.test.mjs — a ferida aparece na barra de vida sem mexer nas regras.
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

const html = `<!doctype html><html><body><div id="screen-arena">
    <div id="stage"></div><div id="hud-me"></div><div id="hud-foe"></div>
</div></body></html>`;
const dom = new JSDOM(html, { url: 'http://localhost/pages/luta.html', pretendToBeVisual: true });
const { window } = dom;
Object.assign(globalThis, { window, document: window.document, localStorage: window.localStorage, sessionStorage: window.sessionStorage });
window.Element.prototype.animate = () => ({ cancel() {}, set onfinish(f) {} });   // jsdom sem animate
globalThis.alert = () => {};
sessionStorage.setItem('myPocketTeam', JSON.stringify([1, 2, 3].map(i => ({ name: `Alfa${i}`, hp: 100, maxHp: 100 }))));

const { state } = await import('../js/game/state.js');
const wound = await import('../js/ui/ui-wound.js');
const { renderStage } = await import('../js/ui/ui-stage.js');
const { renderHud } = await import('../js/ui/ui-hud.js');

const fighter = (name, type) => ({ name, hp: 100, maxHp: 100, role: 'Lutador', types: [type], image: '', skills: [{ name: 'Golpe', cost: 10 }] });
const side = (name, type) => ({
    team: [fighter(name, type)], activeIdx: 0, energy: 40, status: {}, buffs: {},
    switchCd: 0, aux: null, summon: null, summons: [], mods: []
});

function setup() {
    Object.assign(state, {
        time: 0, running: true, winner: undefined, cues: [], logs: [],
        p1: side('Alfa', 'Fogo'), p2: side('Beta', 'Agua')
    });
    wound.resetWound();
    draw();
}
const draw = () => { wound.trackWounds(); renderStage('p1', 'p2'); renderHud('hud-me', 'p1', true); };
const t = (name, fn) => { fn(); console.log('ok -', name); };
const plateBar = () => document.querySelector('.fighter.me .f-hp');
const hudBar = () => document.querySelector('#hud-me .hp-track');

t('sem ferida: barra cheia e sem hachura', () => {
    setup();
    assert.equal(plateBar().querySelector('i').style.width, '100%');
    assert.equal(plateBar().classList.contains('wounded'), false);
    assert.equal(hudBar().querySelector('.hp-fill').style.width, '100%');
    assert.equal(hudBar().querySelector('.hp-wound'), null);
});

t('log de ferida corta o teto da barra e desenha as barrinhas', () => {
    setup();
    state.logs.unshift({ t: '[0:05]', m: '🩸 Alfa sofreu FERIDA: -25 de vida máxima (total 20%)!', c: '#f00', ts: Date.now() });
    state.p1.team[0].maxHp = 80; state.p1.team[0].hp = 80;   // motor já aplicou o corte
    draw();

    assert.equal(wound.woundPct('Alfa'), .2);
    assert.equal(plateBar().querySelector('i').style.width, '80%');
    assert.equal(plateBar().classList.contains('wounded'), true);
    assert.equal(plateBar().style.getPropertyValue('--wound'), '20%');
    assert.equal(hudBar().querySelector('.hp-fill').style.width, '80%');
    assert.equal(hudBar().querySelector('.hp-wound').style.left, '80%');
    assert.match(document.querySelector('#hud-me').textContent, /🩸FERIDA -20%/);
    assert.match(hudBar().textContent, /80 \/ 80/, 'números reais continuam os mesmos');
});

t('dano depois da ferida usa o máximo original como referência', () => {
    state.p1.team[0].hp = 40;                                   // 40/80 = metade do máximo ferido
    draw();
    assert.equal(hudBar().querySelector('.hp-fill').style.width, '40%');   // 50% × (1 - 20%)
    assert.match(hudBar().textContent, /40 \/ 80/);
});

t('nova partida limpa a memória visual da ferida', () => {
    wound.resetWound();
    state.logs = [];
    draw();
    assert.equal(hudBar().querySelector('.hp-wound'), null);
    assert.equal(plateBar().classList.contains('wounded'), false);
    assert.equal(hudBar().querySelector('.hp-fill').style.width, '50%');   // volta a ser hp/maxHp normal
});

t('ferida no máximo (50%) também é reconhecida', () => {
    setup();
    state.logs.unshift({ t: '[0:09]', m: '🩸 Alfa já está com a ferida no máximo (50%).', c: '#f00', ts: Date.now() });
    draw();
    assert.equal(wound.woundPct('Alfa'), .5);
    assert.equal(hudBar().querySelector('.hp-wound').style.left, '50%');
});

console.log('wound-bar ok');
process.exit(0);
