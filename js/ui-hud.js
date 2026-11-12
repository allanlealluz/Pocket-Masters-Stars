// js/ui-hud.js — painel de cada equipe (fica fora da arena): roster, status, HP, energia, skills
import { state } from './state.js';
import { energyBar } from './ui-energy.js';
import { skillsGrid, auxPanel, summonPanel } from './ui-skills.js';
import { ph, tagSpan } from './ui-util.js';
import { imgSrc } from './img.js';

function rosterHtml(p, key, mine) {
    return p.team.map((c, i) => {
        const canSwitch = mine && i !== p.activeIdx && c.hp > 0;
        const cooling = canSwitch && p.switchCooldown > 0;
        const cl = `team-icon ${i === p.activeIdx ? 'active' : ''} ${c.hp <= 0 ? 'dead' : ''}`;
        const click = canSwitch ? `onmousedown="switchChar('${key}', ${i})" ontouchstart="switchChar('${key}', ${i})" oncontextmenu="showInfo('${key}', ${i}); return false;"`
            : !mine ? `onclick="showInfo('${key}', ${i})"` : '';   // reserva do inimigo: toque para ver quem é
        const style = cooling ? 'filter:brightness(.4); cursor:wait;' : canSwitch ? 'cursor:pointer;' : '';
        return `<img src="${imgSrc(c)}" class="${cl}" style="${style}" ${click} title="${c.name}">`;
    }).join('');
}

function statusTags(p, c) {
    const st = p.status;
    let h = '';
    [['atk', '⚔️', '#f6b93b'], ['crit', '🎯', '#f1c40f'], ['eva', '💨', '#a55eea']].forEach(([k, ico, col]) => {
        const v = p.buffs[k] || 0;   // já inclui buffs, debuffs e passivos de auxiliar
        if (v) h += tagSpan(v > 0 ? col : '#ff5e57', `${ico}${v > 0 ? '+' : ''}${v}`);
    });
    [
        [st.stunned, '#b2bec3', '⛔STUN'], [st.cursed, '#a29bfe', '☠️CURSE'], [st.vulnerable, '#ff7675', '💔VULN'],
        [st.weak > 0, '#fab1a0', '📉WEAK'], [c.isToxic, '#2ecc71', '🦠TOXIC'], [st.guard, '#74b9ff', '🛡️GUARD'],
        [st.counter, '#ff9f43', '⚔️CONTRA-ATAQUE'], [st.shield, '#55efc4', '🔰SHIELD'], [st.haste, '#f1c40f', '⚡HASTE'], [st.shock, '#f9ca24', '🔌SHOCK'],
        [st.bulwark, '#e17055', `🧱MURALHA${st.bulwark ? ' ' + st.bulwark.stacks + '/' + st.bulwark.max : ''}`],
        [st.protector, '#0984e3', '🛡️PROTETOR'], [st.protectorInverse, '#8e44ad', '🔁INVERSO'],
        [st.intangible, '#74b9ff', '👻INTANGÍVEL'],
        [st.channel, '#c58cff', '🟣CANALIZANDO'], [st.buffBlock, '#ff7675', '🚫SEM BUFFS'], [st.switchBlock, '#ff7675', '⛓️SEM TROCA']
    ].forEach(([on, col, txt]) => { if (on) h += tagSpan(col, txt); });
    return h;
}

// mine = true  -> painel completo (com skills clicáveis)
// mine = false -> painel compacto do oponente (sem skills)
export function renderHud(elId, key, mine) {
    const el = document.getElementById(elId);
    const p = state[key];
    const c = p?.team?.[p.activeIdx];
    if (!el || !c) return;

    const tags = [c.role, ...(c.types || [])].map(t => `<span class="tag">${t.toUpperCase()}</span>`).join('');
    const hpPct = Math.max(0, (c.hp / c.maxHp) * 100);

    const html = `
        <div class="hud-top">
            <div class="team-roster">${rosterHtml(p, key, mine)}</div>
            <div class="hud-stats">
                <span>⚔️ <b>${c.atk + (p.buffs.atk || 0)}</b></span>
                <span>🎯 <b>${c.crit + (p.buffs.crit || 0)}</b></span>
                <span>💨 <b>${c.eva + (p.buffs.eva || 0)}</b></span>
            </div>
        </div>
        <div class="hud-name"><b>${c.name}</b><button class="info-btn" onclick="showInfo('${key}', ${p.activeIdx})" title="Ver detalhes">ℹ️</button>${tags}${statusTags(p, c)}</div>
        <div class="hp-track">
            <div class="hp-fill ${c.isToxic ? 'toxic-bar' : ''}" style="width:${hpPct}%; ${c.isToxic ? ph(2000) : ''}"></div>
            <span>${Math.ceil(c.hp)} / ${c.maxHp}</span>
        </div>
        ${energyBar(p, c)}
        ${mine ? skillsGrid(p, c, key) : ''}
        ${auxPanel(p, key, mine)}
        ${summonPanel(p)}`;

    // só mexe no DOM se algo mudou
    if (el._html !== html) { el.innerHTML = html; el._html = html; }
}