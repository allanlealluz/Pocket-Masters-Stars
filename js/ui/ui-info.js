// js/ui-info.js — tela de informações do personagem: retrato, stats, tipos, habilidades explicadas.
// Serve para o seletor e para a batalha (com abas para ver o time inteiro).
import { describeSkill, skillBadges, matchups, typeLabel, describeAux } from '../engine/describe.js';
import { describeMechanic } from '../engine/mechanics.js';
import { skillCost, skillLocked } from '../engine/steal.js';
import { worldOfChar } from '../data/story-data.js';
import { creatorWorldById } from '../data/planets.js';
import { imgSrc } from './img.js';
import './wild-style.js';
import './steal-style.js';
import './awaken-style.js';
import { AWAKENING, awakenDurationInfo, applyAwake } from '../core/awaken.js';
import { getProfile } from '../core/save.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const RARITY = { normal: 'Comum', comum: 'Comum', rare: 'Raro', epic: 'Épico', legendary: 'Lendário' };
const rarityKey = (r) => { const v = String(r || 'normal').toLowerCase(); return v === 'comum' ? 'normal' : v; };
const uniq = (arr) => [...new Set(arr)];   // ficha antiga pode ter efeito repetido — não duplicar na tela

const bar = (label, val, max, cls, text) =>
    `<div class="inf-stat"><span>${label}</span><div class="inf-bar"><i class="${cls}" style="width:${Math.max(0, Math.min(100, val / max * 100))}%"></i></div><b>${text ?? val}</b></div>`;

// Personagem do catálogo ainda não foi montado: aplica o Despertar salvo no perfil
// numa cópia, para a ficha mostrar as habilidades despertas. Lutadores já montados
// (com _progressBase) chegam com o Despertar aplicado pela progressão.
function withAwakenings(c, allowProfile = false) {
    if (!c || c._progressBase) return c;
    if (!allowProfile) return c;
    const entry = getProfile()?.chars?.[c.id];
    if (!entry?.awake || !Object.keys(entry.awake).length || !entry?._owned) return c;
    const clone = { ...c, skills: (c.skills || []).map(s => ({ ...s, effects: (s.effects || []).map(e => ({ ...e })) })) };
    for (const [slot, id] of Object.entries(entry.awake)) {
        const s = clone.skills[Number(slot)];
        const def = AWAKENING(id);
        if (!s || !def || s.awake) continue;
        s._awakeDur = awakenDurationInfo(def, s);   // duração calculada sobre a skill original
    }
    applyAwake(entry, clone);
    return clone;
}

function charHtml(c, live, allowProfile = false) {
    if (!live) c = withAwakenings(c, allowProfile);
    const hp = live ? `${Math.ceil(c.hp)} / ${c.maxHp}` : `${c.maxHp ?? c.hp}`;
    const m = matchups(c);
    const w = worldOfChar(c) || creatorWorldById(c?.world);      // filiação: campo "world" da ficha (inclui versões alternativas)
    const tags = [c.role, ...(c.types || [])].filter(Boolean).map(t => `<span class="tag">${esc(typeLabel(t))}</span>`).join('')
        + (w ? `<span class="tag" title="Mundo de origem">${w.icon} ${esc(w.name)}</span>` : '');
    const skills = (c.skills || []).map((s, i) => {
        const awDef = s.awake ? AWAKENING(s.awake) : null;
        return `
        <div class="inf-skill${s.wild ? ' wild' : ''}${s.steal ? (s.steal.mode === 'copy' ? ' copy' : ' steal') : ''}${skillLocked(s) ? ' locked' : ''}${awDef ? ' awake' : ''}" data-type="${esc(s.type)}">
            <div class="inf-skill-head"><span class="inf-n">${awDef ? '✦' : i + 1}</span><b>${esc(s.name)}</b><span class="inf-cost">⚡ ${esc(skillCost(s))}</span></div>
            <div class="inf-badges">${awDef ? `<span>✦ Desperto: ${esc(awDef.name)}${s._awakeDur ? ` (${esc(s._awakeDur)})` : ''}</span>` : ''}${skillBadges(s).map(b => `<span>${esc(b)}</span>`).join('')}${skillLocked(s) ? '<span>🔒 Bloqueada</span>' : ''}</div>
            ${s.desc ? `<p class="inf-desc">${esc(s.desc)}</p>` : ''}
            <ul>${uniq(describeSkill(s, c)).map(l => `<li>${esc(l)}</li>`).join('')}</ul>
        </div>`;
    }).join('');
    const mech = (c.mechanics || []).map(d => `<li>${esc(describeMechanic(d))}</li>`).join('');
    return `
        <div class="inf-top">
            <img src="${esc(imgSrc(c))}" alt="">
            <div>
                <h2>${esc(c.name)}</h2>
                <div class="inf-tags"><span class="inf-rar r-${esc(rarityKey(c.rarity))}">${RARITY[String(c.rarity).toLowerCase()] || esc(c.rarity || 'Comum')}</span>${tags}</div>
                ${c.level ? `<small>Nível ${esc(c.level)}</small>` : ''}
            </div>
        </div>
        ${c.desc ? `<p class="inf-desc">${esc(c.desc)}</p>` : ''}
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

function open(innerFn, { note = '', banner = '', action = null, wide = false } = {}) {
    close();
    const ov = document.createElement('div');
    ov.id = 'info-modal';
    if (wide) ov.classList.add('inf-wide');
    ov.onclick = (e) => { if (e.target === ov) close(); };
    ov.innerHTML = `<div class="inf-card"><button class="inf-close" aria-label="Fechar">✕</button>${banner ? `<div class="inf-banner">${banner}</div>` : ''}<div class="inf-body"></div>${action ? '<div class="inf-actions"></div>' : ''}${note ? `<div class="inf-note">${note}</div>` : ''}</div>`;
    ov.querySelector('.inf-close').onclick = close;
    document.body.appendChild(ov);
    document.addEventListener('keydown', onKey);
    const body = ov.querySelector('.inf-body');
    body.innerHTML = innerFn();
    if (action) {
        const btn = document.createElement('button');
        btn.className = 'inf-action';
        btn.innerHTML = action.label || 'Continuar';
        btn.onclick = () => { close(); action.onClick?.(); };
        ov.querySelector('.inf-actions').appendChild(btn);
    }
}

// Ficha de um personagem (o índice escolhe qual da lista). Sem abas: para ver outro, feche e escolha na página.
// banner: linha opcional no topo (ex.: a base inimiga que está sendo inspecionada).
// action: botão opcional no rodapé (ex.: atacar a base inspecionada).
export function showCharInfo(list, idx = 0, { live = false, banner = '', action = null, profileAwake = false } = {}) {
    const team = Array.isArray(list) ? list : [list];
    open(() => charHtml(team[idx], live), {
        banner,
        action,
        note: live ? '⏱️ A batalha continua enquanto você lê.' : ''
    });
}

// Vários lutadores de uma vez (guardiões de uma base rival, por exemplo), também sem abas:
// as fichas ficam lado a lado numa janela larga. Cada membro ganha um rótulo quando há mais de um.
export function showTeamInfo(list, { live = false, banner = '', action = null, label = 'Defensor', profileAwake = false } = {}) {
    const team = Array.isArray(list) ? list : [list];
    open(() => `<div class="inf-team">${team.map((c, i) => `
        <div class="inf-member">
            ${team.length > 1 ? `<div class="inf-member-label">${esc(label)} ${i + 1}/${team.length}</div>` : ''}
            ${charHtml(c, live)}
        </div>`).join('')}</div>`, {
        banner,
        action,
        wide: true,
        note: live ? '⏱️ A batalha continua enquanto você lê.' : ''
    });
}

export function showAuxInfo(a) {
    const secs = (v) => (Number(v) > 0 ? `${Number(v)}s` : null);
    const details = describeAux(a);
    open(() => `
        <div class="inf-top"><div class="inf-icon">${esc(a.icon || '\u2728')}</div><div><h2>${esc(a.name)}</h2><small>Artefato</small></div></div>
        <p class="inf-desc">${esc(a.desc || '')}</p>
        <ul class="inf-list">
            <li><b>Tempo para carregar:</b> ${secs(a.chargeTime) || '60s'}</li>
            <li>${secs(a.duration) ? `<b>Dura\u00e7\u00e3o:</b> ${secs(a.duration)} depois de ativado` : '<b>Uso:</b> instant\u00e2neo (efeito \u00fanico)'}</li>
            <li>Carrega sozinho durante a partida. Quando chegar a 100%, toque nele para ativar.</li>
            <li>Baterias que aparecem na arena aceleram a carga (ou estendem a dura\u00e7\u00e3o se j\u00e1 estiver ativo).</li>
        </ul>
        ${details.length ? `<h3>O que faz</h3><ul class="inf-list">${details.map(l => `<li>${esc(l)}</li>`).join('')}</ul>` : ''}`);
}
