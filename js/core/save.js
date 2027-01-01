// Formato salvo:
// { v: 1, coins: 0, dimensionalCrystals: 0, baseDone: false, aux: ["<id do auxiliar ganho>"],
//   training: [{ id, from, levels, winsLeft, cost }],
//   chars: { "<id>": { r: "normal", lv: 1, xp: 0, spent: { vida: 0, atq: 0, esq: 0, crit: 0 } } } }
//
// O localStorage é um CACHE da conta do jogador. Quem envia para o banco é o js/cloud.js,
// avisado pelo gancho abaixo a cada gravação.
import { rarityKey, maxLevel, xpToNext, freePoints, isCommon, STATS, atCap } from './progression.js';
import { rollChest } from './chests.js';
import { podeObter, personagensPor } from './acquisition.js';
import { STARTER_AUX, WORLDS } from '../data/story-data.js';
import { TRAINER, trainingCost, maxLevels, trainingWins } from './trainer.js';
import { AWAKENINGS, AWAKENING, awakePool, awakePrice, isAwakenable, maxLevelFor } from './awaken.js';
import { emptyElementalCrystals, normalizeElementalCrystals } from './elements.js';
import { normalizeGraves, bury as addGrave, isBuried as hasGrave } from './graves.js';

export const PROFILE_KEY = 'pocketProfile';
export const STORY_KEY = 'pocketStory';   // progresso das fases (usado por story.js)
export const EVENTS_KEY = 'pocketEvents'; // evento pendente / cooldown (usado por events.js; só neste aparelho)
export const START_COINS = 0;
// Moeda exclusiva dos eventos sazonais. Não se converte em moedas nem em poeira estelar.
export const DIMENSIONAL_CRYSTAL = { key: 'dimensionalCrystals', name: 'Cristal Dimensional', icon: '💎' };

// ----- gancho de sincronização (registrado pelo cloud.js) -----
let changeHook = null;
// Alterações de progresso (nível, treino, despertar) não podem esperar o debounce da nuvem:
// se a aba fechar logo depois do clique, o envio precisa começar na hora.
export const URGENT_SYNC = { urgent: true };
export const setChangeHook = (fn) => { changeHook = fn; };
export const notifyChange = (opts) => { try { changeHook?.(opts); } catch (e) { console.warn('[save] gancho falhou', e); } try { baseSyncHook?.(opts); } catch (e) { console.warn('[save] gancho da base falhou', e); } };

// gancho separado para a Fortaleza pública (publicado em js/data/base-public.js)
let baseSyncHook = null;
export const setBaseSyncHook = (fn) => { baseSyncHook = fn; };

// ----- base da Fortaleza -----
// guards     = ids das fichas escolhidas para defender (máx. 3, sem as em treino)
// carry      = artefatos COM VOCÊ (máx. 4): os únicos que podem ser levados para lutas
// vaultAux   = artefatos no COFRE de artefatos (máx. 4): seguros, mas inertes (não lutam nem defendem)
// defenseAux = id de um artefato DESPROTEGIDO usado pela defesa; null = a IA sorteia um
// auxLost    = artefatos perdidos em invasões: não voltam sozinhos (vencer o chefe de novo recupera)
// exposed    = campo do modelo antigo; hoje é só usado para migrar e fica sempre vazio
// vault      = moedas guardadas no cofre (rendem 20%/dia; podem ser roubadas numa invasão)
export const CARRY_MAX = 4;
export const VAULT_AUX_MAX = 4;
export const GUARD_MAX = 3;
export const FORTRESS_DEFENSE_MAX = 2;

const strList = (v) => (Array.isArray(v) ? [...new Set(v.filter(x => typeof x === 'string' && x))] : []);
const normalizeFortressDefense = (d) => {
    if (!d || typeof d !== 'object' || typeof d.id !== 'string' || !d.id) return null;
    const maxDurability = Math.max(1, Math.floor(Number(d.maxDurability) || 100));
    const durability = Math.max(0, Math.min(maxDurability, Math.floor(Number(d.durability) ?? maxDurability)));
    return { id: d.id, durability, maxDurability };
};
const normalizeFortressDefenses = (b) => {
    if (Array.isArray(b?.fortressDefenses)) {
        return b.fortressDefenses.map(normalizeFortressDefense).filter(Boolean).slice(0, 2);
    }
    const legacy = normalizeFortressDefense(b?.fortressDefense);
    return legacy ? [legacy] : [];
};
const normalizeStampMap = (raw) => {
    const out = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    for (const [k, v] of Object.entries(raw)) {
        const at = Math.max(0, Math.floor(Number(v) || 0));
        if (k && at) out[String(k)] = at;
    }
    return out;
};
const stampNow = (at) => {
    const n = Math.floor(Number(at));
    return Number.isFinite(n) && n > 0 ? n : Date.now();
};
const emptyBase = () => ({
    guards: [], vault: 0, lastTick: 0, vaultAt: 0,
    carry: [], vaultAux: [], defenseAux: null, auxLost: [], exposed: [], auxSeeded: false,
    fortressDefenses: [], defenseAt: {},
    raidLog: [], raids: { won: 0, lost: 0, coinsLoot: 0 },
    lastNpcRaidAt: 0, pendingNpcRaid: null, lastCatchup: null
});
// Marca quando o cofre mudou (maior horário vence no merge) e quando cada defesa estrutural
// mudou — inclusive a remoção, que fica como lápide em defenseAt[id].
export function touchVault(b, at = Date.now()) {
    if (!b || typeof b !== 'object') return 0;
    const when = stampNow(at);
    b.vaultAt = Math.max(Math.max(0, Math.floor(Number(b.vaultAt) || 0)), when);
    return b.vaultAt;
}
export function touchDefense(b, id, at = Date.now()) {
    if (!b || typeof b !== 'object' || !id) return 0;
    const when = stampNow(at);
    const map = b.defenseAt && typeof b.defenseAt === 'object' && !Array.isArray(b.defenseAt) ? { ...b.defenseAt } : {};
    const key = String(id);
    map[key] = Math.max(Math.max(0, Math.floor(Number(map[key]) || 0)), when);
    b.defenseAt = map;
    return map[key];
}
const normalizeBase = (b) => ({
    guards: strList(b?.guards).slice(0, GUARD_MAX),
    vault: Math.max(0, Math.floor(Number(b?.vault) || 0)),
    lastTick: Math.max(0, Math.floor(Number(b?.lastTick) || 0)),
    vaultAt: Math.max(0, Math.floor(Number(b?.vaultAt) || 0)),
    carry: strList(b?.carry).slice(0, CARRY_MAX),
    vaultAux: strList(b?.vaultAux).slice(0, VAULT_AUX_MAX),
    defenseAux: typeof b?.defenseAux === 'string' && b.defenseAux ? b.defenseAux : null,
    auxLost: strList(b?.auxLost),
    exposed: strList(b?.exposed),                 // legado: a migração consome e esvazia
    auxSeeded: !!b?.auxSeeded,
    fortressDefenses: normalizeFortressDefenses(b),
    defenseAt: normalizeStampMap(b?.defenseAt),
    raidLog: Array.isArray(b?.raidLog) ? b.raidLog.slice(0, 10) : [],
    raids: {
        won: Math.max(0, Math.floor(Number(b?.raids?.won) || 0)),
        lost: Math.max(0, Math.floor(Number(b?.raids?.lost) || 0)),
        coinsLoot: Math.max(0, Math.floor(Number(b?.raids?.coinsLoot) || 0))
    },
    lastNpcRaidAt: Math.max(0, Math.floor(Number(b?.lastNpcRaidAt) || 0)),
    pendingNpcRaid: (b?.pendingNpcRaid && typeof b.pendingNpcRaid === 'object') ? b.pendingNpcRaid : null,
    // Resumo de invasões NPC simuladas em lote (catch-up offline): consumido por um aviso único.
    lastCatchup: (() => {
        const c = b?.lastCatchup;
        if (!c || typeof c !== 'object') return null;
        const at = Math.max(0, Math.floor(Number(c.at) || 0));
        if (!at) return null;
        return {
            at,
            raids: Math.max(0, Math.floor(Number(c.raids) || 0)),
            coins: Math.max(0, Math.floor(Number(c.coins) || 0)),
            damage: Math.max(0, Math.floor(Number(c.damage) || 0))
        };
    })()
});

// moedas do cofre rendem 20% ao dia (mínimo 10) quando passam os dias fora da Fortaleza
export const BASE_INTEREST = 0.20;
const BASE_TICK_MS = 86400000;

const todayKey = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

const emptyDomination = () => null;
const normalizeDomination = (d) => {
    if (!d || typeof d !== 'object' || !d.worldId) return null;
    const territories = (d.territories && typeof d.territories === 'object') ? d.territories : {};
    const lostTerritories = {};
    for (const [id, at] of Object.entries((d.lostTerritories && typeof d.lostTerritories === 'object') ? d.lostTerritories : {})) {
        const when = Math.max(0, Math.floor(Number(at) || 0));
        if (when) lostTerritories[String(id)] = when;
    }
    const normT = {};
    for (const [id, t] of Object.entries(territories)) {
        if (!t || typeof t !== 'object') continue;
        normT[id] = {
            conquered: !!t.conquered,
            conqueredAt: Math.max(0, Number(t.conqueredAt) || 0),
            garrison: strList(t.garrison),
            // Nível do centro de treino/academia da base (0..3). Gera soldados mais fortes
            // para a defesa automática, sem precisar usar personagens do jogador como protetores.
            trainingLevel: Math.max(0, Math.min(3, Math.floor(Number(t.trainingLevel) || 0))),
            // Acampamento destruído: o território continua seu, mas a academia não defende a região.
            campDestroyed: !!t.campDestroyed,
            lastCollect: Math.max(0, Number(t.lastCollect) || 0),
            stateAt: Math.max(0, Number(t.stateAt) || 0),
            fortressDefenses: normalizeFortressDefenses(t),
        };
    }
    // Emboscada pendente: luta extra gerada ao conquistar uma base. Precisa sobreviver
    // a normalize (o perfil passa por aqui em toda leitura) para poder ser enfrentada depois.
    let pendingAmbush = null;
    if (d.pendingAmbush && typeof d.pendingAmbush === 'object') {
        const a = d.pendingAmbush;
        if (a.territoryId && normT[a.territoryId]?.conquered) {
            pendingAmbush = {
                territoryId: String(a.territoryId),
                regionId: typeof a.regionId === 'string' ? a.regionId : null,
                name: String(a.name || ''),
                chance: Math.max(0, Math.min(1, Number(a.chance) || 0)),
                difficulty: Math.max(1, Math.min(5, Number(a.difficulty) || 1)),
                rewardCoins: Math.max(0, Math.floor(Number(a.rewardCoins) || 0)),
                penaltyCoins: Math.max(0, Math.floor(Number(a.penaltyCoins) || 0)),
                attackerName: typeof a.attackerName === 'string' ? a.attackerName : '',
                attackerKind: a.attackerKind === 'rival' ? 'rival' : 'npc',
                createdAt: Math.max(0, Number(a.createdAt) || Date.now()),
            };
        }
    }
    return {
        worldId: String(d.worldId),
        startedAt: Math.max(0, Number(d.startedAt) || Date.now()),
        territories: normT,
        lostTerritories,
        protectionUntil: Math.max(0, Number(d.protectionUntil) || 0),
        protectedWorldId: typeof d.protectedWorldId === 'string' ? d.protectedWorldId : String(d.worldId),
        pendingAmbush,
        ambushesWon: Math.max(0, Math.floor(Number(d.ambushesWon) || 0)),
        ambushesLost: Math.max(0, Math.floor(Number(d.ambushesLost) || 0)),
    };
};

// Abismo: só o RECORDE e o histórico de saques vivem no perfil. O HP/energia da run atual fica
// na batalha em memória (efeitos vivos não sobrevivem bem à serialização); `paidRuns` garante
// que sacar a mesma run duas vezes não paga duas vezes.
const emptyAbismo = () => ({ best: 0, runs: 0, lastLevel: 0, lastCoins: 0, lastXp: 0, lastDust: 0, lastReason: null, lastAt: 0, paidRuns: [] });
const normalizeAbismo = (a) => {
    const paid = Array.isArray(a?.paidRuns) ? [...new Set(a.paidRuns.filter(x => typeof x === 'string' && x))].slice(-20) : [];
    return {
        best: Math.max(0, Math.floor(Number(a?.best) || 0)),
        runs: Math.max(0, Math.floor(Number(a?.runs) || 0)),
        lastLevel: Math.max(0, Math.floor(Number(a?.lastLevel) || 0)),
        lastCoins: Math.max(0, Math.floor(Number(a?.lastCoins) || 0)),
        lastXp: Math.max(0, Math.floor(Number(a?.lastXp) || 0)),
        lastDust: Math.max(0, Math.floor(Number(a?.lastDust) || 0)),
        lastReason: typeof a?.lastReason === 'string' ? a.lastReason : null,
        lastAt: Math.max(0, Number(a?.lastAt) || 0),
        paidRuns: paid
    };
};

const emptySpent = () => ({ vida: 0, atq: 0, esq: 0, crit: 0 });
const emptyProfile = () => ({ v: 1, coins: START_COINS, baseDone: false, chars: {}, aux: [], training: [],
    base: emptyBase(),
    stardust: 0,                       // poeira estelar: ganha 1 por personagem repetido vindo de baú/prêmio
    dimensionalCrystals: 0,            // Cristal Dimensional: exclusivo dos eventos sazonais
    elementalCrystals: emptyElementalCrystals(), // cristais por elemento (Transcendência)
    transcendence: {},                 // { [charId]: { unlocked: ['t1', ...] } }
    skins: [],                          // ids de skins que você comprou
    activeSkins: {},                    // { "<charId>": "<skinId>" } — skin ativa por personagem
    missions: null,                     // missões diárias: { date, list: [...] }
    domination: emptyDomination(),      // dominação ativa (1 por vez): { worldId, startedAt, territories: {...} }
    dominationEndedAt: 0,               // quando a run foi abandonada/trocada (túmulo para o sync não reviver)
    abismo: emptyAbismo(),              // recorde/saques do modo infinito (run atual vive na sessão)
    raidFatigue: {},                    // { [charId]: 'YYYY-MM-DD' } — cansado para raids/Coliseu até o dia seguinte
    graves: {}                          // lápides do sync: { "tipo:id": horário } — perda/destruição nunca ressuscita
});

// Normaliza skins/poeira de perfis antigos (antes desse sistema existir).
function normalizeSkins(d) {
    d.stardust = Math.max(0, Math.floor(Number(d.stardust) || 0));
    d.dimensionalCrystals = Math.max(0, Math.floor(Number(d.dimensionalCrystals) || 0));
    // Junta as chaves antigas/acentuadas ("Água", "Raio") nas canônicas sem perder quantidade.
    d.elementalCrystals = normalizeElementalCrystals(d.elementalCrystals);
    if (!d.transcendence || typeof d.transcendence !== 'object' || Array.isArray(d.transcendence)) d.transcendence = {};
    d.skins = Array.isArray(d.skins) ? [...new Set(d.skins.filter(x => typeof x === 'string' && x.trim()))] : [];
    const owned = new Set(d.skins);
    d.activeSkins = (d.activeSkins && typeof d.activeSkins === 'object' && !Array.isArray(d.activeSkins))
        ? Object.fromEntries(Object.entries(d.activeSkins).filter(([k, v]) => k && typeof v === 'string' && owned.has(v)))
        : {};
}

// Ajusta o perfil para o modelo atual de artefatos:
//   1) migra o modelo antigo (exposed/protegido) uma única vez;
//   2) mantém mochila/cofre coerentes (sem ids repetidos ou que não são seus).
function prepareProfile(p) {
    p.base = normalizeBase(p.base);
    normalizeSkins(p);
    if (p.missions === undefined) p.missions = null;
    p.domination = normalizeDomination(p.domination);
    p.dominationEndedAt = Math.max(0, Number(p.dominationEndedAt) || 0);
    p.abismo = normalizeAbismo(p.abismo);
    p.raidFatigue = (p.raidFatigue && typeof p.raidFatigue === 'object' && !Array.isArray(p.raidFatigue)) ? { ...p.raidFatigue } : {};
    p.graves = normalizeGraves(p.graves);
    // Marca as fichas possuídas: applyProgress usa isto para aplicar Transcendência só ao time do jogador.
    for (const e of Object.values(p.chars || {})) if (e && typeof e === 'object') e._owned = true;
    if (!p.base.auxSeeded) seedAuxPlacement(p);
    cleanAuxPlacement(p);
    return p;
}

export function getProfile() {
    try {
        const d = JSON.parse(localStorage.getItem(PROFILE_KEY));
        if (d && d.v === 1 && d.chars) {
            if (!Array.isArray(d.aux)) d.aux = [];                 // perfis antigos não tinham aux
            if (!Array.isArray(d.training)) d.training = [];       // nem training
            return prepareProfile(d);                              // nem Fortaleza
        }
    } catch {}
    return prepareProfile(emptyProfile());
}
function persistRaw(p) {
    try { localStorage.setItem(PROFILE_KEY, JSON.stringify(p)); } catch {}
}
function save(p, opts) {
    try { localStorage.setItem(PROFILE_KEY, JSON.stringify(p)); }
    catch (e) { console.warn('[save] não consegui salvar o perfil', e); }
    notifyChange(opts);
    return p;
}
// Salva um perfil já montado (quem mexeu em várias partes de uma vez). Não relê o localStorage.
export const saveProfile = (p, opts) => save(p, opts);

// Lápides do perfil: registram perda, consumo ou destruição (ex.: mundo/variante de Incursões)
// para o sync nunca ressuscitar aquilo num cache antigo. O horário nunca volta atrás.
export function bury(kind, id, at) {
    const p = getProfile();
    addGrave(p, kind, id, at);
    save(p, URGENT_SYNC);
    return p;
}
export const isBuried = (kind, id, at = 0) => hasGrave(getProfile(), kind, id, at);


export const owns = (id) => !!getProfile().chars[id];

export const ownsChar = owns;

// ----- dominação e fadiga -----
export function getDomination() { return getProfile().domination; }
export function isGarrisoned(id) {
    const d = getProfile().domination; if (!d?.territories) return false;
    return Object.values(d.territories).some(t => (t?.garrison || []).includes(id));
}
export function garrisonedIn(id) {
    const d = getProfile().domination; if (!d?.territories) return null;
    for (const [tid, t] of Object.entries(d.territories)) if ((t?.garrison || []).includes(id)) return tid;
    return null;
}
export function isRaidFatigued(id) {
    const p = getProfile();
    return (p.raidFatigue?.[id] || null) === todayKey();
}
export function setRaidFatigued(ids) {
    const list = (Array.isArray(ids) ? ids : [ids]).filter(Boolean);
    if (!list.length) return;
    const p = getProfile();
    const day = todayKey();
    p.raidFatigue ??= {};
    for (const id of list) p.raidFatigue[id] = day;
    // limpa marcações antigas
    for (const [cid, d] of Object.entries(p.raidFatigue)) if (d !== day) delete p.raidFatigue[cid];
    save(p);
}
export const raidFatigueDay = () => todayKey();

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
    if (chars.length !== 3 || !chars.every(isCommon) || !chars.every(c => podeObter(c, 'base')))
        throw new Error('Escolha exatamente 3 personagens comuns disponíveis como time inicial.');
    chars.forEach(c => { p.chars[c.id] = { r: rarityKey(c.rarity), lv: 1, xp: 0, spent: emptySpent() }; });
    p.baseDone = true;
    return save(p);
}

// ----- artefatos -----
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

// A conta é dona de todos os artefatos ganhos, MENOS os que foram roubados (auxLost).
// Onde cada um está: mochila (carry, usável), cofre de artefatos (vaultAux, seguro e inerte)
// ou desprotegido (o que sobra: pode defender a base e pode ser roubado).
function ownedFrom(p) {
    const lost = new Set(p.base?.auxLost || []);
    return [...new Set([...STARTER_AUX, ...(p.aux || []), ...earnedFromProgress()])].filter(id => !lost.has(id));
}

// Migração única do modelo antigo: "protegidos" viram mochila (até 4) e cofre (até 4);
// o que estava "exposto" continua vulnerável. Daí em diante, o que sobra é desprotegido.
function seedAuxPlacement(p) {
    const b = p.base, owned = ownedFrom(p);
    const legacyExposed = new Set(b.exposed || []);
    const placed = new Set([...b.carry, ...b.vaultAux]);
    for (const id of owned) {
        if (placed.has(id) || legacyExposed.has(id)) continue;
        if (b.carry.length < CARRY_MAX) { b.carry.push(id); placed.add(id); }
        else if (b.vaultAux.length < VAULT_AUX_MAX) { b.vaultAux.push(id); placed.add(id); }
    }
    b.exposed = [];                      // desprotegido agora é derivado: owned - mochila - cofre
    b.auxSeeded = true;
    persistRaw(p);
}

// Mantém as três listas coerentes sem "encher" a mochila de novo: só tira o que não é seu,
// o que está repetido e o que passou do limite (o excedente volta a ficar desprotegido).
function cleanAuxPlacement(p) {
    const b = p.base, owned = new Set(ownedFrom(p));
    b.carry = [...new Set(b.carry)].filter(id => owned.has(id)).slice(0, CARRY_MAX);
    const inCarry = new Set(b.carry);
    b.vaultAux = [...new Set(b.vaultAux)].filter(id => owned.has(id) && !inCarry.has(id)).slice(0, VAULT_AUX_MAX);
    const placed = new Set([...b.carry, ...b.vaultAux]);
    if (b.defenseAux && (!owned.has(b.defenseAux) || placed.has(b.defenseAux))) b.defenseAux = null;
}

export const ownedAuxIds = () => ownedFrom(getProfile());
export const carriedAuxIds = () => [...getProfile().base.carry];
export const ownsAux = (id) => ownedAuxIds().includes(id);
export const ownsCarriedAux = (id) => carriedAuxIds().includes(id);

// Garante que o artefato esteja na conta e o encaixa no primeiro espaço livre (mochila → cofre).
// Se os dois estiverem cheios, ele fica desprotegido. Não salva: quem chama decide quando.
// Recuperar um artefato perdido grava a lápide auxRecovered:<id> (vence a perda antiga no sync).
export function adoptAux(p, id, at = Date.now()) {
    if (!id) return false;
    const b = p.base;
    let changed = false, recovered = false;
    if (b.auxLost.includes(id)) { b.auxLost = b.auxLost.filter(x => x !== id); changed = true; recovered = true; }
    const known = STARTER_AUX.includes(id) || earnedFromProgress().includes(id);
    if (!known && !p.aux.includes(id)) { p.aux.push(id); changed = true; recovered = true; }
    if (!b.carry.includes(id) && !b.vaultAux.includes(id)) {
        if (b.carry.length < CARRY_MAX) { b.carry.push(id); changed = true; }
        else if (b.vaultAux.length < VAULT_AUX_MAX) { b.vaultAux.push(id); changed = true; }
    }
    if (recovered) addGrave(p, 'auxRecovered', id, at);
    return changed;
}

// Devolve true se era novo, false se você já tinha
export function grantAux(id) {
    if (!id || ownsAux(id)) return false;
    const p = getProfile();
    adoptAux(p, id);
    save(p);
    return true;
}

// Recebe um artefato roubado numa invasão (sem passar por grantAux, que checa se já é seu).
export function receiveAux(id) {
    if (!id) return false;
    const p = getProfile();
    const changed = adoptAux(p, id);
    if (changed) save(p);
    return changed;
}

// Onde está cada artefato. `loose` = desprotegidos (defendem e podem ser roubados).
export function getAuxLocations() {
    const p = getProfile(), b = p.base, owned = ownedFrom(p), own = new Set(owned);
    const carry = [...new Set(b.carry)].filter(id => own.has(id));
    const inCarry = new Set(carry);
    const vaultAux = [...new Set(b.vaultAux)].filter(id => own.has(id) && !inCarry.has(id));
    const placed = new Set([...carry, ...vaultAux]);
    const loose = owned.filter(id => !placed.has(id));
    const defenseAux = b.defenseAux && loose.includes(b.defenseAux) ? b.defenseAux : null;
    return { owned, carry, vaultAux, loose, defenseAux };
}

// Move um artefato entre mochila ('carry'), cofre ('vault') e desprotegido ('loose').
// Devolve false quando o destino está cheio ou o artefato não é seu.
export function moveAux(id, where) {
    const p = getProfile(), b = p.base;
    if (!id || !ownedFrom(p).includes(id)) return false;
    if (where === 'carry') {
        if (b.carry.includes(id)) return true;
        if (b.carry.length >= CARRY_MAX) return false;
        b.carry.push(id);
        b.vaultAux = b.vaultAux.filter(x => x !== id);
    } else if (where === 'vault') {
        if (b.vaultAux.includes(id)) return true;
        if (b.vaultAux.length >= VAULT_AUX_MAX) return false;
        b.vaultAux.push(id);
        b.carry = b.carry.filter(x => x !== id);
    } else if (where === 'loose') {
        b.carry = b.carry.filter(x => x !== id);
        b.vaultAux = b.vaultAux.filter(x => x !== id);
    } else return false;
    save(p);
    return true;
}

// Escolhe (ou volta a sortear, com null) o artefato desprotegido que a defesa vai usar.
export function setDefenseAux(id) {
    const p = getProfile(), b = p.base;
    if (id && !getAuxLocations().loose.includes(id)) return false;
    b.defenseAux = id || null;
    save(p);
    return true;
}

// Perde artefatos (roubados numa invasão). O `auxLost` impede que drops antigos os tragam de volta.
// Pode receber um perfil já lido (para salvar tudo junto). Devolve os ids realmente perdidos.
// opts.onlyLoose: nunca tira da mochila nem do cofre de artefatos (que são protegidos).
export function loseAuxFromProfile(ids, p = getProfile(), opts = {}) {
    const onlyLoose = !!opts.onlyLoose;
    const lostAt = stampNow(opts.at);
    const list = [...new Set((Array.isArray(ids) ? ids : [ids]).filter(Boolean))];
    const b = p.base, owned = new Set(ownedFrom(p)), removed = [];
    const protectedIds = onlyLoose ? new Set([...b.carry, ...b.vaultAux]) : null;
    for (const id of list) {
        if (!owned.has(id)) continue;
        if (protectedIds && protectedIds.has(id)) continue;
        if (!b.auxLost.includes(id)) b.auxLost.push(id);
        b.carry = b.carry.filter(x => x !== id);
        b.vaultAux = b.vaultAux.filter(x => x !== id);
        if (b.defenseAux === id) b.defenseAux = null;
        p.aux = p.aux.filter(x => x !== id);
        addGrave(p, 'auxLost', id, lostAt);
        removed.push(id);
    }
    if (removed.length) save(p);
    return removed;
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

// Cristal Dimensional: moeda dos eventos. Nunca é conversível nas outras moedas.
export function addDimensionalCrystals(n) {
    const p = getProfile();
    p.dimensionalCrystals = (Number(p.dimensionalCrystals) || 0) + Math.max(0, Math.floor(Number(n) || 0));
    return save(p, URGENT_SYNC).dimensionalCrystals;
}
export function spendDimensionalCrystals(n) {
    const p = getProfile();
    const cost = Math.max(0, Math.floor(Number(n) || 0));
    if ((Number(p.dimensionalCrystals) || 0) < cost) return false;
    p.dimensionalCrystals -= cost;
    save(p, URGENT_SYNC);
    return true;
}

// Compra e abre um baú. Repetido devolve parte da moeda usada (dupRefund = fração do preço).
// `origem` permite baús de evento ('evento') sem deixar esses personagens caírem na loja normal.
// `currency`: 'coins' (padrão) ou 'cristal' (Cristal Dimensional, dos eventos).
// Retorna { ok:false, reason:'coins' | 'crystals' | 'empty' } ou { ok:true, char, isNew, refund }
// (resultados especiais vêm como { ok:true, special:'coal'|'coins', rewardText }).
export function buyChest(chest, catalog, dupRefund = 0.4, rand = Math.random, origem = 'baul', currency = 'coins') {
    const eligible = personagensPor(catalog, origem);
    if (!eligible.length) return { ok: false, reason: 'empty' };
    const isCrystal = currency === 'cristal';
    const spend = isCrystal ? spendDimensionalCrystals : spendCoins;
    const refundTo = isCrystal ? addDimensionalCrystals : addCoins;
    if (!spend(chest.price)) return { ok: false, reason: isCrystal ? 'crystals' : 'coins' };
    const result = rollChest(chest, eligible, rand, origem);
    // Carvão/moedas: não são personagem, então não entram na coleção nem devolvem duplicata.
    if (result.special) {
        let rewardText;
        if (result.special === 'coins') {
            const amount = Math.max(1, Math.floor(Number(chest.coinAmount) || 50));
            addCoins(amount);
            rewardText = `+${amount} moedas`;
        } else {
            const p = getProfile();
            p.coal = Math.max(0, Math.floor(Number(p.coal) || 0)) + 1;
            save(p);
            rewardText = 'Carvão guardado... não serve para nada por enquanto.';
        }
        return { ok: true, special: result.special, isNew: true, refund: 0, stardust: 0, currency, rewardText };
    }
    const char = result;
    const isNew = grantChar(char);
    const refund = isNew ? 0 : Math.round(chest.price * dupRefund);
    if (refund) refundTo(refund);
    // Poeira estelar só nos baús normais; no evento, repetido devolve Cristal Dimensional.
    const stardust = (!isCrystal && !isNew) ? 1 : 0;
    if (stardust) { const p = getProfile(); p.stardust = Math.max(0, Math.floor(Number(p.stardust) || 0) + 1); save(p);
        import('./missions.js').then(m => m.updateMissionProgress('stardust')).catch(() => {}); }
    return { ok: true, char, isNew, refund, stardust, currency };
}

// Abre vários baús de uma vez repetindo a compra unitária (mesmo preço, pool e regras de duplicata).
// Se faltar moeda no meio, devolve só o que foi aberto — nunca cobra um baú que não entregou.
export function buyChests(chest, catalog, count, dupRefund = 0.4, rand = Math.random) {
    const n = Math.max(0, Math.floor(Number(count) || 0));
    const results = [];
    let reason = null;
    for (let i = 0; i < n; i++) {
        const r = buyChest(chest, catalog, dupRefund, rand);
        if (!r.ok) { reason = r.reason; break; }
        results.push(r);
    }
    const totals = results.reduce((acc, r) => {
        if (r.isNew) acc.newCount++; else acc.dupCount++;
        acc.refund += r.refund || 0;
        acc.stardust += r.stardust || 0;
        return acc;
    }, { newCount: 0, dupCount: 0, refund: 0, stardust: 0 });
    return {
        ok: results.length === n && n > 0, reason, results,
        spent: results.length * (Number(chest?.price) || 0), ...totals
    };
}

// ---------- skins (poeira estelar) ----------
// Poeira estelar: ganha 1 por personagem repetido (em baús/prêmios). Gaste na página Skins.
export const getStardust = () => getProfile().stardust;
export const ownedSkinIds = () => [...getProfile().skins];
export const activeSkins = () => ({ ...getProfile().activeSkins });

// Prêmios (Capítulo 2, eventos etc.) também podem dar poeira. Devolve o totalAfter.
export function addStardust(n) {
    const amount = Math.max(0, Math.floor(Number(n) || 0));
    if (!amount) return getStardust();
    const p = getProfile();
    p.stardust = Math.max(0, Math.floor(Number(p.stardust) || 0) + amount);
    save(p, URGENT_SYNC);
    import('./missions.js').then(m => m.updateMissionProgress('stardust')).catch(() => {});
    return p.stardust;
}

export function spendStardust(n) {
    n = Math.floor(Math.abs(Number(n) || 0));
    const p = getProfile(); if (p.stardust < n) return false;
    p.stardust -= n; save(p, URGENT_SYNC); return true;
}

// Concede uma skin diretamente (loja de evento paga com Cristal). Devolve true se era nova.
export function grantSkin(skinId) {
    if (typeof skinId !== 'string' || !skinId.trim()) return false;
    const p = getProfile();
    if (p.skins.includes(skinId)) return false;
    p.skins.push(skinId); save(p, URGENT_SYNC); return true;
}

// Compra uma skin (não ativa automaticamente). Devolve true/false (já tinha ou faltou poeira).
export function buySkin(skinId, price) {
    if (typeof skinId !== 'string' || !skinId.trim()) return false;
    price = Math.max(0, Math.floor(Number(price) || 0));
    const p = getProfile();
    if (p.skins.includes(skinId) || p.stardust < price) return false;
    p.stardust -= price; p.skins.push(skinId); save(p, URGENT_SYNC); return true;
}

// skinId null/undefined desativa a skin ativa do personagem. Devolve true/false.
export function activateSkin(charId, skinId) {
    if (typeof charId !== 'string' || !charId) return false;
    const p = getProfile();
    if (skinId !== null && skinId !== undefined) {
        if (typeof skinId !== 'string' || !skinId.trim() || !p.skins.includes(skinId)) return false;
        p.activeSkins[charId] = skinId;
    } else delete p.activeSkins[charId];
    save(p, URGENT_SYNC); return true;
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
    save(p, URGENT_SYNC);
    return ups;
}

// ----- pontos -----
// Limpa um `spent` antigo/ausente (números negativos ou lixo não podem virar pontos livres).
const cleanSpent = (raw) => {
    const s = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const out = emptySpent();
    for (const k of STATS) {
        const n = Math.floor(Number(s[k]) || 0);
        out[k] = n > 0 ? n : 0;
    }
    return out;
};
// Marca a última alteração de pontos (distribuir ou resetar). O sync usa essa marca para
// saber que um reset é mais novo que os pontos antigos da nuvem — sem ela, `spent` maior
// "venceria" e o reset seria desfeito ao recarregar.
const stampPoints = (e) => {
    const prev = Math.max(0, Math.floor(Number(e.pointsAt) || 0));
    e.pointsAt = Math.max(Date.now(), prev + 1);
    return e.pointsAt;
};
// char = ficha do catálogo (precisa dela para saber se esquiva/crítico já chegaram no teto).
// Devolve false se não há ponto livre, se o atributo é inválido, se ele já está no máximo
// ou se o personagem está em treino (o Treinador trava a distribuição/reset).
export function spendPoint(id, stat, char) {
    if (!STATS.includes(stat)) return false;
    if (isTraining(id)) return false;
    const p = getProfile(), e = p.chars[id];
    if (!e) return false;
    e.spent = cleanSpent(e.spent);
    if (freePoints(e) <= 0) return false;
    if (atCap(char, e, stat)) return false;
    e.spent[stat]++;
    stampPoints(e);
    save(p, URGENT_SYNC);
    return true;
}
export function resetPoints(id) {
    if (isTraining(id)) return false;
    const p = getProfile(), e = p.chars[id];
    if (!e) return false;
    e.spent = emptySpent();
    stampPoints(e);
    save(p, URGENT_SYNC);
    return true;
}

// ----- treinador -----
// O personagem paga na hora, sai do time e só volta (com os níveis) quando as vitórias acabam e o jogador o busca.
export const trainingOf = (id) => getProfile().training.find(t => t.id === id) || null;
export const isTraining = (id) => !!trainingOf(id);

// Devolve { ok:true, cost } ou { ok:false, reason: 'owned' | 'busy' | 'garrisoned' | 'slots' | 'team' | 'max' | 'coins' }
export function startTraining(id, levels) {
    const p = getProfile(), e = p.chars[id];
    if (!e) return { ok: false, reason: 'owned' };
    if (p.training.some(t => t.id === id)) return { ok: false, reason: 'busy' };
    if (isGarrisoned(id)) return { ok: false, reason: 'garrisoned' };
    if (p.training.length >= TRAINER.slots) return { ok: false, reason: 'slots' };
    if (Object.keys(p.chars).length - p.training.length - 1 < TRAINER.minTeam) return { ok: false, reason: 'team' };
    const n = Math.floor(levels);
    if (!(n >= 1) || n > maxLevels(e)) return { ok: false, reason: 'max' };
    const cost = trainingCost(e, n);
    if (p.coins < cost) return { ok: false, reason: 'coins' };
    p.coins -= cost;
    p.training.push({ id, from: e.lv, levels: n, winsLeft: trainingWins(n), cost });
    save(p, URGENT_SYNC);
    return { ok: true, cost };
}

// ---------- DESPERTAR: o Treinador também acorda uma habilidade (uma vez por slot, para sempre) ----------
// Devolve { ok:true, price } ou { ok:false, reason: 'owned' | 'max' | 'slot' | 'unknown' | 'nature' | 'busy' | 'coins' | 'cost' }
// price vem do custo de energia da habilidade (o catálogo é quem sabe disso).
// `skill`/`char` são opcionais: quando informados, a natureza da habilidade também é validada
// (o mesmo pool usado pelo seletor e pelo maxbuild). Sem eles, vale só o id + o custo, como antes.
export function startAwaken(id, slot, awakeningId, skillCost, skill = null, char = null) {
    const p = getProfile(), e = p.chars[id];
    if (!e) return { ok: false, reason: 'owned' };
    if (!isAwakenable(e)) return { ok: false, reason: 'max' };   // só personagens no nível máximo
    const n = Number(slot);
    if (!Number.isInteger(n) || n < 0 || n >= 3) return { ok: false, reason: 'slot' };
    if (!AWAKENING(awakeningId)) return { ok: false, reason: 'unknown' };
    const cost = Number(skillCost);
    if (!Number.isFinite(cost) || cost < 0) return { ok: false, reason: 'cost' };
    if (skill && char && !awakePool({ ...skill, cost }, char).some(a => a.id === awakeningId)) {
        return { ok: false, reason: 'nature' };
    }
    const price = awakePrice(cost);
    if (p.coins < price) return { ok: false, reason: 'coins' };
    e.awake ??= {};
    e.awakePrice ??= {};
    if (e.awake[String(n)]) return { ok: false, reason: 'busy' };
    p.coins -= price;
    e.awake[String(n)] = awakeningId;
    e.awakePrice[String(n)] = price;                            // para o reset saber quanto devolver
    save(p, URGENT_SYNC);
    return { ok: true, price };
}

// ---------- RESET do despertar: devolve metade e pode despertar de novo ----------
// Devolve { ok:true, refund } ou { ok:false, reason: 'owned' | 'slot' | 'empty' }
export function resetAwaken(id, slot) {
    const p = getProfile(), e = p.chars[id];
    if (!e) return { ok: false, reason: 'owned' };
    const n = Number(slot);
    if (!Number.isInteger(n) || n < 0 || n >= 3) return { ok: false, reason: 'slot' };
    e.awake ??= {};
    e.awakePrice ??= {};
    if (!e.awake[String(n)]) return { ok: false, reason: 'empty' };
    const base = Number(e.awakePrice[String(n)]) || 800;         // fallback para perfis antigos
    const refund = Math.floor(base * 0.5);
    delete e.awake[String(n)];
    delete e.awakePrice[String(n)];
    p.coins += refund;
    save(p, URGENT_SYNC);
    return { ok: true, refund };
}

export const awakenOf = (id, slot) => {
    const awake = getProfile().chars[id]?.awake;
    return awake ? (awake[String(slot)] || null) : null;
};

export const awakenedCount = (id) => Object.keys(getProfile().chars[id]?.awake || {}).length;

// Chame a cada vitória no Modo História. Devolve os ids que terminaram o treino agora.
export function tickTraining() {
    const p = getProfile();
    if (!p.training.length) return [];
    const done = [];
    p.training.forEach(t => { if (t.winsLeft > 0 && --t.winsLeft === 0) done.push(t.id); });
    save(p, URGENT_SYNC);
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
    save(p, URGENT_SYNC);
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
// Rendimento: 20%/dia sobre o que estiver no cofre (mínimo de 10 por dia), calculado
// quando você abre a Fortaleza. Guardado aqui pode ser roubado numa invasão.
export const getBase = () => getProfile().base;
export const getVault = () => getProfile().base.vault;

export function vaultTick() {
    const p = getProfile(), b = p.base, now = Date.now();
    if (!b.lastTick) { b.lastTick = now; save(p); return { gained: 0, first: true }; }
    const days = Math.floor((now - b.lastTick) / BASE_TICK_MS);
    if (days <= 0 || b.vault <= 0) { b.lastTick = now; save(p); return { gained: 0 }; }
    const gained = Math.max(10, Math.floor(b.vault * BASE_INTEREST * days));
    b.vault += gained; touchVault(b, now); b.lastTick = now; save(p);
    return { gained, days };
}

export function vaultDeposit(n) {
    n = Math.floor(Math.abs(Number(n) || 0));
    const p = getProfile(), b = p.base;
    if (n <= 0 || p.coins < n) return false;
    p.coins -= n; b.vault += n; touchVault(b); save(p); return true;
}

export function vaultWithdraw(n) {
    n = Math.floor(Math.abs(Number(n) || 0));
    const p = getProfile(), b = p.base;
    if (n <= 0 || b.vault < n) return false;
    b.vault -= n; p.coins += n; touchVault(b); save(p); return true;
}

export function toggleGuard(id) {
    const p = getProfile(), b = p.base;
    if (!p.chars[id] || p.training.some(t => t.id === id) || isGarrisoned(id)) return b.guards;
    b.guards = b.guards.includes(id) ? b.guards.filter(x => x !== id)
        : b.guards.length < GUARD_MAX ? [...b.guards, id] : b.guards;
    save(p, { urgent: true, baseUrgent: true }); return b.guards;
}

export function guardClear() {
    const p = getProfile(); p.base.guards = []; save(p, { urgent: true, baseUrgent: true }); return p.base.guards;
}

// raidLog: últimos ataques à sua base (máx. 10). Estrutura: { at, who, win, coins, auxId }
export function raidLogAdd(entry) {
    const p = getProfile(), b = p.base;
    b.raidLog = [{ ...entry, at: Date.now() }, ...b.raidLog].slice(0, 10);
    save(p); return b.raidLog;
}

export function getFortressDefenses() {
    return getProfile().base.fortressDefenses || [];
}

export function getFortressDefense() {
    const list = getFortressDefenses();
    return list[0] || null;
}

export function installFortressDefense(defId, maxDurability = 100) {
    const p = getProfile();
    const list = p.base.fortressDefenses = normalizeFortressDefenses(p.base);
    const activeSame = list.find(d => d.id === defId && (d.durability || 0) > 0);
    if (activeSame) return p.base.fortressDefenses;
    const entry = normalizeFortressDefense({ id: defId, durability: maxDurability, maxDurability });
    if (!entry) return p.base.fortressDefenses;
    // Substitui quebrada do mesmo tipo, senão slot vazio, senão primeira quebrada, senão recusa se cheio
    const sameBroken = list.findIndex(d => d.id === defId && (d.durability || 0) <= 0);
    if (sameBroken >= 0) list[sameBroken] = entry;
    else if (list.length < FORTRESS_DEFENSE_MAX) list.push(entry);
    else {
        const brokenIdx = list.findIndex(d => (d.durability || 0) <= 0);
        if (brokenIdx >= 0) {
            const removedId = list[brokenIdx]?.id;
            list[brokenIdx] = entry;
            if (removedId && removedId !== defId) touchDefense(p.base, removedId);
        } else return p.base.fortressDefenses;
    }
    touchDefense(p.base, defId);
    p.base.fortressDefenses = normalizeFortressDefenses(p.base);
    save(p);
    return p.base.fortressDefenses;
}

export function repairFortressDefense(indexOrId, amount = 100) {
    const p = getProfile();
    const list = p.base.fortressDefenses = normalizeFortressDefenses(p.base);
    const idx = typeof indexOrId === 'number' ? indexOrId : list.findIndex(d => d.id === indexOrId);
    const d = list[idx];
    if (!d) return p.base.fortressDefenses;
    d.durability = Math.min(d.maxDurability, Math.max(0, d.durability) + Math.max(0, Math.floor(Number(amount) || 0)));
    touchDefense(p.base, d.id);
    p.base.fortressDefenses = normalizeFortressDefenses(p.base);
    save(p);
    return p.base.fortressDefenses;
}

export function removeFortressDefense(indexOrId) {
    const p = getProfile();
    const list = p.base.fortressDefenses = normalizeFortressDefenses(p.base);
    const idx = typeof indexOrId === 'number' ? indexOrId : list.findIndex(d => d.id === indexOrId);
    if (idx < 0) return p.base.fortressDefenses;
    const removedId = list[idx]?.id;
    list.splice(idx, 1);
    if (removedId) touchDefense(p.base, removedId);   // lápide: remoção vence reinstalação antiga no sync
    p.base.fortressDefenses = normalizeFortressDefenses(p.base);
    save(p);
    return p.base.fortressDefenses;
}

export function damageFortressDefense(indexOrId, amount = 25) {
    const p = getProfile();
    const list = p.base.fortressDefenses = normalizeFortressDefenses(p.base);
    const idx = typeof indexOrId === 'number' ? indexOrId : list.findIndex(d => d.id === indexOrId);
    const d = list[idx];
    if (!d) return p.base.fortressDefenses;
    d.durability = Math.max(0, d.durability - Math.max(0, Math.floor(Number(amount) || 0)));
    touchDefense(p.base, d.id);
    p.base.fortressDefenses = normalizeFortressDefenses(p.base);
    save(p);
    return p.base.fortressDefenses;
}