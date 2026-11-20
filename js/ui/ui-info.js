// js/ui-info.js — tela de informações do personagem: retrato, stats, tipos, habilidades explicadas.
// Serve para o seletor e para a batalha (com abas para ver o time inteiro).
import { describeSkill, skillBadges, matchups, typeLabel } from '../engine/describe.js';
import { describeMechanic } from '../engine/mechanics.js';
import { skillCost, skillLocked } from '../engine/steal.js';
import { worldOfChar } from '../data/story-data.js';
import { imgSrc } from './img.js';
import './wild-style.js';
import './steal-style.js';
import './awaken-style.js';
import { AWAKENING } from '../core/awaken.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const RARITY = { normal: 'Comum', comum: 'Comum', rare: 'Raro', epic: 'Épico', legendary: 'Lendário' };
const rarityKey = (r) => { const v = String(r || 'normal').toLowerCase(); return v === 'comum' ? 'normal' : v; };
const uniq = (arr) => [...new Set(arr)];   // ficha antiga pode ter efeito repetido — não duplicar na tela

const bar = (label, val, max, cls, text) =>
    `<div class="inf-stat"><span>${label}</span><div class="inf-bar"><i class="${cls}" style="width:${Math.max(0, Math.min(100, val / max * 100))}%"></i></div><b>${text ?? val}</b></div>`;

function charHtml(c, live) {
    const hp = live ? `${Math.ceil(c.hp)} / ${c.maxHp}` : `${c.maxHp ?? c.hp}`;
    const m = matchups(c);
    const w = worldOfChar(c);                                   // filiação: campo "world" da ficha (ou a lista reserva)
    const tags = [c.role, ...(c.types || [])].filter(Boolean).map(t => `<span class="tag">${esc(typeLabel(t))}</span>`).join('')
        + (w ? `<span class="tag" title="Mundo de origem">${w.icon} ${esc(w.name)}</span>` : '');
    const skills = (c.skills || []).map((s, i) => {
        const awDef = s.awake ? AWAKENING(s.awake) : null;
        return `
        <div class="inf-skill${s.wild ? ' wild' : ''}${s.steal ? (s.steal.mode === 'copy' ? ' copy' : ' steal') : ''}${skillLocked(s) ? ' locked' : ''}${awDef ? ' awake' : ''}" data-type="${esc(s.type)}">
            <div class="inf-skill-head"><span class="inf-n">${awDef ? '✦' : i + 1}</span><b>${esc(s.name)}</b><span class="inf-cost">⚡ ${esc(skillCost(s))}</span></div>
            <div class="inf-badges">${awDef ? `<span>✦ Desperta: ${esc(awDef.name)}</span>` : ''}${skillBadges(s).map(b => `<span>${esc(b)}</span>`).join('')}${skillLocked(s) ? '<span>🔒 Bloqueada</span>' : ''}</div>
            ${s.desc ? `<p class="inf-desc">${esc(s.desc)}</p>` : ''}
            <ul>${uniq(describeSkill(s, c.atk)).map(l => `<li>${esc(l)}</li>`).join('')}</ul>
        </div>`;
    }).join('');
    const mech = (c.mechanics || []).map(d => `<li>${esc(describeMechanic(d))}</li>`).join('');
    return `
        <div class="inf-top">
            <img src="${imgSrc(c)}" alt="">
            <div>
                <h2>${esc(c.name)}</h2>
                <div class="inf-tags"><span class="inf-rar r-${esc(rarityKey(c.rarity))}">${RARITY[String(c.rarity).toLowerCase()] || esc(c.rarity || 'Comum')}</span>${tags}</div>
                ${c.level ? `<small>Nível ${esc(c.level)}</small>` : ''}
            </div>
        </div>
        <div class="inf-stats">
            ${bar('❤️ Vida', live ? c.hp : c.maxHp ?? c.hp, 100, 'hp', hp)}
            ${bar('⚔️ Ataque', c.atk, 25, 'atk')}
            ${bar('🎯 Crítico', c.crit, 40, 'crit', `${c.crit}%`)}
            ${bar('💨 Esquiva', c.eva, 40, 'eva', `${c.eva}%`)}
        </div>
        <div class="inf-match">
            <div>💪 <b>Forte contra:</b> ${m.strong.length ? esc(m.strong.join(', ')) : '—'}</div>
            <div>⚠️ <b>Fraco contra:</b> ${m.weak.length ? esc(m.weak.join(', ')) : '—'}</div>
            <small>Cada vantagem de tipo dá +50% de dano; cada desvantagem, −25%. Vale a soma de função + elemento.</small>
        </div>
        ${mech ? `<h3>👑 Mecânicas do chefe</h3><ul>${mech}</ul>` : ''}
        <h3>Habilidades</h3>
        <div class="inf-skills">${skills}</div>`;
}

function close() { document.getElementById('info-modal')?.remove(); document.removeEventListener('keydown', onKey); }
function onKey(e) { if (e.key === 'Escape') close(); }

function open(innerFn, { tabs = null, note = '', banner = '', action = null } = {}) {
    close();
    const ov = document.createElement('div');
    ov.id = 'info-modal';
    ov.onclick = (e) => { if (e.target === ov) close(); };
    ov.innerHTML = `<div class="inf-card"><button class="inf-close" aria-label="Fechar">✕</button><div class="inf-tabs"></div>${banner ? `<div class="inf-banner">${banner}</div>` : ''}<div class="inf-body"></div>${action ? '<div class="inf-actions"></div>' : ''}${note ? `<div class="inf-note">${note}</div>` : ''}</div>`;
    ov.querySelector('.inf-close').onclick = close;
    document.body.appendChild(ov);
    document.addEventListener('keydown', onKey);
    const body = ov.querySelector('.inf-body'), tabsEl = ov.querySelector('.inf-tabs');
    const show = (i) => {
        body.innerHTML = innerFn(i);
        body.scrollTop = 0;
        tabsEl.querySelectorAll('button').forEach((b, k) => b.classList.toggle('on', k === i));
    };
    if (tabs) tabs.forEach((t, i) => {
        const b = document.createElement('button');
        b.innerHTML = `<img src="${imgSrc(t)}" alt=""><span>${esc(t.name)}</span>`;
        b.onclick = () => show(i);
        tabsEl.appendChild(b);
    });
    if (action) {
        const btn = document.createElement('button');
        btn.className = 'inf-action';
        btn.innerHTML = action.label || 'Continuar';
        btn.onclick = () => { close(); action.onClick?.(); };
        ov.querySelector('.inf-actions').appendChild(btn);
    }
    return show;
}

// Um personagem do seletor, ou o time inteiro na batalha (aba por lutador, com HP atual).
// banner: linha opcional no topo (ex.: a base inimiga que está sendo inspecionada).
// action: botão opcional no rodapé (ex.: atacar a base inspecionada).
export function showCharInfo(list, idx = 0, { live = false, banner = '', action = null } = {}) {
    const team = Array.isArray(list) ? list : [list];
    const show = open((i) => charHtml(team[i], live), {
        tabs: team.length > 1 ? team : null,
        banner,
        action,
        note: live ? '⏱️ A batalha continua enquanto você lê.' : ''
    });
    show(idx);
}

export function showAuxInfo(a) {
    const secs = (v) => (Number(v) > 0 ? `${Number(v)}s` : null);
    const show = open(() => `
        <div class="inf-top"><div class="inf-icon">${esc(a.icon || '🔧')}</div><div><h2>${esc(a.name)}</h2><small>Auxiliar</small></div></div>
        <p class="inf-desc">${esc(a.desc || '')}</p>
        <ul>
            <li>🔋 Tempo para carregar: ${secs(a.chargeTime) || '60s'}</li>
            <li>${secs(a.duration) ? `⏳ Dura ${secs(a.duration)} depois de ativado` : '⚡ Uso instantâneo (efeito único)'}</li>
            <li>Carrega sozinho durante a partida. Quando chegar a 100%, toque nele para ativar.</li>
            <li>🔋 Baterias que aparecem na arena aceleram a carga (ou estendem a duração se já estiver ativo).</li>
        </ul>`);
    show(0);
}