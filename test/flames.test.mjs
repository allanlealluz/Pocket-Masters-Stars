// node test/flames.test.mjs — Chamas: dano contínuo, apaga escudos e impede cura enquanto durar
import assert from 'node:assert/strict';
import { Battle } from '../js/engine/battle.js';

const S = (name, cost, type, mult, hits, effects = [], extra = {}) =>
    ({ name, cost, type, mult, hits, critBonus: 0, critMult: 1, effects, ...extra });
const F = (name, role, type, hp, atk, crit, eva, skills) =>
    ({ id: name, name, rarity: 'normal', level: 1, role, types: [type], image: '', hp, maxHp: hp, atk, crit, eva, skills });
const dummy = (name, skills, o = {}) => F(name, 'X', 'Y', o.hp ?? 100, o.atk ?? 10, 0, 0, skills);
const fill = (b, side) => { b.player(side).energy = 100; };

const b = new Battle(
    [dummy('A', [S('Marca', 0, 'buff', 0, 0, [{ type: 'flames', value: 5, every: 1, duration: 4 }])])],
    [dummy('B', [S('Escudo', 10, 'buff', 0, 0, [{ type: 'shield', target: 'self', duration: 30 }]), S('Cura', 20, 'heal', 0, 0, [{ type: 'heal', value: 30, target: 'self' }])])]
);

// B ergue o escudo primeiro
fill(b, 'b');
b.useSkill('b', 0);
assert.ok(b.player('b').mods.some(m => m.key === 'shield'), 'B deveria ter escudo');

// A aplica as chamas
fill(b, 'a');
b.useSkill('a', 0);
assert.ok(!b.player('b').mods.some(m => m.key === 'shield'), 'chamas deveriam apagar o escudo');

// 2s de chamas: 5 por segundo
b.tick(1000);
b.tick(1000);
assert.equal(b.player('b').fighter.hp, 90, 'dano por pulso');

// chamas impedem cura
fill(b, 'b');
b.useSkill('b', 1);                              // tenta curar-se
assert.equal(b.player('b').fighter.hp, 90, 'não cura com chamas');
assert.ok(b.player('b').has('flames'), 'chamas ainda ativas');

// ainda queimando no 4º segundo
b.tick(1000);
b.tick(1000);                                    // 4s: as chamas acabam
assert.ok(!b.player('b').has('flames'), 'chamas deveriam ter acabado');
fill(b, 'b');
b.useSkill('b', 1);
assert.equal(b.player('b').fighter.hp, 100, 'cura volta ao normal (trava no máximo)');

console.log('\nChamas: dano, escudos apagados e bloqueio de cura ok');
