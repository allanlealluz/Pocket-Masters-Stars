// node test/frostbite.test.mjs — Gelo (frostbite): -ESQ fixo (teto 50% base), acumula, permanente, NÃO bloqueia cura.
// Também cobre Incurável: debuff próprio que bloqueia cura.
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), clear: () => store.clear() };
globalThis.sessionStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {}, clear: () => {} };

const { Battle } = await import('../js/engine/battle.js');

const S = (name, cost, type, mult, effects = [], extra = {}) => ({ name, cost, type, mult, hits: 1, critBonus: 0, critMult: 1, effects, ...extra });
const F = (id, name, hp, atk, skills, o = {}) => ({ id, name, rarity: 'normal', role: 'Lutador', types: ['Neutro'], image: '', hp, maxHp: hp, atk, crit: 0, eva: o?.eva ?? 0, skills });
const FROST = (value) => S('Gelo', 10, 'buff', 0, [{ type: 'frostbite', target: 'enemy', value }]);
const INCUR = (duration = 5) => S('Incuravel', 10, 'buff', 0, [{ type: 'incuravel', target: 'enemy', duration }]);
const HEAL = () => S('Cura', 10, 'heal', 0.5, [{ type: 'heal', target: 'self', value: 20 }]);

const test = (name, fn) => { fn(); console.log('ok - ' + name); };

test('frostbite: reduz ESQ, acumula e respeita teto 50% da base', () => {
    const b = new Battle([F('A', 'A', 100, 10, [HEAL()], { eva: 20 })], [F('B', 'B', 100, 10, [FROST(4)])], { seed: 1 });
    b.player('b').energy = 100; b.useSkill('b', 0);
    assert.equal(b.player('a').stat('eva'), 16);
    b.player('b').energy = 100; b.useSkill('b', 0);
    assert.equal(b.player('a').stat('eva'), 12, 'acumulou');
    b.player('b').energy = 100; b.useSkill('b', 0); // +4 => 12 total, cap 10
    assert.equal(b.player('a').stat('eva'), 10, 'nao passa de 50% da base');
    b.player('b').energy = 100; b.useSkill('b', 0);
    assert.equal(b.player('a').stat('eva'), 10, 'cap mantido');
});

test('frostbite: permanente e NAO bloqueia cura', () => {
    const b = new Battle([F('A', 'A', 100, 10, [HEAL()], { eva: 20 })], [F('B', 'B', 100, 10, [FROST(5)])], { seed: 1 });
    b.player('b').energy = 100; b.useSkill('b', 0);
    const mod = b.player('a').mods.find(m => m.key === 'frostbite');
    assert.ok(mod);
    assert.equal(mod.left, Infinity, 'sem duracao');
    assert.ok(!((mod.flags || []).includes('noHeal')), 'nao bloqueia cura');
    b.player('a').fighter.hp = 50;
    b.player('a').energy = 100; b.useSkill('a', 0);
    assert.ok(b.player('a').fighter.hp > 50, 'cura funciona');
});

test('incuravel: debuff proprio que bloqueia cura por duracao', () => {
    const b = new Battle([F('A', 'A', 100, 10, [HEAL()], { eva: 0 })], [F('B', 'B', 100, 10, [INCUR(5)])], { seed: 1 });
    b.player('b').energy = 100; b.useSkill('b', 0);
    const mod = b.player('a').mods.find(m => m.key === 'incuravel');
    assert.ok(mod);
    assert.equal(mod.tag, 'debuff');
    assert.ok((mod.flags || []).includes('noHeal'));
    b.player('a').fighter.hp = 50;
    b.player('a').energy = 100; b.useSkill('a', 0);
    assert.equal(b.player('a').fighter.hp, 50, 'cura bloqueada');
    b.tick(6000);
    b.player('a').fighter.hp = 50;
    b.player('a').energy = 100; b.useSkill('a', 0);
    assert.ok(b.player('a').fighter.hp > 50, 'cura volta apos durar');
});
