// js/core/threat.js — cálculo de ameaça de uma Fortaleza.
//
// A ameaça é baseada no nível e raridade dos guardiões: um lendário nível 5 é bem mais
// ameaçador que um comum nível 5. A fórmula pondera raridade como multiplicador.
//
// Uso: threatLevel(guards, catalog) → { total, label, color, guards: [{id, level, rarity, threat}] }
import { rarityKey } from './progression.js';

const RARITY_MULT = {
    normal: 1.0,
    rare: 1.5,
    epic: 2.0,
    legendary: 3.0
};

export function rarityMult(rarityKey) {
    return RARITY_MULT[rarityKey] || 1.0;
}

// Calcula a ameaça de um conjunto de guardiões.
// guards: array de { id, lv, spent, awake } (como vem do target da base pública)
// catalog: lista de fichas do catálogo (para resolver raridade)
export function threatLevel(guards, catalog) {
    if (!guards || !guards.length) return { total: 0, label: 'Sem guardiões', color: '#8b8b99', guards: [] };

    const details = guards.map(g => {
        const ficha = (catalog || []).find(c => c.id === g.id) || null;
        const rarity = ficha ? rarityKey(ficha.rarity) : 'normal';
        const lv = Math.max(1, Number(g.lv) || 1);
        const mult = rarityMult(rarity);
        const threat = Math.round(lv * mult * 10) / 10;
        return { id: g.id, name: ficha?.name || g.id, level: lv, rarity, threat };
    });

    const total = details.reduce((a, d) => a + d.threat, 0);

    // Classificação de nível de ameaça
    let label, color;
    if (total < 10) { label = 'Baixa'; color = '#55efc4'; }
    else if (total < 25) { label = 'Moderada'; color = '#f1c40f'; }
    else if (total < 50) { label = 'Alta'; color = '#ff7675'; }
    else { label = 'Extrema'; color = '#ff4757'; }

    return { total: Math.round(total * 10) / 10, label, color, guards: details };
}

// Formata a ameaça para exibição compacta (ex.: "⚡ 45.0 — Alta")
export function formatThreat(threat) {
    if (!threat) return '';
    return `⚡ ${threat.total} — ${threat.label}`;
}