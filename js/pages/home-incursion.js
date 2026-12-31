// js/pages/home-incursion.js — card da página principal que mostra quais planetas
// vão se chocar na edição atual/próxima da Incursão.
//
// O HTML é gerado por função pura (homeIncursionHtml) para ser testável em Node;
// o mount só roda no navegador quando #home-incursion existe.
import { getIncursionPreview } from '../data/incursion-preview.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad2 = (n) => String(n).padStart(2, '0');

function fmtDay(ts) {
    const d = new Date(Number(ts));
    if (!Number.isFinite(d.getTime())) return '';
    return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`;
}

export function fmtHomeRange(start, end) {
    const a = new Date(Number(start)), b = new Date(Number(end));
    if (!Number.isFinite(a.getTime()) || !Number.isFinite(b.getTime())) return '';
    if (a.getFullYear() === b.getFullYear()) {
        return `${pad2(a.getDate())}/${pad2(a.getMonth() + 1)} a ${pad2(b.getDate())}/${pad2(b.getMonth() + 1)}/${b.getFullYear()}`;
    }
    return `${fmtDay(start)} a ${fmtDay(end)}`;
}

function eventUrl(info, planet = null) {
    let url = 'pages/eventos.html?evento=incursao';
    if (info?.editionKey || info?.editionId) url += `&edicao=${encodeURIComponent(info.editionKey || info.editionId)}`;
    if (planet?.id) url += `&planeta=${encodeURIComponent(planet.id)}`;
    return url.replace(/&/g, '&amp;');
}

export function homeIncursionHtml(preview = getIncursionPreview()) {
    const info = preview instanceof Date ? getIncursionPreview(preview) : preview;
    if (!info?.hasSchedule || !info.planets?.length) {
        return `<section class="hi-card hi-empty" aria-label="Incursão">
            <div class="hi-head">
                <span class="hi-kicker">☄️ Incursão</span>
                <span class="hi-badge">Sem edição agendada</span>
            </div>
            <p class="hi-dates">Nenhum planeta em rota de colisão no momento. Quando uma nova edição abrir, os 3 planetas escolhidos aparecem aqui.</p>
            <div class="hi-actions">
                <a class="hi-link" href="pages/mundos.html">🌌 Ver os 12 mundos</a>
            </div>
        </section>`;
    }
    const badge = info.active ? 'Colisão em andamento' : 'Próxima colisão';
    const range = fmtHomeRange(info.start, info.end);
    const planets = info.planets.map(p => `<a class="hi-planet" href="${eventUrl(info, p)}" style="--pc:${esc(p.color || '#6c5ce7')}" title="${esc(p.name || p.id)}">
        <span class="hi-p-icon" aria-hidden="true">${esc(p.icon || '🪐')}</span>
        <b>${esc(p.name || p.id)}</b>
        <small>${p.worldInfo ? `${esc(p.worldInfo.icon || '🪐')} ${esc(p.worldInfo.name)}` : esc(p.world || '')}</small>
    </a>`).join('');
    return `<section class="hi-card${info.active ? ' is-active' : ''}" aria-label="Incursão">
        <div class="hi-head">
            <span class="hi-kicker">☄️ Incursão${info.edition?.name ? ` · ${esc(info.edition.name)}` : ''}</span>
            <span class="hi-badge${info.active ? ' on' : ''}">${badge}</span>
        </div>
        <p class="hi-dates">${range ? `${esc(range)} — ` : ''}estes ${info.planets.length} planetas vão se chocar:</p>
        <div class="hi-planets">${planets}</div>
        <div class="hi-actions">
            <a class="hi-link" href="pages/mundos.html">🌌 Ver os 12 mundos</a>
            <a class="hi-link primary" href="${eventUrl(info)}">☄️ Abrir Incursão</a>
        </div>
    </section>`;
}

function mount() {
    if (typeof document === 'undefined') return;
    const el = document.getElementById('home-incursion');
    if (!el) return;
    el.innerHTML = homeIncursionHtml(getIncursionPreview(new Date()));
}

mount();
