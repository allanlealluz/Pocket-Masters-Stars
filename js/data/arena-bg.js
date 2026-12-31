// js/arena-bg.js — CATÁLOGO DE FUNDOS DE ARENA. Sem DOM: só dados + resolução.
//
// Cada modo de jogo escolhe um id e manda no Battle (`new Battle(a, b, { bg: 'world-azaroth' })`).
// O id viaja no snapshot e a UI (ui-arena.js) aplica as cores/imagem no #stage.
//
//   name    rótulo (para debug/tela de info)
//   img     imagem de fundo opcional; null = só o degradê (as cores abaixo)
//           pode ser string CSS (url(...), url(a), url(b) para fallback em camadas) ou array de candidatos.
//   sky     topo do céu
//   mid     meio do cenário
//   floor   linha do horizonte/chão iluminado
//   ground  chão em primeiro plano
//   bottom  base da tela
//   glow    luz/realce do chão (aceita rgba para transparência)
//
// Para criar um fundo novo: uma entrada aqui (e nada mais). Para usar uma imagem, é só preencher `img`.
// Convenção de ids:
//   world-<id>          um fundo por mundo do Modo História
//   area-<mundo>-<slug> um fundo por área/arco (herda a paleta do mundo; imagem automática por arquivo)
//   pvp, ia, coliseu    fundos dos outros modos
//
// Imagens por área (automáticas, sem precisar cadastrar): coloque em img/fundos/
//   img/fundos/<mundo>-<slug>.jpg        -> fundo específico da área
//   img/fundos/<mundo>-generic.jpg       -> fallback do mundo (se a área não tiver imagem)
// Ex.: azaroth-generic.jpg, azaroth-estradas-de-azaroth.jpg
export const DEFAULT_BG = 'default';

export const ARENA_BGS = {
    default: {
        name: 'Arena', img: 'img/fundos/arena_bg.png',
        sky: '#150d2b', mid: '#2a1a4d', floor: '#3b2a63', ground: '#14121d', bottom: '#0a0a11',
        glow: 'rgba(0,210,211,.28)'
    },

    // ---------- modos ----------
    pvp: {
        name: 'Arena PvP', img: 'img/fundos/arena_bg.png',
        sky: '#150d2b', mid: '#2a1a4d', floor: '#3b2a63', ground: '#14121d', bottom: '#0a0a11',
        glow: 'rgba(0,210,211,.28)'
    },
    ia: {
        name: 'Arena contra a IA', img: 'img/fundos/arena_bg.png',
        sky: '#150d2b', mid: '#2a1a4d', floor: '#3b2a63', ground: '#14121d', bottom: '#0a0a11',
        glow: 'rgba(0,210,211,.28)'
    },
    coliseu: {
        name: 'Coliseu', img: null,
        sky: '#201408', mid: '#4a3010', floor: '#7a5424', ground: '#1a1008', bottom: '#070402',
        glow: 'rgba(241,196,78,.30)'
    },
    abismo: {
        name: 'Abismo', img: 'img/fundos/abismo-generic.png', pos: 'center bottom',
        sky: '#4b0084', mid: '#29094f', floor: '#321362', ground: '#0c001b', bottom: '#0a0215',
        glow: 'rgba(155,89,255,.30)'
    },

    // ---------- eventos sazonais ----------
    // Fundo do Natal: img/eventos/natal-bg.png — 960x540 (exportado do SVG com xMidYMax slice).
    'evento-natal': {
        name: 'Vila do Natal', img: 'img/eventos/natal-bg.png',
        sky: '#08182e', mid: '#123a52', floor: '#1d5a55', ground: '#08201c', bottom: '#040d10',
        glow: 'rgba(120,255,205,.35)'
    },
    // Incursão: espaço profundo com três planetas em rota de colisão.
    'evento-incursao': {
        name: 'Incursão', img: 'img/eventos/incursao.jpg', pos: 'center 40%',
        sky: '#0d0720', mid: '#1e1147', floor: '#3a1e6e', ground: '#120a26', bottom: '#060312',
        glow: 'rgba(162,155,254,.35)'
    },

    // ---------- Modo História: 1 por mundo ----------
    // (quando cada arco tiver o seu, é só declarar area-... e apontar no arco em story-data.js)
    // Cada mundo aponta direto para o arquivo que existe em img/fundos (evita request 404 e
    // garante que o fundo apareça mesmo em navegador que não faz fallback entre camadas).
    'world-azaroth': {
        name: 'Azaroth', img: 'img/fundos/azaroth-generic.jpg', pos: 'center 72%',
        sky: '#2b1408', mid: '#55280f', floor: '#6b3a18', ground: '#1a0d06', bottom: '#090402',
        glow: 'rgba(230,126,34,.30)'
    },
    'world-silversword': {
        name: 'Silversword', img: 'img/fundos/silversword-generic.jpg', pos: 'center 72%',
        sky: '#12202b', mid: '#24384a', floor: '#3a5266', ground: '#101820', bottom: '#05080b',
        glow: 'rgba(178,190,195,.25)'
    },
    'world-midgard': {
        name: 'Midgard', img: 'img/fundos/midgard-generic.png', pos: 'center 72%',
        sky: '#0b1c2e', mid: '#143a56', floor: '#2a5f7f', ground: '#0a1520', bottom: '#03080d',
        glow: 'rgba(116,185,255,.32)'
    },
    'world-sabath': {
        name: 'Tales of Sabath', img: 'img/fundos/sabath-generic.png', pos: 'center 72%',
        sky: '#160b1f', mid: '#2e1440', floor: '#452263', ground: '#120a1a', bottom: '#050208',
        glow: 'rgba(162,155,254,.30)'
    },
    'world-tellus': {
        name: 'Tellus', img: 'img/fundos/tellus-generic.png', pos: 'center 72%',
        sky: '#0a1f12', mid: '#14402a', floor: '#24603f', ground: '#0a1a11', bottom: '#030805',
        glow: 'rgba(46,204,113,.30)'
    },
    'world-condor': {
        name: 'Sombra do Condor', img: 'img/fundos/condor-generic.png', pos: 'center 72%',
        sky: '#1a0c10', mid: '#3a1620', floor: '#5a2430', ground: '#140a0d', bottom: '#050203',
        glow: 'rgba(231,76,60,.30)'
    },

    // ---------- Versões alternativas dos mundos (só criadores/Incursão) ----------
    // Reaproveitam a imagem genérica do mundo de origem, com paleta própria.
    'world-azaroth_alt': {
        name: 'Azaroth Caído', img: 'img/fundos/azaroth-generic.jpg', pos: 'center 72%',
        sky: '#2a0808', mid: '#541111', floor: '#7a1d1d', ground: '#1a0606', bottom: '#080202',
        glow: 'rgba(200,50,50,.35)'
    },
    'world-silversword_alt': {
        name: 'Silversword Rebelde', img: 'img/fundos/silversword-generic.jpg', pos: 'center 72%',
        sky: '#0a2420', mid: '#123f38', floor: '#1f5e52', ground: '#071a16', bottom: '#020b09',
        glow: 'rgba(0,184,148,.32)'
    },
    'world-midgard_alt': {
        name: 'Midgard Vulcânico', img: 'img/fundos/midgard-generic.png', pos: 'center 72%',
        sky: '#2e1208', mid: '#5c2510', floor: '#8a3a18', ground: '#1c0c06', bottom: '#0a0402',
        glow: 'rgba(255,120,50,.38)'
    },
    'world-sabath_alt': {
        name: 'Sabath Sem Redomas', img: 'img/fundos/sabath-generic.png', pos: 'center 72%',
        sky: '#0e0717', mid: '#1f1033', floor: '#321a52', ground: '#0d0616', bottom: '#030108',
        glow: 'rgba(95,75,182,.36)'
    },
    'world-tellus_alt': {
        name: 'Tellus Mecânico', img: 'img/fundos/tellus-generic.png', pos: 'center 72%',
        sky: '#14201c', mid: '#233f36', floor: '#366055', ground: '#0d1714', bottom: '#040806',
        glow: 'rgba(22,160,133,.32)'
    },
    'world-condor_alt': {
        name: 'Condor Caído', img: 'img/fundos/condor-generic.png', pos: 'center 72%',
        sky: '#1e0a18', mid: '#3f1430', floor: '#622148', ground: '#160912', bottom: '#070206',
        glow: 'rgba(214,48,120,.34)'
    }
};

const BG_DIR = 'img/fundos';

// "Estradas de Azaroth" -> "estradas-de-azaroth" (para nomear arquivos de fundo por área)
export const slugifyArea = (name = '') => String(name).toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

// Candidatos de imagem para uma área: específico primeiro, genérico do mundo depois.
// Em CSS background, múltiplas camadas fazem o fallback: se a 1ª imagem não existir, a 2ª aparece.
export function storyBgImages(worldId, areaSlug = null) {
    if (!worldId) return [];
    const list = [];
    if (areaSlug) list.push(`${BG_DIR}/${worldId}-${areaSlug}.jpg`, `${BG_DIR}/${worldId}-${areaSlug}.png`);
    list.push(`${BG_DIR}/${worldId}-generic.jpg`, `${BG_DIR}/${worldId}-generic.png`);
    return list;
}

// Id automático de área para uma fase (usado quando o arco não define bg explícito)
export const areaBgId = (worldId, arcName) => (worldId && arcName ? `area-${worldId}-${slugifyArea(arcName)}` : null);

function parseAreaId(id) {
    if (typeof id !== 'string' || !id.startsWith('area-')) return null;
    const rest = id.slice(5); // "<mundo>-<slug>"
    const i = rest.indexOf('-');
    if (i < 0) return { worldId: rest, areaSlug: '' };
    return { worldId: rest.slice(0, i), areaSlug: rest.slice(i + 1) };
}

// Lista de url(...) absolutas (ou relativas quando não há base) — sem tamanho/posição.
function toUrlList(img, base = '') {
    if (!img) return [];
    const list = Array.isArray(img) ? img : [img];
    return list.filter(Boolean).map(u => {
        const s = String(u);
        if (s.startsWith('url(')) return s;
        let url = s;
        if (base) { try { url = new URL(s, base).href; } catch { url = s; } }
        return `url("${url}")`;
    });
}

// Cada candidato de imagem precisa virar uma camada COMPLETA (url + posição/tamanho/repeat).
// Se as urls fossem só separadas por vírgula, o size/pos do shorthand do CSS valeria apenas
// para a última camada — a 1ª apareceria no tamanho natural, ancorada no topo (parecia "zoom").
// `base` (ex.: document.baseURI) transforma o caminho em URL absoluta: url() dentro de variável
// CSS é resolvido contra o arquivo que USA a variável (CSS/arena.css), não contra a página.
function toImgCss(img, size = 'cover', pos = 'center bottom', base = '') {
    const urls = toUrlList(img, base);
    if (!urls.length) return 'none';
    return urls.map(u => `${u} ${pos} / ${size} no-repeat`).join(', ');
}

// Id -> definição completa. Id desconhecido (ou null) cai no fundo padrão.
// Ids de área (area-<mundo>-<slug>) sem entrada explícita herdam a paleta do mundo e tentam
// img/fundos/<mundo>-<slug>.* com fallback para img/fundos/<mundo>-generic.*.
export function resolveArenaBg(id) {
    const area = parseAreaId(id);
    if (area) {
        const base = ARENA_BGS[`world-${area.worldId}`] || ARENA_BGS[DEFAULT_BG];
        // área com entrada explícita usa o img dela; senão, busca por convenção de arquivo
        const explicit = ARENA_BGS[id];
        const img = explicit?.img ? explicit.img : storyBgImages(area.worldId, area.areaSlug);
        // fundos por arquivo (img/fundos): preenchem a largura (cover) com enquadramento baixo,
        // mantendo árvores/grama na base — o céu é cortado no palco muito largo
        return { ...base, size: 'cover', pos: 'center 72%', ...(explicit || {}), name: (explicit || base).name || area.worldId, img };
    }
    if (ARENA_BGS[id]) {
        const base = ARENA_BGS[id];
        // mundo do catálogo sem img própria -> tenta o genérico por convenção de arquivo
        if (!base.img && typeof id === 'string' && id.startsWith('world-')) {
            return { ...base, img: storyBgImages(id.slice(6)), size: base.size || 'cover', pos: base.pos || 'center 72%' };
        }
        return base;
    }
    if (typeof id === 'string' && id.startsWith('world-')) {
        return { ...ARENA_BGS[DEFAULT_BG], img: storyBgImages(id.slice(6)), size: 'cover', pos: 'center 72%' };
    }
    return ARENA_BGS[DEFAULT_BG];
}

// Fundo de uma fase do Modo História. Precedência:
//   1) fase/área (stage.bg explícito, vindo do arco em story-data.js ou de um OVERRIDES)
//   2) mundo (world.bg, opcional)
//   3) área automática "area-<mundo>-<slug-do-arco>" (busca img da área, cai no genérico do mundo)
//   4) convenção "world-<id>"
export function stageBgId(world, stage = null) {
    if (stage?.bg) return stage.bg;
    if (world?.bg) return world.bg;
    const area = areaBgId(world?.id, stage?.arc);
    if (area) return area;
    return world?.id ? `world-${world.id}` : null;
}

// Definição -> variáveis CSS aplicadas no #stage (a UI só faz setProperty; assim dá para testar sem DOM).
// `base` (document.baseURI) deixa as imagens com URL absoluta — ver toImgCss.
export function bgCssVars(id, base = '') {
    const def = resolveArenaBg(id);
    const size = def.size ?? def.imgSize ?? 'cover';
    const pos = def.pos ?? def.position ?? def.imgPos ?? 'center bottom';
    // a camada já leva posição/tamanho individuais (ver toImgCss)
    const vars = { '--arena-img': toImgCss(def.img, size, pos, base) };
    for (const k of ['sky', 'mid', 'floor', 'ground', 'bottom', 'glow']) {
        if (def[k]) vars[`--arena-${k}`] = def[k];
    }
    return vars;
}
