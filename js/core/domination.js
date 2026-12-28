// js/core/domination.js — lógica da Dominação (1 mundo ativo por vez; troca abandona o anterior).
import { getProfile, saveProfile, adoptAux, isGarrisoned, isTraining, owns, isRaidFatigued, STORY_KEY } from './save.js';
import { getDominationWorld, getTerritory, territoryIncome, trainingDefenseBonus } from '../data/domination-data.js';
import { findDominationArtifact } from '../data/domination-artifacts.js';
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
    p.dominationEndedAt = 0;                 // nova run: cancela o túmulo de um abandonar anterior
    saveProfile(p);
    return { ok: true };
}

// Abandona a dominação ativa (remove guarnições e progresso do mundo atual).
export function abandonDomination() {
    const p = getProfile();
    if (!p.domination) return false;
    p.domination = null;
    p.dominationEndedAt = Date.now();        // túmulo: sync não pode reviver esta run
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
        p.dominationEndedAt = Date.now();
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

// Marca de tempo do estado de um território (posse, acampamento, defesas, guarnição...).
// O sync escolhe o estado inteiro pelo maior horário; a lápide de perda inclui esta marca.
export function territoryStateTime(st) {
    if (!st || typeof st !== 'object') return 0;
    return Math.max(
        Math.max(0, Math.floor(Number(st.conqueredAt) || 0)),
        Math.max(0, Math.floor(Number(st.lastCollect) || 0)),
        Math.max(0, Math.floor(Number(st.stateAt) || 0))
    );
}
export function touchTerritoryState(st, at = Date.now()) {
    if (!st || typeof st !== 'object') return 0;
    const when = Math.max(0, Math.floor(Number(at) || 0)) || Date.now();
    st.stateAt = Math.max(Math.max(0, Math.floor(Number(st.stateAt) || 0)), when);
    return st.stateAt;
}
// Perde o território de vez: remove do mapa e grava a lápide em lostTerritories com horário
// nunca menor que o último estado conhecido (um doc/cache antigo não devolve a base no sync).
export function markTerritoryLost(p, territoryId, now = Date.now()) {
    const d = p?.domination;
    if (!d || !territoryId) return 0;
    const prev = Math.max(0, Math.floor(Number(d.lostTerritories?.[territoryId]) || 0));
    const st = d.territories?.[territoryId];
    const when = Math.max(
        Math.max(0, Math.floor(Number(now) || 0)) || Date.now(),
        territoryStateTime(st),
        prev
    );
    d.territories ??= {};
    delete d.territories[territoryId];
    d.lostTerritories ??= {};
    d.lostTerritories[territoryId] = Math.max(prev, when);
    if (d.pendingAmbush?.territoryId === territoryId) d.pendingAmbush = null;
    return d.lostTerritories[territoryId];
}

export function isConquered(territoryId) {
    return !!territoryState(territoryId)?.conquered;
}

// Um território tem um dono público só. Documentos desatualizados ou conquistas simultâneas
// podem publicar a mesma base em dois rivais; vence a posse mais recente. Empate usa o uid para
// que todos os clientes escolham o mesmo dono.
const stampOf = (value) => {
    if (value && typeof value.toMillis === 'function') return Number(value.toMillis()) || 0;
    if (value instanceof Date) return Number(value.getTime()) || 0;
    const n = Number(value);
    return Number.isFinite(n) ? n : 0;
};

const publicHolds = (rival) => {
    const dom = rival?.domination;
    if (!dom) return [];
    if (Array.isArray(dom.holds)) return dom.holds.filter(h => h && h.id);
    return (Array.isArray(dom.conquered) ? dom.conquered : []).filter(Boolean).map(id => ({ id, garrison: [] }));
};

export function dedupeRivalHolds(rivals) {
    const list = (Array.isArray(rivals) ? rivals : []).filter(Boolean);
    const winner = new Map();   // territoryId -> { index, stamp, uid }
    list.forEach((rival, index) => {
        const docStamp = stampOf(rival.updatedAt);
        const uid = String(rival.uid || '');
        for (const hold of publicHolds(rival)) {
            const stamp = stampOf(hold.conqueredAt) || docStamp;
            const cur = winner.get(hold.id);
            if (!cur || stamp > cur.stamp || (stamp === cur.stamp && uid > cur.uid)) {
                winner.set(hold.id, { index, stamp, uid });
            }
        }
    });
    return list.map((rival, index) => {
        const dom = rival?.domination;
        const holds = publicHolds(rival);
        if (!dom || !holds.length) return rival;
        const mine = holds.filter(h => winner.get(h.id)?.index === index);
        if (mine.length === holds.length) return rival;
        return {
            ...rival,
            domination: { ...dom, holds: mine, conquered: mine.map(h => h.id), hasFortress: mine.length > 0 }
        };
    });
}

// IDs publicados por rivais (holds[] atual ou conquered[] legado). Um rival não é passo obrigatório:
// a base que ele ocupa deixa de travar as próximas, que podem ser conquistadas por rotas neutras.
export function rivalHeldTerritories(rivals) {
    const ids = new Set();
    for (const r of Array.isArray(rivals) ? rivals : []) {
        const holds = r?.domination?.holds;
        if (Array.isArray(holds)) {
            for (const h of holds) if (h?.id) ids.add(h.id);
        } else {
            for (const id of r?.domination?.conquered || []) if (id) ids.add(id);
        }
    }
    return [...ids];
}

export function requirementsMet(worldId, territoryId, opts = {}) {
    const t = getTerritory(worldId, territoryId);
    if (!t) return false;
    const rivalIds = opts.rivalTerritories instanceof Set
        ? opts.rivalTerritories
        : new Set(Array.isArray(opts.rivalTerritories) ? opts.rivalTerritories : []);
    return (t.requires || []).every(id => isConquered(id) || rivalIds.has(id));
}

export function canConquer(territoryId, opts = {}) {
    const d = activeDomination();
    if (!d) return { ok: false, reason: 'no_domination' };
    const t = getTerritory(d.worldId, territoryId);
    if (!t) return { ok: false, reason: 'territory' };
    if (isConquered(territoryId)) return { ok: false, reason: 'conquered' };
    // Posse pública: um território ocupado por rival se ataca (defesa do dono), nunca se conquista.
    const heldBy = Array.isArray(opts.heldBy) ? opts.heldBy.filter(Boolean) : [];
    if (heldBy.length) return { ok: false, reason: 'rival', heldBy };
    if (!requirementsMet(d.worldId, territoryId, { rivalTerritories: opts.rivalTerritories })) return { ok: false, reason: 'requires' };
    return { ok: true, territory: t };
}

// Grupos que podem emboscar o jogador ao conquistar uma base (nomes por mundo).
const AMBUSH_GROUPS = {
    azaroth: ['Bandeiros da Estrada', 'Lobos das Colinas', 'Saqueadores de Valmont'],
    silversword: ['Capangas da Oligarquia', 'Guardas Renegados', 'Espiões dos Nobres'],
    midgard: ['Clã dos Fiordes', 'Lobos de Gelo', 'Samurais Corrompidos'],
    sabath: ['Inquisidores Fanáticos', 'Sombras de Umbra', 'Capangas da Redoma'],
    tellus: ['Caçadores de Mana', 'Cavaleiros Renegados', 'Ladrões de Grimório'],
    condor: ['Milícia Corrompida', 'Tráfico do Condor', 'Policiais Suspeitos'],
};

export function effectiveAmbushChance(territory) {
    let chance = Number(territory?.ambushChance) || 0;
    // Centros de treino e bases com artefato valem mais: mais gente tenta tomá-las.
    if (territory?.facility) chance += 0.06;
    if (territory?.artifactId) chance += 0.04;
    // A proteção paga reduz (mas não elimina) a chance de ataques.
    if (hasAgiotaProtection()) chance *= 0.4;
    return Math.max(0, Math.min(0.85, chance));
}

function pickAmbushAttackers(territory, worldId) {
    const groups = AMBUSH_GROUPS[worldId] || ['Atacantes desconhecidos'];
    let h = 2166136261;
    const key = String(territory?.id || '');
    for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 16777619); }
    return {
        attackerName: groups[(h >>> 0) % groups.length],
        attackerKind: 'npc',
    };
}

function rollAmbush(territory, now, worldId) {
    const chance = effectiveAmbushChance(territory);
    if (!chance) return null;
    const diff = Math.max(1, Number(territory?.difficulty) || 1);
    return {
        territoryId: territory.id,
        regionId: territory.regionId || null,
        name: `${territory.name} — emboscada`,
        chance,
        difficulty: Math.min(5, diff + 1),
        rewardCoins: Math.round(120 + diff * 90 + (territory.bossFight ? 300 : 0)),
        penaltyCoins: Math.round(50 + diff * 35),
        ...pickAmbushAttackers(territory, worldId),
        createdAt: now,
    };
}

export function conquerTerritory(territoryId, now = Date.now(), rng = Math.random, opts = {}) {
    const chk = canConquer(territoryId, opts);
    if (!chk.ok) return chk;
    const p = getProfile();
    const d = p.domination;
    d.territories ??= {};
    // Reconquista depois de perder: o novo estado precisa ser mais novo que a lápide (mesmo que
    // o relógio deste aparelho esteja atrasado em relação ao que gravou a perda).
    const prevLost = Math.max(0, Math.floor(Number(d.lostTerritories?.[territoryId]) || 0));
    const stamp = Math.max(Math.max(0, Math.floor(Number(now) || 0)) || Date.now(), prevLost + 1);
    d.territories[territoryId] = {
        conquered: true,
        conqueredAt: stamp,
        garrison: [],
        trainingLevel: 0,
        lastCollect: stamp,
        stateAt: stamp,
    };
    if (d.lostTerritories) delete d.lostTerritories[territoryId];   // reconquista legítima limpa o túmulo
    // recompensas imediatas simples (moedas do castelo, se houver)
    const coins = Math.max(0, Number(chk.territory.rewards?.coins) || 0);
    if (coins) p.coins = (p.coins || 0) + coins;

    // Artefato exclusivo da região/base: entra na conta na 1ª conquista daquele pedaço do mapa.
    let artifact = null, artifactGained = false;
    if (chk.territory.artifactId) {
        artifact = findDominationArtifact(chk.territory.artifactId);
        const had = (p.aux || []).includes(chk.territory.artifactId);
        const wasLost = (p.base?.auxLost || []).includes(chk.territory.artifactId);
        adoptAux(p, chk.territory.artifactId, stamp);
        artifactGained = !had || wasLost;
    }

    // Além de enfrentar a equipe da base, outros grupos podem atacar logo depois da conquista.
    let ambush = null, replacedAmbush = null;
    const chance = effectiveAmbushChance(chk.territory);
    if (typeof rng === 'function' && rng() < chance) {
        replacedAmbush = d.pendingAmbush || null;
        ambush = rollAmbush(chk.territory, now, d.worldId);
        d.pendingAmbush = ambush;
    }
    saveProfile(p);
    return { ok: true, coins, territory: chk.territory, artifact, artifactGained, ambush, replacedAmbush };
}

// ---------- emboscadas ----------
export function getPendingAmbush(territoryId = null) {
    const d = activeDomination();
    const a = d?.pendingAmbush;
    if (!a) return null;
    if (territoryId && a.territoryId !== territoryId) return null;
    if (!d.territories?.[a.territoryId]?.conquered) return null;
    return a;
}

export function startAmbush(territoryId) {
    const a = getPendingAmbush(territoryId);
    if (!a) return { ok: false, reason: 'none' };
    const d = activeDomination();
    const t = getTerritory(d.worldId, a.territoryId);
    if (!t) return { ok: false, reason: 'territory' };
    return { ok: true, ambush: a, territory: t, worldId: d.worldId };
}

export function resolveAmbush(win, now = Date.now()) {
    const p = getProfile();
    const d = p.domination;
    const a = d?.pendingAmbush;
    if (!a) return { ok: false, reason: 'none' };
    const delta = win ? Number(a.rewardCoins) || 0 : -Math.min((p.coins || 0), Number(a.penaltyCoins) || 0);
    p.coins = Math.max(0, (p.coins || 0) + delta);
    d.pendingAmbush = null;
    if (win) d.ambushesWon = (d.ambushesWon || 0) + 1;
    else d.ambushesLost = (d.ambushesLost || 0) + 1;
    saveProfile(p);
    return {
        ok: true, win, coins: delta, territoryId: a.territoryId,
        territory: getTerritory(d.worldId, a.territoryId),
        rewardCoins: Number(a.rewardCoins) || 0,
        penaltyCoins: Number(a.penaltyCoins) || 0,
        at: now,
    };
}

export function fleeAmbush() {
    const p = getProfile();
    const d = p.domination;
    if (!d?.pendingAmbush) return { ok: false, reason: 'none' };
    d.pendingAmbush = null;
    d.ambushesLost = (d.ambushesLost || 0) + 1;
    saveProfile(p);
    return { ok: true };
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
    touchTerritoryState(st, now);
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
            touchTerritoryState(d.territories[tid], now);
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
    touchTerritoryState(st);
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
        if (st.garrison.length !== before) { changed = true; touchTerritoryState(st); }
    }
    if (changed) saveProfile(p);
    return changed;
}

// ---------- centros de treino / academias ----------
// Uma base com facility 'academy' pode ser aprimorada. Isso NÃO ocupa personagens:
// o aprimoramento melhora os soldados automáticos que defendem o território.
export const ACADEMY_MAX_LEVEL = 3;

export function academyCost(level) {
    const l = Math.max(0, Number(level) || 0);
    return 700 * (l + 1); // 700 / 1400 / 2100
}

export function academyBonus(level) {
    return trainingDefenseBonus(level);
}

// Cada academia é um acampamento que protege TODOS os territórios da mesma região.
// states pode vir do perfil local (conquistas próprias) ou dos holds publicados por um rival.
export function activeAcademyInRegion(worldId, regionId, states = {}) {
    if (!regionId) return null;
    const world = getDominationWorld(worldId);
    if (!world) return null;
    const academies = (world.territories || []).filter(t => t.regionId === regionId && t.facility === 'academy');
    for (const territory of academies) {
        const st = states?.[territory.id];
        if (!st?.conquered || st.campDestroyed) continue;
        return {
            territory,
            state: st,
            level: Math.max(0, Math.min(ACADEMY_MAX_LEVEL, Number(st.trainingLevel) || 0)),
        };
    }
    return null;
}

export function regionDefenseLevel(worldId, regionId, states = {}) {
    return activeAcademyInRegion(worldId, regionId, states)?.level || 0;
}

// Converte os holds publicados por um rival no mesmo formato usado pelo perfil local.
export function holdsAsStates(rival) {
    const out = {};
    const holds = rival?.domination?.holds;
    if (Array.isArray(holds)) {
        for (const h of holds) if (h?.id) out[h.id] = { ...h, conquered: true };
    } else {
        for (const id of (rival?.domination?.conquered || [])) out[id] = { id, garrison: [] };
    }
    return out;
}

export function academyInfo(territoryId) {
    const d = activeDomination();
    if (!d) return null;
    const st = d.territories?.[territoryId];
    if (!st?.conquered) return null;
    const t = getTerritory(d.worldId, territoryId);
    if (!t?.facility) return null;
    const level = Math.max(0, Math.min(ACADEMY_MAX_LEVEL, Number(st.trainingLevel) || 0));
    const cost = level >= ACADEMY_MAX_LEVEL ? null : academyCost(level);
    const p = getProfile();
    const campDestroyed = !!st.campDestroyed;
    return {
        territory: t, name: t.facilityName || 'Centro de Treinamento',
        level, maxLevel: ACADEMY_MAX_LEVEL, cost, bonus: academyBonus(level),
        campDestroyed,
        canUpgrade: !campDestroyed && cost !== null && (p.coins || 0) >= cost,
    };
}

export function upgradeAcademy(territoryId) {
    const info = academyInfo(territoryId);
    if (!info) return { ok: false, reason: 'facility' };
    if (info.campDestroyed) return { ok: false, reason: 'destroyed' };
    if (info.cost === null) return { ok: false, reason: 'max' };
    const p = getProfile();
    if ((p.coins || 0) < info.cost) return { ok: false, reason: 'coins', cost: info.cost };
    p.coins -= info.cost;
    const st = p.domination.territories[territoryId];
    st.trainingLevel = info.level + 1;
    touchTerritoryState(st);
    saveProfile(p);
    return { ok: true, level: info.level + 1, cost: info.cost, bonus: academyBonus(info.level + 1) };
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
