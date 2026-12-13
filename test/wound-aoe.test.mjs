// node test/wound-aoe.test.mjs — Ferida acompanha ataques em área:
// todos os inimigos atingidos são feridos, não só o da frente.
import assert from 'node:assert/strict';

globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.sessionStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };

const { Battle } = await import('../js/engine/battle.js');
const { describeEffect } = await import('../js/engine/describe.js');

const S = (name, cost, type, mult, effects = [], extra = {}) =>
    ({ name, cost, type, mult, hits: 1, critBonus: 0, critMult: 1, effects, ...extra });
const F = (name, role, types, hp, atk, skills) =>
    ({ id: name, name, rarity: 'rare', role, types, image: '', hp, maxHp: hp, atk, crit: 0, eva: 0, skills });

const golpe = () => S('Golpe', 10, 'dmg', 0.5);
const ferida = (aoe) => S('Maremoto', 10, aoe ? 'debuff' : 'debuff', 0,
    [{ type: 'wound', target: 'enemy', percent: 10 }], aoe ? { aoe: true } : {});

const t = (name, fn) => { fn(); console.log('ok -', name); };

t('skill em área fere todos os alvos vivos', () => {
    const b = new Battle(
        [F('Heroi', 'Lutador', ['Agua'], 100, 20, [ferida(true)])],
        [F('Frente', 'Lutador', ['Fogo'], 100, 5, [golpe()]),
         F('Reserva1', 'Lutador', ['Fogo'], 100, 5, [golpe()]),
         F('Reserva2', 'Lutador', ['Fogo'], 100, 5, [golpe()])]
    );
    b.player('a').energy = 100;
    assert.equal(b.useSkill('a', 0), true);
    const team = b.player('b').team;
    assert.ok(team[0].woundPct > 0 && team[1].woundPct > 0 && team[2].woundPct > 0,
        'todos deveriam estar feridos');
});

t('skill de alvo único fere só quem está na frente', () => {
    const b = new Battle(
        [F('Heroi', 'Lutador', ['Agua'], 100, 20, [ferida(false)])],
        [F('Frente', 'Lutador', ['Fogo'], 100, 5, [golpe()]),
         F('Reserva1', 'Lutador', ['Fogo'], 100, 5, [golpe()])]
    );
    b.player('a').energy = 100;
    assert.equal(b.useSkill('a', 0), true);
    const team = b.player('b').team;
    assert.ok(team[0].woundPct > 0, 'frente ferida');
    assert.equal(team[1].woundPct || 0, 0, 'reserva intacta');
});

t('em área, mesmo que a frente caia, a ferida atinge os demais', () => {
    const forte = S('Cataclismo', 10, 'dmg', 1, [{ type: 'wound', target: 'enemy', percent: 10 }], { aoe: true });
    const b = new Battle(
        [F('Heroi', 'Lutador', ['Agua'], 100, 1000, [forte])],
        [F('Frente', 'Lutador', ['Fogo'], 10, 5, [golpe()]),
         F('Tanque1', 'Lutador', ['Fogo'], 100000, 5, [golpe()]),
         F('Tanque2', 'Lutador', ['Fogo'], 100000, 5, [golpe()])]
    );
    b.player('a').energy = 100;
    assert.equal(b.useSkill('a', 0), true);
    const team = b.player('b').team;
    assert.equal(team[0].alive, false, 'frente caiu');
    assert.ok(team[1].woundPct > 0 && team[2].woundPct > 0,
        'os que ficaram vivos deveriam ser feridos');
});

t('descrição mostra FERIDA EM ÁREA quando a skill é em área', () => {
    const ef = { type: 'wound', target: 'enemy', percent: 10 };
    assert.match(describeEffect(ef, { aoe: true }), /FERIDA EM ÁREA/);
    assert.doesNotMatch(describeEffect(ef, { aoe: false }), /EM ÁREA/);
});

console.log('wound-aoe ok');
