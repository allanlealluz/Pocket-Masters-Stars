// js/data/planets.js — mundos alternativos e planetas possíveis da Incursão.
//
// Cada um dos 6 mundos da história tem uma versão alternativa (`<id>_alt`), que é um
// "mundo paralelo" daquele cenário. Elas NÃO entram em WORLDS: o Modo História, a
// Dominação, a Fortaleza e o Abismo continuam usando só os 6 mundos originais.
//
// Usado em:
//   - Criador de ficha (criador.js), Criador de Chefes (criador-boss.js) e Criador de
//     Artefatos (criador-aux.js): opções de mundo agrupadas em "Mundos da história" e
//     "Versões alternativas".
//   - Incursão: POSSIBLE_PLANETS reúne os 12 planetas possíveis (6 da história + 6
//     alternativos). Uma edição pode ligar um planeta ao mundo correspondente pelo campo
//     `world` (ex.: inc1_gelo -> world: 'midgard'), e o Criador de Chefes/Ficha/Artefato
//     aceita qualquer id daqui.
//
// Fundos de arena: a convenção é `world-<id>` (ver js/data/arena-bg.js).
import { WORLDS } from './story-data.js';

export const ALTERNATE_WORLDS = [
    {
        id: 'azaroth_alt', altOf: 'azaroth', alternate: true,
        name: 'Azaroth Caído', icon: '🩸', color: '#b33939',
        tagline: 'RPG medieval sombrio',
        desc: 'Nesta versão, o Rei Demônio venceu: Valmont caiu, os orks tombaram sob a coroa sombria e os antigos heróis agora marcham como servos das trevas. O reino virou um império de cinzas onde cada vila paga tributo em sangue.'
    },
    {
        id: 'silversword_alt', altOf: 'silversword', alternate: true,
        name: 'Silversword Rebelde', icon: '🕊️', color: '#00b894',
        tagline: 'RPG medieval de rebelião',
        desc: 'Nesta versão, os rebeldes derrubaram a oligarquia de verdade. O Salão dos Oligarcas virou praça pública, mas a liberdade nova logo rachou: antigos aliados disputam o poder e senhores da guerra cobram velhas dívidas em sangue.'
    },
    {
        id: 'midgard_alt', altOf: 'midgard', alternate: true,
        name: 'Midgard Vulcânico', icon: '🌋', color: '#e17055',
        tagline: 'RPG nórdico de fogo',
        desc: 'O inverno de Nívargar derreteu de uma vez e acordou vulcões sob os fiordes. Clãs vikings e samurais disputam as terras queimadas enquanto gigantes de magma e draugr de cinza sobem das fendas.'
    },
    {
        id: 'sabath_alt', altOf: 'sabath', alternate: true,
        name: 'Sabath Sem Redomas', icon: '🌑', color: '#5f4bb6',
        tagline: 'RPG medieval de trevas',
        desc: 'Sabath nunca ergueu as redomas. O demônio ancestral tomou o céu, e a Inquisição, a Oposição e Umbra sobrevivem em cidades subterrâneas, disputando as últimas brasas de luz antes que o mundo acabe de vez.'
    },
    {
        id: 'tellus_alt', altOf: 'tellus', alternate: true,
        name: 'Tellus Mecânico', icon: '⚙️', color: '#16a085',
        tagline: 'RPG de magia e engrenagens',
        desc: 'Nesta versão, Tellus trocou os grimórios por engrenagens: máquinas movidas a mana cruzam o deserto e as antigas vilas viraram cidades-forja. A magia não sumiu — agora ela tem patente, preço e dono.'
    },
    {
        id: 'condor_alt', altOf: 'condor', alternate: true,
        name: 'Condor Caído', icon: '🌆', color: '#d63031',
        tagline: 'RPG policial em colapso',
        desc: 'O Condor caiu cedo e levou junto a polícia, o tráfico e a política da cidade. Nesta versão, milícias, caçadores de recompensa e justiceiros dividem as ruas — e a lei é só quem paga mais.'
    }
];

// Todos os mundos aceitos nos criadores (os 6 da história + as 6 versões alternativas).
export const CREATOR_WORLDS = [...WORLDS, ...ALTERNATE_WORLDS];

// Os 12 planetas possíveis da Incursão: cada mundo da história é um planeta possível,
// e cada versão alternativa também. `id` e `world` coincidem com o mundo de origem.
const toPlanet = (w, alternate) => ({
    id: w.id,
    world: w.id,
    name: w.name,
    icon: w.icon,
    color: w.color,
    tagline: w.tagline,
    desc: w.desc,
    alternate,
    source: alternate ? 'alternate' : 'story',
    ...(w.altOf ? { altOf: w.altOf } : {})
});

export const POSSIBLE_PLANETS = [
    ...WORLDS.map(w => toPlanet(w, false)),
    ...ALTERNATE_WORLDS.map(w => toPlanet(w, true))
];

export const creatorWorldById = (id) => CREATOR_WORLDS.find(w => w.id === id) || null;
export const possiblePlanetById = (id) => POSSIBLE_PLANETS.find(p => p.id === id || p.world === id) || null;
export const isAlternateWorld = (id) => ALTERNATE_WORLDS.some(w => w.id === id);
