// node test/wild.test.mjs — skill coringa: pool, teto de custo, origem, ordem, determinismo.
import assert from 'node:assert/strict';
import { Battle } from '../js/engine/battle.js';
import { wildPool, wildCap } from '../js/engine/wild.js';
import { describeSkill, skillBadges } from '../js/engine/describe.js';

const sk = (name, cost) => ({ name, cost, type: 'dmg', mult: 0.2, hits: 1, critBonus: 0, critMult: 1, effects: [] });
const wild = (cost, cfg = {}) => ({ name: 'Magia Caótica', cost, type: 'buff', mult: 0, hits: 0, critBonus: 0, critMult: 1, effects: [], wild: { from: 'all', ...cfg } });
const fighter = (name, skills) => ({ id: name, name, rarity: 'normal', level: 1, role: 'Neutro', types: [], hp: 9999, maxHp: 9999, atk: 10, crit: 0, eva: 0, skills });
const mk = (a, b, seed = 1) => new Battle([fighter('A', a)], [fighter('B', b)], { seed });
const names = (pool) => pool.map(x => x.skill.name);
const poolOf = (b) => { const P = b.player('a'); return names(wildPool(b, P, P.fighter.skills[0])); };
const cast = (b) => { b.player('a').energy = 100; return b.useSkill('a', 0); };
const watch = (b) => { const seen = []; b.on(e => { if (e.type === 'skill') seen.push(e); }); return seen; };

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok -', name); };

t('teto de custo: até 70% acima do custo da coringa', () => {
    const b = mk([wild(30), sk('Barata', 10), sk('Media', 50), sk('Cara', 60)], [sk('Inimiga 40', 40), sk('Inimiga 100', 100)]);
    assert.equal(wildCap(b.player('a').fighter.skills[0]), 51);
    assert.deepEqual(poolOf(b), ['Barata', 'Media', 'Inimiga 40']);
});

t('maxCostMult personalizado', () => {
    const b = mk([wild(30, { maxCostMult: 1 }), sk('Igual', 30), sk('Maior', 31)], [sk('X', 100)]);
    assert.deepEqual(poolOf(b), ['Igual']);
});

t('origem: aliados, inimigos ou todos', () => {
    const of = (from) => poolOf(mk([wild(30, { from }), sk('Minha', 20)], [sk('Dele', 20)]));
    assert.deepEqual(of('allies'), ['Minha']);
    assert.deepEqual(of('foes'), ['Dele']);
    assert.deepEqual(of('all'), ['Minha', 'Dele']);
});

t('roxas, de cargas e outras coringas ficam de fora', () => {
    const b = mk([wild(40), { ...sk('Roxa', 20), channel: true }, { ...sk('Carga', 20), chargeRequired: 3 }, wild(40), sk('Normal', 20)], [sk('X', 100)]);
    assert.deepEqual(poolOf(b), ['Normal']);
});

t('paga o custo da coringa e usa a skill sorteada', () => {
    const b = mk([wild(30), sk('Barata', 10)], [sk('X', 100)]);
    const seen = watch(b);
    assert.equal(cast(b), true);
    assert.equal(b.player('a').energy, 70);             // pagou 30 (o custo da coringa), não 10
    assert.equal(seen[0].skill, 'Barata');
    assert.equal(seen[0].wild, 'Magia Caótica');
    assert.equal(seen[0].from, 'A');
    assert.ok(b.player('b').fighter.hp < 9999);          // o dano da skill sorteada acertou o inimigo
});

t('pool vazio: não gasta energia', () => {
    const b = mk([wild(10), sk('Cara', 90)], [sk('X', 100)]);
    b.player('a').energy = 50;
    assert.equal(b.useSkill('a', 0), false);
    assert.equal(b.player('a').energy, 50);
});

t('sem energia para pagar a coringa: não usa', () => {
    const b = mk([wild(30), sk('Barata', 10)], [sk('X', 100)]);
    b.player('a').energy = 29;
    assert.equal(b.useSkill('a', 0), false);
});

t('ordem fixa percorre a lista em sequência', () => {
    const b = mk([wild(50, { order: 'cycle' }), sk('A1', 10), sk('A2', 20)], [sk('B1', 30)]);
    const seen = watch(b);
    for (let i = 0; i < 4; i++) assert.equal(cast(b), true);
    assert.deepEqual(seen.map(e => e.skill), ['A1', 'A2', 'B1', 'A1']);
});

t('aleatória: mesma semente, mesma sequência (e varia de verdade)', () => {
    const run = (seed) => {
        const b = mk([wild(80), sk('A1', 10), sk('A2', 20), sk('A3', 30)], [sk('B1', 40), sk('B2', 50)], seed);
        const seen = watch(b);
        for (let i = 0; i < 12; i++) cast(b);
        return seen.map(e => e.skill);
    };
    assert.deepEqual(run(7), run(7));
    assert.ok(new Set(run(7)).size > 1);
});

t('descrição e selo', () => {
    assert.ok(skillBadges(wild(30))[0].includes('Coringa'));
    assert.ok(describeSkill(wild(30), 10).join(' ').includes('51'));
});

console.log(`\n${n} testes da skill coringa passaram`);
