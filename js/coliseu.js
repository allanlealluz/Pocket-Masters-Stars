// js/coliseu.js — regras do Modo Coliseu. Funções puras: sem DOM, sem localStorage, sem rede.
// Todo o balanceamento do modo (frequência do campeão, bônus de XP, vida do campeão, recompensas) está nas constantes abaixo.
import { applyProgress, enemySpent, rarityKey, maxLevel } from './progression.js';
import { RULES } from './engine/arena.js';
import { easeFighter } from './balance.js';

// ----- ritmo -----
export const CHAMPION_EVERY = 5;        // a cada N lutas aparece um campeão
export const RESET_ON_LOSS = false;     // true = perder volta a rodada para a luta 1; false = só não avança
// ----- campeão -----

export const CHAMPION_LEVEL_BONUS = 1;                               // era 2
export const championHpMult = (teamSize) => 1.5 + 0.4 * teamSize;  
// ----- recompensas -----
//   moedas = (coinsBase + coinsPerLevel × nível médio + coinsPerFight × nº da luta) × campeão × tamanho do time
//   XP     = (xpBase + xpPerLevel × nível médio) × campeão × tamanho do time        (não depende do nº da luta)
//   size   = bônus por lutar com MENOS lutadores (o rival também fica menor, mas o risco é maior)
export const REWARD = {
    coinsBase: 20, coinsPerLevel: 4, coinsPerFight: 3, fightCap: 40,
    xpBase: 30, xpPerLevel: 8,
    size: { 1: 1.4, 2: 1.2, 3: 1 }
};
export const WEAK_GAP = 3;              // lutador 3+ níveis abaixo da média do time...
export const WEAK_XP_BONUS = 0.5;       // ...ganha +50% de XP (é o que faz os fracos subirem)
export const CHAMPION_COINS_MULT = 5;
export const CHAMPION_XP_MULT = 3;

const ORDER = ['normal', 'rare', 'epic', 'legendary'];
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export const isChampionFight = (fight) => fight > 0 && fight % CHAMPION_EVERY === 0;
export const championFor = (fight, champions) => champions[(Math.floor(fight / CHAMPION_EVERY) - 1) % champions.length];

export const avgLevel = (team) => Math.max(1, Math.round(team.reduce((a, c) => a + (c.level || 1), 0) / team.length));

// sorteia a dinâmica da arena (não repete a da luta anterior; "Trancados" só com 2+ lutadores)
export function pickRule(rng, { teamSize = 3, last = null } = {}) {
    const ids = Object.keys(RULES).filter(id => id !== last && (RULES[id].minTeam || 1) <= teamSize);
    return rng.pick(ids);
}

// Um rival para cada lutador seu: mesma raridade (ou a mais próxima que existir), nível = média do time ±1,
// com os pontos distribuídos como nos inimigos do Modo História.
export function buildOpponents({ pool, team, rng, avg }) {
    const mine = new Set(team.map(c => c.id)), used = new Set();
    return team.map(c => {
        const want = ORDER.indexOf(rarityKey(c.rarity));
        const byDistance = [...ORDER].sort((x, y) => Math.abs(ORDER.indexOf(x) - want) - Math.abs(ORDER.indexOf(y) - want));
        const free = (p) => !p.champion && !used.has(p.id) && !mine.has(p.id);
        let cands = [];
        for (const r of byDistance) { cands = pool.filter(p => free(p) && rarityKey(p.rarity) === r); if (cands.length) break; }
        if (!cands.length) cands = pool.filter(p => !p.champion && !used.has(p.id));
        const pick = rng.pick(cands);
        used.add(pick.id);
        const lv = clamp(avg + rng.pick([-1, 0, 0, 1]), 1, maxLevel(rarityKey(pick.rarity)));
        const f = applyProgress(pick, { lv, spent: enemySpent(lv - 1) });
        return pick.npc ? easeFighter(f, 'npc') : f;
    });
}

// Monta a luta inteira. `team` = seu time já com nível/pontos aplicados. Devolve o que o Battle precisa.
export function coliseuMatch({ team, pool, champions, fight, rng, lastRule = null }) {
    const avg = avgLevel(team);
    const champ = isChampionFight(fight) ? championFor(fight, champions) : null;

    if (champ) {
        const lv = Math.max(3, avg + CHAMPION_LEVEL_BONUS);
        const f = easeFighter(applyProgress(champ, { lv, spent: enemySpent(lv - 1) }), 'champion');
        const hp = Math.round(f.maxHp * championHpMult(team.length));
        
        return {
            teamA: team, teamB: [{ ...f, hp, maxHp: hp }], avgLv: avg, aiLevel: 3, champion: champ,
            arena: { rule: champ.rule, champion: { id: champ.id, name: champ.name, mech: champ.mech, icon: champ.icon, desc: champ.desc } },
            title: `Coliseu — 👑 ${champ.name}`
        };
    }
    return {
        teamA: team, teamB: buildOpponents({ pool, team, rng, avg }), avgLv: avg, aiLevel: 2, champion: null,
        arena: { rule: pickRule(rng, { teamSize: team.length, last: lastRule }), champion: null },
        title: `Coliseu — Luta ${fight}`
    };
}

// Moedas e XP de uma vitória. `team` = [{ id, level }] do seu time no início da luta.
export function rewardsFor({ fight, champion, avgLv, team }) {
    const R = REWARD, size = R.size[team.length] ?? 1;
    const coins = Math.round((R.coinsBase + R.coinsPerLevel * avgLv + R.coinsPerFight * Math.min(fight, R.fightCap)) * (champion ? CHAMPION_COINS_MULT : 1) * size);
    const xp = Math.round((R.xpBase + R.xpPerLevel * avgLv) * (champion ? CHAMPION_XP_MULT : 1) * size);
    const weak = team.filter(c => c.level <= avgLv - WEAK_GAP).map(c => c.id);
    return { coins, xp, weakXp: Math.round(xp * (1 + WEAK_XP_BONUS)), weak, normal: team.filter(c => !weak.includes(c.id)).map(c => c.id) };
}