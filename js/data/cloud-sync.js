// js/data/cloud-sync.js — regras puras de sincronização do perfil (sem Firebase e sem DOM).
// O localStorage é um CACHE de jogadores/{uid}. Estas funções só decidem "enviar ou baixar"
// e guardam as marcas de tempo usadas nessa decisão; quem fala com o Firestore é cloud.js.
export const SYNC_KEYS = {
    owner: 'pocketOwner',
    dirty: 'pocketDirty',
    dirtyAt: 'pocketDirtyAt',       // última alteração local ainda não enviada (relógio do aparelho)
    syncedAt: 'pocketSyncedAt',     // quando o cache local passou a equalizar com a nuvem
    remoteAt: 'pocketRemoteAt',     // updatedAt da nuvem na última equalização (relógio do servidor)
    name: 'pocketUsername',
    session: 'pocketCloudUid'
};

const stamp = (v) => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? n : 0;
};

// Firestore devolve Timestamp (toMillis), Date, número ou { seconds, nanoseconds }.
export function remoteTime(value) {
    if (value == null) return 0;
    if (typeof value === 'number') return stamp(value);
    if (value instanceof Date) return stamp(value.getTime());
    if (typeof value === 'string') return stamp(Date.parse(value));
    if (typeof value.toMillis === 'function') return stamp(value.toMillis());
    if (typeof value.seconds === 'number') {
        return stamp(value.seconds * 1000 + Math.floor((value.nanoseconds || 0) / 1e6));
    }
    return 0;
}

export function readSync(storage, uid) {
    const get = (k) => { try { return storage.getItem(k); } catch { return null; } };
    return {
        owner: get(SYNC_KEYS.owner) || null,
        uid,
        dirty: get(SYNC_KEYS.dirty) === '1',
        dirtyAt: stamp(get(SYNC_KEYS.dirtyAt)),
        syncedAt: stamp(get(SYNC_KEYS.syncedAt)),
        remoteAt: stamp(get(SYNC_KEYS.remoteAt))
    };
}

export function markDirty(storage, at = Date.now()) {
    try {
        storage.setItem(SYNC_KEYS.dirty, '1');
        storage.setItem(SYNC_KEYS.dirtyAt, String(stamp(at) || Date.now()));
    } catch {}
}

export function markSynced(storage, { at = Date.now(), remoteAt = 0 } = {}) {
    try {
        storage.setItem(SYNC_KEYS.dirty, '0');
        storage.removeItem(SYNC_KEYS.dirtyAt);
        storage.setItem(SYNC_KEYS.syncedAt, String(stamp(at) || Date.now()));
        if (remoteAt) storage.setItem(SYNC_KEYS.remoteAt, String(remoteTime(remoteAt)));
    } catch {}
}

export function clearSync(storage) {
    try { Object.values(SYNC_KEYS).forEach(k => storage.removeItem(k)); } catch {}
}

// Quem vence ao abrir a página em outro aparelho.
//  - cache de outra conta / cache limpo: a nuvem manda;
//  - sem marcas de tempo (save antigo): mantém o comportamento legado (local pendente manda);
//  - com marcas: o relógio local é convertido para o relógio da nuvem usando a última equalização.
export function resolveIncoming(state, incomingAt) {
    const { owner, uid, dirty, dirtyAt, syncedAt, remoteAt } = state;
    if (owner !== uid) return 'pull';
    if (!dirty) return 'pull';
    const incoming = remoteTime(incomingAt);
    if (!incoming || !dirtyAt || !syncedAt || !remoteAt) return 'push';
    const localAt = remoteAt + Math.max(0, dirtyAt - syncedAt);
    return incoming > localAt ? 'pull' : 'push';
}
