// node test/drops.test.mjs — caixas: todo efeito deve causar algum impacto (evita "caixa não fez nada").
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), clear: () => store.clear() };
globalThis.sessionStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {}, clear: () => {} };

const { Battle } = await import('../js/engine/battle.js');
const { normalize, runEffects } = await import('../js/engine/effects.js');

const S = (name, cost, type, mult, effects = [], extra = {}) => ({ name, cost, type, mult, hits: 1, critBonus: 0, critMult: 1, effects, ...extra });
const F = (id, name, hp, atk, skills, o = {}) => ({ id, name, rarity: 'normal', role: 'Lutador', types: ['Neutro'], image: '', hp, maxHp: hp, atk, crit: 0, eva: o?.eva ?? 0, skills });

const GOOD = [
    { type: 'stat_mod', stat: 'atk', val: 8, duration: 8, target: 'self' },
    { type: 'stat_mod', stat: 'crit', val: 25, duration: 8, target: 'self' },
    { type: 'stat_mod', stat: 'eva', val: 15, duration: 8, target: 'self' },
    { type: 'heal', val: 14, target: 'self' },
    { type: 'heal_team', val: 3, target: 'self' },
    { type: 'cleanse', target: 'self' },
    { type: 'energy_gain', val: 22, target: 'self' },
    { type: 'haste', duration: 8, target: 'self' },
    { type: 'shield', duration: 8, target: 'self' },
    { type: 'guard', duration: 6, value: 0.5, target: 'self' },
    { type: 'counter', duration: 5, value: 10, target: 'self' },
    { type: 'focus', duration: 5, target: 'self' },
    { type: 'efficiency', duration: 8, value: 25, target: 'self' },
    { type: 'crit_resist', duration: 8, value: 50, target: 'self' },
    { type: 'regen', value: 3, every: 1, duration: 8, target: 'self' },
    { type: 'dispel', target: 'enemy' },
    { type: 'summon', target: 'self', mode: 'assist', name: 'Boneco de Sucata', icon: '🪆', atkPercent: 45, duration: 8, attacks: 3 },
];
const BAD = [
    { type: 'status_set', status: 'stunned', val: true, duration: 2, target: 'enemy' },
    { type: 'status_set', status: 'vulnerable', val: true, duration: 8, target: 'enemy' },
    { type: 'status_set', status: 'cursed', val: true, duration: 8, target: 'enemy' },
    { type: 'weak', value: 5, duration: 8, target: 'enemy' },
    { type: 'frostbite', value: 5, target: 'enemy' },
    { type: 'incuravel', duration: 8, target: 'enemy' },
    { type: 'toxic', value: 3, duration: 6, target: 'enemy' },
    { type: 'flames', value: 3, every: 1, duration: 5, target: 'enemy' },
    { type: 'bleed', value: 2, every: 1, duration: 6, selfPct: 15, target: 'enemy' },
    { type: 'shock', duration: 5, every: 2, target: 'enemy' },
    { type: 'steal_energy', value: 25, target: 'enemy' },
    { type: 'drain', atkPercent: 40, percent: 55, target: 'enemy' },
    { type: 'nobuffs', duration: 8, target: 'enemy' },
    { type: 'noswitch', duration: 5, target: 'enemy' },
    { type: 'energylock', duration: 4, target: 'enemy' },
    { type: 'freeze_total', val: true, duration: 1, target: 'enemy' },
];

function snapshot(P, Foe) {
    return JSON.stringify({
        ahp: P.fighter.hp, bhp: Foe.fighter.hp, aen: P.energy, ben: Foe.energy,
        amods: P.mods.map(m => m.key || m.tag).sort(), bmods: Foe.mods.map(m => m.key || m.tag).sort(),
        atoxic: !!P.fighter.toxic, btoxic: !!Foe.fighter.toxic,
        asummon: (P.summons || []).length,
    });
}

function makeBattle() {
    const b = new Battle([F('A', 'A', 100, 10, [S('n', 10, 'dmg', 0)], { eva: 10 })], [F('B', 'B', 100, 10, [S('n', 10, 'dmg', 0)], { eva: 10 })], { seed: 1 });
    const P = b.player('a'), Foe = b.player('b');
    P.energy = 50; Foe.energy = 50; // room for energy gain/steal
    P.fighter.hp = 60; Foe.fighter.hp = 60; // room for heal/drain
    // give contexts for situational effects
    P.mods.push({ key: 'curse', tag: 'debuff', owner: P.active, stats: {}, mult: {}, flags: [], data: {}, left: 5000, total: 5000, expired: false, tick() {}, team: false }); // cleanse target
    Foe.mods.push({ key: 'haste', tag: 'buff', owner: Foe.active, stats: {}, mult: {}, flags: [], data: {}, left: 5000, total: 5000, expired: false, tick() {}, team: false }); // dispel target
    return { b, P, Foe };
}

const test = (name, fn) => { fn(); console.log('ok - ' + name); };

test('cada efeito GOOD de caixa causa impacto no cenário apropriado', () => {
    for (const raw of GOOD) {
        const { b, P, Foe } = makeBattle();
        const before = snapshot(P, Foe);
        const norm = normalize(raw);
        runEffects(b, P, Foe, [norm]);
        const after = snapshot(P, Foe);
        assert.notEqual(after, before, `efeito GOOD sem impacto: ${raw.type}`);
    }
});

test('cada efeito BAD de caixa causa impacto no cenário apropriado', () => {
    for (const raw of BAD) {
        const { b, P, Foe } = makeBattle();
        const before = snapshot(P, Foe);
        const norm = normalize(raw);
        runEffects(b, P, Foe, [norm]);
        const after = snapshot(P, Foe);
        assert.notEqual(after, before, `efeito BAD sem impacto: ${raw.type}`);
    }
});

test('claimDrop nunca resulta em no-op em cenários comuns', () => {
    for (let seed = 1; seed <= 30; seed++) {
        const b = new Battle([F('A', 'A', 100, 10, [S('n', 10, 'dmg', 0)])], [F('B', 'B', 100, 10, [S('n', 10, 'dmg', 0)])], { seed });
        const P = b.player('a'), Foe = b.player('b');
        P.energy = 100; P.fighter.hp = P.fighter.maxHp; // worst case for energy/heal
        Foe.energy = 100; Foe.fighter.hp = Foe.fighter.maxHp;
        const before = snapshot(P, Foe);
        b.spawnDrop('a', 'box');
        const id = b.drops[0].id;
        b.claimDrop('a', id);
        const after = snapshot(P, Foe);
        assert.equal(b.drops.length, 0, 'drop consumido');
        assert.notEqual(after, before, `caixa sem efeito no seed ${seed}`);
    }
});
