// js/data/mode-artifacts.js — artefatos exclusivos do Coliseu e do Boss Hunt.
//
// Segue a mesma regra dos artefatos de Dominação: NÃO usar o campo `world` de story-data.js,
// senão o artefato viraria drop aleatório dos chefes da História. A filiação é explícita
// (`origin` + `coliseuCycle` / `bossHuntBoss`) e as definições entram no catálogo via catalog.getAux().

const COLISEUM_EFFECTS = [
    { chargeTime: 50, duration: 12, passive: { energyRegenMult: 1.45 },
      onUse: [{ type: 'status', target: 'self', status: 'haste', duration: 5 }] },
    { chargeTime: 60, duration: 16, passive: { damageTakenMult: 0.90 },
      onEvent: [{ event: 'owner_attacked', type: 'energy', target: 'self', value: 8 }] },
    { chargeTime: 70, duration: 16, passive: { damageDealtMult: 1.15 },
      onTick: { every: 5, effects: [{ type: 'damage', target: 'enemy', atkPercent: 20, min: 2 }] } },
    { chargeTime: 65, duration: 14, passive: { critChanceMult: 1.30, guaranteedHit: true } },
    { chargeTime: 90, duration: 16, passive: { atkBonus: 3, damageTakenMult: 0.88 },
      onUse: [{ type: 'status', target: 'self', status: 'shield', duration: 6 }, { type: 'heal', target: 'self', value: 6 }] },
];

// [ciclo, nome, ícone, descrição]
const COLISEUM_DEFS = [
    [1, 'Luvas do Ringside', '🥊', 'O ritmo da arena acelera sua energia.'],
    [2, 'Máscara da Plateia', '🎭', 'Cada golpe recebido vira energia do público.'],
    [3, 'Lâmina do Campeão', '⚔️', 'O aplauso corta o inimigo a cada pulso.'],
    [4, 'Coroa dos Ciclos', '👑', 'A coroa do campeão guia seus golpes sem errar.'],
    [5, 'Troféu Eterno', '🏆', 'O troféu dos cinco ciclos protege e fortalece o time.'],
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

const BOSS_EFFECTS = [
    { chargeTime: 55, duration: 14, passive: { energyRegenMult: 1.5 } },
    { chargeTime: 60, duration: 16, passive: { damageTakenMult: 0.88 },
      onUse: [{ type: 'heal', target: 'self', value: 8 }] },
    { chargeTime: 70, duration: 16, passive: { damageDealtMult: 1.15 },
      onTick: { every: 5, effects: [{ type: 'damage', target: 'enemy', atkPercent: 20, min: 2 }] } },
    { chargeTime: 65, duration: 14, passive: { critChanceMult: 1.30, guaranteedHit: true } },
    { chargeTime: 60, duration: 14, passive: { atkBonus: 3, energyRegenMult: 1.25 } },
    { chargeTime: 90, duration: 16, passive: { atkBonus: 4, damageTakenMult: 0.85 },
      onUse: [{ type: 'status', target: 'self', status: 'shield', duration: 6 }] },
];

// [id do chefe em json/bosses.json, nome, ícone, descrição]
const BOSS_DEFS = [
    ['boss_cthulhu', 'Olho do Abismo', '👁️', 'O olho do Grande Antigo apressa sua energia.'],
    ['boss_ganesha', 'Marfim Sagrado', '🐘', 'A defesa do Deus Elefante devolve vida.'],
    ['boss_mefyst', 'Brasa de Mefyst', '🔥', 'A chama infernal pulsa dano no inimigo.'],
    ['boss_rei_demonio', 'Coroa Infernal', '😈', 'A coroa do Rei Demônio crava cada golpe.'],
    ['boss_mandragora', 'Raiz Gritante', '🌿', 'O grito da mandragora fortalece e acelera.'],
    ['boss_aleph', 'Núcleo de Aleph', '🜁', 'O núcleo final blindado amplia seu ataque.'],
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
