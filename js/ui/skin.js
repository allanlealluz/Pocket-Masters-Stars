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

// { name, image } do personagem com a skin ativa (se houver) — senão o do personagem.
// Skins só aparecem em personagens que você possui; nos alheios fica o padrão.
// `skins`/`profile` são injetáveis para testar sem rede/localStorage; na aplicação usam o cache e o perfil reais.
export function skinnedFields(c, skins = cache, profile = getProfile()) {
    if (!c?.id) return { name: c?.name, image: c?.image };
    if (!profile?.chars?.[c.id]) return { name: c?.name, image: c?.image };
    const skinId = profile.activeSkins?.[c.id];
    const s = skinId ? (skins || []).find(x => x.id === skinId) : null;
    return { name: s?.name || c.name, image: s?.image || c.image };
}

// Nova versão do personagem com skin aplicada (para exibição; o id e os atributos continuam os mesmos).
export function effectiveChar(c, skins = cache, profile = getProfile()) {
    if (!c) return c;
    const { name, image } = skinnedFields(c, skins, profile);
    return (name === c.name && image === c.image) ? c : { ...c, name, image };
}

export const effectiveList = (list, skins = cache, profile = getProfile()) =>
    (list || []).map(c => effectiveChar(c, skins, profile));
