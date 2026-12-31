// js/raid-run.js — Fortaleza: atacar a base de outro jogador.
// A luta roda com os guardiões da vítima pelo lado 'b' via IA; o atacante joga pela seleção de time (seletor).
// Na vitória, o atacante leva 30% do cofre dela e um artefato desprotegido (aleatório).
// O engate com a vítima é assimétrico: o atacante assina só o que leva; a vítima debita a própria conta quando abrir a Fortaleza.
import { getProfile, ownedAuxIds, adoptAux, saveProfile } from '../core/save.js';
import { applyProgress, enemyPoints, enemySpent } from '../core/progression.js';
import { makeRng } from '../engine/rng.js';
import { npcWorldMatches, trainingDefenseBonus } from '../data/domination-data.js';

export const NOW = 'pocketRaidTarget';                  // sessionStorage: a luta lê daqui
export const isRaid = () => sessionStorage.getItem('pocketMode') === 'raid';

export const getRaidTarget = () => { try { return JSON.parse(sessionStorage.getItem(NOW) || 'null'); } catch { return null; } };
export const setRaidTarget = (t) => sessionStorage.setItem(NOW, JSON.stringify(t));

export const getRaidRun = () => { try { return JSON.parse(sessionStorage.getItem('pocketRaidRun') || 'null'); } catch { return null; } };
const setRaidRun = (r) => sessionStorage.setItem('pocketRaidRun', JSON.stringify(r));

// ---------- loot ----------
// Coins que o vencedor leva do cofre da vítima: 30% do que tinha (mínimo 20 se >= 80)
export const lootCoins = (vault) => {
    const v = Math.max(0, Math.floor(Number(vault) || 0));
    return v >= 80 ? Math.max(20, Math.floor(v * 0.3)) : Math.floor(v * 0.3);
};

// Artefato desprotegido aleatório (se houver)
export const lootAuxId = (exposed, rand = Math.random) => {
    const ids = (exposed || []).filter(Boolean);
    return ids.length ? ids[Math.floor(rand() * ids.length)] : null;
};

// Resultado do saque de uma vitória. É a MESMA conta para os dois lados:
// o atacante aplica agora e a claim leva os mesmos números para a vítima.
// Se todos os desprotegidos já são do atacante, o item vira 400 🪙 (duplicata).
export function computeRaidLoot({ vault = 0, exposed = [], ownedAux = [], rand = Math.random } = {}) {
    const vaultCoins = lootCoins(vault);
    const ids = (Array.isArray(exposed) ? exposed : []).filter(Boolean);
    const owned = new Set(Array.isArray(ownedAux) ? ownedAux : []);
    const fresh = ids.filter(id => !owned.has(id));
    let auxId = null, duplicate = false;
    if (fresh.length) auxId = lootAuxId(fresh, rand);
    else if (ids.length) { auxId = lootAuxId(ids, rand); duplicate = !!auxId; }
    return { coins: vaultCoins + (duplicate ? 400 : 0), vaultCoins, auxId, duplicate };
}

// Identificador único do ataque: amarra a claim de tentativa à claim de resultado.
export const makeRaidId = () => `raid_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;

// Artefato que a defesa vai usar: o escolhido pelo dono (se ainda estiver desprotegido)
// ou um sorteado entre os desprotegidos.
export const pickDefenseAux = (target, rand = Math.random) => {
    const ids = (target?.exposed || []).filter(Boolean);
    if (!ids.length) return null;
    if (target.defenseAux && ids.includes(target.defenseAux)) return target.defenseAux;
    return ids[Math.floor(rand() * ids.length)];
};

// ---------- montar o time rival ----------
function seedFrom(value) {
    const s = String(value ?? '');
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    return h >>> 0;
}

function sample(arr, n, rng) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(rng.next() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a.slice(0, Math.max(0, Math.min(n, a.length)));
}

// Base publicada SEM guardiões: ainda assim existe uma defesa local (NPCs do próprio mundo,
// quando possível), dimensionada pelo cofre e por territórios conquistados. Assim a base
// pode ser atacada — mas continua havendo uma ameaça para comparar com a do atacante.
export function baseDefenseEntries(target, catalog = []) {
    const pool = (catalog || []).filter(c => c && c.id && !c.boss && c.tier !== 'boss');
    if (!pool.length) return [];
    const worldId = String(target?.worldId || target?.domination?.worldId || '').toLowerCase();
    const sameWorld = worldId ? pool.filter(c => npcWorldMatches(c, worldId)) : [];
    const source = sameWorld.length ? sameWorld : pool;
    const rng = makeRng(seedFrom(target?.uid || target?.username || 'base'));
    const bonus = trainingDefenseBonus(target?.trainingLevel);
    const picks = sample(source, Math.min(3 + bonus.soldiers, source.length), rng);
    const conquests = Array.isArray(target?.domination?.conquered) ? target.domination.conquered.length : 0;
    const level = Math.max(4, Math.min(30, 4 + Math.floor(Number(target?.vault || 0) / 400) + conquests + bonus.level));
    const pts = Math.max(0, level - 1 - enemyPoints(13, false)) + bonus.points;
    return picks.map(c => ({ id: c.id, lv: level, spent: enemySpent(pts), awake: {}, rarity: c.rarity }));
}

export function buildRaidEnemy(target, catalog) {
    // Defesa de território sem protetores: a guarnição de NPCs já vem montada (fichas completas).
    if (Array.isArray(target?.defenders) && target.defenders.length) return target.defenders.map(f => ({ ...f }));
    const guards = (target?.guards?.length ? target.guards : baseDefenseEntries(target, catalog))
        .map(g => ({ id: g.id, lv: g.lv || 1, spent: g.spent || {}, awake: g.awake || {} }));
    if (!guards.length) return [];
    return guards.map(g => {
        const ficha = catalog.find(x => x.id === g.id) || {
            id: g.id, name: '???', image: '', rarity: 'normal', role: 'Neutro', types: [],
            hp: 8, maxHp: 8, atk: 5, crit: 0, eva: 0,
            skills: [{ name: 'Golpe', cost: 10, type: 'dmg', mult: 0.4, hits: 1, critBonus: 0, critMult: 1, effects: [] }]
        };
        return applyProgress(ficha, { lv: g.lv, spent: g.spent, awake: g.awake || {}, allowAwake: true, xp: 0 });
    });
}

const BUILD_STATS = ['vida', 'atq', 'esq', 'crit'];
const slimSpent = (sp) => {
    const out = {};
    for (const k of BUILD_STATS) {
        const v = Math.min(9999, Math.max(0, Math.floor(Number(sp?.[k]) || 0)));
        if (v > 0) out[k] = v;
    }
    return out;
};
const slimAwake = (aw) => {
    const out = {};
    for (const [slot, id] of Object.entries(aw || {})) {
        if (/^[0-3]$/.test(slot) && typeof id === 'string' && id && id.length <= 64) out[slot] = id;
    }
    return out;
};

function slimTeam(team = null) {
    const src = Array.isArray(team) ? team : (() => {
        try { return JSON.parse(sessionStorage.getItem('myPocketTeam') || '[]'); } catch { return []; }
    })();
    const profile = getProfile();
    return src.slice(0, 3).map(c => {
        const entry = c.id ? profile?.chars?.[c.id] : null;
        return {
            id: c.id || null,
            name: c.name || '???',
            level: Math.max(1, Math.floor(Number(c.level ?? c.lv ?? entry?.lv ?? 1) || 1)),
            rarity: c.rarity || 'normal',
            image: c.image || c.sprite || '',
            role: c.role || '',
            spent: slimSpent(entry?.spent || c._progressBase?.spent || c.spent),
            awake: slimAwake(entry?.awake || c.awake)
        };
    }).filter(c => c.id || c.name !== '???');
}

export function raidAttackerTeam() { return slimTeam(); }

// ---------- chamada pelo seletor: grava a luta em andamento ----------
export function startRaidRun(target, team = null) {
    const attackerTeam = slimTeam(team);
    setRaidRun({
        at: Date.now(),
        raidId: makeRaidId(),
        victimUid: target.uid,
        victimName: target.username,
        kind: target.kind === 'territory' ? 'territory' : 'base',
        territoryId: target.territoryId || null,
        capture: !!target.capture,
        guards: (target.guards || []).map(g => ({ id: g.id, lv: g.lv, spent: g.spent })),
        vault: target.vault,
        exposed: [...(target.exposed || [])],
        defenseAux: pickDefenseAux(target),   // fixado agora: a luta e o resultado usam o mesmo
        fortressDefenses: (Array.isArray(target.fortressDefenses) ? target.fortressDefenses : (target.fortressDefense ? [target.fortressDefense] : [])).filter(d => d && d.id).map(d => ({ ...d })),
        fortressDefense: (Array.isArray(target.fortressDefenses) ? target.fortressDefenses[0] : target.fortressDefense) ? { ...(Array.isArray(target.fortressDefenses) ? target.fortressDefenses[0] : target.fortressDefense) } : null,
        attackerTeam
    });
}

// ---------- resultado da luta (o hook de fim de luta chama isto) ----------
export async function settleRaid(win) {
    if (!isRaid()) return null;
    const target = getRaidTarget();
    const run = getRaidRun();
    if (!target || !run) return null;
    if (run.result) return run.result;                       // já processada

    const p = getProfile();
    const out = { win, coins: 0, auxId: null, victim: target.username, duplicate: false, raidId: run.raidId || null };
    // O time que REALMENTE lutou foi escolhido no seletor (myPocketTeam); o time gravado
    // no início da raid podia ser vazio/antigo, pois o seletor ainda não tinha rodado.
    const chosenTeam = slimTeam();
    const claimTeam = chosenTeam.length ? chosenTeam : (run.attackerTeam || []);

    // Lê o doc público ATUAL da vítima (quando dá) para o saque ser o mesmo que
    // ela vai perder ao liquidar a claim: mesma conta dos dois lados.
    let live = null;
    if (win && target.uid && target.uid !== 'npc') {
        try {
            const { getBase } = await import('../data/base-public.js');
            live = await getBase(target.uid);
        } catch (e) { console.warn('[raid] não consegui reler a base da vítima', e); }
    }
    const vault = Math.max(0, Math.floor(Number(live?.vault ?? run.vault ?? target.vault) || 0));
    // Ataque a território não leva artefato da base, mesmo que a base tenha desprotegidos.
    const exposed = run.kind !== 'territory' && live && Array.isArray(live.exposed)
        ? live.exposed
        : (run.exposed || []);

    if (win) {
        const loot = computeRaidLoot({ vault, exposed, ownedAux: ownedAuxIds() });
        out.coins = loot.coins;
        out.auxId = loot.auxId;
        out.duplicate = loot.duplicate;
        p.coins += loot.coins;                               // sem addCoins: o perfil inteiro é salvo de uma vez
        p.base.raids.won += 1;
        p.base.raids.coinsLoot += loot.coins;
        if (loot.auxId && !loot.duplicate) adoptAux(p, loot.auxId); // duplicata: o dela some, o seu fica com você
        try {
            const { claimRaidOnVictim } = await import('../data/base-public.js');
            await claimRaidOnVictim({ ...target, vault, exposed }, {
                coins: loot.vaultCoins, auxId: loot.auxId, win: true, duplicate: loot.duplicate,
                territoryId: run.territoryId, kind: run.kind, capture: run.capture,
                team: claimTeam, raidId: run.raidId
            });     // a vítima debita o mesmo cofre/artefato
        } catch (e) { console.warn('[raid] não consegui registrar a fatura na base da vítima', e); }
    } else {
        p.base.raids.lost += 1;
        try {
            const { claimRaidOnVictim } = await import('../data/base-public.js');
            // até quem falha deixa um rastro: a dona da base vê a tentativa (sem loot)
            await claimRaidOnVictim(target, {
                coins: 0, auxId: null, win: false,
                territoryId: run.territoryId, kind: run.kind, capture: run.capture,
                team: claimTeam, raidId: run.raidId
            });
        } catch (e) { console.warn('[raid] não consegui registrar a tentativa na base da vítima', e); }
    }
    saveProfile(p);

    run.result = true;
    run.win = win;
    run.coins = out.coins;
    run.auxId = out.auxId;
    run.duplicate = out.duplicate;
    run.attackerTeam = claimTeam;
    setRaidRun(run);
    return out;
}
