// js/abismo-run.js — Abismo com persistência: a run (nível, moedas acumuladas, tesouros) fica na
// sessão; o RECORDE e o saque ficam em profile.abismo (sincronizado pelo cloud.js via notifyChange).
// O HP/energia do time não é serializado: a mesma Battle permanece em memória entre ondas.
import { getProfile, PROFILE_KEY, notifyChange, addCoins, addXp, addStardust, saveProfile } from '../core/save.js';
import { addElementalCrystals, charElement } from '../core/transcendence.js';
import { withNpcs } from '../data/npcs.js';
import { makeRng } from '../engine/rng.js';
import { AI_LEVELS, bossAiLevel } from '../core/ai-levels.js';
import { bossMatch } from './boss-hunt.js';
import { loadBosses } from './boss-hunt-run.js';
import { storyBossCard } from '../data/story-bosses.js';
import { WORLDS } from '../data/story-data.js';
import {
    CYCLE_LEN, difficulty, buildOpponents, rampFighter, pickBoss,
    coinsForWave, xpForWave, dustForWave, treasureOptions,
    applyPassiveBoosts, applyTreasureBoost, startingEnergy
} from './abismo.js';

const RUN_KEY = 'pocketAbismoRun';      // sessionStorage: progresso da run atual
const NOW_KEY = 'pocketAbismoNow';      // sessionStorage: onda em andamento (o hook lê daqui)

export const isAbismo = () => sessionStorage.getItem('pocketMode') === 'abismo';

const readJson = (key) => { try { return JSON.parse(sessionStorage.getItem(key)); } catch { return null; } };
const writeJson = (key, value) => { try { sessionStorage.setItem(key, JSON.stringify(value)); } catch (e) { console.warn('[abismo] não consegui salvar a sessão', e); } };
const fresh = () => ({ id: null, level: 1, coins: 0, xp: 0, dust: 0, teamIds: [], wins: 0, bestLevel: 0, boosts: [], pendingTreasure: false, startedAt: 0, crystals: {} });

export function getRun() {
    const d = readJson(RUN_KEY);
    if (!d || typeof d !== 'object' || !d.id) return null;
    return {
        ...fresh(), ...d,
        level: Math.max(1, Math.floor(Number(d.level) || 1)),
        coins: Math.max(0, Math.floor(Number(d.coins) || 0)),
        xp: Math.max(0, Math.floor(Number(d.xp) || 0)),
        dust: Math.max(0, Math.floor(Number(d.dust) || 0)),
        teamIds: Array.isArray(d.teamIds) ? d.teamIds.filter(x => typeof x === 'string') : [],
        wins: Math.max(0, Math.floor(Number(d.wins) || 0)),
        bestLevel: Math.max(0, Math.floor(Number(d.bestLevel) || 0)),
        boosts: Array.isArray(d.boosts) ? d.boosts.filter(x => typeof x === 'string') : [],
        pendingTreasure: !!d.pendingTreasure,
        crystals: (d.crystals && typeof d.crystals === 'object' && !Array.isArray(d.crystals)) ? d.crystals : {}
    };
}

export function startRun() {
    const run = {
        ...fresh(),
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        startedAt: Date.now()
    };
    writeJson(RUN_KEY, run);
    return run;
}

export function writeRun(run) { writeJson(RUN_KEY, run); return run; }
export function getNow() { return readJson(NOW_KEY); }

// Registra a onda que está começando. O hook lê daqui para saber o nível/vitória; sem isso, a
// próxima onda reaproveitaria o `result` da anterior e não poderia ser pontuada.
export function markAbismoWave({ run, seed = 1, kind = 'normal', team = [] }) {
    if (!run) return null;
    const now = {
        runId: run.id, level: run.level, seed, kind,
        team: (team || []).map(c => ({ id: c.id, name: c.name, level: c.level || 1, rarity: c.rarity })),
        result: null
    };
    writeJson(NOW_KEY, now);
    return now;
}

export function clearRun() {
    try { sessionStorage.removeItem(RUN_KEY); sessionStorage.removeItem(NOW_KEY); } catch {}
}

// Soma os cristais de um mapa { elemento: n }.
export const totalCrystals = (crystals) => Object.entries(crystals || {})
    .reduce((n, [, v]) => n + Math.max(0, Math.floor(Number(v) || 0)), 0);

// Fecha a run: saca as moedas UMA vez, atualiza recorde e limpa a sessão. reason = 'derrota' | 'saida'.
export function settleAbismoRun(reason = 'derrota') {
    const run = getRun();
    if (!run) return null;
    const profile = getProfile();
    if ((profile.abismo?.paidRuns || []).includes(run.id)) {
        clearRun();
        return { already: true, coins: 0, xp: 0, dust: 0, ups: [], best: profile.abismo.best || 0, level: run.level, reason, crystals: {}, crystalsTotal: 0 };
    }
    const coins = Math.max(0, Math.floor(run.coins));
    if (coins) addCoins(coins);                       // único lugar que dá moedas ao jogador
    // XP acumulado por onda: o mesmo total vai para cada personagem que entrou na run.
    const xp = Math.max(0, Math.floor(run.xp) || 0);
    const dust = Math.max(0, Math.floor(run.dust) || 0);
    let ups = [];
    if (xp && Array.isArray(run.teamIds) && run.teamIds.length) ups = addXp(run.teamIds, xp);
    if (dust) addStardust(dust);
    const crystals = run.crystals || {};
    const paidCrystals = {};
    for (const [el, amount] of Object.entries(crystals)) {
        const n = Math.max(0, Math.floor(Number(amount) || 0));
        if (!n) continue;
        addElementalCrystals(el, n);
        paidCrystals[el] = n;
    }

    const p = getProfile();
    const a = p.abismo || { best: 0, runs: 0, paidRuns: [] };
    const level = run.level;
    p.abismo = {
        ...a,
        best: Math.max(Number(a.best) || 0, run.bestLevel || 0, level),
        runs: (Number(a.runs) || 0) + 1,
        lastLevel: level,
        lastCoins: coins,
        lastXp: xp,
        lastDust: dust,
        lastReason: reason,
        lastAt: Date.now(),
        paidRuns: [...new Set([...(a.paidRuns || []), run.id])].slice(-20)
    };
    saveProfile(p);
    clearRun();
    return { already: false, coins, xp, dust, ups, best: p.abismo.best, level, reason, boosts: run.boosts.length,
        crystals: paidCrystals, crystalsTotal: totalCrystals(paidCrystals) };
}

// ----- catálogo de chefes (Boss Hunt ↔ História, alternando a cada ciclo de 10) -----
let bossCache = null;
export async function loadAbismoBosses(catalog = []) {
    if (bossCache) return bossCache;
    let hunt = [];
    try { hunt = await loadBosses(); }
    catch (e) { console.warn('[abismo] chefes do Boss Hunt indisponíveis', e); }
    // Os arautos do Cap. 1 são NPCs, não personagens. Sem o catálogo de NPCs o storyBossCard
    // devolve uma ficha sem role/types, e o HUD quebra no toUpperCase() ao entrar na onda 20.
    const npcCatalog = await withNpcs(catalog);
    const history = WORLDS
        .map(w => storyBossCard({ worldId: w.id, n: 20, chapter: 1, catalog: npcCatalog }))
        .filter(Boolean);
    return (bossCache = [
        ...hunt.map(b => ({ ...b, source: 'bosshunt' })),
        ...history.map(b => ({ ...b, source: 'historia' }))
    ]);
}

// ----- montagem da onda -----
export async function buildAbismoWave({ run, team, catalog = [], bossPool = [], seed = 1 }) {
    const level = run.level;
    const D = difficulty(level);
    const rng = makeRng((Number(seed) || 1) + level * 7919);
    const alive = (team || []).filter(f => f && typeof f === 'object' && 'alive' in f ? f.alive : true);
    // Nível/raridade dos adversários vêm da onda, não do time do jogador. O bossMatch abaixo também
    // usa estes descritores, então o chefe escala pelo nível base do Abismo e não pela sua coleção.
    const descriptors = alive.map(f => ({ ...f, level: D.baseLevel, rarity: D.rarity }));

    // Reforços passivos entram aqui (uma vez por stack); os imediatos já agiram no tesouro.
    applyPassiveBoosts(team || [], run.boosts);

    // O fundo é SEMPRE o do Abismo (img/fundos/abismo-generic.png), inclusive na onda do chefe.
    let teamB, aiLevel, boss = null;
    const bg = 'abismo';
    if (D.kind === 'boss') {
        const card = pickBoss(level, bossPool, rng);
        if (!card) throw new Error('Abismo: não há chefes disponíveis para a onda ' + level + '.');
        const m = bossMatch({ boss: card, team: descriptors, aiLevel: D.aiLevel });
        // O chefe já vem escalado pelo Boss Hunt; a rampa do Abismo entra com peso menor.
        const soft = 1 + (D.mult - 1) * 0.6;
        teamB = [rampFighter(m.teamB[0], soft)];
        boss = m.boss;
        aiLevel = bossAiLevel(D.aiLevel);
    } else {
        const pool = await withNpcs(catalog);
        teamB = buildOpponents({ pool, team: descriptors, rng, level, D, avoidIds: run.lastEnemyIds || [] });
        aiLevel = AI_LEVELS[D.aiLevel];
    }
    const label = D.kind === 'boss' ? `👑 ${boss?.name || 'Chefe'}` : D.kind === 'elite' ? '💀 Elite' : '⚔️ Normal';
    return {
        teamA: team, teamB, arena: null, bg, boss,
        avgLv: D.baseLevel, aiLevel,
        level, kind: D.kind, energyBonus: startingEnergy(run.boosts),
        title: `Abismo — Onda ${level} · inimigos nível ${D.baseLevel} · ${label}`
    };
}

export async function beginAbismoRun({ team, catalog = [], seed = Date.now() }) {
    const run = getRun() || startRun();
    // Quem recebe o XP acumulado no saque: o time escolhido nesta sessão (pode ser trocado ao continuar).
    run.teamIds = (team || []).map(c => c?.id).filter(Boolean);
    const bossPool = await loadAbismoBosses(catalog);
    const m = await buildAbismoWave({ run, team, catalog, bossPool, seed });
    run.lastEnemyIds = (m.teamB || []).map(c => c?.id).filter(Boolean);
    writeRun(run);
    markAbismoWave({ run, seed, kind: m.kind, team });
    return { ...m, run, bossPool, seed };
}

// Vitória da onda: acumula moedas (sem pagar ainda), avança o nível e prepara o tesouro no 10.
export function recordAbismoWin({ level, kind, teamSize, team = [] }) {
    const now = getNow(), run = getRun();
    if (!now || !run || now.result || now.runId !== run.id || now.level !== level) return null;
    const gain = coinsForWave({ level, kind, teamSize, boosts: run.boosts });
    const xpGain = xpForWave({ level, kind, teamSize });
    const dustGain = dustForWave({ kind });
    const reached = Math.max(run.bestLevel || 0, level);
    const options = level % CYCLE_LEN === 0
        ? treasureOptions(run.boosts, team, makeRng((Number(now.seed) || 1) + level * 104729))
        : null;

    run.coins += gain;
    run.xp = (run.xp || 0) + xpGain;
    run.dust = (run.dust || 0) + dustGain;
    run.wins += 1;
    // Cristal elemental: 1 por chefe batido (ciclo de 10 ondas), do elemento do time que lutou.
    const crystals = {};
    if (level % CYCLE_LEN === 0) {
        for (const c of (team || [])) {
            const el = charElement(c);
            run.crystals[el] = Math.max(0, Math.floor(Number(run.crystals[el]) || 0) + 1);
            crystals[el] = (crystals[el] || 0) + 1;
        }
    }
    run.level = level + 1;
    run.bestLevel = reached;
    run.pendingTreasure = !!options;
    writeRun(run);

    now.result = { level, kind, win: true, coins: gain, total: run.coins,
        xp: xpGain, xpTotal: run.xp, dust: dustGain, dustTotal: run.dust,
        nextLevel: run.level, options,
        crystals, crystalsTotal: totalCrystals(run.crystals) };
    writeJson(NOW_KEY, now);
    return now.result;
}

// Escolha do tesouro: valida contra as 3 opções sorteadas na vitória, aplica o efeito imediato
// no time vivo e guarda o descritor do reforço para as próximas ondas.
export function chooseAbismoTreasure(id, team = []) {
    const now = getNow(), run = getRun();
    if (!now || !run || !run.pendingTreasure || !now.result?.options) return null;
    const option = now.result.options.find(o => o.id === id);
    if (!option) return null;
    const effect = applyTreasureBoost(team, id, run.boosts);
    run.boosts.push(id);
    run.pendingTreasure = false;
    writeRun(run);
    now.result.treasure = { ...option, ...effect };
    writeJson(NOW_KEY, now);
    return now.result.treasure;
}

// Usado pelo hub: se existe uma run abandonada, saca as moedas já ganhas e zera para a próxima.
export function closeAbismoRun() { return settleAbismoRun('saida'); }

// Reexportado para a página do hub / testes.
export const abismoStats = () => getProfile().abismo;
export { PROFILE_KEY, notifyChange };
