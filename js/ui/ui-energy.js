// js/ui-energy.js — barra de energia: grande, em blocos de 20, com marcadores numerados
// que mostram em que ponto cada skill (1, 2, 3) fica disponível.
// Skill roxa: a energia sai da barra na hora e não volta (nem se completar nem se for interrompida). O trecho roxo/marcado no meio da barra mostra que a energia está comprometida na conjuração.
import { state } from '../game/state.js';
import { ph } from './ui-util.js';
import './wild-style.js';

// Estilhaço de gelo: aparece por 800ms depois de um Congelamento
function shatterAge(c) {
    const cut = Date.now() - 800;
    const f = (state.logs || []).find(l => l?.ts && l.ts > cut && l.m?.includes('Congelamento') && l.m.includes(c.name));
    return f ? Date.now() - f.ts : -1;
}

function energyModel(p, c) {
    const st = p.status || {};
    const e = Math.max(0, Math.min(100, Number(p.energy) || 0));
    const ch = st.channel;
    const shocked = !!st.shock;
    const locked = (st.shockLock || 0) > 0;
    // Custo efetivo: o mesmo multiplicador de eficiência usado por Battle.useSkill.
    const effMult = p.mult?.cost ?? 1;
    const skills = c.skills || [];
    // Custo cobrado de verdade (limitado a 100 para posição na barra) x custo real para "dá para usar".
    const rawCosts = skills.map(s => Math.max(1, Math.round((Number(s.cost) || 0) * effMult)));
    const costs = rawCosts.map(v => Math.min(100, v));
    const anyReady = skills.some((s, i) => e >= rawCosts[i]);
    const cls = ['energy',
        shocked && 'is-shock', locked && 'is-locked', st.stunned && 'is-stun', st.cursed && 'is-curse',
        st.haste && 'is-haste', ch && 'is-channel', anyReady && !st.stunned && !ch && 'has-ready'
    ].filter(Boolean).join(' ');
    const hasteFx = !!(st.haste && !shocked);
    const channel = ch && ch.target > ch.from ? ch : null;
    const shatter = shatterAge(c);
    const channelSig = channel ? `${channel.idx}|${channel.from}|${channel.target}|${channel.name || ''}` : '';
    const sig = [
        costs.join(','),
        skills.map(s => `${s.channel ? 1 : 0}${s.wild ? 1 : 0}`).join(','),
        shocked ? 1 : 0, locked ? 1 : 0, channelSig, shatter >= 0 ? 'S' : ''
    ].join('~');
    return { e, ch: channel, shocked, locked, rawCosts, costs, anyReady, cls, hasteFx, channel, shatter, sig };
}

function energyInnerHtml(m) {
    const c = m;
    const ticks = c.costs.map(v => `<i class="e-tick" style="left:${v}%"></i>`).join('');
    const marks = c.costs.map((v, i) => {
        const ok = c.e >= c.rawCosts[i];
        const s = c.skills?.[i] || {};
        return `<span class="e-mark ${ok ? 'ok' : ''} ${s.channel ? 'chan' : ''} ${s.wild ? 'wild' : ''}" style="left:${v}%">${i + 1}</span>`;
    }).join('');
    const ch = c.channel;
    const chFx = ch
        ? `<div class="e-zone" style="left:${ch.from}%; width:${ch.target - ch.from}%"></div>`
          + `<div class="e-cast" style="left:${ch.from}%; width:${(ch.target - ch.from) * Math.max(0, Math.min(100, ch.prog || 0)) / 100}%"></div>`
          + `<div class="e-chmark" style="left:${ch.target}%"></div>`
        : '';
    const shockFx = c.shocked ? `<div class="fx-shock-bar ${c.locked ? 'locked' : ''}" style="${ph(c.locked ? 180 : 360)}"></div>` : '';
    const shatterFx = c.shatter >= 0 ? `<div class="fx-shatter" style="animation-delay:-${c.shatter / 1000}s"></div>` : '';
    return `    <div class="e-track">
            <div class="e-fill ${c.hasteFx ? 'fx-haste' : ''}" style="width:${c.e}%; ${c.hasteFx ? ph(350) : ''}"></div>
            ${ticks}${chFx}${shockFx}
            <span class="e-val">⚡ ${Math.floor(c.e)}</span>
            ${c.locked ? '<div class="e-lock">⚡ TRAVADA</div>' : ''}
            ${shatterFx}
        </div>
        <div class="e-marks">${marks}</div>`;
}

function energyFillHtml(m) {
    return `
    <div class="${m.cls}">
${energyInnerHtml(m)}
    </div>`;
}

export function energyBar(p, c) {
    const m = energyModel(p, c);
    m.skills = c.skills || [];
    return energyFillHtml(m);
}

// Atualiza a barra no próprio DOM (sem recriar o HTML a cada tique): a regeneração
// desliza pela transição CSS e o gasto (skill/roubo) desconta na hora, sem atraso.
export function patchEnergyBar(root, p, c) {
    if (!root) return;
    const m = energyModel(p, c);
    m.skills = c.skills || [];
    if (root._eSig !== m.sig || !root._eRefs?.track || !root.contains(root._eRefs.track)) {
        root.innerHTML = energyInnerHtml(m);
        root._eSig = m.sig;
        root._eRefs = {
            track: root.querySelector('.e-track'),
            fill: root.querySelector('.e-fill'),
            val: root.querySelector('.e-val'),
            marks: [...root.querySelectorAll('.e-mark')],
            cast: root.querySelector('.e-cast')
        };
        root._ePrev = m.e;
    }
    if (root.className !== m.cls) root.className = m.cls;
    const r = root._eRefs;
    if (!r?.track) return;
    const width = `${m.e}%`;
    if (r.fill.style.width !== width) {
        if (root._ePrev != null && m.e < root._ePrev) {
            // Gasto de energia (skill/roubo): desconta na hora, sem arrastar a barra atrás do número.
            r.fill.style.transition = 'none';
            r.fill.style.width = width;
            void r.fill.offsetWidth;
            r.fill.style.transition = '';
        } else {
            r.fill.style.width = width;   // regeneração: a transição CSS suaviza os quadros
        }
    }
    root._ePrev = m.e;
    const fillCls = m.hasteFx ? 'e-fill fx-haste' : 'e-fill';
    if (r.fill.className !== fillCls) r.fill.className = fillCls;
    const valTxt = `⚡ ${Math.floor(m.e)}`;
    if (r.val.textContent !== valTxt) r.val.textContent = valTxt;
    for (let i = 0; i < r.marks.length; i++) {
        const ok = m.e >= m.rawCosts[i];
        if (r.marks[i].classList.contains('ok') !== ok) r.marks[i].classList.toggle('ok', ok);
    }
    if (m.channel && r.cast) {
        const w = (m.channel.target - m.channel.from) * Math.max(0, Math.min(100, m.channel.prog || 0)) / 100;
        const ws = `${w}%`;
        if (r.cast.style.width !== ws) r.cast.style.width = ws;
    }
}
