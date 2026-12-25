// js/ui-arena.js — fundo da arena + plaquinha da dinâmica (e do campeão/chefe) no canto. Vem do snapshot (state.bg / state.arena).
import { state } from '../game/state.js';
import { bgCssVars } from '../data/arena-bg.js';
import { isBossFighter } from '../core/balance.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const short = (s, max = 62) => {
    const t = String(s ?? '').replace(/\s+/g, ' ').trim();
    return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
};

// Aplica o fundo no #stage por variáveis CSS. Só mexe no DOM quando o id muda.
function applyBg(stage, id) {
    const key = id || 'default';
    if (stage.dataset.bg === key) return;
    stage.dataset.bg = key;
    for (const [k, v] of Object.entries(bgCssVars(id, document.baseURI))) stage.style.setProperty(k, v);
}

// O ⓘ abre a ficha do lutador que é o chefe (Time A ou B, dependendo do modo).
function openBossInfo(boss) {
    for (const key of ['p2', 'p1']) {
        const p = state[key];
        if (!p?.team) continue;
        const idx = p.team.findIndex(c => c && (
            isBossFighter(c)
            || (boss?.id && (c.id === boss.id || c.name === boss.name))
        ));
        if (idx >= 0 && typeof window.showInfo === 'function') { window.showInfo(key, idx); return; }
    }
}

export function renderArena() {
    const stage = document.getElementById('stage');
    if (!stage) return;
    applyBg(stage, state.bg);
    // Engolida (chefes): a arena fica vermelha enquanto a mecânica está ativa
    stage.classList.toggle('fx-engulf', !!state.arenaFx?.engulf);
    const a = state.arena, boss = state.boss;
    const mode = (() => { try { return sessionStorage.getItem('pocketMode'); } catch { return ''; } })();
    const level = (mode === 'abismo') ? (Number(state?.level) || 0) : 0;
    let el = document.getElementById('arena-chip');
    if (!a?.rule && !a?.champion && !boss && level <= 0) { el?.remove(); return; }
    const key = `${level}|${a?.rule || ''}|${a?.champion?.id || ''}|${boss?.id || ''}`;
    if (!el) { el = document.createElement('div'); el.id = 'arena-chip'; stage.appendChild(el); }
    if (el.dataset.k === key) return;                         // só mexe no DOM quando muda
    el.dataset.k = key;
    el.className = boss ? 'boss compact' : a?.champion ? 'champ compact' : 'compact';

    const levelHtml = level > 0 ? `<b>🕳️ Andar ${level}</b>` : '';
    const phases = (boss?.phases || []).map(p => `<i>${Math.round(p * 100)}%</i>`).join('');
    const bossHtml = boss ? `
        <div class="chip-head">
            <b>👹 ${esc(boss.name)} <span class="chip-boss-tag">CHEFE</span></b>
            <button type="button" class="chip-info" title="Ver detalhes e mecânicas do chefe" aria-label="Detalhes do chefe">ⓘ</button>
        </div>
        <div class="chip-lines">
            ${level > 0 ? `<span class="chip-phases">🕳️ Andar ${level}</span>` : ''}
            ${phases ? `<span class="chip-phases">Fases ${phases}</span>` : ''}
            ${boss.desc ? `<small class="chip-sub">${esc(short(boss.desc))}</small>` : ''}
        </div>` : '';
    el.innerHTML = boss
        ? bossHtml
            + (a?.champion ? `<b>👑 ${esc(a.champion.name)}</b><small>${esc(short(a.champion.desc))}</small>` : '')
            + (a?.rule ? `<b>${esc(a.icon)} ${esc(a.name)}</b><small>${esc(short(a.desc))}</small>` : '')
        : levelHtml
            + (a?.champion ? `<b>👑 ${esc(a.champion.name)}</b><small>${esc(short(a.champion.desc))}</small>` : '')
            + (a?.rule ? `<b>${esc(a.icon)} ${esc(a.name)}</b><small>${esc(short(a.desc))}</small>` : '');

    el.querySelector('.chip-info')?.addEventListener('click', (ev) => {
        ev.stopPropagation();
        openBossInfo(boss);
    });
}
