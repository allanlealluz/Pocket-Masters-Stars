// js/data.js — FONTE ÚNICA dos dados. Regra: o BANCO manda; o JSON local só entra se o banco falhar por completo.
// "Falhar por completo" = erro/timeout nas duas tentativas ou coleção vazia. O resultado diz de onde veio (source).
import { mergeDominationArtifacts } from './domination-artifacts.js';
import { mergeModeArtifacts } from './mode-artifacts.js';
import { applyAuxDesc } from './aux-desc.js';
import { loadTranscendenceDefsFromDb } from './transcendence-data.js';
import { readCatalogCache } from './catalog-cache.js';

const withTimeout = (p, ms) => new Promise((resolve, reject) => {
    const id = setTimeout(() => reject(new Error(`timeout de ${ms}ms`)), ms);
    Promise.resolve(p).then(
        v => { clearTimeout(id); resolve(v); },
        e => { clearTimeout(id); reject(e); }
    );
});

export async function pickSource({ fromDb, fromJson, attempts = 2, timeoutMs = 8000, label = '' }) {
    let lastErr = null;
    for (let i = 1; i <= attempts; i++) {
        try {
            const list = await withTimeout(fromDb(), timeoutMs);
            if (Array.isArray(list) && list.length) return { list, source: 'database' };
            lastErr = new Error('coleção vazia');
            break;                                           // vazio não melhora tentando de novo
        } catch (e) { lastErr = e; console.warn(`[data] ${label}: tentativa ${i}/${attempts} no banco falhou:`, e.message); }
    }
    console.warn(`[data] ${label}: banco indisponível (${lastErr?.message}) -> usando JSON local`);
    return { list: await withTimeout(fromJson(), timeoutMs), source: 'json' };
};

const COL = { loadCharacters: 'personagens', loadAux: 'auxiliares', loadNpcs: 'npcs', loadChampions: 'campeoes', loadSkins: 'skins', loadChefes: 'chefes' };

async function fetchList(fn, jsonUrl) {
    const col = COL[fn];
    const cached = readCatalogCache(col);
    // Cache local ainda válido: nem carrega o SDK do Firebase (zero leituras).
    if (cached?.fresh) return { list: cached.list, source: 'cache' };
    try {
        // O import do Firebase vem de CDN: se a rede travar, não pode prender o carregamento
        // da tela inicial para sempre. Mesmo nesse caso, o JSON local assume.
        const db = await withTimeout(import('./db.js'), 8000);
        const list = await db[fn]();
        return { list, source: db.dataSource[col] || 'database' };
    } catch (e) {                                            // nem o db.js carregou (ex.: CDN do Firebase bloqueada)
        if (cached?.list) {
            console.warn(`[data] db.js indisponível, usando cache local de ${col}`, e);
            return { list: cached.list, source: 'cache' };
        }
        console.warn(`[data] db.js indisponível, usando ${jsonUrl}`, e);
        const r = await withTimeout(fetch(jsonUrl), 8000);
        if (!r.ok) throw new Error(`Falha ao carregar ${jsonUrl} (HTTP ${r.status})`);
        return { list: await withTimeout(r.json(), 8000), source: 'json' };
    }
}

let chars = null, auxes = null;
let npcs = null, champs = null;
let skins = null, chefes = null;

// As sprites dos NPCs de Azaroth, Silversword, Midgard, Sabath, Tellus e Sombra do Condor são locais.
// O Firestore ainda guarda caminhos .svg que não existem mais (alguns até apontam para o sprite
// de outro NPC), então o <img> dava 404 e o fallback de js/ui/img.js deixava o personagem em
// branco. Corrigimos na leitura: o banco continua sendo a fonte dos dados, mas a arte é resolvida
// pelo id. Nada é escrito. Midgard é "mitgard" no banco/JSON, por isso a chave é o id, não o mundo.
const LOCAL_ART_PREFIX = ['npc_az_', 'npc_sv_', 'npc_mg_', 'npc_sb_', 'npc_tl2_', 'npc_cd_'];
// Cap. 1 de Tellus: só estes 14 têm sprite própria. Os demais npc_tl_* (academia) não
// aparecem em fase nenhuma; por isso a lista é explícita, e não o prefixo inteiro.
const LOCAL_ART_IDS = new Set([
    'npc_tl_vv_velho', 'npc_tl_vv_crianca', 'npc_tl_vv_mulher',
    'npc_tl_des_tigre', 'npc_tl_des_cervo', 'npc_tl_des_urso', 'npc_tl_urso_rei',
    'npc_tl_saq_batedor', 'npc_tl_saq_emboscador', 'npc_tl_saq_mistico',
    'npc_tl_mestre_saqueador',
    'npc_tl_claw_jovem', 'npc_tl_claw_cavaleiro', 'npc_tl_claw_arcanista',
]);
// Estes ids de NPC são espelhos de personagens do banco: usamos a arte deles, sem gerar sprite.
const DB_ART_FOR_NPC = {
    npc_tl2_satoru: 'img/satoru_pixelart.png',
    npc_tl2_elsa: 'img/elsa_letter_rin_pixelart.png',
    npc_tl2_cap_capivara: 'img/cap_pixelart.png',
    npc_tl_lalatina_dustford: 'img/lalatina_pixelart.png',
};
// O Rei Demônio tem sprite definitiva no Boss Hunt (img/bosses/). Todo NPC com este id passa a
// usar essa arte — inclusive o arauto da Crônica e o chefe do Abismo. A sprite antiga do NPC
// continua no projeto (img/npcs/) para ser reaproveitada por outro inimigo; nada é apagado.
const BOSS_ART_FOR_NPC = {
    npc_az_rei_demonio: 'img/bosses/boss_rei_demonio.png',
};
const localNpcArt = (list) => list.map(n => {
    const id = typeof n?.id === 'string' ? n.id : '';
    if (BOSS_ART_FOR_NPC[id]) return { ...n, image: BOSS_ART_FOR_NPC[id] };
    if (DB_ART_FOR_NPC[id]) return { ...n, image: DB_ART_FOR_NPC[id] };
    return (LOCAL_ART_IDS.has(id) || LOCAL_ART_PREFIX.some(p => id.startsWith(p)))
        ? { ...n, image: `img/npcs/${id}.png` }
        : n;
});

// Correção de leitura (nada é escrito no banco): alguns NPCs novos foram publicados com o papel
// repetido em `types` (ex.: Mágico + ["Mágico","Trevas"]). `types` guarda só elementos; o papel
// fica em `role`. A Árvore/Slime viram Mágico+Planta conforme a ficha.
const NPC_TYPING_FIX = {
    npc_az_cupido_trevas: { types: ['Trevas'] },
    npc_az_arvore_corrompida: { role: 'Magico', types: ['Planta'] },
    npc_sv_slime: { types: ['Planta'] },
    npc_sv_automato: { types: ['Fogo'] },
    npc_sv_dirigivel: { types: ['Fogo'] },
    npc_sv_conde_ferro: { types: ['Trevas'] },
    npc_sv_baronesa: { types: ['Vento'] },
    npc_sv_alquimista: { types: ['Trevas'] },
};
const npcTypingFix = (list) => list.map(n => NPC_TYPING_FIX[n?.id] ? { ...n, ...NPC_TYPING_FIX[n.id] } : n);

export const getNpcs = () => (npcs ||= fetchList('loadNpcs', 'json/npcs.json')
    .then(r => ({ ...r, list: npcTypingFix(localNpcArt(r.list)) }))
    .catch(e => { npcs = null; throw e; }));

// Correção de leitura (nada é escrito no banco): a skill "Para os que cairam eu estarei aqui" do
// Astral Clérigo promete cobrir a equipe, mas o Firestore gravou revive/immortal/cleanse/
// protector_inverse como "self". Marcamos `team` para o motor aplicar a cada lutador, inclusive
// a reserva. Sem isso, revive/immortal ficavam presos a quem estava na frente no momento do cast.
const TEAM_BUFF_SKILLS = {
    astral_clerigo: new Set(['Para os que cairam eu estarei aqui']),
};
const teamBuffSkills = (list) => list.map(c => {
    const names = TEAM_BUFF_SKILLS[c?.id];
    if (!names || !Array.isArray(c.skills)) return c;
    return { ...c, skills: c.skills.map(s => names.has(s?.name)
        ? { ...s, effects: (s.effects || []).map(e => e?.target === 'self' ? { ...e, team: true } : e) }
        : s) };
});

export const getCharacters = () => (chars ||= (async () => {
    // As fichas de Transcendência vêm do Firestore e correm em PARALELO com o catálogo.
    // O núcleo (applyProgress/applyTranscendence) é síncrono, então esperamos as duas
    // antes de resolver getCharacters(). Falha no banco cai nas fichas locais.
    const defsReady = loadTranscendenceDefsFromDb()
        .catch(e => { console.warn('[data] fichas de Transcendência indisponíveis:', e?.message || e); return null; });
    const r = await fetchList('loadCharacters', 'json/personagens.json');
    await defsReady;
    return { ...r, list: teamBuffSkills(r.list) };
})().catch(e => { chars = null; throw e; }));
// Os artefatos exclusivos (Dominação, Coliseu e Boss Hunt) vivem no código e entram no catálogo
// sem alterar a fonte oficial dos artefatos da História. Nenhum deles tem `world`, então nunca
// vira drop aleatório dos chefes da História.
export const getAux = () => (auxes ||= fetchList('loadAux', 'json/auxiliares.json')
    .then(r => ({ ...r, list: mergeModeArtifacts(mergeDominationArtifacts(r.list)).map(applyAuxDesc) }))
    .catch(e => { auxes = null; throw e; }));
export const getSkins = () => (skins ||= fetchList('loadSkins', 'json/skins.json').catch(e => { skins = null; throw e; }));

// Chefes (Boss Hunt + fases da Incursão): junta o catálogo do Firestore (`chefes`) com o
// json/bosses.json. O banco sobrescreve por id, mas os chefes do JSON sempre continuam
// disponíveis mesmo quando o banco já tem outros chefes cadastrados.
export function mergeBosses(jsonList, dbList) {
    const map = new Map();
    for (const b of (Array.isArray(jsonList) ? jsonList : [])) {
        if (b && b.id) map.set(b.id, b);
    }
    for (const b of (Array.isArray(dbList) ? dbList : [])) {
        if (!b || !b.id) continue;
        map.set(b.id, { ...(map.get(b.id) || {}), ...b });
    }
    return [...map.values()];
}

const fetchBossJson = async () => {
    try {
        const r = await withTimeout(fetch('json/bosses.json'), 8000);
        if (!r.ok) throw new Error(`Falha ao carregar json/bosses.json (HTTP ${r.status})`);
        const list = await withTimeout(r.json(), 8000);
        return Array.isArray(list) ? list : [];
    } catch (e) {
        console.warn('[data] json/bosses.json indisponível:', e?.message || e);
        return [];
    }
};

export const getBosses = () => (chefes ||= (async () => {
    const [r, jsonList] = await Promise.all([
        fetchList('loadChefes', 'json/bosses.json').catch(e => {
            console.warn('[data] chefes indisponíveis no banco:', e?.message || e);
            return { list: [], source: 'json' };
        }),
        fetchBossJson()
    ]);
    return { ...r, list: mergeBosses(jsonList, r.list) };
})().catch(e => { chefes = null; throw e; }));

const clone = (o) => JSON.parse(JSON.stringify(o));

// O que chega pela rede/sessionStorage pode ser de outra fonte. Quem roda a partida (host) troca cada
// personagem/auxiliar pela versão do catálogo, pelo id, para os DOIS lados lutarem com os mesmos dados.
export const resolveTeam = (team, catalog) => team.map(c => { const f = catalog.find(x => x.id === c.id); return f ? clone(f) : c; });
export const resolveAux = (aux, catalog) => (aux ? (catalog.find(x => x.id === aux.id) ? clone(catalog.find(x => x.id === aux.id)) : aux) : null);

const byOrder = (a, b) => (a.order ?? 1e9) - (b.order ?? 1e9) || String(a.id).localeCompare(b.id);
export const getChampions = () => (champs ||= fetchList('loadChampions', 'json/campeoes.json')
    .then(r => ({ ...r, list: [...r.list].sort(byOrder) }))
    .catch(e => { champs = null; throw e; }));