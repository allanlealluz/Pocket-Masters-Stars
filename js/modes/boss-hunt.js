// js/boss-hunt.js — regras do Modo Boss Hunt. Funções puras: sem DOM, sem localStorage, sem rede.
// Um time (1 a 3 lutadores) enfrenta UM chefe com vida enorme, fases e habilidades próprias.
// Todo o balanceamento do modo está nas constantes abaixo.
import { applyProgress, enemySpent } from '../core/progression.js';
import { easeFighter } from '../core/balance.js';

// ----- escala do chefe -----
// O chefe tem muito mais vida que um lutador normal. Mais gente no time = mais vida e um pouco mais de ataque.
// Tudo é multiplicado por cima da ficha do JSON (json/bosses.json).
export const BOSS = {
    minTeam: 1, maxTeam: 3,
    // 3 contra 1: o time de caçadores concentra todos os esforços num único alvo — leve vantagem.
    hunterAtk: 1.05,       // +5% de ataque para a SUA equipe
    // ASCENSÃO: cada vitória conta como um piso a mais para a próxima caça. Vida +10% e ATK +3% por
    // vitória (teto 10) — o chefe que você derrotou uma vez já não é o mesmo na próxima vez.
    ascension: { hpPerWin: 0.20, atkPerWin: 0.03, maxLevel: 10 },
    // A vida do chefe acompanha o número de lutadores (cada um tem a própria energia, então o dano
    // do time cresce quase linear): 1 lutador = 40%, 2 = 70%, 3 = 100% da vida base.
    hpTeam: (n) => 0.40 + 0.30 * (Math.min(3, Math.max(1, n)) - 1),   // 0.40 · 0.70 · 1.00
    hpPerLevel: 0.05,      // +5% de vida por nível médio acima de 1 (o dano do time também cresce devagar)
    atkPerLevel: 0.05,     // +5% de ataque por nível médio acima de 1
    atkTeam: (n) => 0.90 + 0.05 * (Math.min(3, Math.max(1, n)) - 1),   // 0.90 · 0.95 · 1.00
    aiLevel: 3             // a IA do chefe joga no Difícil (3) — ver js/ai-levels.js
};

export const avgLevel = (team) => Math.max(1, Math.round(team.reduce((a, c) => a + (c.level || 1), 0) / Math.max(1, team.length)));

// Nível do chefe: acompanha o time, mas nunca fica abaixo de 1.
export const bossLevel = (avgLv) => Math.max(1, Math.round(avgLv));

// O quanto a ascensão vale em atributos (por nível) e em recompensa. Lê as constantes de BOSS.ascension.
export const ascensionMult = (wins) => { const n = Math.min(Math.max(0, Math.floor(Number(wins) || 0)), BOSS.ascension.maxLevel); return { hp: 1 + BOSS.ascension.hpPerWin * n, atk: 1 + BOSS.ascension.atkPerWin * n, level: n }; };

// Ficha final do chefe (antes de entrar no Battle). `boss` é uma entrada de json/bosses.json.
// `ascension` = número de vitórias contra este chefe (0..10), contagens só do modo Boss Hunt.
export function scaleBoss(boss, team, ascension = 0) {
    const size = Math.max(1, team.length);
    const lv = bossLevel(avgLevel(team));
    const asc = ascensionMult(ascension);
    const base = applyProgress(boss, { lv, spent: enemySpent(Math.max(0, lv - 1)) });
    const f = easeFighter(base, 'boss');
    const hpMult = BOSS.hpTeam(size) * (1 + BOSS.hpPerLevel * (lv - 1)) * asc.hp;
    const hp = Math.round((boss.maxHp ?? boss.hp ?? 300) * hpMult);
    const atk = Math.max(1, Math.round(f.atk * BOSS.atkTeam(size) * (1 + BOSS.atkPerLevel * (lv - 1)) * asc.atk));
    // mecânicas com números próprios (barras de luz) crescem só com o nível/team-sizing, não com a ascensão
    const lvGrowth = 1 + BOSS.hpPerLevel * (lv - 1);
    const mechanics = (f.mechanics || []).map(m => m.type === 'ward'
        ? { ...m, hp: Math.max(1, Math.round((Number(m.hp) || 40) * lvGrowth)) }
        : m);
    return { ...f, hp, maxHp: hp, atk, level: lv };
}

// Monta a luta inteira. `team` = seu time já com nível/pontos aplicados.
// `ascension` = vitórias que você já tem contra este chefe (teto BOSS.ascension.maxLevel).
export function bossMatch({ boss, team, aiLevel = BOSS.aiLevel, ascension = 0 }) {
    if (!boss) throw new Error('Boss Hunt: chefe não informado.');
    const asc = Math.min(Math.max(0, Math.floor(ascension) || 0), BOSS.ascension.maxLevel);
    const f = scaleBoss(boss, team, asc);
    const hunters = team.map(c => ({ ...c, atk: Math.max(1, Math.round((c.atk ?? 10) * BOSS.hunterAtk)) }));
    return {
        teamA: hunters,
        teamB: [f],
        avgLv: avgLevel(team),
        aiLevel,
        ascension: asc,
        boss: { id: boss.id, name: boss.name, icon: boss.icon || '👹', desc: boss.desc || '', phases: boss.phases || [] },
        bg: boss.bg || (boss.world ? `world-${boss.world}` : null),
        title: `Boss Hunt — ${boss.icon || '👹'} ${boss.name}${asc > 0 ? ` (Ascensão ${asc})` : ''}`
    };
}

// ----- recompensas -----
// Moedas e XP crescentes com o nível médio do time. A primeira vitória contra cada chefe paga um bônus único.
// ASCENSÃO: cada nível de ascensão (vitórias contra o mesmo chefe) dá +20% de moedas e XP.
export const REWARD = { coins: 120, coinsPerLevel: 45, xp: 150, xpPerLevel: 70, firstCoins: 150, firstXp: 100, ascensionPerLevel: 0.20 };

export function bossRewards({ boss, team, firstClear = false, ascension = 0 }) {
    const lv = avgLevel(team);
    const asc = Math.min(Math.max(0, Math.floor(ascension) || 0), BOSS.ascension.maxLevel);
    const mult = 1 + REWARD.ascensionPerLevel * asc;
    const coins = Math.round((REWARD.coins + REWARD.coinsPerLevel * lv) * mult) + (firstClear ? REWARD.firstCoins : 0);
    const xp = Math.round((REWARD.xp + REWARD.xpPerLevel * lv) * mult) + (firstClear ? REWARD.firstXp : 0);
    return {
        boss: boss?.id || null,
        coins,
        xp,
        first: !!firstClear,
        ascension: asc,
        ids: team.map(c => c.id)
    };
}

// Um chefe precisa de: id, nome, imagem e pelo menos 1 skill. (O JSON local pode ter chefes novos sem
// precisar de banco; o hub mostra exatamente o que existe.)
export const isValidBoss = (b) => !!(b && b.id && b.name && Array.isArray(b.skills) && b.skills.length);
