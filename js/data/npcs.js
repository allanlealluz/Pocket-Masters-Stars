// js/npcs.js — NPCs dos mundos (banco primeiro, json/npcs.json se o banco falhar; ver data.js).
// NPCs NÃO fazem parte do catálogo do jogador: não aparecem no seletor, nos baús nem na coleção.
import { getNpcs, getBosses } from './catalog.js';
import { isStoryBossOverride } from './story-bosses.js';

export const loadNpcs = async () => (await getNpcs()).list;

// Catálogo completo para montar inimigos: personagens do jogo + NPCs + chefes criados
// (json/bosses.json + coleção `chefes` do Firestore). Dedupe por id preservando o primeiro.
export const withNpcs = async (catalog) => {
    const npcs = await loadNpcs();
    const bosses = await getBosses().then(r => (r?.list || []).filter(b => !isStoryBossOverride(b))).catch(() => []);
    const seen = new Set();
    const out = [];
    for (const c of [...(Array.isArray(catalog) ? catalog : []), ...npcs, ...bosses]) {
        if (!c?.id || seen.has(c.id)) continue;
        seen.add(c.id);
        out.push(c);
    }
    return out;
};
