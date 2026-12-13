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
import { dedupeRivalHolds } from '../core/domination.js';
import { getTerritory } from './domination-data.js';
import { FORTRESS_DEFENSE_DAMAGE } from './fortress-defenses.js';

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
        v: 1,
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
const slimClaimTeam = (team) => (Array.isArray(team) ? team : []).slice(0, 3).map(c => ({
    id: c?.id || null,
    name: c?.name || '???',
    level: Math.max(1, Math.floor(Number(c?.level ?? c?.lv ?? 1) || 1)),
    rarity: c?.rarity || 'normal',
    image: c?.image || '',
    role: c?.role || ''
})).filter(c => c.id || c.name !== '???');

export async function claimRaidOnVictim(victim, { coins, auxId, win = true, duplicate = false, attempted = false, territoryId = null, kind = 'base', capture = false, team = [] }) {
    if (!victim?.uid) return false;
    const user = auth.currentUser;
    const attackerName = (localStorage.getItem(KEY_NAME) || '').trim() || (user ? 'Invasor' : 'Sem conta');
    // Espelha as regras: nunca pedir mais do que o cofre real, nunca levar um
    // artefato protegido e nunca marcar captura fora de um território.
    const vault = Math.max(0, Math.floor(Number(victim.vault) || 0));
    const exposed = Array.isArray(victim.exposed) ? victim.exposed : [];
    const safeKind = kind === 'territory' ? 'territory' : 'base';
    const safeCoins = (!attempted && win) ? Math.min(Math.max(0, Math.floor(Number(coins) || 0)), vault, 5000) : 0;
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
                team: safeTeam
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
    const destroyedCamps = [];
    let wins = 0, fails = 0;

    // Ordena pela hora e COLAPSA "tentativa + vitória" do mesmo ataque em uma entrada só
    // (a claim fake de "cliquei em Atacar" some quando a pessoa ganha). Tentativas isoladas
    // só viram "fugiu" depois de uma janela grande; tentativas recentes ficam pendentes para
    // não registrar fuga enquanto a luta ainda está acontecendo.
    const PENDING_MS = 15 * 60 * 1000;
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
    const pendingClaims = [];
    const settledItems = [];
    for (const g of groups) {
        // dentro do grupo, se existir UMA claim de vitória, ela é a verdade
        const win = g.items.find(x => x.win === true);
        const loss = g.items.find(x => x.win === false && !x.attempted);
        const first = g.items[0] || {};
        const src = win || loss || first;
        const territoryId = src.territoryId || null;
        const kind = src.kind === 'territory' ? 'territory' : 'base';
        const team = slimClaimTeam(src.team || first.team || []);
        if (win) {
            wins++;
            const cCoins = Math.max(0, Math.floor(Number(win.coins) || 0));
            coins += cCoins;
            if (win.auxId) auxIds.push(win.auxId);
            // Ataque a vila/castelo: o dono perde o território. Se o alvo é o acampamento
            // (território com academia), ele só é destruído — a posse fica com o dono, mas a
            // região perde os soldados reforçados.
            let campDestroyedNow = false;
            if (kind === 'territory' && territoryId && p.domination?.territories?.[territoryId]) {
                const territory = getTerritory(p.domination.worldId, territoryId);
                if (territory?.facility === 'academy') {
                    p.domination.territories[territoryId].campDestroyed = true;
                    destroyedCamps.push(territory.name || territoryId);
                    campDestroyedNow = true;
                } else {
                    delete p.domination.territories[territoryId];
                    // Túmulo: um documento/publicação antigo não pode devolver esta base no sync.
                    p.domination.lostTerritories ??= {};
                    p.domination.lostTerritories[territoryId] = Date.now();
                    lostTerritories.push(territory?.name || territoryId);
                }
            } else if (kind === 'base') {
                for (const fd of (p.base.fortressDefenses || [])) fd.durability = Math.max(0, (fd.durability || 0) - (FORTRESS_DEFENSE_DAMAGE.loss || 30));
            }
            log.push({ at: win.at || Date.now(), who: win.attackerName || 'Invasor', win: true, outcome: campDestroyedNow ? 'camp_destroyed' : 'win', coins: cCoins, auxId: win.auxId || null, duplicate: !!win.duplicate, territoryId, kind, team });
            settledItems.push(...g.items);
        } else if (loss) {
            fails++;
            if (kind === 'territory' && territoryId && p.domination?.territories?.[territoryId]) {
                for (const fd of (p.domination.territories[territoryId].fortressDefenses || [])) fd.durability = Math.max(0, (fd.durability || 0) - (FORTRESS_DEFENSE_DAMAGE.win || 8));
            } else if (kind === 'base') {
                for (const fd of (p.base.fortressDefenses || [])) fd.durability = Math.max(0, (fd.durability || 0) - (FORTRESS_DEFENSE_DAMAGE.win || 8));
            }
            log.push({ at: loss.at || g.at, who: loss.attackerName || g.who, win: false, outcome: 'loss', coins: 0, auxId: null, territoryId, kind, team });
            settledItems.push(...g.items);
        } else {
            // Apenas tentativa (clicou em atacar, mas não chegou resultado): espera antes de marcar fuga.
            if (Date.now() - (g.at || 0) < PENDING_MS) {
                pendingClaims.push(...g.items);
            } else {
                fails++;
                log.push({ at: g.at, who: g.who, win: false, outcome: 'fled', coins: 0, auxId: null, territoryId, kind, team });
                settledItems.push(...g.items);
            }
        }
    }
    if (!settledItems.length) return null;
    const taken = Math.min(p.base.vault, coins);
    p.base.vault -= taken;
    const byAtDesc = (a, b) => (Number(b?.at) || 0) - (Number(a?.at) || 0);
    p.base.raidLog = [...log, ...(p.base.raidLog || [])].sort(byAtDesc).slice(0, 10);   // mais recente primeiro
    // artefatos levados: saem da mochila/cofre/desprotegidos e entram em auxLost (não voltam por drop antigo)
    const lost = loseAuxFromProfile(auxIds, p);
    saveProfile(p);
    // publica de novo a lista de desprotegidos (senão outro invasor tentaria roubar um item que já foi levado)
    const loc = getAuxLocations();
    try { await setDoc(ref, { claims: pendingClaims, exposed: [...loc.loose], defenseAux: loc.defenseAux, fortressDefenses: (p.base.fortressDefenses || []).map(d => ({ ...d })), fortressDefense: (p.base.fortressDefenses || [])[0] || null, domination: buildMine().domination }, { merge: true }); }
    catch (e) { console.warn('[bases] não consegui limpar as claims', e); }
    notifyChange();
    return { coins: taken, auxIds: lost, settled: settledItems.length, wins, fails, lostTerritories, destroyedCamps };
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
