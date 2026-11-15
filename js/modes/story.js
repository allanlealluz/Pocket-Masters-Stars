import { STORY_KEY, addCoins, addXp, grantAux, tickTraining, ownedAuxIds } from '../core/save.js';
import { globalStage, coinsFor, xpFor, buildEnemyTeam, enemyPoints } from '../core/progression.js';
import { NOW_KEY as NOW, eventStage, beginEvent, rollEvent, eventCardHtml, eventOver } from './events.js';
import { WORLDS, buildStages, STAGES_PER_WORLD, UNLOCK_WORLDS_IN_ORDER,
         OVERRIDES, worldChars, WORLD_CHAR_CHANCE, WORLD_CHAR_MIN_STAGE } from '../data/story-data.js';
import { stageBgId } from '../data/arena-bg.js';
import { AI_LEVELS, rarityAllowed } from '../core/ai-levels.js';

// NOW (sessionStorage): fase que está sendo jogada agora. { worldId, n } ou { worldId, n, event } para eventos.

// ----- progresso das fases (salvo no navegador) -----
function read() {
    try { return JSON.parse(localStorage.getItem(STORY_KEY)) || {}; } catch { return {}; }
}
export const clearedOf = (worldId) => read()[worldId] || 0;           // maior fase vencida
export const stageUnlocked = (worldId, n) => n <= clearedOf(worldId) + 1;
export const worldUnlocked = (i) =>
    !UNLOCK_WORLDS_IN_ORDER || i === 0 || clearedOf(WORLDS[i - 1].id) >= STAGES_PER_WORLD;

export function markCleared(worldId, n) {
    try {
        const d = read();
        if (n > (d[worldId] || 0)) {
            d[worldId] = n;
            localStorage.setItem(STORY_KEY, JSON.stringify(d));
        }
    } catch (e) { console.warn('[story] não consegui salvar o progresso', e); }
}
export function resetProgress() {
    try { localStorage.removeItem(STORY_KEY); } catch {}
}
// Às vezes troca UMA tropa da fase por um personagem do banco cujo "world" é o deste mundo.
// A raridade respeita a dificuldade da fase (mesmo filtro da IA). O chefe nunca sai da frente.
function withWorldChars(world, stage, catalog) {
    if (stage.kind || stage.n < WORLD_CHAR_MIN_STAGE) return stage.enemies;     // evento tem time próprio
    if (OVERRIDES[stage.id]?.enemies) return stage.enemies;                     // fase montada à mão: não mexe
    const chance = stage.boss ? WORLD_CHAR_CHANCE.boss : WORLD_CHAR_CHANCE.normal;
    if (Math.random() >= chance) return stage.enemies;

    const lvl = AI_LEVELS[stage.level];
    const pool = worldChars(world.id, catalog)
        .filter(c => !stage.enemies.includes(c.id) && rarityAllowed(lvl, c.rarity));
    if (!pool.length) return stage.enemies;

    const pick = pool[Math.floor(Math.random() * pool.length)];
    const ids = [...stage.enemies];
    const slot = stage.boss ? 1 + Math.floor(Math.random() * 2) : Math.floor(Math.random() * ids.length);
    ids[slot] = pick.id;
    return ids;
}
// ----- fase atual (mapa -> seletor -> luta) -----
export function setCurrentStage(worldId, n) {
    sessionStorage.setItem(NOW, JSON.stringify({ worldId, n }));
}
export function clearCurrentStage() {
    sessionStorage.removeItem(NOW);
}
// { world, stage } ou null quando NÃO está no Modo História. Em evento, stage.kind = 'ambush' | 'miniboss'.
export function getCurrentStage() {
    try {
        const { worldId, n, event } = JSON.parse(sessionStorage.getItem(NOW));
        const world = WORLDS.find(w => w.id === worldId);
        if (!world) return null;
        const stage = event ? eventStage(event) : buildStages(world)[n - 1];
        return stage ? { world, stage } : null;
    } catch { return null; }
}

function pickEnemyAux(world, stage, auxCatalog = []) {
    if (stage.kind || stage.n <= 10) return null; // fases 1-10 comuns sem artefato
    const list = Array.isArray(auxCatalog) ? auxCatalog : [];
    const worldPool = list.filter(a => a.world === world.id);
    const freePool = list.filter(a => !a.world);
    const pool = worldPool.length ? worldPool : freePool;
    if (!pool.length) return null;
    if (stage.boss) return pool[(stage.n + Math.floor(Math.random() * pool.length)) % pool.length].id;
    return pool[stage.n % pool.length].id;
}

// O que a partida contra a IA precisa saber sobre a fase (use no startAIMatch):
// { enemyTeam(catalogo) -> 3 inimigos já com os pontos da fase, auxId, level, title, bg } ou null
// "catalogo" = personagens.json + npcs.json juntos (veja ENCAIXES.md)
export function getStageSetup(auxCatalog = []) {
    const cur = getCurrentStage();
    if (!cur) return null;
    const { world, stage } = cur;
    // evento: se a página recarregou no meio da luta, conta como fuga e volta ao mapa
    if (stage.kind && !beginEvent(stage.id)) { location.replace('pages/historia.html'); return null; }
    const g = globalStage(world.id, stage.n);
    return {
        enemyIds: stage.enemies,
        enemyTeam: (catalog) => buildEnemyTeam(catalog, withWorldChars(world, stage, catalog), g, stage.boss, stage.extra || {}),
        bonusPoints: enemyPoints(g, stage.boss),
        auxId: pickEnemyAux(world, stage, auxCatalog),
        level: stage.level,
        bg: stageBgId(world, stage),
        title: `${world.name} - ${stage.name}`
    };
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

    const { world, stage } = cur;
    const key = `${stage.id}-${isWinner}`;
    if (given && given.key === key) return given.html;

    const team = sessionTeam();
    const ids = Array.isArray(playerTeamIds) ? playerTeamIds : team.map(c => c.id);
    const names = Object.fromEntries(team.map(c => [c.id, c.name]));

    // Treinador: toda vitória (fase comum, repetida ou evento) aproxima da volta de quem está treinando
    const trained = isWinner ? tickTraining() : [];

    // ----- luta de EVENTO (emboscada / minichefe): regras próprias em events.js -----
    if (stage.kind) {
        const html = eventOver({ win: isWinner, world, stage, ids, btn: btnStyle || undefined });
        given = { key, html };
        return html;
    }

    let reward = '';
    let ev = null;

    if (isWinner) {
        const replay = stage.n <= clearedOf(world.id);        // antes de registrar a vitória
        const g = globalStage(world.id, stage.n);
        const coins = coinsFor(g, stage.boss, replay);
        const xp = xpFor(g, stage.boss, replay);

        addCoins(coins);
        const ups = addXp(ids, xp);
        markCleared(world.id, stage.n);
        const dropped = (stage.drops && stage.drops.length) ? stage.drops : rollStageDrops(world, stage);
        const newAux = dropped.filter(grantAux);     // só os que você ainda não tinha

        reward = `<p style="margin:0;color:#f1c40f;font-size:1.1rem">+${coins} 🪙 · +${xp} XP${replay ? ' (fase repetida)' : ''}</p>`
            + newAux.map(id => `<p style="margin:0;color:#ffeaa7;font-size:1.05rem">🎁 Novo artefato: <b>${esc(auxLabel(id))}</b>!</p>`).join('')
            + ups.map(u => `<p style="margin:0;color:#55efc4">⬆️ ${esc(names[u.id] || u.id)} subiu para o nível ${u.to}! +${u.to - u.from} ponto(s) para distribuir</p>`).join('')
            + (trained.length ? `<p style="margin:0;color:#74b9ff">🏋️ Um treino terminou! Busque no Treinador.</p>` : '');

        ev = rollEvent(world, stage);                            // depois de pagar: pode surgir emboscada ou minichefe
    }

    const hasNext = isWinner && stage.n < STAGES_PER_WORLD;
    const finished = isWinner && stage.n === STAGES_PER_WORLD;
    const head = finished
        ? `<p style="margin:0;color:#f1c40f;font-size:1.1rem">🎉 Você concluiu ${esc(world.name)}!</p>`
        : `<p style="margin:0;color:#ccc">${world.icon} ${esc(world.name)} — ${esc(stage.name)}</p>`;

    // com evento pendente, a escolha vem primeiro (sem "Próxima fase" para escapar dele)
    const tail = ev ? eventCardHtml(ev, btnStyle || undefined) : `
        <div style="display:flex; gap:12px; flex-wrap:wrap; justify-content:center;">
            ${hasNext ? `<button onclick="storyNext()" style="${btnStyle}">Próxima fase</button>` : ''}
            <button onclick="location.reload()" style="${btnStyle}">${isWinner ? 'Jogar de novo' : 'Tentar de novo'}</button>
            <button onclick="location.replace('pages/historia.html')" style="${btnStyle}">Mapa</button>
            ${isWinner ? `<button onclick="location.replace('pages/colecao.html')" style="${btnStyle}">Coleção</button>` : ''}
        </div>`;

    const html = `${head}${reward}${tail}`;
    given = { key, html };
    return html;
}

// vai para a fase seguinte (volta ao seletor para escolher o time)
if (typeof window !== 'undefined') {
    window.storyNext = () => {
        const cur = getCurrentStage();
        if (!cur) return;
        setCurrentStage(cur.world.id, cur.stage.n + 1);
        location.replace('pages/seletor.html?modo=historia');
    };
}