// node test/seasonal-events.test.mjs — eventos sazonais: 60 fases do Natal (20/25/15),
// Papai Noel como chefe final, progresso isolado, pool dinâmico do Criador,
// Cristal Dimensional e loja de personagens/skins.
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

const { SEASONAL_EVENTS, eventActive, activeSeasonalEvents, upcomingSeasonalEvents,
         buildSeasonalStages, seasonalExtraCatalog, seasonalShopItems } = await import('../js/data/seasonal-events.js');
const { STORY_KEY, PROFILE_KEY, addCoins, addDimensionalCrystals, getProfile, owns, ownedSkinIds, grantChar } = await import('../js/core/save.js');
const { markSeasonalCleared, seasonalCleared, seasonalBossPaid, resetSeasonal } = await import('../js/core/seasonal-progress.js');
const { setSeasonalStage, seasonalPool, seasonalOdds, buySeasonalChest, seasonalOver,
         buySeasonalSkin, seasonalBalance } = await import('../js/modes/seasonal.js');
const { getCurrentStage, getStageSetup, storyGameOver, storyGauntletTotal, buildStoryGauntletWaveTeam } = await import('../js/modes/story.js');
const { availableOdds, fullOdds, rollChest } = await import('../js/core/chests.js');
const { personagensDeEventoGenerico } = await import('../js/core/acquisition.js');
const { coinsFor, enemyPoints } = await import('../js/core/progression.js');
const { normalize } = await import('../js/engine/effects.js');
const { Battle } = await import('../js/engine/battle.js');
const { MECHANICS, describeMechanic } = await import('../js/engine/mechanics.js');

const ev = SEASONAL_EVENTS.find(e => e.id === 'natal');
const CHARS = JSON.parse(fs.readFileSync(new URL('../json/personagens.json', import.meta.url), 'utf8'));
const NPCS = JSON.parse(fs.readFileSync(new URL('../json/npcs.json', import.meta.url), 'utf8'));

// Fichas "criadas no Criador" em memória: o evento não tem personagens comuns embutidos.
const EVENT_CHARS = [
    { id: 'char_natal_criado_raro', name: 'Noel de Teste', rarity: 'rare', level: 1,
      role: 'Fofo', types: ['Agua'], image: '', hp: 30, maxHp: 30, atk: 10, crit: 5, eva: 5,
      skills: [], obtencao: ['evento'], eventId: 'natal' },
    { id: 'char_natal_criado_epico', name: 'Renata de Teste', rarity: 'epic', level: 1,
      role: 'Lutador', types: ['Fogo'], image: '', hp: 36, maxHp: 36, atk: 13, crit: 8, eva: 6,
      skills: [], obtencao: ['evento'], eventId: 'natal' }
];
const EVENT_IDS = EVENT_CHARS.map(c => c.id);
const COMMON_EVENT_CHAR = {
    id: 'char_natal_criado_comum', name: 'Duende de Teste', rarity: 'normal', level: 1,
    role: 'Selvagem', types: ['Terra'], image: '', hp: 30, maxHp: 30, atk: 10, crit: 5, eva: 5,
    skills: [], obtencao: ['evento'], eventId: 'natal'
};

// Fichas natalinas que já existem no Firestore (resumo para os testes de loja/preview).
const NATAL_DB_CHARS = [
    { id: 'lalatina_rena', name: 'Lalatina Rena', rarity: 'rare', role: 'Fofo', types: ['Eletrico'],
      hp: 45, maxHp: 45, atk: 10, crit: 1, eva: 16, image: '', skills: [], obtencao: ['evento'], eventId: 'natal' },
    { id: 'kuai_liang_boneco_de_neve', name: 'Kuai Liang (Boneco de neve)', rarity: 'rare', role: 'Mecanico', types: ['Agua'],
      hp: 25, maxHp: 25, atk: 13, crit: 1, eva: 21, image: '', skills: [], obtencao: ['evento'], eventId: 'natal' },
    { id: 'testr', name: 'A coisa', rarity: 'rare', role: 'Magico', types: ['Vento'],
      hp: 25, maxHp: 25, atk: 13, crit: 1, eva: 21, image: '', skills: [], obtencao: ['evento'], eventId: 'natal' },
    { id: 'o_homem_do_saco', name: 'O Homem Do Saco', rarity: 'legendary', role: 'Fofo', types: ['Luz'],
      hp: 110, maxHp: 110, atk: 5, crit: 1, eva: 26, image: '', skills: [], obtencao: ['evento'], eventId: 'natal' }
];
const MIXED = [
    ...CHARS,
    ...EVENT_CHARS,
    { id: 'char_natal_com_baul', name: 'Não é do evento', rarity: 'rare', obtencao: ['baul'], eventId: 'natal' },
    { id: 'char_natal_sem_marca', name: 'Sem marcação', rarity: 'rare', eventId: 'natal' },
    { id: 'char_outro_evento', name: 'De outro evento', rarity: 'rare', obtencao: ['evento'], eventId: 'outra' }
];
const SHOP_CATALOG = [...MIXED, ...NATAL_DB_CHARS];
const t = (name, fn) => { fn(); console.log('ok -', name); };

t('Natal abre em dezembro e fecha depois do Ano Novo', () => {
    assert.equal(eventActive(ev, new Date('2026-11-20T12:00:00')), false);
    assert.equal(eventActive(ev, new Date('2026-12-20T00:00:00')), true);
    assert.equal(eventActive(ev, new Date('2026-12-25T12:00:00')), true);
    assert.equal(eventActive(ev, new Date('2027-01-06T23:00:00')), true);
    assert.equal(eventActive(ev, new Date('2027-01-07T00:00:00')), false);
    assert.deepEqual(activeSeasonalEvents(new Date('2026-12-25T12:00:00')).map(e => e.id), ['natal']);
});

t('fora da janela, o evento aparece como próximo com a contagem certa', () => {
    const up = upcomingSeasonalEvents(new Date('2026-11-20T12:00:00'));
    assert.equal(up[0].ev.id, 'natal');
    assert.equal(up[0].days, 30);
});

t('mapa do Natal tem 60 fases em 12 arcos, seis chefes e fundo próprio', () => {
    const stages = buildSeasonalStages(ev);
    assert.equal(stages.length, 60);
    assert.equal(ev.world.arcs.length, 12);
    assert.equal(stages.filter(s => s.boss).length, 6);
    assert.deepEqual(stages.map(s => s.seasonalId), Array(60).fill('natal'));
    assert.equal(stages[0].bg, 'evento-natal');
    assert.deepEqual(stages.map(s => s.n), Array.from({ length: 60 }, (_, i) => i + 1));
    assert.deepEqual(stages.filter(s => s.boss).map(s => s.n), [10, 20, 30, 40, 50, 60]);
    assert.equal(stages[9].name, 'Boneco de Neve Gigante');
    assert.equal(stages[59].name, 'Papai Noel');
    assert.equal(stages[59].enemies[0], 'papai_noel');
    assert.equal(stages[0].enemyG, 5);
    assert.equal(stages[38].enemyG, 43);   // fase 39 mantém a curva normal
    assert.equal(stages[39].enemyG, 35);   // fase 40: -20% sobre 44
    assert.equal(stages[40].enemyG, 36);   // fase 41: -20% sobre 45
    assert.equal(stages[44].enemyG, 39);   // fase 45: fim do médio
    assert.equal(stages[45].enemyG, 40);   // fase 46: endgame começa acima, sem degrau negativo
    assert.equal(stages[59].enemyG, 52);   // fase 60: -20% sobre 65
    // Bônus extra dos chefes a partir da fase 40 também cai 20%.
    assert.equal(stages[39].bonusPts, 8);
    assert.deepEqual(stages[39].extra, { npc_mg_draugr: 8 });
    assert.equal(stages[49].bonusPts, 10);
    assert.equal(stages[59].bonusPts, 12);
    assert.deepEqual(stages[59].extra, { papai_noel: 12 });
    for (const s of stages) {
        assert.equal(new Set(s.enemies).size, 3, `fase ${s.n} tem inimigos repetidos`);
    }
});

t('dificuldade: 20 fáceis, 25 médias e 15 endgame (Mestre)', () => {
    const stages = buildSeasonalStages(ev);
    assert.deepEqual([...new Set(stages.slice(0, 20).map(s => s.level))], [1]);
    assert.deepEqual([...new Set(stages.slice(20, 45).map(s => s.level))], [2]);
    assert.deepEqual([...new Set(stages.slice(45, 60).map(s => s.level))], [4]);
    assert.deepEqual([...new Set(stages.slice(0, 20).map(s => s.tier))], ['facil']);
    assert.deepEqual([...new Set(stages.slice(20, 45).map(s => s.tier))], ['medio']);
    assert.deepEqual([...new Set(stages.slice(45, 60).map(s => s.tier))], ['endgame']);
});

t('personagens do evento entram nas lutas como inimigos', () => {
    const stages = buildSeasonalStages(ev);
    const inimigos = new Set(stages.flatMap(s => s.enemies));
    for (const id of ['lalatina_rena', 'kuai_liang_boneco_de_neve', 'testr', 'o_homem_do_saco']) {
        assert.equal(inimigos.has(id), true, `${id} nunca aparece como inimigo`);
    }
});

t('arcos têm 5 NPCs distintos e as 5 fases do arco não repetem a mesma tropa', () => {
    const stages = buildSeasonalStages(ev);
    const known = new Set([...NPCS, ...NATAL_DB_CHARS, ...seasonalExtraCatalog(ev)].map(c => c.id));
    for (const [i, arc] of ev.world.arcs.entries()) {
        assert.equal(arc.mobs.length, 5, `${arc.name}: 5 mobs`);
        assert.equal(new Set(arc.mobs).size, 5, `${arc.name}: sem repetidos`);
        for (const id of arc.mobs) assert.ok(known.has(id), `${arc.name}: ${id} existe no catálogo`);
        const lineups = stages.slice(i * 5, i * 5 + 5).map(s => [...s.enemies].sort().join('|'));
        assert.equal(new Set(lineups).size, 5, `${arc.name}: tropas repetidas`);
    }
    for (const id of ['npc_natal_goblin', 'npc_natal_elfo_miro', 'npc_natal_maquina_brinquedos', 'npc_natal_rena']) {
        assert.ok(ev.world.arcs.filter(a => a.mobs.includes(id)).length >= 2, `${id} espalhado pelos arcos`);
    }
});

t('Papai Noel tem ficha própria válida no motor', () => {
    const santa = seasonalExtraCatalog(ev).find(c => c.id === 'papai_noel');
    assert.ok(santa && santa.skills.length === 3);
    assert.deepEqual((santa.mechanics || []).map(m => m.type), ['giftbag', 'sleighGuard', 'phase']);
    assert.equal(santa.boss, undefined, 'Papai Noel colecionável não leva a marca de chefe');
    for (const d of santa.mechanics) {
        assert.ok(MECHANICS[d.type], `mecânica ${d.type} registrada`);
        assert.equal(typeof describeMechanic(d), 'string');
        assert.ok(describeMechanic(d).length > 0);
        for (const ef of d.effects || []) assert.doesNotThrow(() => normalize({ ...ef }), `${d.type}: efeito ${ef.type}`);
    }
    for (const sk of santa.skills) for (const ef of sk.effects || []) normalize({ ...ef });
    const dummy = { id: 'dummy', name: 'Dummy', hp: 999, maxHp: 999, atk: 2, crit: 0, eva: 0,
        rarity: 'normal', role: 'lutador', types: ['Neutro'], skills: [] };
    const b = new Battle([santa], [dummy], { seed: 1 });
    for (const mech of ['giftbag', 'sleighGuard', 'phase'])
        assert.ok(b.player('a').mods.some(m => m.data?.mech === mech), `mecânica ${mech} instalada`);
    for (let i = 0; i < 3; i++) {
        b.player('a').energy = 100;
        assert.equal(b.useSkill('a', i), true);
        for (let t = 0; t < 5; t++) b.tick(1000);
    }
    assert.ok(b.player('b').fighter.hp < 999, 'as habilidades causaram dano');
});

t('prêmio por fase: 20 / 40 / 80 cristais, 50 nos chefes 40 e 50, 200 na final', () => {
    const stages = buildSeasonalStages(ev);
    assert.equal(stages.filter(s => s.crystalReward === 20).length, 20);
    assert.equal(stages.filter(s => s.crystalReward === 40).length, 24);
    assert.equal(stages.filter(s => s.crystalReward === 80).length, 13);
    assert.equal(stages.filter(s => s.crystalReward === 50).length, 2);
    assert.equal(stages[59].crystalReward, 200);
    assert.equal(stages.reduce((a, s) => a + s.crystalReward, 0), 2700);
    assert.equal(stages.reduce((a, s) => a + Math.max(1, Math.round(s.crystalReward * 0.3)), 0), 810);
});

t('progresso do evento não mexe no pocketStory dos capítulos', () => {
    localStorage.setItem(STORY_KEY, JSON.stringify({ azaroth: 12, ch2: { azaroth: 4 }, ch2Bosses: { 'azaroth-5': true } }));
    markSeasonalCleared('natal', 3);
    const d = JSON.parse(localStorage.getItem(STORY_KEY));
    assert.equal(d.azaroth, 12);
    assert.equal(d.ch2.azaroth, 4);
    assert.equal(d.ch2Bosses['azaroth-5'], true);
    assert.equal(d.eventos.natal.cleared, 3);
    assert.equal(seasonalCleared('natal'), 3);
});

t('seletor e motor resolvem a fase sazonal pelo seasonalId', () => {    setSeasonalStage(ev, 10);
    const cur = getCurrentStage();
    assert.equal(cur.seasonal.id, 'natal');
    assert.equal(cur.world.name, 'Vila do Natal');
    assert.equal(cur.stage.boss, true);
    const setup = getStageSetup([], [...NPCS]);
    assert.match(setup.title, /Natal Mágico/);
    assert.equal(setup.enemyIds[0], 'npc_mg_jotun_frost');
    assert.equal(setup.bg, 'evento-natal');
    assert.equal(setup.level, 1);                                   // 1º chefe: Fácil
    assert.equal(setup.bonusPoints, enemyPoints(15, true) + 4);

    setSeasonalStage(ev, 60);
    const finalSetup = getStageSetup([], [...NPCS, ...MIXED]);
    assert.equal(finalSetup.level, 4);                              // fase final: Mestre
    assert.equal(finalSetup.enemyIds[0], 'papai_noel');
    assert.equal(finalSetup.bonusPoints, enemyPoints(52, true) + 12);
    const team = finalSetup.enemyTeam([...NPCS, ...MIXED]);
    assert.equal(team[0].id, 'papai_noel');                          // ficha extra injetada pelo story.js
    assert.deepEqual((team[0].mechanics || []).map(m => m.type), ['giftbag', 'sleighGuard', 'phase']);
    // Escala nerfada a partir da fase 40: o HP do chefe final fica abaixo do antigo (>1000).
    assert.ok(team[0].maxHp > 300 && team[0].maxHp < 1000, `HP do Papai Noel: ${team[0].maxHp}`);
});

t('algumas fases do evento têm 1-3 levas como no Modo História', () => {
    const total = (n) => { setSeasonalStage(ev, n); return storyGauntletTotal(getCurrentStage().stage, 1); };
    assert.equal(total(3), 1);
    assert.equal(total(4), 2);        // múltiplo de 4: 2 equipes
    assert.equal(total(7), 3);        // múltiplo de 7: 3 equipes
    assert.equal(total(20), 1, 'chefe não tem levas extras');

    setSeasonalStage(ev, 4);
    const full = [...NPCS, ...MIXED, ...NATAL_DB_CHARS];   // todos os mobs do 1º arco existem
    const wave2 = buildStoryGauntletWaveTeam([], full, 2);
    assert.ok(wave2?.team?.length, 'leva 2 monta um time');
    assert.equal(wave2.team.length, 3);
    const wave1Ids = getStageSetup([], full).enemyTeam(full).map(f => f.id);
    assert.notDeepEqual(wave2.team.map(f => f.id), wave1Ids, 'a leva 2 não repete a 1');
});

t('pool vem do Criador: nada embutido, nada de baú/time inicial/história/coliseu', () => {
    assert.equal(CHARS.some(c => String(c.id).startsWith('char_natal_')), false);
    assert.deepEqual(seasonalPool(ev, MIXED).map(c => c.id), EVENT_IDS);
    assert.deepEqual(seasonalPool(ev, []), []);
    const withSanta = [...MIXED, ...seasonalExtraCatalog(ev)];
    assert.deepEqual(seasonalPool(ev, withSanta).map(c => c.id), [...EVENT_IDS, 'papai_noel'],
        'Papai Noel é colecionável; os NPCs com noReward ficam de fora');
});

t('emboscada/minichefe não rouba personagens exclusivos do evento sazonal', () => {
    const exclusivos = seasonalPool(ev, MIXED).map(c => c.id);
    const genericos = personagensDeEventoGenerico(MIXED).map(c => c.id);
    assert.deepEqual(exclusivos, EVENT_IDS);
    assert.equal(genericos.some(id => exclusivos.includes(id)), false);
    assert.equal(genericos.includes('char_natal_sem_marca'), false);
    assert.equal(genericos.includes('char_outro_evento'), false);
    const js = fs.readFileSync(new URL('../js/modes/events.js', import.meta.url), 'utf8');
    assert.match(js, /personagensDeEventoGenerico\(CATALOG\)/);
    assert.doesNotMatch(js, /personagensPor\(CATALOG,\s*'evento'\)/);
});

t('chances e sorteio usam só a raridade dos personagens do evento', () => {
    const pool = seasonalPool(ev, MIXED);
    const odds = seasonalOdds(ev, MIXED);
    assert.deepEqual(odds.map(o => o.rarity), ['rare', 'epic']);
    assert.deepEqual(availableOdds(ev.chest, pool, 'evento').map(o => o.rarity), odds.map(o => o.rarity));
    assert.equal(rollChest(ev.chest, pool, () => 0, 'evento').id, EVENT_IDS[0]);            // 0 cai no raro
    assert.deepEqual(rollChest(ev.chest, pool, () => 0.99, 'evento'), { special: 'coal' });  // especiais também saem
    assert.equal(rollChest(ev.chest, pool, () => 0.15, 'evento').id, EVENT_IDS[0]);         // 0.15 também cai no raro

    // Comum também entra no sorteio; as chances completas somam 100% quando há todas as raridades.
    const allRarities = seasonalPool(ev, [...MIXED, ...NATAL_DB_CHARS, COMMON_EVENT_CHAR]);
    const full = fullOdds(ev.chest, allRarities, 'evento');
    assert.deepEqual(full.map(o => [o.rarity, o.pct]), [
        ['normal', 30], ['rare', 30], ['epic', 15], ['legendary', 5], ['coins', 15], ['coal', 5]
    ]);
    assert.equal(rollChest(ev.chest, allRarities, () => 0.05, 'evento').id, COMMON_EVENT_CHAR.id);
    assert.deepEqual(rollChest(ev.chest, allRarities, () => 0.99, 'evento'), { special: 'coal' });
});

t('página de eventos mostra tiers, loja e a moeda exclusiva', () => {
    const html = fs.readFileSync(new URL('../pages/eventos.html', import.meta.url), 'utf8');
    assert.doesNotMatch(html, /mergeSeasonalCatalog|rewardIds|ev\.rewards|getProfile\(\)\.coins|🪙/);
    assert.match(html, /DIMENSIONAL_CRYSTAL/);
    assert.match(html, /seasonalPool\(ev, catalog\)/);
    assert.match(html, /seasonalShopItems/);
    assert.doesNotMatch(html, /data-buy-char/);   // loja de cristais: só skins
    assert.match(html, /data-buy-skin/);
    assert.match(html, /ev\.tiers \|\|/);
    assert.match(html, /const playable = !!ev && activeIds\.has\(ev\.id\);/);
    assert.doesNotMatch(html, /activeIds\.has\(ev\.id\) \|\| previewId === ev\.id/);
    assert.match(html, /disabled = !playable \|\| !unlocked/);
    assert.match(html, /playable && pool\.length && crystals >= ev\.chest\.price/);
    assert.match(html, /Só vitrine/);
});

t('Criador permite marcar o evento específico da ficha', () => {
    const html = fs.readFileSync(new URL('../pages/criador.html', import.meta.url), 'utf8');
    const js = fs.readFileSync(new URL('../js/pages/criador.js', import.meta.url), 'utf8');
    assert.match(html, /id="eventoId"/);
    assert.match(js, /\$\('eventoId'\)\.value/);
    assert.match(js, /eventId \? \{ eventId \}/);
});

t('baú do evento cobra só Cristal Dimensional e devolve cristal no repetido', () => {
    localStorage.removeItem(PROFILE_KEY);
    addCoins(50);                                   // moeda comum não pode ser gasta aqui
    const poor = buySeasonalChest(ev, MIXED, () => 0.15);
    assert.equal(poor.ok, false);
    assert.equal(poor.reason, 'crystals');
    assert.equal(getProfile().coins, 50);

    addDimensionalCrystals(500);
    const first = buySeasonalChest(ev, MIXED, () => 0.15);   // 0.15 cai no raro, não no carvão
    assert.equal(first.ok, true);
    assert.equal(first.char.id, EVENT_IDS[0]);
    assert.equal(owns(EVENT_IDS[0]), true);
    assert.equal(getProfile().dimensionalCrystals, 500 - ev.chest.price);
    assert.equal(getProfile().coins, 50);
    assert.equal(getProfile().stardust || 0, 0);

    const again = buySeasonalChest(ev, MIXED, () => 0.15);
    assert.equal(again.isNew, false);
    assert.equal(again.refund, Math.round(ev.chest.price * 0.25));
    assert.equal(getProfile().dimensionalCrystals, 500 - 2 * ev.chest.price + again.refund);
    assert.equal(getProfile().stardust || 0, 0);
});

t('chefe do evento não dá personagem: só cristais (personagens vêm do baú)', () => {
    const before = getProfile().dimensionalCrystals;
    const prize = buildSeasonalStages(ev, MIXED).find(s => s.n === 10).crystalReward;
    setSeasonalStage(ev, 10);
    getStageSetup([], [...NPCS, ...MIXED]);          // preenche o catálogo usado no storyGameOver
    const html = storyGameOver(true, [], 'btn');
    assert.doesNotMatch(html, /se juntou a você/);
    assert.doesNotMatch(html, new RegExp(EVENT_CHARS[1].name));
    assert.equal(seasonalBossPaid('natal', 10), true);   // chefe continua marcado como vencido
    assert.equal(seasonalCleared('natal'), 10);
    assert.equal(owns(EVENT_IDS[1]), false);
    assert.equal(getProfile().dimensionalCrystals, before + prize);
});

t('baú do evento também sorteia carvão, moedas e personagem comum', () => {
    localStorage.removeItem(PROFILE_KEY);
    addDimensionalCrystals(1000);
    // Odds: comum 30, raro 30, épico 15, lendário 5, moedas 15, carvão 5
    // (a pool do teste não tem comum nem lendário, então os pesos são renormalizados).
    const coal = buySeasonalChest(ev, MIXED, () => 0.99);
    assert.equal(coal.ok, true);
    assert.equal(coal.special, 'coal');
    assert.equal(getProfile().coal, 1);
    assert.equal(getProfile().coins, 0);

    const coins = buySeasonalChest(ev, MIXED, () => 0.7);
    assert.equal(coins.ok, true);
    assert.equal(coins.special, 'coins');
    assert.equal(ev.chest.coinAmount, 500);
    assert.equal(getProfile().coins, 500);
    assert.equal(coins.rewardText, '+500 moedas');

    const common = buySeasonalChest(ev, [...MIXED, COMMON_EVENT_CHAR], () => 0.05);
    assert.equal(common.ok, true);
    assert.equal(common.char.id, COMMON_EVENT_CHAR.id);
    assert.equal(owns(COMMON_EVENT_CHAR.id), true);
});

t('fases pagam 20/40/80/200 na primeira vez e 30% na repetição', () => {
    localStorage.removeItem(PROFILE_KEY);
    resetSeasonal('natal');
    // Chama seasonalOver direto: storyGameOver guarda o HTML em cache por stage e não pagaria
    // duas vezes a mesma fase dentro do mesmo módulo (o jogo recarrega a página entre lutas).
    const win = (n) => seasonalOver({ win: true, event: ev, stage: buildSeasonalStages(ev)[n - 1], ids: [], catalog: MIXED });
    win(1);   assert.equal(getProfile().dimensionalCrystals, 20);
    win(1);   assert.equal(getProfile().dimensionalCrystals, 26);   // 30% de 20 = 6
    win(21);  assert.equal(getProfile().dimensionalCrystals, 66);
    win(46);  assert.equal(getProfile().dimensionalCrystals, 146);   // fase 46+: endgame paga 80
    win(60);  assert.equal(getProfile().dimensionalCrystals, 346);
    assert.equal(seasonalCleared('natal'), 60);
    assert.equal(seasonalBalance(), 346);
});

t('loja de cristais vende só skins do banco; personagens vêm do baú', () => {
    localStorage.removeItem(PROFILE_KEY);
    addDimensionalCrystals(200);
    const shop = seasonalShopItems(ev, SHOP_CATALOG);
    assert.equal(shop.chars.length, 0, 'a loja não vende personagens');
    assert.equal(shop.skins.length, 0, 'nada de skins embutidas no código: só as cadastradas no Criador');
    assert.equal(buySeasonalSkin(ev, 'skin_natal_rena_rudolph').reason, 'empty', 'a skin antiga embutida não existe mais');
    assert.equal(getProfile().dimensionalCrystals, 200);
});

// Skins criadas no Criador com eventId: saem da loja comum e entram na vitrine do evento.
const DB_SKINS = [
    { id: 'skin_db_natal_rena', name: 'Rena de Natal', charId: 'lalatina_rena', image: 'img/skins/rena_natal.png',
      price: 60, eventId: 'natal' },
    { id: 'skin_db_natal_outro', name: 'Skin de outro personagem', charId: 'testr', price: 25, eventId: 'natal' },
    { id: 'skin_db_comum', name: 'Skin comum', charId: 'testr', price: 5 },
    { id: 'skin_db_outra', name: 'Skin de outro evento', charId: 'testr', price: 70, eventId: 'outra' }
];

t('skins do banco marcadas com eventId entram só na loja daquele evento', () => {
    const shop = seasonalShopItems(ev, SHOP_CATALOG, DB_SKINS);
    const ids = shop.skins.map(s => s.id);
    assert.equal(ids.includes('skin_db_natal_rena'), true);
    assert.equal(ids.includes('skin_db_natal_outro'), true);
    assert.equal(ids.includes('skin_db_comum'), false);
    assert.equal(ids.includes('skin_db_outra'), false);
    const db = shop.skins.find(s => s.id === 'skin_db_natal_rena');
    assert.equal(db.price, 60);
    assert.equal(db.eventId, 'natal');
    assert.equal(db.fromDb, true);
    assert.equal(shop.skins.filter(s => s.eventId === 'natal').length, 2);  // só as 2 do banco (nada embutido)
});

t('compra de skin de evento do banco gasta Cristal e ativa no dono', () => {
    localStorage.removeItem(PROFILE_KEY);
    addDimensionalCrystals(500);
    grantChar(SHOP_CATALOG.find(c => c.id === 'lalatina_rena'));   // dono da skin na coleção
    const bought = buySeasonalSkin(ev, 'skin_db_natal_rena', DB_SKINS);
    assert.equal(bought.ok, true);
    assert.equal(ownedSkinIds().includes('skin_db_natal_rena'), true);
    assert.equal(getProfile().activeSkins.lalatina_rena, 'skin_db_natal_rena');
    assert.equal(getProfile().dimensionalCrystals, 500 - 60);
    assert.equal(buySeasonalSkin(ev, 'skin_db_natal_rena', DB_SKINS).reason, 'owned');
    assert.equal(buySeasonalSkin(ev, 'skin_db_comum', DB_SKINS).reason, 'empty', 'skin comum não é vendida no evento');
});

t('Criador de skins grava eventId; página de skins bloqueia compra por poeira', () => {
    const creatorJs = fs.readFileSync(new URL('../js/pages/criador-skin.js', import.meta.url), 'utf8');
    const creatorHtml = fs.readFileSync(new URL('../pages/criador-skin.html', import.meta.url), 'utf8');
    assert.match(creatorHtml, /id="eventoId"/);
    assert.match(creatorJs, /eventId: \$\('eventoId'\)\.value/);
    assert.match(creatorJs, /getSeasonalEvent\(s\.eventId\)/);
    assert.match(creatorJs, /jogaveis\(r\?\.list\)/);

    const skinsJs = fs.readFileSync(new URL('../js/pages/skins.js', import.meta.url), 'utf8');
    assert.match(skinsJs, /!s\.eventId \|\| owned\.has\(s\.id\)/);
    assert.match(skinsJs, /Só na loja de/);
    assert.match(skinsJs, /if \(s\.eventId\) \{ toast/);

    const eventosHtml = fs.readFileSync(new URL('../pages/eventos.html', import.meta.url), 'utf8');
    assert.match(eventosHtml, /getCharacters, getSkins/);
    assert.match(eventosHtml, /seasonalShopItems\(ev, catalog, skinCatalog\)/);
    assert.match(eventosHtml, /buySeasonalSkin\(ev, b\.dataset\.buySkin, skins\)/);
});

t('skins/eventos/criador usam allowlist de imagem e validam upload', () => {
    const skinsJs = fs.readFileSync(new URL('../js/pages/skins.js', import.meta.url), 'utf8');
    assert.match(skinsJs, /import\s*\{[^}]*\bimgSrc\b[^}]*\}\s*from\s*['"]\.\.\/ui\/img\.js['"]/);
    assert.match(skinsJs, /<img src="\$\{esc\(imgSrc\(img\)\)\}"/);
    // Skin de evento comprada mostra "sua/ativa", não "Exclusiva de".
    assert.match(skinsJs, /\$\{owned \? `<div class="tag-ok">\$\{active \? '✓ ativa' : '✔ sua'\}<\/div>` : ev \?/);
    assert.match(skinsJs, /if \(!activateSkin\(s\.charId, isActive \? null : s\.id\)\)/);

    const creatorJs = fs.readFileSync(new URL('../js/pages/criador-skin.js', import.meta.url), 'utf8');
    const creatorHtml = fs.readFileSync(new URL('../pages/criador-skin.html', import.meta.url), 'utf8');
    assert.match(creatorJs, /import\s*\{[^}]*\bsafeImageUrl\b[^}]*\}\s*from\s*['"]\.\.\/ui\/img\.js['"]/);
    assert.match(creatorJs, /seasonalExtraCatalog\(ev\)/);
    assert.match(creatorJs, /!safeImageUrl\(img\)/);
    assert.match(creatorJs, /if \(uploading\)/);
    assert.doesNotMatch(creatorHtml, /aceita qualquer URL/);
    assert.match(creatorHtml, /https:\/\//);

    const eventosHtml = fs.readFileSync(new URL('../pages/eventos.html', import.meta.url), 'utf8');
    assert.match(eventosHtml, /import\s*\{[^}]*\bimgSrc\b[^}]*\bsafeImageUrl\b[^}]*\}\s*from\s*['"]\.\/js\/ui\/img\.js['"]/);
    assert.doesNotMatch(eventosHtml, /<img[^>]*src="\$\{esc\((?:image|e\.image|c\.image|s\.image|ev\.image)\)\}"/,
        'página de eventos não pode montar <img> com URL crua');
    assert.match(eventosHtml, /safeImageUrl\(image\)/);
    assert.match(eventosHtml, /purchaseModal\('🎀 NOVA SKIN!', r\.skin\.name, r\.skin\.image\)/);

    const docs = fs.readFileSync(new URL('../docs/firestore-skins.md', import.meta.url), 'utf8');
    assert.doesNotMatch(docs, /O campo aceita http\(s\):/);
    assert.match(docs, /links `http:\/\/` são recusados/);
});

console.log('eventos sazonais ok');
process.exit(0);
