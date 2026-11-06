// js/npcs.js — carrega os NPCs dos mundos (json/npcs.json).
// NPCs NÃO fazem parte do catálogo do jogador: não aparecem no seletor, nos baús nem na coleção.
let cache = null;

export async function loadNpcs(url = 'json/npcs.json') {
    if (cache) return cache;
    const r = await fetch(url);
    if (!r.ok) throw new Error(`Falha ao carregar ${url} (HTTP ${r.status})`);
    cache = await r.json();
    return cache;
}

// Catálogo completo para montar inimigos: personagens do jogo + NPCs
export const withNpcs = async (catalog) => [...catalog, ...(await loadNpcs())];