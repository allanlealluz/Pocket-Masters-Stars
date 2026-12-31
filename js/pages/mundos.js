// js/pages/mundos.js — vitrine dos 12 mundos/planetas possíveis da Incursão.
// Mostra os 6 mundos da história e as 6 versões alternativas, e destaca quais estão
// na edição atual/próxima da Incursão (os que vão se chocar).
import { topbar, esc } from '../ui/meta-ui.js';
import { worldsWithCollision } from '../data/incursion-preview.js';
import { creatorWorldById } from '../data/planets.js';
import { resolveArenaBg } from '../data/arena-bg.js';

const $ = (id) => document.getElementById(id);

const pad2 = (n) => String(n).padStart(2, '0');
export function fmtDay(ts) {
    const d = new Date(Number(ts));
    if (!Number.isFinite(d.getTime())) return '';
    return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`;
}
function fmtRange(start, end) {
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

function collisionHtml(info) {
    if (!info?.hasSchedule || !info.planets.length) {
        return `<section class="collision-card no-schedule">
            <div class="col-head">
                <span class="col-kicker">☄️ Incursão</span>
                <span class="col-badge">Sem edição agendada</span>
            </div>
            <p class="col-dates">Nenhuma colisão marcada no momento. Quando uma nova edição abrir, os 3 planetas em rota aparecem aqui.</p>
            <div class="col-actions"><a class="ghost" href="pages/eventos.html?evento=incursao">Ver evento</a></div>
        </section>`;
    }
    const badge = info.active ? 'Colisão em andamento' : 'Próxima colisão';
    const range = fmtRange(info.start, info.end);
    const planets = info.planets.map(p => `<a class="col-planet" href="${eventUrl(info, p)}" style="--pc:${esc(p.color || '#6c5ce7')}">
        <span class="cp-icon">${esc(p.icon || '🪐')}</span>
        <span class="cp-copy">
            <b>${esc(p.name || p.id)}</b>
            <small>${p.worldInfo ? `${esc(p.worldInfo.icon || '🪐')} ${esc(p.worldInfo.name)}` : esc(p.world || '')}</small>
        </span>
    </a>`).join('');
    return `<section class="collision-card${info.active ? ' is-active' : ''}">
        <div class="col-head">
            <span class="col-kicker">☄️ Incursão${info.edition?.name ? ` · ${esc(info.edition.name)}` : ''}</span>
            <span class="col-badge${info.active ? ' on' : ''}">${badge}</span>
        </div>
        <p class="col-dates">${range ? `${range} — ` : ''}${info.planets.length} planetas em rota de colisão:</p>
        <div class="col-planets">${planets}</div>
        <div class="col-actions">
            <a class="ghost" href="${eventUrl(info)}">Abrir evento da Incursão</a>
        </div>
    </section>`;
}

function worldCardHtml(p, collidingPlanets = []) {
    const def = resolveArenaBg(`world-${p.id}`);
    const img = Array.isArray(def.img) ? def.img[0] : def.img;
    const base = p.altOf ? creatorWorldById(p.altOf) : null;
    const colliding = collidingPlanets.length > 0;
    const collision = colliding
        ? `<p class="world-collision">☄️ Na Incursão: ${collidingPlanets.map(pl => `<b>${esc(pl.icon || '🪐')} ${esc(pl.name || pl.id)}</b>`).join(', ')}</p>`
        : '';
    return `<article class="world-card${colliding ? ' is-colliding' : ''}${p.alternate ? ' is-alt' : ''}" id="mundo-${esc(p.id)}" style="--wc:${esc(p.color || '#22e0e2')}">
        <div class="world-art">
            ${img ? `<img src="${esc(img)}" alt="" loading="lazy" decoding="async">` : ''}
            <span class="world-emoji" aria-hidden="true">${esc(p.icon || '🪐')}</span>
            ${colliding ? '<span class="collapse-ribbon">☄️ Vai colidir</span>' : ''}
        </div>
        <div class="world-body">
            <div class="world-badges">
                <span class="wtag${p.alternate ? ' alt' : ''}">${p.alternate ? 'Versão alternativa' : 'Mundo da história'}</span>
                ${base ? `<a class="wtag base" href="#mundo-${esc(base.id)}" title="Mundo de origem">${esc(base.icon || '🪐')} ${esc(base.name)}</a>` : ''}
            </div>
            <h3>${esc(p.name)}</h3>
            <div class="world-tagline">${esc(p.tagline || '')}</div>
            <p class="world-desc">${esc(p.desc || '')}</p>
            ${collision}
        </div>
    </article>`;
}

export function renderWorldsHtml(now = new Date()) {
    const { info, worlds } = worldsWithCollision(now);
    const story = worlds.filter(w => !w.alternate);
    const alternates = worlds.filter(w => w.alternate);
    return {
        collisao: collisionHtml(info),
        historia: story.map(w => worldCardHtml(w, w.collidingPlanets)).join(''),
        alternativos: alternates.map(w => worldCardHtml(w, w.collidingPlanets)).join('')
    };
}

function mount() {
    if (typeof document === 'undefined' || !$('grid-historia')) return;
    $('top').innerHTML = topbar('mundos');
    const { collisao, historia, alternativos } = renderWorldsHtml(new Date());
    $('colisao').innerHTML = collisao;
    $('grid-historia').innerHTML = historia;
    $('grid-alternativos').innerHTML = alternativos;
    // Se veio por link direto para um mundo (ex.: #mundo-midgard), garante que ele apareça.
    if (location.hash) {
        const target = document.getElementById(location.hash.slice(1));
        target?.scrollIntoView?.({ block: 'center' });
    }
}

mount();
