import { STORY_KEY, addCoins, addXp, addStardust, grantAux, grantChar, owns, tickTraining, ownedAuxIds, getProfile } from '../core/save.js';
import { addElementalCrystals } from '../core/transcendence.js';
import { globalStage, coinsFor, xpFor, buildEnemyTeam, enemyPoints, rarityKey, applyProgress } from '../core/progression.js';
import { NOW_KEY as NOW, eventStage, beginEvent, rollEvent, eventCardHtml, eventOver } from './events.js';
import { WORLDS, buildStages, STAGES_PER_WORLD, UNLOCK_WORLDS_IN_ORDER, CHAPTER2,
    STORY_CRYSTAL_GAIN, storyCrystalForStage,
         OVERRIDES, worldChars, resolveChapter2Boss, WORLD_CHAR_CHANCE, WORLD_CHAR_MIN_STAGE } from '../data/story-data.js';
import { stageBgId } from '../data/arena-bg.js';
import { chronicleOf, heraldsAtStage, heraldNames, trueFormOf } from '../data/chronicle.js';
import { isStoryBossFight, storyBossFightInfo, storyBossCard } from '../data/story-bosses.js';
import { getStoryBossOverride } from '../data/story-boss-overrides.js';
import { bossMatch } from './boss-hunt.js';
import { AI_LEVELS, rarityAllowed } from '../core/ai-levels.js';
import { getCharacters } from '../data/catalog.js';
import { personagensPor } from '../core/acquisition.js';
import { getSeasonalEvent, buildSeasonalStages, seasonalExtraCatalog, seasonalWorld } from '../data/seasonal-events.js';
import { setSeasonalStage, seasonalOver } from './seasonal.js';

// NOW (sessionStorage): { worldId, n } ou { worldId, n, chapter: 2, event }.
// O Capítulo 2 guarda o progresso dentro do MESMO pocketStory (em `ch2`), então a nuvem continua
// sincronizando tudo junto; saves antigos, sem `ch2`, viram Capítulo 1 vazio sem migração.

// Catálogo usado na última preparação de luta. O evento usa esta lista para sortear
// personagens criados no Criador como prêmio de chefe (sem lista fixa no evento).
let LAST_CHAR_CATALOG = [];

// ----- progresso das fases (salvo no navegador) -----
const read = () => {
    try { return JSON.parse(localStorage.getItem(STORY_KEY)) || {}; } catch { return {}; }
};

const GAUNTLET_KEY = 'pocketStoryGauntlet';
// Chave única do gauntlet (preview e luta precisam usar a MESMA).
export function storyGauntletKey(worldId, n, chapter = 2) {
    return `${worldId}|${n}|${chapter}`;
}
export function storyGauntletTotal(stage, chapter) {
    // Evento sazonal: algumas batalhas têm 1-3 equipes, como o gauntlet do Cap. 2.
    // Determinístico pela fase (o preview e a luta precisam concordar sem sorteio).
    if (stage?.seasonalId) {
        if (stage.kind || stage.boss) return 1;
        const explicit = Math.floor(Number(stage.gauntlet ?? stage.waves) || 0);
        if (explicit > 1) return Math.min(3, explicit);
        const n = Number(stage.n) || 1;
        return n % 4 === 0 ? 2 : n % 7 === 0 ? 3 : 1;
    }
    if (chapter !== 2 || !stage || stage.kind) return 1;
    // Boss/miniboss NÃO têm levas extras por padrão. Só entra gauntlet se for explicitado.
    const explicit = Math.floor(Number(stage.gauntlet ?? stage.waves) || 0);
    if (explicit > 1) return Math.min(3, explicit);
    if (stage.boss) return 1;
    const n = Number(stage.n) || 1;
    // Fases compostas ficam mais comuns a partir da 10.
    const min = n <= 10 ? 1 : 2;
    const max = n <= 10 ? 2 : 3;
    return min + Math.floor(Math.random() * (max - min + 1));
}
export function getStoryGauntlet() { try { return JSON.parse(sessionStorage.getItem(GAUNTLET_KEY) || 'null'); } catch { return null; } }
export function setStoryGauntlet(v) { try { v ? sessionStorage.setItem(GAUNTLET_KEY, JSON.stringify(v)) : sessionStorage.removeItem(GAUNTLET_KEY); } catch {} }
export function clearStoryGauntlet() { try { sessionStorage.removeItem(GAUNTLET_KEY); } catch {} }
const write = (d) => localStorage.setItem(STORY_KEY, JSON.stringify(d));
const progressOf = (d, chapter) => (chapter === 2 ? (d[CHAPTER2.key] || {}) : d);

// Catálogo para o prêmio de chefe. Só personagens marcados como 'historia' entram (fichas antigas não).
let CHAR_CATALOG = [];
if (typeof window !== 'undefined') getCharacters().then(r => { CHAR_CATALOG = r.list; }).catch(() => {});
function pickBossReward(world, { allowLegendary = false } = {}) {
    const catalog = CHAR_CATALOG.length ? CHAR_CATALOG : LAST_CHAR_CATALOG;
    const pool = personagensPor(catalog, 'historia').filter(c => !owns(c.id) && !c.eventId);
    const sameWorld = pool.filter(c => c.world === world.id);
    let list = sameWorld.length ? sameWorld : pool;
    // Lendário só no último chefe do mundo: chefes intermediários não repetem o mesmo prêmio raro.
    if (!allowLegendary) {
        const common = list.filter(c => rarityKey(c.rarity) !== 'legendary');
        if (common.length) list = common;
    }
    return list.length ? list[Math.floor(Math.random() * list.length)] : null;
}

// Só abre quando os 6 mundos do Capítulo 1 estão 20/20. Depois disso, TODOS os mundos do Cap. 2 abrem.
export const chapterUnlocked = (chapter = 2) =>
    chapter === 1 || WORLDS.every(w => (read()[w.id] || 0) >= STAGES_PER_WORLD);

export const clearedOf = (worldId, chapter = 1) => progressOf(read(), chapter)[worldId] || 0;  // maior fase vencida
export const stageUnlocked = (worldId, n, chapter = 1) => n <= clearedOf(worldId, chapter) + 1;
export const worldUnlocked = (i, chapter = 1) => {
    if (chapter === 2) return chapterUnlocked(2);
    return !UNLOCK_WORLDS_IN_ORDER || i === 0 || clearedOf(WORLDS[i - 1].id) >= STAGES_PER_WORLD;
};

export function markCleared(worldId, n, chapter = 1) {
    try {
        const d = read(), p = chapter === 2 ? (d[CHAPTER2.key] ||= {}) : d;
        if (n > (p[worldId] || 0)) { p[worldId] = n; write(d); }
    } catch (e) { console.warn('[story] não consegui salvar o progresso', e); }
}

// Poeira estelar do Capítulo 2: uma vez por chefe, por mundo. Vive no pocketStory para sincronizar junto.
export function markChapter2Boss(worldId, n) {
    const key = `${worldId}-${n}`;
    try {
        const d = read(), paid = (d.ch2Bosses ||= {});
        if (paid[key]) return false;
        paid[key] = true; write(d);
        return true;
    } catch (e) { console.warn('[story] não consegui registrar o prêmio do chefe', e); return false; }
}

export function resetProgress() {
    try { localStorage.removeItem(STORY_KEY); } catch {}
}
// NPCs recém-adicionados que devem aparecer com mais frequência no Cap. 2. O campo
// `spawnWeight` no json/banco também vale; a lista garante o comportamento enquanto o
// banco ainda não tiver o campo.
const FEATURED_NPC_IDS = new Set([
    'npc_az_cavalheiro_sombras', 'npc_az_arqueiro_sombras', 'npc_az_cerberus',
    'npc_az_cupido_trevas', 'npc_az_arvore_corrompida',
    'npc_sv_slime', 'npc_sv_automato', 'npc_sv_dirigivel',
    'npc_sv_conde_ferro', 'npc_sv_baronesa', 'npc_sv_alquimista'
]);
const isFeaturedSpawn = (c) => FEATURED_NPC_IDS.has(c?.id) || Number(c?.spawnWeight) > 1;
// Sorteio com peso. NPCs valem mais que personagens comuns e os "featured" valem bem mais,
// sem tirar os antigos do pool.
const enemySpawnWeight = (c) => {
    const boost = isFeaturedSpawn(c) ? Math.max(4, Number(c?.spawnWeight) || 4) : 1;
    return (c?.npc ? 2 : 1) * boost;
};
function weightedPick(pool, weightOf) {
    let total = 0;
    for (const c of pool) total += Math.max(0, weightOf(c));
    if (total <= 0) return pool[Math.floor(Math.random() * pool.length)] || null;
    let r = Math.random() * total;
    for (const c of pool) {
        r -= Math.max(0, weightOf(c));
        if (r < 0) return c;
    }
    return pool[pool.length - 1] || null;
}

// Às vezes troca UMA tropa da fase por um personagem do banco cujo "world" é o deste mundo.
// A raridade respeita a dificuldade da fase (mesmo filtro da IA). O chefe nunca sai da frente.
function withWorldChars(world, stage, catalog, ids = stage.enemies) {
    if (stage.fixedEnemies) return ids;                                          // preview já escolheu
    if (stage.seasonalId || stage.kind || stage.n < WORLD_CHAR_MIN_STAGE) return ids;  // evento tem time próprio
    if (OVERRIDES[stage.id]?.enemies) return ids;                              // fase montada à mão: não mexe
    const chance = stage.boss ? WORLD_CHAR_CHANCE.boss : WORLD_CHAR_CHANCE.normal;
    if (Math.random() >= chance) return ids;

    const lvl = AI_LEVELS[stage.level];
    // Cap. 2: inclui NPCs do mundo como possibilidade de aparecer nas fases.
    const npcs = (stage.chapter === 2 ? catalog.filter(c => c && c.npc && c.world === world.id && !c.formOnly) : []);
    const pool = [...worldChars(world.id, catalog), ...npcs]
        .filter(c => !ids.includes(c.id) && rarityAllowed(lvl, c.rarity));
    if (!pool.length) return ids;

    const pick = weightedPick(pool, enemySpawnWeight);
    if (!pick) return ids;
    const out = [...ids];
    const slot = stage.boss ? 1 + Math.floor(Math.random() * 2) : Math.floor(Math.random() * out.length);
    out[slot] = pick.id;
    return out;
}
// ----- fase atual (mapa -> preview -> seletor -> luta) -----
export function setCurrentStage(worldId, n, chapter = 1, boss = null, enemyIds = null) {
    const data = { worldId, n };
    if (chapter === 2) data.chapter = 2;
    // Fixa o chefe resolvido (Cap. 2 ou boss fight com versão editada) para que mapa,
    // preview, seletor, luta e prêmio usem o mesmo id/nome.
    if (boss?.id) { data.bossId = boss.id; data.bossName = boss.name || ''; }
    // O preview da fase escolhe os inimigos uma vez; a luta reaproveita os mesmos ids.
    if (Array.isArray(enemyIds) && enemyIds.length) data.enemyIds = enemyIds;
    sessionStorage.setItem(NOW, JSON.stringify(data));
}
export function clearCurrentStage() {
    sessionStorage.removeItem(NOW);
}
// { world, stage, chapter } ou null quando NÃO está no Modo História. Em evento, stage.kind = 'ambush' | 'miniboss'.
export function getCurrentStage() {
    try {
        const current = JSON.parse(sessionStorage.getItem(NOW));
        if (!current) return null;

        // Evento sazonal: mundo/fases/chefes próprios, sem entrar na lista de mundos dos capítulos.
        // Eventos com edições (Incursão) resolvem o mundo pelo planeta escolhido.
        if (current.seasonalId) {
            const ev = getSeasonalEvent(current.seasonalId);
            if (!ev) return null;
            const opts = {};
            if (current.editionId) opts.editionId = current.editionId;
            if (current.planetId) opts.planetId = current.planetId;
            const stages = buildSeasonalStages(ev, [], opts);
            const stage = stages[Number(current.n) - 1];
            if (!stage) return null;
            const world = ev.editions ? seasonalWorld(ev, opts.editionId, opts.planetId) : ev.world;
            if (!world) return null;
            const out = { world, stage, chapter: 1, seasonal: ev };
            if (stage.editionId) out.editionId = stage.editionId;
            if (stage.planetId) out.planetId = stage.planetId;
            return out;
        }

        const { worldId, n, event, chapter = 1, bossId, bossName, enemyIds } = current;
        const world = WORLDS.find(w => w.id === worldId);
        if (!world) return null;
        const base = event ? eventStage(event) : buildStages(world, chapter)[n - 1];
        if (!base) return null;
        const stage = { ...base, chapter: base.chapter || chapter };
        if (stage.boss && !stage.kind && bossId) {
            stage.bossId = bossId;
            stage.bossName = bossName || stage.name;
            stage.name = stage.bossName;
            stage.enemies = [bossId, ...stage.enemies.slice(1)];
        }
        if (Array.isArray(enemyIds) && enemyIds.length && !stage.kind && !stage.seasonalId) {
            stage.enemies = [...enemyIds];
            stage.fixedEnemies = true;
        }
        if (stage.boss && stage.bossId) {
            stage.enemies = [stage.bossId, ...(stage.enemies || []).slice(1).filter(id => id !== stage.bossId)];
        }
        return { world, stage, chapter: stage.chapter || 1 };
    } catch { return null; }
}

function pickEnemyAux(world, stage, auxCatalog = []) {
    if (stage.kind || stage.n <= 10) return null; // fases 1-10 comuns sem artefato
    const list = Array.isArray(auxCatalog) ? auxCatalog : [];
    const worldPool = list.filter(a => a.world === world.id);
    // Artefatos de outros modos (origin) não podem aparecer como auxiliar inimigo da História.
    const freePool = list.filter(a => !a.world && !a.origin);
    const pool = worldPool.length ? worldPool : freePool;
    if (!pool.length) return null;
    if (stage.boss) return pool[(stage.n + Math.floor(Math.random() * pool.length)) % pool.length].id;
    return pool[stage.n % pool.length].id;
}

// O banco pode estar com a lista de NPCs mais antiga que o json local. Se um id do Capítulo 2 não
// estiver no catálogo da luta, troca por um mob do mesmo arco/mundo que realmente exista. Assim a
// fase nunca quebra com "personagem não existe no catálogo".
function battleEnemies(world, stage, catalog, ids = stage.enemies) {
    if (!Array.isArray(catalog) || !catalog.length) return ids;
    const valid = new Set(catalog.map(c => c.id));
    const chosen = [], used = new Set();
    const c2 = CHAPTER2.worlds[world.id];
    const arcs = (stage.chapter === 2 ? c2?.arcs : world.arcs) || [];
    const arc = arcs[Math.floor((stage.n - 1) / 5)];
    const alias = world.id === 'midgard' ? 'mitgard' : world.id;
    const fallback = [
        ...(arc?.mobs || []),
        ...catalog.filter(c => c.npc && (c.world === world.id || c.world === alias)).map(c => c.id),
        ...catalog.filter(c => c.npc).map(c => c.id),
        ...catalog.map(c => c.id)
    ];
    for (let i = 0; i < ids.length; i++) {
        const id = ids[i];
        let chosenId = null;
        if (i === 0 && stage.boss) {
            const bossId = stage.bossId || id;
            if (valid.has(bossId) && !used.has(bossId)) chosenId = bossId;
            else if (valid.has(id) && !used.has(id)) chosenId = id;
        } else if (valid.has(id) && !used.has(id)) {
            chosenId = id;
        }
        if (!chosenId) chosenId = fallback.find(x => valid.has(x) && !used.has(x));
        if (!chosenId) chosenId = catalog.find(c => !used.has(c.id))?.id;
        if (!chosenId) return ids;
        chosen.push(chosenId);
        used.add(chosenId);
    }
    return chosen;
}

// O que a partida contra a IA precisa saber sobre a fase (use no startAIMatch):
// { enemyTeam(catalogo) -> 3 inimigos já com os pontos da fase, auxId, level, title, bg } ou null
// "catalogo" = personagens.json + npcs.json juntos (veja ENCAIXES.md)
export function getStageSetup(auxCatalog = [], charCatalog = []) {
    const cur = getCurrentStage();
    if (!cur) return null;
    const { world, stage: rawStage, chapter, seasonal } = cur;
    // evento: se a página recarregou no meio da luta, conta como fuga e volta ao mapa
    if (rawStage.kind && !beginEvent(rawStage.id)) { location.replace('pages/historia.html'); return null; }

    // O chefe final do evento pode ter ficha própria só em código (ex.: Papai Noel).
    // Ela entra no catálogo da luta sem escrever no banco e sem afetar os outros modos.
    const withEventExtras = (catalog) => {
        const list = Array.isArray(catalog) ? catalog : [];
        if (!seasonal) return list;
        const extras = seasonalExtraCatalog(seasonal, cur.editionId, cur.planetId)
            .filter(e => !list.some(c => c.id === e.id));
        return [...list, ...extras];
    };
    const charCatalogFull = withEventExtras(charCatalog);
    LAST_CHAR_CATALOG = charCatalogFull;

    // Boss fights da Crônica: Cap. 1 = arauto na máscara do arco; Cap. 2 = criatura real só na fase 20.
    // Eventos (emboscada/minichefe) e fases sazonais têm regras próprias: nunca viram boss fight da Crônica.
    const bossFight = !rawStage.kind && !seasonal && isStoryBossFight(world.id, rawStage.n, chapter);
    const storyOverride = () => (bossFight ? getStoryBossOverride(world.id, rawStage.n, chapter) : null);
    const bossInfo = bossFight ? storyBossFightInfo(world.id, rawStage.n, chapter, storyOverride()) : null;

    let stage = rawStage;
    if (!stage.kind && !seasonal) {
        const fresh = buildStages(world, chapter, charCatalogFull)[stage.n - 1];
        if (fresh) {
            if (bossFight) {
                // A criatura real não está no catálogo comum: não pode ser trocada pelo "fresh" da fase.
                stage = { ...fresh, ...stage, name: bossInfo.title, bossId: bossInfo.npcId,
                    bossName: bossInfo.title, enemies: [bossInfo.npcId], fixedEnemies: true };
            } else {
                const staleBoss = fresh.boss && stage.fixedEnemies && stage.enemies?.[0] !== fresh.bossId;
                const keepIds = stage.fixedEnemies && !staleBoss && Array.isArray(stage.enemies) ? stage.enemies : fresh.enemies;
                stage = { ...fresh, enemies: keepIds, fixedEnemies: !!stage.fixedEnemies && !staleBoss };
            }
        }
    }
    if (chapter === 2 && stage.boss && !stage.fixedEnemies && !bossFight) {
        const r = resolveChapter2Boss(world, stage.n, charCatalogFull);
        if (r) {
            stage = { ...stage, name: r.name, bossId: r.id, bossName: r.name,
                      enemies: [r.id, ...stage.enemies.slice(1)] };
            setCurrentStage(world.id, stage.n, chapter, r);   // o mesmo chefe até o fim da partida
        }
    }
    // Evento: `enemyG` controla só a força dos inimigos; prêmios seguem em stage.n.
    const g = seasonal ? (stage.enemyG ?? stage.n) : globalStage(world.id, stage.n, chapter);
    const bonusPts = stage.bonusPts || 0;
    return {
        enemyIds: bossFight ? [bossInfo.npcId] : stage.enemies,
        // Metadados da boss fight (o game.js remonta o time com o jogador real; aqui serve ao preview/testes).
        bossFight,
        bossInfo,
        bossAiLevel: bossInfo?.aiLevel ?? stage.level,
        bossCard: (catalog = []) => storyBossCard({
            worldId: world.id, n: stage.n, chapter, catalog,
            override: bossFight ? getStoryBossOverride(world.id, stage.n, chapter) : null
        }),
        enemyTeam: (catalog) => {
            const teamCatalog = withEventExtras(catalog);
            if (bossFight) {
                const card = storyBossCard({
                    worldId: world.id, n: stage.n, chapter, catalog: teamCatalog,
                    override: getStoryBossOverride(world.id, stage.n, chapter)
                });
                if (!card) return [];
                // Preview usa o time salvo pelo seletor (com a evolução da conta), igual ao game.js.
                // Se não houver time na sessão, cai para 3 lutadores de nível 1.
                let previewTeam = [{ level: 1 }, { level: 1 }, { level: 1 }];
                try {
                    const saved = sessionTeam();
                    if (saved?.length) {
                        const owned = getProfile()?.chars || {};
                        previewTeam = saved.map(m => applyProgress(teamCatalog.find(x => x.id === m.id) || m, owned[m.id]));
                    }
                } catch {}
                return bossMatch({ boss: card, team: previewTeam, aiLevel: bossInfo.aiLevel }).teamB;
            }
            let ids = [...stage.enemies];
            if (chapter === 2 && stage.boss && !stage.fixedEnemies && !bossFight) {
                const r = resolveChapter2Boss(world, stage.n, teamCatalog);
                if (r) ids = [r.id, ...ids.slice(1)];
            }
            if (stage.boss && stage.bossId) ids = [stage.bossId, ...ids.slice(1).filter(id => id !== stage.bossId)];
            ids = battleEnemies(world, stage, teamCatalog, ids);
            if (stage.boss && stage.bossId && teamCatalog.some(c => c.id === stage.bossId)) ids[0] = stage.bossId;
            const team = buildEnemyTeam(teamCatalog, withWorldChars(world, stage, teamCatalog, ids), g, stage.boss, stage.extra || {}, bonusPts, stage.kind === 'miniboss');
            // Capítulo 2 e eventos sazonais: chefes com vida reforçada.
            if ((chapter === 2 || seasonal) && stage.boss && stage.hpMult > 1 && team[0]) {
                const boss = team[0];
                boss.maxHp = Math.max(1, Math.round(boss.maxHp * stage.hpMult));
                boss.hp = boss.maxHp;
            }
            return team;
        },
        bonusPoints: enemyPoints(g, stage.boss) + bonusPts,
        auxId: pickEnemyAux(world, stage, auxCatalog),
        level: stage.level,
        bg: stageBgId(world, stage),
        title: seasonal
            ? `${seasonal.icon} ${seasonal.name}${seasonal.editions ? ` · ${world.icon || '🪐'} ${world.name}` : ''} - ${stage.name}`
            : `${chapter === 2 ? 'Cap. 2 · ' : ''}${world.name} - ${stage.name}`
    };
}

// Preview da fase no mapa: fixa o chefe e os 3 inimigos numa única vez e devolve os lutadores
// montados exatamente como a luta vai usar. Assim o que aparece no modal é o que aparece na arena.
export function previewStage(worldId, n, chapter = 1, charCatalog = [], auxCatalog = []) {
    const world = WORLDS.find(w => w.id === worldId);
    if (!world) return null;
    const catalog = Array.isArray(charCatalog) ? charCatalog : [];
    const stages = buildStages(world, chapter, catalog);
    const stage = stages[n - 1];
    if (!stage) return null;
    const bossFight = isStoryBossFight(worldId, n, chapter);
    const override = bossFight ? getStoryBossOverride(worldId, n, chapter) : null;
    const bossInfo = bossFight ? storyBossFightInfo(worldId, n, chapter, override) : null;
    const boss = bossFight
        ? { id: bossInfo.npcId, name: bossInfo.title }
        : (stage.boss && chapter === 2 ? resolveChapter2Boss(world, n, catalog) : null);
    const bossId = bossFight ? bossInfo.npcId : ((chapter === 2 && boss?.id) ? boss.id : stage.bossId);

    const cur = getCurrentStage();
    const same = cur && cur.world?.id === worldId && cur.stage?.n === n && (cur.chapter || 1) === chapter && !cur.stage?.kind && !cur.seasonal;
    let ids = null;
    if (same && cur.stage.fixedEnemies && Array.isArray(cur.stage.enemies) && cur.stage.enemies.length) {
        const staleBoss = stage.boss && bossId && cur.stage.enemies[0] !== bossId;
        if (!staleBoss) ids = [...cur.stage.enemies];
    }

    if (!ids) {
        if (bossFight) {
            ids = [bossId];   // o chefe é só um; a ficha vem do catálogo de Crônica, não do catálogo de personagens
        } else {
            ids = [...stage.enemies];
            if (stage.boss && bossId) ids = [bossId, ...ids.slice(1).filter(id => id !== bossId)];
            ids = battleEnemies(world, stage, catalog, ids);
            if (stage.boss && bossId && catalog.some(c => c.id === bossId)) ids[0] = bossId;
            ids = withWorldChars(world, { ...stage, fixedEnemies: false, bossId }, catalog, ids);
            if (stage.boss && bossId) ids[0] = bossId;
        }
    }

    setCurrentStage(worldId, n, chapter, boss, ids);            // trava o time inimigo para a luta/preview
    const setup = getStageSetup(auxCatalog, catalog);
    const locked = getCurrentStage();
    return {
        stage: locked?.stage || stage,
        ids: locked?.stage?.enemies || ids,
        enemies: setup ? setup.enemyTeam(catalog) : [],
        setup
    };
}

export function buildStoryGauntletWaveTeam(auxCatalog = [], charCatalog = [], wave = 1) {
    const cur = getCurrentStage();
    if (!cur) return null;
    const { world, stage, chapter, seasonal } = cur;
    if (!stage || stage.kind) return null;

    // Evento sazonal: as levas giram o elenco do MESMO arco, na mesma escala da fase.
    if (seasonal) {
        const base = Array.isArray(charCatalog) ? charCatalog : [];
        const extras = seasonalExtraCatalog(seasonal, cur.editionId, cur.planetId)
            .filter(e => !base.some(c => c.id === e.id));
        const teamCatalog = [...base, ...extras];
        const g = stage.enemyG ?? stage.n;
        const perArc = seasonal.stagesPerArc || 5;
        const arcs = (seasonal.editions ? world.arcs : seasonal.world?.arcs) || [];
        const arc = arcs[Math.min(arcs.length - 1, Math.floor((stage.n - 1) / perArc))] || { mobs: stage.enemies || [] };
        const mobs = Array.isArray(arc.mobs) && arc.mobs.length ? arc.mobs : (stage.enemies || []);
        const j = (stage.n - 1) % perArc;
        const ids = Array.from({ length: 3 }, (_, k) => mobs[(j + (wave - 1) + k) % mobs.length])
            .filter((id, idx, all) => all.indexOf(id) === idx);
        for (const id of stage.enemies || []) if (ids.length < 3 && !ids.includes(id)) ids.push(id);
        const usable = ids.filter(id => teamCatalog.some(c => c.id === id));
        if (!usable.length) return null;
        const team = buildEnemyTeam(teamCatalog, usable, g, false, {}, stage.bonusPts || 0);
        return { team, level: stage.level, bg: stageBgId(world, stage), auxId: null,
                 title: `${seasonal.icon || '🎁'} ${seasonal.name}${seasonal.editions ? ` · ${world.icon || '🪐'} ${world.name}` : ''} - ${stage.name}` };
    }

    if (chapter !== 2) return null;
    const g = globalStage(world.id, stage.n, chapter);
    const bonusPts = stage.bonusPts || 0;
    const teamCatalog = Array.isArray(charCatalog) ? charCatalog : [];
    let ids = [...(stage.enemies || [])];
    if (stage.boss && !stage.fixedEnemies) {
        const r = resolveChapter2Boss(world, stage.n, teamCatalog);
        if (r) ids = [r.id, ...ids.slice(1)];
    }
    if (stage.boss && stage.bossId) ids = [stage.bossId, ...ids.slice(1).filter(id => id !== stage.bossId)];
    ids = battleEnemies(world, { ...stage, fixedEnemies: false }, teamCatalog, ids);
    if (stage.boss && stage.bossId && teamCatalog.some(c => c.id === stage.bossId)) ids[0] = stage.bossId;
    // Ondas do gauntlet: varia de forma determinística por onda (sem sorteio aleatório a cada tentativa).
    // Usa personagens do mundo quando disponíveis; se faltar conteúdo, mantém a base da fase.
    const base = ids.slice(0, 3);
    const npcs = teamCatalog.filter(c => c && c.npc && c.world === world.id && !c.formOnly);
    const pool = [...worldChars(world.id, teamCatalog), ...npcs].filter(c => !base.includes(c.id));
    // Levas extras: prioriza os NPCs marcados com spawnWeight e gira por todo o pool conforme
    // a fase/onda. Antes só os primeiros itens do pool entravam, escondendo os NPCs novos.
    const featured = pool.filter(isFeaturedSpawn);
    const offset = (Number(stage.n) || 1) + (wave - 2) * 2;
    if (wave > 1 && pool.length) {
        const extra = [];
        const sources = featured.length ? [featured, pool] : [pool];
        for (const source of sources) {
            for (let i = 0; i < source.length && extra.length < 2; i++) {
                const cand = source[(offset + i) % source.length];
                if (cand && !extra.includes(cand.id) && !base.includes(cand.id)) extra.push(cand.id);
            }
        }
        // troca os slots de trás (não mexe no boss da frente)
        for (let i = 0; i < extra.length; i++) {
            const slot = base.length - 1 - i;
            if (slot >= (stage.boss ? 1 : 0)) base[slot] = extra[i];
        }
    }
    const team = buildEnemyTeam(teamCatalog, base, g, stage.boss, stage.extra || {}, bonusPts, stage.kind === 'miniboss');
    if (stage.boss && stage.hpMult > 1 && team[0]) {
        const boss = team[0];
        boss.maxHp = Math.max(1, Math.round(boss.maxHp * stage.hpMult));
        boss.hp = boss.maxHp;
    }
    // Auxiliar inimigo determinístico por onda (evita variar aleatoriamente).
    const auxPool = (Array.isArray(auxCatalog) ? auxCatalog : []).filter(a => (a.world === world.id) || (!a.world && !a.origin));
    const auxId = (stage.kind || stage.n <= 10 || !auxPool.length) ? null : (auxPool[(stage.n + (wave - 1)) % auxPool.length]?.id || null);
    return { team, level: stage.level, bg: stageBgId(world, stage), auxId, title: `Cap. 2 — ${world.name} - ${stage.name}` };
}

// ----- fim da partida (use no showGameOver) -----
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// nomes dos auxiliares/artefatos para a tela de vitória (carrega em segundo plano; se falhar, mostra o id)
let AUX_LIST = [];
(async () => {
    try { const { getAux } = await import('../data/catalog.js'); const r = await getAux(); AUX_LIST = r.list || []; }
    catch { try { const r = await fetch('json/auxiliares.json'); AUX_LIST = await r.json(); } catch {} }
})();
const auxLabel = (id) => { const a = AUX_LIST.find(x => x.id === id); return a ? `${a.icon} ${a.name}` : id; };

function rollStageDrops(world, stage) {
    // Sorteia artefatos pela filiação (world) do mundo nas fases de chefe: 1 por vitória, priorizando os não obtidos
    if (!stage?.boss || !Array.isArray(AUX_LIST) || !AUX_LIST.length) return [];
    const pool = AUX_LIST.filter(a => a.world === world.id);
    if (!pool.length) return [];
    let owned = new Set();
    try { owned = new Set(ownedAuxIds()); } catch {}
    const fresh = pool.filter(a => !owned.has(a.id));
    const src = fresh.length ? fresh : pool;
    const pick = src[Math.floor(Math.random() * src.length)];
    return pick ? [pick.id] : [];
}
let given = null;   // { key, html }: a recompensa é paga só uma vez por partida

function sessionTeam() {
    try { return JSON.parse(sessionStorage.getItem('myPocketTeam')) || []; } catch { return []; }
}

// Paga moedas e XP (se venceu), registra a fase e devolve o HTML da tela final.
// Devolve null fora do Modo História (aí o ui.js mostra os botões normais).
//   playerTeamIds: ids do seu time na luta (opcional: se faltar, lê o time salvo pelo seletor)
export function storyGameOver(isWinner, playerTeamIds, btnStyle) {
    if (typeof playerTeamIds === 'string') { btnStyle = playerTeamIds; playerTeamIds = null; }   // chamada sem os ids
    const cur = getCurrentStage();
    if (!cur) return null;

    const { world, stage, chapter, seasonal } = cur;
    const key = `${stage.id}-${isWinner}`;
    if (given && given.key === key) return given.html;

    const team = sessionTeam();
    const ids = Array.isArray(playerTeamIds) ? playerTeamIds : team.map(c => c.id);
    const names = Object.fromEntries(team.map(c => [c.id, c.name]));

    // Treinador: toda vitória (fase comum, repetida ou evento) aproxima da volta de quem está treinando
    const trained = isWinner ? tickTraining() : [];

    // ----- evento sazonal (Natal, Incursão etc.): mapa, chefes e baú próprios -----
    if (seasonal) {
        const html = seasonalOver({ win: isWinner, event: seasonal, stage, ids, trained,
            btn: btnStyle || undefined, editionId: cur.editionId, planetId: cur.planetId });
        given = { key, html };
        return html;
    }

    // ----- luta de EVENTO (emboscada / minichefe): regras próprias em events.js -----
    if (stage.kind) {
        const html = eventOver({ win: isWinner, world, stage, ids, btn: btnStyle || undefined });
        given = { key, html };
        return html;
    }

    let reward = '';
    let ev = null;
    let newChar = null, charDust = 0, midBossDust = 0, crystalGain = null;

    if (isWinner) {
        const replay = stage.n <= clearedOf(world.id, chapter);  // antes de registrar a vitória
        const g = globalStage(world.id, stage.n, chapter);
        const coins = coinsFor(g, stage.boss, replay) * (chapter === 2 ? 2 : 1);
        const xp = xpFor(g, stage.boss, replay);

        addCoins(coins);
        const ups = addXp(ids, xp);
        markCleared(world.id, stage.n, chapter);
        // No Capítulo 2 os chefes dão poeira estelar (1ª vitória) em vez de artefato repetido.
        const dropped = chapter === 2 ? [] :
            ((stage.drops && stage.drops.length) ? stage.drops : rollStageDrops(world, stage));
        const newAux = dropped.filter(grantAux);     // só os que você ainda não tinha
        let dust = 0;
        if (chapter === 2 && stage.boss && !replay && markChapter2Boss(world.id, stage.n)) {
            dust = stage.stardust || CHAPTER2.stardustPerBoss;
            addStardust(dust);
        }
        // Capítulo 2: só o ÚLTIMO chefe do mundo dá personagem (lendário inclusive).
        // Os chefes intermediários pagam +1 poeira estelar para não repetir lendário toda fase.
        const finalBoss = stage.n === STAGES_PER_WORLD;
        // Cristais elementais: só Capítulo 2, e em TODA vitória de chefe (mesmo repetida),
        // para quem já tinha vencido antes poder buscar refazendo a fase.
        if (chapter === 2 && stage.boss) {
            const el = storyCrystalForStage(world.id, stage.n);
            if (el) {
                crystalGain = { el, n: STORY_CRYSTAL_GAIN.boss };
                addElementalCrystals(el, STORY_CRYSTAL_GAIN.boss);
            }
        }
        if (stage.boss && !replay) {
            if (chapter === 2 && !finalBoss) {
                midBossDust = 1; addStardust(1);
            } else {
                const c = pickBossReward(world, { allowLegendary: chapter !== 2 || finalBoss });
                if (c) {
                    if (grantChar(c)) newChar = c;
                    else { charDust = 1; addStardust(1); }
                }
            }
        }

        reward = `<p style="margin:0;color:#f1c40f;font-size:1.1rem">+${coins} 🪙 · +${xp} XP${replay ? ' (fase repetida)' : ''}</p>`
            + (dust ? `<p style="margin:0;color:#a29bfe;font-size:1.05rem">✨ +${dust} poeira estelar!</p>` : '')
            + (newChar ? `<p style="margin:0;color:#55efc4;font-size:1.05rem">🌟 Novo personagem: <b>${esc(newChar.name)}</b>!</p>` : '')
            + (midBossDust ? `<p style="margin:0;color:#a29bfe;font-size:.95rem">✨ +1 poeira estelar (prêmio de chefe intermediário).</p>` : '')
            + (charDust ? `<p style="margin:0;color:#a29bfe;font-size:.95rem">✨ +1 poeira estelar (personagem de chefe repetido).</p>` : '')
            + (crystalGain ? `<p style="margin:0;color:#81ecec;font-size:1.05rem">💎 +${crystalGain.n} Cristal de ${crystalGain.el}!</p>` : '')
            + newAux.map(id => `<p style="margin:0;color:#ffeaa7;font-size:1.05rem">🎁 Novo artefato: <b>${esc(auxLabel(id))}</b>!</p>`).join('')
            + ups.map(u => `<p style="margin:0;color:#55efc4">⬆️ ${esc(names[u.id] || u.id)} subiu para o nível ${u.to}! +${u.to - u.from} ponto(s) para distribuir</p>`).join('')
            + (trained.length ? `<p style="margin:0;color:#74b9ff">🏋️ Um treino terminou! Busque no Treinador.</p>` : '');

        ev = rollEvent(world, stage);                            // depois de pagar: pode surgir emboscada ou minichefe
    }

    const hasNext = isWinner && stage.n < STAGES_PER_WORLD;
    const finished = isWinner && stage.n === STAGES_PER_WORLD;
    const label = chapter === 2 ? `${CHAPTER2.label} · ` : '';
    const head = finished
        ? `<p style="margin:0;color:#f1c40f;font-size:1.1rem">🎉 Você concluiu ${label}${esc(world.name)}!</p>`
        : `<p style="margin:0;color:#ccc">${world.icon} ${label}${esc(world.name)} — ${esc(stage.name)}</p>`;
    // A luta contra um arauto também é um ajuste da Crônica; no fim do mundo, o fluxo inteiro volta ao lugar.
    const hs = stage.boss && isWinner ? heraldsAtStage(world.id, stage.n) : [];
    const chronicleLine = hs.length
        ? `<p style="margin:4px 0;color:#d2a8ff;font-size:.92rem">🜏 ${esc(heraldNames(hs))} recua — o fluxo de ${esc(world.name)} se reajusta.</p>`
        : '';
    const restored = finished && chronicleOf(world.id)?.restored
        ? `<p style="margin:4px 0;color:#55efc4;font-size:.92rem">✅ Fluxo restaurado: ${esc(chronicleOf(world.id).restored)}</p>` : '';
    const bfInfo = stage.boss && isWinner
        ? storyBossFightInfo(world.id, stage.n, chapter, getStoryBossOverride(world.id, stage.n, chapter))
        : null;
    const bfReveal = bfInfo?.kind === 'trueForm' ? trueFormOf(world.id)?.reveal : null;
    const bossFightLine = bfInfo
        ? `<p style="margin:4px 0;color:#ffeaa7;font-size:.92rem">⚔️ ${bfInfo.kind === 'trueForm' ? 'Forma verdadeira derrotada' : `${bfInfo.herald ? 'Arauto' : 'Chefe do arco'} derrotado`}: <b>${esc(bfInfo.title)}</b> — ${esc(bfReveal || bfInfo.line)}</p>`
        : '';

    // com evento pendente, a escolha vem primeiro (sem "Próxima fase" para escapar dele)
    const tail = ev ? eventCardHtml(ev, btnStyle || undefined) : `
        <div style="display:flex; gap:12px; flex-wrap:wrap; justify-content:center;">
            ${hasNext ? `<button onclick="storyNext()" style="${btnStyle}">Próxima fase</button>
                         <button onclick="storyChangeTeam()" style="${btnStyle}">Trocar time</button>` : ''}
            <button onclick="location.reload()" style="${btnStyle}">${isWinner ? 'Jogar de novo' : 'Tentar de novo'}</button>
            <button onclick="location.replace('pages/historia.html')" style="${btnStyle}">Mapa</button>
            ${isWinner ? `<button onclick="location.replace('pages/colecao.html')" style="${btnStyle}">Coleção</button>` : ''}
        </div>`;

    const html = `${head}${chronicleLine}${restored}${bossFightLine}${reward}${tail}`;
    given = { key, html };
    return html;
}

// Fase seguinte: mantém o time da luta anterior e entra direto, ou abre o seletor para trocar.
// O time, o artefato e o pocketMode já estão no sessionStorage — basta trocar a fase atual.
function gotoNextStage(changeTeam = false) {
    const cur = getCurrentStage();
    if (!cur) return;
    const n = cur.stage.n + 1;
    let level = cur.stage.level;
    if (cur.seasonal) {
        const opts = {};
        if (cur.editionId) opts.editionId = cur.editionId;
        if (cur.planetId) opts.planetId = cur.planetId;
        setSeasonalStage(cur.seasonal, n, opts);
        level = buildSeasonalStages(cur.seasonal, [], opts)[n - 1]?.level ?? level;
    } else {
        setCurrentStage(cur.world.id, n, cur.chapter);
        level = buildStages(cur.world, cur.chapter)[n - 1]?.level ?? level;
    }
    sessionStorage.setItem('pocketAILevel', String(level));
    location.replace(changeTeam ? 'pages/seletor.html?modo=historia' : 'pages/luta.html');
}

if (typeof window !== 'undefined') {
    window.storyNext = () => gotoNextStage(false);          // direto para a próxima luta
    window.storyChangeTeam = () => gotoNextStage(true);     // mesma fase, mas passa pelo seletor
}