// js/ui-arena.js — fundo da arena + plaquinha da dinâmica (e do campeão) no canto. Vem do snapshot (state.bg / state.arena).
import { state } from './state.js';
import { bgCssVars } from './arena-bg.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Aplica o fundo no #stage por variáveis CSS. Só mexe no DOM quando o id muda.
function applyBg(stage, id) {
    const key = id || 'default';
    if (stage.dataset.bg === key) return;
    stage.dataset.bg = key;
    stage.style.removeProperty('--arena-img-size');
    stage.style.removeProperty('--arena-img-pos');
    for (const [k, v] of Object.entries(bgCssVars(id))) stage.style.setProperty(k, v);
}

export function renderArena() {
    const stage = document.getElementById('stage');
    if (!stage) return;
    applyBg(stage, state.bg);
    const a = state.arena;
    let el = document.getElementById('arena-chip');
    if (!a || (!a.rule && !a.champion)) { el?.remove(); return; }
    const key = `${a.rule}|${a.champion?.id || ''}`;
    if (!el) { el = document.createElement('div'); el.id = 'arena-chip'; stage.appendChild(el); }
    if (el.dataset.k === key) return;                         // só mexe no DOM quando muda
    el.dataset.k = key;
    el.className = a.champion ? 'champ' : '';
    el.innerHTML = (a.champion ? `<b>👑 ${esc(a.champion.name)}</b><small>${esc(a.champion.desc)}</small>` : '')
        + (a.rule ? `<b>${esc(a.icon)} ${esc(a.name)}</b><small>${esc(a.desc)}</small>` : '');
}