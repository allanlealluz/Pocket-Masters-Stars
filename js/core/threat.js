// js/core/threat.js — cálculo de ameaça de uma Fortaleza / território.
//
// Ameaça considera: nível efetivo (nível+raridade), raridade base, pontos distribuídos,
// despertares, quantidade de defensores, artefato de defesa e defesas estruturais da fortaleza.
//
// Uso: threatLevel(guards, catalog, opts?) → { total, label, color, guards, extras }
import { rarityKey, effectiveLevel, spentTotal } from './progression.js';

// Vantagem de atributos BASE da raridade (fora do progresso de nível).
const RARITY_BONUS = { normal: 0, rare: 1, epic: 3, legendary: 6 };
const STRUCT_THREAT = { balista_muralha: 8, torre_arcana: 10, canhao_guerra: 12 };

export function rarityMult(key) {
    // mantido por compatibilidade: agora a raridade entra pelo nível efetivo + bônus abaixo
    return 1 + (RARITY_BONUS[rarityKey(key)] || 0) * 0.5;
}

const awakeCount = (g) => Object.values(g?.awake || {}).filter(Boolean).length;
const normDefenses = (opts = {}) => {
    const list = Array.isArray(opts.fortressDefenses) ? opts.fortressDefenses
        : (opts.fortressDefense ? [opts.fortressDefense] : []);
    return list.filter(d => d && d.id);
};

function structThreat(defenses = []) {
    let total = 0;
    const details = [];
    for (const d of defenses) {
        const max = Math.max(1, Number(d.maxDurability) || 100);
        const dur = Math.max(0, Math.min(max, Number(d.durability) || 0));
        const broken = dur <= 0;
        const base = STRUCT_THREAT[d.id] || 6;
        const durabilityFactor = broken ? 0 : (0.4 + 0.6 * (dur / max)); // quebrada não conta
        const value = Math.round(base * durabilityFactor * 10) / 10;
        total += value;
        details.push({ id: d.id, durability: dur, maxDurability: max, broken, threat: value });
    }
    return { total: Math.round(total * 10) / 10, details };
}

// Calcula a ameaça de um conjunto de guardiões/defensores.
// guards: array de { id, lv|level, spent, awake, rarity? } (como vem da base pública)
// catalog: lista de fichas do catálogo (para resolver a raridade e o nome)
// opts: { fortressDefenses, fortressDefense, defenseAux }
export function threatLevel(guards, catalog, opts = {}) {
    const gList = Array.isArray(guards) ? guards : [];
    const details = gList.map(g => {
        const ficha = (catalog || []).find(c => c.id === g.id) || null;
        const rarity = ficha ? rarityKey(ficha.rarity) : rarityKey(g.rarity || 'normal');
        const lv = Math.max(1, Number(g.lv ?? g.level) || 1);
        const effective = effectiveLevel({ lv, rarity });
        const pts = Math.min(spentTotal(g), Math.max(0, lv - 1));  // pontos realmente distribuídos
        const awake = awakeCount(g);
        // peso: nível efetivo é base; raridade pesa mais; despertar pesa; pontos distribuídos complementam
        const threat = Math.round((effective + (RARITY_BONUS[rarity] || 0) + pts * 0.25 + awake * 1.5) * 10) / 10;
        return { id: g.id, name: ficha?.name || g.name || g.id, level: lv, effective, rarity, threat, awake, pts };
    });

    const guardsTotal = details.reduce((a, d) => a + d.threat, 0);
    const struct = structThreat(normDefenses(opts));
    const auxBonus = opts.defenseAux ? 2 : 0; // artefato de defesa selecionado
    const countBonus = gList.length >= 3 ? 2 : gList.length === 2 ? 1 : 0;
    // Academia aprimorada = soldados automáticos mais fortes, mesmo sem protetores.
    const trainingBonus = Math.max(0, Math.min(3, Number(opts.trainingLevel) || 0)) * 4;
    const total = Math.round((guardsTotal + struct.total + auxBonus + countBonus + trainingBonus) * 10) / 10;

    let label, color;
    if (total <= 0) { label = 'Sem defesa'; color = '#8b8b99'; }
    else if (total < 15) { label = 'Baixa'; color = '#55efc4'; }
    else if (total < 35) { label = 'Moderada'; color = '#f1c40f'; }
    else if (total < 65) { label = 'Alta'; color = '#ff7675'; }
    else { label = 'Extrema'; color = '#ff4757'; }

    return {
        total, label, color, guards: details,
        extras: { fortressDefenses: struct.total, defenseAux: auxBonus, count: countBonus, training: trainingBonus }
    };
}

// Regra da Fortaleza: uma defesa muito abaixo da sua não vale o ataque.
// Só bloqueia quando VOCÊ tem ameaça (> 0) e a dela é menor que a metade da sua.
export function isTooWeak(defenderThreat, attackerThreat) {
    const mine = Number(attackerThreat) || 0;
    const theirs = Number(defenderThreat) || 0;
    return mine > 0 && theirs < mine / 2;
}

export const TOO_WEAK_MSG = 'Muito fraca para você: a ameaça dela é menor que a metade da sua.';

// Na Dominação essa proteção vale só para a Fortaleza. Bases/territórios de um rival podem ser
// atacados mesmo com defesa menor que a metade da sua; `kind: 'territory'` identifica a base.
export function isRaidTooWeak(target, defenderThreat, attackerThreat) {
    return target?.kind !== 'territory' && isTooWeak(defenderThreat, attackerThreat);
}

// Formata a ameaça para exibição compacta (ex.: "⚡ 45.0 — Alta")
export function formatThreat(threat) {
    if (!threat) return '';
    return `⚡ ${threat.total} — ${threat.label}`;
}
