// js/ui-skills.js — botões de skill, auxiliar e boneco invocado
import { ph } from './ui-util.js';
import { wildCap } from '../engine/wild.js';
import { stealCfg } from '../engine/steal.js';
import './wild-style.js';
import './steal-style.js';
import { stealHasTargets } from './ui-steal.js';
import { transformChoose } from './ui-transform.js';
import './awaken-style.js';

export function skillsGrid(p, c, key) {
    const ch = p.status.channel;
    const e = p.energy;

    return `<div class="skills">` + c.skills.map((s, i) => {
        const casting = !!ch && ch.idx === i;
        const steal = s.steal ? stealCfg(s) : null;
        const transformChoice = !!transformChoose(key, i);                    // transformação total com escolha de personagem
        const locked = !!s.lockedBy?.length;                      // dono está sem usar (roubo ativo)
        const noTarget = !!steal && !stealHasTargets(key, i);     // nada válido para roubar neste momento
        const effMult = p.status.efficiency ? 0.75 : 1;   // eficiência reduz custo em 25% (valor padrão)
    const effCost = Math.max(1, Math.round((Number(s.cost) || 0) * effMult));
    const ready = c.hp > 0 && !p.status.stunned && !p.status.counter && !ch && e >= effCost && !noTarget && !locked;        const stolen = Array.isArray(c.stolen) ? c.stolen.find(x => x.slot === i) : c.stolen;
        const cls = ['skill', s.channel && 'chan', s.wild && 'wild', steal && (steal.mode === 'copy' ? 'copy' : 'steal'), transformChoice && 'tf', locked && 'locked', stolen && 'stolen', s.awake && 'awake', ready && 'ready', casting && 'casting'].filter(Boolean).join(' ');
        const fill = Math.min(100, (e / Math.max(1, s.cost)) * 100);   // o botão "enche" junto com a energia
        // transformação total com escolha de participante: o clique abre a lista antes de gastar energia
        const chooseTransformActive = transformChoice && ready;
        // roubo com escolha do jogador: o clique abre a lista de skills antes de gastar energia
        const chooseStealActive = !!steal && steal.pick === 'choice' && ready;
        const act = chooseTransformActive ? `chooseTransform('${key}', ${i})`
            : chooseStealActive ? `chooseSteal('${key}', ${i})`
            : `clickSkill('${key}', ${i})`;
        // NÃO usar onclick aqui: o HUD é recriado a cada tique de energia, então o nó do mousedown
        // some antes do mouseup e o click nunca dispara. mousedown/touchstart abre na hora.
        const evts = (chooseTransformActive || chooseStealActive)
            ? `onmousedown="${act}" ontouchstart="event.preventDefault(); ${act}"`
            : `onmousedown="${act}" ontouchstart="${act}"`;

        let extra = '';
        if (s.chargeRequired) {
            const on = (c.charges && c.charges[i]) || 0;               // cargas guardadas DESTA skill
            extra += `<div class="s-dots">${Array.from({ length: s.chargeRequired }, (_, k) => `<i class="${k < on ? 'on' : ''}"></i>`).join('')}</div>`;
        }
        if (casting) {
            const prog = Math.max(0, Math.min(100, ch.prog || 0));      // o motor já manda o progresso pronto
            extra += `<div class="s-prog"><i style="width:${prog}%"></i></div><div class="s-note">CARREGANDO...</div>`;
        } else if (stolen) {
            const secs = Math.max(0, Math.ceil((stolen.left || 0) / 1000));
            extra += `<div class="s-note">${stolen.mode === 'copy' ? '📋 COPIADA' : '🌀 ROUBADA'} · ${secs}s</div>`;
        } else if (locked) {
            extra += `<div class="s-note">🔒 ROUBADA</div>`;
        } else if (transformChoice) {
            extra += `<div class="s-note">✨ ESCOLHER</div>`;
        } else if (steal) {
            extra += `<div class="s-note">${noTarget ? '🌀 SEM ALVO' : steal.mode === 'copy' ? '📋 CÓPIA' : '🌀 ROUBO'}</div>`;
        } else if (s.wild) {
            extra += `<div class="s-note">🎲 MAGIA CAÓTICA</div>`;
        } else if (s.channel) {
            extra += `<div class="s-note">🟣 AUTO-DISPARO</div>`;
        }

        const title = transformChoice
            ? 'Transformação total: você escolhe um dos participantes da batalha para virar'
            : steal
            ? `${steal.mode === 'copy' ? 'Cópia' : 'Roubo'}: ${steal.pick === 'strongest' ? 'pega a mais forte' : steal.pick === 'cheapest' ? 'pega a mais barata' : 'você escolhe'} por ${steal.duration}s${steal.mode === 'copy' ? ' (a skill copiada custa 25% menos)' : ''}`
            : s.wild ? `Coringa: usa uma skill sorteada de custo até ${wildCap(s)}` : '';
        return `<div class="${cls}" data-type="${s.type || ''}" ${title ? `title="${title}"` : ''} style="--fill:${fill}%;${s.wild ? ph(2200) : ''}"
                     ${evts}>
            <span class="s-num">${i + 1}</span>
            <div class="s-name">${s.awake ? '<span class="s-awake-icon">✦</span>' : ''}${s.name}</div>
            <div class="s-cost">${p.status.efficiency ? Math.max(1, Math.round((Number(s.cost) || 0) * 0.75)) : s.cost} E</div>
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

export function structPanel(p) {
    const list = p.structs?.length ? p.structs : (p.struct ? [p.struct] : []);
    if (!list.length) return '';
    return list.map(s => {
        const pct = Math.max(0, Math.min(100, s.charge));
        const label = s.active ? 'ESTRUTURA ATIVA' : pct >= 100 ? 'PRONTA' : `${Math.floor(pct)}%`;
        return `<div class="aux struct ${s.active ? 'active' : pct >= 100 ? 'ready' : ''}" title="${s.desc || ''}" style="margin-top:4px;border-color:rgba(241,196,15,.45)">
        <div class="aux-icon">${s.icon || '🏰'}</div>
        <div class="aux-body">
            <div class="aux-row"><span>${s.name}</span><span>${label}</span></div>
            <div class="aux-bar"><i style="width:${pct}%"></i></div>
        </div>
    </div>`;
    }).join('');
}

const SUMMON_MODE = {
    assist: 'ataca junto', retaliate: 'revide ao ser atacado', volley: 'dispara sozinho',
    buff: 'concede buff enquanto vive', shared: 'HP compartilhado'
};

export function summonPanel(p) {
    const list = p.summons?.length ? p.summons : (p.summon ? [p.summon] : []);
    if (!list.length) return '';
    return list.map(sm => {
        const mode = SUMMON_MODE[sm.mode] || sm.mode;
        const hp = sm.maxHp ? ` · ${Math.ceil(sm.hp)}/${sm.maxHp} HP` : '';
        return `<div class="summon">${sm.icon} <b>${sm.name}</b> — ${mode} · ${Math.ceil(sm.timeLeft / 1000)}s${hp}${sm.attacksLeft != null ? ` · ${sm.attacksLeft} disparos` : ''}</div>`;
    }).join('');
}