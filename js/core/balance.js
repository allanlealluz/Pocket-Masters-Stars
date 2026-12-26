export const RULES = {
    Comum:    { pts: 10, maxLv: 20, db: 'normal' },
    Raro:     { pts: 15, maxLv: 15, db: 'rare' },
    Epico:    { pts: 20, maxLv: 10, db: 'epic' },
    Lendario: { pts: 25, maxLv: 5,  db: 'legendary' }
};

// valor inicial de cada atributo e quanto 1 ponto dá
export const BASE   = { vida: 10, atq: 5, esq: 1, crit: 1 };
export const PER_PT = { vida: 5,  atq: 1, esq: 5, crit: 5 };

export const OLD_CRIT_ESQ_PER_PT = 2;

export const CRIT_DMG = 2.0;

// Tetos (em %) da chance de esquivar e da chance de crítico NO COMBATE.
// Passou disso, não conta: esquiva nunca é garantida e crítico nunca é garantido.
export const EVA_CAP  = 76;
export const CRIT_CAP = 76;

// Chance real (0 a 1), já somando base + pontos + buffs. Quem usa: engine/skill.js e engine/ai.js.
export const evaChance  = (eva)  => Math.max(0, Math.min(EVA_CAP,  eva))  / 100;
export const critChance = (crit) => Math.max(0, Math.min(CRIT_CAP, crit)) / 100;

// Dano que escala com vida (Juízo, Vingança e % da vida máxima) é limitado quando um chefe
// está envolvido: a barra de um chefe é muito maior, então o bônus viraria multiplicador solto.
// Mesma eficiência (30%) tanto quando o chefe ATACA quanto quando ele é o alvo.
export const isBossFighter = (f) =>
    f?.boss === true || f?.tier === 'boss' || f?.rarity === 'boss' || f?.role === 'boss'
    || f?.champion === true || f?.tier === 'champion';
export const hpBonusFactor = (attacker, target) =>
    isBossFighter(attacker) || isBossFighter(target) ? 0.3 : 1;

// ---- Facilidade dos inimigos ----
// Multiplicadores aplicados POR CIMA da ficha (vale para JSON e banco). 1 = como está na ficha.
// npc = inimigos comuns · boss = chefes do Modo História · champion = campeões do Coliseu
export const EASE = {
    npc:      { hp: 0.80, atk: 0.85, crit: 0.85, eva: 0.85 },
    boss:     { hp: 0.80, atk: 0.85, crit: 0.85, eva: 0.85 },
    champion: { hp: 0.85, atk: 0.85, crit: 0.85, eva: 0.85 }
};

export function easeFighter(c, kind) {
    const m = EASE[kind];
    if (!m) return c;
    const r = (v, k) => Math.round((Number(v) || 0) * k);
    const hp = Math.max(1, r(c.maxHp ?? c.hp, m.hp));
    const out = { ...c, hp, maxHp: hp, atk: Math.max(1, r(c.atk, m.atk)), crit: r(c.crit, m.crit), eva: r(c.eva, m.eva) };
    // Chefes/minichefes escalados pelo motor precisam carregar a marca canônica de chefe
    // (imunidades, ferida, controle, escala de vida...). Sem alterar os multiplicadores.
    if (kind === 'boss') return { ...out, boss: true, tier: 'boss' };
    // Campeão do Coliseu é chefe de verdade, mas mantém a identidade de campeão.
    if (kind === 'champion') return { ...out, boss: true, champion: true, tier: out.tier || 'champion' };
    return out;
}