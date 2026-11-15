// js/ui/skin.js — skins na exibição. Aplique depois de `await preloadSkins()` na página
// (o catálogo de skins vem do banco; se falhar, mostra o personagem padrão).
import { getProfile } from '../core/save.js';
import { getSkins } from '../data/catalog.js';

let cache = null;

// Carrega a coleção de skins uma vez. Devolve a lista (pode ser vazia se o banco/fallback falhar).
export async function preloadSkins() {
    try { cache = (await getSkins()).list || []; }
    catch (e) { console.warn('[skins] não consegui carregar as skins', e); cache = cache || []; }
    return cache;
}

const byId = (id) => (cache || []).find(s => s.id === id) || null;

// { name, image } do personagem com a skin ativa (se houver) — senão o do personagem.
// Skins só aparecem em personagens que você possui; nos alheios fica o padrão.
export function skinnedFields(c) {
    if (!c?.id) return { name: c?.name, image: c?.image };
    const p = getProfile();
    if (!p.chars?.[c.id]) return { name: c?.name, image: c?.image };
    const skinId = p.activeSkins?.[c.id];
    const s = skinId ? byId(skinId) : null;
    return { name: s?.name || c.name, image: s?.image || c.image };
}

// Nova versão do personagem com skin aplicada (para exibição; o id e os atributos continuam os mesmos).
export function effectiveChar(c) {
    if (!c) return c;
    const { name, image } = skinnedFields(c);
    return (name === c.name && image === c.image) ? c : { ...c, name, image };
}

export const effectiveList = (list) => (list || []).map(effectiveChar);
