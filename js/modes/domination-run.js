// js/modes/domination-run.js — conquistas da Dominação (todos os mundos; NPCs do próprio mundo).
// Guarda o alvo da conquista, monta a luta PvE e, na vitória, marca o território como conquistado.

import { getProfile } from '../core/save.js';
import { applyProgress, buildEnemyTeam, enemyPoints } from '../core/progression.js';
import { withNpcs } from '../data/npcs.js';
import { makeRng } from '../engine/rng.js';
import { getTerritory, npcWorldMatches } from '../data/domination-data.js';
import { canConquer, conquerTerritory } from '../core/domination.js';
import { bossMatch } from './boss-hunt.js';

const NOW = 'pocketDominationNow'; // sessionStorage: conquista em andamento

export const isDomination = () => sessionStorage.getItem('pocketMode') === 'dominacao';

export const getDominationTarget = () => {
    try { return JSON.parse(sessionStorage.getItem(NOW) || 'null'); } catch { return null; }
};

export const setDominationTarget = (t) => sessionStorage.setItem(NOW, JSON.stringify(t));
export const clearDominationTarget = () => sessionStorage.removeItem(NOW);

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

function worldPool(pool, worldId) {
    const wid = String(worldId || '').toLowerCase();
    // A Dominação só usa fichas do próprio mundo (NPCs/monstros daquele mundo).
    return pool.filter(c => c && c.id && !c.boss && c.tier !== 'boss' && npcWorldMatches(c, wid));
}

// Defesa de um território rival SEM protetores: monstros do próprio mundo (a vila não fica indefesa).
// Com protetores, a defesa é a guarnição pública do dono — montada em raid-run.buildRaidEnemy.
export async function buildTerritoryDefense({ worldId, territory, catalog = [], seed = Date.now() }) {
    const pool = worldPool(await withNpcs(catalog), worldId);
    if (!pool.length) return [];
    const picks = sample(pool, Math.min(3, pool.length), makeRng(seed)).map(c => c.id);
    const g = diffToG(territory?.difficulty);
    const level = 4 + Math.max(1, Number(territory?.difficulty) || 1) * 3; // 7..19
    const bonusPts = Math.max(0, level - 1 - enemyPoints(g, false));
    return buildEnemyTeam(pool, picks, g, false, {}, bonusPts);
}

// Monta a luta de conquista. `team` = time do jogador (fichas do seletor, já resolvidas no game).
export async function buildDominationMatch({ team, catalog, worldId, territoryId, seed }) {
    const t = getTerritory(worldId, territoryId);
    if (!t) throw new Error('Território de dominação inválido.');
    const chk = canConquer(territoryId);
    if (!chk.ok) {
        const msg = { no_domination: 'Você não tem uma dominação ativa.', conquered: 'Esse território já foi conquistado.', requires: 'Conquiste os territórios anteriores primeiro.' };
        throw new Error(msg[chk.reason] || 'Não é possível conquistar este território agora.');
    }
    const rng = makeRng(seed);
    const owned = getProfile().chars;
    const mine = team.map(m => applyProgress(catalog.find(x => x.id === m.id) || m, owned[m.id]));
    let teamA = mine, teamB = [], aiLevel = 2, bg = `world-${worldId}`, title = `Dominação — ${t.name}`, boss = null;

    if (t.bossFight && t.boss) {
        // boss fight de dominação: mais difícil
        const bm = bossMatch({ boss: t.boss, team: mine, aiLevel: 4 });
        teamA = bm.teamA; teamB = bm.teamB; aiLevel = bm.aiLevel; bg = bm.bg || bg; title = bm.title; boss = bm.boss;
    } else {
        const pool = await withNpcs(catalog);
        // apenas personagens/NPCs do mundo da dominação (sem fallback: outro mundo não entra)
        const source = worldPool(pool, worldId);
        if (!source.length) throw new Error(`Não há inimigos do mundo "${worldId}" disponíveis para este território.`);
        const size = Math.min(3, teamSizeFor(t.difficulty), source.length);
        const picks = sample(source, Math.max(1, size), rng).map(c => c.id);
        if (!picks.length) throw new Error('Não há inimigos disponíveis para este território.');
        const g = diffToG(t.difficulty);
        // Acompanha o nível do time do jogador: sem isso, um time já evoluído (pós-Azaroth)
        // enfrentaria inimigos de nível 2–6 e a Dominação ficaria trivial.
        const avgLv = Math.max(1, Math.round(mine.reduce((a, c) => a + (c.level || 1), 0) / Math.max(1, mine.length)));
        const targetLevel = Math.max(1, avgLv + (Number(t.difficulty) || 1) - 2);
        const bonusPts = Math.max(0, targetLevel - 1 - enemyPoints(g, false));
        teamB = buildEnemyTeam(source, picks, g, false, {}, bonusPts);
        aiLevel = Math.min(4, 2 + Math.max(0, (t.difficulty || 1) - 1)); // 2..4
    }

    setDominationTarget({ worldId, territoryId, name: t.name, bossFight: !!t.bossFight, at: Date.now(), result: null });
    return { teamA, teamB, aiLevel, bg, title, boss, territory: t };
}

// Paga/consolida o resultado da conquista (uma vez).
export function settleDomination(win) {
    if (!isDomination()) return null;
    let now = getDominationTarget();
    if (!now) return null;
    if (now.result) return now.result;
    const out = { win, worldId: now.worldId, territoryId: now.territoryId, name: now.name, coins: 0, conquered: false };
    if (win) {
        const r = conquerTerritory(now.territoryId);
        out.conquered = !!r.ok;
        out.coins = r.ok ? (r.coins || 0) : 0;
    }
    now.result = out;
    setDominationTarget(now);
    return out;
}
