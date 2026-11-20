// js/data/domination-data.js — dados da Dominação por mundo (Azaroth detalhado + mundos seguintes gerados a partir da História).
import { WORLDS } from './story-data.js';
// Cada território: id, name, type ('small_village'|'medium_village'|'large_village'|'castle'|'forest'),
// income (moedas/dia, 0 para especiais), difficulty (1 fácil .. 5 muito difícil), bossFight (bool),
// desc, x/y (%) para o mapa, requires (ids que precisam estar conquistados antes, vazio = disponível no início),
// rewards: { coins?, chars?: [{id}] } concedidos na 1ª conquista.

export const TERRITORY_TYPES = {
    small_village:  { label: 'Vila pequena', income: 150,  difficulty: 1 },
    medium_village: { label: 'Vila média',   income: 450,  difficulty: 3 },
    large_village:  { label: 'Vila grande',  income: 700,  difficulty: 4 },
    forest:         { label: 'Região',       income: 250,  difficulty: 2 },
    castle:         { label: 'Castelo',      income: 0,    difficulty: 5 },
};

export const DOMINATION_WORLDS = {
    azaroth: {
        id: 'azaroth',
        name: 'Azaroth',
        icon: '🏰',
        color: '#e67e22',
        tagline: 'RPG medieval de fantasia',
        mapHint: 'Um mapa-múndi de vilas e cidades espalhadas por Azaroth: estradas ao norte e centro, grande floresta ao sul/leste e, a oeste, o Castelo de Valmont.',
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
// Azaroth tem um mapa artesanal. Os demais mundos usam os ARCOS da História como base:
// cada arco vira 3 territórios (entrada/interior/reduto) e o último reduto vira castelo com chefe.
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

function generatedTerritories(world, detail) {
    const out = [];
    const suffix = ['Entrada', 'Interior', 'Reduto'];
    world.arcs.forEach((arc, a) => {
        for (let j = 0; j < 3; j++) {
            const final = a === world.arcs.length - 1 && j === 2;
            const type = final ? 'castle'
                : (a >= 2 && j === 2) ? 'large_village'
                : (a >= 1 && j === 2) ? 'medium_village'
                : (a >= 2 && j === 1) ? 'forest'
                : 'small_village';
            const requires = [];
            if (j > 0) requires.push(`${detail.prefix}_${a + 1}_${j}`);
            if (a > 0 && j === 0) requires.push(`${detail.prefix}_${a}_3`);
            out.push({
                id: `${detail.prefix}_${a + 1}_${j + 1}`,
                name: final ? detail.castle : `${arc.name} — ${suffix[j]}`,
                type,
                x: final ? 50 : 20 + j * 30 + (a % 2 ? 4 : 0),
                y: final ? 88 : 16 + a * 20 + (j === 1 ? 4 : 0),
                requires,
                desc: final
                    ? `O último reduto de ${world.name}. ${detail.hint}`
                    : `${suffix[j]} de ${arc.name}, em ${world.name}.`,
                income: (TERRITORY_TYPES[type]?.income || 0) + (type === 'castle' ? 0 : a * 50),
                difficulty: Math.min(5, 1 + a + (j === 2 ? 1 : 0)),
                ...(final ? { bossFight: true, boss: dominationBoss(world, world.bosses?.[world.bosses.length - 1]), rewards: { coins: 1200 } } : {})
            });
        }
    });
    return out;
}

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
