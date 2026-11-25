// node test/attribute-buff-hud.test.mjs
// Buff de atributo em % (stat_pct) precisa aparecer na HUD com o símbolo do atributo
// e o percentual, e o número exibido precisa ser o atributo efetivo.
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

const html = `<!doctype html><html><body><div id="stage"></div><div id="hud-me"></div><div id="hud-foe"></div></body></html>`;
const dom = new JSDOM(html, { url: 'http://localhost/pages/luta.html', pretendToBeVisual: true });
const { window } = dom;
Object.assign(globalThis, { window, document: window.document, localStorage: window.localStorage, sessionStorage: window.sessionStorage });
window.Element.prototype.animate = () => ({ cancel() {}, set onfinish(f) {} });
globalThis.alert = () => {};
sessionStorage.setItem('myPocketTeam', JSON.stringify([1, 2, 3].map(i => ({ name: `Alfa${i}`, hp: 100, maxHp: 100 }))));

const { Battle } = await import('../js/engine/battle.js');
const { toLegacyState } = await import('../js/game/view-state.js');
const { state } = await import('../js/game/state.js');
const { renderHud } = await import('../js/ui/ui-hud.js');
const { renderStage } = await import('../js/ui/ui-stage.js');

const S = (name, effects = []) => ({ name, cost: 10, type: 'buff', mult: 0, hits: 1, critBonus: 0, critMult: 1, effects });
const F = (name, skills) => ({ id: name, name, rarity: 'rare', role: 'lutador', types: ['Terra'], image: '', hp: 100, maxHp: 100, atk: 10, crit: 0, eva: 0, skills });
const t = (name, fn) => { fn(); console.log('ok -', name); };

function drawBuff(effects) {
    const a = F('Alfa', [S('Buff', effects)]), b = F('Beta', []);
    const battle = new Battle([a], [b], { seed: 1 });
    battle.player('a').energy = 100;
    assert.equal(battle.useSkill('a', 0), true, 'buff ativado');
    const snap = JSON.parse(JSON.stringify(battle.snapshot()));
    const statics = { a: { team: battle.player('a').team }, b: { team: battle.player('b').team } };
    Object.assign(state, toLegacyState(snap, statics));
    renderHud('hud-me', 'p1', true);
    renderStage('p1', 'p2');
    return {
        snap, p: state.p1,
        html: document.getElementById('hud-me').innerHTML,
        badge: document.querySelector('.fighter.me .f-badges').innerHTML
    };
}

t('snapshot e view-state carregam o multiplicador percentual', () => {
    const { snap, p } = drawBuff([{ type: 'stat_pct', stat: 'atk', value: 20, target: 'self', duration: 6 }]);
    assert.equal(snap.a.mult.atk, 1.2, 'motor expõe 1.2 no snapshot');
    assert.equal(p.mult.atk, 1.2, 'view-state repassa o multiplicador');
});

t('HUD mostra o símbolo de ATK, o percentual, a duração e o ATK efetivo', () => {
    const { html } = drawBuff([{ type: 'stat_pct', stat: 'atk', value: 20, target: 'self', duration: 6 }]);
    assert.match(html, /⚔️\+20% <b class="cd">6s<\/b>/, 'selo ⚔️+20% com 6s restantes');
    assert.match(html, /⚔️ <b>12<\/b>/, '10 de ATK × 1,2 = 12 na HUD');
});

t('bônus fixo e percentual aparecem juntos no mesmo selo', () => {
    const { html } = drawBuff([
        { type: 'stat', stat: 'atk', value: 5, target: 'self', duration: 6 },
        { type: 'stat_pct', stat: 'atk', value: 20, target: 'self', duration: 6 }
    ]);
    assert.match(html, /⚔️\+5 \+20%/, 'selo reúne o fixo e o percentual');
    assert.match(html, /⚔️ <b>18<\/b>/, '(10 + 5) × 1,2 = 18');
});

t('percentual negativo aparece em vermelho e reduz o atributo', () => {
    const { html } = drawBuff([{ type: 'stat_pct', stat: 'atk', value: -20, target: 'self', duration: 6 }]);
    assert.match(html, /style="color:#ff5e57">⚔️-20% <b class="cd">6s<\/b><\/span>/, 'nerf percentual em vermelho, com duração');
    assert.match(html, /⚔️ <b>8<\/b>/, '10 × 0,8 = 8');
});

t('o buff também aparece na plaquinha do lutador, com contagem regressiva', () => {
    const { badge } = drawBuff([{ type: 'stat_pct', stat: 'atk', value: 20, target: 'self', duration: 6 }]);
    assert.match(badge, /⚔️ ATAQUE \+20% <b class="cd">6s<\/b>/, 'selo na plaquinha do lutador');
});

t('bônus fixo e percentual aparecem juntos na plaquinha', () => {
    const { badge } = drawBuff([
        { type: 'stat', stat: 'eva', value: 5, target: 'self', duration: 6 },
        { type: 'stat_pct', stat: 'eva', value: 20, target: 'self', duration: 6 }
    ]);
    assert.match(badge, /💨 EVASÃO \+5 \+20% <b class="cd">6s<\/b>/, 'selo único na plaquinha');
});

t('sem multiplicador (state antigo) a HUD segue igual', () => {
    const { snap, p } = drawBuff([]);
    assert.equal(snap.a.mult.atk, 1);
    p.mult = undefined;
    renderHud('hud-me', 'p1', true);
    const html = document.getElementById('hud-me').innerHTML;
    assert.doesNotMatch(html, /⚔️\+/, 'nenhum selo de bônus inventado');
    assert.match(html, /⚔️ <b>10<\/b>/, 'atributo base preservado');
});

console.log('\nBuff de atributo percentual na HUD: tudo ok');
