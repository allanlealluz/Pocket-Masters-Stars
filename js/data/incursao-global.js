// js/data/incursao-global.js — integridade GLOBAL da Incursão no Firestore.
//
// Doc: eventos_globais/incursao_<editionId> (um por edição/ocorrência).
// O dano é aplicado numa transação sobre o doc: cada hit entra pelo `hitId` no histórico,
// então reenviar o mesmo hit (retry/fila offline) não causa dano duas vezes. Planetas
// destruídos saem do jogo; com <= 1 vivo o evento encerra e guarda o sobrevivente. No
// prazo, se ainda houver 2–3 vivos, todos colidem (colapso, 0 sobreviventes).
//
// Este módulo só roda no navegador (Firebase via CDN). Quem precisa da lógica pura usa
// js/core/incursao.js e js/core/incursao-store.js.
import { doc, getDoc, runTransaction }
    from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { db } from './firebase.js';
import {
    createIncursionState, normalizeIncursionState, applyIncursionHit,
    resolveIncursionDeadline, incursionOver
} from '../core/incursao.js';
import {
    readIncursionQueue, acceptIncursionServerState, removeIncursionHits, readIncursionCache
} from '../core/incursao-store.js';

const COL = 'eventos_globais';
const PREFIX = 'incursao_';

export const incursionGlobalDocId = (editionId) => `${PREFIX}${editionId}`;
const docRef = (editionId) => doc(db, COL, incursionGlobalDocId(editionId));

function deadlineState(state, now, ev, edition) {
    if (!incursionOver(state) && state.endsAt && now > state.endsAt) {
        return resolveIncursionDeadline(state, now, ev, edition);
    }
    return state;
}

// Puxa o estado atual compartilhado (sem enviar nada da fila local).
export async function pullIncursionGlobal(ev, edition, editionId, opts = {}) {
    const endsAt = Number(opts.endsAt) || 0;
    const now = Number(opts.now) || Date.now();
    try {
        const snap = await getDoc(docRef(editionId));
        if (!snap.exists()) return null;
        const data = snap.data() || {};
        let state = normalizeIncursionState(data, ev, edition, {
            editionId,
            endsAt: data.endsAt || endsAt,
            now
        });
        if (!state.endsAt && endsAt) state.endsAt = endsAt;
        state = deadlineState(state, now, ev, edition);
        acceptIncursionServerState(editionId, state);
        return state;
    } catch (e) {
        console.warn('[incursao] falha ao puxar estado global:', e?.message || e);
        return null;
    }
}

// Sincroniza: cria o doc se preciso, aplica a fila local de hits e o prazo dentro de uma
// transação e devolve o estado canônico. Atualiza cache/fila locais (o que o servidor
// confirmou sai da fila; hits inválidos — planeta já destruído/evento encerrado — somem).
export async function syncIncursionGlobal(ev, edition, editionId, opts = {}) {
    const endsAt = Number(opts.endsAt) || 0;
    const now = Number(opts.now) || Date.now();
    const queue = readIncursionQueue(editionId);
    let rejected = [];
    try {
        const state = await runTransaction(db, async (tx) => {
            const ref = docRef(editionId);
            const snap = await tx.get(ref);
            const data = snap.exists() ? (snap.data() || {}) : null;
            let next = snap.exists()
                ? normalizeIncursionState(data, ev, edition, {
                    editionId,
                    endsAt: data.endsAt || endsAt,
                    now
                })
                : createIncursionState(ev, edition, { editionId, endsAt, now });
            if (!next.endsAt && endsAt) next.endsAt = endsAt;

            let changed = !snap.exists();
            rejected = [];
            for (const hit of queue) {
                if (!hit?.hitId) continue;
                if (next.history?.[hit.hitId]) continue;        // já aplicado antes
                const r = applyIncursionHit(next, hit, ev, edition);
                next = r.state;
                if (r.applied) changed = true;
                else if (r.reason === 'destroyed' || r.reason === 'ended'
                    || r.reason === 'unknown_planet' || r.reason === 'invalid') {
                    rejected.push(hit.hitId);
                    changed = true;
                }
                if (incursionOver(next)) break;
            }
            const afterDeadline = deadlineState(next, now, ev, edition);
            if (afterDeadline !== next) { next = afterDeadline; changed = true; }

            if (changed) tx.set(ref, JSON.parse(JSON.stringify(next)));
            return next;
        });
        acceptIncursionServerState(editionId, state);
        if (rejected.length) removeIncursionHits(editionId, rejected);
        return state;
    } catch (e) {
        console.warn('[incursao] falha ao sincronizar estado global:', e?.message || e);
        return null;
    }
}

// Última cópia em cache (pode conter fila pendente aplicada pela visão local).
export const cachedIncursionGlobal = (editionId) => readIncursionCache(editionId);
