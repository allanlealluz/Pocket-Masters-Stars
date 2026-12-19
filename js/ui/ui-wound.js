// js/ui-wound.js — memória visual da FERIDA, derivada dos logs do snapshot.
// O motor já narra cada corte: "🩸 Nome sofreu FERIDA: -X ... (total Y%)!".
// Aqui só guardamos esse percentual para desenhar o "teto" perdido na barra de vida.
// Nada disso volta para o Battle: host e convidado leem os mesmos logs.

import { state } from '../game/state.js';

const HIT = /🩸\s*(.+?)\s+sofreu FERIDA.*?\(total\s*(\d+)%\)/i;
const CAP = /🩸\s*(.+?)\s+já está com a ferida no máximo\s*\((\d+)%\)/i;
const wounds = new Map();                       // nome do lutador -> fração cortada (0 a .5)
const seen = new Set();                         // mensagens já processadas (os logs se repetem a cada snapshot)
let lastSig = '';

export function resetWound() { wounds.clear(); seen.clear(); lastSig = ''; }

export function trackWounds() {
    const logs = state.logs || [];
    // Normalmente só o topo muda entre snaps; sem log novo não há ferida nova para ler.
    const sig = logs.length ? `${logs.length}|${logs[0]?.ts ?? ''}|${logs[0]?.m ?? ''}` : '';
    if (sig === lastSig) return;
    lastSig = sig;
    for (const l of logs) {
        const msg = l?.m || '';
        if (!msg || seen.has(msg)) continue;
        const m = HIT.exec(msg) || CAP.exec(msg);
        if (!m) continue;
        seen.add(msg);
        const pct = Math.max(0, Math.min(50, Number(m[2]) || 0)) / 100;
        const name = m[1];
        wounds.set(name, Math.max(wounds.get(name) || 0, pct));   // ferida só aumenta
    }
}

// Fração da vida máxima original que foi cortada (0 = sem ferida, .5 = teto).
export const woundPct = (name) => wounds.get(name) || 0;
