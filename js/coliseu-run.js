// js/coliseu-run.js — o Coliseu com persistência: progresso da rodada (no perfil, sincroniza com a conta),
// montagem da luta a partir do catálogo e pagamento das recompensas.
// O progresso fica em profile.coliseu; o localStorage é cache e o js/cloud.js envia para a nuvem (via notifyChange).
import { getProfile, PROFILE_KEY, notifyChange, addCoins, addXp } from './save.js';
import { applyProgress } from './progression.js';
import { withNpcs } from './npcs.js';
import { makeRng } from './engine/rng.js';
import { coliseuMatch, rewardsFor, RESET_ON_LOSS } from './coliseu.js';

const NOW = 'pocketColiseuNow';   // sessionStorage: a luta que está rolando (o hook de fim de luta lê daqui)
export const isColiseu = () => sessionStorage.getItem('pocketMode') === 'coliseu';

// ----- progresso da rodada -----
const fresh = () => ({ fight: 1, wins: 0, losses: 0, bestFight: 1, champions: [], lastRule: null });
export const getRun = () => ({ ...fresh(), ...(getProfile().coliseu || {}) });
function writeRun(run) {
    const p = getProfile();
    p.coliseu = run;
    try { localStorage.setItem(PROFILE_KEY, JSON.stringify(p)); } catch (e) { console.warn('[coliseu] não consegui salvar', e); }
    notifyChange();
}
export const resetRun = () => { const r = getRun(); writeRun({ ...r, fight: 1, lastRule: null }); };

let champCache = null;
export async function loadChampions() {
    if (champCache) return champCache;
    const r = await fetch('json/campeoes.json');
    if (!r.ok) throw new Error(`Falha ao carregar json/campeoes.json (HTTP ${r.status})`);
    return (champCache = await r.json());
}

// ----- montar a luta -----
// team: o time que veio do seletor; catalog: personagens.json/banco. Seu time sai com nível e pontos do perfil.
export async function buildColiseuMatch({ team, catalog, seed }) {
    const [pool, champions] = await Promise.all([withNpcs(catalog), loadChampions()]);
    const owned = getProfile().chars, run = getRun();
    const mine = team.map(m => applyProgress(catalog.find(x => x.id === m.id) || m, owned[m.id]));
    const m = coliseuMatch({ team: mine, pool, champions, fight: run.fight, rng: makeRng(seed), lastRule: run.lastRule });
    sessionStorage.setItem(NOW, JSON.stringify({
        fight: run.fight, champion: m.champion ? { id: m.champion.id, name: m.champion.name } : null, rule: m.arena.rule,
        avgLv: m.avgLv, team: mine.map(c => ({ id: c.id, name: c.name, level: c.level || 1 }))
    }));
    return m;
}

// ----- fim da luta: paga e avança (só uma vez por luta) -----
// Devolve { fight, champion, win, coins, xp, ups, names, nextFight } ou null se não há luta em andamento.
export function settleMatch(win) {
    let now;
    try { now = JSON.parse(sessionStorage.getItem(NOW)); } catch { now = null; }
    if (!now) return null;
    if (now.result) return now.result;                                  // já pago (o overlay pode ser desenhado de novo)

    const run = getRun(), out = { fight: now.fight, champion: now.champion, win, coins: 0, xp: 0, ups: [], names: Object.fromEntries(now.team.map(c => [c.id, c.name])) };
    if (win) {
        const r = rewardsFor({ fight: now.fight, champion: !!now.champion, avgLv: now.avgLv, team: now.team });
        addCoins(r.coins);
        out.ups = [...addXp(r.normal, r.xp), ...addXp(r.weak, r.weakXp)];
        out.coins = r.coins; out.xp = r.xp; out.weakXp = r.weak.length ? r.weakXp : 0; out.weak = r.weak;
        run.wins++;
        run.fight = now.fight + 1;
        if (now.champion && !run.champions.includes(now.champion.id)) run.champions.push(now.champion.id);
    } else {
        run.losses++;
        if (RESET_ON_LOSS) run.fight = 1;
    }
    run.bestFight = Math.max(run.bestFight, run.fight);
    run.lastRule = now.rule;
    writeRun(run);
    out.nextFight = run.fight;
    now.result = out;
    sessionStorage.setItem(NOW, JSON.stringify(now));
    return out;
}