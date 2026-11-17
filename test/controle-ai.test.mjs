// node test/controle-ai.test.mjs — AI sob controle: o charmeado não fica preso esperando o melhor golpe;
// ele usa habilidades de custo ≤ ao teto (mesmo com uma habilidade 80E no bolso).
import assert from 'node:assert/strict';
import { Battle } from '../js/engine/battle.js';
import { AI } from '../js/engine/ai.js';
import { AI_LEVELS } from '../js/core/ai-levels.js';

const S = (name, cost, type, mult, hits, effects = [], extra = {}) =>
    ({ name, cost, type, mult, hits, critBonus: 0, critMult: 1, effects, ...extra });
const F = (id, name, hp, atk, skills, o = {}) => ({
    id, name, rarity: 'normal', role: 'Lutador', types: ['Neutro'], image: '', hp, maxHp: hp, atk, crit: 0, eva: 0, skills, ...o
});
const fill = (b, side) => { b.player(side).energy = 100; };
const CTRL = (cost = 40, duration = 30) => S('Controle mental', cost, 'debuff', 0, 0, [{ type: 'controle', target: 'enemy', duration, pending: 1 }]);

// inimigo com ult de 80E (bem acima do teto) e um golpe de 30E (abaixo): ele deve usar o de 30E
const a = F('a', 'Pain', 100, 10, [CTRL(40, 30)]);
const e = F('e', 'Brigao', 80, 20, [
    S('Ultimate demolidor', 80, 'dmg', 5, 1),
    S('Golpe simples', 30, 'dmg', 1, 1)
]);

const b = new Battle([a], [e]);
fill(b, 'a'); fill(b, 'b');
b.useSkill('a', 0);          // charmeia
b.tick(1100);                // tranca

const ai = new AI(b, 'b', { seed: 42, level: AI_LEVELS[4] });  // IA Mestre (a mais exigente)
let acted = 0;
b.on(ev => { if (ev.type === 'skill') acted++; });
for (let i = 0; i < 40; i++) ai.update(500);
console.log('habilidades usadas pela IA charmeada em ~20s:', acted);
assert.ok(acted >= 1, 'a IA charmeada usa o golpe de 30E mesmo tendo a Ultimate presa');
console.log('ok - IA sob controle usa habilidade dentro do teto');
