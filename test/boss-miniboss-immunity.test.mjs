// node test/boss-miniboss-immunity.test.mjs
// Chefes e minichefes (Boss Hunt, História, eventos sazonais, minichefe aleatório):
// marca canônica de chefe + imunidade a atordoamento, controle mental e ferida.
import assert from 'node:assert/strict';
import fs from 'node:fs';

const mem = (m) => ({
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    clear: () => m.clear()
});
const LS = new Map(), SS = new Map();
globalThis.localStorage = mem(LS);
globalThis.sessionStorage = mem(SS);
globalThis.window = globalThis;
globalThis.location = { replace: () => {}, href: '' };
globalThis.alert = () => {};

const read = (p) => JSON.parse(fs.readFileSync(new URL(p, import.meta.url), 'utf8'));
const NPCS = read('../json/npcs.json');
const CHARS = read('../json/personagens.json');
const BOSSES = read('../json/bosses.json');
const CATALOG = [...CHARS, ...NPCS];

const { isBossFighter, easeFighter } = await import('../js/core/balance.js');
const { buildEnemyTeam, globalStage, enemyPoints } = await import('../js/core/progression.js');
const { SEASONAL_EVENTS, seasonalExtraCatalog } = await import('../js/data/seasonal-events.js');
const { setSeasonalStage } = await import('../js/modes/seasonal.js');
const { getStageSetup, previewStage } = await import('../js/modes/story.js');
const { scaleBoss } = await import('../js/modes/boss-hunt.js');
const { Battle } = await import('../js/engine/battle.js');
const { Modifier } = await import('../js/engine/modifiers.js');
const { describeEffect } = await import('../js/engine/describe.js');
const { FX } = await import('../js/pages/fx-catalog.js');

const t = (name, fn) => { fn(); console.log('ok -', name); };
const S = (name, cost, type, mult, effects = []) =>
    ({ name, cost, type, mult, hits: 1, critBonus: 0, critMult: 1, effects });
const F = (id, name, hp, atk, skills = [], o = {}) =>
    ({ id, name, rarity: 'normal', role: 'Lutador', types: ['Neutro'], image: '', hp, maxHp: hp, atk, crit: 0, eva: 0, skills, ...o });

const STUN = S('Atordoar', 10, 'debuff', 0, [{ type: 'stun', target: 'enemy', duration: 5 }]);
const WOUND = S('Ferir', 10, 'debuff', 0, [{ type: 'wound', target: 'enemy', percent: 10 }]);
const CTRL = S('Controlar', 50, 'debuff', 0, [{ type: 'controle', target: 'enemy', duration: 10, pending: 0 }]);
const hero = (skills = [STUN, WOUND, CTRL]) => F('hero', 'Herói', 500, 10, skills);

function assertBossImmune(fighter, label) {
    assert.equal(isBossFighter(fighter), true, `${label}: marcado como chefe`);
    const b = new Battle([hero()], [fighter], { seed: 1 });
    const P = b.player('a'), Q = b.player('b');
    assert.equal(Q.has('immune:stunned'), true, `${label}: immune:stunned`);
    assert.equal(Q.has('immune:charmed'), true, `${label}: immune:charmed`);
    const hp0 = Q.fighter.maxHp;
    for (let i = 0; i < 3; i++) {
        P.energy = 100;
        assert.equal(b.useSkill('a', i), true, `${label}: skill ${i}`);
    }
    assert.equal(Q.has('stunned'), false, `${label}: imune a atordoamento`);
    assert.equal(Q.has('charmed'), false, `${label}: imune a controle mental`);
    assert.equal(Q.fighter.woundPct, 0, `${label}: imune a ferida`);
    assert.equal(Q.fighter.maxHp, hp0, `${label}: vida máxima intacta`);
}

t('marca canônica de chefe aceita boss, tier, rarity e role; easeFighter marca só o chefe', () => {
    for (const o of [{ boss: true }, { tier: 'boss' }, { rarity: 'boss' }, { role: 'boss' }])
        assert.equal(isBossFighter({ id: 'x', ...o }), true);
    assert.equal(isBossFighter({ id: 'x', tier: 'mob', rarity: 'rare', role: 'Lutador' }), false);

    const base = { id: 'x', hp: 100, maxHp: 100, atk: 10, crit: 5, eva: 5, tier: 'mob' };
    const scaled = easeFighter(base, 'boss');
    assert.equal(scaled.boss, true);
    assert.equal(scaled.tier, 'boss');
    assert.equal(scaled.maxHp, 80, 'multiplicador de chefe continua igual');
    const npc = easeFighter(base, 'npc');
    assert.equal(npc.boss, undefined);
    assert.equal(npc.tier, 'mob');
});

t('Boss Hunt: todo chefe escalado carrega a marca e é imune a stun, controle e ferida', () => {
    for (const card of BOSSES) {
        const f = scaleBoss(card, [hero()], 0);
        assert.equal(f.boss, true, `${card.id}: boss`);
        assert.equal(f.tier, 'boss', `${card.id}: tier`);
        assertBossImmune(f, `Boss Hunt ${card.id}`);
    }
});

t('História: arauto, chefe do Cap. 2 e forma verdadeira entram marcados e imunes', () => {
    for (const [worldId, n, chapter, expected] of [
        ['azaroth', 5, 1, 'npc_az_zarg'],
        ['azaroth', 20, 1, 'npc_az_rei_demonio'],
        ['azaroth', 5, 2, 'npc_az_goblin_batedor'],
        ['sabath', 20, 2, 'true_cthullu']
    ]) {
        const pv = previewStage(worldId, n, chapter, CATALOG, []);
        assert.equal(pv.enemies[0].id, expected, `${worldId} ${n + 'c' + chapter}: id`);
        assert.equal(pv.enemies[0].boss, true, `${worldId} ${n + 'c' + chapter}: boss`);
        assertBossImmune(pv.enemies[0], `História ${worldId} ${n}c${chapter}`);
        if (pv.setup.bossFight) assert.equal(pv.enemies.length, 1, `${worldId} ${n + 'c' + chapter}: luta de um chefe só`);
    }
});

t('Natal: chefes de fase (NPCs tier mob e Papai Noel) são marcados e imunes', () => {
    const ev = SEASONAL_EVENTS.find(e => e.id === 'natal');
    for (const n of [10, 30, 40, 60]) {
        setSeasonalStage(ev, n);
        const setup = getStageSetup([], CATALOG);
        const team = setup.enemyTeam(CATALOG);
        assert.equal(team[0].boss, true, `fase ${n}: ${team[0]?.id}`);
        assert.equal(team[0].tier, 'boss', `fase ${n}: tier`);
        assertBossImmune(team[0], `Natal fase ${n} (${team[0].id})`);
    }
});

t('minichefe de evento (kind: miniboss): frente vira chefe sem ganhar pontos de chefe', () => {
    const g = globalStage('azaroth', 3, 1);
    const ids = ['char_03', 'npc_az_goblin_batedor', 'npc_az_goblin_arqueiro'];
    const pending = {
        id: 'evt_test', kind: 'miniboss', worldId: 'azaroth', n: 3, chapter: 1,
        name: 'Nikaido (Minichefe)', charId: 'char_03', charName: 'Nikaido', rarity: 'rare',
        enemies: ids, extra: { char_03: 6 }, level: 2, bg: null
    };
    localStorage.setItem('pocketEvents', JSON.stringify({ pending }));
    sessionStorage.setItem('pocketStageNow', JSON.stringify({ worldId: 'azaroth', n: 3, chapter: 1, event: pending.id }));
    const setup = getStageSetup([], CATALOG);
    const team = setup.enemyTeam(CATALOG);

    assert.equal(team[0].id, 'char_03');
    assert.equal(team[0].boss, true, 'frente do minichefe marcada como chefe');
    assert.equal(team[0].tier, 'boss');
    assert.equal(isBossFighter(team[1]), false, 'escolta 1 comum');
    assert.equal(isBossFighter(team[2]), false, 'escolta 2 comum');
    assert.equal(setup.bonusPoints, enemyPoints(g, false), 'sem bônus de chefe nos pontos');
    assert.equal(enemyPoints(g, false), 0);
    // Sem bônus de pontos de chefe: mesmos atributos-base de um time comum com o mesmo extra.
    const plain = buildEnemyTeam(CATALOG, ids, g, false, pending.extra, 0, false);
    for (const stat of ['maxHp', 'atk', 'crit', 'eva'])
        assert.equal(team[0][stat], plain[0][stat], `minichefe sem pontos extras de chefe (${stat})`);
    assertBossImmune(team[0], 'minichefe de evento');
});

t('time com chefe + escoltas: stun/ferida em área poupam o chefe e atingem as escoltas', () => {
    const boss = F('boss', 'Chefe', 1000, 20, [], { boss: true, tier: 'boss' });
    const STUN_AOE = S('Onda', 20, 'debuff', 0, [{ type: 'stun', target: 'enemy', duration: 5, aoe: true }]);
    const WOUND_AOE = S('Corte', 20, 'debuff', 0, [{ type: 'wound', target: 'enemy', percent: 10, aoe: true }]);
    const b = new Battle(
        [hero([STUN_AOE, WOUND_AOE])],
        [boss, F('e1', 'Escolta 1', 300, 10), F('e2', 'Escolta 2', 300, 10)],
        { seed: 1 }
    );
    const P = b.player('a'), Q = b.player('b');
    P.energy = 100;
    assert.equal(b.useSkill('a', 0), true);
    assert.equal(Q.has('stunned'), false, 'chefe não fica atordoado');
    assert.equal(Q.mods.some(m => m.key === 'stun' && (m.owner == null || m.owner === 0)), false,
        'nenhuma marca de stun de equipe alcança o chefe');
    for (const i of [1, 2]) {
        assert.ok(Q.mods.some(m => m.key === 'stun' && m.owner === i), `escolta ${i} atordoada`);
        Q.active = i;
        assert.equal(Q.has('stunned'), true, `escolta ${i} não age enquanto atordoada`);
    }
    Q.active = 0;
    P.energy = 100;
    assert.equal(b.useSkill('a', 1), true);
    assert.equal(Q.team[0].woundPct || 0, 0, 'chefe não é ferido');
    assert.equal(Q.team[0].maxHp, 1000, 'vida máxima do chefe intacta');
    assert.equal(Q.team[1].woundPct, 0.1, 'escolta 1 ferida');
    assert.equal(Q.team[2].woundPct, 0.1, 'escolta 2 ferida');
});

t('time com chefe: controle nunca alcança o chefe, nem pela reserva', () => {
    const boss = F('boss', 'Chefe', 1000, 20, [], { boss: true, tier: 'boss' });
    const escort = F('e1', 'Escolta', 300, 10);
    // Direto no chefe ativo: bloqueado.
    const b1 = new Battle([hero([CTRL])], [boss, escort], { seed: 1 });
    b1.player('a').energy = 100;
    assert.equal(b1.useSkill('a', 0), true);
    assert.equal(b1.player('b').mods.some(m => m.key === 'controle'), false, 'chefe ativo imune');
    assert.equal(b1.player('b').has('charmed'), false);

    // Chefe na reserva: controle no escolta ativo vira marca pessoal e não acompanha o chefe.
    const b2 = new Battle([hero([CTRL])], [escort, boss], { seed: 1 });
    b2.player('a').energy = 100;
    assert.equal(b2.useSkill('a', 0), true);
    const Q = b2.player('b');
    assert.ok(Q.mods.some(m => m.key === 'controle' && m.team === false && m.owner === 0),
        'controle preso ao escolta, não à equipe');
    assert.equal(Q.has('charmed'), true, 'escolta charmeado');
    Q.active = 1;
    b2.syncMechanics(Q);
    assert.equal(Q.has('charmed'), false, 'chefe continua livre ao entrar');
    assert.equal(Q.has('immune:stunned'), true);
    assert.equal(Q.has('immune:charmed'), true);
});

t('inversão: descrição/catálogo batem com o motor (troca total de buffs e debuffs)', () => {
    const txt = describeEffect({ type: 'invert_buffs', target: 'enemy' });
    assert.match(txt, /troca todos os buffs e debuffs/i);
    assert.match(FX.invert_buffs.label, /troca todos os buffs e debuffs/i);
    const goblin = seasonalExtraCatalog(SEASONAL_EVENTS.find(e => e.id === 'natal'))
        .find(c => c.id === 'npc_natal_goblin');
    const gatuno = goblin.skills.find(s => s.name === 'Gatuno de Presentes');
    assert.match(gatuno.desc, /troca todos os buffs e debuffs/i);

    const A = F('a', 'A', 100, 10, [S('Espiral', 10, 'debuff', 0, [{ type: 'invert_buffs', target: 'enemy' }])]);
    const b = new Battle([A, F('a2', 'A2', 100, 10)], [F('b', 'B', 100, 10), F('b2', 'B2', 100, 10)]);
    const P = b.player('a'), Q = b.player('b');
    P.addMod(new Modifier({ key: 'meuBuff', tag: 'buff', durationMs: 10000, stats: { atk: 3 } }));
    P.addMod(new Modifier({ key: 'meuDebuff', tag: 'debuff', durationMs: 10000, stats: { atk: -2 } }));
    P.addMod(new Modifier({ key: 'meuMec', tag: 'mech', durationMs: 10000 }));
    Q.addMod(new Modifier({ key: 'buffDele', tag: 'buff', durationMs: 10000, stats: { atk: 4 } }));
    Q.addMod(new Modifier({ key: 'debuffDele', tag: 'debuff', durationMs: 10000, stats: { atk: -1 } }));
    Q.addMod(new Modifier({ key: 'mecDele', tag: 'mech', durationMs: 10000 }));
    P.energy = 100;
    assert.equal(b.useSkill('a', 0), true);
    assert.ok(P.has('buffDele'), 'buff do inimigo vem para quem lança');
    assert.ok(P.has('debuffDele'), 'debuff do inimigo também vem para quem lança');
    assert.equal(P.has('meuBuff'), false, 'buff de quem lança vai para o inimigo');
    assert.equal(P.has('meuDebuff'), false, 'debuff de quem lança vai para o inimigo');
    assert.ok(Q.has('meuBuff'), 'inimigo recebe o buff de quem lança');
    assert.ok(Q.has('meuDebuff'), 'inimigo recebe o debuff de quem lança');
    assert.equal(Q.has('buffDele'), false);
    assert.equal(Q.has('debuffDele'), false);
    assert.ok(P.has('meuMec') && Q.has('mecDele'), 'mods que não são buff/debuff ficam onde estavam');
});

console.log('\nChefes/minichefes: imunidades e inversão ok');
