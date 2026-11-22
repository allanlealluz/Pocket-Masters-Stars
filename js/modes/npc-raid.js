// js/modes/npc-raid.js — invasões NPC periódicas à Fortaleza.
// Offline: catch-up/simulação automática ao abrir. Online: notificação global e defesa manual opcional.
import { getProfile, saveProfile } from '../core/save.js';
import { baseDefenseEntries, lootCoins } from './raid-run.js';
import { threatLevel } from '../core/threat.js';
import { getDominationWorld } from '../data/domination-data.js';

const NPC_RAID_MIN_MS = 8 * 60 * 60 * 1000;   // janela mínima entre ataques
export const NPC_RAID_AUTO_MS = 90 * 1000;      // online e ignorado: auto-simula
const NPC_RAID_CHANCE = 0.45;                  // chance quando elegível
const NPC_RAID_CAP_LOG = 10;
const NPC_RAID_CATCHUP_MAX = 2;                // máximo de ataques simulados no catch-up offline

function pickWorldId(profile) {
    return profile?.domination?.worldId || 'azaroth';
}

function rand(seed) { // simples LCG para previsibilidade por tick
    let s = (seed >>> 0) || 1;
    return () => { s = (Math.imul(1664525, s) + 1013904223) >>> 0; return s / 0x100000000; };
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

export function buildNpcRaid(profile, catalog = [], opts = {}) {
    const worldId = pickWorldId(profile);
    const seed = (opts.seed ?? (Date.now() ^ (profile?.coins || 0))) >>> 0;
    const rng = rand(seed);
    const diff = difficultyFor(profile);
    const target = { uid: 'npc', username: 'Invasores NPC', worldId, guards: profile?.base?.guards?.map(id => {
        const e = profile?.chars?.[id]; return e ? { id, lv: e.lv, spent: e.spent, awake: e.awake } : null;
    }).filter(Boolean) || [] };
    // Usa a mesma base de NPCs do mundo, mas como atacantes; escala pela defesa e dominação.
    const defGuards = target.guards.length ? target.guards : baseDefenseEntries({ worldId, vault: profile?.base?.vault || 0 }, catalog);
    const defThreat = threatLevel(defGuards, catalog).total || 1;
    const baseAtkLevel = Math.max(3, Math.min(45, Math.round(((defGuards[0]?.lv || 5) * (0.9 + rng() * 0.25) + diff.levelBonus) * diff.levelMul)));
    const atkTarget = { worldId, vault: Math.round(defThreat * 20), domination: { conquered: [] }, uid: 'npc-' + seed };
    let attackers = baseDefenseEntries(atkTarget, catalog).map(e => ({ ...e, lv: baseAtkLevel }));
    if (!attackers.length) attackers = defGuards.map(g => ({ ...g, lv: baseAtkLevel }));
    // Todos mestre: em 100% conquista, reforça como "bonecos fortes" com níveis extras.
    if (diff.tier === 'mestre') attackers = attackers.map((g, i) => ({ ...g, lv: Math.min(60, baseAtkLevel + (i === 0 ? 6 : 3)) }));
    if (diff.tier === 'dificil') attackers = attackers.map((g, i) => ({ ...g, lv: Math.min(50, baseAtkLevel + (i === 0 ? 3 : 1)) }));
    const atkGuards = attackers.slice(0, 3);
    const atkThreat = threatLevel(atkGuards, catalog).total || 1;
    const ratio = defThreat / Math.max(1, atkThreat); // >1 favorece defensor
    const winChance = Math.max(0.12, Math.min(0.88, 0.35 + ratio * 0.25 - diff.winPenalty));
    return {
        id: `npcraid_${Date.now()}_${seed.toString(36)}`,
        at: Date.now(),
        createdAt: Date.now(),
        worldId,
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
    const win = rng() < (raid?.winChance ?? 0.6); // win = defensor venceu
    return applyNpcRaidResult(profile, raid, win, { simulated: true, auto: !!raid?.auto });
}

export function applyNpcRaidResult(profile, raid, defenderWon, { simulated = false, auto = false } = {}) {
    const p = profile;
    const b = p.base;
    const entry = {
        at: Date.now(),
        who: 'Invasores NPC',
        npc: true,
        simulated: !!simulated,
        auto: !!auto,
        worldId: raid?.worldId || null,
        difficulty: raid?.difficulty || 'moderado',
        team: Array.isArray(raid?.attackerTeam) ? raid.attackerTeam : [],
        outcome: defenderWon ? 'npc_defended' : 'npc_loss',
        win: !defenderWon,
        coins: 0,
        auxId: null
    };
    if (!defenderWon) {
        const loss = lootCoins(b.vault);
        const taken = Math.min(b.vault, loss);
        b.vault -= taken;
        entry.coins = taken;
    }
    b.raidLog = [entry, ...(b.raidLog || [])].slice(0, NPC_RAID_CAP_LOG);
    b.lastNpcRaidAt = Math.max(Number(b.lastNpcRaidAt) || 0, Date.now());
    b.pendingNpcRaid = null;
    saveProfile(p);
    return { defenderWon, coins: entry.coins, entry };
}

export function maybeCreatePendingNpcRaid(catalog = []) {
    const p = getProfile();
    const b = p.base;
    const now = Date.now();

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
        let simulated = 0;
        for (let i = 0; i < missed && simulated < NPC_RAID_CATCHUP_MAX; i++) {
            const seed = (now ^ (p.coins || 0) ^ i * 2654435761) >>> 0;
            const r = rand(seed);
            if (r() > NPC_RAID_CHANCE) continue;
            const raid = buildNpcRaid(getProfile(), catalog, { seed });
            raid.auto = true;
            raid.createdAt = last + (i + 1) * NPC_RAID_MIN_MS;
            raid.at = raid.createdAt;
            simulateNpcRaid(getProfile(), raid);
            simulated++;
        }
        if (simulated > 0) return getProfile().base.pendingNpcRaid;
    }

    const r = rand(now ^ (p.coins || 0));
    if (r() > NPC_RAID_CHANCE) { b.lastNpcRaidAt = now; saveProfile(p); return null; }
    const raid = buildNpcRaid(p, catalog);
    b.pendingNpcRaid = raid;
    b.lastNpcRaidAt = now;
    saveProfile(p);
    return raid;
}

export function getPendingNpcRaid() { return getProfile().base.pendingNpcRaid; }
export function clearPendingNpcRaid() { const p = getProfile(); p.base.pendingNpcRaid = null; saveProfile(p); }