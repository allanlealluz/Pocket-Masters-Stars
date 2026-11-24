// js/data/mode-artifacts.js — artefatos exclusivos do Coliseu e do Boss Hunt.
//
// Segue a mesma regra dos artefatos de Dominação: NÃO usar o campo `world` de story-data.js,
// senão o artefato viraria drop aleatório dos chefes da História. A filiação é explícita
// (`origin` + `coliseuCycle` / `bossHuntBoss`) e as definições entram no catálogo via catalog.getAux().

// Cada ciclo tem uma IDENTIDADE diferente: ritmo/energia, reflexo da plateia, dano em pulso,
// precisão crítica e, no fim, suporte de equipe. Nada de "mesmo passivo com outro nome".
const COLISEUM_EFFECTS = [
    // 1 — Luvas do Ringside: o combate fica mais rápido, sem mexer no dano.
    {
        chargeTime: 45, duration: 14,
        passive: { energyRegenMult: 1.5 },
        onUse: [
            { type: 'haste', target: 'self', duration: 6 },
            { type: 'efficiency', target: 'self', duration: 8, value: 20 }
        ]
    },
    // 2 — Máscara da Plateia: o público devolve cada impacto como energia e um pequeno reflexo.
    {
        chargeTime: 55, duration: 18,
        passive: { damageTakenMult: 0.95, reflectPercent: 12 },
        onEvent: [{ event: 'owner_attacked', type: 'energy', target: 'self', value: 10 }]
    },
    // 3 — Lâmina do Campeão: o aplauso marca o inimigo em pulsos curtos.
    {
        chargeTime: 65, duration: 16,
        passive: { damageDealtMult: 1.12 },
        onTick: { every: 4, effects: [{ type: 'damage', target: 'enemy', atkPercent: 24, min: 2 }] }
    },
    // 4 — Coroa dos Ciclos: a coroa enxerga a esquiva e finda o ponto fraco.
    {
        chargeTime: 60, duration: 15,
        passive: { guaranteedHit: true, critChanceMult: 1.25 },
        onUse: [{ type: 'focus', target: 'self', duration: 6 }]
    },
    // 5 — Troféu Eterno: o prêmio dos cinco ciclos protege e levanta o time inteiro.
    {
        chargeTime: 85, duration: 18,
        passive: { atkBonus: 4, damageTakenMult: 0.88 },
        onUse: [
            { type: 'shield', target: 'self', duration: 7 },
            { type: 'heal_scaled', target: 'self', base: 'atk', percent: 20, team: true }
        ]
    },
];

// [ciclo, nome, ícone, descrição]
const COLISEUM_DEFS = [
    [1, 'Luvas do Ringside', '🥊', 'O ritmo da arena acelera a energia e barateia as habilidades.'],
    [2, 'Máscara da Plateia', '🎭', 'Cada golpe recebido vira energia e volta em um reflexo.'],
    [3, 'Lâmina do Campeão', '⚔️', 'O aplauso corta o inimigo a cada pulso.'],
    [4, 'Coroa dos Ciclos', '👑', 'A coroa enxerga a esquiva e guia os críticos.'],
    [5, 'Troféu Eterno', '🏆', 'O troféu dos cinco ciclos protege e cura a equipe inteira.'],
];

export const COLISEUM_ARTIFACTS = COLISEUM_DEFS.map(([cycle, name, icon, hint], i) => {
    const effects = COLISEUM_EFFECTS[i];
    return {
        id: `coliseu_c${cycle}`,
        name, icon,
        desc: `${hint} (Carga: ${effects.chargeTime}s) · Dura ${effects.duration}s. Exclusivo do ${cycle}º ciclo do Coliseu.`,
        coliseuCycle: cycle,
        origin: 'coliseu',
        exclusive: true,
        ...effects,
    };
});

// Cada chefe inspira uma mecânica diferente: barra, defesa/reflexo, fogo, execução, veneno/cura e muralha.
const BOSS_EFFECTS = [
    // Cthulhu — o olho drena a barra inimiga e acelera a sua.
    {
        chargeTime: 55, duration: 16,
        passive: { energyRegenMult: 1.45 },
        onUse: [
            { type: 'energy', target: 'enemy', value: -25 },
            { type: 'curse', target: 'enemy', duration: 6 }
        ]
    },
    // Ganesha — marfim sagrado: absorve, devolve e se cura.
    {
        chargeTime: 60, duration: 18,
        passive: { damageTakenMult: 0.85, reflectPercent: 15 },
        onUse: [
            { type: 'guard', target: 'self', duration: 7, value: 0.6 },
            { type: 'heal_scaled', target: 'self', base: 'self', percent: 22 }
        ]
    },
    // Mefyst — brasa: queimadura contínua que apaga escudos e impede cura.
    {
        chargeTime: 70, duration: 16,
        passive: { damageDealtMult: 1.10 },
        onUse: [{ type: 'flames', target: 'enemy', value: 5, atkPercent: 10, every: 1, duration: 6 }]
    },
    // Rei Demônio — coroa: abre a ferida e crava o golpe decisivo.
    {
        chargeTime: 65, duration: 15,
        passive: { atkBonus: 5, critChanceMult: 1.30 },
        onUse: [
            { type: 'vulnerable', target: 'enemy', duration: 7 },
            { type: 'damage', target: 'enemy', atkPercent: 28, min: 3 }
        ]
    },
    // Mandragora — raiz: veneno no inimigo e cura constante no time.
    {
        chargeTime: 60, duration: 18,
        passive: { atkBonus: 3, energyRegenMult: 1.25 },
        onUse: [
            { type: 'toxic', target: 'enemy', value: 4, duration: 6 },
            { type: 'regen', target: 'self', value: 5, every: 2, duration: 10 }
        ]
    },
    // Aleph — núcleo: muralha que cresce a cada impacto e devolve dano.
    {
        chargeTime: 85, duration: 18,
        passive: { atkBonus: 4, damageTakenMult: 0.85 },
        onUse: [{ type: 'bulwark', target: 'self', duration: 12, reducePerHit: 8, maxStacks: 6, maxReduce: 60,
                  dmgPerHit: 4, healPerHit: 2, decayEvery: 4 }]
    },
];

// [id do chefe em json/bosses.json, nome, ícone, descrição]
const BOSS_DEFS = [
    ['boss_cthulhu', 'Olho do Abismo', '👁️', 'O olho drena a barra inimiga e apressa a sua.'],
    ['boss_ganesha', 'Marfim Sagrado', '🐘', 'O marfim protege, devolve o impacto e devolve vida.'],
    ['boss_mefyst', 'Brasa de Mefyst', '🔥', 'A chama infernal queima sem parar e apaga escudos.'],
    ['boss_rei_demonio', 'Coroa Infernal', '😈', 'A coroa abre a guarda inimiga e crava o golpe final.'],
    ['boss_mandragora', 'Raiz Gritante', '🌿', 'O grito envenena o inimigo e cura quem ouve.'],
    ['boss_aleph', 'Núcleo de Aleph', '🜁', 'O núcleo transforma cada impacto em resistência e dano.'],
];

export const BOSS_HUNT_ARTIFACTS = BOSS_DEFS.map(([bossId, name, icon, hint], i) => {
    const effects = BOSS_EFFECTS[i];
    return {
        id: `bh_${bossId.replace(/^boss_/, '')}`,
        name, icon,
        desc: `${hint} (Carga: ${effects.chargeTime}s) · Dura ${effects.duration}s. Exclusivo de ${name} — Boss Hunt.`,
        bossHuntBoss: bossId,
        origin: 'bosshunt',
        exclusive: true,
        ...effects,
    };
});

export const MODE_ARTIFACTS = [...COLISEUM_ARTIFACTS, ...BOSS_HUNT_ARTIFACTS];

const BY_ID = new Map(MODE_ARTIFACTS.map(a => [a.id, a]));

export function findModeArtifact(id) {
    return BY_ID.get(id) || null;
}

export function coliseumArtifactForCycle(cycle) {
    const n = Math.max(1, Math.min(COLISEUM_ARTIFACTS.length, Math.floor(Number(cycle) || 1)));
    return COLISEUM_ARTIFACTS[n - 1];
}

export function bossHuntArtifactFor(bossId) {
    return BOSS_HUNT_ARTIFACTS.find(a => a.bossHuntBoss === bossId) || null;
}

// Usado por catalog.getAux: não duplica ids vindos do banco/JSON.
export function mergeModeArtifacts(list) {
    const base = Array.isArray(list) ? list : [];
    const ids = new Set(base.map(a => a?.id));
    return [...base, ...MODE_ARTIFACTS.filter(a => !ids.has(a.id))];
}
