// js/modes/npc-raid.js — invasões NPC periódicas à Fortaleza.
// Offline: catch-up/simulação automática ao abrir. Online: notificação global e defesa manual opcional.
import { getProfile, saveProfile, touchVault, touchDefense } from '../core/save.js';
import { baseDefenseEntries, lootCoins } from './raid-run.js';
import { threatLevel } from '../core/threat.js';
import { getDominationWorld, getTerritory } from '../data/domination-data.js';
import { hasAgiotaProtection, regionDefenseLevel, markTerritoryLost, touchTerritoryState } from '../core/domination.js';
import { FORTRESS_DEFENSE_DAMAGE, damageFortressDefenses } from '../data/fortress-defenses.js';

export const NPC_RAID_MIN_MS = 4 * 60 * 60 * 1000;  // janela mínima entre ataques (era 8h; mais invasões)
export const NPC_RAID_AUTO_MS = 90 * 1000;          // online e ignorado: auto-simula
export const NPC_RAID_CHANCE = 0.7;                 // chance quando elegível (era 0.45)
export const NPC_RAID_TERRITORY_CHANCE = 0.65;      // ataques contra bases conquistadas (era 0.45)
// Níveis baixos ficam fora do pool de invasões aleatórias: só bases/territórios com
// defesa de ameaça >= 39 podem ser alvos. Usa a ameaça REAL da defesa calculada abaixo.
export const NPC_RAID_MIN_THREAT = 39;
const NPC_RAID_CAP_LOG = 10;
const NPC_RAID_CATCHUP_MAX = 3;                     // máximo de ataques simulados no catch-up offline

function pickWorldId(profile) {
    return profile?.domination?.worldId || 'azaroth';
}

function rand(seed) { // simples LCG para previsibilidade por tick
    let s = (seed >>> 0) || 1;
    return () => { s = (Math.imul(1664525, s) + 1013904223) >>> 0; return s / 0x100000000; };
}

// Chance de a DEFESA vencer uma invasão NPC. A defesa só pode perder quando a
// ameaça dos invasores é ESTRITAMENTE maior; acima disso a chance inimiga cresce
// rápido com a diferença (atacante 2x maior vence quase sempre) e a dificuldade
// do modo ainda pesa contra o defensor.
const DIFF_WIN_PENALTY = { moderado: 0, dificil: 0.04, mestre: 0.08 };

export function defenderWinChance(defThreat, atkThreat, difficulty = 'moderado') {
    const def = Math.max(1, Number(defThreat) || 1);
    const atk = Math.max(1, Number(atkThreat) || 1);
    if (atk <= def) return 1;                          // defesa igual ou superior: invasor não vence
    const r = atk / def;                               // r > 1
    const base = 1 / Math.pow(r, 4);
    const penalty = DIFF_WIN_PENALTY[difficulty] || 0;
    return Math.max(0.05, Math.min(0.95, base - penalty));
}

function dominationProgress(profile) {
    const worldId = profile?.domination?.worldId;
    const world = worldId ? getDominationWorld(worldId) : null;
    const total = world?.territories?.length || 0;
    const conquered = Object.values(profile?.domination?.territories || {}).filter(t => t?.conquered).length;
    const ratio = total > 0 ? conquered / total : 0;
    return { worldId, total, conquered, ratio };
}

function difficultyFor(profile) {
    const prog = dominationProgress(profile);
    if (prog.ratio >= 1) return { tier: 'mestre', label: 'Mestre', ratio: prog.ratio, levelMul: 1.45, levelBonus: 8, ai: 4, winPenalty: 0.08 };
    if (prog.ratio >= 0.5) return { tier: 'dificil', label: 'Difícil', ratio: prog.ratio, levelMul: 1.2, levelBonus: 4, ai: 4, winPenalty: 0.04 };
    return { tier: 'moderado', label: 'Moderado', ratio: prog.ratio, levelMul: 1.0, levelBonus: 0, ai: 4, winPenalty: 0 };
}

function slimNpcTeam(team = []) {
    return team.slice(0, 3).map(c => ({
        id: c.id || null, name: c.name || 'NPC', level: Math.max(1, Math.floor(Number(c.level || c.lv || 1) || 1)),
        rarity: c.rarity || 'normal', image: c.image || '', role: c.role || ''
    }));
}

function conqueredTerritories(profile) {
    const d = profile?.domination;
    if (!d?.worldId) return [];
    return Object.entries(d.territories || {})
        .filter(([, t]) => t?.conquered)
        .map(([id, t]) => {
            const def = getTerritory(d.worldId, id);
            return { id, ...t, name: def?.name || id, regionId: def?.regionId || null, worldId: d.worldId };
        });
}

export function buildNpcRaid(profile, catalog = [], opts = {}) {
    const worldId = pickWorldId(profile);
    const seed = (opts.seed ?? (Date.now() ^ (profile?.coins || 0))) >>> 0;
    const rng = rand(seed);
    const diff = difficultyFor(profile);
    const territories = conqueredTerritories(profile);
    const targetTerritory = !opts.forceBase && territories.length && rng() < NPC_RAID_TERRITORY_CHANCE ? territories[Math.floor(rng() * territories.length)] : null;

    const isTerritory = !!targetTerritory;
    const guards = isTerritory
        ? (targetTerritory.garrison || []).map(id => { const e = profile?.chars?.[id]; return e ? { id, lv: e.lv, spent: e.spent, awake: e.awake } : null; }).filter(Boolean)
        : (profile?.base?.guards || []).map(id => { const e = profile?.chars?.[id]; return e ? { id, lv: e.lv, spent: e.spent, awake: e.awake } : null; }).filter(Boolean);

    // A academia da REGIÃO defende todas as bases dela: o nível que vale é o do acampamento
    // ativo, não o da vila atacada. Acampamento destruído não reforça a defesa.
    const campLevel = isTerritory
        ? regionDefenseLevel(worldId, targetTerritory?.regionId, profile?.domination?.territories)
        : 0;
    const defenseTarget = isTerritory
        ? { worldId, guards, domination: { conquered: territories.map(t => t.id) }, trainingLevel: campLevel }
        : { worldId, vault: profile?.base?.vault || 0, guards };
    // Protetores + soldados automáticos da academia (quando aprimorada). Nenhum deles precisa
    // ser um personagem do jogador: a academia gera a tropa extra.
    const defGuards = [...guards, ...baseDefenseEntries(defenseTarget, catalog)].slice(0, 4);
    const defDefs = isTerritory
        ? (targetTerritory?.fortressDefenses || (targetTerritory?.fortressDefense ? [targetTerritory.fortressDefense] : []))
        : (profile?.base?.fortressDefenses || (profile?.base?.fortressDefense ? [profile.base.fortressDefense] : []));
    const defAux = isTerritory ? null : (profile?.base?.defenseAux || null);
    const defThreat = threatLevel(defGuards, catalog, { fortressDefenses: defDefs, defenseAux: defAux }).total || 1;
    if (defThreat < NPC_RAID_MIN_THREAT) return null;   // iniciantes/fraquezas não viram alvo de NPC
    const baseAtkLevel = Math.max(3, Math.min(45, Math.round(((defGuards[0]?.lv || 5) * (0.9 + rng() * 0.25) + diff.levelBonus) * diff.levelMul)));
    const atkTarget = { worldId, vault: Math.round(defThreat * 20), domination: { conquered: [] }, uid: 'npc-' + seed };
    let attackers = baseDefenseEntries(atkTarget, catalog).map(e => ({ ...e, lv: baseAtkLevel }));
    if (!attackers.length) attackers = (defGuards.length ? defGuards : [{ id: 'npc', lv: baseAtkLevel }]).map(g => ({ ...g, lv: baseAtkLevel }));
    if (diff.tier === 'mestre') attackers = attackers.map((g, i) => ({ ...g, lv: Math.min(60, baseAtkLevel + (i === 0 ? 6 : 3)) }));
    if (diff.tier === 'dificil') attackers = attackers.map((g, i) => ({ ...g, lv: Math.min(50, baseAtkLevel + (i === 0 ? 3 : 1)) }));
    const atkGuards = attackers.slice(0, 3);
    const atkThreat = threatLevel(atkGuards, catalog).total || 1;
    const winChance = defenderWinChance(defThreat, atkThreat, diff.tier);

    return {
        id: `npcraid_${Date.now()}_${seed.toString(36)}`,
        at: Date.now(),
        createdAt: Date.now(),
        kind: isTerritory ? 'npc_territory' : 'npc_base',
        worldId,
        territoryId: targetTerritory?.id || null,
        territoryName: targetTerritory?.name || null,
        attackers: atkGuards,
        attackerTeam: slimNpcTeam(atkGuards.map(g => (catalog || []).find(c => c.id === g.id) ? { ...(catalog || []).find(c => c.id === g.id), level: g.lv } : { id: g.id, name: g.id, level: g.lv })),
        defThreat, atkThreat, winChance,
        difficulty: diff.tier,
        difficultyLabel: diff.label,
        dominationRatio: diff.ratio
    };
}

export function simulateNpcRaid(profile, raid) {
    const rng = rand(((raid?.at || Date.now()) ^ 0x9e3779b9) >>> 0);
    // Recalcula pela ameaça quando possível: raids pendentes antigas (fórmula anterior)
    // não podem mais vencer uma defesa muito superior.
    const chance = (raid?.defThreat && raid?.atkThreat)
        ? defenderWinChance(raid.defThreat, raid.atkThreat, raid?.difficulty)
        : (raid?.winChance ?? 0.6);
    const win = rng() < chance; // win = defensor venceu
    return applyNpcRaidResult(profile, raid, win, { simulated: true, auto: !!raid?.auto });
}

export function applyNpcRaidResult(profile, raid, defenderWon, { simulated = false, auto = false } = {}) {
    const p = profile;
    const b = p.base;
    const now = Date.now();
    const isTerritory = raid?.kind === 'npc_territory' && !!raid?.territoryId;
    const entry = {
        at: now,
        who: 'Invasores NPC',
        npc: true,
        simulated: !!simulated,
        auto: !!auto,
        worldId: raid?.worldId || null,
        territoryId: isTerritory ? raid.territoryId : null,
        territoryName: isTerritory ? (raid.territoryName || raid.territoryId) : null,
        difficulty: raid?.difficulty || 'moderado',
        team: Array.isArray(raid?.attackerTeam) ? raid.attackerTeam : [],
        outcome: defenderWon ? 'npc_defended' : 'npc_loss',
        win: !defenderWon,
        coins: 0,
        auxId: null
    };

    let campDestroyed = null;
    if (!defenderWon) {
        if (isTerritory && p.domination?.territories?.[raid.territoryId]) {
            const territory = getTerritory(raid.worldId || p.domination.worldId, raid.territoryId);
            if (territory?.facility === 'academy') {
                // O acampamento é destruído: o dono mantém a base, mas a região fica sem defesa reforçada.
                const st = p.domination.territories[raid.territoryId];
                st.campDestroyed = true;
                campDestroyed = raid.territoryId;
                entry.outcome = 'npc_camp_destroyed';
                entry.win = true;
                // A estrutura do acampamento também leva o dano da invasão que venceu.
                const dmg = damageFortressDefenses(
                    st.fortressDefenses,
                    auto ? FORTRESS_DEFENSE_DAMAGE.catchupNpcWin : FORTRESS_DEFENSE_DAMAGE.npcWin
                );
                touchTerritoryState(st, now);
                entry.defenseDamage = dmg.total;
                entry.brokenDefenses = dmg.broken;
            } else {
                markTerritoryLost(p, raid.territoryId, now);
                entry.outcome = 'npc_territory_lost';
                entry.win = true;
            }
        } else {
            const loss = lootCoins(b.vault);
            const taken = Math.min(b.vault, loss);
            b.vault -= taken;
            if (taken > 0) touchVault(b, now);
            entry.coins = taken;
            entry.outcome = 'npc_loss';
            // Simulação em lote (catch-up offline) desgasta menos: o jogador não estava lá.
            const dmg = damageFortressDefenses(
                b.fortressDefenses || (b.fortressDefense ? [b.fortressDefense] : []),
                auto ? FORTRESS_DEFENSE_DAMAGE.catchupNpcWin : FORTRESS_DEFENSE_DAMAGE.npcWin
            );
            for (const hit of dmg.damaged) touchDefense(b, hit.id, now);
            entry.defenseDamage = dmg.total;
            entry.brokenDefenses = dmg.broken;
        }
    }

    b.raidLog = [entry, ...(b.raidLog || [])].slice(0, NPC_RAID_CAP_LOG);
    b.lastNpcRaidAt = Math.max(Number(b.lastNpcRaidAt) || 0, now);
    b.pendingNpcRaid = null;
    saveProfile(p);
    return {
        defenderWon, coins: entry.coins, entry, campDestroyed,
        defenseDamage: entry.defenseDamage || 0,
        territoryLost: entry.outcome === 'npc_territory_lost' ? raid.territoryId : null,
    };
}

export function maybeCreatePendingNpcRaid(catalog = []) {
    const p = getProfile();
    const b = p.base;
    const now = Date.now();

    // Proteção do agiota: não gera novas invasões NPC enquanto ativa.
    const protectedByAgiota = hasAgiotaProtection(p?.domination?.worldId);

    // Se havia invasão pendente antiga, simula automaticamente (offline/catch-up ou ignorada).
    if (b.pendingNpcRaid) {
        const age = now - Number(b.pendingNpcRaid.createdAt || b.pendingNpcRaid.at || 0);
        if (age >= NPC_RAID_AUTO_MS) {
            const autoRaid = { ...b.pendingNpcRaid, auto: true };
            simulateNpcRaid(p, autoRaid);
            return getProfile().base.pendingNpcRaid;
        }
        return b.pendingNpcRaid;
    }

    const last = Number(b.lastNpcRaidAt) || 0;
    if (last && now - last < NPC_RAID_MIN_MS) return null;

    // Catch-up offline: janelas perdidas viram simulações automáticas, com cap.
    const missed = last ? Math.floor((now - last) / NPC_RAID_MIN_MS) : 0;
    if (missed > 0) {
        let simulated = 0, simCoins = 0, simDamage = 0;
        for (let i = 0; i < missed && simulated < NPC_RAID_CATCHUP_MAX; i++) {
            const seed = (now ^ (p.coins || 0) ^ i * 2654435761) >>> 0;
            const r = rand(seed);
            if (r() > NPC_RAID_CHANCE) continue;
            if (protectedByAgiota) continue;
            const raid = buildNpcRaid(getProfile(), catalog, { seed });
            if (!raid) continue;                       // defesa abaixo do limite: nem no catch-up
            raid.auto = true;
            raid.createdAt = last + (i + 1) * NPC_RAID_MIN_MS;
            raid.at = raid.createdAt;
            const res = simulateNpcRaid(getProfile(), raid);
            simCoins += res?.coins || 0;
            simDamage += res?.defenseDamage || 0;
            simulated++;
        }
        if (simulated > 0) {
            // Cada simulação já regravou o perfil: relê antes de anotar o resumo do catch-up.
            const fresh = getProfile();
            fresh.base.lastCatchup = { at: now, raids: simulated, coins: simCoins, damage: simDamage };
            saveProfile(fresh);
            return fresh.base.pendingNpcRaid;
        }
        if (protectedByAgiota) { b.lastNpcRaidAt = now; saveProfile(p); return null; }
    }

    if (protectedByAgiota) { b.lastNpcRaidAt = now; saveProfile(p); return null; }

    const r = rand(now ^ (p.coins || 0));
    if (r() > NPC_RAID_CHANCE) { b.lastNpcRaidAt = now; saveProfile(p); return null; }
    const raid = buildNpcRaid(p, catalog);
    if (!raid) { b.lastNpcRaidAt = now; saveProfile(p); return null; }
    b.pendingNpcRaid = raid;
    b.lastNpcRaidAt = now;
    saveProfile(p);
    return raid;
}

export function getPendingNpcRaid() { return getProfile().base.pendingNpcRaid; }
export function clearPendingNpcRaid() { const p = getProfile(); p.base.pendingNpcRaid = null; saveProfile(p); }