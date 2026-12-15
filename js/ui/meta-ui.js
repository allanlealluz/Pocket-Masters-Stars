// js/meta-ui.js — peças de interface compartilhadas por historia.html, loja.html, colecao.html e treinador.html
import { getProfile, DIMENSIONAL_CRYSTAL } from '../core/save.js';
import { rarityKey, RARITY_LABEL } from '../core/progression.js';
import { imgSrc } from './img.js';
import { activeSeasonalEvents, getSeasonalEvent } from '../data/seasonal-events.js';
import { obtencaoDe } from '../core/acquisition.js';
import { worldOfChar } from '../data/story-data.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// nome do jogador guardado pelo cloud.js (lido direto do cache para não importar o cloud.js aqui)
const userName = () => { try { return localStorage.getItem('pocketUsername') || ''; } catch { return ''; } };

// Barra de navegação simplificada: início, moedas, nome da conta e sair.
// Os modos ficam no hub "Minha Conta" (conta.html); a batalha fica no hub "Batalha" (batalha.html).
export function topbar(active) {
    const name = userName();
    const current = activeSeasonalEvents()[0];
    const eventIcon = current?.icon || '📅';
    return `<span class="tb-nav">
            <button class="tab" onclick="(window.history.length > 1 ? window.history.back() : window.location.href='index.html')" title="Voltar para a página anterior">← Voltar</button>
            <a class="tab on" href="index.html">🏠 Início</a>
            <a class="tab${active === 'dominacao' ? ' on' : ''}" href="pages/dominacao.html" title="Dominação (🗺️)" aria-label="Dominação">🗺️</a>
            <a class="tab${active === 'eventos' ? ' on' : ''}" href="pages/eventos.html" title="Eventos atuais (${esc(current?.name || ' agenda')})" aria-label="Eventos atuais">${eventIcon}</a>
        </span>
        <span class="tb-wallet">
            <span class="coins" id="coins">🪙 ${getProfile().coins}</span>
            <span class="coins stardust" id="stardust" title="Poeira estelar: ganha 1 por personagem repetido">✨ ${getProfile().stardust || 0}</span>
            <span class="coins" id="crystals" title="${DIMENSIONAL_CRYSTAL.name}: moeda exclusiva dos eventos">${DIMENSIONAL_CRYSTAL.icon} ${getProfile().dimensionalCrystals || 0}</span>
        </span>
        ${name ? `<span class="tb-user"><span style="color:var(--dim);font-size:.85rem;white-space:nowrap" title="Conta logada">👤 ${esc(name)}</span>
                        <a class="tab${active === 'transcendencia' ? ' on' : ''}" href="pages/transcendencia.html" title="Transcendência (💠)" aria-label="Transcendência">💠</a>
            <a class="tab${active === 'inventario' ? ' on' : ''}" href="pages/inventario.html" title="Inventário (🎒)" aria-label="Inventário">🎒</a>
            <a class="tab${active === 'loja' ? ' on' : ''}" href="pages/loja.html" title="Loja (🎁)" aria-label="Loja">🎁</a>
            <a class="tab" id="topbar-controls" href="pages/controles.html?back=${encodeURIComponent(location.href)}" title="Controles do teclado  (⚙️)" aria-label="Controles do teclado">⚙️</a>
            <a class="tab" href="#" data-logout title="Sair da conta">🚪 Sair</a></span>` : `<span class="tb-user"><a class="tab" href="#" data-logout title="Sair da conta">🚪 Sair</a></span>`}`;
}
export const refreshCoins = () => {
    const el = document.getElementById('coins');
    if (el) el.textContent = `🪙 ${getProfile().coins}`;
    const st = document.getElementById('stardust');
    if (st) st.textContent = `✨ ${getProfile().stardust || 0}`;
    const cr = document.getElementById('crystals');
    if (cr) cr.textContent = `${DIMENSIONAL_CRYSTAL.icon} ${getProfile().dimensionalCrystals || 0}`;
};

// Carta de personagem. opts: { lv, locked, sel, pts }
// Dica curta para a carta bloqueada: onde encontrar a ficha, lendo só os campos já existentes.
// Ficha sem `obtencao` usa o padrão legado (baú/evento/time inicial) — o mesmo que o jogo já
// usa para sortear — então quase toda carta bloqueada ganha um selo em vez de ficar muda.
export function sourceHint(c) {
    const ev = c?.eventId && getSeasonalEvent(c.eventId);
    if (ev) return `${ev.icon || '🎁'} ${ev.name}`;
    const src = obtencaoDe(c);
    const w = worldOfChar(c);
    const labels = [];
    if (src.includes('historia')) labels.push(w ? `${w.icon} ${w.name} · chefe` : '👑 Chefe da História');
    if (src.includes('coliseu')) labels.push('🏆 Campeão do Coliseu');
    if (src.includes('baul')) labels.push('📦 Baú surpresa');
    if (src.includes('evento')) {
        // eventId sem evento cadastrado ainda é um evento sazonal, não a emboscada genérica.
        labels.push(c?.eventId ? '🎁 Evento sazonal' : '🎲 Emboscada da História');
    }
    if (!labels.length && src.includes('base')) labels.push('🎁 Time inicial');
    return labels.slice(0, 2).join(' · ');
}

export function cardHtml(c, opts = {}) {
    const rk = rarityKey(c.rarity);
    if (opts.locked) {
        const hint = sourceHint(c);
        return `<div class="mcard locked r-${rk}">
            <img src="${esc(imgSrc(c))}" alt="">
            <h3>???</h3><small class="rar">${RARITY_LABEL[rk] || ''}</small>
            ${hint ? `<small class="origin" title="Onde encontrar">${esc(hint)}</small>` : ''}</div>`;
    }
    return `<button class="mcard r-${rk} ${opts.sel ? 'sel' : ''}" data-id="${esc(c.id)}">
        <span class="card-info" data-info="${esc(c.id)}" title="Ver detalhes de ${esc(c.name)}">ℹ️</span>
        ${opts.pts > 0 ? `<span class="pts" title="Pontos para distribuir">+${opts.pts}</span>` : ''}
        <img src="${esc(imgSrc(c))}" alt="">
        <h3>${esc(c.name)}</h3>
        <small>${esc(c.role)} · ${esc((c.types || []).join('/'))}</small>
        ${opts.lv ? `<span class="lv">Nv ${opts.lv}</span>` : `<small class="rar">${RARITY_LABEL[rk] || ''}</small>`}
    </button>`;
}