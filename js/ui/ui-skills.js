// js/ui-skills.js — botões de skill, auxiliar e boneco invocado
import { ph } from './ui-util.js';
import { wildCap } from '../engine/wild.js';
import './wild-style.js';

export function skillsGrid(p, c, key) {
    const ch = p.status.channel;
    const e = p.energy;

    return `<div class="skills">` + c.skills.map((s, i) => {
        const casting = !!ch && ch.idx === i;
        const ready = c.hp > 0 && !p.status.stunned && !p.status.counter && !ch && e >= s.cost;
        const cls = ['skill', s.channel && 'chan', s.wild && 'wild', ready && 'ready', casting && 'casting'].filter(Boolean).join(' ');
        const fill = Math.min(100, (e / Math.max(1, s.cost)) * 100);   // o botão "enche" junto com a energia

        let extra = '';
        if (s.chargeRequired) {
            const on = (c.charges && c.charges[i]) || 0;               // cargas guardadas DESTA skill
            extra += `<div class="s-dots">${Array.from({ length: s.chargeRequired }, (_, k) => `<i class="${k < on ? 'on' : ''}"></i>`).join('')}</div>`;
        }
        if (casting) {
            const prog = Math.max(0, Math.min(100, ch.prog || 0));      // o motor já manda o progresso pronto
            extra += `<div class="s-prog"><i style="width:${prog}%"></i></div><div class="s-note">CARREGANDO...</div>`;
        } else if (s.wild) {
            extra += `<div class="s-note">🎲 MAGIA CAÓTICA</div>`;
        } else if (s.channel) {
            extra += `<div class="s-note">🟣 AUTO-DISPARO</div>`;
        }

        return `<div class="${cls}" data-type="${s.type || ''}" ${s.wild ? `title="Coringa: usa uma skill sorteada de custo até ${wildCap(s)}"` : ''} style="--fill:${fill}%;${s.wild ? ph(2200) : ''}"
                     onmousedown="clickSkill('${key}', ${i})" ontouchstart="clickSkill('${key}', ${i})">
            <span class="s-num">${i + 1}</span>
            <div class="s-name">${s.name}</div>
            <div class="s-cost">${s.cost} E</div>
            ${extra}
        </div>`;
    }).join('') + `</div>`;
}

export function auxPanel(p, key, mine) {
    const a = p.aux;
    if (!a) return '';
    const pct = Math.max(0, Math.min(100, a.charge));
    const ready = !a.active && pct >= 100;
    const canUse = ready && mine;
    const label = a.active ? `ATIVO ${Math.ceil(pct)}%` : ready ? (mine ? 'TOQUE PARA USAR' : 'PRONTO') : `${Math.floor(pct)}%`;

    return `<div class="aux ${a.active ? 'active' : ready ? 'ready' : ''}" title="${a.desc || ''}"
                 ${canUse ? `onmousedown="useAux('${key}')" ontouchstart="useAux('${key}')"` : ''}>
        <div class="aux-icon">${a.icon || '🔧'}</div>
        <div class="aux-body">
            <div class="aux-row"><span>${a.name}</span><span>${label}</span></div>
            <div class="aux-bar"><i style="width:${pct}%"></i></div>
        </div>
    </div>`;
}

export function summonPanel(p) {
    const sm = p.summon;
    if (!sm) return '';
    const mode = sm.mode === 'assist' ? 'ataca junto' : 'revida ao ser atacado';
    return `<div class="summon">${sm.icon} <b>${sm.name}</b> — ${mode} · ${Math.ceil(sm.timeLeft / 1000)}s${sm.attacksLeft != null ? ` · ${sm.attacksLeft} atq` : ''}</div>`;
}