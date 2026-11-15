// node test/form.test.mjs — transformação parcial: dano causado/recebido, troca de habilidade com efeitos e pulsos periódicos
import assert from 'node:assert/strict';
import { Battle } from '../js/engine/battle.js';

const S = (name, cost, type, mult, hits, effects = [], extra = {}) =>
    ({ name, cost, type, mult, hits, critBonus: 0, critMult: 1, effects, ...extra });
const F = (name, role, type, hp, atk, crit, eva, skills) =>
    ({ id: name, name, rarity: 'normal', level: 1, role, types: [type], image: '', hp, maxHp: hp, atk, crit, eva, skills });
const dummy = (name, skills, o = {}) => F(name, 'X', 'Y', o.hp ?? 100, o.atk ?? 10, 0, 0, skills);
const fill = (b, side) => { b.player(side).energy = 100; };

// efeito de TRANSFORMAÇÃO PARCIAL como sai do criador de fichas (normalize já embutido nos tickEffects)
const forma = (overrides = {}) => ({
    type: 'transform', target: 'self', duration: 10,
    form: {
        name: 'Lobisomem Desperto',
        mult: { dealt: 1.5, taken: 0.5 }
    },
    tickEveryMs: 1000,
    tickEffects: [{ type: 'damage', target: 'enemy', atkPercent: 100, min: 1 }],
    ...overrides
});

// --- 1) multiplicadores de dano na forma ---
{
    const b = new Battle(
        [dummy('A', [S('Despertar', 0, 'buff', 0, 0, [forma()])])],
        [dummy('B', [S('hit', 10, 'dmg', 1.0, 1)])]
    );
    fill(b, 'a');
    b.useSkill('a', 0);
    const P = b.player('a'), f = P.fighter;
    assert.equal(f.name, 'Lobisomem Desperto');
    assert.equal(P.mult('dealt'), 1.5);
    assert.equal(P.mult('taken'), 0.5);

    fill(b, 'b');
    b.useSkill('b', 0);                       // dano com mult 1.0, crítico 0: 10 * 1 * 1 * 1 * 0.5 = 5
    assert.equal(P.fighter.hp, 95);
}

// --- 2) efeitos periódicos enquanto a forma durar ---
{
    const b = new Battle(
        [dummy('A', [S('Despertar', 0, 'buff', 0, 0, [forma()])])],
        [dummy('B', [])]
    );
    fill(b, 'a');
    b.useSkill('a', 0);
    b.tick(1000);                               // 1 pulso (10 ATK × 1,5 do multiplicador de dano causado)
    b.tick(1000);                               // 2º pulso
    assert.equal(b.player('b').fighter.hp, 70);  // 15 por pulso
}

// --- 3) troca de habilidade durante a forma aplica os efeitos novos ---
{
    const form = {
        type: 'transform', target: 'self', duration: 10,
        form: {
            name: 'Lobisomem Desperto',
            skills: {
                1: S('Garras', 10, 'dmg', .5, 2, [{ type: 'stun', duration: 4 }])
            }
        }
    };
    const b = new Battle(
        [dummy('A', [S('Despertar', 0, 'buff', 0, 0, [form]), S('Velha', 10, 'dmg', .1, 1)])],
        [dummy('B', [])]
    );
    fill(b, 'a');
    b.useSkill('a', 0);
    const slot = b.player('a').fighter.skills[1];
    assert.equal(slot.name, 'Garras');            // o slot 2 foi trocado

    fill(b, 'a');
    b.useSkill('a', 1);                           // usa a nova hab (2 hits com 5 de dano + stun)
    assert.equal(b.player('a').fighter.skills[1].name, 'Garras');
    assert.ok(b.player('b').mods.some(m => m.key === 'stun'));   // o stun veio da hab trocada
}

// --- 4) quando a forma acaba, os bônus e os pulsos somem ---
{
    const b = new Battle(
        [dummy('A', [S('Despertar', 0, 'buff', 0, 0, [forma({ duration: 2 })])])],
        [dummy('B', [])]
    );
    fill(b, 'a');
    b.useSkill('a', 0);
    assert.equal(b.player('a').mult('dealt'), 1.5);
    b.tick(1000);                                // pulso 1 → B perde 15
    assert.equal(b.player('b').fighter.hp, 85);
    b.tick(1000);                                // pulso 2 e fim da forma
    assert.equal(b.player('b').fighter.hp, 70);
    assert.equal(b.player('a').fighter.name, 'A');   // desfeita
    assert.equal(b.player('a').mult('dealt'), 1);
    assert.equal(b.player('a').mult('taken'), 1);
    b.tick(1000);                                // sem mais pulsos depois do fim
    assert.equal(b.player('b').fighter.hp, 70);
}

console.log('\nTransformação parcial: multiplicadores, troca de habilidade e pulsos ok');
