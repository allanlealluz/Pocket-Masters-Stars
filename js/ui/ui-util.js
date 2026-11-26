// js/ui-util.js — helpers pequenos compartilhados pelos módulos de UI

// Atraso negativo de animação: mantém a animação contínua mesmo redesenhando o HTML todo frame
export const ph = (ms) => `--ph:-${((Date.now() % ms) / 1000).toFixed(3)}s;`;

// Segundos inteiros para contagem regressiva: 6,2s -> "7s" (some quando acaba).
export const secs = (ms) => Math.max(0, Math.ceil((Number(ms) || 0) / 1000));

export const tagSpan = (color, txt, title = '') =>
    `<span class="buff-tag"${title ? ` title="${esc(title)}"` : ''} style="color:${color}">${txt}</span>`;

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
