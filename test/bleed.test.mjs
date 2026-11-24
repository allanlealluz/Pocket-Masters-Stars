// node test/bleed.test.mjs — Sangramento: dano leve por pulso + revés de 20% do dano causado
// por cada ataque, acumulado até o próximo pulso.
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), clear: () => store.clear() };
globalThis.sessionStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {}, clear: () => {} };

const { Battle } = await import('../js/engine/battle.js');
const { describeSkill, skillBadges } = await import('../js/engine/describe.js');

const S = (name, cost, type, mult, effects = [], extra = {}) => ({ name, cost, type, mult, hits: 1, critBonus: 0, critMult: 1, effects, ...extra });
const F = (name, hp, atk, skills) => ({ id: name, name, rarity: 'rare', role: 'lutador', types: ['Terra'], image: '', hp, maxHp: hp, atk, crit: 0, eva: 0, skills });
const BLEED = () => S('Sangrar', 10, 'buff', 0, [{ type: 'bleed', target: 'enemy', duration: 30, every: 1, value: 2, selfPct: 20 }]);
const HIT = () => S('Golpe', 10, 'dmg', 1);
const BUFF = () => S('Escudo', 10, 'buff', 0, [{ type: 'shield', target: 'self', duration: 5 }]);
const CLEANSE = () => S('Purificar', 10, 'buff', 0, [{ type: 'cleanse', target: 'self' }]);

const test = (name, fn) => { fn(); console.log('ok - ' + name); };

function arena() {
    const b = new Battle([F('A', 100, 10, [HIT(), BUFF(), CLEANSE()])], [F('B', 100, 10, [BLEED()])], { seed: 1 });
    b.player('b').energy = 100;
    assert.equal(b.useSkill('b', 0), true, 'sangramento aplicado');
    const strikes = [];
    b.on(e => { if (e.type === 'bleedStrike') strikes.push(e); });
    return { b, strikes, A: b.player('a').fighter, B: b.player('b').fighter };
}
const attack = (b) => { b.player('a').energy = 100; assert.equal(b.useSkill('a', 0), true); };

test('sangramento: 1 ataque = 20% do dano causado no próximo pulso, e só nele', () => {
    const { b, strikes, A, B } = arena();
    attack(b);
    assert.equal(B.hp, 90, 'golpe causou 10');
    b.tick(1000);
    assert.equal(A.hp, 96, 'pulso base 2 + revés 2');
    assert.equal(strikes.length, 1);
    assert.deepEqual([strikes[0].amount, strikes[0].base], [2, 2]);
    b.tick(1000);
    assert.equal(A.hp, 94, 'sem ataque novo, só o pulso base');
    assert.equal(strikes.length, 1, 'revés desarmou');
});

test('sangramento: vários ataques antes do pulso somam 20% cada', () => {
    const { b, strikes, A, B } = arena();
    attack(b); attack(b); attack(b);
    assert.equal(B.hp, 70, '3 golpes de 10');
    b.tick(1000);
    assert.equal(A.hp, 92, 'base 2 + 3 × (20% de 10) = 2 + 6');
    assert.equal(strikes[0].amount, 6);
    attack(b);
    b.tick(1000);
    assert.equal(A.hp, 88, 'novo revés de 2 + base 2');
    assert.equal(strikes[1].amount, 2);
});

test('sangramento: buff/cura não arma; Purificar remove efeito e dívida', () => {
    const { b, strikes, A } = arena();
    b.player('a').energy = 100;
    b.useSkill('a', 1);                                  // buff: não causou dano
    b.tick(1000);
    assert.equal(A.hp, 98, 'só o pulso base');
    assert.equal(strikes.length, 0, 'buff não arma o revés');

    attack(b);                                           // arma 2
    b.player('a').energy = 100;
    b.useSkill('a', 2);                                  // Purificar
    assert.equal(b.player('a').mods.some(m => m.key === 'bleed'), false, 'sangramento saiu');
    b.tick(1000);
    assert.equal(A.hp, 98, 'sem pulso e sem revés');
    assert.equal(strikes.length, 0);
});

test('sangramento: selfPct configurável e descrição/badge', () => {
    const sk = S('Sangrar forte', 10, 'buff', 0, [{ type: 'bleed', target: 'enemy', duration: 5, value: 3, selfPct: 50 }]);
    const desc = describeSkill(sk).find(l => l.includes('SANGRAMENTO'));
    assert.ok(desc.includes('guarda 50% do dano causado a cada ataque'), desc);
    assert.ok(desc.includes('DANO A SI'), desc);
    assert.ok(skillBadges(sk).includes('🩸 Sangramento'));
});

console.log('\nSangramento: tudo ok');
