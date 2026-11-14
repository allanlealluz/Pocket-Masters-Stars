import { TYPE_ADVANTAGE } from '../../js/engine/types.js';
import { describeSkill } from '../../js/engine/describe.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LABEL = { heroi: 'Herói', magico: 'Mágico', mecanico: 'Mecânico', agua: 'Água', eletrico: 'Elétrico' };
const label = (t) => LABEL[t] || (t[0].toUpperCase() + t.slice(1));
const RARITY = { normal: 'Comum', comum: 'Comum', rare: 'Raro', epic: 'Épico', legendary: 'Lendário' };
const RCOLOR = { normal: '#bdc3c7', comum: '#bdc3c7', rare: '#f1c40f', epic: '#b46bff', legendary: '#ff9f43' };
const KIND = { dmg: '💥 Dano', heal: '💚 Cura', buff: '⬆️ Buff', debuff: '⬇️ Debuff' };

function matchups(c) {
    const mine = [c.role, ...(c.types || [])].filter(Boolean).map(t => String(t).toLowerCase().trim());
    const strong = new Set(), weak = new Set();
    mine.forEach(t => (TYPE_ADVANTAGE[t] || []).forEach(x => strong.add(x)));
    Object.entries(TYPE_ADVANTAGE).forEach(([x, beats]) => { if (mine.some(t => beats.includes(t))) weak.add(x); });
    return { strong: [...strong].map(label), weak: [...weak].map(label) };
}

const chips = (arr, cls) => arr.length ? arr.map(t => `<span class="${cls}">${esc(t)}</span>`).join('') : '<span class="ci-none">—</span>';

function statHtml(ico, name, shown, val, max, color) {
    const pct = Math.max(0, Math.min(100, (val / max) * 100));
    return `<div class="ci-stat" style="--sc:${color}"><div class="ci-stat-top"><span>${ico}</span><small>${name}</small></div><b>${esc(shown)}</b><i><u style="width:${pct}%"></u></i></div>`;
}

function skillHtml(s, i, atk) {
    const d = describeSkill(s, atk), dm = d.damage;
    const dmg = dm ? `
        <div class="ci-dmg">
            ${dm.per != null
                ? `<div class="ci-dmg-big"><b>${dm.per}</b><span>de dano${dm.hits > 1 ? ' por golpe' : ''}</span></div>
                   ${dm.hits > 1 ? `<div class="ci-dmg-total">× ${dm.hits} golpes = <b>${dm.total}</b> no total</div>` : ''}
                   ${dm.aoe ? '<div class="ci-dmg-total">em <b>cada</b> inimigo vivo</div>' : ''}
                   <small>ATK ${esc(atk)} × ${dm.mult} · antes de crítico (×1,5), tipo e buffs</small>`
                : `<div class="ci-dmg-big"><b>${dm.mult}×</b><span>do ATK${dm.hits > 1 ? `, em ${dm.hits} golpes` : ''}</span></div>`}
        </div>` : '';
    return `<div class="ci-skill" data-type="${esc(s.type)}">
        <div class="ci-skill-head">
            <span class="ci-num">${i + 1}</span>
            <div class="ci-skill-name"><b>${esc(s.name)}</b><small>${KIND[s.type] || ''}</small></div>
            <span class="ci-cost">⚡ ${esc(s.cost)}</span>
        </div>
        ${d.tags.length ? `<div class="ci-tags">${d.tags.map(t => `<span>${esc(t)}</span>`).join('')}</div>` : ''}
        ${s.desc ? `<p class="ci-flavor">${esc(s.desc)}</p>` : ''}
        ${dmg}
        ${d.notes.map(n => `<p class="ci-note">${esc(n)}</p>`).join('')}
        ${d.effects.map(e => `<div class="ci-fx"><span>${e.icon}</span><p>${esc(e.text)}</p></div>`).join('')}
    </div>`;
}

function charHtml(c) {
    const m = matchups(c), rk = String(c.rarity).toLowerCase();
    const hp = c.hp < c.maxHp ? `${Math.ceil(c.hp)}/${c.maxHp}` : c.maxHp;
    const img = c.image || c.sprite;
    return `
        <div class="ci-hero" style="--rc:${RCOLOR[rk] || '#00d2d3'}">
            ${img ? `<img src="${esc(img)}" alt="${esc(c.name)}">` : '<div class="ci-noimg">?</div>'}
            <div class="ci-hero-info">
                <div class="ci-name">${esc(c.name)}</div>
                <div class="ci-chips"><span class="ci-rar">${esc(RARITY[rk] || c.rarity || '')}</span><span>${esc(c.role)}</span>${(c.types || []).map(t => `<span>${esc(t)}</span>`).join('')}</div>
            </div>
        </div>
        <div class="ci-body">
            <div class="ci-stats">
                ${statHtml('❤️', 'VIDA', hp, c.maxHp, 100, '#ff6b6b')}
                ${statHtml('⚔️', 'ATAQUE', c.atk, c.atk, 25, '#ffaa00')}
                ${statHtml('🎯', 'CRÍTICO', `${c.crit}%`, c.crit, 50, '#ffe066')}
                ${statHtml('💨', 'ESQUIVA', `${c.eva}%`, c.eva, 50, '#55aaff')}
            </div>
            <div class="ci-match">
                <div><em>💪 Forte contra</em>${chips(m.strong, 'ci-good')}</div>
                <div><em>⚠️ Fraco contra</em>${chips(m.weak, 'ci-bad')}</div>
            </div>
            <h4 class="ci-title">Habilidades</h4>
            ${(c.skills || []).map((s, i) => skillHtml(s, i, c.atk)).join('')}
            <p class="ci-foot">A energia (0–100) recarrega sozinha; cada skill gasta o custo indicado.</p>
        </div>`;
}

export function closeCharInfo() { document.getElementById('char-info')?.remove(); }

// chars: lista de personagens; start: qual abre primeiro. Com 2+ personagens aparecem abas.
export function openCharInfo(chars, start = 0) {
    if (!chars?.length) return;
    closeCharInfo();
    let idx = Math.min(Math.max(0, start), chars.length - 1);
    const t0 = Date.now();
    const ov = document.createElement('div');
    ov.id = 'char-info';
    ov.className = 'ci-overlay';
    const draw = () => {
        const tabs = chars.length > 1
            ? `<div class="ci-tabs">${chars.map((c, i) => `<button data-i="${i}" class="${i === idx ? 'on' : ''} ${c.hp <= 0 ? 'dead' : ''}">${esc(c.name)}</button>`).join('')}</div>` : '';
        ov.innerHTML = `<div class="ci-box"><button class="ci-close" data-close>✕</button>${tabs}${charHtml(chars[idx])}</div>`;
        ov.scrollTop = 0;
    };
    ov.addEventListener('click', (e) => {
        if (Date.now() - t0 < 450) return;                    // o "clique fantasma" do toque que abriu a ficha não pode fechá-la
        const tab = e.target.closest('[data-i]');
        if (tab) { idx = +tab.dataset.i; draw(); return; }
        if (e.target === ov || e.target.closest('[data-close]')) closeCharInfo();
    });
    document.addEventListener('keydown', function onKey(e) { if (e.key === 'Escape') { closeCharInfo(); document.removeEventListener('keydown', onKey); } });
    draw();
    document.body.appendChild(ov);
}
