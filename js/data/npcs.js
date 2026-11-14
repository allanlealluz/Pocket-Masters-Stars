// js/npcs.js — NPCs dos mundos (banco primeiro, json/npcs.json se o banco falhar; ver data.js).
// NPCs NÃO fazem parte do catálogo do jogador: não aparecem no seletor, nos baús nem na coleção.
import { getNpcs } from './catalog.js';

export const loadNpcs = async () => (await getNpcs()).list;

// Catálogo completo para montar inimigos: personagens do jogo + NPCs
export const withNpcs = async (catalog) => [...catalog, ...(await loadNpcs())];