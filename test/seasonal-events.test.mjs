// node test/seasonal-events.test.mjs — eventos sazonais: data, mapa próprio, progresso isolado,
// pool dinâmico do Criador e moeda exclusiva (Cristal Dimensional).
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
    buildSeasonalStages } = await import('../js/data/seasonal-events.js');
const { STORY_KEY, PROFILE_KEY, addCoins, addDimensionalCrystals, getProfile, owns } = await import('../js/core/save.js');
const { markSeasonalCleared, seasonalCleared, seasonalBossPaid } = await import('../js/core/seasonal-progress.js');
const { setSeasonalStage, seasonalPool, seasonalOdds, buySeasonalChest } = await import('../js/modes/seasonal.js');
const { getCurrentStage, getStageSetup, storyGameOver } = await import('../js/modes/story.js');
const { availableOdds, rollChest } = await import('../js/core/chests.js');
const { personagensDeEventoGenerico } = await import('../js/core/acquisition.js');
const { coinsFor, enemyPoints } = await import('../js/core/progression.js');

const ev = SEASONAL_EVENTS.find(e => e.id === 'natal');
const CHARS = JSON.parse(fs.readFileSync(new URL('../json/personagens.json', import.meta.url), 'utf8'));
const NPCS = JSON.parse(fs.readFileSync(new URL('../json/npcs.json', import.meta.url), 'utf8'));

// Fichas "criadas no Criador" em memória: o evento não tem mais personagens embutidos.
const EVENT_CHARS = [
    { id: 'char_natal_criado_raro', name: 'Noel de Teste', rarity: 'rare', level: 1,
      role: 'Fofo', types: ['Agua'], image: '', hp: 30, maxHp: 30, atk: 10, crit: 5, eva: 5,
      skills: [], obtencao: ['evento'], eventId: 'natal' },
    { id: 'char_natal_criado_epico', name: 'Renata de Teste', rarity: 'epic', level: 1,
      role: 'Lutador', types: ['Fogo'], image: '', hp: 36, maxHp: 36, atk: 13, crit: 8, eva: 6,
      skills: [], obtencao: ['evento'], eventId: 'natal' }
];
const EVENT_IDS = EVENT_CHARS.map(c => c.id);
const MIXED = [
    ...CHARS,
    ...EVENT_CHARS,
    { id: 'char_natal_com_baul', name: 'Não é do evento', rarity: 'rare', obtencao: ['baul'], eventId: 'natal' },
    { id: 'char_natal_sem_marca', name: 'Sem marcação', rarity: 'rare', eventId: 'natal' },
    { id: 'char_outro_evento', name: 'De outro evento', rarity: 'rare', obtencao: ['evento'], eventId: 'outra' }
];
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

t('mapa do evento tem 10 fases, 2 chefes e fundo próprio', () => {
    const stages = buildSeasonalStages(ev);
    assert.equal(stages.length, 10);
    assert.equal(stages.filter(s => s.boss).length, 2);
    assert.deepEqual(stages.map(s => s.seasonalId), Array(10).fill('natal'));
    assert.equal(stages[0].bg, 'evento-natal');
    assert.equal(stages[4].name, 'Boneco de Neve Gigante');
    assert.equal(stages[9].name, 'Sombra do Papai Noel');
    // Curva média: começo acessível, 1º chefe atento, reta final difícil.
    assert.deepEqual(stages.map(s => s.level), [1, 1, 2, 2, 2, 2, 2, 3, 3, 3]);
    assert.deepEqual(stages.map(s => s.enemyG), [32, 40, 48, 56, 64, 72, 80, 88, 96, 104]);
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

t('seletor e motor resolvem a fase sazonal pelo seasonalId', () => {
    setSeasonalStage(ev, 5);
    const cur = getCurrentStage();
    assert.equal(cur.seasonal.id, 'natal');
    assert.equal(cur.world.name, 'Vila do Natal');
    assert.equal(cur.stage.boss, true);
    const setup = getStageSetup([], [...NPCS]);
    assert.match(setup.title, /Natal Mágico/);
    assert.equal(setup.enemyIds[0], 'npc_mg_jotun_frost');
    assert.equal(setup.bg, 'evento-natal');
    assert.equal(setup.level, 2);                                   // 1º chefe: Normal
    assert.equal(setup.bonusPoints, enemyPoints(64, true) + 4);

    setSeasonalStage(ev, 10);
    const finalSetup = getStageSetup([], [...NPCS]);
    assert.equal(finalSetup.level, 3);                              // chefe final: Difícil
    assert.equal(finalSetup.bonusPoints, enemyPoints(104, true) + 8);
});

t('pool vem do Criador: nada embutido, nada de baú/time inicial/história/coliseu', () => {
    assert.equal(CHARS.some(c => String(c.id).startsWith('char_natal_')), false);
    assert.deepEqual(seasonalPool(ev, MIXED).map(c => c.id), EVENT_IDS);
    assert.deepEqual(seasonalPool(ev, []), []);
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
    assert.equal(rollChest(ev.chest, pool, () => 0, 'evento').id, EVENT_IDS[0]);
    // O evento sempre passa o pool filtrado; nunca o catálogo inteiro ao rollChest genérico.
});

t('página de eventos não usa lista fixa nem a moeda comum', () => {
    const html = fs.readFileSync(new URL('../pages/eventos.html', import.meta.url), 'utf8');
    assert.doesNotMatch(html, /mergeSeasonalCatalog|rewardIds|ev\.rewards|getProfile\(\)\.coins|🪙/);
    assert.match(html, /DIMENSIONAL_CRYSTAL/);
    assert.match(html, /seasonalPool\(ev, catalog\)/);
    // Preview é vitrine: fora da janela o evento abre, mas não libera luta nem baú.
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
    const poor = buySeasonalChest(ev, MIXED, () => 0);
    assert.equal(poor.ok, false);
    assert.equal(poor.reason, 'crystals');
    assert.equal(getProfile().coins, 50);

    addDimensionalCrystals(500);
    const first = buySeasonalChest(ev, MIXED, () => 0);
    assert.equal(first.ok, true);
    assert.equal(first.char.id, EVENT_IDS[0]);
    assert.equal(owns(EVENT_IDS[0]), true);
    assert.equal(getProfile().dimensionalCrystals, 500 - ev.chest.price);
    assert.equal(getProfile().coins, 50);
    assert.equal(getProfile().stardust || 0, 0);

    const again = buySeasonalChest(ev, MIXED, () => 0);
    assert.equal(again.isNew, false);
    assert.equal(again.refund, Math.round(ev.chest.price * 0.25));
    assert.equal(getProfile().dimensionalCrystals, 500 - 2 * ev.chest.price + again.refund);
    assert.equal(getProfile().stardust || 0, 0);
});

t('chefe do evento dá o próximo personagem do Criador e bônus em cristais', () => {
    const before = getProfile().dimensionalCrystals;
    const bonus = buildSeasonalStages(ev, MIXED).find(s => s.n === 10).crystals;
    setSeasonalStage(ev, 10);
    getStageSetup([], [...NPCS, ...MIXED]);          // preenche o catálogo usado no storyGameOver
    const html = storyGameOver(true, [], 'btn');
    assert.match(html, new RegExp(EVENT_CHARS[1].name));
    assert.match(html, /Cristal Dimensional de bônus/);
    assert.equal(seasonalBossPaid('natal', 10), true);
    assert.equal(seasonalCleared('natal'), 10);
    assert.equal(owns(EVENT_IDS[1]), true);
    assert.equal(getProfile().dimensionalCrystals, before + coinsFor(10, true, false) + bonus);
});

console.log('eventos sazonais ok');
process.exit(0);
