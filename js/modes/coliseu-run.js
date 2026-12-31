// js/coliseu-run.js — o Coliseu com persistência: progresso da rodada (no perfil, sincroniza com a conta),
// montagem da luta a partir do catálogo e pagamento das recompensas.
// O progresso fica em profile.coliseu; o localStorage é cache e o js/cloud.js envia para a nuvem (via notifyChange).
//   fight = luta dentro do ciclo (1-50) · cycle = ciclos já concluídos (0 = primeiro) · bestFight = melhor luta "corrida"
import { getProfile, PROFILE_KEY, notifyChange, addCoins, addXp, grantChar, grantAux, addStardust } from '../core/save.js';
import { personagensPor } from '../core/acquisition.js';
import { applyProgress } from '../core/progression.js';
import { withNpcs } from '../data/npcs.js';
import { makeRng } from '../engine/rng.js';
import { getChampions, getAux } from '../data/catalog.js';
import { coliseumArtifactForCycle } from '../data/mode-artifacts.js';
import { coliseuMatch, rewardsFor, RESET_ON_LOSS, CYCLE_LEN, splitFight } from './coliseu.js';

const NOW = 'pocketColiseuNow';   // sessionStorage: a luta que está rolando (o hook de fim de luta lê daqui)
export const isColiseu = () => sessionStorage.getItem('pocketMode') === 'coliseu';

// ----- progresso da rodada -----
const fresh = () => ({ fight: 1, cycle: 0, wins: 0, losses: 0, bestFight: 1, champions: [], lastRule: null });
export const getRun = () => {
    const r = { ...fresh(), ...(getProfile().coliseu || {}) };
    if (r.fight > CYCLE_LEN) {                                   // rodada salva antes dos ciclos (ex.: luta 63 = ciclo 2, luta 13)
        const s = splitFight(r.fight);
        r.cycle = (r.cycle || 0) + s.cycle;
        r.fight = s.fight;
    }
    return r;
};
function writeRun(run) {
    const p = getProfile();
    p.coliseu = run;
    try { localStorage.setItem(PROFILE_KEY, JSON.stringify(p)); } catch (e) { console.warn('[coliseu] não consegui salvar', e); }
    notifyChange();
}
// Reiniciar = volta à luta 1 do ciclo 1. Com { keepCycle: true } volta só à luta 1 do ciclo atual.
export const resetRun = ({ keepCycle = false } = {}) => {
    const r = getRun();
    writeRun({ ...r, fight: 1, cycle: keepCycle ? r.cycle : 0, lastRule: null });
};

// ----- campeões -----
// O Coliseu usa SÓ os 20 chefes atuais de json/campeoes.json. Documentos antigos que ainda
// existam no banco (ids fora dessa lista) são ignorados. A FICHA LOCAL é a dona do balanceamento
// (stats, mecânicas, skills, regra, ordem e arte): um documento atrasado no banco nunca pode
// ressuscitar valores antigos. Do banco só valem os campos de apresentação (nome/descrição/ícone).
const byOrder = (a, b) => (a.order ?? 1e9) - (b.order ?? 1e9) || String(a.id).localeCompare(b.id);
let champsCache = null;
export function onlyCurrentChampions(local, fromDb = []) {
    const dbById = new Map((fromDb || []).map(c => [c?.id, c]));
    return local.map(c => {
        const dbC = dbById.get(c.id);
        if (!dbC) return c;
        return { ...dbC, ...c, name: dbC.name ?? c.name, desc: dbC.desc ?? c.desc, icon: dbC.icon ?? c.icon };
    }).sort(byOrder);
}
export async function loadChampions() {
    if (champsCache) return champsCache;
    let local = null;
    try {
        const r = await fetch('json/campeoes.json');
        if (r.ok) { const data = await r.json(); if (Array.isArray(data) && data.length) local = data; }
    } catch (e) { console.warn('[coliseu] não consegui ler json/campeoes.json', e); }
    if (!local) {                                            // só sem o JSON local cai no banco
        const { list } = await getChampions();
        return (champsCache = [...list].sort(byOrder));
    }
    let fromDb = [];
    try { fromDb = (await getChampions()).list || []; } catch (e) { console.warn('[coliseu] banco indisponível; usando só os campeões locais', e); }
    return (champsCache = onlyCurrentChampions(local, fromDb));
}

// ----- montar a luta -----
// team: o time que veio do seletor; catalog: personagens.json/banco. Seu time sai com nível e pontos do perfil.
export async function buildColiseuMatch({ team, catalog, seed }) {
    const [pool, champions] = await Promise.all([withNpcs(catalog), loadChampions()]);
    const owned = getProfile().chars, run = getRun();
    const mine = team.map(m => applyProgress(catalog.find(x => x.id === m.id) || m, owned[m.id]));
    const m = coliseuMatch({ team: mine, pool, champions, fight: run.fight, cycle: run.cycle, rng: makeRng(seed), lastRule: run.lastRule });
    // Campeão vencido pela 1ª vez pode dar um personagem MARCADO como exclusivo do Coliseu.
    // Fichas antigas não entram aqui (ver acquisition.js), então o drop atual não muda.
    const firstChampion = !!m.champion && !run.champions.includes(m.champion.id);
    const rewardPool = firstChampion ? personagensPor(catalog, 'coliseu').filter(c => !owned[c.id]) : [];
    const reward = rewardPool.length ? rewardPool[Math.floor(Math.random() * rewardPool.length)] : null;
    // Artefato de ciclo: usa o catálogo completo, então um artefato criado no criador-aux
    // com origem Coliseu e o mesmo ciclo aparece no lugar da definição padrão do código.
    const cycleArtifact = (await getAux()).list.find(a => a?.origin === 'coliseu'
        && Number(a.coliseuCycle) === run.cycle + 1) || coliseumArtifactForCycle(run.cycle + 1);
    sessionStorage.setItem(NOW, JSON.stringify({
        fight: run.fight, cycle: run.cycle, champion: m.champion ? { id: m.champion.id, name: m.champion.name } : null, rule: m.arena.rule,
        avgLv: m.avgLv, team: mine.map(c => ({ id: c.id, name: c.name, level: c.level || 1, rarity: c.rarity })),
        reward: reward ? { id: reward.id, name: reward.name, rarity: reward.rarity } : null,
        aux: { id: cycleArtifact.id, name: cycleArtifact.name, icon: cycleArtifact.icon }
    }));
    return m;
}

// ----- fim da luta: paga e avança (só uma vez por luta) -----
// Devolve { fight, cycle, champion, win, coins, xp, ups, names, nextFight, cycleClear, nextCycle } ou null se não há luta em andamento.
export function settleMatch(win) {
    let now;
    try { now = JSON.parse(sessionStorage.getItem(NOW)); } catch { now = null; }
    if (!now) return null;
    if (now.result) return now.result;                                  // já pago (o overlay pode ser desenhado de novo)

    const cycle = now.cycle || 0;
    const run = getRun(), out = { fight: now.fight, cycle, champion: now.champion, win, coins: 0, xp: 0, dust: 0, ups: [], cycleClear: false, names: Object.fromEntries(now.team.map(c => [c.id, c.name])) };
    if (win) {
        const r = rewardsFor({ fight: now.fight, champion: !!now.champion, avgLv: now.avgLv, team: now.team, cycle });
        addCoins(r.coins);
        out.ups = [...addXp(r.normal, r.xp), ...addXp(r.weak, r.weakXp)];
        if (r.dust) { addStardust(r.dust); out.dust = r.dust; }
        out.coins = r.coins; out.cycleBonus = r.cycleBonus; out.xp = r.xp; out.weakXp = r.weak.length ? r.weakXp : 0; out.weak = r.weak;
        run.wins++;
        if (now.fight >= CYCLE_LEN) {                                   // derrotou o campeão da luta 50: próximo ciclo, mais difícil
            run.cycle = cycle + 1;
            run.fight = 1;
            run.lastRule = null;
            out.cycleClear = true;
            // Cada um dos 5 primeiros ciclos concede um artefato exclusivo do Coliseu.
            const artifact = now.aux || coliseumArtifactForCycle(cycle + 1);
            if (artifact) {
                const isNew = grantAux(artifact.id);
                out.aux = { id: artifact.id, name: artifact.name, icon: artifact.icon, isNew };
                if (!isNew) { addStardust(1); out.auxDupDust = 1; }
            }
        } else run.fight = now.fight + 1;
        if (now.champion && !run.champions.includes(now.champion.id)) {
            run.champions.push(now.champion.id);
            if (now.reward) {
                const isNew = grantChar(now.reward);
                out.char = { ...now.reward, isNew };
                if (!isNew) { addStardust(1); out.dupDust = 1; }
            }
        }
    } else {
        run.losses++;
        if (RESET_ON_LOSS) run.fight = 1;
    }
    run.bestFight = Math.max(run.bestFight, run.cycle * CYCLE_LEN + run.fight);
    if (!out.cycleClear) run.lastRule = now.rule;
    writeRun(run);
    out.nextFight = run.fight;
    out.nextCycle = run.cycle;
    now.result = out;
    sessionStorage.setItem(NOW, JSON.stringify(now));
    return out;
}