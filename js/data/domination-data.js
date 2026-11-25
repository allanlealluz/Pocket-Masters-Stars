// js/data/domination-data.js — dados da Dominação por mundo.
// Cada mundo tem 4 REGIÕES, cada região tem LOCALS e cada local tem ÁREAS (bases conquistáveis).
// As bases antigas mantêm o id (save compatibility); as novas são acrescentadas ao redor delas.
// Artefatos exclusivos ficam em domination-artifacts.js e são filiados aqui por região/base.

import { WORLDS } from './story-data.js';
import { dominationArtifactsFor, findDominationArtifact } from './domination-artifacts.js';

// Cada território: id, name, type ('small_village'|'medium_village'|'large_village'|'forest'|'castle'),
// income (moedas/dia, 0 para especiais), difficulty (1 fácil .. 5 muito difícil), bossFight (bool),
// desc, x/y (%) para o mapa, requires (ids que precisam estar conquistados antes, vazio = disponível no início),
// regionId / region / locale / area (hierarquia do mapa), ambushChance, artifactId,
// rewards: { coins?, chars?: [{id}] } concedidos na 1ª conquista.

export const TERRITORY_TYPES = {
    small_village:  { label: 'Vila pequena', income: 150,  difficulty: 1 },
    medium_village: { label: 'Vila média',   income: 450,  difficulty: 3 },
    large_village:  { label: 'Vila grande',  income: 700,  difficulty: 4 },
    forest:         { label: 'Região',       income: 250,  difficulty: 2 },
    castle:         { label: 'Castelo',      income: 0,    difficulty: 5 },
};

export const DIFFICULTY_LABELS = {
    1: 'Fácil', 2: 'Moderado', 3: 'Difícil', 4: 'Elite', 5: 'Chefe'
};

export const MIN_TERRITORIES_PER_WORLD = 40;
const LOCALE_NAMES = ['Sertão', 'Vale', 'Serra', 'Fronteira'];
const AREA_NAMES = ['Acesso', 'Interior', 'Reduto'];

const REGION_ICONS = ['⛰️', '🛤️', '🌲', '🏰'];

function makeRegions(worldId, names) {
    return names.map((name, i) => ({
        id: `r${i + 1}`,
        name,
        icon: REGION_ICONS[i] || '📍',
        locales: LOCALE_NAMES.map(l => `${name} — ${l}`)
    }));
}

export const DOMINATION_REGIONS = {
    azaroth: [
        { id: 'r1', name: 'Terras Altas do Norte', icon: REGION_ICONS[0],
          locales: ['Colinas do Norte', 'Campos do Vento', 'Feira do Norte', 'Outeiro Alto'] },
        { id: 'r2', name: 'Estradas de Azaroth', icon: REGION_ICONS[1],
          locales: ['Ponte Velha', 'Ribeira', 'Mercado', 'Caravana'] },
        { id: 'r3', name: 'Grande Floresta', icon: REGION_ICONS[2],
          locales: ['Borda da Floresta', 'Lagoa', 'Floresta Profunda', 'Clareira Ancestral'] },
        { id: 'r4', name: 'Castelo de Valmont', icon: REGION_ICONS[3],
          locales: ['Estrada de Valmont', 'Portão', 'Posto da Guarda', 'Muralhas'] },
    ],
};

for (const world of WORLDS) {
    if (DOMINATION_REGIONS[world.id]) continue;
    DOMINATION_REGIONS[world.id] = makeRegions(world.id,
        world.arcs.map(arc => arc.name));
}

export const DOMINATION_WORLDS = {
    azaroth: {
        id: 'azaroth',
        name: 'Azaroth',
        icon: '🏰',
        color: '#e67e22',
        tagline: 'RPG medieval de fantasia',
        mapHint: 'Quatro regiões, dezenas de bases: colinas e estradas ao norte, floresta ao sul/leste e o Castelo de Valmont a oeste.',
        mapLabels: {
            north: '⛰️ Terras Altas do Norte',
            roads: 'Estradas de Azaroth',
            forest: '🌲 Grande Floresta (sul/leste)',
            castle: '🏰 Castelo de Valmont (oeste)'
        },
        territories: [
            // Cidades pequenas espalhadas (entradas e interior)
            { id: 'az_vila_colinas', name: 'Vila das Colinas', type: 'small_village', x: 38, y: 14, requires: [],
              desc: 'Pequena vila nas colinas do norte, ponto de partida para viajantes.', income: 150, difficulty: 1 },
            { id: 'az_vila_ponte', name: 'Vila da Ponte', type: 'small_village', x: 42, y: 28, requires: [],
              desc: 'Uma pequena vila de passagem nas estradas de Azaroth.', income: 150, difficulty: 1 },
            { id: 'az_vila_moinho', name: 'Vila do Moinho', type: 'small_village', x: 55, y: 38, requires: [],
              desc: 'Moinhos e fazendas que alimentam os viajantes.', income: 150, difficulty: 1 },
            { id: 'az_vila_vento', name: 'Vila do Vento', type: 'small_village', x: 68, y: 18, requires: [],
              desc: 'Vila aberta aos ventos do nordeste, cercada por campos.', income: 150, difficulty: 1 },
            { id: 'az_vila_outeiro', name: 'Vila do Outeiro', type: 'small_village', x: 52, y: 20, requires: ['az_vila_colinas'],
              desc: 'Povoado tranquilo no alto de um outeiro, vigiando as rotas do norte.', income: 150, difficulty: 1 },
            { id: 'az_vila_portao', name: 'Vila do Portão', type: 'small_village', x: 30, y: 24, requires: ['az_vila_ponte'],
              desc: 'Vilarejo próximo às rotas ocidentais que levam a Valmont.', income: 150, difficulty: 1 },
            { id: 'az_vila_campos', name: 'Vila dos Campos', type: 'small_village', x: 70, y: 34, requires: ['az_vila_moinho'],
              desc: 'Campos férteis e celeiros que abastecem o leste de Azaroth.', income: 150, difficulty: 1 },
            { id: 'az_vila_mercado', name: 'Vila do Mercado', type: 'small_village', x: 48, y: 50, requires: ['az_vila_ponte'],
              desc: 'Um ponto de comércio simples, mas movimentado.', income: 150, difficulty: 1 },
            { id: 'az_vila_caravana', name: 'Vila da Caravana', type: 'small_village', x: 62, y: 48, requires: ['az_vila_moinho', 'az_vila_mercado'],
              desc: 'Parada obrigatória das caravanas que cruzam Azaroth.', income: 150, difficulty: 1 },
            { id: 'az_vila_serra', name: 'Vila da Serra', type: 'small_village', x: 28, y: 56, requires: ['az_vila_ribeira'],
              desc: 'Vilarejo nas encostas rochosas do sudoeste.', income: 150, difficulty: 1 },
            { id: 'az_vila_bosque', name: 'Vila do Bosque', type: 'small_village', x: 58, y: 54, requires: ['az_vila_mercado'],
              desc: 'Uma vila à sombra das primeiras árvores antes da grande floresta.', income: 150, difficulty: 1 },
            { id: 'az_vila_cais', name: 'Cais de Azaroth', type: 'small_village', x: 36, y: 60, requires: ['az_vila_mercado'],
              desc: 'Pequeno cais fluvial onde mercadores descarregam suas mercadorias.', income: 150, difficulty: 1 },

            // Vilas médias
            { id: 'az_vila_ribeira', name: 'Ribeira de Azaroth', type: 'medium_village', x: 35, y: 45, requires: ['az_vila_ponte'],
              desc: 'Uma vila ribeirinha de porte médio, com rotas comerciais.', income: 450, difficulty: 3 },
            { id: 'az_vila_vale', name: 'Vale do Sul', type: 'medium_village', x: 40, y: 72, requires: ['az_vila_cais', 'az_vila_serra'],
              desc: 'Vale fértil do sul, protegido por colinas e rotas de comércio.', income: 450, difficulty: 3 },
            { id: 'az_posto_guarda', name: 'Posto da Guarda', type: 'medium_village', x: 24, y: 38, requires: ['az_vila_ribeira', 'az_vila_portao'],
              desc: 'Um posto fortificado que vigia o caminho para Valmont.', income: 450, difficulty: 3 },

            // Grande região de floresta (sul e leste)
            { id: 'az_floresta_borda', name: 'Borda da Floresta', type: 'forest', x: 66, y: 62, requires: ['az_vila_moinho', 'az_vila_bosque'],
              desc: 'A entrada da vasta floresta ao sul e leste de Azaroth.', income: 250, difficulty: 2 },
            { id: 'az_vila_lagoa', name: 'Vila da Lagoa', type: 'small_village', x: 58, y: 76, requires: ['az_floresta_borda'],
              desc: 'Vilarejo sereno à beira de uma lagoa próxima à floresta.', income: 150, difficulty: 2 },
            { id: 'az_floresta_profunda', name: 'Floresta Profunda', type: 'forest', x: 78, y: 72, requires: ['az_floresta_borda'],
              desc: 'Interior denso da floresta, rico em recursos e perigos.', income: 450, difficulty: 3 },
            { id: 'az_clareira_antiga', name: 'Clareira Ancestral', type: 'large_village', x: 74, y: 82, requires: ['az_floresta_profunda'],
              desc: 'Um assentamento escondido na floresta, próspero e bem defendido.', income: 700, difficulty: 4 },

            // Cidades grandes do centro-sul
            { id: 'az_cidade_cruzamento', name: 'Cidade do Cruzamento', type: 'large_village', x: 50, y: 66, requires: ['az_vila_mercado', 'az_floresta_borda'],
              desc: 'Grande cidade no cruzamento das rotas do sul; muito disputada.', income: 750, difficulty: 4 },
            { id: 'az_cidade_feira', name: 'Cidade da Grande Feira', type: 'large_village', x: 56, y: 30, requires: ['az_vila_outeiro', 'az_vila_campos'],
              desc: 'Centro comercial movimentado do norte, famoso por suas feiras sazonais.', income: 700, difficulty: 4 },

            // Castelo de Valmont (oeste, muito difícil, boss fight)
            { id: 'az_castelo_valmont', name: 'Castelo de Valmont', type: 'castle', x: 12, y: 32, requires: ['az_posto_guarda'],
              desc: 'A fortaleza imponente dos Cavaleiros de Valmont. Uma batalha de chefe aguarda aqui.',
              income: 0, difficulty: 5, bossFight: true,
              rewards: { coins: 1200 },
              boss: {
                  id: 'dom_valmont_lord',
                  name: 'Senhor de Valmont',
                  npc: true,
                  boss: true,
                  tier: 'boss',
                  world: 'azaroth',
                  bg: 'world-azaroth',
                  rarity: 'legendary',
                  level: 1,
                  role: 'Lutador',
                  types: ['Luz', 'Terra'],
                  image: 'img/characters/char_28.png',
                  icon: '🏰',
                  desc: 'O lorde implacável que comanda os Cavaleiros de Valmont. Sua guarda é de aço e sua vontade, inquebrável.',
                  phases: [0.5],
                  hp: 110, maxHp: 110, atk: 7, crit: 6, eva: 8,
                  mechanics: [
                      { type: 'warmup', until: 0.75, dealt: 0.5, atk: 3, banner: '🛡️ GUARDA FECHADA', sub: 'os cavaleiros testam sua força', desc: 'Enquanto acima de 75% de vida, o chefe segura seu poder e causa menos dano.' },
                      { type: 'phase', hpBelow: 0.5, banner: '⚔️ FÚRIA DE VALMONT', atkBonus: 3, critBonus: 6, regenMult: 1.2, heal: 15, immune: ['stunned'], desc: 'Abaixo de 50%: +3 ATK, +6 crítico, cura 15 e fica imune a atordoamento.' },
                      { type: 'pulse', every: 24, first: 10, banner: '🛡️ MURO DE AÇO', effects: [
                          { type: 'shield', target: 'self', value: 18, duration: 6 },
                          { type: 'haste', target: 'self', duration: 4 }
                      ], desc: 'A cada 24s ganha escudo e pressa.' },
                      { type: 'enrage', afterS: 70, everyS: 15, atk: 1, max: 4, banner: '🔥 CERCO IMPLACÁVEL', desc: 'Depois de 70s, ganha +1 ATK a cada 15s (até 4x).' }
                  ],
                  skills: [
                      { name: 'Golpe de Valmont', cost: 20, type: 'dmg', mult: 0.8, hits: 1, critBonus: 0, critMult: 1,
                        effects: [{ type: 'vulnerable', target: 'enemy', duration: 3 }] },
                      { name: 'Comando da Guarda', cost: 30, type: 'buff', mult: 0, hits: 0, critBonus: 0, critMult: 1,
                        effects: [
                            { type: 'heal', target: 'self', value: 10 },
                            { type: 'stat', stat: 'atk', value: 3, target: 'self', duration: 5 }
                        ] },
                      { name: 'Investida do Castelo', cost: 55, type: 'dmg', mult: 1.15, hits: 1, critBonus: 5, critMult: 1,
                        channel: true, channelMult: 3.2, aoe: true,
                        effects: [
                            { type: 'stun', target: 'enemy', duration: 1.5 },
                            { type: 'weak', target: 'enemy', value: 3, duration: 5 }
                        ] }
                  ]
              } },
        ],
    },
};

// ---------- mundos seguintes ----------
// Os ARCOS da História viram REGIÕES. Cada região conserva as 3 bases antigas (Entrada/Interior/Reduto)
// e ganha 9 bases novas em 3 locais extras, totalizando 48 por mundo.
const GENERATED_DETAILS = {
    silversword: { prefix: 'sw', castle: 'Salão dos Oligarcas', hint: 'Vilas oprimidas, guardas da oligarquia e o salão onde os nobres decidem o destino de todos.' },
    midgard:     { prefix: 'mg', castle: 'Coração Corrompido', hint: 'Fiordes, clãs Vikings e templos de samurais cercados pela energia sombria.' },
    sabath:      { prefix: 'sb', castle: 'Umbra', hint: 'Redomas, Inquisição, Oposição e as trevas de Umbra disputam o que sobrou do mundo.' },
    tellus:      { prefix: 'tl', castle: 'Torre dos Grimórios', hint: 'Vilarejos sem mana, a Academia, os Cavaleiros Mágicos e a torre dos grimórios.' },
    condor:      { prefix: 'cd', castle: 'Sombra do Condor', hint: 'Das ruas da cidade até o esquema na polícia, todos os caminhos levam ao Condor.' },
};

function dominationBoss(world, bossDef) {
    return {
        id: `dom_${world.id}_boss`,
        name: bossDef?.name || `Senhor de ${world.name}`,
        npc: true, boss: true, tier: 'boss',
        world: world.id, bg: `world-${world.id}`,
        rarity: 'legendary', level: 1, role: 'Lutador', types: ['Trevas'],
        image: 'img/characters/char_28.png', icon: world.icon,
        desc: `O chefe final de ${world.name}. Derrote-o para tomar o último castelo do mundo.`,
        phases: [0.5], hp: 120, maxHp: 120, atk: 8, crit: 6, eva: 8,
        mechanics: [
            { type: 'phase', hpBelow: 0.5, banner: '⚔️ SEGUNDA FASE', atkBonus: 3, critBonus: 6, heal: 15, immune: ['stunned'], desc: 'Abaixo de 50% de vida o chefe ataca mais e se recupera.' },
            { type: 'pulse', every: 22, first: 10, banner: '🛡️ GUARDA DO CHEFE', effects: [
                { type: 'shield', target: 'self', value: 18, duration: 6 }
            ], desc: 'A cada 22s ganha um escudo.' },
            { type: 'enrage', afterS: 70, everyS: 15, atk: 1, max: 4, banner: '🔥 CERCO FINAL', desc: 'Depois de 70s, ganha +1 ATK a cada 15s (até 4x).' }
        ],
        skills: [
            { name: 'Golpe Pesado', cost: 20, type: 'dmg', mult: 0.8, hits: 1, critBonus: 0, critMult: 1,
                effects: [{ type: 'vulnerable', target: 'enemy', duration: 3 }] },
            { name: 'Orgulho', cost: 30, type: 'buff', mult: 0, hits: 0, critBonus: 0, critMult: 1,
                effects: [{ type: 'heal', target: 'self', value: 10 }, { type: 'stat', stat: 'atk', value: 3, target: 'self', duration: 5 }] },
            { name: 'Investida Final', cost: 55, type: 'dmg', mult: 1.1, hits: 1, critBonus: 5, critMult: 1, aoe: true,
                effects: [{ type: 'stun', target: 'enemy', duration: 1 }, { type: 'weak', target: 'enemy', value: 3, duration: 5 }] }
        ]
    };
}

function legacyId(prefix, region, area) { return `${prefix}_${region}_${area}`; }
function extraId(prefix, region, locale, area) { return `${prefix}_${region}_${locale}_${area}`; }

function difficultyFor(regionIndex, locale, area, legacy) {
    const r = regionIndex + 1;
    if (legacy) return Math.min(5, 1 + regionIndex + (area === 3 ? 1 : 0));
    return Math.min(5, r + (locale >= 3 ? 1 : 0) + (area === 3 ? 1 : 0));
}

function generatedTerritories(world, detail) {
    const out = [];
    const suffix = ['Entrada', 'Interior', 'Reduto'];
    const regionNames = (DOMINATION_REGIONS[world.id] || []).map(r => r.name);
    world.arcs.forEach((arc, a) => {
        const region = DOMINATION_REGIONS[world.id]?.[a];
        for (let locale = 1; locale <= 4; locale++) {
            for (let area = 1; area <= 3; area++) {
                const legacy = locale === 1;
                const final = a === world.arcs.length - 1 && legacy && area === 3;
                const type = final ? 'castle'
                    : (legacy ? (a >= 2 && area === 3) ? 'large_village'
                        : (a >= 1 && area === 3) ? 'medium_village'
                        : (a >= 2 && area === 2) ? 'forest' : 'small_village'
                    : (area === 3 && a >= 2) ? 'large_village'
                    : (area === 3) ? 'medium_village'
                    : (area === 2 && a >= 1) ? 'forest' : 'small_village');
                const requires = area > 1
                    ? [legacy ? legacyId(detail.prefix, a + 1, area - 1) : extraId(detail.prefix, a + 1, locale, area - 1)]
                    : locale > 1
                        // O local 1 são as 3 bases legadas (prefixo_r_area), não prefixo_r_l1_area.
                        ? [(locale - 1 === 1)
                            ? legacyId(detail.prefix, a + 1, 3)
                            : extraId(detail.prefix, a + 1, locale - 1, 3)]
                        : a > 0
                            ? [legacyId(detail.prefix, a, 3)]
                            : [];
                const id = legacy ? legacyId(detail.prefix, a + 1, area) : extraId(detail.prefix, a + 1, locale, area);
                const baseIncome = TERRITORY_TYPES[type]?.income || 0;
                out.push({
                    id,
                    name: final ? detail.castle
                        : legacy ? `${arc.name} — ${suffix[area - 1]}`
                        : `${arc.name} — ${LOCALE_NAMES[locale - 1]} (${AREA_NAMES[area - 1]})`,
                    type,
                    regionId: `r${a + 1}`,
                    region: regionNames[a] || arc.name,
                    locale: legacy ? (region?.locales?.[0] || arc.name) : (region?.locales?.[locale - 1] || `${arc.name} — ${LOCALE_NAMES[locale - 1]}`),
                    area: legacy ? suffix[area - 1] : AREA_NAMES[area - 1],
                    x: legacy ? (final ? 50 : 20 + area * 25 + (a % 2 ? 4 : 0))
                        : Math.min(90, 16 + (locale - 1) * 20 + area * 4 + (a % 2 ? 2 : 0)),
                    y: legacy ? (final ? 88 : 16 + a * 20 + (area === 2 ? 4 : 0))
                        : Math.min(86, 10 + a * 18 + (locale - 1) * 3 + area * 3),
                    requires,
                    desc: final
                        ? `O último reduto de ${world.name}. ${detail.hint}`
                        : legacy ? `${suffix[area - 1]} de ${arc.name}, em ${world.name}.`
                        : `${AREA_NAMES[area - 1]} do local ${LOCALE_NAMES[locale - 1]} em ${arc.name}, ${world.name}.`,
                    income: type === 'castle' ? 0 : legacy
                        ? baseIncome + a * 50
                        : baseIncome + a * 50 + locale * 25 + area * 15,
                    difficulty: difficultyFor(a, locale, area, legacy),
                    ...(final ? { bossFight: true, boss: dominationBoss(world, world.bosses?.[world.bosses.length - 1]), rewards: { coins: 1200 } } : {})
                });
            }
        }
    });
    return out;
}

// Bases extras de Azaroth: as 22 artesanais ficam onde sempre ficaram; 26 novas espalhadas pelas 4 regiões.
const AZ_REGION_BY_ID = {
    az_vila_colinas: 'r1', az_vila_vento: 'r1', az_vila_outeiro: 'r1', az_vila_campos: 'r1', az_cidade_feira: 'r1',
    az_vila_ponte: 'r2', az_vila_moinho: 'r2', az_vila_mercado: 'r2', az_vila_caravana: 'r2', az_vila_ribeira: 'r2', az_cidade_cruzamento: 'r2',
    az_vila_serra: 'r3', az_vila_bosque: 'r3', az_vila_cais: 'r3', az_vila_vale: 'r3', az_floresta_borda: 'r3', az_vila_lagoa: 'r3', az_floresta_profunda: 'r3', az_clareira_antiga: 'r3',
    az_vila_portao: 'r4', az_posto_guarda: 'r4', az_castelo_valmont: 'r4',
};
const AZ_REGION_ANCHOR = { r1: 'az_vila_colinas', r2: 'az_vila_ponte', r3: 'az_floresta_borda', r4: 'az_posto_guarda' };
// 22 bases artesanais + 26 geradas = 48. As cotas completam 12 por região
// considerando a distribuição histórica (r1 5, r2 6, r3 8, r4 3).
const AZ_QUOTA = { r1: 7, r2: 6, r3: 4, r4: 9 };

function azarothExtraTerritories() {
    const out = [];
    const regions = DOMINATION_REGIONS.azaroth;
    for (const region of regions) {
        const ri = Number(region.id.slice(1));
        let made = 0;
        for (let locale = 2; locale <= 4 && made < AZ_QUOTA[region.id]; locale++) {
            for (let area = 1; area <= 3 && made < AZ_QUOTA[region.id]; area++) {
                const prev = area > 1
                    ? `az_r${ri}_l${locale}_a${area - 1}`
                    : locale === 2 ? AZ_REGION_ANCHOR[region.id] : `az_r${ri}_l${locale - 1}_a3`;
                const type = (area === 3 && ri >= 3) ? 'large_village'
                    : area === 3 ? 'medium_village'
                    : area === 2 ? 'forest' : 'small_village';
                out.push({
                    id: `az_r${ri}_l${locale}_a${area}`,
                    name: `${region.locales[locale - 1] || region.name} — ${AREA_NAMES[area - 1]}`,
                    type,
                    regionId: region.id, region: region.name,
                    locale: region.locales[locale - 1] || region.name, area: AREA_NAMES[area - 1],
                    x: ri === 3 ? Math.min(92, 58 + locale * 7 + area * 2)
                        : ri === 4 ? 8 + locale * 5 + area * 2
                        : ri === 2 ? 24 + locale * 8 + area * 2
                        : 30 + locale * 8 + area * 2,
                    y: ri === 3 ? 58 + locale * 3 + area * 2
                        : ri === 4 ? 26 + locale * 4 + area * 2
                        : ri === 2 ? 34 + locale * 3 + area * 2
                        : 8 + locale * 3 + area * 2,
                    requires: [prev],
                    desc: `${AREA_NAMES[area - 1]} do local ${region.locales[locale - 1] || region.name}, em ${region.name}.`,
                    income: (TERRITORY_TYPES[type]?.income || 0) + ri * 40 + locale * 20 + area * 10,
                    difficulty: Math.min(5, ri + (locale >= 3 ? 1 : 0) + (area === 3 ? 1 : 0)),
                });
                made++;
            }
        }
    }
    return out;
}

DOMINATION_WORLDS.azaroth.territories.push(...azarothExtraTerritories());

for (const world of WORLDS) {
    if (DOMINATION_WORLDS[world.id]) continue;
    const detail = GENERATED_DETAILS[world.id];
    if (!detail) continue;
    DOMINATION_WORLDS[world.id] = {
        id: world.id,
        name: world.name,
        icon: world.icon,
        color: world.color,
        tagline: world.tagline,
        mapHint: detail.hint,
        mapLabels: {
            north: `${world.name} — norte`,
            roads: `Rotas de ${world.name}`,
            forest: `Regiões de ${world.arcs[1]?.name || world.name}`,
            castle: `🏰 ${detail.castle}`
        },
        territories: generatedTerritories(world, detail),
    };
}

// Instalações especiais: some bases viram centros de treino/academia e podem ser aprimoradas
// para gerar soldados mais fortes sem ocupar personagens do jogador.
// Bônus dos soldados automáticos gerados por uma academia aprimorada (0..3).
export function trainingDefenseBonus(level) {
    const l = Math.max(0, Math.min(3, Math.floor(Number(level) || 0)));
    return { level: l * 2, points: l * 6, soldiers: l >= 2 ? 1 : 0 };
}

const ACADEMY_NAMES = {
    azaroth: 'Centro de Treinamento',
    silversword: 'Academia da Oligarquia',
    midgard: 'Templo de Treino dos Clãs',
    sabath: 'Convento de Treino',
    tellus: 'Academia de Magia',
    condor: 'Academia de Polícia',
};

// ---------- enriquecimento final ----------
// Preenche hierarquia, dificuldade legível, artefato da região e chance de emboscada em TODA base.
function enrichTerritory(world, t, counters) {
    // As bases artesanais de Azaroth não tinham regionId no JSON antigo: o mapa de ids resolve isso.
    const legacyRegionId = AZ_REGION_BY_ID[t.id];
    const wantedId = t.regionId || legacyRegionId || 'r1';
    const region = (DOMINATION_REGIONS[world.id] || []).find(r => r.id === wantedId)
        || (DOMINATION_REGIONS[world.id] || [])[0];
    const regionId = region?.id || 'r1';
    const art = dominationArtifactsFor(world.id, t.bossFight ? 'castle' : regionId)[0] || null;
    const idx = counters[regionId] || 0;
    counters[regionId] = idx + 1;
    return {
        ...t,
        regionId,
        region: t.region || region?.name || world.name,
        locale: t.locale || region?.locales?.[Math.floor(idx / 3) % (region?.locales?.length || 1)] || region?.name || '',
        area: t.area || AREA_NAMES[idx % AREA_NAMES.length],
        difficultyLabel: DIFFICULTY_LABELS[Math.max(1, Math.min(5, Number(t.difficulty) || 1))],
        // Emboscadas eram raras demais: agora difficulty 1..5 => 36%..60%, com bônus de Reduto.
        ambushChance: t.ambushChance ?? Math.min(0.75,
            0.30 + (Number(t.difficulty) || 1) * 0.06 + (t.area === 'Reduto' ? 0.06 : 0)),
        artifactId: art?.id || null,
        artifactName: art?.name || null,
    };
}

for (const world of Object.values(DOMINATION_WORLDS)) {
    const counters = {};
    world.regions = DOMINATION_REGIONS[world.id] || [];
    world.territories = world.territories.map(t => enrichTerritory(world, t, counters));
    for (const region of world.regions) {
        region.baseCount = world.territories.filter(t => t.regionId === region.id).length;
        region.artifact = dominationArtifactsFor(world.id, region.id)[0] || null;
        // Duas bases por região viram centro de treino/academia (nunca o castelo do chefe).
        const candidates = world.territories.filter(t => t.regionId === region.id && !t.bossFight);
        for (const t of candidates) { t.facility = null; t.facilityName = null; }
        for (const i of [2, 7]) {
            const t = candidates[i];
            if (!t) continue;
            t.facility = 'academy';
            t.facilityName = ACADEMY_NAMES[world.id] || 'Centro de Treinamento';
        }
    }
}

// ---------- layout do mapa ----------
// Distribuição orgânica: cada região tem 12 pontos específicos, escolhidos à mão,
// com espaços vazios no meio e sem simetria entre quadrantes.
const MAP_QUADRANTS = [
    { x: 0, y: 0 },   // r1 — noroeste
    { x: 50, y: 0 },  // r2 — nordeste
    { x: 50, y: 50 }, // r3 — sudeste
    { x: 0, y: 50 },  // r4 — sudoeste
];
// 12 pontos por região, coordenadas locais 0–50. Ordem: por local (4) × área (3).
// As formas são diferentes entre si para o mapa não parecer espelhado.
const REGION_SLOTS = [
    [ // r1 — vilas nas colinas, clareira no centro
        [8,8],[10,26],[6,44],    // local 1
        [28,6],[30,24],[22,36],  // local 2
        [44,10],[44,28],[44,44], // local 3
        [14,38],[36,36],[20,14], // local 4
    ],
    [ // r2 — rotas/ruas, vazios irregulares
        [7,7],[8,26],[8,44],
        [26,8],[24,28],[24,44],
        [44,8],[44,28],[44,44],
        [16,16],[36,16],[34,38],
    ],
    [ // r3 — floresta/distrito, manchas densas e vazios
        [9,8],[6,28],[8,44],
        [28,7],[28,24],[24,42],
        [44,10],[44,28],[44,44],
        [16,16],[36,36],[14,36],
    ],
    [ // r4 — subida torta até a fortaleza
        [8,10],[8,28],[7,44],
        [26,8],[24,24],[26,42],
        [44,7],[44,28],[44,44],
        [16,36],[36,36],[18,16],
    ],
];
// local/área preferidos -> índice no array de 12 (0..11 = local*3+area)
const SLOT_FOR_CELL = [
    [0, 1, 2],   // local 1
    [3, 4, 5],   // local 2
    [6, 7, 8],   // local 3
    [9, 10, 11], // local 4
];
const CELL_FOR_SLOT = Array(12);
SLOT_FOR_CELL.forEach((rows, col) => rows.forEach((slot, area) => { CELL_FOR_SLOT[slot] = [col, area]; }));
const AREA_ROW = (area) => /entrada|acesso/i.test(area || '') ? 0 : /interior/i.test(area || '') ? 1 : /reduto/i.test(area || '') ? 2 : 0;
const mapHash = (s) => {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return ((h >>> 0) % 1000) / 1000;
};

function spreadMap(world) {
    (world.regions || []).forEach((region, ri) => {
        const q = MAP_QUADRANTS[ri % MAP_QUADRANTS.length];
        const slots = REGION_SLOTS[ri % REGION_SLOTS.length];
        const list = world.territories.filter(t => t.regionId === region.id);
        const used = new Set();

        const preferred = list.map(t => {
            const li = (region.locales || []).indexOf(t.locale);
            return {
                t,
                col: Math.max(0, Math.min(3, li < 0 ? 0 : li)),
                areaRow: Math.max(0, Math.min(2, AREA_ROW(t.area))),
            };
        }).sort((a, b) => (a.areaRow - b.areaRow) || (a.col - b.col) || a.t.id.localeCompare(b.t.id));

        const placed = [];
        for (const item of preferred) {
            const wanted = SLOT_FOR_CELL[item.col][item.areaRow];
            let slot = wanted;
            if (used.has(slot)) {
                slot = slots.map((_, i) => i)
                    .filter(i => !used.has(i))
                    .sort((a, b) => {
                        const da = Math.hypot(slots[a][0]-slots[wanted][0], slots[a][1]-slots[wanted][1]);
                        const db = Math.hypot(slots[b][0]-slots[wanted][0], slots[b][1]-slots[wanted][1]);
                        return da - db || a - b;
                    })[0];
            }
            if (slot === undefined) continue;
            used.add(slot);
            const [lx, ly] = slots[slot];
            const jx = (mapHash(`jx:${world.id}:${item.t.id}`) - 0.5) * 0.8;
            const jy = (mapHash(`jy:${world.id}:${item.t.id}`) - 0.5) * 0.8;
            const [cellCol, cellRow] = CELL_FOR_SLOT[slot] || [item.col, item.areaRow];
            item.t.mapCol = cellCol + 1;
            item.t.mapRow = cellRow + 1;
            item.t.mapSlot = slot + 1;
            item.t.x = q.x + lx + jx;
            item.t.y = q.y + ly + jy;
            placed.push(item.t);
        }
        // Separação retangular: evita sobreposição real dos nós (110x~55px) no mapa.
        const nodeW = 11.8, nodeH = 10.2, gap = 1.0;
        const needW = nodeW + gap, needH = nodeH + gap;
        for (let pass = 0; pass < 40; pass++) {
            for (let i = 0; i < placed.length; i++) {
                for (let j = i + 1; j < placed.length; j++) {
                    const a = placed[i], b = placed[j];
                    let dx = b.x - a.x, dy = b.y - a.y;
                    const adx = Math.abs(dx), ady = Math.abs(dy);
                    if (adx >= needW || ady >= needH) continue;
                    const ox = needW - adx, oy = needH - ady;
                    if (ox < oy) {
                        const s = (dx < 0 ? -1 : 1) * ox / 2;
                        a.x -= s; b.x += s;
                    } else {
                        const s = (dy < 0 ? -1 : 1) * oy / 2;
                        a.y -= s; b.y += s;
                    }
                }
                const a = placed[i];
                a.x = Math.max(q.x + 4, Math.min(q.x + 46, a.x));
                a.y = Math.max(q.y + 4, Math.min(q.y + 46, a.y));
            }
        }
        for (const t of placed) { t.x = Math.round(t.x * 10) / 10; t.y = Math.round(t.y * 10) / 10; }
    });
}

for (const world of Object.values(DOMINATION_WORLDS)) spreadMap(world);

// json/npcs.json usa "mitgard" (typo histórico) enquanto a História usa "midgard".
export const NPC_WORLD_ALIASES = { midgard: ['midgard', 'mitgard'] };
export function npcWorldMatches(char, worldId) {
    const w = String(char?.world || '').toLowerCase();
    const target = String(worldId || '').toLowerCase();
    return w === target || (NPC_WORLD_ALIASES[target] || []).includes(w);
}

export const DOMINATION_WORLD_ORDER = Object.keys(DOMINATION_WORLDS);

export function getDominationWorld(worldId) {
    return DOMINATION_WORLDS[worldId] || null;
}

export function getTerritory(worldId, territoryId) {
    const w = getDominationWorld(worldId);
    if (!w) return null;
    return w.territories.find(t => t.id === territoryId) || null;
}

export function territoryIncome(t) {
    if (!t) return 0;
    return Number(t.income ?? TERRITORY_TYPES[t.type]?.income ?? 0);
}

export function territoryArtifact(t) {
    return t?.artifactId ? findDominationArtifact(t.artifactId) : null;
}

export function territoryDifficulty(t) {
    return Math.max(1, Math.min(5, Number(t?.difficulty) || 1));
}

export function territoryRegion(worldId, regionId) {
    const w = getDominationWorld(worldId);
    return (w?.regions || []).find(r => r.id === regionId) || null;
}
