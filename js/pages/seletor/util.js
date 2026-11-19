// js/pages/seletor/util.js — utilidades pequenas e sem estado.

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[c]));

// O CSS só tem .rarity-normal; no JSON/banco às vezes aparece "comum".
export const rarityClass = (r) => {
    const v = String(r || 'normal').toLowerCase();
    return v === 'comum' ? 'normal' : v;
};
