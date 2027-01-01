// node test/blind.test.mjs — Cegueira: reduz o acerto do time inimigo em 50%.
// Dublê do cálculo de esquiva em strike(): chance de errar = 1 - (1 - eva) * 0,5.
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), clear: () => store.clear() };
globalThis.sessionStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {}, clear: () => {} };

const { Battle } = await import('../js/engine/battle.js');
const { normalize, EFFECTS } = await import('../js/engine/effects.js');
const { describeEffect } = await import('../js/engine/describe.js');

const S = (name, cost, type, mult, effects = [], extra = {}) => ({ name, cost, type, mult, hits: 1, critBonus: 0, critMult: 1, effects, ...extra });
const F = (id, name, hp, atk, skills, o = {}) => ({ id, name, rarity: 'normal', role: 'Lutador', types: ['Neutro'], image: '', hp, maxHp: hp, atk, crit: 0, eva: o?.eva ?? 0, skills });
const BLIND = (duration = 5) => S('Cegueira', 10, 'buff', 0, [{ type: 'blind', target: 'enemy', duration }]);
const HIT = () => S('Golpe', 10, 'dmg', 1);
const FOCUS = () => S('Foco', 10, 'buff', 0, [{ type: 'focus', target: 'self', duration: 5 }]);

const test = (name, fn) => { fn(); console.log('ok - ' + name); };

// Mede a chance de erro usada na rolagem de esquiva do próximo golpe.
function dodgeChanceFor({ eva = 0, blind = false, focus = false } = {}) {
    const A = F('A', 'A', 100, 10, [FOCUS(), HIT()], { eva: 0 });
    const B = F('B', 'B', 100, 10, [BLIND(5)], { eva });
    const b = new Battle([A], [B], { seed: 1 });
    b.player('b').energy = 100; b.useSkill('b', 0);
    if (!blind) b.player('a').removeMods(m => m.key === 'blind');
    if (focus) { b.player('a').energy = 100; b.useSkill('a', 0); }
    let roll = null;
    b.rng.chance = (p) => { if (roll === null) roll = p; return false; };
    b.player('a').energy = 100;
    b.useSkill('a', 1);
    return roll;
}

test('blind: efeito próprio, normalize aceita apelido "cegueira"', () => {
    assert.ok(EFFECTS.blind, 'cegueira registrada');
    const e = normalize({ type: 'cegueira', target: 'enemy', duration: 4 });
    assert.equal(e.type, 'blind');
    const d = describeEffect({ type: 'blind', target: 'enemy' });
    assert.match(d, /CEGUEIRA/);
    assert.match(d, /50%/);
});

test('blind: aplica debuff de equipe com flag blind e duração padrão de 5s', () => {
    const b = new Battle([F('A', 'A', 100, 10, [HIT()]), F('C', 'C', 100, 10, [HIT()])], [F('B', 'B', 100, 10, [S('Ceg', 10, 'buff', 0, [{ type: 'blind', target: 'enemy' }])])], { seed: 1 });
    b.player('b').energy = 100; b.useSkill('b', 0);
    const P = b.player('a');
    const mod = P.mods.find(m => m.key === 'blind');
    assert.ok(mod, 'mod blind aplicado');
    assert.equal(mod.tag, 'debuff');
    assert.ok((mod.flags || []).includes('blind'));
    assert.equal(mod.left, 5000, 'duração padrão 5s');
    assert.equal(P.has('blind'), true);
    // Troca de lutador: o debuff é de equipe, continua valendo.
    for (let i = 0; i < 100 && !b.switchTo('a', 1); i++) b.tick(33);
    assert.equal(P.active, 1, 'trocou para C');
    assert.equal(P.has('blind'), true);
});

test('blind: acerto cai 50% (chance de errar = 1 - (1 - eva) / 2)', () => {
    assert.equal(dodgeChanceFor({ eva: 0, blind: true }), 0.5, 'sem esquiva: erra metade');
    assert.ok(Math.abs(dodgeChanceFor({ eva: 20, blind: true }) - 0.6) < 1e-9, '20% de esquiva + cegueira = 60% de erro');
    assert.equal(dodgeChanceFor({ eva: 0, blind: false }), 0, 'sem cegueira e sem esquiva: nunca erra');
});

test('blind: Foco (acerto garantido) ignora a Cegueira', () => {
    assert.equal(dodgeChanceFor({ eva: 20, blind: true, focus: true }), 0, 'acerto garantido zera a esquiva/erro');
});

test('blind: expira e o acerto volta ao normal', () => {
    const b = new Battle([F('A', 'A', 100, 10, [HIT()])], [F('B', 'B', 100, 10, [BLIND(2)])], { seed: 1 });
    b.player('b').energy = 100; b.useSkill('b', 0);
    assert.equal(b.player('a').has('blind'), true);
    b.tick(2500);
    assert.equal(b.player('a').has('blind'), false, 'debuff expirou');
});
