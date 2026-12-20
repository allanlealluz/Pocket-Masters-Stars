// node test/limbo.test.mjs — LIMBO do Nidere: o lutador sai do jogo por um tempo.
// Não pode ser selecionado, atacado, curado nem receber efeitos, e não regenera energia.
// Enquanto está lá dentro, sofre um dano fixo pequeno por pulso (padrão 1 a cada 1s).
import assert from 'node:assert/strict';
import { Battle } from '../js/engine/battle.js';
import { normalize, runEffects } from '../js/engine/effects.js';
import { describeEffect } from '../js/engine/describe.js';

const S = (name, cost, type, mult, hits, effects = [], extra = {}) =>
    ({ name, cost, type, mult, hits, critBonus: 0, critMult: 1, effects, ...extra });
const F = (id, name, hp, atk, skills, o = {}) => ({
    id, name, rarity: 'normal', role: 'Lutador', types: ['Neutro'], image: '', hp, maxHp: hp, atk, crit: 0, eva: 0, skills, ...o
});
const t = (name, fn) => { fn(); console.log('ok -', name); };
const collect = (b) => { const list = []; b.on(e => list.push(e)); return list; };
const fill = (b, side) => { b.player(side).energy = 100; };
const LIMBO = [S('Limbo', 10, 'buff', 0, 0, [{ type: 'limbo', target: 'enemy', duration: 5 }])];

t('limbo: a frente sai, a reserva assume e a marca fica no lutador certo', () => {
    const a = F('a', 'Nidere', 100, 10, LIMBO);
    const front = F('e1', 'Frente', 60, 10, []);
    const bench = F('e2', 'Reserva', 60, 10, []);
    const b = new Battle([a], [front, bench]);
    const ev = collect(b);
    fill(b, 'a');
    b.useSkill('a', 0);
    const Q = b.player('b');
    assert.equal(Q.active, 1, 'a reserva entrou no lugar');
    assert.ok(Q.isInLimbo(Q.team[0]), 'quem saiu ficou marcado');
    assert.equal(Q.isInLimbo(Q.team[1]), false, 'quem entrou não foi marcado');
    assert.ok(ev.some(e => e.type === 'limbo'), 'evento próprio do limbo');
    assert.ok(ev.some(e => e.type === 'switch' && e.limbo === true), 'troca forçada sinalizada');
});

t('limbo: não pode ser selecionado, atacado, curado nem receber efeitos', () => {
    const a = F('a', 'Nidere', 100, 10, LIMBO);
    const front = F('e1', 'Frente', 60, 10, []);
    const bench = F('e2', 'Reserva', 60, 10, []);
    const b = new Battle([a], [front, bench]);
    fill(b, 'a');
    b.useSkill('a', 0);
    const P = b.player('a'), Q = b.player('b');

    assert.equal(b.switchTo('b', 0), false, 'não dá para trazer quem está no limbo');
    assert.equal(b.damageFighter(Q, Q.team[0], 20), 0, 'dano não encosta');
    assert.equal(Q.team[0].hp, Q.team[0].maxHp);
    assert.equal(b.heal(Q, Q.team[0], 20), 0, 'cura não chega');
    assert.equal(Q.team[0].hp, Q.team[0].maxHp);

    Q.active = 0;                                  // olha o lutador marcado como se fosse a frente
    const before = Q.mods.length;
    runEffects(b, P, Q, [normalize({ type: 'shield', target: 'enemy', duration: 5 })]);
    assert.equal(Q.mods.length, before, 'efeito não chega no lutador no limbo');
    assert.equal(Q.regenPerSec(b), 0, 'sem regeneração de energia');
    Q.active = 1;
});

t('limbo: ignora imunidade a atordoamento dos chefes', () => {
    const a = F('a', 'Nidere', 100, 10, LIMBO);
    const boss = F('e1', 'Chefe', 999, 50, [], { boss: true, mechanics: [{ type: 'pulse', every: 9, effects: [] }] });
    const bench = F('e2', 'Reserva', 60, 10, []);
    const b = new Battle([a], [boss, bench]);
    fill(b, 'a');
    b.tick(20);                                    // sincroniza as imunidades do chefe
    assert.ok(b.player('b').has('immune:stunned'), 'o chefe é imune a stun');
    b.useSkill('a', 0);
    assert.equal(b.player('b').active, 1, 'mesmo assim ele vai para o limbo');
    assert.ok(b.player('b').isInLimbo(b.player('b').team[0]));
});

t('limbo: nunca leva o último lutador jogável para fora', () => {
    const a = F('a', 'Nidere', 100, 10, LIMBO);
    const solo = F('e1', 'Solo', 60, 10, []);
    const b = new Battle([a], [solo]);
    const ev = collect(b);
    fill(b, 'a');
    b.useSkill('a', 0);
    assert.equal(b.player('b').active, 0);
    assert.equal(b.player('b').isInLimbo(b.player('b').team[0]), false);
    assert.ok(!ev.some(e => e.type === 'limbo'), 'efeito não é anunciado quando não aplica');
});

t('limbo: expirado, o lutador volta a ser selecionável', () => {
    const a = F('a', 'Nidere', 100, 10, LIMBO);
    const front = F('e1', 'Frente', 60, 10, []);
    const bench = F('e2', 'Reserva', 60, 10, []);
    const b = new Battle([a], [front, bench]);
    fill(b, 'a');
    b.useSkill('a', 0);
    b.tick(5200);
    assert.equal(b.player('b').isInLimbo(b.player('b').team[0]), false);
    assert.equal(b.switchTo('b', 0), true, 'pode voltar para a frente');
});

t('limbo: quem está nele sofre 1 de dano por segundo (padrão) e o resto do time não', () => {
    const a = F('a', 'Nidere', 100, 10, LIMBO);
    const front = F('e1', 'Frente', 60, 10, []);
    const bench = F('e2', 'Reserva', 60, 10, []);
    const b = new Battle([a], [front, bench]);
    fill(b, 'a');
    b.useSkill('a', 0);
    b.tick(2100);
    const Q = b.player('b');
    assert.equal(Q.team[0].hp, 58, '2 pulsos de 1');
    assert.equal(Q.team[1].hp, 60, 'quem assumiu não leva o dano do limbo');
    b.tick(2900);                                       // total 5000 ms: 5 pulsos e a marca expira
    assert.equal(Q.team[0].hp, 55);
    assert.equal(Q.isInLimbo(Q.team[0]), false);
    b.tick(2000);
    assert.equal(Q.team[0].hp, 55, 'fora do limbo não toma mais dano');
});

t('limbo: dano por pulso configurável (ex.: 2 a cada 4s)', () => {
    const skill = [S('Limbo Lento', 10, 'buff', 0, 0, [{ type: 'limbo', target: 'enemy', duration: 9, value: 2, every: 4 }])];
    const a = F('a', 'Nidere', 100, 10, skill);
    const front = F('e1', 'Frente', 60, 10, []);
    const bench = F('e2', 'Reserva', 60, 10, []);
    const b = new Battle([a], [front, bench]);
    fill(b, 'a');
    b.useSkill('a', 0);
    b.tick(3900);
    const Q = b.player('b');
    assert.equal(Q.team[0].hp, 60, 'ainda não deu o primeiro pulso');
    b.tick(4200);                                       // total 8100 ms: pulsos em 4s e 8s
    assert.equal(Q.team[0].hp, 56, '2 de dano a cada 4s');
    b.tick(1000);                                       // 9,1s: expirou sem pulsar de novo em 12s
    assert.equal(Q.team[0].hp, 56);
});

t('limbo: o dano do limbo pode derrubar quem está fora e a marca some', () => {
    const a = F('a', 'Nidere', 100, 10, LIMBO);
    const front = F('e1', 'Frente', 3, 10, []);
    const bench = F('e2', 'Reserva', 60, 10, []);
    const b = new Battle([a], [front, bench]);
    const ev = collect(b);
    fill(b, 'a');
    b.useSkill('a', 0);
    b.tick(3500);
    const Q = b.player('b');
    assert.equal(Q.team[0].alive, false, '3 pulsos de 1 derrubam quem tinha 3 de vida');
    assert.equal(Q.isInLimbo(Q.team[0]), false, 'a marca do limbo sai com a queda');
    assert.ok(ev.some(e => e.type === 'down' && e.name === 'Frente'), 'a queda é anunciada');
    assert.equal(Q.active, 1, 'quem assumiu continua na frente');
    assert.equal(b.winner, null, 'a luta continua');
});

t('limbo normaliza e descreve com o nome certo', () => {
    assert.equal(normalize({ type: 'limbo', duration: 4 }).type, 'limbo');
    assert.match(describeEffect({ type: 'limbo', duration: 5 }), /🌑 LIMBO/);
    assert.match(describeEffect({ type: 'limbo', duration: 5 }), /não pode ser selecionado/);
    assert.match(describeEffect({ type: 'limbo', duration: 5 }), /sofre 1 de dano a cada 1s/);
    assert.match(describeEffect({ type: 'limbo', duration: 4, value: 2, every: 4 }), /sofre 2 de dano a cada 4s/);
});

console.log('limbo ok');
process.exit(0);
