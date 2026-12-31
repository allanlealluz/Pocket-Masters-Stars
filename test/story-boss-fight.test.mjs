// node test/story-boss-fight.test.mjs — chefes do Modo História como boss fights de verdade.
// Cap. 1: arauto na máscara do arco, fases 5/10/15/20. Cap. 2: criatura real só na fase 20.
import assert from 'node:assert/strict';
import fs from 'node:fs';

const mem = (m) => ({
    getItem: (k) => m.has(k) ? m.get(k) : null,
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    clear: () => m.clear()
});
const LS = new Map(), SS = new Map();
globalThis.localStorage = mem(LS);
globalThis.sessionStorage = mem(SS);
globalThis.window = globalThis;
globalThis.location = { replace: () => {}, href: '' };

const read = (p) => JSON.parse(fs.readFileSync(new URL(p, import.meta.url), 'utf8'));
const NPCS = read('../json/npcs.json');
const CHAR_LIST = read('../json/personagens.json');
const CATALOG = [...CHAR_LIST, ...NPCS];
const BOSSES = read('../json/bosses.json');

const {
    ARCO_BOSS_FIGHTS, TRUE_FORMS, STORY_BOSS_AI, isStoryBossFight,
    storyBossFightInfo, storyBossCard, storyBossKey, storyBossDocId,
    storyKeyOfBoss, isStoryBossOverride, findStoryBossOverride,
    buildStoryBossOverrides, listStoryBosses
} = await import('../js/data/story-bosses.js');
const storyOverrides = await import('../js/data/story-boss-overrides.js');
const { trueFormOf, worldsWithTrueForm, heraldsOf } = await import('../js/data/chronicle.js');
const { WORLDS, buildStages } = await import('../js/data/story-data.js');
const { bossMatch } = await import('../js/modes/boss-hunt.js');
const { Battle } = await import('../js/engine/battle.js');
const { Modifier } = await import('../js/engine/modifiers.js');
const { runEffects } = await import('../js/engine/effects.js');
const { narrate, cueOf } = await import('../js/engine/narrator.js');
const { describeEffect } = await import('../js/engine/describe.js');
const story = await import('../js/modes/story.js');

const t = (name, fn) => { fn(); console.log('ok -', name); };
const WORLD_IDS = WORLDS.map(w => w.id);
const BOSS_STAGES = [5, 10, 15, 20];

t('Cap. 1: fases 5/10/15/20 de TODOS os mundos (inclusive Tellus) são boss fights', () => {
    for (const id of WORLD_IDS) {
        const arcs = ARCO_BOSS_FIGHTS[id];
        assert.ok(arcs, `${id}: falta catálogo de arautos`);
        assert.deepEqual(Object.keys(arcs).map(Number).sort((a, b) => a - b), BOSS_STAGES,
            `${id}: fases de boss fight`);
        for (const n of BOSS_STAGES) {
            assert.equal(isStoryBossFight(id, n, 1), true, `${id} ${n}: deveria ser boss fight`);
            assert.equal(isStoryBossFight(id, String(n), 1), true, `${id} ${n} (string)`);
        }
        for (const n of [1, 2, 3, 4, 6, 11, 19]) {
            assert.equal(isStoryBossFight(id, n, 1), false, `${id} ${n}: não é chefe`);
        }
    }
    assert.equal(isStoryBossFight('mundo_inexistente', 20, 1), false);
});

t('Cap. 2: só a fase 20, só 5 mundos — Tellus fica fora', () => {
    assert.deepEqual(Object.keys(TRUE_FORMS).sort(), ['azaroth', 'condor', 'midgard', 'sabath', 'silversword']);
    assert.deepEqual(worldsWithTrueForm().sort(), Object.keys(TRUE_FORMS).sort());
    for (const [id, card] of Object.entries(TRUE_FORMS)) {
        assert.equal(isStoryBossFight(id, 20, 2), true, `${id}: fase 20`);
        assert.equal(isStoryBossFight(id, 19, 2), false, `${id}: fase 19 não é boss fight`);
        assert.equal(isStoryBossFight(id, 15, 2), false, `${id}: fase 15 não é boss fight`);
        assert.equal(isStoryBossFight(id, 5, 2), false, `${id}: fase 5 não é boss fight`);
        assert.match(card.id, /^true_/, `${id}: id da criatura real`);
    }
    assert.equal(isStoryBossFight('tellus', 20, 2), false, 'Tellus não tem forma verdadeira');
    assert.equal(trueFormOf('tellus'), null);
});

t('storyBossFightInfo: Cap. 1 = arauto com IA 2/3; Cap. 2 = criatura real com IA Mestre', () => {
    assert.equal(STORY_BOSS_AI.herald, 3);
    assert.equal(STORY_BOSS_AI.trueForm, 4);
    for (const id of WORLD_IDS) {
        for (const n of BOSS_STAGES) {
            const info = storyBossFightInfo(id, n, 1);
            assert.ok(info, `${id} ${n}: info`);
            assert.equal(info.kind, 'herald');
            assert.equal(info.n, n);
            assert.ok(info.aiLevel >= 2 && info.aiLevel <= 3, `${id} ${n}: IA do arauto`);
            assert.ok(Array.isArray(info.phases), `${id} ${n}: fases`);
            assert.ok(info.mechanics.length >= 2, `${id} ${n}: mecânicas`);
            assert.ok(info.line.length > 10, `${id} ${n}: linha narrativa`);
            if (info.herald) {
                const arauto = heraldsOf(id).find(h => h.name === info.herald);
                assert.ok(arauto, `${id} ${n}: arauto "${info.herald}" existe na Crônica`);
            } else {
                assert.equal(id, 'tellus', `${id} ${n}: só Tellus não tem arauto`);
            }
            // o NPC do Cap. 1 precisa existir no catálogo local
            assert.ok(CATALOG.some(c => c.id === info.npcId), `${id} ${n}: NPC ${info.npcId}`);
        }
    }
    for (const [id, card] of Object.entries(TRUE_FORMS)) {
        const info = storyBossFightInfo(id, 20, 2);
        assert.equal(info.kind, 'trueForm');
        assert.equal(info.npcId, card.id);
        assert.equal(info.title, card.name);
        assert.equal(info.aiLevel, 4, `${id}: IA Mestre`);
        assert.ok(info.mechanics.length >= 2, `${id}: mecânicas da criatura real`);
        assert.equal(trueFormOf(id)?.id, card.id, `${id}: metadado da Crônica`);
        assert.match(trueFormOf(id).reveal, /\S/);
    }
    assert.equal(storyBossFightInfo('tellus', 20, 2), null);
    assert.equal(storyBossFightInfo('azaroth', 19, 2), null);
    assert.equal(storyBossFightInfo('azaroth', 3, 1), null);
});

t('storyBossCard: fichas no formato do Boss Hunt, com HP/ATK escalados e mecânicas próprias', () => {
    const catalog = CATALOG;
    const npc = NPCS.find(c => c.id === 'npc_az_rei_demonio');
    const card = storyBossCard({ worldId: 'azaroth', n: 20, chapter: 1, catalog });
    assert.equal(card.id, 'npc_az_rei_demonio');
    assert.equal(card.name, npc.name);
    assert.ok(card.maxHp > (npc.maxHp ?? npc.hp), 'HP escalado acima do NPC comum');
    assert.ok(card.atk > npc.atk, 'ATK escalado acima do NPC comum');
    assert.equal(card.boss, true);
    assert.deepEqual(card.phases, storyBossFightInfo('azaroth', 20, 1).phases);
    assert.equal(card.mechanics.length, storyBossFightInfo('azaroth', 20, 1).mechanics.length);
    assert.ok(card.skills.length >= 1);

    const real = storyBossCard({ worldId: 'sabath', n: 20, chapter: 2, catalog });
    assert.equal(real.id, 'true_cthullu');
    assert.equal(real.maxHp, TRUE_FORMS.sabath.hp);
    assert.equal(real.atk, TRUE_FORMS.sabath.atk);
    assert.equal(real.mechanics.length, TRUE_FORMS.sabath.mechanics.length);
    // devolve cópia: alterar a carta não pode mexer no catálogo
    real.mechanics[0].every = 999;
    assert.notEqual(TRUE_FORMS.sabath.mechanics[0].every, 999);
    assert.equal(storyBossCard({ worldId: 'tellus', n: 20, chapter: 2, catalog }), null);
});

t('Cap. 1 rebalanceado: scales menores, Gladus ~190 e Rei Demônio ~220 no nível de entrada', () => {
    // Regressão do relato: time de 3 personagens nível 3-6 não pode enfrentar 250/300 de HP.
    const team3 = (lv) => ['char_11', 'char_12', 'char_22']
        .map(id => ({ ...CHAR_LIST.find(c => c.id === id), level: lv }));
    const gladus = storyBossCard({ worldId: 'azaroth', n: 10, chapter: 1, catalog: CATALOG });
    const rei = storyBossCard({ worldId: 'azaroth', n: 20, chapter: 1, catalog: CATALOG });
    assert.equal(gladus.maxHp, 145);
    assert.equal(rei.maxHp, 148);
    assert.equal(bossMatch({ boss: gladus, team: team3(3), aiLevel: 2 }).teamB[0].maxHp, 191);
    assert.equal(bossMatch({ boss: rei, team: team3(6), aiLevel: 3 }).teamB[0].maxHp, 222);
    assert.equal(bossMatch({ boss: rei, team: team3(7), aiLevel: 3 }).teamB[0].maxHp, 231);

    // Regra uniforme para os 24 chefes do Capítulo 1 (sem mexer no Cap. 2 nem no Boss Hunt).
    for (const [worldId, fights] of Object.entries(ARCO_BOSS_FIGHTS)) {
        for (const [n, info] of Object.entries(fights)) {
            assert.ok(info.hpScale <= 2.2 && info.hpScale >= 1.6, `${info.npcId}: hpScale fora da faixa`);
            assert.ok(info.atkScale >= 1.05 && info.atkScale <= 1.1, `${info.npcId}: atkScale fora da faixa`);
            const base = CATALOG.find(c => c.id === info.npcId) || {};
            const card = storyBossCard({ worldId, n: Number(n), chapter: 1, catalog: CATALOG });
            assert.equal(card.id, info.npcId);
            assert.ok(card.maxHp > (base.maxHp ?? base.hp ?? 80), `${info.npcId}: chefe deve ser maior que o NPC`);
        }
    }
});

t('bossMatch aceita as fichas da Crônica: um chefe só, fases e sem mocar ascensão', () => {
    const team = NPCS.slice(0, 3).map(c => ({ ...c, level: 5 }));
    for (const [worldId, n, chapter] of [['azaroth', 5, 1], ['azaroth', 20, 1],
        ['sabath', 20, 2], ['condor', 20, 2]]) {
        const card = storyBossCard({ worldId, n, chapter, catalog: CATALOG });
        const m = bossMatch({ boss: card, team, aiLevel: storyBossFightInfo(worldId, n, chapter).aiLevel });
        assert.equal(m.teamB.length, 1, `${worldId} ${n}: um lutador só`);
        assert.deepEqual(m.boss.phases, card.phases);
        assert.equal(m.aiLevel, storyBossFightInfo(worldId, n, chapter).aiLevel);
        assert.equal(m.ascension, 0, 'boss fight da História não usa ascensão do Boss Hunt');
        assert.equal(m.teamA.length, team.length);
    }
});

t('getStageSetup/previewStage: luta de um inimigo só, com metadados de boss fight', () => {
    const catalog = CATALOG;
    const cases = [
        ['azaroth', 5, 1, 'npc_az_zarg', 2],
        ['azaroth', 20, 1, 'npc_az_rei_demonio', 3],
        ['midgard', 15, 1, 'npc_mg_samurai_corrompido', 3],
        ['azaroth', 20, 2, 'true_behemoth', 4],
        ['tellus', 20, 2, null, null]
    ];
    for (const [worldId, n, chapter, expectedId, ai] of cases) {
        const preview = story.previewStage(worldId, n, chapter, catalog, []);
        assert.ok(preview, `${worldId} ${n} c${chapter}: preview`);
        assert.equal(preview.enemies.length, expectedId ? 1 : 3,
            `${worldId} ${n} c${chapter}: tamanho do time inimigo`);
        assert.equal(preview.setup.bossFight, !!expectedId, `${worldId} ${n} c${chapter}: flag`);
        if (expectedId) {
            assert.equal(preview.enemies[0].id, expectedId, `${worldId} ${n} c${chapter}: chefe`);
            assert.equal(preview.ids[0], expectedId);
            assert.equal(preview.setup.bossAiLevel, ai, `${worldId} ${n} c${chapter}: IA`);
            assert.equal(preview.setup.bossCard(catalog).id, expectedId);
            assert.equal(preview.setup.bossInfo.aiLevel, ai);
            assert.deepEqual(preview.enemies[0].phases, preview.setup.bossInfo.phases);
        } else {
            assert.equal(preview.setup.bossFight, false);
        }

        story.setCurrentStage(worldId, n, chapter);
        const setup = story.getStageSetup([], catalog);
        assert.equal(setup.bossFight, !!expectedId);
        if (expectedId) {
            assert.deepEqual(setup.enemyIds, [expectedId]);
            assert.equal(setup.enemyTeam(catalog).length, 1);
            assert.equal(setup.enemyTeam(catalog)[0].id, expectedId);
        }
    }
});

t('vitória mostra a linha do arauto/sem máscara; poeira estelar continua do Cap. 2', () => {
    story.setCurrentStage('azaroth', 20, 1);
    const herald = story.storyGameOver(true, [], 'btn');
    assert.match(herald, /Arauto derrotado: <b>Rei Demônio, a Máscara<\/b>/);
    assert.match(herald, /Behemoth recua/);

    story.setCurrentStage('sabath', 20, 2, { id: 'true_cthullu', name: 'Cthullu' });
    const real = story.storyGameOver(true, [], 'btn');
    assert.match(real, /Forma verdadeira derrotada: <b>Cthullu<\/b>/);
    assert.match(real, /Nidere era só o hálito do Limbo/);

    story.setCurrentStage('azaroth', 20, 1);
    const loss = story.storyGameOver(false, [], 'btn');
    assert.doesNotMatch(loss, /Arauto derrotado/);
});

t('os 6 chefes do Boss Hunt continuam intactos (formas verdadeiras não entram no json)', () => {
    assert.equal(BOSSES.length, 6);
    assert.equal(BOSSES.some(b => b.id.startsWith('true_')), false);
    for (const id of Object.keys(TRUE_FORMS)) assert.ok(WORLD_IDS.includes(id));
});

// ---------- Azaroth, do jeito que o usuário descreveu ----------
const fighter = (id, name, extra = {}) => ({
    id, name, rarity: 'normal', level: 1, role: 'X', types: ['Y'],
    hp: 200, maxHp: 200, atk: 10, crit: 0, eva: 0, skills: [], ...extra
});
const advance = (b, ms) => { for (let t = 0; t < ms && !b.winner; t += 100) b.tick(100); };
const ghostMod = (ms = 30000) => new Modifier({ key: 'intangible', tag: 'buff', flags: ['intangible'],
    mult: { regen: 0.5 }, durationMs: ms });

t('Azaroth Cap. 1: o Rei Demônio só tem aura roxa, imps e reação a crítico', () => {
    const info = storyBossFightInfo('azaroth', 20, 1);
    assert.deepEqual(info.phases, []);
    assert.deepEqual(info.mechanics.map(m => m.type), ['pulse', 'pulse', 'crit_react']);
    const [aura, imps, crit] = info.mechanics;
    assert.equal(aura.effects[0].type, 'counter');
    assert.equal(aura.effects[0].reflectAtk, 0.9, 'contra-ataque pesado');
    assert.equal(imps.effects[0].mode, 'volley');
    assert.equal(imps.effects[0].name, 'Imp Infernal');
    assert.equal(crit.effectsTarget, 'critter');
    assert.deepEqual(crit.effects.map(e => e.type), ['damage', 'drain']);
    assert.equal(crit.effects[0].aoe, true, 'crítico causa dano em área');
    assert.equal(crit.effects[1].percent, 60, 'e se cura com o dreno');
});

t('Azaroth Cap. 2: Behemoth é tank, tem carga evitável e fases Luz/Trevas', () => {
    const card = TRUE_FORMS.azaroth;
    assert.equal(card.maxHp, 420);
    assert.equal(card.atk, 17);
    assert.deepEqual(card.phases, [0.5]);
    assert.deepEqual(card.mechanics.map(m => m.type), ['armor', 'charge', 'pulse', 'phase', 'pulse', 'starve']);
    const charge = card.mechanics[1];
    assert.equal(charge.atkPercent, 150);
    assert.equal(charge.windup, 3);
    assert.equal(charge.vulnMult, 2.5);
    assert.equal(charge.vulnS, 6);
    const [light, , dark] = card.mechanics.slice(2);
    assert.equal(light.stopBelow, 0.5);
    assert.deepEqual(light.effects.map(e => e.type), ['haste', 'heal', 'dispel']);
    assert.equal(dark.stopAbove, 0.5);
    assert.deepEqual(dark.effects.map(e => e.type), ['drain', 'curse']);
    assert.ok(card.skills.some(s => s.name === 'Juízo das Trevas'));

    // Titã lento: regeneração reduzida e golpes caros (não fica repetindo o barato a cada 3s).
    const starve = card.mechanics.at(-1);
    assert.equal(starve.type, 'starve');
    assert.ok(starve.mult <= 0.5, 'energia do Behemoth regenera no máximo na metade');
    for (const s of card.skills) assert.ok(s.cost >= 50, `${s.name}: golpe do titã deve ser caro e espaçado`);
});

t('Cap. 2: as 5 formas verdadeiras tiveram dano e agressividade reduzidos', () => {
    for (const [id, card] of Object.entries(TRUE_FORMS)) {
        assert.ok(card.atk <= 17, `${id}: ataque base contido`);
        assert.ok(card.crit <= 7, `${id}: crítico contido`);
        for (const s of card.skills || []) {
            if (s.type === 'dmg') assert.ok(s.mult <= 1.1, `${id}/${s.name}: golpe contido`);
        }
        for (const m of card.mechanics || []) {
            if (m.type === 'phase') assert.ok((m.mult?.dealt ?? 1) <= 1.05, `${id}: fase sem surto de dano`);
            if (m.type === 'charge') assert.ok(m.atkPercent <= 150 && m.windup >= 3, `${id}: carga avisa e dói menos`);
            if (m.type === 'crit_react') assert.ok(m.reflect <= 0.2 && m.cooldown >= 8, `${id}: reflexo suavizado`);
            if (m.type === 'pulse') assert.ok(m.every >= 12, `${id}: pulso espaçado`);
            for (const e of m.effects || []) {
                if (e.type === 'damage' || e.type === 'drain' || e.type === 'flames') {
                    assert.ok((e.atkPercent ?? 0) <= 30, `${id}: efeito de dano contido`);
                }
            }
        }
    }
});

t('carga do Behemoth: intangível evita o golpe e deixa o chefe exposto', () => {
    const charge = { type: 'charge', every: 2, first: 1, windup: 0.5, atkPercent: 200,
        vulnMult: 2.5, vulnS: 5, banner: '💥 CABEÇADA TITÂNICA' };
    const boss = () => fighter('boss', 'Behemoth', { atk: 20, mechanics: [charge] });

    const dodge = new Battle([fighter('hero', 'Herói')], [boss()], { seed: 1 });
    dodge.player('a').addMod(ghostMod());
    const hp = dodge.player('a').fighter.hp;
    advance(dodge, 3000);
    assert.equal(dodge.player('a').fighter.hp, hp, 'intangível não leva a cabeçada');
    const exposed = dodge.player('b').mods.find(m => m.key === 'chargeStun');
    assert.ok(exposed, 'ele bateu a cabeça');
    assert.equal(exposed.mult.taken, 2.5, 'leva 2,5x de dano');

    const hit = new Battle([fighter('hero', 'Herói')], [boss()], { seed: 1 });
    advance(hit, 3000);
    assert.ok(hit.player('a').fighter.hp < 200, 'sem defesa a cabeçada machuca');
    assert.equal(hit.player('b').mods.some(m => m.key === 'chargeStun'), false);
});

t('intangível: mecânicas e reações dos chefes da Crônica também não furam', () => {
    const faces = [
        ['azaroth', 20, 1], ['azaroth', 20, 2],
        ['midgard', 10, 1], ['midgard', 20, 2], ['condor', 10, 1]
    ];
    for (const [worldId, n, chapter] of faces) {
        const card = storyBossCard({ worldId, n, chapter, catalog: CATALOG });
        const b = new Battle([fighter('hero', 'Herói')], [{ ...card, skills: [] }], { seed: 7 });
        // O jogador renova o intangível enquanto luta. (Dispel da fase Luz pode tirá-lo —
        // aqui ele é reaplicado a cada tick para isolar o dano das mecânicas.)
        for (let t = 0; t < 30000 && !b.winner; t += 100) {
            b.player('a').addMod(ghostMod(1000));
            b.tick(100);
        }
        b.player('a').addMod(ghostMod());
        assert.equal(b.player('a').fighter.hp, 200, `${worldId} ${n} c${chapter}: nenhuma mecânica causou dano`);

        // A reação a crítico dispara efeitos pelo mesmo caminho (runEffects com forceTarget).
        const crit = card.mechanics.find(m => m.type === 'crit_react');
        if (crit) {
            b.player('a').addMod(ghostMod());                       // renova: o pulso de 30s já tinha expirado
            runEffects(b, b.player('b'), b.player('a'), crit.effects, { forceTarget: 'foe' });
            assert.equal(b.player('a').fighter.hp, 200, `${worldId}: dano/reação em área não encosta`);
        }
    }
});

t('Dispel avisa quando tira o intangível, para o dano seguinte não parecer bug', () => {
    const b = new Battle([fighter('hero', 'Herói')], [fighter('foe', 'Feiticeiro')], { seed: 1 });
    const P = b.player('a');
    P.addMod(ghostMod());
    const events = [];
    b.on(e => events.push(e));
    runEffects(b, b.player('b'), P, [{ type: 'dispel', target: 'enemy' }]);

    assert.equal(P.has('intangible'), false, 'Dispel é a contra-jogada');
    const ev = events.find(e => e.type === 'dispel');
    assert.equal(ev?.lostIntangible, true);
    assert.match(narrate(ev).m, /INTANGÍVEL DISSIPADO/);
    assert.ok(cueOf(ev).some(c => /INTANGÍVEL DISSIPADO/.test(c.text)));
});

// ---------- Silversword, do jeito que o usuário descreveu ----------
t('Silversword: Asmodeus é um debuffer de Trevas — maldição, fraqueza e chamas', () => {
    const card = TRUE_FORMS.silversword;
    assert.deepEqual(card.phases, []);
    assert.deepEqual(card.types, ['Trevas']);
    assert.match(card.lore, /sete maridos/);
    assert.match(card.desc, /monstro/);
    assert.deepEqual(card.mechanics.map(m => m.type),
        ['dampen', 'weakness', 'pulse', 'pulse', 'pulse', 'pulse', 'mirrorPact']);
    const debuffs = card.mechanics.filter(m => m.type === 'pulse').flatMap(m => m.effects.map(e => e.type));
    for (const ef of ['curse', 'weak', 'flames']) assert.ok(debuffs.includes(ef), `Asmodeus: ${ef}`);
    assert.equal(card.mechanics[0].role.toLowerCase(), 'mecânico');
    assert.ok(card.mechanics[0].mult < 1, 'menos dano a Mecânicos');
    assert.equal(card.mechanics[1].roles[0], 'Fofo');
    assert.ok(card.mechanics[1].mult > 1, 'mais dano recebido de Fofos');

    // O Conselho recebeu o poder dele e virou escravo: repete o mesmo veneno.
    const council = ARCO_BOSS_FIGHTS.silversword[20];
    const kinds = council.mechanics.map(m => m.type);
    assert.ok(kinds.includes('dampen') && kinds.includes('weakness'));
    const councilEffects = council.mechanics.filter(m => m.type === 'pulse').flatMap(m => m.effects.map(e => e.type));
    for (const ef of ['curse', 'weak', 'flames']) assert.ok(councilEffects.includes(ef), `Conselho: ${ef}`);
});

t('Silversword: menos dano a Mecânicos e mais dano recebido de Fofos', () => {
    const card = TRUE_FORMS.silversword;
    const atkSkill = { name: 'Golpe', cost: 1, type: 'dmg', mult: 1, hits: 1, critBonus: 0, critMult: 1, effects: [] };
    const setup = (role) => new Battle(
        [fighter('hero', 'Herói', { role, skills: [atkSkill] })],
        [{ ...card, skills: [atkSkill] }],
        { seed: 3 }
    );

    const mech = setup('Mecânico');
    mech.player('b').energy = 100;
    mech.useSkill('b', 0);
    const mechDamage = 200 - mech.player('a').fighter.hp;

    const human = setup('Mágico');
    human.player('b').energy = 100;
    human.useSkill('b', 0);
    const humanDamage = 200 - human.player('a').fighter.hp;
    assert.ok(mechDamage < humanDamage, `Mecânico (${mechDamage}) deve levar menos que humano (${humanDamage})`);

    const fofo = setup('Fofo');
    fofo.player('a').energy = 100;
    fofo.useSkill('a', 0);
    const fofoDamage = card.maxHp - fofo.player('b').fighter.hp;

    const normal = setup('Mágico');
    normal.player('a').energy = 100;
    normal.useSkill('a', 0);
    const normalDamage = card.maxHp - normal.player('b').fighter.hp;
    assert.ok(fofoDamage > normalDamage, `Fofo (${fofoDamage}) deve causar mais que humano (${normalDamage})`);
});

t('Silversword: Asmodeus é imaterial — fica intangível e só DISPEL abre a janela', () => {
    const card = TRUE_FORMS.silversword;
    // Ajuste pedido: menos vida (não é tanque) e intangível mais espaçado, porém mais longo.
    assert.equal(card.maxHp, 240, 'Asmodeus não é tanque');
    const lv14 = ['char_11', 'char_12', 'char_22']
        .map(id => ({ ...CHAR_LIST.find(c => c.id === id), level: 14 }));
    assert.equal(bossMatch({ boss: card, team: lv14, aiLevel: STORY_BOSS_AI.trueForm }).teamB[0].maxHp, 475);

    const form = card.mechanics.find(m => m.banner?.includes('FORMA IMATERIAL'));
    assert.ok(form, 'Asmodeus tem a forma imaterial');
    assert.deepEqual(form.effects.map(e => e.type), ['intangible']);
    assert.equal(form.every, 24, 'intangível bem menos frequente');
    assert.equal(form.first, 8, 'abre janela no começo da luta');
    assert.equal(form.effects[0].duration, 8, 'cada janela dura um pouco mais');
    assert.ok(form.effects[0].duration / form.every < 0.5, 'fica intangível menos da metade do tempo');
    assert.match(form.desc, /8 em cada 24 segundos/, 'descrição acompanha os números');
    assert.equal(ARCO_BOSS_FIGHTS.silversword[20].mechanics.some(m => m.banner?.includes('MÁSCARA IMATERIAL')), true,
        'o Conselho replica a imaterialidade');

    const atkSkill = { name: 'Golpe', cost: 1, type: 'dmg', mult: 1, hits: 1, critBonus: 0, critMult: 1, effects: [] };
    const b = new Battle([fighter('hero', 'Herói', { skills: [atkSkill] })],
        [{ ...card, skills: [] }], { seed: 5 });
    advance(b, 8500);
    assert.equal(b.player('b').has('intangible'), true, 'ele ficou intangível (1º pulso agora aos 8s)');

    b.player('a').energy = 100;
    b.useSkill('a', 0);
    assert.equal(b.player('b').fighter.hp, card.maxHp, 'golpe não encosta enquanto imaterial');

    const events = [];
    b.on(e => events.push(e));
    runEffects(b, b.player('a'), b.player('b'), [{ type: 'dispel', target: 'enemy' }]);
    assert.equal(b.player('b').has('intangible'), false, 'Dispel arranca o buff');
    assert.equal(events.find(e => e.type === 'dispel')?.lostIntangible, true);

    b.player('a').energy = 100;
    b.useSkill('a', 0);
    assert.ok(b.player('b').fighter.hp < card.maxHp, 'depois do Dispel o dano entra');
});

t('Condor: Belzebu começa com pouca vida, mas drena, fere, queima, sangra, amaldiçoa e envenena', () => {
    const card = TRUE_FORMS.condor;
    assert.equal(card.id, 'true_belzebu');
    assert.equal(card.maxHp, 200, 'a menor vida das formas verdadeiras');

    const effects = card.mechanics.flatMap(m => m.effects || []).map(e => e.type);
    for (const type of ['drain', 'wound', 'flames', 'bleed', 'curse', 'toxic'])
        assert.ok(effects.includes(type), `Belzebu deve aplicar ${type}`);

    const drainPulse = card.mechanics.find(m => m.banner?.includes('CORRUPÇÃO QUE SANGRA'));
    assert.equal(drainPulse.every, 20);
    assert.equal(drainPulse.first, 9);
    assert.equal(drainPulse.effects[0].atkPercent, 30, 'respeita o teto de dano das formas verdadeiras');
    assert.equal(drainPulse.effects[0].value, 1, 'o +1 fixo compensa o teto de 30%');
    assert.equal(drainPulse.effects[0].percent, 70, 'cura 70% do dreno');
    assert.equal(drainPulse.effects[1].percent, 4, 'ferida de 4%');
    assert.equal(drainPulse.effects[1].aoe, true, 'ferida vale para o time todo');

    const dotPulse = card.mechanics.find(m => m.banner?.includes('PROCESSO INFLAMATÓRIO'));
    assert.equal(dotPulse.every, 18);
    assert.equal(dotPulse.first, 7);
    assert.deepEqual(dotPulse.effects.map(e => e.type), ['flames', 'bleed', 'curse']);
    assert.equal(dotPulse.effects[0].duration, 5);
    assert.equal(dotPulse.effects[1].duration, 5);
    assert.equal(dotPulse.effects[1].selfPct, 15);
    assert.equal(dotPulse.effects[2].duration, 6);

    const venom = card.mechanics.find(m => m.banner?.includes('VÍRUS DO RELATÓRIO'));
    assert.equal(venom.every, 12, 'veneno na frente é o pulso mais frequente');
    assert.equal(venom.first, 5);
    assert.equal(venom.effects[0].value, 3);
    assert.equal(venom.effects[0].duration, 6);

    const acid = card.mechanics.find(m => m.type === 'acidSpit');
    assert.ok(acid, 'veneno também chega na retaguarda');
    assert.equal(acid.every, 16);
    assert.equal(acid.first, 8);
    assert.equal(acid.damage, 30);
    assert.equal(acid.toxicDmg, 3);
    assert.equal(acid.toxicDuration, 6);
});

// ---------- Midgard, do jeito que o usuário descreveu ----------
t('Midgard: Mefyst drena passivamente e abre rupturas com personagens corrompidos para Trevas', () => {
    const card = TRUE_FORMS.midgard;
    assert.deepEqual(card.phases, []);
    assert.match(card.lore, /adorado/);
    assert.match(card.lore, /Trevas/);
    assert.deepEqual(card.mechanics.map(m => m.type), ['rift', 'pulse', 'starve']);
    const rift = card.mechanics[0];
    assert.ok(rift.roster.length >= 4, 'heróis de vários mundos');
    assert.ok(rift.drainHp > 0 && rift.drainEnergy > 0, 'dreno de vida e energia');

    const events = [];
    const b = new Battle([fighter('hero', 'Herói')], [{ ...card, skills: [] }], { seed: 1 });
    b.on(e => events.push(e));

    // Dreno passivo: vida e energia caem sem golpe.
    b.player('a').energy = 100;
    advance(b, 3200);
    assert.ok(b.player('a').fighter.hp < 200, 'a fome tira vida');
    assert.ok(b.player('a').energy < 100, 'a fome tira energia');

    // A ruptura traz alguém de outro mundo com o tipo trocado para Trevas.
    advance(b, 12000);
    const summon = events.find(e => e.type === 'summon');
    assert.ok(summon, 'a ruptura invocou alguém');
    assert.deepEqual(summon.types, ['Trevas'], 'tipo corrompido');
    assert.match(summon.name, /Corrompid/);
    assert.ok(summon.world, 'veio de um mundo');
    const puppet = b.player('b').mods.find(m => m.data?.mech !== 'rift' && m.data?.types?.includes('Trevas'));
    assert.ok(puppet, 'o boneco corrompido está em campo');
    assert.equal(puppet.data.world, summon.world);
    assert.match(narrate(summon).m, /CORROMPIDO: Trevas/);
    assert.match(cueOf(summon).map(c => c.text).join(' '), /☠️/);
    assert.match(describeEffect(summon), /TIPO CORROMPIDO: Trevas/);
});

t('Midgard: o dreno passivo não fura o intangível', () => {
    const card = TRUE_FORMS.midgard;
    const b = new Battle([fighter('hero', 'Herói')], [{ ...card, skills: [] }], { seed: 2 });
    for (let t = 0; t < 4000 && !b.winner; t += 100) {
        b.player('a').addMod(ghostMod(1000));
        b.tick(100);
    }
    assert.equal(b.player('a').fighter.hp, 200, 'a fome não machuca quem é intangível');
});

t('Midgard: o dreno passivo também não rouba energia de quem é intangível', () => {
    const card = TRUE_FORMS.midgard;
    const b = new Battle([fighter('hero', 'Herói')], [{ ...card, skills: [] }], { seed: 2 });
    const Q = b.player('a');
    Q.energy = 50;
    Q.addMod(ghostMod(5000));
    const rift = b.player('b').mods.find(m => m.data?.mech === 'rift');
    assert.ok(rift, 'forma verdadeira de Midgard precisa ter o rift');
    rift.onTick(2000, rift, b.player('b'), b);
    assert.equal(Q.energy, 50, 'intangível bloqueia o dreno de energia, não só o HP');
});

t('Cap. 2 fase 20: o mapa mostra a forma verdadeira, não o lendário sorteado', () => {
    for (const world of WORLDS) {
        const stages = buildStages(world, 2, CATALOG);
        const final = stages[19];
        const form = TRUE_FORMS[world.id];
        if (!form) continue;                      // Tellus não tem forma verdadeira
        assert.equal(final.name, form.name, `${world.id}: nome no mapa`);
        assert.equal(final.bossName, form.name, `${world.id}: nome do chefe`);
        assert.equal(final.bossId, form.id, `${world.id}: id do chefe`);
        assert.equal(final.enemies[0], form.id, `${world.id}: inimigo da frente`);
    }
    const azaroth = WORLDS.find(w => w.id === 'azaroth');
    assert.notEqual(buildStages(azaroth, 1, CATALOG)[19].bossName, 'Behemoth', 'Cap. 1 mantém a máscara');
});

// ---------- versões editadas no Criador de Chefes valem no Modo História ----------
const editedStoryBoss = (worldId, n, chapter, name) => {
    const base = storyBossCard({ worldId, n, chapter, catalog: CATALOG });
    const key = storyBossKey(worldId, n, chapter);
    return {
        ...base,
        id: storyBossDocId(key),
        storyKey: key,
        name,
        hp: 777,
        maxHp: 777,
        atk: 33,
        lore: `Lore editado de ${name}.`,
        desc: `Descrição editada de ${name}.`,
        phases: [0.4],
        mechanics: [{ type: 'armor', reduction: 10 }],
        skills: [{ name: 'Golpe Editado', cost: 20, type: 'dmg', mult: 0.8, hits: 1, critBonus: 0, critMult: 1, effects: [] }]
    };
};

t('override do Criador é resolvido por storyKey/id canônico e sobrepõe a ficha estática', () => {
    const key = 'cap1_condor_5';
    assert.equal(storyBossKey('condor', 5, 1), key);
    assert.equal(storyBossDocId(key), 'story_cap1_condor_5');
    const edit = editedStoryBoss('condor', 5, 1, 'Chefe Editado do Condor');
    assert.equal(storyKeyOfBoss(edit), key);
    assert.equal(isStoryBossOverride(edit), true);
    assert.equal(isStoryBossOverride(BOSSES[0]), false);

    const map = buildStoryBossOverrides([...BOSSES, edit]);
    assert.equal(map.get(key), edit, 'editado entra no mapa de overrides');
    assert.equal(map.has('cap2_midgard_20'), false, 'boss_mefyst oficial do Boss Hunt não vira override da forma verdadeira');
    assert.equal(map.has('cap2_sabath_20'), false, 'boss_cthullu oficial do Boss Hunt não vira override da forma verdadeira');

    const info = storyBossFightInfo('condor', 5, 1, edit);
    assert.equal(info.title, 'Chefe Editado do Condor');
    assert.equal(info.npcId, 'story_cap1_condor_5');
    assert.deepEqual(info.phases, [0.4]);
    assert.equal(info.line, 'Lore editado de Chefe Editado do Condor.');

    const card = storyBossCard({ worldId: 'condor', n: 5, chapter: 1, catalog: CATALOG, override: edit });
    assert.equal(card.id, 'story_cap1_condor_5');
    assert.equal(card.name, 'Chefe Editado do Condor');
    assert.equal(card.maxHp, 777);
    assert.equal(card.atk, 33);
    assert.deepEqual(card.phases, [0.4]);
    assert.equal(card.storyKey, undefined, 'storyKey interno não vaza para a ficha da luta');

    const list = listStoryBosses(CATALOG, [edit]);
    const entry = list.find(s => s.key === key);
    assert.equal(entry.overridden, true);
    assert.equal(entry.overrideId, 'story_cap1_condor_5');
    assert.equal(entry.title, 'Chefe Editado do Condor');
    assert.equal(entry.card.name, 'Chefe Editado do Condor');
    assert.equal(list.filter(s => s.overridden).length, 1);
});

t('cópia antiga salva pelo Criador (boss_<slug>) continua reconhecida como override', () => {
    const legacy = {
        id: 'boss_rei_demonio_a_mascara',
        name: 'Rei Demônio Legado',
        mechanics: [{ type: 'armor', reduction: 15 }]
    };
    assert.equal(findStoryBossOverride([legacy], 'azaroth', 20, 1), legacy);
    const map = buildStoryBossOverrides([legacy]);
    assert.equal(map.get('cap1_azaroth_20'), legacy);
    const edit = editedStoryBoss('azaroth', 20, 1, 'Rei Demônio Novo');
    assert.equal(buildStoryBossOverrides([legacy, edit]).get('cap1_azaroth_20'), edit,
        'documento canônico vence a cópia antiga');
    assert.equal(findStoryBossOverride([legacy, edit], 'azaroth', 20, 1), edit);
    // Os ids oficiais do Boss Hunt não podem ser confundidos com cópias antigas do Cap. 2.
    assert.equal(findStoryBossOverride(BOSSES, 'midgard', 20, 2), null);
    assert.equal(findStoryBossOverride(BOSSES, 'sabath', 20, 2), null);
});

t('override editado aparece no preview, no setup, na luta e na tela de vitória', () => {
    const edit = editedStoryBoss('condor', 5, 1, 'Chefe Editado do Condor');
    storyOverrides.setStoryBossOverrides([edit]);
    try {
        assert.equal(storyOverrides.getStoryBossOverride('condor', 5, 1), edit);
        const preview = story.previewStage('condor', 5, 1, CATALOG, []);
        assert.ok(preview, 'preview montado');
        assert.equal(preview.ids[0], 'story_cap1_condor_5');
        assert.equal(preview.enemies.length, 1);
        assert.equal(preview.enemies[0].id, 'story_cap1_condor_5');
        assert.equal(preview.enemies[0].name, 'Chefe Editado do Condor');
        assert.deepEqual(preview.enemies[0].phases, [0.4]);
        assert.equal(preview.setup.bossInfo.title, 'Chefe Editado do Condor');
        assert.equal(preview.setup.bossCard(CATALOG).maxHp, 777);
        assert.equal(preview.setup.bossCard(CATALOG).name, 'Chefe Editado do Condor');

        const setup = story.getStageSetup([], CATALOG);
        assert.equal(setup.bossInfo.title, 'Chefe Editado do Condor');
        assert.equal(setup.enemyTeam(CATALOG)[0].name, 'Chefe Editado do Condor');
        assert.match(setup.title, /Chefe Editado do Condor/);

        const cur = story.getCurrentStage();
        assert.equal(cur.stage.name, 'Chefe Editado do Condor');
        assert.equal(cur.stage.bossId, 'story_cap1_condor_5');

        const html = story.storyGameOver(true, [], 'btn');
        assert.match(html, /Chefe Editado do Condor/);
        assert.match(html, /Lore editado de Chefe Editado do Condor/);
    } finally {
        storyOverrides.clearStoryBossOverrides();
    }

    // Sem override o modo volta à ficha estática em código.
    const staticInfo = storyBossFightInfo('condor', 5, 1);
    const staticCard = storyBossCard({ worldId: 'condor', n: 5, chapter: 1, catalog: CATALOG });
    const preview = story.previewStage('condor', 5, 1, CATALOG, []);
    assert.equal(preview.ids[0], staticInfo.npcId);
    assert.equal(preview.enemies[0].name, staticCard.name);
    assert.notEqual(preview.enemies[0].name, 'Chefe Editado do Condor');
    assert.equal(storyOverrides.getStoryBossOverride('condor', 5, 1), null);
});
