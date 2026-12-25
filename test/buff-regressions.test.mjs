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
const { normalize, runEffects } = await import('../js/engine/effects.js');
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

t('inversão troca todos os buffs e debuffs dos dois lados, preservando dono e controlador', () => {
    const A = F('a', 'A', 100, 10, [S('Espiral', 10, 'debuff', 0, [{ type: 'invert_buffs', target: 'enemy' }])]);
    const b = new Battle([A, F('a2', 'A2', 100, 10)], [F('b', 'B', 100, 10), F('b2', 'B2', 100, 10)]);
    const P = b.player('a'), Q = b.player('b');

    P.active = 1;
    P.addMod(new Modifier({ key: 'meuBuffReserva', tag: 'buff', durationMs: 10000, stats: { atk: 2 } }));
    P.addMod(new Modifier({ key: 'meuDebuffReserva', tag: 'debuff', durationMs: 10000, stats: { atk: -1 } }));
    P.active = 0;
    P.addMod(new Modifier({ key: 'meuBuffFrente', tag: 'buff', durationMs: 10000, stats: { atk: 3 } }));
    P.addMod(new Modifier({ key: 'meuDebuffFrente', tag: 'debuff', durationMs: 10000, stats: { atk: -2 } }));
    P.addMod(new Modifier({ key: 'meuMec', tag: 'mech', durationMs: 10000 }));

    Q.active = 1;
    Q.addMod(new Modifier({ key: 'buffDeleReserva', tag: 'buff', durationMs: 10000, stats: { atk: 4 } }));
    Q.addMod(new Modifier({ key: 'debuffDeleReserva', tag: 'debuff', durationMs: 10000, stats: { atk: -3 } }));
    Q.addMod(new Modifier({ key: 'controle', tag: 'debuff', durationMs: 10000,
        data: { controller: 'a', maxCost: 40, pending: true, paid: false } }));
    Q.active = 0;
    Q.addMod(new Modifier({ key: 'buffDeleFrente', tag: 'buff', durationMs: 10000, stats: { atk: 5 } }));
    Q.addMod(new Modifier({ key: 'debuffDeleFrente', tag: 'debuff', durationMs: 10000, stats: { atk: -4 } }));
    Q.addMod(new Modifier({ key: 'mecDele', tag: 'mech', durationMs: 10000 }));

    P.energy = 100;
    assert.equal(b.useSkill('a', 0), true);

    for (const [key, owner] of [['buffDeleReserva', 1], ['debuffDeleReserva', 1], ['buffDeleFrente', 0], ['debuffDeleFrente', 0]]) {
        assert.ok(P.mods.some(m => m.key === key && m.owner === owner), `P recebeu ${key} no dono ${owner}`);
        assert.equal(Q.mods.some(m => m.key === key), false, `Q perdeu ${key}`);
    }
    for (const [key, owner] of [['meuBuffReserva', 1], ['meuDebuffReserva', 1], ['meuBuffFrente', 0], ['meuDebuffFrente', 0]]) {
        assert.ok(Q.mods.some(m => m.key === key && m.owner === owner), `Q recebeu ${key} no dono ${owner}`);
        assert.equal(P.mods.some(m => m.key === key), false, `P perdeu ${key}`);
    }
    const ctrl = P.mods.find(m => m.key === 'controle');
    assert.ok(ctrl, 'o controle do inimigo veio para quem lançou');
    assert.equal(ctrl.owner, 1, 'o índice do lutador foi preservado');
    assert.equal(ctrl.data.controller, 'b', 'o controlador agora é o lado de origem');
    assert.ok(P.mods.some(m => m.key === 'meuMec'), 'mod de mecânica de quem lança ficou');
    assert.ok(Q.mods.some(m => m.key === 'mecDele'), 'mod de mecânica do inimigo ficou');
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

// ---------- ESCOPO DE EQUIPE (buff/debuff comum = time inteiro) ----------

t('buff de atributo vale para frente, reserva e snapshot', () => {
    const A1 = F('a1', 'A', 100, 10, [S('Fúria', 10, 'buff', 0, [
        { type: 'stat', stat: 'atk', value: 5, target: 'self', duration: 10 },
        { type: 'stat_pct', stat: 'atk', value: 20, target: 'self', duration: 10 }
    ])]);
    const b = new Battle([A1, F('a2', 'A2', 100, 10)], [F('b', 'B', 1000, 10)]);
    const P = b.player('a');
    P.energy = 100;
    assert.equal(b.useSkill('a', 0), true);
    assert.equal(P.stat('atk'), 15, '10 de base + 5 fixos na frente');
    assert.equal(P.mult('atk'), 1.2, 'o percentual também vale');
    b.switchTo('a', 1);
    assert.equal(P.stat('atk'), 15, 'a reserva recebeu o mesmo buff');
    assert.equal(P.mult('atk'), 1.2, 'o percentual vale na reserva');
    const snap = JSON.parse(JSON.stringify(b.snapshot()));
    assert.equal(snap.a.stats.atk, 5);
    assert.equal(snap.a.mult.atk, 1.2);
    assert.ok(P.mods.every(m => m.team === true && m.owner == null), 'um mod de equipe cobre todos');
});

t('guarda protege o time inteiro', () => {
    const A1 = F('a1', 'A', 100, 10, [S('Defesa', 10, 'buff', 0, [
        { type: 'guard', target: 'self', duration: 10 }
    ])]);
    const b = new Battle([A1, F('a2', 'A2', 100, 10)],
        [F('b', 'B', 1000, 100, [S('Golpe', 10, 'dmg', 1)])]);
    const P = b.player('a');
    P.energy = 100;
    assert.equal(b.useSkill('a', 0), true);
    b.switchTo('a', 1);
    b.player('b').energy = 100;
    assert.equal(b.useSkill('b', 0), true);
    assert.equal(P.team[1].hp, 50, 'a reserva leva metade do golpe de 100');
});

t('escudo de equipe bloqueia um golpe em qualquer lutador e some para todos', () => {
    const A1 = F('a1', 'A', 100, 10, [S('Escudo', 10, 'buff', 0, [
        { type: 'shield', target: 'self', duration: 10 }
    ])]);
    const b = new Battle([A1, F('a2', 'A2', 100, 10)],
        [F('b', 'B', 1000, 100, [S('Golpe', 10, 'dmg', 1)])]);
    const P = b.player('a');
    P.energy = 100;
    assert.equal(b.useSkill('a', 0), true);
    b.switchTo('a', 1);
    b.player('b').energy = 100;
    assert.equal(b.useSkill('b', 0), true);
    assert.equal(P.team[1].hp, 100, 'o escudo da frente protegeu a reserva');
    assert.equal(P.mods.some(m => m.key === 'shield'), false, 'o escudo some para o time todo');
});

t('revive, imortal e intangível marcam cada lutador mesmo sem team:true', () => {
    const A1 = F('a1', 'A', 100, 10, [S('Proteção', 0, 'buff', 0, [
        { type: 'revive', target: 'self', value: 50 },
        { type: 'immortal', target: 'self', duration: 20 },
        { type: 'intangible', target: 'self', duration: 10 }
    ])]);
    const b = new Battle([A1, F('a2', 'A2', 100, 10)], [F('b', 'B', 1000, 10)]);
    const P = b.player('a');
    P.energy = 100;
    assert.equal(b.useSkill('a', 0), true);
    for (const key of ['revive', 'immortal', 'intangible']) {
        const marks = P.mods.filter(m => m.key === key);
        assert.equal(marks.length, 2, `${key} marcou os dois lutadores`);
        assert.deepEqual(marks.map(m => m.owner).sort(), [0, 1]);
        assert.ok(marks.every(m => m.team === false), `${key} é marca pessoal por lutador`);
    }
    assert.equal(P.isIntangible(P.team[1]), true, 'a reserva também está intangível');
});

t('choque: dano só em quem recebeu, barra travada para o time', () => {
    const A = F('a', 'A', 100, 10, [S('Choque', 10, 'debuff', 0, [
        { type: 'shock', target: 'enemy', duration: 10, every: 1, lock: 5, damage: 2 }
    ])]);
    const b = new Battle([A, F('a2', 'A2', 100, 10)],
        [F('b1', 'B1', 1000, 10), F('b2', 'B2', 1000, 10)]);
    const Q = b.player('b');
    b.player('a').energy = 100;
    assert.equal(b.useSkill('a', 0), true);
    const shock = Q.mods.find(m => m.key === 'shock');
    assert.ok(shock, 'o choque foi aplicado');
    assert.equal(shock.team, false, 'o dano do choque é pessoal');
    for (let i = 0; i < 31; i++) b.tick(33);
    assert.equal(Q.team[0].hp, 998, 'só o alvo levou o pulso');
    assert.equal(Q.team[1].hp, 1000, 'a reserva não levou dano');
    const lock = Q.mods.find(m => m.key === 'energyLock');
    assert.ok(lock, 'a trava de energia foi criada');
    assert.equal(lock.team, true, 'a trava vale para o time');
    assert.equal(lock.owner, null);
    Q.active = 1;
    assert.equal(Q.regenPerSec(b), 0, 'a reserva também está com a barra travada');
});

t('protetor: um absorve o desviado e o resto do time fica protegido', () => {
    const A1 = F('a1', 'A', 200, 10, [S('Proteção', 10, 'buff', 0, [
        { type: 'protector', target: 'self', duration: 20, share: 0.5, reduce: 0.3 }
    ])]);
    const b = new Battle([A1, F('a2', 'A2', 200, 10)],
        [F('b', 'B', 1000, 100, [S('Golpe', 10, 'dmg', 1)])]);
    const P = b.player('a');
    P.energy = 100;
    assert.equal(b.useSkill('a', 0), true);
    b.switchTo('a', 1);
    b.player('b').energy = 100;
    assert.equal(b.useSkill('b', 0), true);
    assert.equal(P.team[1].hp, 150, 'o aliado protegido levou metade');
    assert.equal(P.team[0].hp, 165, 'o protetor absorveu o desviado com redução');
    const m = P.mods.find(x => x.key === 'protector');
    assert.equal(m.owner, 0, 'o protetor continua preso a quem o usou');
    assert.equal(m.team, false);
});

t('muralha, limbo e DoTs continuam pessoais', () => {
    const b = new Battle([F('a', 'A', 100, 10), F('a2', 'A2', 100, 10)],
        [F('b1', 'B1', 1000, 10), F('b2', 'B2', 1000, 10)]);
    const P = b.player('a'), Q = b.player('b');
    Q.active = 1;
    runEffects(b, P, Q, [
        normalize({ type: 'bulwark', target: 'self', duration: 10 }),
        normalize({ type: 'toxic', target: 'enemy', value: 2, duration: 5 }),
        normalize({ type: 'flames', target: 'enemy', value: 2, duration: 5 }),
        normalize({ type: 'bleed', target: 'enemy', value: 2, duration: 5 }),
        normalize({ type: 'shock', target: 'enemy', duration: 5, value: 2 }),
        normalize({ type: 'limbo', target: 'enemy', duration: 5 })
    ]);
    assert.ok(P.mods.some(m => m.key === 'bulwark' && m.owner === 0 && m.team === false), 'muralha é pessoal');
    for (const key of ['flames', 'bleed', 'shock', 'limbo']) {
        const mods = Q.mods.filter(m => m.key === key);
        assert.equal(mods.length, 1, `${key} gerou uma marca só`);
        assert.equal(mods[0].owner, 1, `${key} ficou no lutador atingido`);
        assert.equal(mods[0].team, false);
    }
    assert.ok(Q.team[1].toxic, 'o veneno ficou no atingido');
    assert.equal(Q.team[0].toxic, null, 'a frente não foi envenenada');
    assert.equal(Q.isInLimbo(Q.team[1]), true);
    assert.equal(Q.isInLimbo(Q.team[0]), false);
});

t('ferida é pessoal; debuffs comuns atingem o time todo', () => {
    const b = new Battle([F('a', 'A', 100, 10), F('a2', 'A2', 100, 10)],
        [F('b1', 'B1', 1000, 10), F('b2', 'B2', 1000, 10)]);
    const P = b.player('a'), Q = b.player('b');
    Q.active = 1;
    runEffects(b, P, Q, [normalize({ type: 'wound', target: 'enemy', percent: 10 })]);
    assert.ok(Q.team[1].maxHp < 1000, 'a ferida cortou a vida do atingido');
    assert.equal(Q.team[0].maxHp, 1000, 'a frente não foi ferida');
    runEffects(b, P, Q, [
        normalize({ type: 'stun', target: 'enemy', duration: 5 }),
        normalize({ type: 'curse', target: 'enemy', duration: 5 }),
        normalize({ type: 'vulnerable', target: 'enemy', duration: 5 }),
        normalize({ type: 'weak', target: 'enemy', duration: 5 }),
        normalize({ type: 'nobuffs', target: 'enemy', duration: 5 }),
        normalize({ type: 'noswitch', target: 'enemy', duration: 5 })
    ]);
    for (const key of ['stun', 'curse', 'vulnerable', 'weak', 'nobuffs', 'noswitch']) {
        const mods = Q.mods.filter(m => m.key === key);
        assert.equal(mods.length, 1, `${key} virou um mod de equipe`);
        assert.equal(mods[0].team, true);
        assert.equal(mods[0].owner, null);
    }
    Q.active = 0;
    assert.equal(Q.has('stunned'), true, 'o atordoamento vale para quem está na frente');
    assert.equal(Q.has('noBuffs'), true);
});

console.log('\nRegressões de buffs/debuffs: tudo ok');
