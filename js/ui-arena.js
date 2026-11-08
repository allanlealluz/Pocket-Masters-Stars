// js/ui-arena.js — plaquinha da dinâmica da arena (e do campeão) no canto da arena. Vem do snapshot (state.arena).
import { state } from './state.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function renderArena() {
    const stage = document.getElementById('stage');
    if (!stage) return;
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