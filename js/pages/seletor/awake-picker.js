// js/pages/seletor/awake-picker.js — modal "Escolher o despertar que você quer" no Personalizar.
// Vale só para o SEU time (o inimigo continua com a montagem automática pelo kit).
import { state } from './state.js';
import { awakePool, AWAKEN_SECTIONS, AWAKEN_LABEL, awakenDurationInfo } from '../../core/awaken.js';
import { refreshCharacters } from './roster.js';
import { readAwakePicks, setAwakePick, clearAllAwakePicks, picksCount } from './custom-awake.js';
import { esc } from './util.js';
import { imgSrc } from '../../ui/img.js';

const $ = (id) => document.getElementById(id);

const TYPE_LABEL = { dmg: 'Dano', heal: 'Cura', buff: 'Buff', debuff: 'Debuff', steal: 'Roubo' };
const typeLabel = (t) => TYPE_LABEL[String(t || '').toLowerCase()] || AWAKEN_LABEL(String(t || '').toLowerCase());

export function awakePicksCount() {
    return picksCount(readAwakePicks());
}

function skillRow(ch, skill, slot, current) {
    const pool = awakePool(skill, ch);
    const options = AWAKEN_SECTIONS.map(sec => {
        const list = pool.filter(a => a.kind === sec.kind);
        if (!list.length) return '';
        const opts = list.map(a => {
            const dur = awakenDurationInfo(a, skill);
            const tag = a.natures ? ` [${a.natures.map(typeLabel).join('/')}]` : ` [${AWAKEN_LABEL(a.kind)}]`;
            return `<option value="${esc(a.id)}"${a.id === current ? ' selected' : ''}>${esc(a.icon)} ${esc(a.name)}${dur ? ` (${esc(dur)})` : ''}${esc(tag)}</option>`;
        }).join('');
        return `<optgroup label="${esc(sec.icon + ' ' + sec.label)}">${opts}</optgroup>`;
    }).join('');
    return `<div class="awake-pick">
        <span class="awake-skill">
            <b>${esc(skill.name)}</b>
            <small>${typeLabel(skill.type)} · ${Number(skill.cost) || 0}E</small>
        </span>
        <select class="awake-select" data-char="${esc(ch.id)}" data-slot="${slot}" aria-label="Despertar de ${esc(skill.name)}">
            <option value="">✨ Auto (o que encaixa)</option>
            ${options}
        </select>
    </div>`;
}

function renderBody() {
    const body = $('awake-body');
    if (!body) return;

    const team = state.team;
    if (!team.length) {
        body.innerHTML = '<p class="awake-empty">Nenhum lutador no time ainda. Escolha o seu time no Personalizar e volte aqui.</p>';
        return;
    }

    const picks = readAwakePicks();
    body.innerHTML = team.map(ch => {
        const mine = picks[ch.id] || {};
        const rows = (ch.skills || []).map((skill, i) => skillRow(ch, skill, i, mine[String(i)] || null)).join('');
        return `<section class="awake-char">
            <div class="awake-char-head">
                <img src="${esc(imgSrc(ch))}" alt="${esc(ch.name)}">
                <div class="awake-char-title">
                    <b>${esc(ch.name)}</b>
                    <span>${esc(ch.role)} · ${esc((ch.types || []).join(' / '))}</span>
                </div>
            </div>
            <div class="awake-picks">${rows}</div>
        </section>`;
    }).join('');

    body.querySelectorAll('.awake-select').forEach(sel => {
        sel.onchange = () => {
            setAwakePick(sel.dataset.char, Number(sel.dataset.slot), sel.value || null);
            refreshCharacters();   // remonta as fichas: o despertar entra na hora
            updateNote();
            renderBody();
        };
    });
}

function updateNote() {
    const note = $('awake-pick-note');
    if (!note) return;
    const n = awakePicksCount();
    note.textContent = n ? `${n} ${n === 1 ? 'escolha' : 'escolhas'} manual${n === 1 ? '' : 'is'}` : '';
}

export function initAwakePicker() {
    const modal = $('awake-modal');
    const openBtn = $('awake-pick-btn');
    if (!modal || !openBtn) return;

    const open = () => { renderBody(); updateNote(); modal.hidden = false; };
    const close = () => { modal.hidden = true; };

    openBtn.addEventListener('click', open);
    $('awake-close')?.addEventListener('click', close);
    modal.addEventListener('click', (ev) => { if (ev.target === modal) close(); });
    document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && !modal.hidden) close(); });
    $('awake-clear')?.addEventListener('click', () => {
        clearAllAwakePicks();
        refreshCharacters();
        renderBody();
        updateNote();
    });
    updateNote();
}
