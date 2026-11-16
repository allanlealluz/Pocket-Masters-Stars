// js/ui-arena.js — fundo da arena + plaquinha da dinâmica (e do campeão) no canto. Vem do snapshot (state.bg / state.arena).
import { state } from '../game/state.js';
import { bgCssVars } from '../data/arena-bg.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Aplica o fundo no #stage por variáveis CSS. Só mexe no DOM quando o id muda.
function applyBg(stage, id) {
    const key = id || 'default';
    if (stage.dataset.bg === key) return;
    stage.dataset.bg = key;
    for (const [k, v] of Object.entries(bgCssVars(id, document.baseURI))) stage.style.setProperty(k, v);
}

export function renderArena() {
    const stage = document.getElementById('stage');
    if (!stage) return;
    applyBg(stage, state.bg);
    // Engolida (chefes): a arena fica vermelha enquanto a mecânica está ativa
    stage.classList.toggle('fx-engulf', !!state.arenaFx?.engulf);
    const a = state.arena, boss = state.boss;
    let el = document.getElementById('arena-chip');
    if (!a?.rule && !a?.champion && !boss) { el?.remove(); return; }
    const key = `${a?.rule || ''}|${a?.champion?.id || ''}|${boss?.id || ''}`;
    if (!el) { el = document.createElement('div'); el.id = 'arena-chip'; stage.appendChild(el); }
    if (el.dataset.k === key) return;                         // só mexe no DOM quando muda
    el.dataset.k = key;
    el.className = boss ? 'boss' : a?.champion ? 'champ' : '';
    const phases = (boss?.phases || []).map(p => `${Math.round(p * 100)}%`).join(' · ');
    el.innerHTML = (boss ? `<b>👹 ${esc(boss.name)} · CHEFE</b><small>${esc(boss.desc || '')}${phases ? ` Fases: ${phases}.` : ''}</small>` : '')
        + (a?.champion ? `<b>👑 ${esc(a.champion.name)}</b><small>${esc(a.champion.desc)}</small>` : '')
        + (a?.rule ? `<b>${esc(a.icon)} ${esc(a.name)}</b><small>${esc(a.desc)}</small>` : '');
}