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
const CHAMPS = read('../json/campeoes.json');
const BOSSES = read('../json/bosses.json');
const CATALOG = [...CHARS, ...NPCS];

const { isBossFighter, easeFighter } = await import('../js/core/balance.js');
const { buildEnemyTeam, globalStage, enemyPoints, applyProgress, enemySpent } = await import('../js/core/progression.js');
const { SEASONAL_EVENTS, seasonalExtraCatalog } = await import('../js/data/seasonal-events.js');
const { setSeasonalStage } = await import('../js/modes/seasonal.js');
const { getStageSetup, previewStage } = await import('../js/modes/story.js');
const { scaleBoss } = await import('../js/modes/boss-hunt.js');
const { coliseuMatch, CHAMPION_EVERY, championHpMult, CHAMPION_ATK_MULT,
        rampFighter, difficulty } = await import('../js/modes/coliseu.js');
const { makeRng } = await import('../js/engine/rng.js');
const { Battle } = await import('../js/engine/battle.js');
const { Modifier } = await import('../js/engine/modifiers.js');
const { describeEffect } = await import('../js/engine/describe.js');
const { MECHANICS, describeMechanic } = await import('../js/engine/mechanics.js');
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

function assertBossSuffersDebuffs(fighter, label) {
    // Só ferida, controle e stun são imunes. Todo o resto (fraqueza, vulnerável, maldição,
    // gelo, incurável, nobuffs, noswitch, bleed, flames, shock, veneno e energia) continua valendo.
    const debuffs = [
        { type: 'weak', target: 'enemy', value: 5, duration: 20 },
        { type: 'vulnerable', target: 'enemy', duration: 20 },
        { type: 'curse', target: 'enemy', duration: 20 },
        { type: 'frostbite', target: 'enemy', value: 5 },
        { type: 'incuravel', target: 'enemy', duration: 20 },
        { type: 'nobuffs', target: 'enemy', duration: 20 },
        { type: 'noswitch', target: 'enemy', duration: 20 },
        { type: 'bleed', target: 'enemy', value: 2, every: 1, duration: 20 },
        { type: 'flames', target: 'enemy', value: 2, every: 1, duration: 20 },
        { type: 'shock', target: 'enemy', damage: 1, every: 2, lock: 1, duration: 20 },
        { type: 'toxic', target: 'enemy', value: 3, duration: 20 },
        { type: 'steal_energy', target: 'enemy', value: 20 }
    ];
    const b = new Battle([hero([S('Maldições', 10, 'debuff', 0, debuffs)])], [fighter], { seed: 1 });
    const P = b.player('a'), Q = b.player('b');
    const atk0 = Q.stat('atk'), taken0 = Q.mult('taken'), regen0 = Q.mult('regen');
    Q.energy = 70;
    P.energy = 100;
    assert.equal(b.useSkill('a', 0), true, `${label}: aplicar debuffs`);
    const weak = Q.mods.find(m => m.key === 'weak');
    assert.ok(weak, `${label}: fraqueza aplica`);
    assert.ok(weak.stats?.atk < 0, `${label}: fraqueza reduz o ATK`);
    assert.ok(Q.stat('atk') < atk0, `${label}: ATK reduzido`);
    const vuln = Q.mods.find(m => m.key === 'vulnerable');
    assert.ok(vuln, `${label}: vulnerável aplica`);
    assert.ok((vuln.mult?.taken ?? 1) > 1, `${label}: vulnerável aumenta o dano recebido`);
    assert.ok(Q.mult('taken') > taken0, `${label}: dano recebido aumentado`);
    const curse = Q.mods.find(m => m.key === 'curse');
    assert.ok(curse, `${label}: maldição aplica`);
    assert.ok((curse.mult?.regen ?? 1) < 1, `${label}: maldição reduz a regeneração`);
    if (regen0 > 0) assert.ok(Q.mult('regen') < regen0, `${label}: regeneração reduzida`);
    if ((Q.fighter.eva || 0) > 0) assert.ok(Q.mods.some(m => m.key === 'frostbite'), `${label}: gelo aplica`);
    assert.ok(Q.mods.some(m => m.key === 'incuravel') && Q.has('noHeal'), `${label}: incurável aplica`);
    assert.ok(Q.mods.some(m => m.key === 'nobuffs') && Q.has('noBuffs'), `${label}: nobuffs aplica`);
    assert.ok(Q.mods.some(m => m.key === 'noswitch') && Q.has('noSwitch'), `${label}: noswitch aplica`);
    for (const key of ['bleed', 'flames', 'shock']) assert.ok(Q.mods.some(m => m.key === key), `${label}: ${key} aplica`);
    assert.ok(Q.fighter.toxic, `${label}: veneno aplica`);
    assert.equal(Q.energy, 50, `${label}: roubo de energia funciona`);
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
        assertBossSuffersDebuffs(f, `Boss Hunt ${card.id}`);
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
        assertBossSuffersDebuffs(pv.enemies[0], `História ${worldId} ${n}c${chapter}`);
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
        assertBossSuffersDebuffs(team[0], `Natal fase ${n} (${team[0].id})`);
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
    assertBossSuffersDebuffs(team[0], 'minichefe de evento');
});

const natalTeam60 = () => {
    const ev = SEASONAL_EVENTS.find(e => e.id === 'natal');
    setSeasonalStage(ev, 60);
    return getStageSetup([], CATALOG).enemyTeam(CATALOG);
};

t('Coliseu: campeões são chefes de verdade, com imunidade canônica e escala reforçada', () => {
    const team = [
        F('x1', 30, 10, 0, 0, [], { rarity: 'normal', level: 4 }),
        F('x2', 30, 10, 0, 0, [], { rarity: 'rare', level: 6 }),
        F('x3', 30, 10, 0, 0, [], { rarity: 'normal', level: 2 })
    ];
    for (const champ of CHAMPS) {
        assert.equal(isBossFighter(champ), true, `${champ.id}: campeão marcado como chefe`);
        const sc = easeFighter(champ, 'champion');
        assert.equal(sc.boss, true);
        assert.equal(sc.champion, true);
        assert.equal(sc.tier, 'champion');
        const m = coliseuMatch({ team, pool: CATALOG, champions: [champ], fight: CHAMPION_EVERY, rng: makeRng(1) });
        assert.equal(m.teamB.length, 1);
        const f = m.teamB[0];
        assert.equal(f.boss, true, `${champ.id}: marca de chefe na luta`);
        assert.equal(f.champion, true, `${champ.id}: identidade de campeão`);
        assert.equal(f.tier, 'champion', `${champ.id}: tier de campeão`);
        assert.equal(isBossFighter(f), true);
        const lv = f.level;
        const base = rampFighter(
            easeFighter(applyProgress(champ, { lv, spent: enemySpent(lv - 1) }), 'champion'),
            difficulty(CHAMPION_EVERY, 0).mult
        );
        assert.equal(f.maxHp, Math.round(base.maxHp * championHpMult(team.length)), `${champ.id}: vida escalada`);
        assert.equal(f.hp, f.maxHp);
        assert.equal(f.atk, Math.round(base.atk * CHAMPION_ATK_MULT), `${champ.id}: ataque reforçado`);
        assert.ok(f.atk > base.atk, `${champ.id}: ATK acima do escalonamento normal`);
        assertBossImmune(f, `Coliseu ${champ.id}`);
        assertBossSuffersDebuffs(f, `Coliseu ${champ.id}`);
    }
});

t('Boss Hunt: último suspiro não bloqueia choque (só stun/controle/ferida são imunes)', () => {
    const card = BOSSES.find(b => b.id === 'boss_mefyst');
    const f = scaleBoss(card, [hero()], 0);
    const SHOCK = S('Choque', 10, 'debuff', 0, [{ type: 'shock', target: 'enemy', damage: 1, every: 2, lock: 1, duration: 6 }]);
    const b = new Battle([hero([SHOCK])], [f], { seed: 1 });
    const P = b.player('a'), Q = b.player('b');
    Q.fighter.hp = Math.max(1, Math.floor(Q.fighter.maxHp * 0.1));
    b.tick(50);
    assert.ok(Q.mods.some(m => m.key?.endsWith(':on')), 'fases do último suspiro ativaram');
    assert.equal(Q.has('immune:shocked'), false, 'último suspiro não dá imunidade a choque');
    P.energy = 100;
    assert.equal(b.useSkill('a', 0), true);
    assert.ok(Q.mods.some(m => m.key === 'shock'), 'choque continua afetando o chefe');
});

t('Papai Noel (fase 60): chefe final com mecânicas próprias; ficha colecionável não vira chefe do jogador', () => {
    const team = natalTeam60();
    const santa = team[0];
    assert.equal(santa.id, 'papai_noel');
    assert.equal(santa.boss, true);
    assert.equal(santa.tier, 'boss');
    assert.equal(isBossFighter(santa), true);
    assert.deepEqual((santa.mechanics || []).map(m => m.type), ['giftbag', 'sleighGuard', 'phase']);
    for (const d of santa.mechanics) {
        assert.ok(MECHANICS[d.type], `mecânica ${d.type} registrada`);
        const txt = describeMechanic(d);
        assert.equal(typeof txt, 'string');
        assert.ok(txt.length > 0, `${d.type}: descrição`);
        for (const ef of d.effects || []) assert.doesNotThrow(() => describeEffect(ef), `${d.type}: efeito ${ef.type} descrito`);
    }
    const raw = seasonalExtraCatalog(SEASONAL_EVENTS.find(e => e.id === 'natal')).find(c => c.id === 'papai_noel');
    assert.equal(isBossFighter(raw), false, 'Papai Noel do jogador não é chefe');
    assert.equal((raw.mechanics || []).length, 3);

    const b = new Battle([hero()], team, { seed: 1 });
    const Q = b.player('b');
    assert.ok(Q.mods.some(m => m.key === 'mech:0' && m.data?.mech === 'giftbag'));
    assert.ok(Q.mods.some(m => m.key === 'mech:1' && m.data?.mech === 'sleighGuard'));
    assert.ok(Q.mods.some(m => m.key === 'mech:2' && m.data?.mech === 'phase'));
    assert.equal(Q.has('immune:stunned'), true);
    assert.equal(Q.has('immune:charmed'), true);
    assertBossImmune(santa, 'Papai Noel fase 60');
    assertBossSuffersDebuffs(santa, 'Papai Noel fase 60');

    // Jogador usando Papai Noel: mecânicas valem, mas sem a marca/imunidade de chefe.
    const bPlayer = new Battle([raw], [hero()], { seed: 1 });
    const A = bPlayer.player('a');
    assert.equal(A.has('immune:stunned'), false);
    assert.ok(A.mods.some(m => m.data?.mech === 'giftbag'));
});

t('Papai Noel: Saco de Presentes fortalece aliados vivos (não o chefe), acumula e obedece Sem Buffs/Dispel', () => {
    const b = new Battle([hero()], natalTeam60(), { seed: 1 });
    const Q = b.player('b');
    const gifts = () => Q.mods.filter(m => m.key === 'mech:0:gift');
    const giftEvents = [];
    b.on(e => { if (e.type === 'giftbag') giftEvents.push(e); });
    b.tick(3900);
    assert.equal(gifts().length, 0, 'antes do primeiro presente (4s) nada acontece');
    b.tick(200);
    assert.equal(gifts().length, 2, 'os dois aliados vivos recebem presente');
    assert.equal(gifts().some(m => m.owner === 0), false, 'Papai Noel não recebe o presente');
    for (const m of gifts()) {
        assert.equal(m.team, false, 'presente é pessoal de cada aliado');
        assert.equal(m.tag, 'buff');
        assert.equal(m.stats.atk, 2);
        assert.equal(m.data?.stacks, 1);
    }
    assert.equal(giftEvents.length, 1);
    assert.equal(giftEvents[0].targets.length, 2);
    b.tick(10000);
    assert.ok(gifts().every(m => m.stats.atk === 4 && m.data?.stacks === 2), 'segundo presente acumula +2 ATK');
    for (let i = 0; i < 3; i++) b.tick(10000);
    assert.ok(gifts().every(m => m.stats.atk === 8 && m.data?.stacks === 4), 'acúmulo para no teto de 4x (+8 ATK)');

    // Sem Buffs bloqueia a distribuição.
    const bNo = new Battle([hero()], natalTeam60(), { seed: 1 });
    const QNo = bNo.player('b');
    const blocked = [];
    bNo.on(e => { if (e.type === 'giftbag') blocked.push(e); });
    QNo.addMod(new Modifier({ key: 'nobuffs', tag: 'debuff', team: true, flags: ['noBuffs'], durationMs: 60000 }));
    bNo.tick(4100);
    assert.equal(blocked.length, 1);
    assert.equal(blocked[0].targets.length, 0, 'Sem Buffs bloqueia presentes');
    assert.equal(blocked[0].blocked.length, 2);
    assert.equal(QNo.mods.some(m => m.key === 'mech:0:gift'), false);

    // Dispel remove os presentes dos aliados.
    const DISPEL = S('Limpeza', 10, 'debuff', 0, [{ type: 'dispel', target: 'enemy', aoe: true }]);
    const bD = new Battle([hero([DISPEL])], natalTeam60(), { seed: 1 });
    const PD = bD.player('a'), QD = bD.player('b');
    bD.tick(4100);
    assert.equal(QD.mods.filter(m => m.key === 'mech:0:gift').length, 2, 'presentes aplicados antes do Dispel');
    PD.energy = 100;
    assert.equal(bD.useSkill('a', 0), true);
    assert.equal(QD.mods.some(m => m.key === 'mech:0:gift'), false, 'Dispel remove os presentes');
});

t('Papai Noel: Guarda do Trenó protege com aliados e expõe sozinho; Último Presente desperta a fase final', () => {
    const hit = (b, amount) => {
        const P = b.player('a'), Q = b.player('b');
        const before = Q.team[0].hp;
        b.deliver({ amount, crit: false, blocked: false, direct: true, attacker: P, defender: Q, target: Q.team[0], source: 'teste' });
        return before - Q.team[0].hp;
    };
    let team = natalTeam60();
    let b = new Battle([hero()], team, { seed: 1 });
    assert.equal(hit(b, 100), 80, 'dois aliados: -20% de dano');

    team = natalTeam60();
    b = new Battle([hero()], [team[0], team[1]], { seed: 1 });
    assert.equal(hit(b, 100), 90, 'um aliado: -10% de dano');

    team = natalTeam60();
    b = new Battle([hero()], [team[0], team[1], team[2], F('ali', 'Aliado extra', 200, 10)], { seed: 1 });
    assert.equal(hit(b, 100), 70, 'três aliados: teto de -30%');

    team = natalTeam60();
    b = new Battle([hero()], [team[0]], { seed: 1 });
    assert.equal(hit(b, 100), 125, 'sozinho: recebe 1,25x');

    // Fase: abaixo de 50% ganha +1 ATK, regeneração ×1,5, cura 30 e escudo/pressa.
    team = natalTeam60();
    b = new Battle([hero()], team, { seed: 1 });
    const Q = b.player('b');
    const banners = [];
    b.on(e => { if (e.type === 'mech') banners.push(e); });
    const atk0 = Q.stat('atk');
    const phaseOn = () => Q.mods.some(m => m.key === 'mech:2:on');
    Q.team[0].hp = Math.floor(Q.team[0].maxHp * 0.6);
    b.tick(100);
    assert.equal(phaseOn(), false, 'acima de 50% não ativa');
    Q.team[0].hp = Math.floor(Q.team[0].maxHp * 0.4);
    const hpBefore = Q.team[0].hp;
    b.tick(100);
    assert.equal(phaseOn(), true, 'abaixo de 50% ativa');
    assert.ok(Q.stat('atk') > atk0, '+ATK da fase final');
    assert.ok(Q.team[0].hp > hpBefore, 'cura da fase final');
    assert.ok(Q.mods.some(m => m.key === 'shield'), 'escudo do último presente');
    assert.ok(Q.mods.some(m => m.key === 'haste'), 'pressa do último presente');
    assert.ok(banners.some(e => /ÚLTIMO PRESENTE/.test(e.title || '')), 'banner da fase final');
    const hpAfter = Q.team[0].hp;
    b.tick(100);
    assert.equal(Q.team[0].hp, hpAfter, 'fase final dispara uma vez');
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
