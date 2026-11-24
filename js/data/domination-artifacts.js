// js/data/domination-artifacts.js — artefatos exclusivos da Dominação.
//
// Não usamos o campo `world` de story-data.js: ele faz o artefato virar drop aleatório dos chefes
// da História. Aqui a filiação é explícita (`dominationWorld` + `dominationRegion`), então o
// artefato só aparece quando o jogador conquista aquela região/base na Dominação.
// As definições são mescladas em getAux() (catalog.js), independente do catálogo vir do banco ou JSON.
//
// Cada região/mundo tem uma IDENTIDADE mecânica própria. As quatro regiões seguem um arco
// (energia → reação ao impacto → dano/área → precisão/controle) e o castelo é o prêmio final,
// sempre com um passivo de sobrevivência e uma ativação diferente.

const E = {
    // ---------- Azaroth ----------
    azaroth_r1: {
        chargeTime: 50, duration: 14,
        passive: { energyRegenMult: 1.4 },
        onUse: [{ type: 'guard', target: 'self', duration: 7, value: 0.6 }]
    },
    azaroth_r2: {
        chargeTime: 55, duration: 16,
        passive: { damageTakenMult: 0.95 },
        onEvent: [{ event: 'owner_attacked', type: 'energy', target: 'self', value: 9 },
                  { event: 'owner_attacked', type: 'efficiency', target: 'self', duration: 5, value: 15 }]
    },
    azaroth_r3: {
        chargeTime: 65, duration: 18,
        passive: { damageDealtMult: 1.10 },
        onUse: [{ type: 'toxic', target: 'enemy', value: 3, duration: 6 }],
        onTick: { every: 5, effects: [{ type: 'damage', target: 'enemy', atkPercent: 18, min: 2 }] }
    },
    azaroth_r4: {
        chargeTime: 60, duration: 15,
        passive: { guaranteedHit: true },
        onUse: [{ type: 'focus', target: 'self', duration: 6 },
                 { type: 'crit_resist', target: 'self', duration: 7, value: 60 }]
    },
    azaroth_castle: {
        chargeTime: 85, duration: 18,
        passive: { atkBonus: 4, damageTakenMult: 0.86 },
        onUse: [{ type: 'protector', target: 'self', duration: 10, share: 0.4, reduce: 0.25 },
                 { type: 'heal_scaled', target: 'self', base: 'atk', percent: 18, team: true }]
    },

    // ---------- Silversword ----------
    silversword_r1: {
        chargeTime: 45, duration: 13,
        passive: { energyRegenMult: 1.35 },
        onUse: [{ type: 'energy', target: 'self', value: 18 },
                 { type: 'energy', target: 'enemy', value: -15 }]
    },
    silversword_r2: {
        chargeTime: 60, duration: 17,
        passive: { reflectPercent: 10 },
        onEvent: [{ event: 'owner_attacked', type: 'energy', target: 'self', value: 11 }],
        onUse: [{ type: 'counter', target: 'self', duration: 5, value: 8, reflectAtk: 0.3 }]
    },
    silversword_r3: {
        chargeTime: 70, duration: 16,
        passive: { damageDealtMult: 1.16, lifestealPercent: 10 },
        onUse: [{ type: 'stat_pct', target: 'self', stat: 'atk', value: 15, duration: 8 }]
    },
    silversword_r4: {
        chargeTime: 65, duration: 15,
        passive: { guaranteedHit: true },
        onUse: [{ type: 'weak', target: 'enemy', value: 8, duration: 6 },
                 { type: 'focus', target: 'self', duration: 6 }]
    },
    silversword_castle: {
        chargeTime: 90, duration: 18,
        passive: { damageTakenMult: 0.88 },
        onUse: [{ type: 'shield', target: 'self', duration: 8 },
                 { type: 'regen', target: 'self', value: 5, every: 2, duration: 12 }]
    },

    // ---------- Midgard ----------
    midgard_r1: {
        chargeTime: 50, duration: 14,
        passive: { energyRegenMult: 1.45 },
        onUse: [{ type: 'haste', target: 'self', duration: 6 },
                 { type: 'freeze_half', target: 'enemy' }]
    },
    midgard_r2: {
        chargeTime: 65, duration: 18,
        passive: { damageTakenMult: 0.92 },
        onUse: [{ type: 'bulwark', target: 'self', duration: 12, reducePerHit: 7, maxStacks: 5,
                  maxReduce: 55, dmgPerHit: 2, healPerHit: 2 }],
        onEvent: [{ event: 'owner_attacked', type: 'energy', target: 'self', value: 6 }]
    },
    midgard_r3: {
        chargeTime: 65, duration: 16,
        passive: { damageDealtMult: 1.12 },
        onUse: [{ type: 'vulnerable', target: 'enemy', duration: 6 }],
        onTick: { every: 4, effects: [{ type: 'damage', target: 'enemy', atkPercent: 22, min: 2 }] }
    },
    midgard_r4: {
        chargeTime: 60, duration: 16,
        passive: { lifestealPercent: 15, critChanceMult: 1.20 },
        onUse: [{ type: 'energy', target: 'self', value: 15 }]
    },
    midgard_castle: {
        chargeTime: 90, duration: 18,
        passive: { atkBonus: 4, damageTakenMult: 0.84 },
        onUse: [{ type: 'guard', target: 'self', duration: 8, value: 0.5 },
                 { type: 'immortal', target: 'self', duration: 6 }]
    },

    // ---------- Sabath ----------
    sabath_r1: {
        chargeTime: 50, duration: 14,
        passive: { energyRegenMult: 1.35 },
        onUse: [{ type: 'cleanse', target: 'self' },
                 { type: 'regen', target: 'self', value: 4, every: 2, duration: 10 }]
    },
    sabath_r2: {
        chargeTime: 60, duration: 16,
        passive: { damageDealtMult: 1.08 },
        onUse: [{ type: 'flames', target: 'enemy', value: 3, atkPercent: 8, every: 1, duration: 6 }],
        onEvent: [{ event: 'owner_attacked', type: 'energy', target: 'self', value: 8 }]
    },
    sabath_r3: {
        chargeTime: 70, duration: 16,
        passive: { damageTakenMult: 0.93 },
        onUse: [{ type: 'protector_inverse', target: 'self', duration: 8, share: 0.5 }]
    },
    sabath_r4: {
        chargeTime: 60, duration: 15,
        passive: { critChanceMult: 1.30 },
        onUse: [{ type: 'efficiency', target: 'self', duration: 8, value: 25 },
                 { type: 'stat_pct', target: 'self', stat: 'crit', value: 12, duration: 8 }]
    },
    sabath_castle: {
        chargeTime: 90, duration: 18,
        passive: { damageTakenMult: 0.87 },
        onUse: [{ type: 'dispel', target: 'enemy' },
                 { type: 'heal_scaled', target: 'self', base: 'target', percent: 25, team: true }]
    },

    // ---------- Tellus ----------
    tellus_r1: {
        chargeTime: 45, duration: 14,
        passive: { energyRegenMult: 1.3 },
        onUse: [{ type: 'efficiency', target: 'self', duration: 10, value: 20 },
                 { type: 'energy', target: 'self', value: 10 }]
    },
    tellus_r2: {
        chargeTime: 55, duration: 16,
        passive: { damageTakenMult: 0.94 },
        onUse: [{ type: 'haste', target: 'self', duration: 6 }],
        onEvent: [{ event: 'owner_attacked', type: 'energy', target: 'self', value: 12 }]
    },
    tellus_r3: {
        chargeTime: 70, duration: 17,
        passive: { damageDealtMult: 1.14 },
        onUse: [{ type: 'wound', target: 'enemy', percent: 5 }],
        onTick: { every: 5, effects: [{ type: 'damage', target: 'enemy', atkPercent: 20, min: 2 }] }
    },
    tellus_r4: {
        chargeTime: 65, duration: 16,
        passive: { atkBonus: 4 },
        onUse: [{ type: 'focus', target: 'self', duration: 6 },
                 { type: 'damage', target: 'enemy', atkPercent: 30, min: 3 }]
    },
    tellus_castle: {
        chargeTime: 90, duration: 18,
        passive: { damageTakenMult: 0.85 },
        onUse: [{ type: 'guard', target: 'self', duration: 8, value: 0.55 },
                 { type: 'crit_resist', target: 'self', duration: 10, value: 70 },
                 { type: 'heal_scaled', target: 'self', base: 'self', percent: 15 }]
    },

    // ---------- Condor ----------
    condor_r1: {
        chargeTime: 45, duration: 14,
        passive: { energyRegenMult: 1.5 },
        onUse: [{ type: 'energy', target: 'self', value: 15 },
                 { type: 'haste', target: 'self', duration: 5 }]
    },
    condor_r2: {
        chargeTime: 60, duration: 17,
        passive: { counterPercent: 12 },
        onUse: [{ type: 'counter', target: 'self', duration: 6, value: 10, reflectAtk: 0.4 }],
        onEvent: [{ event: 'owner_attacked', type: 'energy', target: 'self', value: 7 }]
    },
    condor_r3: {
        chargeTime: 70, duration: 16,
        passive: { damageDealtMult: 1.12 },
        onUse: [{ type: 'nobuffs', target: 'enemy', duration: 6 },
                 { type: 'shock', target: 'enemy', duration: 6, every: 2, lock: 1, damage: 2 }]
    },
    condor_r4: {
        chargeTime: 60, duration: 16,
        passive: { guaranteedHit: true, damageDealtMult: 1.10 },
        onUse: [{ type: 'efficiency', target: 'self', duration: 8, value: 20 }]
    },
    condor_castle: {
        chargeTime: 90, duration: 18,
        passive: { atkBonus: 5, damageTakenMult: 0.85 },
        onUse: [{ type: 'immortal', target: 'self', duration: 7 },
                 { type: 'stat_pct', target: 'self', stat: 'atk', value: 12, duration: 10 }]
    },
};

// [worldId, região, nome, ícone, descrição curta, nome da região]
const DEFS = [
    ['azaroth', 'r1', 'Égide das Colinas', '🛡️', 'As colinas aceleram sua barra e endurecem o próximo golpe.', 'Terras Altas do Norte'],
    ['azaroth', 'r2', 'Bússola da Estrada', '🧭', 'Cada golpe recebido recarrega a barra e barateia suas skills.', 'Estradas de Azaroth'],
    ['azaroth', 'r3', 'Semente da Floresta Antiga', '🌿', 'A floresta envenena e pulsa dano em quem invade.', 'Grande Floresta'],
    ['azaroth', 'r4', 'Selos de Valmont', '🏰', 'Os selos garantem o acerto e amortecem críticos.', 'Castelo de Valmont'],
    ['azaroth', 'castle', 'Coroa de Valmont', '👑', 'A coroa divide o dano da equipe e devolve vida a todos.', 'Castelo de Valmont'],

    ['silversword', 'r1', 'Moeda do Povo', '🪙', 'O comércio enche sua barra e esvazia a do inimigo.', 'Vilas Oprimidas'],
    ['silversword', 'r2', 'Lâmina do Contrato', '📜', 'O contrato devolve energia e revida cada impacto.', 'Guardas da Oligarquia'],
    ['silversword', 'r3', 'Selo dos Nobres', '💍', 'Ouro e influência inflam o ATK e sangram o inimigo.', 'Distrito dos Nobres'],
    ['silversword', 'r4', 'Voz da Oligarquia', '🎭', 'A voz do salão enfraquece o alvo e nunca erra.', 'Salão dos Oligarcas'],
    ['silversword', 'castle', 'Édito dos Oligarcas', '📜', 'Um decreto blindado que renova a cura do time.', 'Salão dos Oligarcas'],

    ['midgard', 'r1', 'Presságio do Fiorde', '❄️', 'O frio acelera sua barra e congela metade do inimigo.', 'Fiordes Gelados'],
    ['midgard', 'r2', 'Juramento dos Clãs', '🪓', 'Cada impacto vira carga de muralha e energia.', 'Clãs Vikings'],
    ['midgard', 'r3', 'Katana do Templo', '🗡️', 'A lâmina abre a guarda e corta em pulsos.', 'Templo dos Samurais'],
    ['midgard', 'r4', 'Coração Corrompido', '💜', 'A energia sombria drena vida em cada golpe crítico.', 'Coração Corrompido'],
    ['midgard', 'castle', 'Runas do Senhor Sombrio', 'ᚱ', 'As runas blindam o corpo e concedem uma segunda chance.', 'Coração Corrompido'],

    ['sabath', 'r1', 'Lanterna da Redoma', '🏮', 'A luz purifica seus males e mantém a cura constante.', 'Redomas de Sabath'],
    ['sabath', 'r2', 'Cinzas da Inquisição', '🔥', 'As cinzas queimam o inimigo e alimentam sua barra.', 'A Inquisição'],
    ['sabath', 'r3', 'Balança da Oposição', '⚖️', 'O desequilíbrio é devolvido a quem o causou.', 'A Oposição'],
    ['sabath', 'r4', 'Máscara de Umbra', '🌑', 'Na escuridão você crita mais e gasta menos.', 'Umbra'],
    ['sabath', 'castle', 'Códice de Sabath', '📕', 'O códice remove buffs inimigos e cura a equipe.', 'Umbra'],

    ['tellus', 'r1', 'Raiz de Vila-velha', '🌱', 'A magia antiga barateia skills e apressa a barra.', 'Vila-velha'],
    ['tellus', 'r2', 'Compasso do Deserto', '🧭', 'O deserto devolve energia a cada impacto.', 'O deserto'],
    ['tellus', 'r3', 'Amuleto dos Saqueadores', '🪬', 'O amuleto fere, sangra e corta a vida máxima.', 'Saqueadores'],
    ['tellus', 'r4', 'Grimório de ClawMoutch', '📖', 'O grimório crava o golpe final sem errar.', 'ClawMoutch - Cerimônia'],
    ['tellus', 'castle', 'Tomo dos Arcanistas', '📚', 'O tomo final protege contra críticos e recompõe a vida.', 'ClawMoutch - Cerimônia'],

    ['condor', 'r1', 'Rádio da Esquina', '📻', 'A rua inteira conversa e sua barra carrega depressa.', 'Ruas da Cidade'],
    ['condor', 'r2', 'Distintivo da Facção', '🚬', 'O distintivo transforma pressão em energia e revide.', 'Facção do Tráfico'],
    ['condor', 'r3', 'Gravação da Delegacia', '🎙️', 'A fita cala buffs e choqueia quem gritou.', 'Esquema na Polícia'],
    ['condor', 'r4', 'Pena do Condor', '🪶', 'A sombra do Condor nunca perde o alvo.', 'Sombra do Condor'],
    ['condor', 'castle', 'Sombra do Condor', '🦅', 'O espólio final do Condor: força e uma imortalidade de poucos segundos.', 'Sombra do Condor']
];

export const DOMINATION_ARTIFACTS = DEFS.map(([world, regionId, name, icon, hint, regionName]) => {
    const effects = E[`${world}_${regionId}`];
    if (!effects) throw new Error(`Sem kit de artefato para ${world}/${regionId}`);
    const charge = effects.chargeTime;
    const duration = effects.duration;
    return {
        id: `dom_${world}_${regionId}`,
        name, icon,
        desc: `${hint} (Carga: ${charge}s) · Dura ${duration}s. Exclusivo de ${regionName} — Dominação.`,
        dominationWorld: world,
        dominationRegion: regionId,
        dominationRegionName: regionName,
        origin: 'domination',
        exclusive: true,
        ...effects
    };
});

const BY_ID = new Map(DOMINATION_ARTIFACTS.map(a => [a.id, a]));

export function findDominationArtifact(id) {
    return BY_ID.get(id) || null;
}

export function dominationArtifactsFor(worldId, regionId = null) {
    return DOMINATION_ARTIFACTS.filter(a => a.dominationWorld === worldId
        && (!regionId || a.dominationRegion === regionId));
}

// Usado por catalog.getAux: não duplica ids que já venham do banco/JSON.
export function mergeDominationArtifacts(list) {
    const base = Array.isArray(list) ? list : [];
    const ids = new Set(base.map(a => a?.id));
    return [...base, ...DOMINATION_ARTIFACTS.filter(a => !ids.has(a.id))];
}
