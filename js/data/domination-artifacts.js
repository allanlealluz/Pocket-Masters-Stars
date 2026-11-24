// js/data/domination-artifacts.js — artefatos exclusivos da Dominação.
//
// Não usamos o campo `world` de story-data.js: ele faz o artefato virar drop aleatório dos chefes
// da História. Aqui a filiação é explícita (`dominationWorld` + `dominationRegion`), então o
// artefato só aparece quando o jogador conquista aquela região/base na Dominação.
// As definições são mescladas em getAux() (catalog.js), independente do catálogo vir do banco ou JSON.

const REGION_EFFECTS = [
    {
        chargeTime: 50, duration: 12,
        passive: { energyRegenMult: 1.6 },
        onUse: [{ type: 'status', target: 'self', status: 'haste', duration: 5 }]
    },
    {
        chargeTime: 60, duration: 18,
        passive: { damageTakenMult: 0.88 },
        onEvent: [{ event: 'owner_attacked', type: 'energy', target: 'self', value: 8 }]
    },
    {
        chargeTime: 70, duration: 18,
        passive: { damageDealtMult: 1.18 },
        onTick: { every: 5, effects: [{ type: 'damage', target: 'enemy', atkPercent: 22, min: 2 }] }
    },
    {
        chargeTime: 65, duration: 14,
        passive: { critChanceMult: 1.35, guaranteedHit: true }
    }
];

const CASTLE_EFFECTS = {
    chargeTime: 90, duration: 16,
    passive: { atkBonus: 4, damageTakenMult: 0.85 },
    onUse: [
        { type: 'status', target: 'self', status: 'shield', duration: 6 },
        { type: 'heal', target: 'self', value: 6 }
    ]
};

// [worldId, região, nome, ícone, descrição curta, nome da região]
const DEFS = [
    ['azaroth', 'r1', 'Égide das Colinas', '🛡️', 'A energia das colinas do norte acelera sua barra.', 'Terras Altas do Norte'],
    ['azaroth', 'r2', 'Bússola da Estrada', '🧭', 'Cada golpe recebido recarrega sua barra nas estradas.', 'Estradas de Azaroth'],
    ['azaroth', 'r3', 'Semente da Floresta Antiga', '🌿', 'A floresta pulsa dano em quem invade seus domínios.', 'Grande Floresta'],
    ['azaroth', 'r4', 'Selos de Valmont', '🏰', 'Os selos dos cavaleiros garantem seus golpes.', 'Castelo de Valmont'],
    ['azaroth', 'castle', 'Coroa de Valmont', '👑', 'A coroa do senhor do castelo protege e fortalece seu time.', 'Castelo de Valmont'],

    ['silversword', 'r1', 'Moeda do Povo', '🪙', 'O comércio das vilas oprimidas move sua energia.', 'Vilas Oprimidas'],
    ['silversword', 'r2', 'Lâmina do Contrato', '📜', 'Todo ataque sofrido rende energia para quem assinou.', 'Guardas da Oligarquia'],
    ['silversword', 'r3', 'Selo dos Nobres', '💍', 'Ouro e influência amplificam seu dano.', 'Distrito dos Nobres'],
    ['silversword', 'r4', 'Voz da Oligarquia', '🎭', 'A voz do salão nunca erra o alvo.', 'Salão dos Oligarcas'],
    ['silversword', 'castle', 'Édito dos Oligarcas', '📜', 'Um decreto blindado que ainda devolve vida.', 'Salão dos Oligarcas'],

    ['midgard', 'r1', 'Presságio do Fiorde', '❄️', 'O frio do norte apressa sua barra de energia.', 'Fiordes Gelados'],
    ['midgard', 'r2', 'Juramento dos Clãs', '🪓', 'O juramento viking transforma impacto em energia.', 'Clãs Vikings'],
    ['midgard', 'r3', 'Katana do Templo', '🗡️', 'A lâmina dos samurais corta a cada pulso.', 'Templo dos Samurais'],
    ['midgard', 'r4', 'Coração Corrompido', '💜', 'A energia sombria guia seus golpes sem falhar.', 'Coração Corrompido'],
    ['midgard', 'castle', 'Runas do Senhor Sombrio', 'ᚱ', 'Runas de proteção e força do coração corrompido.', 'Coração Corrompido'],

    ['sabath', 'r1', 'Lanterna da Redoma', '🏮', 'A luz das redomas ilumina sua recarga.', 'Redomas de Sabath'],
    ['sabath', 'r2', 'Cinzas da Inquisição', '🔥', 'Cada golpe recebido aviva suas cinzas.', 'A Inquisição'],
    ['sabath', 'r3', 'Balança da Oposição', '⚖️', 'O equilíbrio devolve dano a quem se desequilibra.', 'A Oposição'],
    ['sabath', 'r4', 'Máscara de Umbra', '🌑', 'Nas trevas de Umbra, nenhum golpe erra.', 'Umbra'],
    ['sabath', 'castle', 'Códice de Sabath', '📕', 'O código ancestral protege e revigora seu time.', 'Umbra'],

    ['tellus', 'r1', 'Raiz de Vila-velha', '🌱', 'A magia antiga da vila acelera sua energia.', 'Vila-velha'],
    ['tellus', 'r2', 'Compasso do Deserto', '🧭', 'O deserto devolve energia a cada impacto.', 'O deserto'],
    ['tellus', 'r3', 'Amuleto dos Saqueadores', '🪬', 'O amuleto lança pulsos de dano como um saque.', 'Saqueadores'],
    ['tellus', 'r4', 'Grimório de ClawMoutch', '📖', 'O grimório da cerimônia crava cada golpe.', 'ClawMoutch - Cerimônia'],
    ['tellus', 'castle', 'Tomo dos Arcanistas', '📚', 'O tomo final da Torre dos Grimórios blindado.', 'ClawMoutch - Cerimônia'],

    ['condor', 'r1', 'Rádio da Esquina', '📻', 'A rua inteira conversa e sua barra carrega mais rápido.', 'Ruas da Cidade'],
    ['condor', 'r2', 'Distintivo da Facção', '🚬', 'O distintivo transforma pressão em energia.', 'Facção do Tráfico'],
    ['condor', 'r3', 'Gravação da Delegacia', '🎙️', 'A fita expõe o esquema e fere quem gritou.', 'Esquema na Polícia'],
    ['condor', 'r4', 'Pena do Condor', '🪶', 'A sombra do Condor nunca perde um alvo.', 'Sombra do Condor'],
    ['condor', 'castle', 'Sombra do Condor', '🦅', 'O espólio final do Condor: força e proteção.', 'Sombra do Condor']
];

export const DOMINATION_ARTIFACTS = DEFS.map(([world, regionId, name, icon, hint, regionName]) => {
    const effects = regionId === 'castle' ? CASTLE_EFFECTS : REGION_EFFECTS[Number(regionId.slice(1)) - 1];
    const charge = effects.chargeTime;
    const duration = effects.duration;
    return {
        id: `dom_${world}_${regionId}`,
        name, icon,
        desc: `${hint} (Carga: ${charge}s)${duration ? `· Dura ${duration}s.` : ''} Exclusivo de ${regionName} — Dominação.`,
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
