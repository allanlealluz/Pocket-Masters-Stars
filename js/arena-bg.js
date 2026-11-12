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
        name: 'Arena', img: 'img/arena_bg.png',
        sky: '#150d2b', mid: '#2a1a4d', floor: '#3b2a63', ground: '#14121d', bottom: '#0a0a11',
        glow: 'rgba(0,210,211,.28)'
    },

    // ---------- modos ----------
    pvp: {
        name: 'Arena PvP', img: 'img/arena_bg.png',
        sky: '#150d2b', mid: '#2a1a4d', floor: '#3b2a63', ground: '#14121d', bottom: '#0a0a11',
        glow: 'rgba(0,210,211,.28)'
    },
    ia: {
        name: 'Arena contra a IA', img: 'img/arena_bg.png',
        sky: '#150d2b', mid: '#2a1a4d', floor: '#3b2a63', ground: '#14121d', bottom: '#0a0a11',
        glow: 'rgba(0,210,211,.28)'
    },
    coliseu: {
        name: 'Coliseu', img: null,
        sky: '#201408', mid: '#4a3010', floor: '#7a5424', ground: '#1a1008', bottom: '#070402',
        glow: 'rgba(241,196,78,.30)'
    },

    // ---------- Modo História: 1 por mundo ----------
    // (quando cada arco tiver o seu, é só declarar area-... e apontar no arco em story-data.js)
    'world-azaroth': {
        name: 'Azaroth', img: null,
        sky: '#2b1408', mid: '#55280f', floor: '#6b3a18', ground: '#1a0d06', bottom: '#090402',
        glow: 'rgba(230,126,34,.30)'
    },
    'world-silversword': {
        name: 'Silversword', img: null,
        sky: '#12202b', mid: '#24384a', floor: '#3a5266', ground: '#101820', bottom: '#05080b',
        glow: 'rgba(178,190,195,.25)'
    },
    'world-midgard': {
        name: 'Midgard', img: null,
        sky: '#0b1c2e', mid: '#143a56', floor: '#2a5f7f', ground: '#0a1520', bottom: '#03080d',
        glow: 'rgba(116,185,255,.32)'
    },
    'world-sabath': {
        name: 'Tales of Sabath', img: null,
        sky: '#160b1f', mid: '#2e1440', floor: '#452263', ground: '#120a1a', bottom: '#050208',
        glow: 'rgba(162,155,254,.30)'
    },
    'world-tellus': {
        name: 'Tellus', img: null,
        sky: '#0a1f12', mid: '#14402a', floor: '#24603f', ground: '#0a1a11', bottom: '#030805',
        glow: 'rgba(46,204,113,.30)'
    },
    'world-condor': {
        name: 'Sombra do Condor', img: null,
        sky: '#1a0c10', mid: '#3a1620', floor: '#5a2430', ground: '#140a0d', bottom: '#050203',
        glow: 'rgba(231,76,60,.30)'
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
    list.push(`/${BG_DIR}/${worldId}-generic.jpg`, `${BG_DIR}/${worldId}-generic.png`);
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

function toImgCss(img) {
    if (!img) return 'none';
    if (Array.isArray(img)) return img.length ? img.map(u => `url("${u}")`).join(', ') : 'none';
    const s = String(img);
    return s.startsWith('url(') || s === 'none' ? s : `url("${s}")`;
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
        const auto = !explicit?.img;
        const img = explicit?.img ? explicit.img : storyBgImages(area.worldId, area.areaSlug);
        // fundos por arquivo (img/fundos) ficam menores/encaixados por padrão; pode sobrescrever com size/pos
        return { ...base, size: 'contain', pos: 'center bottom', ...(explicit || {}), name: (explicit || base).name || area.worldId, img, ...(auto ? {} : {}) };
    }
    if (ARENA_BGS[id]) {
        const base = ARENA_BGS[id];
        // mundo do catálogo sem img própria -> tenta o genérico por convenção de arquivo
        if (!base.img && typeof id === 'string' && id.startsWith('world-')) {
            return { ...base, img: storyBgImages(id.slice(6)), size: base.size || 'contain', pos: base.pos || 'center bottom' };
        }
        return base;
    }
    if (typeof id === 'string' && id.startsWith('world-')) {
        return { ...ARENA_BGS[DEFAULT_BG], img: storyBgImages(id.slice(6)), size: 'contain', pos: 'center bottom' };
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
export function bgCssVars(id) {
    const def = resolveArenaBg(id);
    const vars = { '--arena-img': toImgCss(def.img) };
    const size = def.size ?? def.imgSize;
    const pos = def.pos ?? def.position ?? def.imgPos;
    if (size) vars['--arena-img-size'] = size;
    if (pos) vars['--arena-img-pos'] = pos;
    for (const k of ['sky', 'mid', 'floor', 'ground', 'bottom', 'glow']) {
        if (def[k]) vars[`--arena-${k}`] = def[k];
    }
    return vars;
}
