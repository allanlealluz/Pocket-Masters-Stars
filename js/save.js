// Formato salvo:
// { v: 1, coins: 0, baseDone: false, aux: ["<id do auxiliar ganho>"],
//   chars: { "<id>": { r: "normal", lv: 1, xp: 0, spent: { vida: 0, atq: 0, esq: 0, crit: 0 } } } }
//
// O localStorage é um CACHE da conta do jogador. Quem envia para o banco é o js/cloud.js,
// avisado pelo gancho abaixo a cada gravação.
import { rarityKey, maxLevel, xpToNext, freePoints, isCommon, STATS } from './progression.js';
import { rollChest } from './chests.js';
import { STARTER_AUX, WORLDS } from './story-data.js';

export const PROFILE_KEY = 'pocketProfile';
export const STORY_KEY = 'pocketStory';   // progresso das fases (usado por story.js)
export const EVENTS_KEY = 'pocketEvents'; // evento pendente / cooldown (usado por events.js; só neste aparelho)
export const START_COINS = 0;

// ----- gancho de sincronização (registrado pelo cloud.js) -----
let changeHook = null;
export const setChangeHook = (fn) => { changeHook = fn; };
export const notifyChange = () => { try { changeHook?.(); } catch (e) { console.warn('[save] gancho falhou', e); } };

const emptySpent = () => ({ vida: 0, atq: 0, esq: 0, crit: 0 });
const emptyProfile = () => ({ v: 1, coins: START_COINS, baseDone: false, chars: {}, aux: [] });

export function getProfile() {
    try {
        const d = JSON.parse(localStorage.getItem(PROFILE_KEY));
        if (d && d.v === 1 && d.chars) { if (!Array.isArray(d.aux)) d.aux = []; return d; }   // perfis antigos não tinham aux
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
export function spendPoint(id, stat) {
    if (!STATS.includes(stat)) return false;
    const p = getProfile(), e = p.chars[id];
    if (!e || freePoints(e) <= 0) return false;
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

// Apaga tudo do Modo História (perfil + progresso das fases + eventos). Com conta logada, apaga na nuvem também.
export function resetAll() {
    try {
        localStorage.removeItem(PROFILE_KEY);
        localStorage.removeItem(STORY_KEY);
        localStorage.removeItem(EVENTS_KEY);
    } catch {}
    notifyChange();
}