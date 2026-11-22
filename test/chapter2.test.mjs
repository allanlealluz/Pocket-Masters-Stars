// node test/chapter2.test.mjs — Capítulo 2: mesmos 6 mundos, fases novas e chefes dinâmicos.
// As fichas do banco têm `world`; os chefes são escolhidos em tempo real pelo campo, sem mapa fixo.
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
globalThis.location = { replace: () => {}, href: '' };

const { WORLDS, CHAPTER2, STAGES_PER_WORLD, buildStages, resolveChapter2Boss, worldChars } =
    await import('../js/data/story-data.js');
const story = await import('../js/modes/story.js');
const { globalStage } = await import('../js/core/progression.js');
const { STORY_KEY, addStardust, getStardust, owns } = await import('../js/core/save.js');

const t = (name, fn) => { fn(); console.log('ok -', name); };

// catálogo de mentira, mas com o campo que o banco sempre traz
const char = (id, name, world, hp = 100) => ({
    id, name, world, rarity: 'normal', role: 'Herói', types: ['Luz'],
    hp, maxHp: hp, atk: 12, crit: 5, eva: 5, skills: []
});
const catalog = WORLDS.flatMap((w) =>
    [1, 2, 3, 4].map((i) => char(`char_${w.id}_${i}`, `Herói ${w.name} ${i}`, w.id, 100 + i * 10)));
const npcs = JSON.parse(fs.readFileSync(new URL('../json/npcs.json', import.meta.url), 'utf8'));
const battleCatalog = [...catalog, ...npcs];   // o game.js monta o catálogo com withNpcs()
// Cap. 2 pode usar personagens do banco como mobs/bosses (ex.: satoru_myagi, elsa_letter_rin).
const dbChars = new Set(['satoru_myagi', 'elsa_letter_rin', 'cap', 'latina_dustford', 'koudra_van_time']);
const az = WORLDS.find((w) => w.id === 'azaroth');

const randomReal = Math.random;
Math.random = () => 0.99;   // evita a troca aleatória de escoltas na luta

t('Capítulo 2 tem os mesmos 6 mundos, com nome/descrição/4 arcos/4 chefes', () => {
    assert.equal(Object.keys(CHAPTER2.worlds).length, WORLDS.length);
    for (const w of WORLDS) {
        const c2 = CHAPTER2.worlds[w.id];
        assert.ok(c2?.name && c2?.desc, `falta texto em ${w.id}`);
        assert.equal(c2.arcs.length, 4);
        assert.equal(c2.bosses.length, 4);
    }
});

t('chefes do Cap. 2: templates dinâmicos (pick) ou id fixo do DB, sem mapa WORLD_CHARS', () => {
    const src = fs.readFileSync(new URL('../js/data/story-data.js', import.meta.url), 'utf8');
    assert.ok(!/export\s+const\s+WORLD_CHARS/.test(src));
    for (const c2 of Object.values(CHAPTER2.worlds)) {
        for (const b of c2.bosses) {
            assert.ok((b.id && typeof b.id === 'string') || (Number.isInteger(b.pick) && b.pick >= 0), 'chefe sem id/pick válido');
            assert.ok((b.title || b.name) && b.hpMult > 1 && b.stardust > 0);
        }
    }
});

t('todos os mobs dos arcos do Capítulo 2 existem no banco local de NPCs', () => {
    const ids = new Set(npcs.map((n) => n.id));
    for (const c2 of Object.values(CHAPTER2.worlds)) {
        for (const arc of c2.arcs) {
            assert.equal(arc.mobs.length, 3, `arco ${arc.name} precisa de 3 mobs`);
            for (const id of arc.mobs) assert.ok(ids.has(id) || dbChars.has(id), `mob inexistente: ${id}`);
        }
    }
});

t('resolveChapter2Boss usa só o campo world do catálogo, de forma determinística', () => {
    const pool = worldChars('azaroth', catalog).map((c) => c.id);
    assert.equal(pool.length, 4);
    const a = resolveChapter2Boss(az, 5, catalog);
    const b = resolveChapter2Boss(az, 5, [...catalog].reverse());
    assert.deepEqual(a, b, 'a ordem do banco não pode mudar o chefe');
    assert.ok(pool.includes(a.id));
    assert.ok(a.name.includes('Herói Azaroth'));
    assert.ok(a.name.includes('General da Cinzas'));
    assert.notEqual(resolveChapter2Boss(az, 10, catalog).id, a.id);
    assert.equal(resolveChapter2Boss(az, 5, []), null, 'sem catálogo não resolve');
});

t('buildStages cap.1 continua igual (ids, chefes estáticos)', () => {
    const stages = buildStages(az);
    assert.equal(stages.length, STAGES_PER_WORLD);
    assert.equal(stages[0].id, 'azaroth-1');
    assert.equal(stages[4].name, az.bosses[0].name);
    assert.equal(stages[4].enemies[0], az.bosses[0].id);
});

t('buildStages cap.2: ids -c2-, níveis mais altos, bônus e chefe dinâmico na frente', () => {
    const stages = buildStages(az, 2, catalog);
    assert.equal(stages[0].id, 'azaroth-c2-1');
    assert.equal(stages[4].id, 'azaroth-c2-5');
    assert.equal(stages[0].level, 2);            // cap.2 começa no Normal
    assert.equal(stages[19].level, 4);
    assert.equal(stages[0].bonusPts, CHAPTER2.enemyBonusPts);
    assert.equal(stages[0].stardust, 0);         // só chefe dá poeira
    assert.ok(stages[4].hpMult > 2 && stages[4].stardust > 0);
    const ids = worldChars('azaroth', catalog).map((c) => c.id);
    assert.ok(ids.includes(stages[4].enemies[0]));
    assert.ok(stages[4].name.includes('Herói Azaroth'));
    assert.notEqual(stages[4].bossId, stages[9].bossId);
});

t('sem catálogo o cap.2 ainda monta as fases (usa mob do arco como vaga temporária)', () => {
    const stages = buildStages(az, 2);
    assert.equal(stages.length, STAGES_PER_WORLD);
    assert.ok(stages[4].enemies.every(Boolean));
    assert.equal(stages[4].name, CHAPTER2.worlds.azaroth.bosses[0].title);
});

t('globalStage: cap.1 = 1..120, cap.2 = 121..240', () => {
    assert.equal(globalStage('azaroth', 1, 1), 1);
    assert.equal(globalStage('azaroth', 20, 1), 20);
    assert.equal(globalStage('condor', 20, 1), 120);
    assert.equal(globalStage('azaroth', 1, 2), 121);
    assert.equal(globalStage('condor', 20, 2), 240);
});

t('Capítulo 2 só abre com os 6 mundos 20/20, e abre todos de uma vez', () => {
    LS.set(STORY_KEY, JSON.stringify({ azaroth: 20, condor: 20 }));
    assert.equal(story.chapterUnlocked(2), false);
    assert.equal(story.worldUnlocked(0, 2), false);
    const done = Object.fromEntries(WORLDS.map((w) => [w.id, STAGES_PER_WORLD]));
    LS.set(STORY_KEY, JSON.stringify(done));
    assert.equal(story.chapterUnlocked(2), true);
    WORLDS.forEach((w, i) => assert.equal(story.worldUnlocked(i, 2), true, `${w.id} não abriu`));
    assert.equal(story.clearedOf('azaroth', 2), 0, 'progresso do cap.2 é separado');
});

t('setCurrentStage persiste o chefe resolvido; getCurrentStage não precisa do catálogo', () => {
    LS.set(STORY_KEY, JSON.stringify(Object.fromEntries(WORLDS.map((w) => [w.id, 20]))));
    const boss = resolveChapter2Boss(az, 5, catalog);
    story.setCurrentStage('azaroth', 5, 2, boss);
    const raw = JSON.parse(SS.get('pocketStageNow'));
    assert.equal(raw.chapter, 2);
    assert.equal(raw.bossId, boss.id);
    const cur = story.getCurrentStage();
    assert.equal(cur.chapter, 2);
    assert.equal(cur.stage.enemies[0], boss.id);
    assert.equal(cur.stage.name, boss.name);
});

t('getStageSetup resolve com o catálogo do banco e o chefe entra com vida reforçada', () => {
    story.setCurrentStage('azaroth', 5, 2);   // sem override: o catálogo resolve
    const setup = story.getStageSetup([], catalog);
    assert.ok(setup.title.startsWith('Cap. 2'));
    const bossId = JSON.parse(SS.get('pocketStageNow')).bossId;
    assert.equal(bossId, resolveChapter2Boss(az, 5, catalog).id);
    const team = setup.enemyTeam(battleCatalog);
    assert.equal(team[0].id, bossId);
    const baseHp = catalog.find((c) => c.id === bossId).maxHp;
    assert.ok(team[0].maxHp > baseHp * 1.8, `vida do chefe não foi reforçada: ${team[0].maxHp}`);
    assert.equal(story.getCurrentStage().stage.enemies[0], bossId);
});

t('fase do cap.2 não quebra se o banco ainda não tiver os NPCs novos', () => {
    // NPCs novos têm `arc` igual ao nome do arco do Capítulo 2; o banco antigo só tem os outros.
    const newArcs = new Set(Object.values(CHAPTER2.worlds).flatMap(c2 => c2.arcs.map(a => a.name)));
    const oldNpcs = npcs.filter(n => !newArcs.has(n.arc));
    assert.ok(oldNpcs.length > 0);
    story.setCurrentStage('midgard', 1, 2);
    const setup = story.getStageSetup([], catalog);
    const team = setup.enemyTeam([...catalog, ...oldNpcs]);
    assert.equal(team.length, 3);
    assert.ok(!team.some(c => c.id === 'npc_mg_jotun_frost'));
    assert.ok(team.every(c => c.maxHp > 0));
});

t('poeira do chefe é paga uma única vez por fase', () => {
    LS.set(STORY_KEY, JSON.stringify({}));
    const before = getStardust();
    assert.equal(story.markChapter2Boss('azaroth', 5), true);
    addStardust(CHAPTER2.worlds.azaroth.bosses[0].stardust);
    assert.equal(getStardust(), before + 2);
    assert.equal(story.markChapter2Boss('azaroth', 5), false);
    assert.equal(JSON.parse(LS.get(STORY_KEY)).ch2Bosses['azaroth-5'], true);
});

t('chefes sobem comum → raro → épico → lendário e o lendário fica no último', () => {
    const mixed = [
        { ...char('z_legend', 'Lendário', 'azaroth'), rarity: 'legendary' },
        { ...char('a_common', 'Comum', 'azaroth'), rarity: 'normal' },
        { ...char('m_epic', 'Épico', 'azaroth'), rarity: 'epic' },
        { ...char('b_rare', 'Raro', 'azaroth'), rarity: 'rare' }
    ];
    const bosses = [5, 10, 15, 20].map(n => resolveChapter2Boss(az, n, mixed));
    assert.deepEqual(bosses.map(b => b.rarity), ['normal', 'rare', 'epic', 'legendary']);
    assert.equal(new Set(bosses.map(b => b.id)).size, 4);
    assert.equal(bosses.at(-1).id, 'z_legend');
});

t('sem épico no mundo, o 3º chefe usa o melhor degrau abaixo do lendário', () => {
    const sv = WORLDS.find(w => w.id === 'silversword');
    const poor = [
        { ...char('sv_l', 'Lendário SV', 'silversword'), rarity: 'legendary' },
        { ...char('sv_n', 'Comum SV', 'silversword'), rarity: 'normal' },
        { ...char('sv_r1', 'Raro SV 1', 'silversword'), rarity: 'rare' },
        { ...char('sv_r2', 'Raro SV 2', 'silversword'), rarity: 'rare' }
    ];
    const bosses = [5, 10, 15, 20].map(n => resolveChapter2Boss(sv, n, poor));
    assert.deepEqual(bosses.map(b => b.rarity), ['normal', 'rare', 'rare', 'legendary']);
    assert.equal(bosses.at(-1).id, 'sv_l');
});

t('cap.2: chefe intermediário não dá personagem lendário; último chefe dá', () => {
    const legend = { ...char('reward_legend', 'Prêmio Lendário', 'azaroth'),
        rarity: 'legendary', obtencao: ['historia'] };
    const full = [...catalog, ...npcs, legend];
    LS.set(STORY_KEY, JSON.stringify(Object.fromEntries(WORLDS.map(w => [w.id, 20]))));

    story.setCurrentStage('azaroth', 5, 2, resolveChapter2Boss(az, 5, full));
    story.getStageSetup([], full);   // catálogo usado no prêmio de chefe
    const before = getStardust();
    const midHtml = story.storyGameOver(true, [], 'btn');
    assert.equal(owns('reward_legend'), false, 'chefe intermediário entregou o lendário');
    assert.match(midHtml, /chefe intermediário/);
    assert.ok(getStardust() > before, 'chefe intermediário deve pagar poeira extra');

    story.setCurrentStage('azaroth', 20, 2, resolveChapter2Boss(az, 20, full));
    story.getStageSetup([], full);
    const finalHtml = story.storyGameOver(true, [], 'btn');
    assert.equal(owns('reward_legend'), true, 'último chefe não entregou o prêmio');
    assert.match(finalHtml, /Novo personagem/);
});

t('preview fixa os mesmos inimigos da luta', () => {
    const preview = story.previewStage('azaroth', 3, 1, battleCatalog, []);
    assert.ok(preview?.enemies.length === 3, 'preview não montou 3 inimigos');
    assert.deepEqual(preview.ids, JSON.parse(SS.get('pocketStageNow')).enemyIds);
    const setup = story.getStageSetup([], battleCatalog);
    assert.deepEqual(setup.enemyIds, preview.ids);
    assert.deepEqual(setup.enemyTeam(battleCatalog).map(c => c.id), preview.enemies.map(c => c.id));
});

Math.random = randomReal;
console.log('\nCapítulo 2: ok');
