// js/modes/domination-run.js — conquistas da Dominação (todos os mundos; NPCs do próprio mundo).
// Guarda o alvo da conquista, monta a luta PvE e, na vitória, marca o território como conquistado.

import { getProfile } from '../core/save.js';
import { applyProgress, buildEnemyTeam, enemyPoints } from '../core/progression.js';
import { withNpcs } from '../data/npcs.js';
import { makeRng } from '../engine/rng.js';
import { getTerritory, npcWorldMatches, trainingDefenseBonus } from '../data/domination-data.js';
import { canConquer, conquerTerritory, getPendingAmbush, startAmbush, resolveAmbush } from '../core/domination.js';
import { bossMatch } from './boss-hunt.js';
import { FORTRESS_DEFENSES } from '../data/fortress-defenses.js';

const NOW = 'pocketDominationNow'; // sessionStorage: conquista em andamento

export const isDomination = () => sessionStorage.getItem('pocketMode') === 'dominacao';

export const getDominationTarget = () => {
    try { return JSON.parse(sessionStorage.getItem(NOW) || 'null'); } catch { return null; }
};

export const setDominationTarget = (t) => sessionStorage.setItem(NOW, JSON.stringify(t));
export const clearDominationTarget = () => sessionStorage.removeItem(NOW);

// Prepara uma emboscada pendente para o seletor, sem exigir canConquer (a base já é sua).
export function beginAmbush(territoryId) {
    const r = startAmbush(territoryId);
    if (!r.ok) return r;
    setDominationTarget({
        worldId: r.worldId, territoryId, name: r.ambush.name, kind: 'ambush',
        ambush: { rewardCoins: r.ambush.rewardCoins, penaltyCoins: r.ambush.penaltyCoins },
        at: Date.now(), result: null
    });
    return r;
}

function sample(arr, n, rng) {
    const a = [...arr];
    const next = typeof rng === 'function' ? rng : (rng?.next ? () => rng.next() : Math.random);
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a.slice(0, Math.max(0, Math.min(n, a.length)));
}

function diffToG(diff) {
    // escala mais alta para tornar as batalhas de dominação mais difíceis
    const d = Math.max(1, Number(diff) || 1);
    return 6 + (d - 1) * 7; // 6, 13, 20, 27, 34
}

function teamSizeFor(diff) {
    const d = Math.max(1, Number(diff) || 1);
    return d <= 1 ? 2 : 3;
}

// Defesa estrutural determinística para territórios neutros fortes da Dominação.
// "Já vêm" com defesa em parte dos castelos/bases/cidades, para dar variedade (máx. 2).
export function neutralTerritoryDefense(worldId, territory) {
    const strong = ['castle', 'large_village', 'city', 'fortress'].includes(territory?.type) || !!territory?.bossFight;
    if (!strong) return [];
    const seedStr = `dom-def:${worldId}:${territory.id}`;
    let h = 2166136261;
    for (let i = 0; i < seedStr.length; i++) { h ^= seedStr.charCodeAt(i); h = Math.imul(h, 16777619); }
    h >>>= 0;
    const chance = (territory.type === 'fortress' || territory.type === 'castle' || territory.type === 'city' || territory.bossFight) ? 0.75 : 0.45;
    if ((h % 1000) / 1000 >= chance) return [];
    const def = FORTRESS_DEFENSES[(h >>> 8) % FORTRESS_DEFENSES.length];
    const dur = 60 + ((h >>> 16) % 41); // 60..100
    const out = [{ id: def.id, durability: dur, maxDurability: def.maxDurability }];
    // Fortalezas/castelos/cidades/boss podem vir com 2ª defesa
    const chance2 = (territory.type === 'fortress' || territory.type === 'castle' || territory.bossFight) ? 0.35 : (territory.type === 'city' ? 0.2 : 0);
    if (((h >>> 20) % 1000) / 1000 < chance2) {
        const def2 = FORTRESS_DEFENSES[((h >>> 12) + 1) % FORTRESS_DEFENSES.length];
        if (def2.id !== def.id) out.push({ id: def2.id, durability: 50 + ((h >>> 24) % 41), maxDurability: def2.maxDurability });
    }
    return out.slice(0, 2);
}

function worldPool(pool, worldId) {
    const wid = String(worldId || '').toLowerCase();
    // A Dominação só usa fichas do próprio mundo (NPCs/monstros daquele mundo).
    return pool.filter(c => c && c.id && !c.boss && c.tier !== 'boss' && npcWorldMatches(c, wid));
}

// Defesa de um território rival SEM protetores: monstros do próprio mundo (a vila não fica indefesa).
// Com protetores, a defesa é a guarnição pública do dono — montada em raid-run.buildRaidEnemy.
export async function buildTerritoryDefense({ worldId, territory, catalog = [], seed = Date.now(), trainingLevel = 0 }) {
    const pool = worldPool(await withNpcs(catalog), worldId);
    if (!pool.length) return [];
    const bonus = trainingDefenseBonus(trainingLevel);
    const count = Math.min(3 + bonus.soldiers, pool.length);
    const picks = sample(pool, count, makeRng(seed)).map(c => c.id);
    const g = diffToG(territory?.difficulty);
    const level = 4 + Math.max(1, Number(territory?.difficulty) || 1) * 3 + bonus.level; // 7..19 + academia
    const bonusPts = Math.max(0, level - 1 - enemyPoints(g, false)) + bonus.points;
    return buildEnemyTeam(pool, picks, g, false, {}, bonusPts);
}

// Monta a luta de conquista OU a emboscada pendente daquela base.
// `team` = time do jogador (fichas do seletor, já resolvidas no game).
export async function buildDominationMatch({ team, catalog, worldId, territoryId, seed }) {
    const t = getTerritory(worldId, territoryId);
    if (!t) throw new Error('Território de dominação inválido.');
    const sessionTarget = getDominationTarget();
    const kind = sessionTarget?.kind === 'ambush' ? 'ambush' : 'conquest';
    const ambush = kind === 'ambush' ? getPendingAmbush(territoryId) : null;
    if (kind === 'ambush' && !ambush) throw new Error('Esta emboscada não está mais disponível.');

    if (kind === 'conquest') {
        const chk = canConquer(territoryId, {
            heldBy: sessionTarget?.heldBy || [],
            rivalTerritories: sessionTarget?.rivalTerritories || []
        });
        if (!chk.ok) {
            const msg = { no_domination: 'Você não tem uma dominação ativa.', conquered: 'Esse território já foi conquistado.', rival: 'Este território pertence a um rival: ataque a base dele, não conquiste.', requires: 'Conquiste os territórios anteriores primeiro.' };
            throw new Error(msg[chk.reason] || 'Não é possível conquistar este território agora.');
        }
    }
    const rng = makeRng(seed);
    const owned = getProfile().chars;
    const mine = team.map(m => applyProgress(catalog.find(x => x.id === m.id) || m, owned[m.id]));
    let teamA = mine, teamB = [], aiLevel = 2, bg = `world-${worldId}`, title = `Dominação — ${t.name}`, boss = null;
    const diff = ambush ? ambush.difficulty : (Number(t.difficulty) || 1);

    if (!ambush && t.bossFight && t.boss) {
        // boss fight de dominação: mais difícil
        const bm = bossMatch({ boss: t.boss, team: mine, aiLevel: 4 });
        teamA = bm.teamA; teamB = bm.teamB; aiLevel = bm.aiLevel; bg = bm.bg || bg; title = bm.title; boss = bm.boss;
    } else {
        const pool = await withNpcs(catalog);
        // apenas personagens/NPCs do mundo da dominação (sem fallback: outro mundo não entra)
        const source = worldPool(pool, worldId);
        if (!source.length) throw new Error(`Não há inimigos do mundo "${worldId}" disponíveis para este território.`);
        const size = Math.min(3, teamSizeFor(diff), source.length);
        const picks = sample(source, Math.max(1, size), rng).map(c => c.id);
        if (!picks.length) throw new Error('Não há inimigos disponíveis para este território.');
        const g = diffToG(diff);
        // Acompanha o nível do time do jogador: sem isso, um time já evoluído (pós-Azaroth)
        // enfrentaria inimigos de nível 2–6 e a Dominação ficaria trivial.
        const avgLv = Math.max(1, Math.round(mine.reduce((a, c) => a + (c.level || 1), 0) / Math.max(1, mine.length)));
        const targetLevel = Math.max(1, avgLv + diff - 2 + (ambush ? 1 : 0));
        const bonusPts = Math.max(0, targetLevel - 1 - enemyPoints(g, false));
        teamB = buildEnemyTeam(source, picks, g, false, {}, bonusPts);
        aiLevel = ambush ? 4 : Math.min(4, 2 + Math.max(0, diff - 1)); // 2..4
        if (ambush) title = `⚠️ Emboscada — ${ambush.attackerName || 'Atacantes'} em ${t.name}`;
    }

    const structBs = ambush ? [] : neutralTerritoryDefense(worldId, t);
    setDominationTarget({
        worldId, territoryId, name: ambush ? ambush.name : t.name,
        kind, bossFight: !!t.bossFight && !ambush,
        ambush: ambush ? { rewardCoins: ambush.rewardCoins, penaltyCoins: ambush.penaltyCoins } : null,
        at: Date.now(), result: null, structBs, structB: structBs[0] || null,
        rivalTerritories: sessionTarget?.rivalTerritories || []
    });
    return { teamA, teamB, aiLevel, bg, title, boss, territory: t, structBs, structB: structBs[0] || null };
}

// Paga/consolida o resultado da conquista ou da emboscada (uma vez).
export function settleDomination(win) {
    if (!isDomination()) return null;
    let now = getDominationTarget();
    if (!now) return null;
    if (now.result) return now.result;
    const out = {
        win, worldId: now.worldId, territoryId: now.territoryId, name: now.name,
        kind: now.kind === 'ambush' ? 'ambush' : 'conquest',
        coins: 0, conquered: false, artifact: null, artifactGained: false, ambush: null
    };
    if (out.kind === 'ambush') {
        const r = resolveAmbush(win);
        if (r.ok) {
            out.coins = r.coins;
            out.ambush = r;
        }
    } else if (win) {
        const r = conquerTerritory(now.territoryId, Date.now(), Math.random, {
            heldBy: now.heldBy || [],
            rivalTerritories: now.rivalTerritories || []
        });
        out.conquered = !!r.ok;
        out.coins = r.ok ? (r.coins || 0) : 0;
        out.artifact = r.artifact || null;
        out.artifactGained = !!r.artifactGained;
        out.ambush = r.ambush || null;
    }
    now.result = out;
    setDominationTarget(now);
    return out;
}
