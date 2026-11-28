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

// ---------- proteção dos contadores contra cache antigo ----------
// O perfil inteiro ainda é decidido por resolveIncoming(), mas vitórias/recordes nunca
// podem voltar: um aparelho com cache velho não deve apagar o que outro já conquistou.
const positive = (v) => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
};

function mergeHunt(localHunt, remoteHunt) {
    const l = localHunt && typeof localHunt === 'object' ? localHunt : {};
    const r = remoteHunt && typeof remoteHunt === 'object' ? remoteHunt : {};
    const rw = positive(r.wins), lw = positive(l.wins);
    const rl = positive(r.losses), ll = positive(l.losses);
    const wins = Math.max(rw, lw), losses = Math.max(rl, ll);
    let changed = wins !== rw || losses !== rl;

    const rSeen = r.seen && typeof r.seen === 'object' ? r.seen : {};
    const lSeen = l.seen && typeof l.seen === 'object' ? l.seen : {};
    const seen = { ...rSeen };
    for (const [id, n] of Object.entries(lSeen)) {
        const v = positive(n);
        if (v > positive(seen[id])) { seen[id] = v; changed = true; }
    }

    const rBest = r.best && typeof r.best === 'object' ? r.best : {};
    const lBest = l.best && typeof l.best === 'object' ? l.best : {};
    const best = { ...rBest };
    for (const [id, n] of Object.entries(lBest)) {
        const v = positive(n);
        const cur = positive(best[id]);
        if (v > 0 && (!cur || v < cur)) { best[id] = v; changed = true; }
    }

    return { value: { ...r, wins, losses, seen, best }, changed };
}

function mergeDomination(local, remote) {
    const l = local?.domination ?? null;
    const r = remote?.domination ?? null;
    const le = positive(local?.dominationEndedAt);
    const re = positive(remote?.dominationEndedAt);
    const ls = positive(l?.startedAt), rs = positive(r?.startedAt);
    let domination = r, endedAt = Math.max(le, re);

    if (l && r) {
        // Duas runs ativas: a mais nova vence. startedAt é mudado só ao iniciar/trocar.
        domination = ls > rs ? l : r;
        endedAt = 0;
    } else if (l && !r) {
        // A nuvem abandonou depois que a run local começou: respeita o abandonar.
        if (re > ls) domination = null;
        else { domination = l; endedAt = 0; }
    } else if (!l && r) {
        // O cache local abandonou depois que a run da nuvem começou: respeita o abandonar.
        if (le > rs) domination = null;
        else { domination = r; endedAt = 0; }
    }

    return { domination, endedAt, changed: domination !== r || endedAt !== re };
}

// Devolve um perfil novo (não altera as entradas) e diz se houve recuperação de progresso.
export function mergeProfileCounters(local, remote) {
    if (!remote || typeof remote !== 'object') return { profile: remote, changed: false };
    const src = local && typeof local === 'object' ? local : {};
    const profile = { ...remote };
    let changed = false;

    if (src.bossHunt || profile.bossHunt) {
        const hunt = mergeHunt(src.bossHunt, profile.bossHunt);
        profile.bossHunt = hunt.value;
        changed = changed || hunt.changed;
    }

    const dom = mergeDomination(src, profile);
    profile.domination = dom.domination;
    profile.dominationEndedAt = dom.endedAt;
    changed = changed || dom.changed;

    return { profile, changed };
}
