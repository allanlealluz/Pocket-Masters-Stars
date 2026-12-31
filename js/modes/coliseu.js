// js/coliseu.js — regras do Modo Coliseu. Funções puras: sem DOM, sem localStorage, sem rede.
// Todo o balanceamento do modo (ritmo, dificuldade progressiva, ciclos, campeões, recompensas) está nas constantes abaixo.
import { applyProgress, enemySpent, rarityKey, maxLevel, effectiveLevel, effectiveAvgLevel } from '../core/progression.js';
import { RULES } from '../engine/arena.js';
import { easeFighter } from '../core/balance.js';

// ----- ritmo -----
export const CHAMPION_EVERY = 5;        // a cada N lutas aparece um campeão
export const CYCLE_LEN = 50;            // um CICLO tem 50 lutas (10 campeões). Vencer a luta 50 começa o próximo ciclo
export const RESET_ON_LOSS = false;     // true = perder volta a rodada para a luta 1; false = só não avança

// ----- dificuldade progressiva -----
// "f" = número da luta dentro do ciclo (começa em 0 na luta 1). Tudo abaixo vale POR CIMA dos outros critérios
// (nível médio do seu time, raridade, "easeFighter" etc.). Luta 1 do ciclo 1 = exatamente como era antes.
export const RAMP = {
    lvEvery: 5,            // +1 nível nos inimigos a cada N lutas
    lvPerCycle: 6,         // +N níveis em TODAS as lutas a cada ciclo concluído
    statPerFight: 0.005,   // +0,5% de vida/ataque por luta (luta 50 ≈ +25%)
    statPerCycle: 0.12,    // +12% de vida/ataque por ciclo concluído
    critEvaShare: 0.5,     // crítico/esquiva sobem só metade desse percentual...
    critEvaMax: 60,        // ...e a rampa nunca leva além deste valor (o teto do combate é 75)
    rarityFrom: 15,        // a partir da luta N começa a chance de o rival vir de raridade acima da sua
    rarityPerFight: 1 / 80,
    rarityPerCycle: 0.4,
    rarityMaxChance: 0.8,
    championLvShare: 0.8   // campeão recebe 80% do bônus de nível (o resto vem da escala de chefe)
};

// Nível de dificuldade da IA (1 a 4, ver ai-levels.js): sobe com a luta e com o ciclo. Campeão é um nível acima.
export function aiLevelFor(fight, cycle = 0, champion = false) {
    const base = 2 + (fight >= 13 ? 1 : 0) + (fight >= 31 ? 1 : 0) + cycle;
    return clamp(base + (champion ? 1 : 0), 2, 4);
}

export function difficulty(fight, cycle = 0) {
    const f = Math.max(1, fight) - 1;
    return {
        lvBonus: Math.floor(f / RAMP.lvEvery) + cycle * RAMP.lvPerCycle,
        mult: 1 + f * RAMP.statPerFight + cycle * RAMP.statPerCycle,
        bumpChance: clamp((f + 1 - RAMP.rarityFrom) * RAMP.rarityPerFight + cycle * RAMP.rarityPerCycle, 0, RAMP.rarityMaxChance)
    };
}

// Aplica o multiplicador de dificuldade (depois do easeFighter). mult <= 1 = não mexe.
export function rampFighter(c, mult) {
    if (!(mult > 1)) return c;
    const hp = Math.max(1, Math.round((c.maxHp ?? c.hp) * mult));
    const soft = 1 + (mult - 1) * RAMP.critEvaShare;
    const lift = (v) => Math.min(Math.round(v * soft), Math.max(v, RAMP.critEvaMax));
    return { ...c, hp, maxHp: hp, atk: Math.max(1, Math.round(c.atk * mult)), crit: lift(c.crit), eva: lift(c.eva) };
}

// Número "corrido" (1, 2, ... 51, 52) -> { cycle, fight }. Usado para migrar rodadas salvas antes dos ciclos.
export const splitFight = (n) => {
    const k = Math.max(1, Math.floor(n) || 1);
    return { cycle: Math.floor((k - 1) / CYCLE_LEN), fight: ((k - 1) % CYCLE_LEN) + 1 };
};

// ----- campeão -----
// Campeão do Coliseu é um chefe de verdade: vida bem acima de um lutador comum e ataque reforçado.
export const CHAMPION_LEVEL_BONUS = 1;
export const championHpMult = (teamSize) => 2.6 + 0.65 * teamSize;
export const CHAMPION_ATK_MULT = 1.35;

// ----- recompensas -----
//   moedas = (coinsBase + coinsPerLevel × nível médio + coinsPerFight × nº da luta) × campeão × tamanho do time × ciclo
//   XP     = (xpBase + xpPerLevel × nível médio + xpPerFight × nº da luta) × campeão × tamanho do time × ciclo
//   ciclo  = 1 + cycleMult × ciclos já concluídos (ciclos mais difíceis pagam mais)
//   cycleClearCoins × (ciclo + 1) = bônus extra por derrotar o campeão da luta 50
//   poeira = championDust por campeão derrotado + cycleClearDust extra na luta 50 (prêmio garantido,
//            independente de o personagem/artefato já ser seu)
export const REWARD = {
    coinsBase: 30, coinsPerLevel: 6, coinsPerFight: 5, fightCap: CYCLE_LEN,
    xpBase: 40, xpPerLevel: 10, xpPerFight: 3,
    size: { 1: 1.4, 2: 1.2, 3: 1 },
    cycleMult: 0.5, cycleClearCoins: 500,
    championDust: 1, cycleClearDust: 3
};
export const WEAK_GAP = 3;              // lutador 3+ NÍVEIS EFETIVOS abaixo da média do time...
export const WEAK_XP_BONUS = 0.5;       // ...ganha +50% de XP (é o que faz os fracos subirem)
export const CHAMPION_COINS_MULT = 5;
export const CHAMPION_XP_MULT = 3;

const ORDER = ['normal', 'rare', 'epic', 'legendary'];
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export const isChampionFight = (fight) => fight > 0 && fight % CHAMPION_EVERY === 0;

// 10 campeões por ciclo, na ordem da lista (campeoes.json, campo "order").
// Ciclo 1 usa os campeões 1-10, ciclo 2 os 11-20... e volta ao começo quando a lista acaba.
export const championFor = (fight, champions, cycle = 0) => {
    const perCycle = CYCLE_LEN / CHAMPION_EVERY;
    const slot = Math.floor(fight / CHAMPION_EVERY) - 1;
    return champions[(cycle * perCycle + slot) % champions.length];
};

export const avgLevel = (team) => Math.max(1, Math.round(team.reduce((a, c) => a + (c.level || 1), 0) / team.length));

// sorteia a dinâmica da arena (não repete a da luta anterior; "Trancados" só com 2+ lutadores)
export function pickRule(rng, { teamSize = 3, last = null } = {}) {
    const ids = Object.keys(RULES).filter(id => id !== last && (RULES[id].minTeam || 1) <= teamSize);
    return rng.pick(ids);
}

// Um rival para cada lutador seu: mesma raridade (ou a mais próxima que existir; com a dificuldade subindo pode vir
// uma acima), nível = média do time ± 1 + bônus da luta/ciclo, pontos distribuídos como nos inimigos do Modo História.
export function buildOpponents({ pool, team, rng, avg, fight = 1, cycle = 0 }) {
    const mine = new Set(team.map(c => c.id)), used = new Set();
    const D = difficulty(fight, cycle);
    return team.map(c => {
        const bump = D.bumpChance > 0 && rng.chance(D.bumpChance) ? 1 : 0;
        const want = Math.min(ORDER.length - 1, ORDER.indexOf(rarityKey(c.rarity)) + bump);
        const byDistance = [...ORDER].sort((x, y) => Math.abs(ORDER.indexOf(x) - want) - Math.abs(ORDER.indexOf(y) - want));
        const free = (p) => !p.champion && !used.has(p.id) && !mine.has(p.id);
        let cands = [];
        for (const r of byDistance) { cands = pool.filter(p => free(p) && rarityKey(p.rarity) === r); if (cands.length) break; }
        if (!cands.length) cands = pool.filter(p => !p.champion && !used.has(p.id));
        const pick = rng.pick(cands);
        used.add(pick.id);
        const lv = clamp(avg + D.lvBonus + rng.pick([-1, 0, 0, 1]), 1, maxLevel(rarityKey(pick.rarity)));
        const f = applyProgress(pick, { lv, spent: enemySpent(lv - 1) });
        return rampFighter(pick.npc ? easeFighter(f, 'npc') : f, D.mult);
    });
}

// Monta a luta inteira. `team` = seu time já com nível/pontos aplicados. Devolve o que o Battle precisa.
// fight = luta dentro do ciclo (1-50); cycle = ciclos já concluídos (0 = primeiro).
export function coliseuMatch({ team, pool, champions, fight, rng, lastRule = null, cycle = 0 }) {
    const avg = avgLevel(team), D = difficulty(fight, cycle);
    const champ = isChampionFight(fight) ? championFor(fight, champions, cycle) : null;
    const tag = `Ciclo ${cycle + 1} · Luta ${fight}`;

    if (champ) {
        const lv = Math.max(3, avg + CHAMPION_LEVEL_BONUS + Math.round(D.lvBonus * RAMP.championLvShare));
        const f = rampFighter(easeFighter(applyProgress(champ, { lv, spent: enemySpent(lv - 1) }), 'champion'), D.mult);
        const hp = Math.round(f.maxHp * championHpMult(team.length));
        const atk = Math.max(1, Math.round(f.atk * CHAMPION_ATK_MULT));

        return {
            teamA: team, teamB: [{ ...f, hp, maxHp: hp, atk }], avgLv: avg, aiLevel: aiLevelFor(fight, cycle, true), champion: champ,
            arena: { rule: champ.rule, champion: { id: champ.id, name: champ.name, icon: champ.icon, desc: champ.desc } },
            bg: champ.bg || 'coliseu',          // campeão pode ter fundo próprio (js/arena-bg.js)
            title: `Coliseu — ${tag} · 👑 ${champ.name}`
        };
    }
    return {
        teamA: team, teamB: buildOpponents({ pool, team, rng, avg, fight, cycle }), avgLv: avg, aiLevel: aiLevelFor(fight, cycle), champion: null,
        arena: { rule: pickRule(rng, { teamSize: team.length, last: lastRule }), champion: null },
        bg: 'coliseu',
        title: `Coliseu — ${tag}`
    };
}

// Moedas e XP de uma vitória. `team` = [{ id, level }] do seu time no início da luta.
export function rewardsFor({ fight, champion, avgLv, team, cycle = 0 }) {
    const R = REWARD, size = R.size[team.length] ?? 1, cm = 1 + R.cycleMult * cycle;
    const cycleClear = !!(champion && fight >= CYCLE_LEN);
    const cycleBonus = cycleClear ? R.cycleClearCoins * (cycle + 1) : 0;
    const coins = Math.round((R.coinsBase + R.coinsPerLevel * avgLv + R.coinsPerFight * Math.min(fight, R.fightCap)) * (champion ? CHAMPION_COINS_MULT : 1) * size * cm) + cycleBonus;
    const xp = Math.round((R.xpBase + R.xpPerLevel * avgLv + R.xpPerFight * Math.min(fight, R.fightCap)) * (champion ? CHAMPION_XP_MULT : 1) * size * cm);
    // Poeira estelar garantida: todo campeão dá 1; fechar o ciclo (luta 50) dá um extra.
    const dust = (champion ? R.championDust : 0) + (cycleClear ? R.cycleClearDust : 0);
    // Nível efetivo por raridade: lendário 5 (máximo) não conta como "baixo".
    const avgEff = effectiveAvgLevel(team);
    const weak = team.filter(c => effectiveLevel(c) <= avgEff - WEAK_GAP).map(c => c.id);
    return { coins, cycleBonus, xp, dust, weakXp: Math.round(xp * (1 + WEAK_XP_BONUS)), weak, normal: team.filter(c => !weak.includes(c.id)).map(c => c.id) };
}