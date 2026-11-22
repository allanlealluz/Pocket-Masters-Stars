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

export const FORTRESS_DEFENSE_DAMAGE = { win: 8, loss: 30, npcLoss: 35, territoryLoss: 40 };