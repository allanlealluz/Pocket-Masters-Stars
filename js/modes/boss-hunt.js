// js/boss-hunt.js — regras do Modo Boss Hunt. Funções puras: sem DOM, sem localStorage, sem rede.
// Um time (1 a 3 lutadores) enfrenta UM chefe com vida enorme, fases e habilidades próprias.
// Todo o balanceamento do modo está nas constantes abaixo.
import { applyProgress, effectiveLevel, effectiveAvgLevel } from '../core/progression.js';
import { easeFighter } from '../core/balance.js';
import { maxBuildSpent } from '../core/build-allocation.js';

// ----- escala do chefe -----
// O chefe tem muito mais vida que um lutador normal. Mais gente no time = mais vida e um pouco mais de ataque.
// Tudo é multiplicado por cima da ficha do JSON (json/bosses.json).
export const BOSS = {
    minTeam: 1, maxTeam: 3,
    // 3 contra 1: o time de caçadores concentra todos os esforços num único alvo — leve vantagem.
    hunterAtk: 1.05,       // +5% de ataque para a SUA equipe
    // ASCENSÃO: cada vitória conta como um piso a mais para a próxima caça. Vida +25% e ATK +1% por
    // vitória (teto 15) — o chefe que você derrotou uma vez já não é o mesmo na próxima vez.
    // No teto (15/15) o chefe também desperta o PROTOCOLO FINAL: joga no nível de IA Mestre (4) com o
    // perfil calmo de chefe; as mecânicas pulsadas disparam em 75% do intervalo original (~33% mais
    // frequentes). É a curva de dificuldade do "conforme passa o jogo", sem transformar a luta numa
    // chuva de golpes: a Dilatação do Cthulhu demora a chegar no início e volta antes no teto.
    ascension: { hpPerWin: 0.30, atkPerWin: 0.01, maxLevel: 15, masterAi: 4, pulseMult: 0.75 },
    // PISO DE DIFICULDADE: o chefe não pode ser uma formalidade quando você vai sozinho.
    // O time ainda cresce com a energia de cada lutador, mas a faixa ficou bem mais estreita:
    // 1 lutador = 80%, 2 = 100%, 3 = 120% da vida base (antes era 40% / 70% / 100%).
    hpTeam: (n) => 0.80 + 0.20 * (Math.min(3, Math.max(1, n)) - 1),   // 0.80 · 1.00 · 1.20
    hpPerLevel: 0.05,      // +5% de vida por nível médio acima de 1 (o dano do time também cresce devagar)
    atkPerLevel: 0.03,     // +3% de ataque por nível médio acima de 1 (antes +5%: o dano subia demais)
    atkTeam: (n) => 0.95 + 0.05 * (Math.min(3, Math.max(1, n)) - 1),   // 0.95 · 1.00 · 1.05
    aiLevel: 3             // a IA do chefe joga no Difícil (3) — ver js/ai-levels.js
};

export const avgLevel = (team) => Math.max(1, Math.round(team.reduce((a, c) => a + (c.level || 1), 0) / Math.max(1, team.length)));

// Nível do chefe: acompanha o time, mas nunca fica abaixo de 1.
export const bossLevel = (avgLv) => Math.max(1, Math.round(avgLv));

// O quanto a ascensão vale em atributos (por nível) e em recompensa. Lê as constantes de BOSS.ascension.
export const ascensionMult = (wins) => { const n = Math.min(Math.max(0, Math.floor(Number(wins) || 0)), BOSS.ascension.maxLevel); return { hp: 1 + BOSS.ascension.hpPerWin * n, atk: 1 + BOSS.ascension.atkPerWin * n, level: n }; };

// Valores para o cartão do chefe no hub: vida/ataque da ficha já com o multiplicador da ascensão.
// (Nível e tamanho do time ainda entram na luta; ver scaleBoss.)
export const ascensionDisplay = (boss, wins = 0) => {
    const asc = ascensionMult(wins);
    return {
        level: asc.level,
        hp: Math.round((Number(boss?.hp ?? boss?.maxHp) || 0) * asc.hp),
        atk: Math.round((Number(boss?.atk) || 0) * asc.atk),
        hpMult: asc.hp,
        atkMult: asc.atk
    };
};

// Ficha final do chefe (antes de entrar no Battle). `boss` é uma entrada de json/bosses.json.
// `ascension` = número de vitórias contra este chefe (0..BOSS.ascension.maxLevel), contagens só do modo Boss Hunt.
export function scaleBoss(boss, team, ascension = 0) {
    const size = Math.max(1, team.length);
    const lv = bossLevel(avgLevel(team));
    const asc = ascensionMult(ascension);
    const base = applyProgress(boss, { lv, spent: maxBuildSpent(boss, Math.max(0, lv - 1)) });
    const f = easeFighter(base, 'boss');
    const hpMult = BOSS.hpTeam(size) * (1 + BOSS.hpPerLevel * (lv - 1)) * asc.hp;
    const hp = Math.round((boss.maxHp ?? boss.hp ?? 300) * hpMult);
    const atk = Math.max(1, Math.round(f.atk * BOSS.atkTeam(size) * (1 + BOSS.atkPerLevel * (lv - 1)) * asc.atk));
    // mecânicas com números próprios (barras de luz) crescem só com o nível/team-sizing, não com a ascensão
    const lvGrowth = 1 + BOSS.hpPerLevel * (lv - 1);
    // PROTOCOLO FINAL (teto de ascensão): as mecânicas pulsadas (ex.: Dilatação Temporal, ácido, engulf)
    // ficam mais frequentes — o intervalo cai para 75% do original (teto de 1s, "first" acompanha).
    const maxed = Math.floor(Number(ascension) || 0) >= BOSS.ascension.maxLevel;
    const mechanics = (f.mechanics || []).map(m => {
        if (m.type === 'ward') return { ...m, hp: Math.max(1, Math.round((Number(m.hp) || 40) * lvGrowth)) };
        if (maxed && m.type === 'pulse' && Number(m.every) > 0) {
            const every = Math.max(1, Math.ceil(Number(m.every) * BOSS.ascension.pulseMult));
            const first = Number(m.first) > 0 ? Math.max(1, Math.ceil(Number(m.first) * BOSS.ascension.pulseMult)) : m.first;
            return { ...m, every, ...(first !== undefined ? { first } : {}) };
        }
        return m;
    });
    return { ...f, hp, maxHp: hp, atk, level: lv, mechanics };
}

// Monta a luta inteira. `team` = seu time já com nível/pontos aplicados.
// `ascension` = vitórias que você já tem contra este chefe (teto BOSS.ascension.maxLevel).
// No teto o chefe joga no IA Mestre (4) com perfil calmo e as mecânicas pulsadas ficam ~33% mais frequentes.
export function bossMatch({ boss, team, aiLevel = BOSS.aiLevel, ascension = 0 }) {
    if (!boss) throw new Error('Boss Hunt: chefe não informado.');
    const asc = Math.min(Math.max(0, Math.floor(ascension) || 0), BOSS.ascension.maxLevel);
    const maxed = asc >= BOSS.ascension.maxLevel;      // PROTOCOLO FINAL: IA Mestre + mecânicas mais frequentes
    const finalAi = maxed ? BOSS.ascension.masterAi : aiLevel;
    const f = scaleBoss(boss, team, asc);
    const hunters = team.map(c => ({ ...c, atk: Math.max(1, Math.round((c.atk ?? 10) * BOSS.hunterAtk)) }));
    return {
        teamA: hunters,
        teamB: [f],
        avgLv: avgLevel(team),
        aiLevel: finalAi,
        ascension: asc,
        ascensionMax: maxed,
        boss: { id: boss.id, name: boss.name, icon: boss.icon || '👹', desc: boss.desc || '', phases: boss.phases || [] },
        bg: boss.bg || (boss.world ? `world-${boss.world}` : null),
        title: `Boss Hunt — ${boss.icon || '👹'} ${boss.name}${asc > 0 ? ` (Ascensão ${asc}${maxed ? ' 👑 PROTOCOLO FINAL' : ''})` : ''}`
    };
}

// ----- recompensas -----
// Moedas e XP crescentes com o nível médio do time. A primeira vitória contra cada chefe paga um bônus único.
// ASCENSÃO: cada nível de ascensão (vitórias contra o mesmo chefe) dá +20% de moedas e XP.
export const REWARD = { coins: 120, coinsPerLevel: 45, xp: 150, xpPerLevel: 70, firstCoins: 150, firstXp: 100, ascensionPerLevel: 0.20 };
export const WEAK_GAP = 3;        // nível efetivo 3+ abaixo da média (por raridade) ganha bônus
export const WEAK_XP_BONUS = 0.5; // +50% de XP, igual ao Coliseu

export function bossRewards({ boss, team, firstClear = false, ascension = 0 }) {
    const lv = avgLevel(team);
    const asc = Math.min(Math.max(0, Math.floor(ascension) || 0), BOSS.ascension.maxLevel);
    const mult = 1 + REWARD.ascensionPerLevel * asc;
    const coins = Math.round((REWARD.coins + REWARD.coinsPerLevel * lv) * mult) + (firstClear ? REWARD.firstCoins : 0);
    const xp = Math.round((REWARD.xp + REWARD.xpPerLevel * lv) * mult) + (firstClear ? REWARD.firstXp : 0);
    const avgEff = effectiveAvgLevel(team);
    const weak = team.filter(c => effectiveLevel(c) <= avgEff - WEAK_GAP).map(c => c.id);
    const weakXp = weak.length ? Math.round(xp * (1 + WEAK_XP_BONUS)) : xp;
    return {
        boss: boss?.id || null,
        coins,
        xp,
        weak,
        weakXp,
        first: !!firstClear,
        ascension: asc,
        ids: team.map(c => c.id).filter(id => !weak.includes(id))
    };
}

// Um chefe precisa de: id, nome, imagem e pelo menos 1 skill. (O JSON local pode ter chefes novos sem
// precisar de banco; o hub mostra exatamente o que existe.)
export const isValidBoss = (b) => !!(b && b.id && b.name && Array.isArray(b.skills) && b.skills.length);
