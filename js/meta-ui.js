// js/meta-ui.js — peças de interface compartilhadas por historia.html, loja.html, colecao.html e treinador.html
import { getProfile } from './save.js';
import { rarityKey, RARITY_LABEL } from './progression.js';
import { imgSrc } from './img.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// nome do jogador guardado pelo cloud.js (lido direto do cache para não importar o cloud.js aqui)
const userName = () => { try { return localStorage.getItem('pocketUsername') || ''; } catch { return ''; } };

// Barra de navegação com as moedas, o nome da conta e o botão Sair. active: 'mapa' | 'loja' | 'colecao' | 'treinador'
// Qualquer elemento com data-logout é tratado pelo cloud.js (as páginas que usam esta barra já importam o cloud.js).
export function topbar(active) {
    const tab = (href, label, key) => `<a class="tab ${active === key ? 'on' : ''}" href="${href}">${label}</a>`;
    const name = userName();
    return `<a class="tab" href="index.html">🏠 Menu</a>
        ${tab('historia.html', '📜 Mapa', 'mapa')}
        ${tab('loja.html', '🎁 Loja', 'loja')}
        ${tab('colecao.html', '🧑‍🤝‍🧑 Coleção', 'colecao')}
        ${tab('treinador.html', '🏋️ Treinador', 'treinador')}
        <span class="coins" id="coins">🪙 ${getProfile().coins}</span>
        ${name ? `<span style="color:var(--dim);font-size:.85rem" title="Conta logada">👤 ${esc(name)}</span>` : ''}
        ${tab('coliseu.html', '🏟️ Coliseu', 'coliseu')}
        <a class="tab" href="#" data-logout title="Sair da conta">🚪 Sair</a>`;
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
            <img src="${imgSrc(c)}" alt="">
            <h3>???</h3><small class="rar">${RARITY_LABEL[rk] || ''}</small></div>`;
    }
    return `<button class="mcard r-${rk} ${opts.sel ? 'sel' : ''}" data-id="${esc(c.id)}">
        ${opts.pts > 0 ? `<span class="pts" title="Pontos para distribuir">+${opts.pts}</span>` : ''}
        <img src="${imgSrc(c)}" alt="">
        <h3>${esc(c.name)}</h3>
        <small>${esc(c.role)} · ${esc((c.types || []).join('/'))}</small>
        ${opts.lv ? `<span class="lv">Nv ${opts.lv}</span>` : `<small class="rar">${RARITY_LABEL[rk] || ''}</small>`}
    </button>`;
}