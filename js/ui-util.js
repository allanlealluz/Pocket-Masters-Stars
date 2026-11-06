// js/ui-util.js — helpers pequenos compartilhados pelos módulos de UI

// Atraso negativo de animação: mantém a animação contínua mesmo redesenhando o HTML todo frame
export const ph = (ms) => `--ph:-${((Date.now() % ms) / 1000).toFixed(3)}s;`;

export const tagSpan = (color, txt) => `<span class="buff-tag" style="color:${color}">${txt}</span>`;
