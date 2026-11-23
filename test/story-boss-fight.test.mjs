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
    storyBossFightInfo, storyBossCard
} = await import('../js/data/story-bosses.js');
const { trueFormOf, worldsWithTrueForm, heraldsOf } = await import('../js/data/chronicle.js');
const { WORLDS } = await import('../js/data/story-data.js');
const { bossMatch } = await import('../js/modes/boss-hunt.js');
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
            assert.ok(info.phases.length >= 2, `${id} ${n}: fases`);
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
        assert.ok(info.mechanics.length >= 5, `${id}: mecânicas da criatura real`);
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
