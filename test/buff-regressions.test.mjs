// node test/buff-regressions.test.mjs
// Regressões dos buffs/debuffs: dono do modificador, limpezas, inversão, eficiência e imunidade.
import assert from 'node:assert/strict';

const store = {
    getItem: (k) => k === 'myPocketTeam' ? JSON.stringify([{}, {}, {}]) : null,
    setItem() {}, removeItem() {}
};
globalThis.sessionStorage = store;
globalThis.localStorage = store;
globalThis.alert = () => {};
globalThis.window = { location: { href: '' } };

const { Battle } = await import('../js/engine/battle.js');
const { Modifier } = await import('../js/engine/modifiers.js');
const { AI } = await import('../js/engine/ai.js');
const { toLegacyState } = await import('../js/game/view-state.js');
const { energyBar } = await import('../js/ui/ui-energy.js');

const S = (name, cost, type, mult, effects = [], extra = {}) =>
    ({ name, cost, type, mult, hits: 1, critBonus: 0, critMult: 1, effects, ...extra });
const F = (id, name, hp, atk, skills = [], o = {}) =>
    ({ id, name, rarity: 'normal', role: 'Lutador', types: ['Neutro'], image: '', hp, maxHp: hp, atk, crit: 0, eva: 0, skills, ...o });
const t = (name, fn) => { fn(); console.log('ok -', name); };

t('reaplicar mod troca o valor e renova o tempo sem encurtar', () => {
    const b = new Battle([F('a', 'A', 100, 10)], [F('b', 'B', 100, 10)]);
    const P = b.player('a');
    P.addMod(new Modifier({ key: 'atkFix', tag: 'buff', durationMs: 5000, stats: { atk: 5 } }));
    P.addMod(new Modifier({ key: 'atkFix', tag: 'buff', durationMs: 2000, stats: { atk: 9 } }));
    const m = P.mods.find(x => x.key === 'atkFix');
    assert.equal(P.sum('stats', 'atk'), 9, 'o valor novo prevalece');
    assert.equal(m.left, 5000, 'a reaplicação não encurta o efeito');
});

t('defesa pessoal da reserva não protege quem está na frente', () => {
    const b = new Battle(
        [F('a', 'A', 100, 10), F('a2', 'A2', 100, 10)],
        [F('b', 'B', 100, 10, [S('Golpe', 10, 'dmg', 1)])]
    );
    const P = b.player('a');
    P.active = 1;
    P.addMod(new Modifier({ key: 'guard', tag: 'buff', durationMs: 10000,
        onIncoming(hit) { hit.amount = Math.max(1, Math.floor(hit.amount * 0.5)); hit.guarded = true; } }));
    P.active = 0;

    b.player('b').energy = 100;
    assert.equal(b.useSkill('b', 0), true);
    assert.equal(P.team[0].hp, 90, 'a frente leva o golpe cheio');

    assert.equal(b.switchTo('a', 1), true);
    b.player('b').energy = 100;
    assert.equal(b.useSkill('b', 0), true);
    assert.equal(P.team[1].hp, 95, 'a guarda vale quando a reserva entra');
});

t('dispel e cleanse respeitam o dono do efeito', () => {
    const A = F('a', 'A', 100, 10, [S('Purificar', 10, 'heal', 0, [{ type: 'cleanse', target: 'self' }])]);
    const A2 = F('a2', 'A2', 100, 10);
    const B = F('b', 'B', 1000, 10, [
        S('Dispel', 10, 'debuff', 0, [{ type: 'dispel', target: 'enemy' }]),
        S('Dispel em área', 10, 'debuff', 0, [{ type: 'dispel', target: 'enemy', aoe: true }])
    ]);
    const b = new Battle([A, A2], [B]);
    const P = b.player('a'), Q = b.player('b');
    P.active = 1;
    P.addMod(new Modifier({ key: 'buffReserva', tag: 'buff', durationMs: 10000 }));
    P.active = 0;
    P.fighter.toxic = { dmg: 1, ticks: 3, acc: 0 };

    P.energy = 100;
    assert.equal(b.useSkill('a', 0), true);
    assert.equal(P.fighter.toxic, null, 'o veneno da frente saiu');
    assert.ok(P.mods.some(m => m.key === 'buffReserva'), 'o buff da reserva ficou');

    Q.energy = 100;
    assert.equal(b.useSkill('b', 0), true);
    assert.ok(P.mods.some(m => m.key === 'buffReserva'), 'dispel simples não alcança a reserva');

    Q.energy = 100;
    assert.equal(b.useSkill('b', 1), true);
    assert.equal(P.mods.some(m => m.key === 'buffReserva'), false, 'dispel em área alcança a reserva');
});

t('inversão preserva dono, controle e marca de imortalidade', () => {
    const A = F('a', 'A', 100, 10, [S('Espiral', 10, 'debuff', 0, [{ type: 'invert_buffs', target: 'enemy' }])]);
    const b = new Battle([A, F('a2', 'A2', 100, 10)], [F('b', 'B', 100, 10), F('b2', 'B2', 100, 10)]);
    const P = b.player('a'), Q = b.player('b');

    P.active = 1;
    P.addMod(new Modifier({ key: 'controle', tag: 'debuff', durationMs: 10000,
        data: { controller: 'b', maxCost: 40, pending: true } }));
    P.active = 0;
    Q.active = 1;
    Q.addMod(new Modifier({ key: 'shield', tag: 'buff', durationMs: 10000 }));
    Q.active = 0;
    Q.addMod(new Modifier({ key: 'immortal', tag: 'buff', durationMs: 10000 }));

    P.energy = 100;
    assert.equal(b.useSkill('a', 0), true);
    const ctrl = Q.mods.find(m => m.key === 'controle');
    assert.ok(ctrl, 'o controle foi para o inimigo');
    assert.equal(ctrl.owner, 1, 'o índice do lutador foi preservado');
    assert.equal(ctrl.data.controller, 'a', 'quem controla agora é o lado que recebeu');
    assert.ok(P.mods.some(m => m.key === 'shield' && m.owner === 1), 'o escudo da reserva veio para a reserva');
    assert.ok(P.mods.some(m => m.key === 'immortal' && m.owner === 0), 'a imortalidade veio para a frente');
    assert.ok(b.immortalUsed.has(P.team[0]), 'a imortalidade transferida marca o novo dono');
});

t('mods pessoais da reserva sobrevivem à queda da frente', () => {
    const b = new Battle(
        [F('a', 'A', 50, 10), F('a2', 'A2', 100, 10)],
        [F('b', 'B', 100, 10)]
    );
    const P = b.player('a');
    P.active = 1;
    P.addMod(new Modifier({ key: 'guard', tag: 'buff', durationMs: 10000,
        onIncoming(hit) { hit.amount = Math.max(1, Math.floor(hit.amount * 0.5)); hit.guarded = true; } }));
    P.active = 0;
    P.fighter.hp = 0;
    b.checkDeaths(P);
    assert.equal(P.active, 1, 'a reserva assumiu');
    assert.ok(P.mods.some(m => m.key === 'guard' && m.owner === 1), 'a guarda da reserva continua');
});

t('chefe com tier === boss é imune a atordoamento', () => {
    const b = new Battle(
        [F('a', 'A', 100, 10, [S('Atordoar', 10, 'debuff', 0, [{ type: 'stun', target: 'enemy', duration: 5 }])])],
        [F('b', 'Boss', 100, 10, [], { tier: 'boss' })]
    );
    b.player('a').energy = 100;
    assert.equal(b.useSkill('a', 0), true);
    assert.equal(b.player('b').has('stunned'), false);
});

t('eficiência: custo real, snapshot, IA e HUD usam o mesmo multiplicador', () => {
    const b = new Battle(
        [F('a', 'A', 100, 10, [
            S('Eficiência', 10, 'buff', 0, [{ type: 'efficiency', target: 'self', value: 25, duration: 10 }]),
            S('Golpe', 40, 'dmg', 1)
        ])],
        [F('b', 'B', 1000, 10)]
    );
    const P = b.player('a');
    P.energy = 100;
    assert.equal(b.useSkill('a', 0), true);
    assert.equal(P.mult('cost'), 0.75);
    assert.equal(b.useSkill('a', 1), true);
    assert.equal(P.energy, 60, 'a skill de 40E custou 30E');

    const snap = JSON.parse(JSON.stringify(b.snapshot()));
    const legacy = toLegacyState(snap, { a: { team: P.team }, b: { team: b.player('b').team } });
    assert.equal(legacy.p1.mult.cost, 0.75, 'o multiplicador chega à UI');
    const html = energyBar({ status: {}, energy: 30, mult: legacy.p1.mult },
        { name: 'A', skills: [{ name: 'Golpe', cost: 40 }] });
    assert.match(html, /left:30%/, 'os marcadores mostram 30E');

    const b2 = new Battle(
        [F('a', 'A', 100, 10, [S('Golpe', 40, 'dmg', 1)])],
        [F('b', 'B', 1000, 10)]
    );
    const P2 = b2.player('a');
    P2.energy = 30;
    P2.addMod(new Modifier({ key: 'efficiency', tag: 'buff', durationMs: 10000, team: true, mult: { cost: 0.75 } }));
    new AI(b2, 'a', { seed: 1, smart: 0 }).think();
    assert.ok(P2.energy < 30, 'a IA conjurou com 30E (custo efetivo)');
});

console.log('\nRegressões de buffs/debuffs: tudo ok');
