// js/data/fortress-defenses.js — defesas estruturais da Fortaleza/Dominação.
// MVP: estruturas compráveis, reparáveis, podem quebrar em invasões.

export const FORTRESS_DEFENSES = [
    {
        id: 'balista_muralha',
        name: 'Balista da Muralha',
        icon: '🏹',
        cost: 1200,
        maxDurability: 120,
        repairCost: 250,
        desc: 'Enquanto ativa, dá +2 ATK aos guardiões e dispara um dardo a cada 7s no inimigo ativo.',
        aux: {
            id: 'balista_muralha',
            name: 'Balista da Muralha',
            icon: '🏹',
            desc: 'Defesa estrutural: +2 ATK e dardo periódico.',
            chargeTime: 1,
            duration: 999999,
            passive: { atkBonus: 2 },
            onTick: { every: 7, effects: [{ type: 'damage', target: 'enemy', atkPercent: 45, min: 5 }] }
        }
    },
    {
        id: 'torre_arcana',
        name: 'Torre Arcana',
        icon: '🔮',
        cost: 1600,
        maxDurability: 120,
        repairCost: 320,
        desc: 'Enquanto ativa, reduz em 12% o dano recebido pelos guardiões e drena energia do inimigo a cada 9s.',
        aux: {
            id: 'torre_arcana',
            name: 'Torre Arcana',
            icon: '🔮',
            desc: 'Defesa estrutural: resistência e dreno de energia periódico.',
            chargeTime: 1,
            duration: 999999,
            passive: { damageTakenMult: 0.88 },
            onTick: { every: 9, effects: [{ type: 'energy', target: 'enemy', value: -15 }] }
        }
    },
    {
        id: 'canhao_guerra',
        name: 'Canhão de Guerra',
        icon: '💣',
        cost: 2200,
        maxDurability: 120,
        repairCost: 450,
        desc: 'Defesa pesada: a cada 10s causa dano em área nos inimigos. Forte, mas cara para reparar.',
        aux: {
            id: 'canhao_guerra',
            name: 'Canhão de Guerra',
            icon: '💣',
            desc: 'Defesa estrutural pesada: disparo em área periódico.',
            chargeTime: 1,
            duration: 999999,
            passive: {},
            onTick: { every: 10, effects: [{ type: 'damage', target: 'enemy', aoe: true, atkPercent: 35, min: 6 }] }
        }
    }
];

export const fortressDefenseById = (id) => FORTRESS_DEFENSES.find(d => d.id === id) || null;

export function resolveFortressDefenseAux(defState) {
    if (!defState?.id || (Number(defState.durability) || 0) <= 0) return null;
    const def = fortressDefenseById(defState.id);
    return def?.aux ? { ...def.aux } : null;
}

export function resolveFortressDefenseAuxes(defStates) {
    const list = Array.isArray(defStates) ? defStates : (defStates ? [defStates] : []);
    return list.map(resolveFortressDefenseAux).filter(Boolean).slice(0, 2);
}

export const FORTRESS_DEFENSE_DAMAGE = Object.freeze({
    attackerWin: 30,       // invasor (jogador) venceu a defesa
    attackerLoss: 0,       // defesa segurou o ataque
    npcWin: 35,            // invasão NPC venceu a defesa (defendida/simulada na hora)
    catchupNpcWin: 10      // NPC simulado em lote (catch-up offline): desgaste limitado
});

// Aplica dano nas defesas estruturais INSTALADAS. Só defesas ativas (durabilidade > 0)
// são afetadas; cada uma perde no máximo o próprio restante. Muta as entradas
// (que são os objetos do perfil) e devolve o resumo para log/aviso.
export function damageFortressDefenses(defenses, amount) {
    const list = Array.isArray(defenses) ? defenses.filter(Boolean) : (defenses ? [defenses] : []);
    const dmg = Math.max(0, Math.floor(Number(amount) || 0));
    const summary = { amount: dmg, total: 0, damaged: [], broken: [] };
    if (!dmg) return summary;
    for (const d of list) {
        const max = Math.max(1, Math.floor(Number(d.maxDurability) || 100));
        const before = Math.max(0, Math.min(max, Math.floor(Number(d.durability) ?? max)));
        if (before <= 0) continue;                 // já quebrada: não acumula dano
        const after = Math.max(0, before - dmg);
        d.durability = after;
        d.maxDurability = max;
        summary.total += before - after;
        summary.damaged.push({ id: d.id, from: before, to: after });
        if (after <= 0) summary.broken.push(d.id);
    }
    return summary;
}