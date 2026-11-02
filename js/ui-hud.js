// js/ui-hud.js — painel de cada equipe (fica fora da arena): roster, status, HP, energia, skills
import { state } from './state.js';
import { auxAtkDelta } from './auxiliares.js';
import { energyBar } from './ui-energy.js';
import { skillsGrid, auxPanel, summonPanel } from './ui-skills.js';
import { ph, tagSpan } from './ui-util.js';

function rosterHtml(p, key, mine) {
    return p.team.map((c, i) => {
        const canSwitch = mine && i !== p.activeIdx && c.hp > 0;
        const cooling = canSwitch && p.switchCooldown > 0;
        const cl = `team-icon ${i === p.activeIdx ? 'active' : ''} ${c.hp <= 0 ? 'dead' : ''}`;
        const click = canSwitch ? `onmousedown="switchChar('${key}', ${i})" ontouchstart="switchChar('${key}', ${i})"` : '';
        const style = cooling ? 'filter:brightness(.4); cursor:wait;' : canSwitch ? 'cursor:pointer;' : '';
        return `<img src="${c.image || 'https://via.placeholder.com/45'}" class="${cl}" style="${style}" ${click} title="${c.name}">`;
    }).join('');
}

function statusTags(p, c, atkDelta) {
    const st = p.status;
    let h = '';
    [['atk', '⚔️', '#f6b93b'], ['crit', '🎯', '#f1c40f'], ['eva', '💨', '#a55eea']].forEach(([k, ico, col]) => {
        const v = (p.buffs[k] || 0) + (k === 'atk' ? atkDelta : 0);
        if (v) h += tagSpan(v > 0 ? col : '#ff5e57', `${ico}${v > 0 ? '+' : ''}${v}`);
    });
    [
        [st.stunned, '#b2bec3', '⛔STUN'], [st.cursed, '#a29bfe', '☠️CURSE'], [st.vulnerable, '#ff7675', '💔VULN'],
        [st.weak > 0, '#fab1a0', '📉WEAK'], [c.isToxic, '#2ecc71', '🦠TOXIC'], [st.guard, '#74b9ff', '🛡️GUARD'],
        [st.shield, '#55efc4', '🔰SHIELD'], [st.haste, '#f1c40f', '⚡HASTE'], [st.shock, '#f9ca24', '🔌SHOCK']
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

    const foe = state[key === 'p1' ? 'p2' : 'p1'];
    const d = auxAtkDelta(p, foe);
    const tags = [c.role, ...(c.types || [])].map(t => `<span class="tag">${t.toUpperCase()}</span>`).join('');
    const hpPct = Math.max(0, (c.hp / c.maxHp) * 100);

    const html = `
        <div class="hud-top">
            <div class="team-roster">${rosterHtml(p, key, mine)}</div>
            <div class="hud-stats">
                <span>⚔️ <b>${c.atk + (p.buffs.atk || 0) + d}</b></span>
                <span>🎯 <b>${c.crit + (p.buffs.crit || 0)}</b></span>
                <span>💨 <b>${c.eva + (p.buffs.eva || 0)}</b></span>
            </div>
        </div>
        <div class="hud-name"><b>${c.name}</b>${tags}${statusTags(p, c, d)}</div>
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