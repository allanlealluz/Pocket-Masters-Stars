export const RULES = {
    Comum:    { pts: 10, maxLv: 20, db: 'normal' },
    Raro:     { pts: 15, maxLv: 15, db: 'rare' },
    Epico:    { pts: 20, maxLv: 10, db: 'epic' },
    Lendario: { pts: 30, maxLv: 5,  db: 'legendary' }
};

// valor inicial de cada atributo e quanto 1 ponto dá
export const BASE   = { vida: 10, atq: 5, esq: 1, crit: 1 };
export const PER_PT = { vida: 5,  atq: 1, esq: 5, crit: 5 };

export const OLD_CRIT_ESQ_PER_PT = 2;

export const CRIT_DMG = 2.0;

// Tetos (em %) da chance de esquivar e da chance de crítico NO COMBATE.
// Passou disso, não conta: esquiva nunca é garantida e crítico nunca é garantido.
export const EVA_CAP  = 75;
export const CRIT_CAP = 75;

// Chance real (0 a 1), já somando base + pontos + buffs. Quem usa: engine/skill.js e engine/ai.js.
export const evaChance  = (eva)  => Math.max(0, Math.min(EVA_CAP,  eva))  / 100;
export const critChance = (crit) => Math.max(0, Math.min(CRIT_CAP, crit)) / 100;