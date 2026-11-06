// js/meta-ui.js — peças de interface compartilhadas por historia.html, loja.html e colecao.html
import { getProfile } from './save.js';
import { rarityKey, RARITY_LABEL } from './progression.js';
import { username } from './cloud.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Barra de navegação com as moedas. active: 'mapa' | 'loja' | 'colecao'
// O link com data-logout é tratado pelo js/cloud.js (sai da conta).
export function topbar(active) {
    const tab = (href, label, key) => `<a class="tab ${active === key ? 'on' : ''}" href="${href}">${label}</a>`;
    return `<a class="tab" href="index.html">🏠 Menu</a>
        ${tab('historia.html', '📜 Mapa', 'mapa')}
        ${tab('loja.html', '🎁 Loja', 'loja')}
        ${tab('colecao.html', '🧑‍🤝‍🧑 Coleção', 'colecao')}
        <a class="tab" href="#" data-logout title="Sair da conta">👤 ${esc(username())} · Sair</a>
        <span class="coins" id="coins">🪙 ${getProfile().coins}</span>`;
}
export const refreshCoins = () => {
    const el = document.getElementById('coins');
    if (el) el.textContent = `🪙 ${getProfile().coins}`;
};

// Carta de personagem. opts: { lv, locked, sel, pts }
export function cardHtml(c, opts = {}) {
    const rk = rarityKey(c.rarity);
    if (opts.locked) {
        return `<div class="mcard locked r-${rk}">
            <img src="${esc(c.image)}" alt="" onerror="this.style.visibility='hidden'">
            <h3>???</h3><small class="rar">${RARITY_LABEL[rk] || ''}</small></div>`;
    }
    return `<button class="mcard r-${rk} ${opts.sel ? 'sel' : ''}" data-id="${esc(c.id)}">
        ${opts.pts > 0 ? `<span class="pts" title="Pontos para distribuir">+${opts.pts}</span>` : ''}
        <img src="${esc(c.image || '')}" alt="" onerror="this.style.visibility='hidden'">
        <h3>${esc(c.name)}</h3>
        <small>${esc(c.role)} · ${esc((c.types || []).join('/'))}</small>
        ${opts.lv ? `<span class="lv">Nv ${opts.lv}</span>` : `<small class="rar">${RARITY_LABEL[rk] || ''}</small>`}
    </button>`;
}