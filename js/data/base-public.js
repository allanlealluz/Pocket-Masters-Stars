// js/data/base-public.js — a Fortaleza pública: o doc "bases/{uid}" no Firestore.
//
// Estratégia (cliente confiável):
//   • Cada jogador publica o próprio doc aqui (nome, guardiões, itens expostos, cofre, troféus).
//   • Você ATACA a base de qualquer um — a lista mais recente ou por nome.
//   • Na vitória OU na derrota, o atacante escreve uma CLAIM no doc da vítima:
//       vitória → { coins: parte do cofre, auxId } (a vítima debita ao abrir a Fortaleza);
//       derrota → { coins: 0 } (só deixa o rastro de que alguém tentou, sem loot).
//   • O atacante aplica o saque no próprio perfil e a vítima aplica A MESMA claim quando pode:
//     a liquidação roda numa TRANSAÇÃO (nunca duas vezes) e só tira artefato ainda desprotegido.
//     A claim carrega o `raidId` do ataque, então tentativa e resultado são consolidados juntos.
//
// As regras do Firestore precisam permitir: ler; criar/editar o próprio doc (com merge); acrescentar UMA claim
// ao doc de outra pessoa (arrayUnion). Ver docs/firestore-bases.md — precisa ser aplicado manualmente.
import { collection, getDocs, getDoc, setDoc, doc, arrayUnion, serverTimestamp, query, where, orderBy, limit, onSnapshot, runTransaction } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { db, auth } from './firebase.js';
import { getProfile, setBaseSyncHook, notifyChange, getAuxLocations, loseAuxFromProfile, saveProfile, touchVault, touchDefense } from '../core/save.js';
import { dedupeRivalHolds, markTerritoryLost, touchTerritoryState } from '../core/domination.js';
import { getTerritory } from './domination-data.js';
import { BASE_SCHEMA } from './cloud-sync.js';
import { FORTRESS_DEFENSE_DAMAGE, damageFortressDefenses } from './fortress-defenses.js';
import { summarizeRaidClaims } from '../core/raid-claims.js';

const COL = 'bases';
const KEY_NAME = 'pocketUsername';

// Ficha pública de um lutador (guardião da Fortaleza ou protetor de um território).
const publicFighter = (id, entry) => entry
    ? { id, lv: entry.lv || 1, spent: entry.spent || {}, awake: entry.awake || {} }
    : null;

// ---------- sincronização (debounced) ----------
export function buildMine() {
    const p = getProfile();
    const loc = getAuxLocations();
    const username = (localStorage.getItem(KEY_NAME) || 'Sem nome').trim() || 'Sem nome';
    const guards = p.base.guards.map(id => publicFighter(id, p.chars[id])).filter(Boolean);
    const dom = p.domination;
    const holds = [];
    for (const [id, st] of Object.entries(dom?.territories || {})) {
        if (!st?.conquered) continue;
        const territory = getTerritory(dom?.worldId, id);
        holds.push({
            id,
            conqueredAt: Number(st.conqueredAt) || 0,   // desempate quando dois rivais publicam a mesma base
            garrison: (st.garrison || []).map(cid => publicFighter(cid, p.chars[cid])).filter(Boolean),
            // Academia aprimorada gera soldados automáticos mais fortes (visível para rivais).
            facility: territory?.facility || null,
            regionId: territory?.regionId || null,
            trainingLevel: Math.max(0, Math.min(3, Math.floor(Number(st.trainingLevel) || 0))),
            campDestroyed: !!st.campDestroyed,   // academia destruída não defende a região
            fortressDefenses: (Array.isArray(st.fortressDefenses) ? st.fortressDefenses : (st.fortressDefense ? [st.fortressDefense] : [])).filter(d => d && d.id).map(d => ({ ...d }))
        });
    }
    const conquered = holds.map(h => h.id);
    const domination = dom ? {
        worldId: dom.worldId,
        startedAt: dom.startedAt || 0,
        conquered,
        holds,                                      // protetores de cada vila/castelo (visível para os rivais)
        hasFortress: conquered.length > 0          // fortaleza/base assentada no mundo, visível para todos
    } : null;
    return {
        v: BASE_SCHEMA,
        uid: null,                                // preenchido na hora de gravar
        username,
        usernameLower: username.toLowerCase(),
        guards,
        exposed: [...loc.loose],                  // desprotegidos: podem defender e ser roubados
        defenseAux: loc.defenseAux,               // null = a IA sorteia um desprotegido
        fortressDefenses: (Array.isArray(p.base.fortressDefenses) ? p.base.fortressDefenses : (p.base.fortressDefense ? [p.base.fortressDefense] : [])).filter(d => d && d.id).map(d => ({ ...d })),
        fortressDefense: (Array.isArray(p.base.fortressDefenses) ? p.base.fortressDefenses[0] : p.base.fortressDefense) ? { ...(Array.isArray(p.base.fortressDefenses) ? p.base.fortressDefenses[0] : p.base.fortressDefense) } : null,
        vault: p.base.vault,
        trophies: { ...p.base.raids },
        domination,
        updatedAt: serverTimestamp()
    };
}

export async function syncMyBase() {
    const user = auth.currentUser;
    if (!user) throw new Error('não autenticado');
    const data = { ...buildMine(), uid: user.uid };
    await setDoc(doc(db, COL, user.uid), data, { merge: true });   // sem catch: o erro sobe até o caller (a página mostra na tela)
    return true;
}

let timer = null, pending = false;
const runScheduledSync = () => syncMyBase().catch(e => console.warn('[bases] sincronização automática falhou', e));
export function scheduleSync(opts) {               // evita uma escrita por clique a cada render
    pending = true;
    clearTimeout(timer);
    if (opts?.baseUrgent) {
        pending = false;
        runScheduledSync();
        return;
    }
    timer = setTimeout(() => {
        if (!pending) return;
        pending = false;
        runScheduledSync();
    }, 3000);
}
setBaseSyncHook(scheduleSync);

// ---------- leitura ----------
export async function listRecentBases(n = 8) {
    try {
        const snap = await getDocs(query(collection(db, COL), orderBy('updatedAt', 'desc'), limit(n)));
        return snap.docs.map(d => d.data()).filter(d => d && d.uid && d.uid !== auth.currentUser?.uid);
    } catch (e) { console.warn('[bases] lista recente falhou', e); return []; }
}

export async function searchBases(term, max = 10) {
    const t = String(term || '').trim().toLowerCase();
    if (!t) return [];
    try {
        const snap = await getDocs(query(collection(db, COL), where('usernameLower', '==', t), limit(max)));
        return snap.docs.map(d => d.data()).filter(d => d && d.uid !== auth.currentUser?.uid);
    } catch (e) { console.warn('[bases] busca falhou', e); return []; }
}

// Lê UMA base pelo uid (usado no fim da raid para o saque bater com o doc atual da vítima).
export async function getBase(uid) {
    if (!uid) return null;
    try {
        const snap = await getDoc(doc(db, COL, uid));
        return snap.exists() ? snap.data() : null;
    } catch (e) { console.warn('[bases] não consegui ler a base', e); return null; }
}

// Lista jogadores que já dominaram territórios em um mundo (para visualizar rivais e atacar a fortaleza/base no mundo).
export async function listDominationRivals(worldId, n = 20) {
    if (!worldId) return [];
    try {
        const snap = await getDocs(query(collection(db, COL), orderBy('updatedAt', 'desc'), limit(50)));
        const me = auth.currentUser?.uid;
        const rivals = snap.docs
            .map(d => d.data())
            .filter(d => d && d.uid && d.uid !== me && d.domination?.worldId === worldId);
        // Uma vila tem um dono público só: descarta posse duplicada (doc velho ou conquista simultânea)
        // antes de limitar a lista, para o dono mais recente nunca ficar de fora.
        return dedupeRivalHolds(rivals)
            .filter(d => (d.domination?.conquered || []).length > 0 || d.domination?.hasFortress)
            .slice(0, n);
    } catch (e) { console.warn('[bases] lista de rivais da dominação falhou', e); return []; }
}

// ---------- fatura: o cliente DO INVASOR assina a doc da vítima ----------
// A claim pode ser 1) vitória (com loot) ou 2) tentativa/perda (0 moedas, "rebatida").
// A flag "attempted: true" marca que a claim foi escrita na hora do clique em Atacar
// (antes do combate) — a vítima colapsa {attempt, win} do mesmo ataque numa única entrada.
const TEAM_STATS = ['vida', 'atq', 'esq', 'crit'];
const slimTeamSpent = (sp) => {
    const out = {};
    for (const k of TEAM_STATS) {
        const v = Math.min(9999, Math.max(0, Math.floor(Number(sp?.[k]) || 0)));
        if (v > 0) out[k] = v;
    }
    return out;
};
const slimTeamAwake = (aw) => {
    const out = {};
    for (const [slot, id] of Object.entries(aw || {})) {
        if (/^[0-3]$/.test(slot) && typeof id === 'string' && id && id.length <= 64) out[slot] = id;
    }
    return out;
};
const slimClaimTeam = (team) => (Array.isArray(team) ? team : []).slice(0, 3).map(c => ({
    id: c?.id || null,
    name: c?.name || '???',
    level: Math.max(1, Math.floor(Number(c?.level ?? c?.lv ?? 1) || 1)),
    rarity: c?.rarity || 'normal',
    image: c?.image || '',
    role: c?.role || '',
    spent: slimTeamSpent(c?.spent),
    awake: slimTeamAwake(c?.awake)
})).filter(c => c.id || c.name !== '???');

export async function claimRaidOnVictim(victim, { coins, auxId, win = true, duplicate = false, attempted = false, territoryId = null, kind = 'base', capture = false, team = [], raidId = null }) {
    if (!victim?.uid) return false;
    const user = auth.currentUser;
    const attackerName = (localStorage.getItem(KEY_NAME) || '').trim() || (user ? 'Invasor' : 'Sem conta');
    // Espelha as regras: nunca pedir mais do que o cofre real, nunca levar um
    // artefato protegido e nunca marcar captura fora de um território.
    const vault = Math.max(0, Math.floor(Number(victim.vault) || 0));
    const exposed = Array.isArray(victim.exposed) ? victim.exposed : [];
    const safeKind = kind === 'territory' ? 'territory' : 'base';
    const safeCoins = (!attempted && win) ? Math.min(Math.max(0, Math.floor(Number(coins) || 0)), vault) : 0;
    const safeAux = (win && !attempted && auxId && exposed.includes(auxId)) ? auxId : null;
    const safeTeam = slimClaimTeam(team);
    try {
        await setDoc(doc(db, COL, victim.uid), {
            claims: arrayUnion({
                at: Date.now(), attackerUid: user?.uid || null, attackerName,
                coins: safeCoins, auxId: safeAux,
                win: !!win, duplicate: !!duplicate, attempted: !!attempted,
                // Ataque a território: identifica qual vila/castelo e pede a perda para o dono.
                territoryId: territoryId || null, kind: safeKind,
                capture: safeKind === 'territory' && !!capture,
                team: safeTeam,
                // Amarra tentativa + resultado do MESMO ataque (a vítima consolida pelo id).
                ...(raidId ? { raidId: String(raidId).slice(0, 64) } : {})
            })
        }, { merge: true });
        return true;
    } catch (e) { console.warn('[bases] fatura não registrada na base da vítima', e); return false; }
}

// ---------- cashout: o cliente DA VÍTIMA debita a própria conta ----------
// As claims são RESERVADAS numa transação (lidas e removidas de uma vez): duas abas,
// o onSnapshot e o boot da página nunca aplicam a mesma invasão duas vezes, e uma
// claim escrita por outro invasor no meio do processo não é perdida.
async function settleMyBaseOnce() {
    const user = auth.currentUser;
    if (!user) return null;
    const ref = doc(db, COL, user.uid);

    let settledGroups = null;
    try {
        settledGroups = await runTransaction(db, async (tx) => {
            const snap = await tx.get(ref);
            if (!snap.exists()) return null;
            const claims = Array.isArray(snap.data().claims) ? snap.data().claims : [];
            if (!claims.length) return null;
            const { settled, pending } = summarizeRaidClaims(claims);
            if (!settled.length) return null;
            tx.set(ref, { claims: pending }, { merge: true });
            return settled;
        });
    } catch (e) { console.warn('[bases] não consegui reservar as claims', e); return null; }
    if (!settledGroups?.length) return null;

    const p = getProfile();
    const now = Date.now();
    const looseNow = new Set(getAuxLocations().loose);
    let coins = 0, claimedCoins = 0, wins = 0, fails = 0, defenseDamage = 0;
    const brokenDefenses = [];
    const auxIds = [], auxKept = [];
    const log = [], lostTerritories = [], destroyedCamps = [];

    for (const g of settledGroups) {
        const team = slimClaimTeam(g.team);
        if (g.outcome === 'win') {
            wins++;
            claimedCoins += g.coins;
            const take = Math.min(p.base.vault, g.coins);
            p.base.vault -= take;
            if (take > 0) touchVault(p.base, now);
            coins += take;

            // O artefato só sai se ainda estiver DESPROTEGIDO. Mochila e cofre são protegidos.
            let auxLost = null, auxWasKept = false;
            if (g.auxId) {
                if (looseNow.has(g.auxId)) { looseNow.delete(g.auxId); auxLost = g.auxId; auxIds.push(g.auxId); }
                else { auxWasKept = true; auxKept.push(g.auxId); }
            }

            // Ataque a vila/castelo: o dono perde o território. Se o alvo é o acampamento
            // (território com academia), ele só é destruído — a posse fica com o dono, mas a
            // região perde os soldados reforçados.
            let campDestroyedNow = false;
            let groupDamage = 0;
            if (g.kind === 'territory' && g.territoryId && p.domination?.territories?.[g.territoryId]) {
                const territory = getTerritory(p.domination.worldId, g.territoryId);
                if (territory?.facility === 'academy') {
                    const st = p.domination.territories[g.territoryId];
                    st.campDestroyed = true;
                    destroyedCamps.push(territory.name || g.territoryId);
                    campDestroyedNow = true;
                    const dmg = damageFortressDefenses(st.fortressDefenses, FORTRESS_DEFENSE_DAMAGE.attackerWin);
                    touchTerritoryState(st, now);
                    groupDamage = dmg.total; brokenDefenses.push(...dmg.broken);
                } else {
                    // Túmulo: um documento/publicação antigo não pode devolver esta base no sync.
                    markTerritoryLost(p, g.territoryId, now);
                    lostTerritories.push(territory?.name || g.territoryId);
                }
            } else if (g.kind === 'base') {
                const dmg = damageFortressDefenses(p.base.fortressDefenses, FORTRESS_DEFENSE_DAMAGE.attackerWin);
                for (const hit of dmg.damaged) touchDefense(p.base, hit.id, now);
                groupDamage = dmg.total; brokenDefenses.push(...dmg.broken);
            }
            defenseDamage += groupDamage;

            log.push({ at: g.at || Date.now(), who: g.who, win: true,
                outcome: campDestroyedNow ? 'camp_destroyed' : 'win',
                coins: take, claimedCoins: g.coins,
                auxId: auxLost, auxKept: auxWasKept, duplicate: !!g.duplicate,
                defenseDamage: groupDamage, territoryId: g.territoryId, kind: g.kind, team });
        } else if (g.outcome === 'loss') {
            fails++;
            log.push({ at: g.at, who: g.who, win: false, outcome: 'loss', coins: 0, auxId: null, territoryId: g.territoryId, kind: g.kind, team });
        } else {
            fails++;
            log.push({ at: g.at, who: g.who, win: false, outcome: 'fled', coins: 0, auxId: null, territoryId: g.territoryId, kind: g.kind, team });
        }
    }

    // artefatos levados: só os que estavam desprotegidos entram em auxLost (não voltam por drop antigo)
    const lost = loseAuxFromProfile(auxIds, p, { onlyLoose: true, at: now });
    const byAtDesc = (a, b) => (Number(b?.at) || 0) - (Number(a?.at) || 0);
    p.base.raidLog = [...log, ...(p.base.raidLog || [])].sort(byAtDesc).slice(0, 10);   // mais recente primeiro
    saveProfile(p);

    // Publica de novo o estado real da base (sem tocar em `claims`): outro invasor não
    // tenta roubar um item que já foi levado nem enfrenta defesa que já quebrou.
    const loc = getAuxLocations();
    try {
        await setDoc(ref, {
            v: BASE_SCHEMA,
            exposed: [...loc.loose], defenseAux: loc.defenseAux, vault: p.base.vault,
            fortressDefenses: (p.base.fortressDefenses || []).map(d => ({ ...d })),
            fortressDefense: (p.base.fortressDefenses || [])[0] || null,
            domination: buildMine().domination
        }, { merge: true });
    } catch (e) { console.warn('[bases] não consegui republicar a base', e); }
    notifyChange();
    return {
        coins, claimedCoins, auxIds: lost, auxKept,
        settled: settledGroups.length, wins, fails,
        lostTerritories, destroyedCamps, defenseDamage, brokenDefenses
    };
}

// Uma liquidação por vez na aba: o boot e o onSnapshot podem chamar juntos.
let settleInFlight = null;
export function settleMyBase() {
    if (settleInFlight) return settleInFlight;
    settleInFlight = settleMyBaseOnce().finally(() => { settleInFlight = null; });
    return settleInFlight;
}

// ---------- assinatura em tempo real (a Fortaleza usa para pegar invasões na hora) ----------
// Devolve uma função para cancelar a assinatura (a página cancela no beforeunload).
export function watchMyBase(onClaims) {
    const user = auth.currentUser;
    if (!user) return () => {};
    return onSnapshot(doc(db, COL, user.uid), (snap) => {
        if (snap.metadata?.hasPendingWrites) return;   // eco da própria escrita, não uma invasão nova
        const p = snap.data();
        if (!p) return;
        const claims = Array.isArray(p.claims) ? p.claims : [];
        if (claims.length > 0) onClaims(claims);
    }, (e) => console.warn('[bases] onSnapshot falhou', e));
}
