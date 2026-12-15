// js/core/elements.js — os 9 elementos canônicos do jogo (os mesmos tipos do catálogo)
// e a normalização usada pelos cristais da Transcendência.
//
// O perfil antigo guardava 8 chaves com nomes de exibição ("Água", "Raio"). Aqui essas
// chaves são dobradas para o nome canônico dos dados ("Agua", "Eletrico") e somadas,
// então nenhum cristal já ganho se perde na migração.
export const ELEMENTS = ['Fogo', 'Agua', 'Planta', 'Eletrico', 'Vento', 'Terra', 'Trevas', 'Luz', 'Neutro'];

export const ELEMENT_ICON = {
    Fogo: '🔥', Agua: '💧', Planta: '🌿', Eletrico: '⚡', Vento: '🌪️',
    Terra: '🪨', Trevas: '🌑', Luz: '✨', Neutro: '⚪'
};

const fold = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
const ALIASES = { raio: 'Eletrico' };   // "Raio" era o nome do elétrico na Transcendência antiga

export function normalizeElement(raw) {
    const key = fold(raw);
    if (!key) return null;
    if (ALIASES[key]) return ALIASES[key];
    return ELEMENTS.find(e => fold(e) === key) || null;
}

export function emptyElementalCrystals() {
    return Object.fromEntries(ELEMENTS.map(e => [e, 0]));
}

export function normalizeElementalCrystals(raw) {
    const base = emptyElementalCrystals();
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
    for (const [k, v] of Object.entries(raw)) {
        const el = normalizeElement(k);
        if (!el) continue;
        base[el] += Math.max(0, Math.floor(Number(v) || 0));
    }
    return base;
}
