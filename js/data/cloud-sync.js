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

const isPlain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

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

// Duas runs com o MESMO startedAt são a mesma expedição em aparelhos diferentes: nela, uma base
// conquistada num lado não pode voltar a ficar neutra só porque o outro lado ainda não a tem.
// O túmulo lostTerritories impede que uma perda legítima (rival/NPC) ressuscite no merge.
const territoryTime = (st) => Math.max(positive(st?.conqueredAt), positive(st?.lastCollect));
const territoryWeight = (st) => (st?.campDestroyed ? 1 : 0)
    + Math.max(0, Math.min(3, positive(st?.trainingLevel)))
    + (Array.isArray(st?.fortressDefenses) ? st.fortressDefenses.length : 0);

function mergeRunTerritories(local, remote) {
    const asMap = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
    const lost = { ...asMap(local?.lostTerritories) };
    let changed = false;
    for (const [id, at] of Object.entries(asMap(remote?.lostTerritories))) {
        const t = positive(at);
        if (t > positive(lost[id])) { lost[id] = t; changed = true; }
    }
    const territories = { ...asMap(remote?.territories) };
    const keepNewest = (id, st) => {
        if (!st || typeof st !== 'object') return;
        const lostAt = positive(lost[id]);
        if (lostAt && territoryTime(st) <= lostAt) return;
        const cur = territories[id];
        if (!cur) { territories[id] = st; changed = true; return; }
        const curAt = territoryTime(cur), newAt = territoryTime(st);
        if (newAt > curAt || (newAt === curAt && territoryWeight(st) > territoryWeight(cur))) {
            territories[id] = st;
            changed = true;
        }
    };
    for (const [id, st] of Object.entries(asMap(local?.territories))) keepNewest(id, st);
    for (const [id, st] of Object.entries(asMap(remote?.territories))) keepNewest(id, st);
    for (const [id, st] of Object.entries(territories)) {
        const lostAt = positive(lost[id]);
        if (st && lostAt && territoryTime(st) <= lostAt) { delete territories[id]; changed = true; }
    }
    return { territories, lost, changed };
}

function mergeDomination(local, remote) {
    const l = local?.domination ?? null;
    const r = remote?.domination ?? null;
    const le = positive(local?.dominationEndedAt);
    const re = positive(remote?.dominationEndedAt);
    const ls = positive(l?.startedAt), rs = positive(r?.startedAt);
    let domination = r, endedAt = Math.max(le, re);

    if (l && r && ls === rs && l.worldId === r.worldId) {
        // Mesma run nos dois lados: união monotônica das bases, sem ressuscitar perdas.
        const merged = mergeRunTerritories(l, r);
        if (merged.changed) {
            return {
                domination: { ...r, territories: merged.territories, lostTerritories: merged.lost },
                endedAt: 0,
                changed: true
            };
        }
    }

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

// As runs ativas dos modos com estado próprio (Coliseu, Abismo) também precisam de merge:
// o cache antigo não pode voltar a esconder progresso que a outra ponta já tem.
const coliseuKey = (r) => {
    if (!isPlain(r)) return -1;
    const b = positive(r.bestFight);
    if (b) return b;
    return Math.max(0, positive(r.cycle) * 50 + (Number(r.fight) || 1));
};
const coliseuValue = (l, r) => {
    if (!isPlain(l)) return r;
    if (!isPlain(r)) return l;
    const lk = coliseuKey(l), rk = coliseuKey(r);
    if (lk > rk) return l;
    if (rk > lk) return r;
    const out = { ...l };
    out.wins = Math.max(positive(l.wins), positive(r.wins));
    out.losses = Math.max(positive(l.losses), positive(r.losses));
    out.bestFight = Math.max(positive(l.bestFight), positive(r.bestFight));
    out.champions = [...new Set([...(l.champions || []), ...(r.champions || [])])];
    out.lastRule = l.lastRule ?? r.lastRule;
    return out;
};
function mergeColiseu(local, remote) {
    const l = isPlain(local) ? local : null;
    const r = isPlain(remote) ? remote : null;
    if (!l) return { value: r, changed: false };
    if (!r) return { value: l, changed: true };
    const value = coliseuValue(l, r);
    return { value, changed: JSON.stringify(value) !== JSON.stringify(r) };
}

function abismoValue(local, remote) {
    const l = isPlain(local) ? local : null;
    const r = isPlain(remote) ? remote : null;
    if (!l) return r;
    if (!r) return l;
    const out = { ...l };
    out.best = Math.max(positive(l.best), positive(r.best));
    out.runs = Math.max(positive(l.runs), positive(r.runs));
    out.paidRuns = [...new Set([...(l.paidRuns || []), ...(r.paidRuns || [])])];
    if (positive(r.runs) > positive(l.runs)) {
        out.lastLevel = r.lastLevel ?? out.lastLevel;
        out.lastCoins = positive(r.lastCoins) > positive(out.lastCoins) ? r.lastCoins : out.lastCoins;
        out.lastReason = r.lastReason ?? out.lastReason;
    }
    out.lastAt = Math.max(positive(l.lastAt), positive(r.lastAt));
    return out;
}
function mergeAbismo(local, remote) {
    const l = isPlain(local) ? local : null;
    const r = isPlain(remote) ? remote : null;
    if (!l) return { value: r, changed: false };
    if (!r) return { value: l, changed: true };
    const value = abismoValue(l, r);
    return { value, changed: JSON.stringify(value) !== JSON.stringify(r) };
}

// Coleção nunca volta: os dois lados podem ter personagens diferentes. A união é por id e,
// quando o id existe nos dois, escolhe o REGISTRO INTEIRO com mais progresso (nível, despertars,
// xp, pontos gastos). Não somamos `spent` de lados diferentes: isso estouraria os pontos do nível.
const counter = (v) => {
    const n = Math.floor(Number(v));
    return Number.isFinite(n) && n > 0 ? n : 0;
};
const progressKey = (e) => ({
    lv: counter(e?.lv ?? e?.level),
    awake: Object.values(isPlain(e?.awake) ? e.awake : {}).filter(Boolean).length,
    xp: counter(e?.xp),
    spent: ['vida', 'atq', 'esq', 'crit'].reduce((a, k) => a + counter(e?.spent?.[k]), 0)
});
const moreProgress = (a, b) => {
    const ka = progressKey(a), kb = progressKey(b);
    for (const k of ['lv', 'awake', 'xp', 'spent']) if (ka[k] !== kb[k]) return ka[k] > kb[k];
    return false;                                   // empate: quem já está na base fica
};

function mergeChars(base, other) {
    const b = isPlain(base) ? base : {}, o = isPlain(other) ? other : {};
    const chars = { ...b };
    let changed = false;
    for (const [id, entry] of Object.entries(o)) {
        if (!Object.prototype.hasOwnProperty.call(chars, id)) {
            chars[id] = entry;
            changed = true;
        } else if (isPlain(entry) && (!isPlain(chars[id]) || moreProgress(entry, chars[id]))) {
            chars[id] = entry;
            changed = true;
        }
    }
    return { chars, changed };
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

    // A nuvem decide os campos comuns, mas não pode apagar personagens que só o cache tinha.
    const chars = mergeChars(profile.chars, src.chars);
    if (chars.changed) { profile.chars = chars.chars; changed = true; }

    if (src.coliseu || profile.coliseu) {
        const col = mergeColiseu(src.coliseu, profile.coliseu);
        if (col.value) profile.coliseu = col.value;
        changed = changed || col.changed;
    }

    if (src.abismo || profile.abismo) {
        const ab = mergeAbismo(src.abismo, profile.abismo);
        if (ab.value) profile.abismo = ab.value;
        changed = changed || ab.changed;
    }

    return { profile, changed };
}

// Mesma proteção, mas com o CACHE LOCAL como base: usada antes de um push. O remote entra só
// para recuperar contadores/dominação/personagens que faltam; moedas e o resto do perfil local ficam intactos.
export function mergeProfileForPush(local, remote) {
    if (!local || typeof local !== 'object') return { profile: local, changed: false };
    const profile = { ...local };
    let changed = false;

    if (remote?.bossHunt || profile.bossHunt) {
        // Invertendo os argumentos, mergeHunt usa o perfil local como base.
        const hunt = mergeHunt(remote?.bossHunt, profile.bossHunt);
        profile.bossHunt = hunt.value;
        changed = changed || hunt.changed;
    }

    const dom = mergeDomination(remote, profile);
    profile.domination = dom.domination;
    profile.dominationEndedAt = dom.endedAt;
    changed = changed || dom.changed;

    // No push o cache manda, mas um personagem que só a nuvem tinha também não pode se perder.
    const chars = mergeChars(profile.chars, remote?.chars);
    if (chars.changed) { profile.chars = chars.chars; changed = true; }

    if (profile.coliseu || remote?.coliseu) {
        const col = mergeColiseu(remote?.coliseu, profile.coliseu);
        if (col.value) profile.coliseu = col.value;
        changed = changed || col.changed;
    }

    if (profile.abismo || remote?.abismo) {
        const ab = mergeAbismo(remote?.abismo, profile.abismo);
        if (ab.value) profile.abismo = ab.value;
        changed = changed || ab.changed;
    }

    return { profile, changed };
}

// pocketStory é só progresso monotonamente crescente (fases, ch2, bossos, eventos).
// `base` manda nos campos comuns; o outro lado só acrescenta/recupera o que é maior.
export function mergeStory(base, other) {
    if (!isPlain(other)) return base;
    if (!isPlain(base)) return { ...other };
    const out = { ...base };
    for (const [k, v] of Object.entries(other)) {
        const cur = out[k];
        if (typeof v === 'number' && Number.isFinite(v)) out[k] = Math.max(Number(cur) || 0, v);
        else if (isPlain(v)) out[k] = mergeStory(isPlain(cur) ? cur : {}, v);
        else if (cur === undefined) out[k] = v;
    }
    return out;
}

// Reconciliação usada pelo doPush(): se outro aparelho gravou depois da última equalização,
// o lado mais novo decide os campos comuns; contadores e progresso nunca voltam.
export function mergeForPush(local, remote, sync) {
    const remoteAt = remoteTime(remote?.updatedAt);
    if (!remoteAt || remoteAt <= stamp(sync?.remoteAt)) {
        return { profile: local?.profile, story: local?.story, external: false, decision: null };
    }
    const decision = resolveIncoming(sync, remoteAt);
    const profile = decision === 'pull'
        ? mergeProfileCounters(local?.profile, remote?.profile).profile
        : mergeProfileForPush(local?.profile, remote?.profile).profile;
    const story = decision === 'pull'
        ? mergeStory(remote?.story, local?.story)
        : mergeStory(local?.story, remote?.story);
    return { profile, story, external: true, decision };
}
