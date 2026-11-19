// js/engine/effects/registry.js — registro central de efeitos.
// Uma mecânica nova = uma entrada aqui (em qualquer módulo de categoria).
export const EFFECTS = {};
export const defineEffect = (type, def) => { EFFECTS[type] = def; };
