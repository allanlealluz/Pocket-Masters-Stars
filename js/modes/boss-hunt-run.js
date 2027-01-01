// js/boss-hunt-run.js — Boss Hunt com persistência: catálogo local, montagem da luta e pagamento.
// O progresso fica em profile.bossHunt (sincroniza com a conta pelo js/cloud.js, via notifyChange).
//   wins/losses = total do modo · seen[id] = vitórias contra aquele chefe · best[id] = melhor tempo (ms)
import { getProfile, PROFILE_KEY, notifyChange, addCoins, addXp, grantAux, addStardust } from '../core/save.js';
import { bossMatch, bossRewards, isValidBoss } from './boss-hunt.js';
import { bossHuntArtifactFor } from '../data/mode-artifacts.js';
import { getAux, getBosses } from '../data/catalog.js';
import { isStoryBossOverride } from '../data/story-bosses.js';

const NOW = 'pocketBossNow';                                  // sessionStorage: a luta que está rolando
export const isBossHunt = () => sessionStorage.getItem('pocketMode') === 'bosshunt';

const fresh = () => ({ wins: 0, losses: 0, seen: {}, best: {} });
export const getHunt = () => {
    const h = { ...fresh(), ...(getProfile().bossHunt || {}) };
    h.seen = { ...(h.seen || {}) }; h.best = { ...(h.best || {}) };
    return h;
};
function writeHunt(h) {
    const p = getProfile();
    p.bossHunt = h;
    try { localStorage.setItem(PROFILE_KEY, JSON.stringify(p)); } catch (e) { console.warn('[boss-hunt] não consegui salvar', e); }
    notifyChange();
}

// ----- catálogo (json/bosses.json + coleção `chefes` do Criador de Chefes) -----
// Só exibe os chefes canônicos do Boss Hunt (ids do json/bosses.json). O banco
// pode sobrescrever esses mesmos ids (edições do Criador), mas chefes extras do
// banco (ex.: da Incursão / criados avulsos) não devem vazar para o Boss Hunt.
let cache = null;
const byOrder = (a, b) => (a.order ?? 1e9) - (b.order ?? 1e9) || String(a.id).localeCompare(b.id);
const fetchBossJsonIds = async () => {
    try {
        const r = await fetch('json/bosses.json');
        if (!r.ok) return null;
        const list = await r.json();
        return new Set((Array.isArray(list) ? list : []).map(b => b && b.id).filter(Boolean));
    } catch {
        return null;
    }
};
export async function loadBosses() {
    if (cache) return cache;
    const [r, jsonIds] = await Promise.all([getBosses(), fetchBossJsonIds()]);
    const list = (r?.list || [])
        .filter(b => !isStoryBossOverride(b))
        .filter(isValidBoss)
        .filter(b => !jsonIds || jsonIds.has(b.id));
    if (!list.length) throw new Error('Nenhum chefe válido disponível (json/bosses.json e coleção chefes).');
    return (cache = list.sort(byOrder));
}

// Chefe escolhido no hub (boss-hunt.html -> seletor.html?modo=bosshunt&boss=<id>)
export const currentBossId = () => sessionStorage.getItem('pocketBoss');

// ----- montar a luta -----
// team: o time que veio do seletor; a montagem aplica nível, pontos e a escala do chefe.
// ascensão: quantas vezes você já derrotou este chefe (synergy de cabeça quente).
export async function buildBossMatch({ team }) {
    const id = currentBossId();
    const bosses = await loadBosses();
    const boss = bosses.find(b => b.id === id);
    if (!boss) throw new Error('Escolha um chefe no Boss Hunt antes de lutar.');
    const ascension = (getHunt().seen[id] || 0);   // vitórias contra este chefe
    const m = bossMatch({ boss, team, ascension });
    // Catálogo completo: um artefato criado no criador-aux com origem Boss Hunt para este chefe
    // substitui a definição padrão do código na concessão.
    const artifact = (await getAux()).list.find(a => a?.origin === 'bosshunt' && a.bossHuntBoss === id)
        || bossHuntArtifactFor(id);
    sessionStorage.setItem(NOW, JSON.stringify({
        boss: boss.id, name: boss.name, icon: boss.icon || '👹', avgLv: m.avgLv, ascension: m.ascension,
        team: team.map(c => ({ id: c.id, name: c.name, level: c.level || 1, rarity: c.rarity })),
        aux: artifact ? { id: artifact.id, name: artifact.name, icon: artifact.icon } : null
    }));
    return m;
}

// ----- fim da luta: paga e registra (só uma vez por luta) -----
// Devolve { boss, name, icon, win, coins, xp, ups, first, ms, best, nextBest } ou null se não há luta em andamento.
export function settleBoss(win, ms = 0) {
    let now;
    try { now = JSON.parse(sessionStorage.getItem(NOW)); } catch { now = null; }
    if (!now) return null;
    if (now.result) return now.result;                        // já pago (o overlay pode ser redesenhado)

    const id = now.boss, hunt = getHunt(), out = {
        boss: id, name: now.name, icon: now.icon || '👹', win, coins: 0, xp: 0, ups: [], first: false,
        ms: Math.max(0, Math.round(ms)), best: hunt.best[id] || 0, nextBest: false,
        ascension: now.ascension ?? 0,
        names: Object.fromEntries(now.team.map(c => [c.id, c.name]))
    };
    if (win) {
        const first = !hunt.seen[id];
        const ascension = now.ascension ?? 0;
        const r = bossRewards({ boss: { id }, team: now.team, firstClear: first, ascension });
        addCoins(r.coins);
        out.ups = [...addXp(r.ids, r.xp), ...addXp(r.weak, r.weakXp)];
        out.weak = r.weak; out.weakXp = r.weak.length ? r.weakXp : 0;
        out.coins = r.coins; out.xp = r.xp; out.first = first;
        hunt.wins++;
        hunt.seen[id] = (hunt.seen[id] || 0) + 1;
        if (out.ms > 0 && (!hunt.best[id] || out.ms < hunt.best[id])) { hunt.best[id] = out.ms; out.nextBest = true; }
        // Primeira vitória contra um chefe concede o artefato exclusivo dele no Boss Hunt.
        if (first) {
            const artifact = now.aux || bossHuntArtifactFor(id);
            if (artifact) {
                const isNew = grantAux(artifact.id);
                out.aux = { id: artifact.id, name: artifact.name, icon: artifact.icon, isNew };
                if (!isNew) { addStardust(1); out.auxDupDust = 1; }
            }
        }
    } else {
        hunt.losses++;
    }
    writeHunt(hunt);
    out.best = hunt.best[id] || 0;
    now.result = out;
    sessionStorage.setItem(NOW, JSON.stringify(now));
    return out;
}
