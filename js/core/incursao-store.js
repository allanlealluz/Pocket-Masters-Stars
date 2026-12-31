// js/core/incursao-store.js — cache/fila local da Incursão (localStorage).
//
// O estado GLOBAL canônico vive no Firestore (js/data/incursao-global.js). Aqui ficam:
//   pocketIncursaoState_<editionId> : último estado confirmado pelo servidor (cache);
//   pocketIncursaoQueue_<editionId> : golpes (hits) ainda não confirmados.
// A visão do jogador é sempre `cache + fila` aplicada pelas regras puras de incursao.js.
// Assim a vitória aparece na hora mesmo offline e o hit é reenviado depois sem duplicar
// (idempotência por `hitId` no histórico do servidor). Sem servidor, o prazo resolve local.

import {
    createIncursionState, normalizeIncursionState, applyIncursionHit, resolveIncursionDeadline, incursionOver
} from './incursao.js';

const PREFIX = 'pocketIncursao';
export const incursionStateKey = (editionId) => `${PREFIX}State_${editionId}`;
export const incursionQueueKey = (editionId) => `${PREFIX}Queue_${editionId}`;

const store = () => {
    try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; }
};
const readJson = (key, fallback) => {
    try {
        const raw = store()?.getItem(key);
        return raw ? JSON.parse(raw) : fallback;
    } catch { return fallback; }
};
const writeJson = (key, value) => {
    try { store()?.setItem(key, JSON.stringify(value)); } catch (e) { console.warn('[incursao] não consegui salvar', key, e); }
};
const removeKey = (key) => { try { store()?.removeItem(key); } catch {} };

export function readIncursionCache(editionId) {
    const raw = readJson(incursionStateKey(editionId), null);
    return raw && typeof raw === 'object' ? raw : null;
}
export function writeIncursionCache(editionId, state) {
    if (state) writeJson(incursionStateKey(editionId), state);
    else removeKey(incursionStateKey(editionId));
}

export function readIncursionQueue(editionId) {
    const raw = readJson(incursionQueueKey(editionId), []);
    return Array.isArray(raw) ? raw.filter(h => h && typeof h === 'object' && h.hitId) : [];
}
export function writeIncursionQueue(editionId, queue) {
    if (Array.isArray(queue) && queue.length) writeJson(incursionQueueKey(editionId), queue);
    else removeKey(incursionQueueKey(editionId));
}

// Enfileira um hit. O mesmo hitId não entra duas vezes.
export function enqueueIncursionHit(editionId, hit) {
    if (!hit?.hitId) return readIncursionQueue(editionId);
    const queue = readIncursionQueue(editionId);
    if (queue.some(h => h.hitId === hit.hitId)) return queue;
    queue.push(hit);
    writeIncursionQueue(editionId, queue);
    return queue;
}

export function removeIncursionHits(editionId, hitIds = []) {
    const drop = new Set(hitIds);
    const queue = readIncursionQueue(editionId).filter(h => !drop.has(h.hitId));
    writeIncursionQueue(editionId, queue);
    return queue;
}

// Guarda o estado vindo do servidor e remove da fila o que já está no histórico dele
// (ou tudo, se o evento já acabou).
export function acceptIncursionServerState(editionId, serverState) {
    writeIncursionCache(editionId, serverState);
    if (!serverState) return readIncursionQueue(editionId);
    const history = serverState.history || {};
    const queue = incursionOver(serverState)
        ? []
        : readIncursionQueue(editionId).filter(h => !history[h.hitId]);
    writeIncursionQueue(editionId, queue);
    return queue;
}

export function clearIncursionLocal(editionId) {
    removeKey(incursionStateKey(editionId));
    removeKey(incursionQueueKey(editionId));
}

export function newIncursionHitId() {
    try {
        if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    } catch {}
    return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

// Visão otimista: cache (ou estado inicial) + fila de hits + prazo local.
export function incursionViewState(ev, edition, editionId, opts = {}) {
    const now = Number.isFinite(Number(opts.now)) ? Number(opts.now) : Date.now();
    const endsAt = Number.isFinite(Number(opts.endsAt)) ? Number(opts.endsAt) : 0;
    const cached = readIncursionCache(editionId);
    let state = cached
        ? normalizeIncursionState(cached, ev, edition, { editionId, endsAt: cached.endsAt || endsAt })
        : createIncursionState(ev, edition, { editionId, endsAt, now });
    if (endsAt && !state.endsAt) {
        state = { ...state, endsAt };
    }
    for (const hit of readIncursionQueue(editionId)) {
        if (state.history?.[hit.hitId]) continue;
        const r = applyIncursionHit(state, hit, ev, edition);
        state = r.state;
        if (incursionOver(state)) break;
    }
    if (endsAt && now > endsAt && !incursionOver(state)) {
        state = resolveIncursionDeadline(state, now, ev, edition);
    }
    return state;
}
