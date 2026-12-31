// js/modes/incursao.js — regras de jogo da Incursão (ponte entre progresso local,
// regras puras de core/incursao.js e o estado global no Firestore).
//
// Fluxo de uma vitória:
//   1) valida se o planeta pode ser lutado (escolha feita, não caiu, evento aberto);
//   2) no planeta protegido a vitória só rende grind/bônus (dano 0, sem hit global);
//      nos outros dois calcula o dano configurável e enfileira um hit idempotente (hitId);
//   3) aplica a visão otimista (cache + fila) e reconcilia o progresso local
//      (planeta protegido destruído => lost + progresso limpo + bônus bloqueado);
//   4) paga bônus do protegido uma única vez (conclusão e sobrevivência);
//   5) tenta sincronizar com o Firestore em segundo plano (sem bloquear o jogo offline).
import {
    seasonalEdition, editionOccurrence, activeEventWindow, seasonalExtraCatalog
} from '../data/seasonal-events.js';
import {
    incursionDamageFor, isPlanetDestroyed, isPlanetResolved, incursionOver, alivePlanetIds
} from '../core/incursao.js';
import {
    incursionViewState, enqueueIncursionHit, newIncursionHitId
} from '../core/incursao-store.js';
import {
    incursionProtected, setIncursionProtected, incursionLost, markIncursionLost,
    incursionPlanetCleared, markIncursionPlanetCleared, markIncursionPlanetBoss,
    incursionBonusPaid, markIncursionBonusPaid
} from '../core/seasonal-progress.js';
import { addDimensionalCrystals } from '../core/save.js';

const nowMs = (v) => (Number.isFinite(Number(v)) ? Number(v) : Date.now());

export const isIncursionEvent = (ev) => !!ev?.editions;
export const isIncursionStage = (stage) => !!stage?.planetId;

function totalStages(ev, edition) {
    return Number(ev?.stages) || Number(edition?.stages) || 20;
}

// Resolve a edição/ocorrência: `editionId` pode ser a chave base ("inc1") ou o id único
// da janela recorrente ("inc1_2028"). Sem editionId, usa a janela ativa/próxima. Numa
// janela recorrente, a chave base é resolvida para o editionId único da ocorrência
// (ex.: "incX" + janeiro/2027 -> "incX_2027"), que é a chave do progresso e do doc global.
export function resolveIncursionEdition(ev, editionId = null, now = Date.now()) {
    const date = new Date(nowMs(now));
    const win = activeEventWindow(ev, date);
    const requested = editionId || win?.editionId || win?.editionKey || null;
    const occurrence = editionOccurrence(ev, requested, date);
    const id = occurrence?.editionId || requested || null;
    const edition = id ? seasonalEdition(ev, id) : null;
    const start = Number(occurrence?.start) || 0;
    const endsAt = Number(occurrence?.end) || 0;
    return {
        editionId: id || edition?.id || '',
        editionKey: edition?.id || null,
        edition,
        occurrence,
        endsAt,
        start,
        active: !!occurrence && date.getTime() >= start && date.getTime() <= endsAt
    };
}

// Estado visível da Incursão: cache confirmado + fila local + prazo (colapso/sobrevivente).
export function getIncursionState(ev, editionId = null, now = Date.now()) {
    const nowN = nowMs(now);
    const info = resolveIncursionEdition(ev, editionId, nowN);
    if (!info.edition) return null;
    return incursionViewState(ev, info.edition, info.editionId, { endsAt: info.endsAt, now: nowN });
}

// Marca o planeta protegido como perdido quando ele foi destruído (global ou local).
export function reconcileIncursionProgress(ev, editionId, state, opts = {}) {
    if (!ev || !state) return { lost: false };
    const protectedId = incursionProtected(ev.id, editionId)
        || opts.protectedPlanet || null;
    if (!protectedId) return { lost: false };
    const planet = state.planets?.[protectedId];
    if (planet && planet.destroyed && !incursionLost(ev.id, editionId, protectedId)) {
        markIncursionLost(ev.id, editionId, protectedId, nowMs(opts.now));
        return { lost: true, planetId: protectedId };
    }
    return { lost: false };
}

const bonusCrystalsOf = (edition, key) => Math.max(0, Number(edition?.bonuses?.[key]?.crystals ?? edition?.bonuses?.[key]) || 0);

// Paga uma única vez os bônus do planeta protegido:
//   protectedClear   — concluiu as 20 fases do protegido;
//   protectedSurvive — o protegido é o sobrevivente quando o evento encerra.
export function settleIncursionBonuses(ev, editionId, state = null, opts = {}) {
    const info = resolveIncursionEdition(ev, editionId, opts.now);
    if (!info.edition) return { crystals: 0, paid: [] };
    const s = state || getIncursionState(ev, editionId, opts.now);
    if (!s) return { crystals: 0, paid: [] };
    reconcileIncursionProgress(ev, info.editionId, s, { now: opts.now });
    const protectedId = incursionProtected(ev.id, info.editionId);
    if (!protectedId) return { crystals: 0, paid: [] };
    if (incursionLost(ev.id, info.editionId, protectedId)) return { crystals: 0, paid: [] };

    const paid = [];
    let crystals = 0;
    const planet = s.planets?.[protectedId];
    const alive = !planet?.destroyed;

    const clearDone = incursionPlanetCleared(ev.id, info.editionId, protectedId) >= totalStages(ev, info.edition);
    if (clearDone && alive && !incursionOver(s) && !incursionBonusPaid(ev.id, info.editionId, 'protectedClear')) {
        const amount = bonusCrystalsOf(info.edition, 'protectedClear');
        if (markIncursionBonusPaid(ev.id, info.editionId, 'protectedClear')) {
            if (amount > 0) { addDimensionalCrystals(amount); crystals += amount; }
            paid.push({ key: 'protectedClear', crystals: amount });
        }
    }

    const survived = incursionOver(s) && !s.collapsed && s.survivor === protectedId;
    if (survived && alive && !incursionBonusPaid(ev.id, info.editionId, 'protectedSurvive')) {
        const amount = bonusCrystalsOf(info.edition, 'protectedSurvive');
        if (markIncursionBonusPaid(ev.id, info.editionId, 'protectedSurvive')) {
            if (amount > 0) { addDimensionalCrystals(amount); crystals += amount; }
            paid.push({ key: 'protectedSurvive', crystals: amount });
        }
    }
    return { crystals, paid };
}

// Escolhe (e trava) o planeta protegido da edição.
export function setProtectedPlanet(ev, editionId, planetId, now = Date.now()) {
    if (!isIncursionEvent(ev)) return { ok: false, reason: 'event' };
    const info = resolveIncursionEdition(ev, editionId, now);
    if (!info.edition) return { ok: false, reason: 'edition' };
    const planet = (info.edition.planets || []).find(p => p?.id === planetId);
    if (!planet) return { ok: false, reason: 'planet' };
    const state = getIncursionState(ev, info.editionId, now);
    if (state && incursionOver(state)) return { ok: false, reason: 'ended' };
    if (state && isPlanetDestroyed(state, planetId)) return { ok: false, reason: 'destroyed', state };
    const r = setIncursionProtected(ev.id, info.editionId, planetId);
    if (!r.ok) return { ok: false, reason: 'locked', protectedPlanet: r.protectedPlanet };
    return { ok: true, already: !!r.locked, protectedPlanet: r.protectedPlanet || planetId, editionId: info.editionId };
}

// O planeta pode ser lutado? Precisa ter escolha de proteção feita, não pode estar
// destruído/encerrado/perdido. O planeta protegido É jogável (grind + bônus de conclusão),
// só não sofre dano global; os outros dois são os alvos atacáveis.
export function canFightIncursionPlanet(ev, editionId, planetId, now = Date.now()) {
    const info = resolveIncursionEdition(ev, editionId, now);
    if (!info.edition) return { ok: false, reason: 'edition' };
    const planet = (info.edition.planets || []).find(p => p?.id === planetId);
    if (!planet) return { ok: false, reason: 'planet' };
    const protectedId = incursionProtected(ev.id, info.editionId);
    if (!protectedId) return { ok: false, reason: 'no_protection' };
    if (incursionLost(ev.id, info.editionId, planetId)) return { ok: false, reason: 'lost' };
    const state = getIncursionState(ev, info.editionId, now);
    if (!state || incursionOver(state)) return { ok: false, reason: 'ended' };
    if (isPlanetDestroyed(state, planetId) || isPlanetResolved(state, planetId)) {
        return { ok: false, reason: 'destroyed' };
    }
    return { ok: true, protected: protectedId === planetId, state, editionId: info.editionId };
}

// Registra a vitória numa fase do planeta: dano configurável + hit idempotente na fila
// (só nos planetas atacados), progresso local por planeta e reconciliação de perda/bônus.
// No planeta protegido a vitória vale como grind (sem hit/dano global).
// O pagamento de cristais/XP fica a cargo de seasonalOver (para não pagar em planeta bloqueado).
export function recordIncursionVictory(ev, editionId, planetId, stage, opts = {}) {
    const now = nowMs(opts.now);
    const info = resolveIncursionEdition(ev, editionId, now);
    if (!info.edition) return { ok: false, reason: 'edition' };
    const gate = canFightIncursionPlanet(ev, info.editionId, planetId, now);
    if (!gate.ok) return { ok: false, reason: gate.reason };

    const protectedPlanet = !!gate.protected;
    const planetDef = (info.edition.planets || []).find(p => p?.id === planetId) || { id: planetId };
    const st = {
        n: Number(stage?.n) || 0,
        boss: !!stage?.boss,
        final: !!stage?.final,
        damage: stage?.damage
    };
    let damage = 0;
    let hit = null;
    let hitId = null;
    if (!protectedPlanet) {
        damage = incursionDamageFor(ev, info.edition, planetDef, st);
        hitId = opts.hitId || newIncursionHitId();
        hit = {
            hitId, planetId, n: st.n, boss: st.boss, final: st.final,
            damage, uid: opts.uid || null, at: now
        };
        enqueueIncursionHit(info.editionId, hit);
    }

    // Progresso local do planeta (bloqueado se o protegido já caiu).
    markIncursionPlanetCleared(ev.id, info.editionId, planetId, st.n);
    const bossFirst = st.boss ? markIncursionPlanetBoss(ev.id, info.editionId, planetId, st.n) : false;

    const state = getIncursionState(ev, info.editionId, now);
    const reconciled = reconcileIncursionProgress(ev, info.editionId, state, { now });
    const target = state?.planets?.[planetId] || null;
    const bonus = settleIncursionBonuses(ev, info.editionId, state, { now });

    if (!protectedPlanet && opts.sync !== false) syncIncursion(ev, info.editionId, { now, sync: opts.sync }).catch(() => {});

    return {
        ok: true,
        protectedPlanet,
        hitId, hit, damage, bossFirst,
        planetId,
        planetHp: target?.hp ?? null,
        planetMaxHp: target?.maxHp ?? null,
        planetDestroyed: !!target?.destroyed,
        newlyDestroyed: !!target?.destroyed && !(opts.prevState?.planets?.[planetId]?.destroyed),
        ended: incursionOver(state),
        survivor: state?.survivor || null,
        collapsed: !!state?.collapsed,
        alive: alivePlanetIds(state || {}),
        state,
        reconciled,
        bonus
    };
}

// Sincroniza com o Firestore (se disponível) e retorna o estado mais atualizado.
// Em Node/offline mantém a visão local (cache + fila + prazo) e reconcilia o progresso.
export async function syncIncursion(ev, editionId = null, opts = {}) {
    const now = nowMs(opts.now);
    const info = resolveIncursionEdition(ev, editionId, now);
    if (!info.edition) return null;
    const settleLocal = (state) => {
        reconcileIncursionProgress(ev, info.editionId, state, { now });
        settleIncursionBonuses(ev, info.editionId, state, { now });
        return getIncursionState(ev, info.editionId, now);
    };
    let state = getIncursionState(ev, info.editionId, now);
    reconcileIncursionProgress(ev, info.editionId, state, { now });
    if (typeof window === 'undefined' || opts.sync === false) { settleLocal(state); return getIncursionState(ev, info.editionId, now); }
    try {
        const mod = await import('../data/incursao-global.js');
        const server = await mod.syncIncursionGlobal(ev, info.edition, info.editionId, {
            now, endsAt: info.endsAt
        });
        if (server) state = getIncursionState(ev, info.editionId, now);
        settleLocal(state);
        return getIncursionState(ev, info.editionId, now);
    } catch (e) {
        console.warn('[incursao] sync indisponível, usando estado local:', e?.message || e);
        settleLocal(state);
        return getIncursionState(ev, info.editionId, now);
    }
}

// Extras do catálogo para a edição/planeta atuais (personagens exclusivos etc.).
export const incursionExtras = (ev, editionId, planetId) =>
    seasonalExtraCatalog(ev, editionId, planetId);
