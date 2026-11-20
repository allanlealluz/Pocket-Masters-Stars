// js/core/missions.js — Missões diárias do jogo.
//
// Cada dia, 3 missões são selecionadas aleatoriamente de um pool. O jogador pode completá-las
// ao longo do dia para ganhar recompensas (moedas, personagens, poeira estelar).
//
// Missões são armazenadas no perfil: profile.missions = { date: 'YYYY-MM-DD', list: [{ id, progress, done, claimed }], bonusClaimed, ... }
// O progresso é atualizado quando o jogador completa ações relevantes (vitórias, batalhas de chefe, etc.)

import { getProfile, saveProfile } from './save.js';

// ---------- Pool de missões (gerado) ----------
import { MISSION_POOL as GENERATED_POOL } from './mission-gen.js';
const MISSION_POOL = GENERATED_POOL;

// Bônus automático ao concluir as 3 missões do dia (uma vez por dia, creditado na hora).
export const DAILY_BONUS = Object.freeze({ coins: 1000, stardust: 5 });
export const dailyBonusText = () => `${DAILY_BONUS.coins} 🪙 + ${DAILY_BONUS.stardust} ✨`;

// ---------- Helpers ----------
function todayKey() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Tipos de missão que têm rastreamento implementado no jogo
const TRACKABLE_TYPES = new Set(['wins', 'boss', 'bosshunt', 'raid', 'coliseu', 'element', 'stardust', 'ai']);

// Seleciona 3 missões aleatórias do pool (seeded por data), apenas tipos rastreáveis
function pickDailyMissions(dateKey) {
    // Simple seeded random based on date string
    let seed = 0;
    for (let i = 0; i < dateKey.length; i++) seed = (seed * 31 + dateKey.charCodeAt(i)) >>> 0;
    const rng = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return (seed >>> 0) / 0x100000000; };

    let pool = MISSION_POOL.filter(m => TRACKABLE_TYPES.has(m.type));
    // fallback: se por algum motivo não houver missões rastreáveis, usa o pool completo
    if (!pool.length) pool = [...MISSION_POOL];
    else pool = [...pool];
    const picked = [];
    while (picked.length < 3 && pool.length) {
        const idx = Math.floor(rng() * pool.length);
        picked.push(pool.splice(idx, 1)[0]);
    }
    return picked.map(m => ({ ...m, progress: 0, done: false, claimed: false }));
}

// Concede o bônus assim que TODAS as missões do dia estão concluídas (mesmo sem reivindicar as recompensas).
// Chamado em todo ponto de leitura/atualização, então perfis antigos que já haviam concluído também recebem.
function grantDailyBonus(p, missions) {
    if (!missions || missions.bonusClaimed) return false;
    const list = missions.list || [];
    if (list.length < 3 || !list.every(m => m.done)) return false;
    if (DAILY_BONUS.coins) p.coins = (p.coins || 0) + DAILY_BONUS.coins;
    if (DAILY_BONUS.stardust) p.stardust = (p.stardust || 0) + DAILY_BONUS.stardust;
    missions.bonusClaimed = true;
    return true;
}

// Ensure missions exist for today (mutates profile, saves if needed)
function ensureDailyMissions(p) {
    const today = todayKey();
    let changed = false;
    if (!p.missions || typeof p.missions !== 'object' || p.missions.date !== today || !Array.isArray(p.missions.list)) {
        p.missions = { date: today, list: pickDailyMissions(today), bonusClaimed: false };
        changed = true;
    } else if (p.missions.bonusClaimed === undefined) {
        p.missions.bonusClaimed = false;   // perfil de antes do bônus
        changed = true;
    }
    if (grantDailyBonus(p, p.missions)) changed = true;
    if (changed) saveProfile(p);
    return p.missions;
}

// ---------- API ----------

export function getDailyMissions() {
    const p = getProfile();
    return ensureDailyMissions(p);
}

// Verifica se um evento de progresso combina com uma missão
function missionMatches(m, type, context) {
    // Mapeamentos/aliases: um evento pode contar para tipos relacionados
    if (m.type === type) return true;
    // boss hunt: evento 'boss' também conta para missões 'bosshunt'
    if (type === 'boss' && m.type === 'bosshunt') return true;
    // evento 'ai' conta para missões 'ai' (já coberto acima) - wins genérico não conta como ai específico
    return false;
}

// Incrementa progresso de uma missão pelo tipo
export function updateMissionProgress(type, context = {}) {
    const p = getProfile();
    const missions = ensureDailyMissions(p);
    let changed = false;
    for (const m of missions.list) {
        if (m.done || m.claimed) continue;
        if (!missionMatches(m, type, context)) continue;
        // Filtro de elemento, se aplicável
        if (m.element && context.element && context.element !== m.element) continue;
        // Para missões de elemento, só conta se o elemento foi fornecido no contexto
        if (m.type === 'element' && !context.element) continue;
        // Incrementa
        const amount = (context.amount || 1);
        m.progress = Math.min(m.target, (m.progress || 0) + amount);
        if (m.progress >= m.target) m.done = true;
        changed = true;
    }
    if (grantDailyBonus(p, missions)) changed = true;
    if (changed) saveProfile(p);
}

// Reivindica recompensa de uma missão concluída
export function claimMissionReward(missionId) {
    const p = getProfile();
    const missions = ensureDailyMissions(p);
    const m = missions.list.find(x => x.id === missionId);
    if (!m || !m.done || m.claimed) return false;

    if (m.reward.coins) { p.coins = (p.coins || 0) + m.reward.coins; }
    if (m.reward.stardust) { p.stardust = (p.stardust || 0) + m.reward.stardust; }
    m.claimed = true;
    grantDailyBonus(p, missions);
    saveProfile(p);
    return true;
}

// Reivindica todas as missões concluídas
export function claimAllDone() {
    const p = getProfile();
    const missions = ensureDailyMissions(p);
    let claimed = 0;
    for (const m of missions.list) {
        if (m.done && !m.claimed) {
            if (m.reward.coins) p.coins = (p.coins || 0) + m.reward.coins;
            if (m.reward.stardust) p.stardust = (p.stardust || 0) + m.reward.stardust;
            m.claimed = true;
            claimed++;
        }
    }
    const bonus = grantDailyBonus(p, missions);
    if (claimed > 0 || bonus) saveProfile(p);
    return claimed;
}

// Quantas missões concluídas e não reivindicadas
export function pendingRewards() {
    const missions = getDailyMissions();
    return missions.list.filter(m => m.done && !m.claimed).length;
}