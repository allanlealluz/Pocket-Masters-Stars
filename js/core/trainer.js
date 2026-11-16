// js/trainer.js — regras do Treinador (Modo História). Funções puras: sem DOM e sem localStorage.
// Todo o balanceamento está em TRAINER.
import { rarityKey, maxLevel, xpToNext } from './progression.js';

export const TRAINER = {
    slots: 1,            // quantos personagens podem treinar ao mesmo tempo
    maxLevels: 5,        // máximo de níveis por treino (a tela oferece de 1 a isto)
    minTeam: 3,          // personagens que precisam ficar disponíveis (o seletor exige 3)
    priceK: 1.5,         // preço = soma do XP de cada nível x priceK x priceMult x multiplicador da raridade
    priceMult: 0.7,      // TREINO MAIS BARATO: o despertar virou o grande capricho do Treinador, então o treino tradicional deixou de ser proibitivo
    rarityMult: { normal: 1, rare: 1.5, epic: 2, legendary: 3 },
    winsPerLevel: 1      // vitórias no Modo História por nível treinado (o personagem volta depois delas)
};

// e = entrada do perfil: { r, lv, xp, spent }
export const maxLevels = (e) => Math.max(0, Math.min(TRAINER.maxLevels, maxLevel(e.r) - e.lv));

// Cada nível custa o XP que o jogo pede para sair dele, então os últimos níveis são mais caros.
export function trainingCost(e, n) {
    let sum = 0;
    for (let i = 0; i < n; i++) sum += xpToNext(e.lv + i);
    return Math.round(sum * TRAINER.priceK * TRAINER.priceMult * (TRAINER.rarityMult[rarityKey(e.r)] ?? 1));
}

export const trainingWins = (n) => Math.max(1, n * TRAINER.winsPerLevel);