// js/data/base-public.js — a Fortaleza pública: o doc "bases/{uid}" no Firestore.
//
// Estratégia (cliente confiável):
//   • Cada jogador publica o próprio doc aqui (nome, guardiões, itens expostos, cofre, troféus).
//   • Você ATACA a base de qualquer um — a lista mais recente ou por nome.
//   • Na vitória OU na derrota, o atacante escreve uma CLAIM no doc da vítima:
//       vitória → { coins: parte do cofre, auxId } (a vítima debita ao abrir a Fortaleza);
//       derrota → { coins: 0 } (só deixa o rastro de que alguém tentou, sem loot).
//     O atacante ainda NÃO debita da vítima — o cliente dela, ao abrir a Fortaleza, DEBITA a própria conta
//     conforme as claims acumuladas (e registra em Invasões as duas coisas: perdidas e vencidas).
//
// As regras do Firestore precisam permitir: ler; criar/editar o próprio doc (com merge); acrescentar UMA claim
// ao doc de outra pessoa (arrayUnion). Ver docs/firestore-bases.md — precisa ser aplicado manualmente.
import { collection, getDocs, getDoc, setDoc, doc, arrayUnion, serverTimestamp, query, where, orderBy, limit, onSnapshot } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { db, auth } from './firebase.js';
import { getProfile, setBaseSyncHook, notifyChange, getAuxLocations, loseAuxFromProfile, saveProfile } from '../core/save.js';
import { getTerritory } from './domination-data.js';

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
        holds.push({
            id,
            garrison: (st.garrison || []).map(cid => publicFighter(cid, p.chars[cid])).filter(Boolean)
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
        v: 1,
        uid: null,                                // preenchido na hora de gravar
        username,
        usernameLower: username.toLowerCase(),
        guards,
        exposed: [...loc.loose],                  // desprotegidos: podem defender e ser roubados
        defenseAux: loc.defenseAux,               // null = a IA sorteia um desprotegido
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
export function scheduleSync() {                  // evita uma escrita por clique a cada render
    pending = true;
    clearTimeout(timer);
    timer = setTimeout(() => {
        if (!pending) return;
        pending = false;
        syncMyBase();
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

// Lista jogadores que já dominaram territórios em um mundo (para visualizar rivais e atacar a fortaleza/base no mundo).
export async function listDominationRivals(worldId, n = 20) {
    if (!worldId) return [];
    try {
        const snap = await getDocs(query(collection(db, COL), orderBy('updatedAt', 'desc'), limit(50)));
        const me = auth.currentUser?.uid;
        return snap.docs
            .map(d => d.data())
            .filter(d => d && d.uid && d.uid !== me
                && d.domination?.worldId === worldId
                && (Array.isArray(d.domination?.conquered) ? d.domination.conquered.length > 0 : !!d.domination?.hasFortress))
            .slice(0, n);
    } catch (e) { console.warn('[bases] lista de rivais da dominação falhou', e); return []; }
}

// ---------- fatura: o cliente DO INVASOR assina a doc da vítima ----------
// A claim pode ser 1) vitória (com loot) ou 2) tentativa/perda (0 moedas, "rebatida").
// A flag "attempted: true" marca que a claim foi escrita na hora do clique em Atacar
// (antes do combate) — a vítima colapsa {attempt, win} do mesmo ataque numa única entrada.
export async function claimRaidOnVictim(victim, { coins, auxId, win = true, duplicate = false, attempted = false, territoryId = null, kind = 'base', capture = false }) {
    if (!victim?.uid) return false;
    const user = auth.currentUser;
    const attackerName = (localStorage.getItem(KEY_NAME) || '').trim() || (user ? 'Invasor' : 'Sem conta');
    try {
        await setDoc(doc(db, COL, victim.uid), {
            claims: arrayUnion({
                at: Date.now(), attackerUid: user?.uid || null, attackerName,
                coins: Math.floor(coins || 0), auxId: auxId || null,
                win: !!win, duplicate: !!duplicate, attempted: !!attempted,
                // Ataque a território: identifica qual vila/castelo e pede a perda para o dono.
                territoryId: territoryId || null, kind: kind === 'territory' ? 'territory' : 'base', capture: !!capture
            })
        }, { merge: true });
        return true;
    } catch (e) { console.warn('[bases] fatura não registrada na base da vítima', e); return false; }
}

// ---------- cashout: o cliente DA VÍTIMA debita a própria conta ----------
// Devolve { coins, auxIds, settled } quando havia claims para processar, ou null.
export async function settleMyBase() {
    const user = auth.currentUser;
    if (!user) return null;
    const ref = doc(db, COL, user.uid);
    let snap;
    try { snap = await getDoc(ref); } catch (e) { console.warn('[bases] não consegui ler o próprio doc', e); return null; }
    if (!snap.exists()) return null;
    const data = snap.data();
    const claims = Array.isArray(data.claims) ? data.claims : [];
    if (!claims.length) return null;

    const p = getProfile();
    let coins = 0; const auxIds = []; const log = [];
    const lostTerritories = [];
    let wins = 0, fails = 0;

    // Ordena pela hora e COLAPSA "tentativa + vitória" do mesmo ataque em uma entrada só
    // (a claim fake de "cliquei em Atacar" some quando a pessoa ganha). Tentativas isoladas
    // (ou lutas perdidas/travadas) ficam como "rebatida".
    const ordered = [...claims].sort((a, b) => (a.at || 0) - (b.at || 0));
    const groups = [];
    for (const c of ordered) {
        const last = groups[groups.length - 1];
        if (last && last.attackerUid === (c.attackerUid || '') && (c.at || 0) - (last.at || 0) < 5 * 60 * 1000) {
            last.items.push(c);                     // mesmo ataque, mesmo invasor (claim de clique + claim de resultado)
            last.at = c.at || Date.now();           // desliza a janela para agrupar clique → fim da luta numa sessão só
        } else {
            groups.push({ attackerUid: c.attackerUid || '', at: c.at || Date.now(), who: c.attackerName || 'Invasor', items: [c] });
        }
    }
    for (const g of groups) {
        // dentro do grupo, se existir UMA claim de vitória, ela é a verdade
        const win = g.items.find(x => x.win !== false);
        const first = g.items[0] || {};
        const territoryId = (win || first).territoryId || null;
        const kind = (win || first).kind === 'territory' ? 'territory' : 'base';
        if (win) {
            wins++;
            const cCoins = Math.max(0, Math.floor(Number(win.coins) || 0));
            coins += cCoins;
            if (win.auxId) auxIds.push(win.auxId);
            // Ataque a vila/castelo: o dono perde o território (e a guarnição volta a ficar livre).
            if (kind === 'territory' && territoryId && p.domination?.territories?.[territoryId]) {
                delete p.domination.territories[territoryId];
                lostTerritories.push(getTerritory(p.domination.worldId, territoryId)?.name || territoryId);
            }
            log.push({ at: win.at || Date.now(), who: win.attackerName || 'Invasor', win: true, coins: cCoins, auxId: win.auxId || null, duplicate: !!win.duplicate, territoryId, kind });
        } else {
            fails++;
            log.push({ at: g.at, who: g.who, win: false, coins: 0, auxId: null, territoryId, kind });
        }
    }
    const taken = Math.min(p.base.vault, coins);
    p.base.vault -= taken;
    p.base.raidLog = [...log.reverse(), ...(p.base.raidLog || [])].slice(0, 10);   // mais recente primeiro (manter as 10 novas)
    // artefatos levados: saem da mochila/cofre/desprotegidos e entram em auxLost (não voltam por drop antigo)
    const lost = loseAuxFromProfile(auxIds, p);
    saveProfile(p);
    // publica de novo a lista de desprotegidos (senão outro invasor tentaria roubar um item que já foi levado)
    const loc = getAuxLocations();
    try { await setDoc(ref, { claims: [], exposed: [...loc.loose], defenseAux: loc.defenseAux }, { merge: true }); }
    catch (e) { console.warn('[bases] não consegui limpar as claims', e); }
    notifyChange();
    return { coins: taken, auxIds: lost, settled: claims.length, wins, fails, lostTerritories };
}

// ---------- assinatura em tempo real (a Fortaleza usa para pegar invasões na hora) ----------
// Devolve uma função para cancelar a assinatura (a página cancela no beforeunload).
export function watchMyBase(onClaims) {
    const user = auth.currentUser;
    if (!user) return () => {};
    return onSnapshot(doc(db, COL, user.uid), (snap) => {
        const p = snap.data();
        if (!p) return;
        const claims = Array.isArray(p.claims) ? p.claims : [];
        if (claims.length > 0) onClaims(claims);
    }, (e) => console.warn('[bases] onSnapshot falhou', e));
}
