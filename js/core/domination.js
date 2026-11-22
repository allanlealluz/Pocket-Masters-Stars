// js/core/domination.js — lógica da Dominação (1 mundo ativo por vez; troca abandona o anterior).
import { getProfile, saveProfile, isGarrisoned, isTraining, owns, isRaidFatigued, STORY_KEY } from './save.js';
import { getDominationWorld, getTerritory, territoryIncome } from '../data/domination-data.js';
import { STAGES_PER_WORLD, CHAPTER2 } from '../data/story-data.js';

// Zerar o mundo no Capítulo 1 ou no Capítulo 2 libera a Dominação dele.
export function storyWorldCleared(worldId) {
    try {
        const raw = localStorage.getItem(STORY_KEY);
        const d = raw ? JSON.parse(raw) : {};
        return (Number(d?.[worldId]) || 0) >= STAGES_PER_WORLD
            || (Number(d?.[CHAPTER2.key]?.[worldId]) || 0) >= STAGES_PER_WORLD;
    } catch {
        return false;
    }
}

const DAY_MS = 86400000;
const MAX_ACCUM_DAYS = 3; // cap de acúmulo de renda

export function activeDomination() {
    return getProfile().domination || null;
}

export function canStartDomination(worldId) {
    const p = getProfile();
    if (p.domination) return { ok: false, reason: 'active' };
    if (!getDominationWorld(worldId)) return { ok: false, reason: 'world' };
    if (!storyWorldCleared(worldId)) return { ok: false, reason: 'story' };
    return { ok: true };
}

export function startDomination(worldId) {
    const chk = canStartDomination(worldId);
    if (!chk.ok) return chk;
    const p = getProfile();
    const now = Date.now();
    p.domination = { worldId, startedAt: now, territories: {} };
    saveProfile(p);
    return { ok: true };
}

// Abandona a dominação ativa (remove guarnições e progresso do mundo atual).
export function abandonDomination() {
    const p = getProfile();
    if (!p.domination) return false;
    p.domination = null;
    saveProfile(p);
    return true;
}

// Troca de mundo: ABANDONA todas as bases/guarnições do mundo anterior antes de iniciar o novo.
// Como só existe 1 dominação ativa por vez, trocar sempre limpa o progresso antigo.
export function switchDominationWorld(worldId) {
    if (!getDominationWorld(worldId)) return { ok: false, reason: 'world' };
    const p = getProfile();
    const abandonedWorldId = p.domination?.worldId || null;
    if (abandonedWorldId === worldId) return { ok: true, started: !!p.domination, abandonedWorldId: null };
    // Não abandona o mundo atual se o destino ainda não estiver liberado na História.
    if (!storyWorldCleared(worldId)) return { ok: false, reason: 'story', started: false, abandonedWorldId: null };
    if (abandonedWorldId) {
        p.domination = null;            // territórios, renda pendente e protetores deste mundo some aqui
        saveProfile(p);
    }
    const chk = canStartDomination(worldId);   // lê o perfil já salvo sem dominação
    if (!chk.ok) return { ok: false, started: false, abandonedWorldId, reason: chk.reason };
    const started = startDomination(worldId);
    return { ok: started.ok, started: !!started.ok, abandonedWorldId };
}

export function territoryState(territoryId) {
    const d = activeDomination();
    if (!d) return null;
    return d.territories?.[territoryId] || null;
}

export function isConquered(territoryId) {
    return !!territoryState(territoryId)?.conquered;
}

export function requirementsMet(worldId, territoryId) {
    const t = getTerritory(worldId, territoryId);
    if (!t) return false;
    const reqs = t.requires || [];
    return reqs.every(id => isConquered(id));
}

export function canConquer(territoryId) {
    const d = activeDomination();
    if (!d) return { ok: false, reason: 'no_domination' };
    const t = getTerritory(d.worldId, territoryId);
    if (!t) return { ok: false, reason: 'territory' };
    if (isConquered(territoryId)) return { ok: false, reason: 'conquered' };
    if (!requirementsMet(d.worldId, territoryId)) return { ok: false, reason: 'requires' };
    return { ok: true, territory: t };
}

export function conquerTerritory(territoryId, now = Date.now()) {
    const chk = canConquer(territoryId);
    if (!chk.ok) return chk;
    const p = getProfile();
    const d = p.domination;
    d.territories ??= {};
    d.territories[territoryId] = {
        conquered: true,
        conqueredAt: now,
        garrison: [],
        lastCollect: now,
    };
    // recompensas imediatas simples (moedas do castelo, se houver)
    const coins = Math.max(0, Number(chk.territory.rewards?.coins) || 0);
    if (coins) p.coins = (p.coins || 0) + coins;
    saveProfile(p);
    return { ok: true, coins, territory: chk.territory };
}

export function pendingIncome(territoryId, now = Date.now()) {
    const d = activeDomination();
    if (!d) return 0;
    const st = d.territories?.[territoryId];
    const t = getTerritory(d.worldId, territoryId);
    if (!st?.conquered || !t) return 0;
    const perDay = territoryIncome(t);
    if (perDay <= 0) return 0;
    const last = Math.max(0, Number(st.lastCollect) || now);
    const days = Math.max(0, Math.min(MAX_ACCUM_DAYS, (now - last) / DAY_MS));
    return Math.floor(perDay * days);
}

export function collectTerritory(territoryId, now = Date.now()) {
    const p = getProfile();
    const d = p.domination;
    if (!d) return { ok: false, reason: 'no_domination' };
    const st = d.territories?.[territoryId];
    if (!st?.conquered) return { ok: false, reason: 'not_conquered' };
    const amount = pendingIncome(territoryId, now);
    // IMPORTANTE: ler e salvar o MESMO objeto de perfil. getProfile() devolve uma cópia
    // desserializada a cada chamada; salvar outro getProfile() descartaria o lastCollect.
    st.lastCollect = now;
    if (amount > 0) p.coins = (p.coins || 0) + amount;
    saveProfile(p);
    return { ok: true, amount };
}

export function collectAll(now = Date.now()) {
    const p = getProfile();
    const d = p.domination;
    if (!d) return { ok: false, amount: 0 };
    let total = 0;
    for (const tid of Object.keys(d.territories || {})) {
        const amt = pendingIncome(tid, now);
        if (amt > 0) {
            total += amt;
            d.territories[tid].lastCollect = now;
        }
    }
    if (total > 0) p.coins = (p.coins || 0) + total;
    saveProfile(p);
    return { ok: true, amount: total };
}

export function canGarrison(charId, territoryId) {
    const d = activeDomination();
    if (!d) return { ok: false, reason: 'no_domination' };
    if (!owns(charId)) return { ok: false, reason: 'owned' };
    if (isTraining(charId)) return { ok: false, reason: 'training' };
    if ((getProfile().base?.guards || []).includes(charId)) return { ok: false, reason: 'guard' };
    if (isGarrisoned(charId)) return { ok: false, reason: 'garrisoned' };
    const st = d.territories?.[territoryId];
    if (!st?.conquered) return { ok: false, reason: 'territory' };
    return { ok: true };
}

export function addToGarrison(charId, territoryId) {
    const chk = canGarrison(charId, territoryId);
    if (!chk.ok) return chk;
    const p = getProfile();
    const st = p.domination.territories[territoryId];
    st.garrison ??= [];
    if (!st.garrison.includes(charId)) st.garrison.push(charId);
    saveProfile(p);
    return { ok: true };
}

export function removeFromGarrison(charId, territoryId = null) {
    const p = getProfile();
    const d = p.domination;
    if (!d?.territories) return false;
    let changed = false;
    const tids = territoryId ? [territoryId] : Object.keys(d.territories);
    for (const tid of tids) {
        const st = d.territories[tid];
        if (!st?.garrison) continue;
        const before = st.garrison.length;
        st.garrison = st.garrison.filter(id => id !== charId);
        if (st.garrison.length !== before) changed = true;
    }
    if (changed) saveProfile(p);
    return changed;
}

export function hasAgiotaProtection(worldId = null) {
    const d = activeDomination();
    if (!d) return false;
    if (worldId && d.worldId !== worldId) return false;
    return Number(d.protectionUntil) > Date.now() && (!d.protectedWorldId || d.protectedWorldId === d.worldId);
}

export function agiotaOffer() {
    const d = activeDomination();
    if (!d) return null;
    const world = getDominationWorld(d.worldId);
    const territories = Object.values(d.territories || {}).filter(t => t?.conquered).length;
    const base = 400 + territories * 180;
    return {
        worldId: d.worldId,
        worldName: world?.name || d.worldId,
        price: base,
        durationMs: 24 * 60 * 60 * 1000,
        protectedUntil: Number(d.protectionUntil) || 0,
        active: hasAgiotaProtection(d.worldId),
    };
}

export function buyAgiotaProtection() {
    const p = getProfile();
    const d = p.domination;
    if (!d) return { ok: false, reason: 'no_domination' };
    const offer = agiotaOffer();
    if (!offer) return { ok: false, reason: 'no_domination' };
    if ((p.coins || 0) < offer.price) return { ok: false, reason: 'coins', price: offer.price };
    p.coins -= offer.price;
    const now = Date.now();
    const current = Math.max(now, Number(d.protectionUntil) || 0);
    d.protectionUntil = current + offer.durationMs;
    d.protectedWorldId = d.worldId;
    saveProfile(p);
    return { ok: true, price: offer.price, until: d.protectionUntil };
}

// Resumo de disponibilidade para UI/seleção
export function charStatus(id) {
    if (isTraining(id)) return 'training';
    if (isGarrisoned(id)) return 'garrisoned';
    if (isRaidFatigued(id)) return 'raid_fatigued';
    return 'free';
}
