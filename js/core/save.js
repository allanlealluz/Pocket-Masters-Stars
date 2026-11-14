// Formato salvo:
// { v: 1, coins: 0, baseDone: false, aux: ["<id do auxiliar ganho>"],
//   training: [{ id, from, levels, winsLeft, cost }],
//   chars: { "<id>": { r: "normal", lv: 1, xp: 0, spent: { vida: 0, atq: 0, esq: 0, crit: 0 } } } }
//
// O localStorage é um CACHE da conta do jogador. Quem envia para o banco é o js/cloud.js,
// avisado pelo gancho abaixo a cada gravação.
import { rarityKey, maxLevel, xpToNext, freePoints, isCommon, STATS, atCap } from './progression.js';
import { rollChest } from './chests.js';
import { STARTER_AUX, WORLDS } from '../data/story-data.js';
import { TRAINER, trainingCost, maxLevels, trainingWins } from './trainer.js';

export const PROFILE_KEY = 'pocketProfile';
export const STORY_KEY = 'pocketStory';   // progresso das fases (usado por story.js)
export const EVENTS_KEY = 'pocketEvents'; // evento pendente / cooldown (usado por events.js; só neste aparelho)
export const START_COINS = 0;

// ----- gancho de sincronização (registrado pelo cloud.js) -----
let changeHook = null;
export const setChangeHook = (fn) => { changeHook = fn; };
export const notifyChange = () => { try { changeHook?.(); } catch (e) { console.warn('[save] gancho falhou', e); } try { baseSyncHook?.(); } catch (e) { console.warn('[save] gancho da base falhou', e); } };

// gancho separado para a Fortaleza pública (publicado em js/data/base-public.js)
let baseSyncHook = null;
export const setBaseSyncHook = (fn) => { baseSyncHook = fn; };

// ----- base da Fortaleza -----
// guards = ids das fichas escolhidas para defender (máx. 3, sem as em treino)
// exposed = ids de auxiliares em exposição (na base); os outros ficam escondidos
// vault = moedas guardadas no cofre (rendem 3%/dia; podem ser roubadas numa invasão)
const emptyBase = () => ({ guards: [], vault: 0, lastTick: 0, exposed: [], raidLog: [], raids: { won: 0, lost: 0, coinsLoot: 0 } });
const normalizeBase = (b) => ({
    guards: Array.isArray(b?.guards) ? [...new Set(b.guards.filter(x => typeof x === 'string' && x))].slice(0, 3) : [],
    exposed: Array.isArray(b?.exposed) ? [...new Set(b.exposed.filter(x => typeof x === 'string' && x))] : [],
    vault: Math.max(0, Math.floor(Number(b?.vault) || 0)),
    lastTick: Math.max(0, Math.floor(Number(b?.lastTick) || 0)),
    raidLog: Array.isArray(b?.raidLog) ? b.raidLog.slice(-10) : [],
    raids: {
        won: Math.max(0, Math.floor(Number(b?.raids?.won) || 0)),
        lost: Math.max(0, Math.floor(Number(b?.raids?.lost) || 0)),
        coinsLoot: Math.max(0, Math.floor(Number(b?.raids?.coinsLoot) || 0))
    }
});
export const GUARD_MAX = 3;

// moedas do cofre rendem 3% ao dia (mínimo 10) quando passam os dias fora da Fortaleza
export const BASE_INTEREST = 0.03;
const BASE_TICK_MS = 86400000;

const emptySpent = () => ({ vida: 0, atq: 0, esq: 0, crit: 0 });
const emptyProfile = () => ({ v: 1, coins: START_COINS, baseDone: false, chars: {}, aux: [], training: [], base: emptyBase() });

export function getProfile() {
    try {
        const d = JSON.parse(localStorage.getItem(PROFILE_KEY));
        if (d && d.v === 1 && d.chars) {
            if (!Array.isArray(d.aux)) d.aux = [];                 // perfis antigos não tinham aux
            if (!Array.isArray(d.training)) d.training = [];       // nem training
            d.base = normalizeBase(d.base);                       // nem Fortaleza
            return d;
        }
    } catch {}
    return emptyProfile();
}
function save(p) {
    try { localStorage.setItem(PROFILE_KEY, JSON.stringify(p)); }
    catch (e) { console.warn('[save] não consegui salvar o perfil', e); }
    notifyChange();
    return p;
}

export const owns = (id) => !!getProfile().chars[id];

// ----- coleção -----
// Devolve true se o personagem é novo, false se já era seu (repetido)
export function grantChar(char) {
    const p = getProfile();
    if (p.chars[char.id]) return false;
    p.chars[char.id] = { r: rarityKey(char.rarity), lv: 1, xp: 0, spent: emptySpent() };
    save(p);
    return true;
}

// Escolha inicial: exatamente 3 personagens comuns, uma única vez
export function chooseBase(chars) {
    const p = getProfile();
    if (p.baseDone) throw new Error('O time base já foi escolhido.');
    if (chars.length !== 3 || !chars.every(isCommon)) throw new Error('Escolha exatamente 3 personagens comuns.');
    chars.forEach(c => { p.chars[c.id] = { r: rarityKey(c.rarity), lv: 1, xp: 0, spent: emptySpent() }; });
    p.baseDone = true;
    return save(p);
}

// ----- auxiliares -----
// Os iniciais (STARTER_AUX) sempre são seus; os outros vêm dos chefes (story-data.js -> drops).
// Também conta os drops dos chefes que você JÁ venceu (lidos do progresso das fases),
// então quem zerou fases antes deste sistema existir recebe os auxiliares automaticamente.
function earnedFromProgress() {
    let prog = {};
    try { prog = JSON.parse(localStorage.getItem(STORY_KEY)) || {}; } catch {}
    const ids = [];
    WORLDS.forEach(w => w.bosses.forEach((b, a) => { if ((prog[w.id] || 0) >= (a + 1) * 5) ids.push(...(b.drops || [])); }));
    return ids;
}
export const ownedAuxIds = () => [...new Set([...STARTER_AUX, ...getProfile().aux, ...earnedFromProgress()])];
export const ownsAux = (id) => ownedAuxIds().includes(id);
// Devolve true se era novo, false se você já tinha
export function grantAux(id) {
    if (!id || ownsAux(id)) return false;
    const p = getProfile();
    p.aux.push(id);
    save(p);
    return true;
}

// ----- moedas -----
export function addCoins(n) {
    const p = getProfile();
    p.coins += Math.max(0, Math.floor(n));
    return save(p).coins;
}
export function spendCoins(n) {
    const p = getProfile();
    if (p.coins < n) return false;
    p.coins -= n;
    save(p);
    return true;
}

// Compra e abre um baú. Repetido devolve parte das moedas (dupRefund = fração do preço).
// Retorna { ok:false, reason:'coins' } ou { ok:true, char, isNew, refund }
export function buyChest(chest, catalog, dupRefund = 0.4, rand = Math.random) {
    if (!spendCoins(chest.price)) return { ok: false, reason: 'coins' };
    const char = rollChest(chest, catalog, rand);
    const isNew = grantChar(char);
    const refund = isNew ? 0 : Math.round(chest.price * dupRefund);
    if (refund) addCoins(refund);
    return { ok: true, char, isNew, refund };
}

// ----- XP e nível -----
// Dá o mesmo XP a cada id. Devolve a lista de quem subiu: [{ id, from, to }]
export function addXp(ids, amount) {
    const p = getProfile();
    const ups = [];
    ids.forEach(id => {
        const e = p.chars[id];
        if (!e) return;
        const max = maxLevel(e.r), from = e.lv;
        if (e.lv >= max) return;
        e.xp += amount;
        while (e.lv < max && e.xp >= xpToNext(e.lv)) { e.xp -= xpToNext(e.lv); e.lv++; }
        if (e.lv >= max) e.xp = 0;
        if (e.lv > from) ups.push({ id, from, to: e.lv });
    });
    save(p);
    return ups;
}

// ----- pontos -----
// char = ficha do catálogo (precisa dela para saber se esquiva/crítico já chegaram no teto de 75).
// Devolve false se não há ponto livre, se o atributo é inválido ou se ele já está no máximo.
export function spendPoint(id, stat, char) {
    if (!STATS.includes(stat)) return false;
    const p = getProfile(), e = p.chars[id];
    if (!e || freePoints(e) <= 0) return false;
    if (atCap(char, e, stat)) return false;
    e.spent[stat] = (e.spent[stat] || 0) + 1;
    save(p);
    return true;
}
export function resetPoints(id) {
    const p = getProfile(), e = p.chars[id];
    if (!e) return false;
    e.spent = emptySpent();
    save(p);
    return true;
}

// ----- treinador -----
// O personagem paga na hora, sai do time e só volta (com os níveis) quando as vitórias acabam e o jogador o busca.
export const trainingOf = (id) => getProfile().training.find(t => t.id === id) || null;
export const isTraining = (id) => !!trainingOf(id);

// Devolve { ok:true, cost } ou { ok:false, reason: 'owned' | 'busy' | 'slots' | 'team' | 'max' | 'coins' }
export function startTraining(id, levels) {
    const p = getProfile(), e = p.chars[id];
    if (!e) return { ok: false, reason: 'owned' };
    if (p.training.some(t => t.id === id)) return { ok: false, reason: 'busy' };
    if (p.training.length >= TRAINER.slots) return { ok: false, reason: 'slots' };
    if (Object.keys(p.chars).length - p.training.length - 1 < TRAINER.minTeam) return { ok: false, reason: 'team' };
    const n = Math.floor(levels);
    if (!(n >= 1) || n > maxLevels(e)) return { ok: false, reason: 'max' };
    const cost = trainingCost(e, n);
    if (p.coins < cost) return { ok: false, reason: 'coins' };
    p.coins -= cost;
    p.training.push({ id, from: e.lv, levels: n, winsLeft: trainingWins(n), cost });
    save(p);
    return { ok: true, cost };
}

// Chame a cada vitória no Modo História. Devolve os ids que terminaram o treino agora.
export function tickTraining() {
    const p = getProfile();
    if (!p.training.length) return [];
    const done = [];
    p.training.forEach(t => { if (t.winsLeft > 0 && --t.winsLeft === 0) done.push(t.id); });
    save(p);
    return done;
}

// Só funciona com o treino concluído. Devolve { id, from, to } ou null.
export function collectTraining(id) {
    const p = getProfile();
    const i = p.training.findIndex(t => t.id === id);
    if (i < 0 || p.training[i].winsLeft > 0) return null;
    const [t] = p.training.splice(i, 1);
    const e = p.chars[id];
    if (e) {
        const max = maxLevel(e.r);
        e.lv = Math.min(max, e.lv + t.levels);
        if (e.lv >= max) e.xp = 0;                 // o XP guardado continua, a não ser que chegue ao teto
    }
    save(p);
    return { id, from: t.from, to: e ? e.lv : t.from };
}

// Apaga tudo do Modo História (perfil + progresso das fases + eventos). Com conta logada, apaga na nuvem também.
export function resetAll() {
    try {
        localStorage.removeItem(PROFILE_KEY);
        localStorage.removeItem(STORY_KEY);
        localStorage.removeItem(EVENTS_KEY);
    } catch {}
    notifyChange();
}

// ---------- Fortaleza (base do jogador) ----------
// Rendimento: 3%/dia sobre o que estiver no cofre (mínimo de 10 por dia), calculado
// quando você abre a Fortaleza. Guardado aqui pode ser roubado numa invasão.
export const getBase = () => getProfile().base;
export const getVault = () => getProfile().base.vault;

export function vaultTick() {
    const p = getProfile(), b = p.base, now = Date.now();
    if (!b.lastTick) { b.lastTick = now; save(p); return { gained: 0, first: true }; }
    const days = Math.floor((now - b.lastTick) / BASE_TICK_MS);
    if (days <= 0 || b.vault <= 0) { b.lastTick = now; save(p); return { gained: 0 }; }
    const gained = Math.max(10, Math.floor(b.vault * BASE_INTEREST * days));
    b.vault += gained; b.lastTick = now; save(p);
    return { gained, days };
}

export function vaultDeposit(n) {
    n = Math.floor(Math.abs(Number(n) || 0));
    const p = getProfile(), b = p.base;
    if (n <= 0 || p.coins < n) return false;
    p.coins -= n; b.vault += n; save(p); return true;
}

export function vaultWithdraw(n) {
    n = Math.floor(Math.abs(Number(n) || 0));
    const p = getProfile(), b = p.base;
    if (n <= 0 || b.vault < n) return false;
    b.vault -= n; p.coins += n; save(p); return true;
}

export function toggleGuard(id) {
    const p = getProfile(), b = p.base;
    if (!p.chars[id] || p.training.some(t => t.id === id)) return b.guards;
    b.guards = b.guards.includes(id) ? b.guards.filter(x => x !== id)
        : b.guards.length < GUARD_MAX ? [...b.guards, id] : b.guards;
    save(p); return b.guards;
}

export function guardClear() {
    const p = getProfile(); p.base.guards = []; save(p); return p.base.guards;
}

export function toggleAuxExposed(id) {
    const p = getProfile(), b = p.base;
    if (!ownedAuxIds().includes(id)) return b.exposed;
    b.exposed = b.exposed.includes(id) ? b.exposed.filter(x => x !== id) : [...b.exposed, id];
    save(p); return b.exposed;
}

// raidLog: últimos ataques à sua base (máx. 10). Estrutura: { at, who, win, coins, auxId }
export function raidLogAdd(entry) {
    const p = getProfile(), b = p.base;
    b.raidLog = [{ ...entry, at: Date.now() }, ...b.raidLog].slice(0, 10);
    save(p); return b.raidLog;
}