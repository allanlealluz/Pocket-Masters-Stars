// js/balance.js — fonte única das regras de pontos e do balanceamento.
// Mexeu aqui, mexeu no criador, na migração e no combate.

export const RULES = {
    Comum:    { pts: 10, maxLv: 20, db: 'normal' },
    Raro:     { pts: 20, maxLv: 15, db: 'rare' },
    Epico:    { pts: 30, maxLv: 10, db: 'epic' },
    Lendario: { pts: 40, maxLv: 5,  db: 'legendary' }
};

// valor inicial de cada atributo e quanto 1 ponto dá
export const BASE   = { vida: 10, atq: 5, esq: 1, crit: 1 };
export const PER_PT = { vida: 5,  atq: 1, esq: 5, crit: 5 };   // antes: esq 2 e crit 2

export const OLD_CRIT_ESQ_PER_PT = 2;   

export const CRIT_DMG = 2.0;   
export const EVA_CAP  = 75;   