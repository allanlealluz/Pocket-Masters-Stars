// js/data/cloud-sync.js — regras puras de sincronização do perfil (sem Firebase e sem DOM).
// O localStorage é um CACHE de jogadores/{uid}. Estas funções só decidem "enviar ou baixar"
// e guardam as marcas de tempo usadas nessa decisão; quem fala com o Firestore é cloud.js.
import { mergeGraves } from '../core/graves.js';

// Versão do esquema do documento jogadores/{uid}. O cliente grava `schema` no documento e as
// regras do Firestore recusam escrita de um cliente com schema menor que o da nuvem: um jogo
// desatualizado (código antigo) não consegue sobrescrever um save mais novo. O cliente também
// se recusa a enviar quando encontra um schema maior do que o que ele conhece.
export const SAVE_SCHEMA = 2;
export const schemaOf = (doc) => {
    const n = Math.floor(Number(doc?.schema));
    return Number.isFinite(n) && n > 0 ? n : 0;
};
export const isNewerSchema = (doc, local = SAVE_SCHEMA) => schemaOf(doc) > local;

// Versão do documento público bases/{uid} (Fortaleza/Dominação). As regras do Firestore
// recusam o dono gravando uma versão menor que a da nuvem: um cliente antigo não sobrescreve
// a base pública publicada por um cliente novo.
export const BASE_SCHEMA = 2;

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

// Preserva campos que só existem de um dos lados (ex.: campo novo gravado por uma versão
// mais nova num cache que ainda não o conhece). Objetos são preenchidos recursivamente;
// arrays e escalares só entram quando faltam — nunca sobrescrevem o que já está lá.
export function fillMissingKeys(base, other) {
    if (!isPlain(other)) return base;
    const out = isPlain(base) ? { ...base } : {};
    for (const [k, v] of Object.entries(other)) {
        if (out[k] === undefined) {
            out[k] = isPlain(v) ? fillMissingKeys({}, v) : (Array.isArray(v) ? [...v] : v);
        } else if (isPlain(out[k]) && isPlain(v)) {
            out[k] = fillMissingKeys(out[k], v);
        }
    }
    return out;
}

function hasMissingKeys(base, other) {
    if (!isPlain(other)) return false;
    const b = isPlain(base) ? base : {};
    for (const [k, v] of Object.entries(other)) {
        if (b[k] === undefined) return true;
        if (isPlain(b[k]) && isPlain(v) && hasMissingKeys(b[k], v)) return true;
    }
    return false;
}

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

const own = (obj, key) => !!obj && Object.prototype.hasOwnProperty.call(obj, key);
const strList = (v) => [...new Set((Array.isArray(v) ? v : []).filter(x => typeof x === 'string' && x))];

function deepEqual(a, b) {
    if (a === b) return true;
    if (typeof a !== typeof b) return false;
    if (Array.isArray(a) || Array.isArray(b)) {
        if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
        for (let i = 0; i < a.length; i++) if (!deepEqual(a[i], b[i])) return false;
        return true;
    }
    if (isPlain(a) && isPlain(b)) {
        const ka = Object.keys(a), kb = Object.keys(b);
        if (ka.length !== kb.length) return false;
        for (const k of ka) if (!own(b, k) || !deepEqual(a[k], b[k])) return false;
        return true;
    }
    return false;
}
const omit = (obj, keys) => {
    const out = { ...obj };
    for (const k of keys) delete out[k];
    return out;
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
const territoryTime = (st) => Math.max(positive(st?.conqueredAt), positive(st?.lastCollect), positive(st?.stateAt));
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

// ---------- Fortaleza/Dominação: base do perfil ----------
// Campos sincronizados por marca de tempo/união. Os demais campos (guards, auxSeeded, ...)
// continuam sendo do lado vencedor; campos desconhecidos de uma versão mais nova são preservados.
const BASE_MANAGED_KEYS = new Set([
    'vault', 'vaultAt',
    'fortressDefenses', 'fortressDefense', 'defenseAt',
    'raids', 'raidLog', 'lastNpcRaidAt', 'lastCatchup', 'pendingNpcRaid',
    'auxLost', 'carry', 'vaultAux', 'exposed', 'defenseAux'
]);

const stampMapOf = (raw) => {
    const out = {};
    if (!isPlain(raw)) return out;
    for (const [k, v] of Object.entries(raw)) {
        const at = positive(v);
        if (k && at) out[String(k)] = at;
    }
    return out;
};

const defenseListOf = (b) => {
    const list = Array.isArray(b?.fortressDefenses) ? b.fortressDefenses
        : (Array.isArray(b?.fortressDefense) ? b.fortressDefense
            : (isPlain(b?.fortressDefense) ? [b.fortressDefense] : []));
    return list.filter(d => isPlain(d) && typeof d.id === 'string' && d.id);
};

function raidLogKey(e) {
    if (!isPlain(e)) return JSON.stringify(e);
    return [
        positive(e.at), e.who || '', e.outcome || '', e.win ? 1 : 0,
        positive(e.coins), positive(e.claimedCoins), e.auxId || '',
        e.auxKept ? 1 : 0, e.duplicate ? 1 : 0, e.kind || '', e.territoryId || '',
        positive(e.defenseDamage), e.npc ? 1 : 0, e.simulated ? 1 : 0, e.auto ? 1 : 0
    ].join('|');
}

// `base` é o lado vencedor (nuvem no pull, cache local no push). `other` só recupera o que
// tem marca/união mais nova; `graves` já deve ser a união das lápides dos dois lados.
export function mergeBase(base, other, graves = {}) {
    const bPlain = isPlain(base), oPlain = isPlain(other);
    if (!bPlain && !oPlain) return { base: base !== undefined ? base : other, changed: false };
    const baseObj = bPlain ? base : {};
    const otherObj = oPlain ? other : {};

    const extra = {};
    for (const [k, v] of Object.entries(otherObj)) {
        if (!BASE_MANAGED_KEYS.has(k)) extra[k] = v;
    }
    const out = fillMissingKeys({ ...baseObj }, extra);
    let changed = !deepEqual(out, baseObj) || (!bPlain && oPlain);
    const setField = (key, value, present = true) => {
        if (!present) return;
        if (!deepEqual(out[key], value)) { out[key] = value; changed = true; }
    };

    // Cofre: maior vaultAt decide; sem marca, o lado vencedor mantém o comportamento antigo.
    const bVaultAt = positive(baseObj.vaultAt), oVaultAt = positive(otherObj.vaultAt);
    const hasVault = baseObj.vault !== undefined || otherObj.vault !== undefined
        || baseObj.vaultAt !== undefined || otherObj.vaultAt !== undefined
        || bVaultAt > 0 || oVaultAt > 0;
    if (hasVault) {
        let useOther = oVaultAt > bVaultAt;
        if (!useOther && oVaultAt === bVaultAt && baseObj.vault === undefined && otherObj.vault !== undefined) useOther = true;
        const vaultOf = (o) => Math.max(0, Math.floor(Number(o.vault) || 0));
        setField('vault', useOther ? vaultOf(otherObj) : vaultOf(baseObj));
        const vaultAt = Math.max(bVaultAt, oVaultAt);
        if (vaultAt > 0 || baseObj.vaultAt !== undefined) setField('vaultAt', vaultAt);
    }

    // Defesas estruturais: união por id, vencedora pela maior defenseAt[id] (remoção também
    // grava marca). Empate fica com o lado vencedor (inclusive a ausência, se ele tem o campo).
    const baseHasDef = own(baseObj, 'fortressDefenses') || own(baseObj, 'fortressDefense') || own(baseObj, 'defenseAt');
    const otherHasDef = own(otherObj, 'fortressDefenses') || own(otherObj, 'fortressDefense') || own(otherObj, 'defenseAt');
    if (baseHasDef || otherHasDef) {
        const bDefs = defenseListOf(baseObj), oDefs = defenseListOf(otherObj);
        const bMap = new Map(bDefs.map(d => [d.id, d]));
        const oMap = new Map(oDefs.map(d => [d.id, d]));
        const bStamps = stampMapOf(baseObj.defenseAt), oStamps = stampMapOf(otherObj.defenseAt);
        const ids = new Set([...bMap.keys(), ...oMap.keys(), ...Object.keys(bStamps), ...Object.keys(oStamps)]);
        const chosen = new Map();
        const stamps = {};
        for (const id of ids) {
            const bAt = bStamps[id] || 0, oAt = oStamps[id] || 0;
            let pickOther;
            if (oAt > bAt) pickOther = true;
            else if (bAt > oAt) pickOther = false;
            else pickOther = !baseHasDef;
            const entry = pickOther ? oMap.get(id) : bMap.get(id);
            if (entry) chosen.set(id, fillMissingKeys({}, entry));
            const at = Math.max(bAt, oAt);
            if (at) stamps[id] = at;
        }
        const list = [];
        const seenIds = new Set();
        for (const d of [...bDefs, ...oDefs]) {
            if (!chosen.has(d.id) || seenIds.has(d.id)) continue;
            list.push(chosen.get(d.id));
            seenIds.add(d.id);
        }
        setField('fortressDefenses', list);
        setField('fortressDefense', list[0] || null);
        if (Object.keys(stamps).length || own(baseObj, 'defenseAt') || own(otherObj, 'defenseAt')) {
            setField('defenseAt', stamps);
        }
    }

    // Troféus/invasões: contadores só sobem.
    if (isPlain(baseObj.raids) || isPlain(otherObj.raids)) {
        const bR = isPlain(baseObj.raids) ? baseObj.raids : {};
        const oR = isPlain(otherObj.raids) ? otherObj.raids : {};
        const raids = fillMissingKeys({ ...bR }, oR);
        for (const k of ['won', 'lost', 'coinsLoot']) raids[k] = Math.max(positive(bR[k]), positive(oR[k]));
        setField('raids', raids);
    }

    // Histórico de invasões: união por entrada, mais recente primeiro, teto de 10.
    if (Array.isArray(baseObj.raidLog) || Array.isArray(otherObj.raidLog)) {
        const bLog = Array.isArray(baseObj.raidLog) ? baseObj.raidLog : [];
        const oLog = Array.isArray(otherObj.raidLog) ? otherObj.raidLog : [];
        const byKey = new Map();
        const add = (e) => {
            if (!isPlain(e)) return;
            const key = raidLogKey(e);
            if (!byKey.has(key)) byKey.set(key, e);
        };
        bLog.forEach(add);
        oLog.forEach(add);
        const list = [...byKey.values()].sort((a, b) => positive(b?.at) - positive(a?.at)).slice(0, 10);
        setField('raidLog', list);
    }

    if (own(baseObj, 'lastNpcRaidAt') || own(otherObj, 'lastNpcRaidAt')
        || positive(baseObj.lastNpcRaidAt) || positive(otherObj.lastNpcRaidAt)) {
        setField('lastNpcRaidAt', Math.max(positive(baseObj.lastNpcRaidAt), positive(otherObj.lastNpcRaidAt)));
    }

    // Resumo de catch-up: o mais novo (maior `at`) vence; se o lado vencedor já consumiu (null),
    // não ressuscita o aviso antigo do outro lado.
    const catchupOf = (v) => (isPlain(v) && positive(v.at) ? v : null);
    const bCatch = catchupOf(baseObj.lastCatchup), oCatch = catchupOf(otherObj.lastCatchup);
    let catchup = bCatch;
    const baseClearedCatchup = own(baseObj, 'lastCatchup') && baseObj.lastCatchup == null;
    if (baseClearedCatchup) catchup = null;
    else if (oCatch && (!bCatch || positive(oCatch.at) > positive(bCatch.at))) catchup = oCatch;
    if (own(baseObj, 'lastCatchup') || catchup) setField('lastCatchup', catchup);

    // Invasão NPC pendente: o lado vencedor decide se ainda existe (inclusive null = resolvida).
    if (own(baseObj, 'pendingNpcRaid')) setField('pendingNpcRaid', baseObj.pendingNpcRaid ?? null);
    else if (own(otherObj, 'pendingNpcRaid') && otherObj.pendingNpcRaid != null) {
        setField('pendingNpcRaid', otherObj.pendingNpcRaid);
    }

    // Artefatos perdidos/recuperados: as lápides auxLost:<id>/auxRecovered:<id> dizem qual
    // evento é mais novo; sem lápides, perder num lado continua valendo (nunca ressuscita).
    if (own(baseObj, 'auxLost') || own(otherObj, 'auxLost')) {
        const bLost = strList(baseObj.auxLost), oLost = strList(otherObj.auxLost);
        const candidates = [...new Set([...bLost, ...oLost])];
        const lost = [];
        for (const id of candidates) {
            const lossAt = positive(graves?.[`auxLost:${id}`]);
            const recAt = positive(graves?.[`auxRecovered:${id}`]);
            if (recAt > lossAt) continue;
            lost.push(id);
        }
        setField('auxLost', lost);
    }

    // Listas de posição: se o lado vencedor não tem o campo, herda do outro; depois tira
    // qualquer artefato perdido (mochila/cofre/expostos/defesa não podem manter um roubado).
    for (const key of ['carry', 'vaultAux', 'exposed']) {
        if (!own(baseObj, key) && Array.isArray(otherObj[key])) setField(key, [...otherObj[key]]);
    }
    if (!own(baseObj, 'defenseAux') && own(otherObj, 'defenseAux')) {
        setField('defenseAux', otherObj.defenseAux ?? null);
    }
    const lostSet = new Set(Array.isArray(out.auxLost) ? out.auxLost : []);
    if (lostSet.size) {
        for (const key of ['carry', 'vaultAux', 'exposed']) {
            if (!Array.isArray(out[key])) continue;
            const filtered = out[key].filter(id => !lostSet.has(id));
            if (filtered.length !== out[key].length) setField(key, filtered);
        }
        if (out.defenseAux && lostSet.has(out.defenseAux)) setField('defenseAux', null);
    }

    return { base: out, changed };
}

// Coleção nunca volta: os dois lados podem ter personagens diferentes. A união é por id e,
// quando o id existe nos dois, o nível/Despertar/XP escolhem o registro mais avançado e os
// PONTOS vêm do lado que mudou por último (`pointsAt`), para um reset não ser desfeito por
// pontos antigos da nuvem. Sem a marca (perfis antigos), vale o maior total gasto.
// Não somamos `spent` de lados diferentes: isso estouraria os pontos do nível.
const counter = (v) => {
    const n = Math.floor(Number(v));
    return Number.isFinite(n) && n > 0 ? n : 0;
};
const spentTotalOf = (e) => ['vida', 'atq', 'esq', 'crit']
    .reduce((a, k) => a + counter(e?.spent?.[k]), 0);
const levelKey = (e) => ({
    lv: counter(e?.lv ?? e?.level),
    awake: Object.values(isPlain(e?.awake) ? e.awake : {}).filter(Boolean).length,
    xp: counter(e?.xp)
});
const moreLevelProgress = (a, b) => {
    const ka = levelKey(a), kb = levelKey(b);
    for (const k of ['lv', 'awake', 'xp']) if (ka[k] !== kb[k]) return ka[k] > kb[k];
    return false;                                   // empate: quem já está na base fica
};
// Lado com a alteração de pontos mais recente; empate/legado decide pelo maior total gasto.
const betterPoints = (base, other) => {
    const ta = counter(base?.pointsAt), tb = counter(other?.pointsAt);
    if (ta !== tb) return tb > ta ? other : base;
    const sa = spentTotalOf(base), sb = spentTotalOf(other);
    if (sa !== sb) return sb > sa ? other : base;
    return null;                                    // empate: mantém os pontos da base
};

// Campos que pertencem ao núcleo de progresso do personagem: quem tem o registro vencedor
// decide esses valores (inclusive resets). Os demais campos (marcas novas, refugiado, mundo
// de origem, etc.) são preservados dos dois lados para uma versão antiga não apagá-los.
const CHAR_CORE = new Set(['r', 'lv', 'xp', 'spent', 'pointsAt', 'awake', 'awakePrice']);
function keepCharExtras(winner, loser) {
    if (!isPlain(winner) || !isPlain(loser)) return winner;
    let out = winner;
    for (const [k, v] of Object.entries(loser)) {
        if (CHAR_CORE.has(k) || out[k] !== undefined) continue;
        if (out === winner) out = { ...winner };
        out[k] = isPlain(v) ? fillMissingKeys({}, v) : (Array.isArray(v) ? [...v] : v);
    }
    return out;
}

function mergeChar(baseEntry, otherEntry) {
    if (!isPlain(baseEntry) || !isPlain(otherEntry)) {
        return otherEntry && otherEntry !== baseEntry ? (otherEntry || baseEntry) : baseEntry;
    }
    const levelWinner = moreLevelProgress(otherEntry, baseEntry) ? otherEntry : baseEntry;
    const levelLoser = levelWinner === otherEntry ? baseEntry : otherEntry;
    let out = keepCharExtras(levelWinner, levelLoser);
    // O reset/distribuição mais recente manda nos pontos mesmo quando o nível veio do outro lado.
    const pointsWinner = betterPoints(baseEntry, otherEntry);
    if (pointsWinner && pointsWinner !== out) {
        out = { ...out, spent: pointsWinner.spent ?? { vida: 0, atq: 0, esq: 0, crit: 0 } };
        if (pointsWinner.pointsAt !== undefined) out.pointsAt = pointsWinner.pointsAt;
        else delete out.pointsAt;
    }
    return out;
}

function mergeChars(base, other) {
    const b = isPlain(base) ? base : {}, o = isPlain(other) ? other : {};
    const chars = { ...b };
    let changed = false;
    for (const [id, entry] of Object.entries(o)) {
        if (!Object.prototype.hasOwnProperty.call(chars, id)) {
            chars[id] = entry;
            changed = true;
        } else if (!isPlain(entry) || !isPlain(chars[id])) {
            if (entry && entry !== chars[id]) { chars[id] = entry; changed = true; }
        } else {
            const kept = mergeChar(chars[id], entry);
            if (kept !== chars[id]) { chars[id] = kept; changed = true; }
        }
    }
    return { chars, changed };
}

// Coleções monotônicas (nunca removidas): skins compradas e marcos de Transcendência.
const strSet = (v) => [...new Set((Array.isArray(v) ? v : []).filter(x => typeof x === 'string' && x))];
function mergeSkins(base, other) {
    if (!Array.isArray(base) && !Array.isArray(other)) return { value: base, changed: false };
    const out = strSet(base);
    let changed = false;
    for (const s of strSet(other)) if (!out.includes(s)) { out.push(s); changed = true; }
    return { value: out, changed };
}
function mergeTranscendence(base, other) {
    const b = isPlain(base) ? base : {}, o = isPlain(other) ? other : {};
    if (!Object.keys(b).length && !Object.keys(o).length) return { value: base, changed: false };
    const out = { ...b };
    let changed = false;
    for (const [id, entry] of Object.entries(o)) {
        if (!isPlain(entry)) { if (out[id] === undefined) { out[id] = entry; changed = true; } continue; }
        if (!isPlain(out[id])) {
            out[id] = fillMissingKeys({}, entry);
            out[id].unlocked = strSet(entry.unlocked);
            changed = true;
            continue;
        }
        const unlocked = mergeSkins(out[id].unlocked, entry.unlocked);
        const extras = hasMissingKeys(out[id], entry);
        if (unlocked.changed || extras) {
            out[id] = { ...out[id], unlocked: unlocked.value };
            if (extras) out[id] = fillMissingKeys(out[id], entry);
            changed = true;
        }
    }
    return { value: out, changed };
}

// Devolve um perfil novo (não altera as entradas) e diz se houve recuperação de progresso.
export function mergeProfileCounters(local, remote) {
    if (!remote || typeof remote !== 'object') {
        return local && typeof local === 'object'
            ? { profile: local, changed: true }
            : { profile: remote, changed: false };
    }
    const src = local && typeof local === 'object' ? local : {};
    // `base` e `graves` têm merge próprio; o resto preserva campos que só o cache local conhece
    // (versão mais nova) antes dos merges conhecidos.
    const srcRest = omit(src, ['base', 'graves']);
    const remoteRest = omit(remote, ['base', 'graves']);
    const filled = hasMissingKeys(remoteRest, srcRest);
    let profile = filled ? fillMissingKeys({ ...remoteRest }, srcRest) : { ...remoteRest };
    let changed = filled;

    const gr = mergeGraves(remote.graves, src.graves);
    if (gr.graves) profile.graves = gr.graves;
    else if (own(remote, 'graves')) profile.graves = remote.graves;
    else if (own(src, 'graves')) profile.graves = src.graves;
    changed = changed || gr.changed;

    const mb = mergeBase(remote.base, src.base, gr.graves || {});
    if (mb.base !== undefined) profile.base = mb.base;
    else if (own(remote, 'base')) profile.base = remote.base;
    changed = changed || mb.changed;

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
    // Usa os registros crus (sem o fillMissingKeys acima): misturar `pointsAt` local com `spent`
    // remoto antes do merge faria os pontos antigos parecerem mais novos.
    const chars = mergeChars(remote.chars, src.chars);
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

    if (Array.isArray(src.skins) || Array.isArray(profile.skins)) {
        const sk = mergeSkins(profile.skins, src.skins);
        if (sk.value !== undefined) profile.skins = sk.value;
        changed = changed || sk.changed;
    }

    if (src.transcendence || profile.transcendence) {
        const tr = mergeTranscendence(profile.transcendence, src.transcendence);
        if (tr.value !== undefined) profile.transcendence = tr.value;
        changed = changed || tr.changed;
    }

    // Artefatos ganhos são coleção: a união evita que um aparelho sem o drop apague o loot;
    // um artefato perdido continua escondido por auxLost (e pelas lápides) até ser recuperado.
    if (Array.isArray(src.aux) || Array.isArray(profile.aux)) {
        const au = mergeSkins(profile.aux, src.aux);
        if (au.value !== undefined) profile.aux = au.value;
        changed = changed || au.changed;
    }

    return { profile, changed };
}

// Mesma proteção, mas com o CACHE LOCAL como base: usada antes de um push. O remote entra só
// para recuperar contadores/dominação/personagens que faltam; moedas e o resto do perfil local ficam intactos.
export function mergeProfileForPush(local, remote) {
    if (!local || typeof local !== 'object') {
        // Sem cache local não há o que enviar por cima da nuvem: preserva o que veio dela.
        return remote && typeof remote === 'object'
            ? { profile: remote, changed: true }
            : { profile: local, changed: false };
    }
    const remoteObj = remote && typeof remote === 'object' ? remote : {};
    // Campos que só a nuvem conhece (versão mais nova) entram no perfil antes dos merges;
    // os merges conhecidos continuam usando o cache local como base. `base` e `graves` têm merge próprio.
    const localRest = omit(local, ['base', 'graves']);
    const remoteRest = omit(remoteObj, ['base', 'graves']);
    const filled = hasMissingKeys(localRest, remoteRest);
    let profile = filled ? fillMissingKeys({ ...localRest }, remoteRest) : { ...localRest };
    let changed = filled;

    const gr = mergeGraves(local.graves, remoteObj.graves);
    if (gr.graves) profile.graves = gr.graves;
    else if (own(local, 'graves')) profile.graves = local.graves;
    else if (own(remoteObj, 'graves')) profile.graves = remoteObj.graves;
    changed = changed || gr.changed;

    const mb = mergeBase(local.base, remoteObj.base, gr.graves || {});
    if (mb.base !== undefined) profile.base = mb.base;
    else if (own(local, 'base')) profile.base = local.base;
    changed = changed || mb.changed;

    if (remoteObj.bossHunt || profile.bossHunt) {
        // Invertendo os argumentos, mergeHunt usa o perfil local como base.
        const hunt = mergeHunt(remoteObj.bossHunt, profile.bossHunt);
        profile.bossHunt = hunt.value;
        changed = changed || hunt.changed;
    }

    const dom = mergeDomination(remoteObj, profile);
    profile.domination = dom.domination;
    profile.dominationEndedAt = dom.endedAt;
    changed = changed || dom.changed;

    // No push o cache manda, mas um personagem que só a nuvem tinha também não pode se perder.
    const chars = mergeChars(local.chars, remoteObj.chars);
    if (chars.changed) { profile.chars = chars.chars; changed = true; }

    if (profile.coliseu || remoteObj.coliseu) {
        const col = mergeColiseu(remoteObj.coliseu, profile.coliseu);
        if (col.value) profile.coliseu = col.value;
        changed = changed || col.changed;
    }

    if (profile.abismo || remoteObj.abismo) {
        const ab = mergeAbismo(remoteObj.abismo, profile.abismo);
        if (ab.value) profile.abismo = ab.value;
        changed = changed || ab.changed;
    }

    if (Array.isArray(profile.skins) || Array.isArray(remoteObj.skins)) {
        const sk = mergeSkins(profile.skins, remoteObj.skins);
        if (sk.value !== undefined) profile.skins = sk.value;
        changed = changed || sk.changed;
    }

    if (profile.transcendence || remoteObj.transcendence) {
        const tr = mergeTranscendence(profile.transcendence, remoteObj.transcendence);
        if (tr.value !== undefined) profile.transcendence = tr.value;
        changed = changed || tr.changed;
    }

    if (Array.isArray(profile.aux) || Array.isArray(remoteObj.aux)) {
        const au = mergeSkins(profile.aux, remoteObj.aux);
        if (au.value !== undefined) profile.aux = au.value;
        changed = changed || au.changed;
    }

    return { profile, changed };
}

// pocketStory é só progresso monotonamente crescente (fases, ch2, chefs, eventos).
// `base` manda nos campos comuns; o outro lado só acrescenta/recupera o que é maior.
export function mergeStory(base, other) {
    if (!isPlain(other)) return base;
    if (!isPlain(base)) return { ...other };
    const out = { ...base };
    for (const [k, v] of Object.entries(other)) {
        const cur = out[k];
        if (typeof v === 'number' && Number.isFinite(v)) out[k] = Math.max(Number(cur) || 0, v);
        else if (typeof v === 'boolean') out[k] = !!(cur || v);
        else if (Array.isArray(v) && Array.isArray(cur)) {
            const merged = [...cur];
            for (const x of v) if (!merged.includes(x)) merged.push(x);
            out[k] = merged;
        }
        else if (isPlain(v)) out[k] = mergeStory(isPlain(cur) ? cur : {}, v);
        else if (cur === undefined) out[k] = v;
    }
    return out;
}

// Reconciliação usada pelo doPush(): se outro aparelho gravou depois da última equalização,
// o lado mais novo decide os campos comuns; contadores e progresso nunca voltam.
// Se a nuvem foi gravada por um esquema mais novo do que este cliente conhece, o push é
// bloqueado (blocked: true) em vez de arriscar sobrescrever campos que este código não entende.
export function mergeForPush(local, remote, sync) {
    if (isNewerSchema(remote)) {
        return { profile: local?.profile, story: local?.story, external: false, decision: null, blocked: true };
    }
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
