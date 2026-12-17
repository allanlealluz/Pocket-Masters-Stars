// js/ui-hud.js — painel de cada equipe (fica fora da arena): roster, status, HP, energia, skills
import { state } from '../game/state.js';
import { energyBar } from './ui-energy.js';
import { skillsGrid, auxPanel, structPanel, summonPanel } from './ui-skills.js';
import { ph, tagSpan } from './ui-util.js';
import { imgSrc } from './img.js';
import { woundPct } from './ui-wound.js';
import { secs } from './ui-util.js';
import { hudTags } from './hud-tags.js';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));

function rosterHtml(p, key, mine) {
    return p.team.map((c, i) => {
        const limbo = !!c.limbo;
        const canSwitch = mine && !limbo && i !== p.activeIdx && c.hp > 0;
        const cooling = canSwitch && p.switchCooldown > 0;
        const wound = woundPct(c.name);
        const hpPct = Math.max(0, Math.min(100, c.maxHp > 0 ? (c.hp / c.maxHp) * 100 : 0)) * (1 - wound);
        const cl = `team-icon ${i === p.activeIdx ? 'active' : ''} ${c.hp <= 0 ? 'dead' : ''} ${limbo ? 'limbo' : ''}`;
        const click = canSwitch ? `onpointerdown="switchChar('${key}', ${i})" oncontextmenu="showInfo('${key}', ${i}); return false;"`
            : !mine ? `onclick="showInfo('${key}', ${i})"` : '';   // reserva do inimigo: toque para ver quem é
        const style = limbo ? 'filter:grayscale(1) brightness(.35); cursor:not-allowed;' : cooling ? 'filter:brightness(.4); cursor:wait;' : canSwitch ? 'cursor:pointer;' : '';
        const title = `${c.name} · ${Math.ceil(c.hp)}/${c.maxHp} HP${wound ? ` · 🩸 máx -${Math.round(wound * 100)}%` : ''}${limbo ? ' · 🌑 LIMBO (fora da luta)' : ''}`;
        const mini = `hp-mini${wound ? ' wounded' : ''}`;
        const miniStyle = wound ? ` style="--wound:${(wound * 100).toFixed(1)}%"` : '';
        return `<span class="team-slot"><img src="${esc(imgSrc(c))}" class="${cl}" style="${style}" ${click} title="${esc(title)}"><i class="${mini}"${miniStyle}><b style="width:${hpPct}%"></b></i></span>`;
    }).join('') + invocationSlotHtml(p);
}

// Slot da invocação completa: quadradinho à parte, com ícone/borda próprios e barra de HP.
function invocationSlotHtml(p) {
    const inv = p.invocation || (p.invocations && p.invocations[0]);
    if (!inv) return '';
    const maxHp = Number(inv.maxHp) || 0;
    const hp = Math.max(0, Math.min(maxHp || 0, Number(inv.hp) || 0));
    const hpPct = maxHp > 0 ? (hp / maxHp) * 100 : 0;
    const secs = Math.max(0, Math.ceil((Number(inv.timeLeft) || 0) / 1000));
    const energy = inv.energyMode === 'free' ? 'LIVRE'
        : inv.energyMode === 'owner' ? 'ENERGIA DO DONO'
        : `${Math.floor(Number(inv.energy) || 0)}/${Math.floor(Number(inv.energyMax) || 100)} E`;
    const skills = (inv.skills || []).map(s => s.name).filter(Boolean).join(', ');
    const title = `${inv.name}${inv.ownerName ? ` (de ${inv.ownerName})` : ''} · ${Math.ceil(hp)}/${maxHp} HP · ${secs}s · ${energy}${skills ? ` · ${skills}` : ''}`;
    const icon = String(inv.icon || '✨');
    const glyph = icon.length > 2 ? icon.slice(0, 2) : icon;
    return `<span class="team-slot invoke-slot" title="${esc(title)}">
        <span class="invoke-icon" aria-label="${esc(inv.name || 'Invocação')}">${esc(glyph)}</span>
        <i class="hp-mini invoke-hp"><b style="width:${hpPct}%"></b></i>
    </span>`;
}

function statusTags(p, c) {
    const st = p.status;
    const tm = st.timers || {};
    const cd = (k) => { const s = secs(tm[k]); return s ? ` <b class="cd">${s}s</b>` : ''; };
    const steals = Array.isArray(c.stolen) ? c.stolen : c.stolen ? [c.stolen] : [];
    let h = '';
    [['atk', '⚔️', '#f6b93b', 'Ataque'], ['crit', '🎯', '#f1c40f', 'Crítico'], ['eva', '💨', '#a55eea', 'Evasão']].forEach(([k, ico, col, label]) => {
        const b = st.statBuffs?.[k] || {};
        const v = b.flat || 0, pct = b.pct || 0;              // weak NÃO entra aqui: tem selo próprio
        const bits = [];
        if (v) bits.push(`${v > 0 ? '+' : ''}${v}`);
        if (pct) bits.push(`${pct > 0 ? '+' : ''}${pct}%`);
        const s = secs(b.left || 0);
        if (bits.length) h += tagSpan(v + pct >= 0 ? col : '#ff5e57',
            `${ico}${bits.join(' ')}${s ? ` <b class="cd">${s}s</b>` : ''}`,
            `${label}: bônus temporário de atributo`);
    });
    [
        [st.stunned, '#b2bec3', `⛔STUN${cd('stunned')}`, 'Atordoado: não usa habilidades'],
        [st.cursed, '#a29bfe', `☠️CURSE${cd('cursed')}`, 'Amaldiçoado: recupera energia pela metade'],
        [st.vulnerable, '#ff7675', `💔VULN${cd('vulnerable')}`, 'Vulnerável: recebe mais dano'],
        [st.weak > 0, '#fab1a0', `📉WEAK${cd('weak')}`, 'Fraqueza: causa menos dano'],
        [c.isToxic, '#2ecc71', `🦠TOXIC${c.toxic?.ticks ? ` ${c.toxic.ticks}` : ''}${cd('toxic')}`,
            c.toxic ? `Veneno: ${c.toxic.dmg} de dano por segundo, ${c.toxic.ticks} pulso(s) restante(s)` : 'Envenenado'],
        [st.guard, '#74b9ff', `🛡️GUARD${cd('guard')}`, 'Guarda: dano recebido reduzido'],
        [st.counter, '#ff9f43', `⚔️CONTRA-ATAQUE${cd('counter')}`, 'Contra-ataque: devolve parte do dano'],
        [st.shield, '#55efc4', `🔰SHIELD${cd('shield')}`, 'Escudo: bloqueia o próximo golpe'],
        [st.haste, '#f1c40f', `⚡HASTE${cd('haste')}`, 'Pressa: energia da equipe regenera mais rápido'],
        [st.focus, '#00d2d3', `🎯FOCO${cd('focus')}`, 'Foco: acertos garantidos'],
        [st.efficiency, '#f39c12', `⚡EFICIÊNCIA${cd('efficiency')}`, 'Eficiência: habilidades custam menos energia'],
        [st.shock, '#3dc6ff', `🔌SHOCK${cd('shock')}`, 'Choque: dano em quem recebe e barra travada para o time'],
        [st.regen, '#55efc4', `🌿REGEN${cd('regen')}`, 'Regeneração: cura a equipe com o tempo'],
        [st.bleed, '#ff5e57', `🩸SANGRA${cd('bleed')}`, 'Sangramento: leva dano nos pulsos e pelo dano que causa'],
        [st.revive, '#f1c40f', '🔥RENASCE', 'Marca de renascimento: volta uma vez ao cair'],
        [st.critResist, '#74b9ff', `🛡️RES.CRIT${cd('critResist')}`, 'Resistência a crítico: corta só dano de crítico'],
        [st.bulwark, '#e17055', `🧱MURALHA${st.bulwark ? ' ' + st.bulwark.stacks + '/' + st.bulwark.max : ''}${cd('bulwark')}`, 'Muralha: acumula cargas ao levar golpes'],
        [st.flames, '#ff6b35', `🔥CHAMAS${cd('flames')}`, 'Chamas: dano por segundo e sem cura'],
        [st.protector, '#0984e3', `🛡️PROTETOR${cd('protector')}`, 'Protetor: desvia parte do dano da equipe'],
        [st.protectorInverse, '#8e44ad', `🔁REFLEXÃO${cd('protectorInverse')}`, 'Reflexão: desvia parte do dano recebido ao oponente'],
        [st.intangible, '#74b9ff', `👻INTANGÍVEL${cd('intangible')}`, 'Intangível: golpes e efeitos passam direto'],
        [st.immortal, '#dff9fb', `✨IMORTAL${cd('immortal')}`, 'Imortalidade: não cai abaixo de 1 HP uma vez'],
        [c.limbo, '#a29bfe', `🌑LIMBO${cd('limbo')}`, 'Limbo: fora da luta'],
        [steals.length > 0, '#1dd1a1', steals.map(s => `${s.mode === 'copy' ? '📋CÓPIA' : '🌀ROUBO'} ${secs(s.left)}s`).join(' · '), 'Habilidade temporária'],
        [st.channel, '#c58cff', '🟣CANALIZANDO', 'Carregando habilidade'],
        [st.buffBlock, '#ff7675', `🚫SEM BUFFS${cd('buffBlock')}`, 'Não pode receber buffs'],
        [st.switchBlock, '#ff7675', `⛓️SEM TROCA${cd('switchBlock')}`, 'Não pode trocar de lutador']
    ].forEach(([on, col, txt, title]) => { if (on) h += tagSpan(col, txt, title); });
    const wound = woundPct(c.name);
    if (wound > 0) h += tagSpan('#ff5e57', `🩸FERIDA -${Math.round(wound * 100)}%`, 'Vida máxima reduzida pela ferida');
    return `<span class="status-tags">${h}</span>`;
}

// ---- Boss Hunt: barras de luz (mecânica ward) e fases ----
function wardPanel(p) {
    const w = p.ward;
    if (!w || !w.bars.length) return '';
    const secs = Math.max(0, Math.ceil((w.left || 0) / 1000));
    return `<div class="ward">
        <div class="ward-head"><b>🔆 BARRAS DE LUZ</b><span>${w.bars.length}/${w.count} · ${secs}s</span></div>
        <div class="ward-bars">${w.bars.map(v =>
            `<div class="ward-bar"><i style="width:${Math.max(0, Math.min(100, (v / (w.max || 1)) * 100))}%"></i></div>`).join('')}</div>
    </div>`;
}

function phaseTags(p) {
    if (!p.phases?.length) return '';
    return p.phases.map(ph => {
        const pct = Math.round(ph.hpBelow * 100);
        return `<span class="ph ${ph.on ? 'on' : ''}" title="${ph.on ? 'Fase ativa' : 'Fase ainda não ativada'} — abaixo de ${pct}% de vida">${ph.on ? '🔥' : '⏳'} ${pct}%</span>`;
    }).join('');
}

// mine = true  -> painel completo (com skills clicáveis)
// mine = false -> painel compacto do oponente (sem skills)
export function renderHud(elId, key, mine) {
    const el = document.getElementById(elId);
    const p = state[key];
    const c = p?.team?.[p.activeIdx];
    if (!el || !c) return;

    const tags = hudTags(c);
    const synUI = (typeof window !== 'undefined' && window._pocketSynergiesUI) ? window._pocketSynergiesUI : null;
    const syn = synUI ? (mine ? synUI.me : synUI.foe) : null;
    const synHtml = syn ? `<div class="hud-synergy" title="${esc(syn.bonus?.label || '')}"><span class="hud-synergy-icon">${syn.icon || '🔗'}</span><span class="hud-synergy-txt">Reforço: <b>${esc(syn.name)}</b> <small>${esc(syn.bonus?.label || '')}</small></span></div>` : '';
    const wound = woundPct(c.name);
    // O preenchimento usa o máximo ORIGINAL como referência: o trecho cortado fica hachurado no fim.
    const hpPct = Math.max(0, (c.hp / c.maxHp) * 100) * (1 - wound);
    const woundTitle = wound ? ` title="🩸 Ferida: vida máxima -${Math.round(wound * 100)}% (trecho hachurado cortado)"` : '';

    const html = `
        <div class="hud-top">
            <div class="team-roster">${rosterHtml(p, key, mine)}</div>
            <div class="hud-stats">
                <span>⚔️ <b>${Math.round((c.atk + (p.buffs.atk || 0)) * (p.mult?.atk ?? 1))}</b></span>
                <span>🎯 <b>${Math.round((c.crit + (p.buffs.crit || 0)) * (p.mult?.crit ?? 1))}</b></span>
                <span>💨 <b>${Math.round((c.eva + (p.buffs.eva || 0)) * (p.mult?.eva ?? 1))}</b></span>
            </div>
        </div>
        ${synHtml}
        <div class="hud-name"><b>${c.name}</b><button class="info-btn" onclick="showInfo('${key}', ${p.activeIdx})" title="Ver detalhes">ℹ️</button>${p.phases?.length ? '<span class="tag boss">👹 CHEFE</span>' : ''}${phaseTags(p)}${tags}${statusTags(p, c)}</div>
        <div class="hp-track${wound ? ' wounded' : ''}"${woundTitle}>
            <div class="hp-fill ${c.isToxic ? 'toxic-bar' : ''}" style="width:${hpPct}%; ${c.isToxic ? ph(2000) : ''}"></div>
            ${wound ? `<div class="hp-wound" style="left:${(1 - wound) * 100}%"></div>` : ''}
            <span>${Math.ceil(c.hp)} / ${c.maxHp}</span>
        </div>
        ${wardPanel(p)}
        ${energyBar(p, c)}
        ${mine ? skillsGrid(p, c, key) : ''}
        ${auxPanel(p, key, mine)}
        ${structPanel(p)}
        ${summonPanel(p)}`;

    // só mexe no DOM se algo mudou
    if (el._html !== html) { el.innerHTML = html; el._html = html; }
}