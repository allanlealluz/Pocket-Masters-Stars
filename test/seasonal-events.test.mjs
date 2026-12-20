// node test/seasonal-events.test.mjs — eventos sazonais: 60 fases do Natal (20/20/20),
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
const { STORY_KEY, PROFILE_KEY, addCoins, addDimensionalCrystals, getProfile, owns, ownedSkinIds } = await import('../js/core/save.js');
const { markSeasonalCleared, seasonalCleared, seasonalBossPaid, resetSeasonal } = await import('../js/core/seasonal-progress.js');
const { setSeasonalStage, seasonalPool, seasonalOdds, buySeasonalChest, seasonalOver,
         buySeasonalChar, buySeasonalSkin, seasonalBalance } = await import('../js/modes/seasonal.js');
const { getCurrentStage, getStageSetup, storyGameOver, storyGauntletTotal, buildStoryGauntletWaveTeam } = await import('../js/modes/story.js');
const { availableOdds, rollChest } = await import('../js/core/chests.js');
const { personagensDeEventoGenerico } = await import('../js/core/acquisition.js');
const { coinsFor, enemyPoints } = await import('../js/core/progression.js');
const { normalize } = await import('../js/engine/effects.js');
const { Battle } = await import('../js/engine/battle.js');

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
    assert.equal(stages[0].enemyG, 32);
    assert.equal(stages[59].enemyG, 504);
    for (const s of stages) {
        assert.equal(new Set(s.enemies).size, 3, `fase ${s.n} tem inimigos repetidos`);
    }
});

t('dificuldade: 20 fáceis, 20 médias e 20 endgame (Mestre)', () => {
    const stages = buildSeasonalStages(ev);
    assert.deepEqual([...new Set(stages.slice(0, 20).map(s => s.level))], [1]);
    assert.deepEqual([...new Set(stages.slice(20, 40).map(s => s.level))], [2]);
    assert.deepEqual([...new Set(stages.slice(40, 60).map(s => s.level))], [4]);
    assert.deepEqual([...new Set(stages.slice(0, 20).map(s => s.tier))], ['facil']);
    assert.deepEqual([...new Set(stages.slice(20, 40).map(s => s.tier))], ['medio']);
    assert.deepEqual([...new Set(stages.slice(40, 60).map(s => s.tier))], ['endgame']);
});

t('personagens do evento entram nas lutas como inimigos', () => {
    const stages = buildSeasonalStages(ev);
    const inimigos = new Set(stages.flatMap(s => s.enemies));
    for (const id of ['lalatina_rena', 'kuai_liang_boneco_de_neve', 'testr', 'o_homem_do_saco']) {
        assert.equal(inimigos.has(id), true, `${id} nunca aparece como inimigo`);
    }
});

t('Papai Noel tem ficha própria válida no motor', () => {
    const santa = seasonalExtraCatalog(ev).find(c => c.id === 'papai_noel');
    assert.ok(santa && santa.shopOnly && santa.skills.length === 3);
    for (const sk of santa.skills) for (const ef of sk.effects || []) normalize({ ...ef });
    const dummy = { id: 'dummy', name: 'Dummy', hp: 999, maxHp: 999, atk: 2, crit: 0, eva: 0,
        rarity: 'normal', role: 'lutador', types: ['Neutro'], skills: [] };
    const b = new Battle([santa], [dummy], { seed: 1 });
    for (let i = 0; i < 3; i++) {
        b.player('a').energy = 100;
        assert.equal(b.useSkill('a', i), true);
        for (let t = 0; t < 5; t++) b.tick(1000);
    }
    assert.ok(b.player('b').fighter.hp < 999, 'as habilidades causaram dano');
});

t('prêmio por fase: 20 / 40 / 80 cristais e 200 na batalha final', () => {
    const stages = buildSeasonalStages(ev);
    assert.equal(stages.filter(s => s.crystalReward === 20).length, 20);
    assert.equal(stages.filter(s => s.crystalReward === 40).length, 20);
    assert.equal(stages.filter(s => s.crystalReward === 80).length, 19);
    assert.equal(stages[59].crystalReward, 200);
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
    assert.equal(setup.bonusPoints, enemyPoints(104, true) + 4);

    setSeasonalStage(ev, 60);
    const finalSetup = getStageSetup([], [...NPCS, ...MIXED]);
    assert.equal(finalSetup.level, 4);                              // fase final: Mestre
    assert.equal(finalSetup.enemyIds[0], 'papai_noel');
    assert.equal(finalSetup.bonusPoints, enemyPoints(504, true) + 15);
    const team = finalSetup.enemyTeam([...NPCS, ...MIXED]);
    assert.equal(team[0].id, 'papai_noel');                          // ficha extra injetada pelo story.js
    assert.ok(team[0].maxHp > 1000, `HP do Papai Noel: ${team[0].maxHp}`);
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
    assert.equal(seasonalPool(ev, withSanta).some(c => c.id === 'papai_noel'), false, 'Papai Noel é só da loja');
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
    assert.deepEqual(rollChest(ev.chest, pool, () => 0, 'evento'), { special: 'coal' });   // especiais também saem
    assert.equal(rollChest(ev.chest, pool, () => 0.15, 'evento').id, EVENT_IDS[0]);       // 0.15 cai no raro
});

t('página de eventos mostra tiers, loja e a moeda exclusiva', () => {
    const html = fs.readFileSync(new URL('../pages/eventos.html', import.meta.url), 'utf8');
    assert.doesNotMatch(html, /mergeSeasonalCatalog|rewardIds|ev\.rewards|getProfile\(\)\.coins|🪙/);
    assert.match(html, /DIMENSIONAL_CRYSTAL/);
    assert.match(html, /seasonalPool\(ev, catalog\)/);
    assert.match(html, /seasonalShopItems/);
    assert.match(html, /data-buy-char/);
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

t('chefe do evento dá o próximo personagem do Criador dentro do prêmio da fase', () => {
    const before = getProfile().dimensionalCrystals;
    const prize = buildSeasonalStages(ev, MIXED).find(s => s.n === 10).crystalReward;
    setSeasonalStage(ev, 10);
    getStageSetup([], [...NPCS, ...MIXED]);          // preenche o catálogo usado no storyGameOver
    const html = storyGameOver(true, [], 'btn');
    assert.match(html, new RegExp(EVENT_CHARS[1].name));
    assert.doesNotMatch(html, /Cristal Dimensional de bônus/);   // prêmio já embutido em crystalReward
    assert.equal(seasonalBossPaid('natal', 10), true);
    assert.equal(seasonalCleared('natal'), 10);
    assert.equal(owns(EVENT_IDS[1]), true);
    assert.equal(getProfile().dimensionalCrystals, before + prize);
});

t('baú do evento também sorteia carvão e moedas', () => {
    localStorage.removeItem(PROFILE_KEY);
    addDimensionalCrystals(1000);
    // Ordem das odds: coal (10%), raro (60%), épico (20%), moedas (10%) com a pool do teste.
    const coal = buySeasonalChest(ev, MIXED, () => 0);
    assert.equal(coal.ok, true);
    assert.equal(coal.special, 'coal');
    assert.equal(getProfile().coal, 1);
    assert.equal(getProfile().coins, 0);

    const coins = buySeasonalChest(ev, MIXED, () => 0.99);
    assert.equal(coins.ok, true);
    assert.equal(coins.special, 'coins');
    assert.equal(getProfile().coins, ev.chest.coinAmount || 50);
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
    win(41);  assert.equal(getProfile().dimensionalCrystals, 146);
    win(60);  assert.equal(getProfile().dimensionalCrystals, 346);
    assert.equal(seasonalCleared('natal'), 60);
    assert.equal(seasonalBalance(), 346);
});

t('loja vende personagens e skins por Cristal Dimensional', () => {
    localStorage.removeItem(PROFILE_KEY);
    addDimensionalCrystals(1000);
    const shop = seasonalShopItems(ev, SHOP_CATALOG);
    assert.equal(shop.chars.length, 5);
    assert.equal(shop.skins.length, 4);
    assert.deepEqual(shop.chars.map(c => c.id), ['lalatina_rena', 'kuai_liang_boneco_de_neve', 'testr', 'o_homem_do_saco', 'papai_noel']);
    assert.ok(shop.chars.every(c => c.name && c.skills));

    const char = buySeasonalChar(ev, SHOP_CATALOG, 'lalatina_rena');
    assert.equal(char.ok, true);
    assert.equal(owns('lalatina_rena'), true);
    assert.equal(getProfile().dimensionalCrystals, 800);
    assert.equal(buySeasonalChar(ev, SHOP_CATALOG, 'lalatina_rena').reason, 'owned');

    const santa = buySeasonalChar(ev, SHOP_CATALOG, 'papai_noel');
    assert.equal(santa.ok, true);
    assert.equal(owns('papai_noel'), true);
    assert.equal(getProfile().dimensionalCrystals, 200);

    const skin = buySeasonalSkin(ev, 'skin_natal_rena_rudolph');
    assert.equal(skin.ok, true);
    assert.equal(ownedSkinIds().includes('skin_natal_rena_rudolph'), true);
    assert.equal(getProfile().activeSkins.lalatina_rena, 'skin_natal_rena_rudolph');
    assert.equal(getProfile().dimensionalCrystals, 50);
    assert.equal(buySeasonalSkin(ev, 'skin_natal_saco_presentes').reason, 'crystals');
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
    assert.equal(shop.skins.filter(s => s.eventId === 'natal').length, 6);  // 4 embutidas + 2 do banco
});

t('compra de skin de evento do banco gasta Cristal e ativa no dono', () => {
    localStorage.removeItem(PROFILE_KEY);
    addDimensionalCrystals(500);
    const char = buySeasonalChar(ev, SHOP_CATALOG, 'lalatina_rena');
    assert.equal(char.ok, true);
    const bought = buySeasonalSkin(ev, 'skin_db_natal_rena', DB_SKINS);
    assert.equal(bought.ok, true);
    assert.equal(ownedSkinIds().includes('skin_db_natal_rena'), true);
    assert.equal(getProfile().activeSkins.lalatina_rena, 'skin_db_natal_rena');
    assert.equal(getProfile().dimensionalCrystals, 500 - 200 - 60);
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

console.log('eventos sazonais ok');
process.exit(0);
