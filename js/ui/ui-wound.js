// js/ui-wound.js — memória visual da FERIDA, derivada dos logs do snapshot.
// O motor já narra cada corte: "🩸 Nome sofreu FERIDA: -X ... (total Y%)!".
// Aqui só guardamos esse percentual para desenhar o "teto" perdido na barra de vida.
// Nada disso volta para o Battle: host e convidado leem os mesmos logs.

import { state } from '../game/state.js';

const HIT = /🩸\s*(.+?)\s+sofreu FERIDA.*?\(total\s*(\d+)%\)/i;
const CAP = /🩸\s*(.+?)\s+já está com a ferida no máximo\s*\((\d+)%\)/i;
const wounds = new Map();                       // nome do lutador -> fração cortada (0 a .5)

export function resetWound() { wounds.clear(); }

export function trackWounds() {
    for (const l of state.logs || []) {
        const m = HIT.exec(l?.m || '') || CAP.exec(l?.m || '');
        if (!m) continue;
        const pct = Math.max(0, Math.min(50, Number(m[2]) || 0)) / 100;
        const name = m[1];
        wounds.set(name, Math.max(wounds.get(name) || 0, pct));   // ferida só aumenta
    }
}

// Fração da vida máxima original que foi cortada (0 = sem ferida, .5 = teto).
export const woundPct = (name) => wounds.get(name) || 0;
