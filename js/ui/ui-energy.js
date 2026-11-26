// js/ui-energy.js — barra de energia: grande, em blocos de 20, com marcadores numerados
// que mostram em que ponto cada skill (1, 2, 3) fica disponível.
// Skill roxa: a energia sai da barra na hora e não volta (nem se completar nem se for interrompida). O trecho roxo/marcado no meio da barra mostra que a energia está comprometida na conjuração.
import { state } from '../game/state.js';
import { ph } from './ui-util.js';
import './wild-style.js';

// Estilhaço de gelo: aparece por 800ms depois de um Congelamento
function shatter(c) {
    const f = state.logs.find(l => l.ts && Date.now() - l.ts < 800 && l.m.includes('Congelamento') && l.m.includes(c.name));
    return f ? `<div class="fx-shatter" style="animation-delay:-${(Date.now() - f.ts) / 1000}s"></div>` : '';
}

export function energyBar(p, c) {
    const st = p.status;
    const e = Math.max(0, Math.min(100, p.energy));
    const ch = st.channel;
    const shocked = !!st.shock;
    const locked = st.shockLock > 0;
    // Custo efetivo: o mesmo multiplicador de eficiência usado por Battle.useSkill.
    const effMult = p.mult?.cost ?? 1;
    const anyReady = c.skills.some(s => e >= Math.max(1, Math.round((Number(s.cost) || 0) * effMult)));

    const cls = ['energy',
        shocked && 'is-shock', locked && 'is-locked', st.stunned && 'is-stun', st.cursed && 'is-curse',
        st.haste && 'is-haste', ch && 'is-channel', anyReady && !st.stunned && !ch && 'has-ready'
    ].filter(Boolean).join(' ');

    const cost = (s) => Math.min(100, Math.max(1, Math.round((Number(s.cost) || 0) * effMult)));
    const ticks = c.skills.map(s => `<i class="e-tick" style="left:${cost(s)}%"></i>`).join('');
    const marks = c.skills.map((s, i) =>
        `<span class="e-mark ${e >= Math.max(1, Math.round((Number(s.cost) || 0) * effMult)) ? 'ok' : ''} ${s.channel ? 'chan' : ''} ${s.wild ? 'wild' : ''}" style="left:${cost(s)}%">${i + 1}</span>`).join('');

    // conjuração: zona roxa translúcida (todo o trecho), marcador no fim e a barra roxa enchendo de from até target
    const chFx = ch && ch.target > ch.from
        ? `<div class="e-zone" style="left:${ch.from}%; width:${ch.target - ch.from}%"></div>`
          + `<div class="e-cast" style="left:${ch.from}%; width:${(ch.target - ch.from) * Math.max(0, Math.min(100, ch.prog || 0)) / 100}%"></div>`
          + `<div class="e-chmark" style="left:${ch.target}%"></div>`
        : '';
    const shockFx = shocked ? `<div class="fx-shock-bar ${locked ? 'locked' : ''}" style="${ph(locked ? 180 : 360)}"></div>` : '';
    const hasteFx = st.haste && !shocked;

    return `
    <div class="${cls}">
        <div class="e-track">
            <div class="e-fill ${hasteFx ? 'fx-haste' : ''}" style="width:${e}%; ${hasteFx ? ph(350) : ''}"></div>
            ${ticks}${chFx}${shockFx}
            <span class="e-val">⚡ ${Math.floor(e)}</span>
            ${locked ? '<div class="e-lock">⚡ TRAVADA</div>' : ''}
            ${shatter(c)}
        </div>
        <div class="e-marks">${marks}</div>
    </div>`;
}