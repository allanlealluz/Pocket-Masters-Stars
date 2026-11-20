// js/core/threat.js — cálculo de ameaça de uma Fortaleza / território.
//
// A ameaça mede o quanto a defesa é perigosa. O número cru do nível não bastava:
// cada raridade tem um teto diferente (comum 20, raro 15, épico 10, lendário 5),
// então um lendário nível 5 — que já está no MÁXIMO — parecia mais fraco que um
// comum nível 15. Agora usamos o NÍVEL EFETIVO (progresso na escala comum) e só
// depois somos pequenos bônus de raridade base, pontos distribuídos e despertares.
//
// Uso: threatLevel(guards, catalog) → { total, label, color, guards: [{id, level, effective, rarity, threat}] }
import { rarityKey, effectiveLevel, spentTotal } from './progression.js';

// Vantagem de atributos BASE da raridade (fora do progresso de nível).
const RARITY_BONUS = { normal: 0, rare: 1, epic: 2, legendary: 3 };

export function rarityMult(key) {
    // mantido por compatibilidade: agora a raridade entra pelo nível efetivo + bônus abaixo
    return 1 + (RARITY_BONUS[rarityKey(key)] || 0) * 0.5;
}

const awakeCount = (g) => Object.values(g?.awake || {}).filter(Boolean).length;

// Calcula a ameaça de um conjunto de guardiões/defensores.
// guards: array de { id, lv|level, spent, awake, rarity? } (como vem da base pública)
// catalog: lista de fichas do catálogo (para resolver a raridade e o nome)
export function threatLevel(guards, catalog) {
    if (!guards || !guards.length) {
        return { total: 0, label: 'Sem defesa', color: '#8b8b99', guards: [] };
    }

    const details = guards.map(g => {
        const ficha = (catalog || []).find(c => c.id === g.id) || null;
        const rarity = ficha ? rarityKey(ficha.rarity) : rarityKey(g.rarity || 'normal');
        const lv = Math.max(1, Number(g.lv ?? g.level) || 1);
        const effective = effectiveLevel({ lv, rarity });
        const pts = Math.min(spentTotal(g), Math.max(0, lv - 1));  // pontos realmente distribuídos
        const threat = Math.round((effective + (RARITY_BONUS[rarity] || 0) + pts * 0.2 + awakeCount(g)) * 10) / 10;
        return { id: g.id, name: ficha?.name || g.name || g.id, level: lv, effective, rarity, threat };
    });

    const total = details.reduce((a, d) => a + d.threat, 0);

    let label, color;
    if (total < 10) { label = 'Baixa'; color = '#55efc4'; }
    else if (total < 25) { label = 'Moderada'; color = '#f1c40f'; }
    else if (total < 50) { label = 'Alta'; color = '#ff7675'; }
    else { label = 'Extrema'; color = '#ff4757'; }

    return { total: Math.round(total * 10) / 10, label, color, guards: details };
}

// Regra da Fortaleza: uma defesa muito abaixo da sua não vale o ataque.
// Só bloqueia quando VOCÊ tem ameaça (> 0) e a dela é menor que a metade da sua.
export function isTooWeak(defenderThreat, attackerThreat) {
    const mine = Number(attackerThreat) || 0;
    const theirs = Number(defenderThreat) || 0;
    return mine > 0 && theirs < mine / 2;
}

export const TOO_WEAK_MSG = 'Muito fraca para você: a ameaça dela é menor que a metade da sua.';

// Formata a ameaça para exibição compacta (ex.: "⚡ 45.0 — Alta")
export function formatThreat(threat) {
    if (!threat) return '';
    return `⚡ ${threat.total} — ${threat.label}`;
}
