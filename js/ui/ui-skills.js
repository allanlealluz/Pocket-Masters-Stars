// js/ui-skills.js — botões de skill, auxiliar e boneco invocado
import { esc, ph } from './ui-util.js';
import { wildCap } from '../engine/wild.js';
import { stealCfg } from '../engine/steal.js';
import './wild-style.js';
import './steal-style.js';
import { stealHasTargets } from './ui-steal.js';
import { transformChoose } from './ui-transform.js';
import './awaken-style.js';

function skillModel(p, c, key, s, i) {
    const st = p.status || {};
    const ch = st.channel;
    const e = p.energy;
    const casting = !!ch && ch.idx === i;
    const steal = s.steal ? stealCfg(s) : null;
    const transformChoice = !!transformChoose(key, i);                    // transformação total com escolha de personagem
    const locked = !!s.lockedBy?.length;                      // dono está sem usar (roubo ativo)
    const noTarget = !!steal && !stealHasTargets(key, i);     // nada válido para roubar neste momento
    const effMult = p.mult?.cost ?? 1;                       // eficiência: o mesmo multiplicador usado pelo motor
    const effCost = Math.max(1, Math.round((Number(s.cost) || 0) * effMult));
    const ready = c.hp > 0 && !st.stunned && !st.counter && !ch && e >= effCost && !noTarget && !locked;
    const stolen = Array.isArray(c.stolen) ? c.stolen.find(x => x.slot === i) : c.stolen;
    const cls = ['skill', s.channel && 'chan', s.wild && 'wild', steal && (steal.mode === 'copy' ? 'copy' : 'steal'), transformChoice && 'tf', locked && 'locked', stolen && 'stolen', s.awake && 'awake', ready && 'ready', casting && 'casting'].filter(Boolean).join(' ');
    const fill = Math.min(100, (e / effCost) * 100);   // o botão "enche" junto com o custo real
    // transformação total com escolha de participante: o clique abre a lista antes de gastar energia
    const chooseTransformActive = transformChoice && ready;
    // roubo com escolha do jogador: o clique abre a lista de skills antes de gastar energia
    const chooseStealActive = !!steal && steal.pick === 'choice' && ready;
    const act = chooseTransformActive ? `chooseTransform('${key}', ${i})`
        : chooseStealActive ? `chooseSteal('${key}', ${i})`
        : `clickSkill('${key}', ${i})`;
    // NÃO usar onclick aqui: o HUD é recriado a cada tique de energia, então o nó do mousedown
    // some antes do mouseup e o click nunca dispara. Um único pointerdown abre na hora em PC,
    // celular e notebook com toque — sem disparar duas vezes (mousedown + touchstart).
    const evts = (chooseTransformActive || chooseStealActive)
        ? `onpointerdown="event.preventDefault(); ${act}"`
        : `onpointerdown="${act}"`;

    let extra = '';
    if (s.chargeRequired) {
        const on = (c.charges && c.charges[i]) || 0;               // cargas guardadas DESTA skill
        extra += `<div class="s-dots">${Array.from({ length: s.chargeRequired }, (_, k) => `<i class="${k < on ? 'on' : ''}"></i>`).join('')}</div>`;
    }
    const prog = casting ? Math.max(0, Math.min(100, ch.prog || 0)) : 0;      // o motor já manda o progresso pronto
    // Assinatura estável: ignora só a largura do progresso (atualizada no lugar, sem recriar o botão).
    let extraKey = extra;
    if (casting) {
        extra += `<div class="s-prog"><i style="width:${prog}%"></i></div><div class="s-note">CARREGANDO...</div>`;
        extraKey += `<div class="s-prog"><i></i></div><div class="s-note">CARREGANDO...</div>`;
    } else if (stolen) {
        const secs = Math.max(0, Math.ceil((stolen.left || 0) / 1000));
        extra += `<div class="s-note">${stolen.mode === 'copy' ? '📋 COPIADA' : '🌀 ROUBADA'} · ${secs}s</div>`;
        extraKey = extra;
    } else if (locked) {
        extra += `<div class="s-note">🔒 ROUBADA</div>`;
        extraKey = extra;
    } else if (transformChoice) {
        extra += `<div class="s-note">✨ ESCOLHER</div>`;
        extraKey = extra;
    } else if (steal) {
        extra += `<div class="s-note">${noTarget ? '🌀 SEM ALVO' : steal.mode === 'copy' ? '📋 CÓPIA' : '🌀 ROUBO'}</div>`;
        extraKey = extra;
    } else if (s.wild) {
        extra += `<div class="s-note">🎲 MAGIA CAÓTICA</div>`;
        extraKey = extra;
    } else if (s.channel) {
        extra += `<div class="s-note">🟣 AUTO-DISPARO</div>`;
        extraKey = extra;
    }

    const title = transformChoice
        ? 'Transformação total: você escolhe um dos participantes da batalha para virar'
        : steal
        ? `${steal.mode === 'copy' ? 'Cópia' : 'Roubo'}: ${steal.pick === 'strongest' ? 'pega a mais forte' : steal.pick === 'cheapest' ? 'pega a mais barata' : 'você escolhe'} por ${steal.duration}s${steal.mode === 'copy' ? ' (a skill copiada custa 25% menos)' : ''}`
        : s.wild ? `Coringa: usa uma skill sorteada de custo até ${wildCap(s)}` : '';
    const costLabel = p.status.efficiency ? Math.max(1, Math.round((Number(s.cost) || 0) * 0.75)) : s.cost;
    const sig = [s.name, s.awake ? 1 : 0, s.type || '', title, evts, costLabel, extraKey].join('\u0001');
    return { s, i, casting, prog, cls, fill, evts, title, extra, costLabel, sig };
}

function skillButtonHtml(m) {
    const { s, i, cls, fill, evts, title, extra, costLabel } = m;
    return `<div class="${cls}" data-type="${esc(s.type || '')}" ${title ? `title="${esc(title)}"` : ''} style="--fill:${fill}%;${s.wild ? ph(2200) : ''}"
                     ${evts}>
            <span class="s-num">${i + 1}</span>
            <div class="s-name">${s.awake ? '<span class="s-awake-icon">✦</span>' : ''}${esc(s.name)}</div>
            <div class="s-cost">${costLabel} E</div>
            ${extra}
        </div>`;
}

export function skillsGrid(p, c, key) {
    return `<div class="skills">` + (c.skills || []).map((s, i) => skillButtonHtml(skillModel(p, c, key, s, i))).join('') + `</div>`;
}

// Atualiza os botões existentes: preserva o nó durante o toque (feedback :active) e anima
// o preenchimento/progresso sem trocar o innerHTML do HUD inteiro a cada tique.
export function patchSkillsGrid(root, p, c, key) {
    if (!root) return false;
    const skills = c.skills || [];
    if (root.children.length !== skills.length) return false;
    for (let i = 0; i < skills.length; i++) {
        const m = skillModel(p, c, key, skills[i], i);
        let btn = root.children[i];
        if (btn._sSig !== m.sig) {
            if (btn._sSig === undefined) {           // veio de um rebuild completo já com o HTML atual
                btn._sSig = m.sig;
                btn._sFill = `${m.fill}%`;
            } else {
                btn.outerHTML = skillButtonHtml(m);
                btn = root.children[i];
                btn._sSig = m.sig;
                btn._sFill = `${m.fill}%`;
            }
        }
        if (btn.className !== m.cls) btn.className = m.cls;
        const fillVal = `${m.fill}%`;
        if (btn._sFill !== fillVal) {
            btn._sFill = fillVal;
            btn.style.setProperty('--fill', fillVal);
        }
        if (m.casting) {
            const bar = btn.querySelector('.s-prog i');
            const wVal = `${m.prog}%`;
            if (bar && bar._sW !== wVal) { bar._sW = wVal; bar.style.width = wVal; }
        }
    }
    return true;
}

function auxItemView(item, { isStruct, mine, key } = {}) {
    const pct = Math.max(0, Math.min(100, item.charge));
    const ready = !item.active && pct >= 100;
    const canUse = !isStruct && ready && mine;
    const label = isStruct
        ? (item.active ? 'ESTRUTURA ATIVA' : pct >= 100 ? 'PRONTA' : `${Math.floor(pct)}%`)
        : (item.active ? `ATIVO ${Math.ceil(pct)}%` : ready ? (mine ? 'TOQUE PARA USAR' : 'PRONTO') : `${Math.floor(pct)}%`);
    const cls = isStruct
        ? `aux struct ${item.active ? 'active' : pct >= 100 ? 'ready' : ''}`
        : `aux ${item.active ? 'active' : ready ? 'ready' : ''}`;
    const inner = `<div class="aux-icon">${esc(item.icon || (isStruct ? '🏰' : '🔧'))}</div>
        <div class="aux-body">
            <div class="aux-row"><span>${esc(item.name)}</span><span>${label}</span></div>
            <div class="aux-bar"><i style="width:${pct}%"></i></div>
        </div>`;
    const sig = `${isStruct ? 's' : 'a'}|${item.name}|${item.icon || ''}|${item.desc || ''}|${canUse ? 1 : 0}|${key || ''}|${item.active ? 1 : 0}`;
    return { pct, ready, canUse, label, cls, inner, sig };
}

function auxItemHtml(item, cfg = {}) {
    const v = auxItemView(item, cfg);
    const canUse = v.canUse;
    const style = cfg.isStruct ? ' style="margin-top:4px;border-color:rgba(241,196,15,.45)"' : '';
    return `<div class="${v.cls}" title="${esc(item.desc || '')}"${style}
                 ${canUse ? `onpointerdown="useAux('${cfg.key}')"` : ''}>
        ${v.inner}
    </div>`;
}

export function auxPanel(p, key, mine) {
    const a = p.aux;
    if (!a) return '';
    return auxItemHtml(a, { mine, key });
}

export function structPanel(p) {
    const list = p.structs?.length ? p.structs : (p.struct ? [p.struct] : []);
    if (!list.length) return '';
    return list.map(s => auxItemHtml(s, { isStruct: true })).join('');
}

// Atualiza o painel de auxiliar/estrutura no próprio nó (barra de carga anima sem recriar HTML).
export function patchAuxItem(root, item, cfg = {}) {
    if (!root || !item) return;
    const v = auxItemView(item, cfg);
    if (root._aSig !== v.sig) {
        root.innerHTML = v.inner;
        root._aSig = v.sig;
        if (cfg.isStruct) root.setAttribute('style', 'margin-top:4px;border-color:rgba(241,196,15,.45)');
    }
    if (root.className !== v.cls) root.className = v.cls;
    if (item.desc) { if (root.title !== item.desc) root.title = item.desc; }
    else if (root.hasAttribute('title')) root.removeAttribute('title');
    if (v.canUse) {
        const attr = `useAux('${cfg.key}')`;
        if (root.getAttribute('onpointerdown') !== attr) root.setAttribute('onpointerdown', attr);
    } else if (root.hasAttribute('onpointerdown')) root.removeAttribute('onpointerdown');
    const bar = root.querySelector('.aux-bar i');
    const w = `${v.pct}%`;
    if (bar && bar.style.width !== w) bar.style.width = w;
    const label = root.querySelector('.aux-row span:last-child');
    if (label && label.textContent !== v.label) label.textContent = v.label;
}

const SUMMON_MODE = {
    assist: 'ataca junto', retaliate: 'revide ao ser atacado', volley: 'dispara sozinho',
    buff: 'concede buff enquanto vive', shared: 'HP compartilhado'
};

export function summonPanel(p) {
    const list = p.summons?.length ? p.summons : (p.summon ? [p.summon] : []);
    if (!list.length) return '';

    // Bonecos iguais ( drones do Aleph ) viram UMA linha com contador, em vez de uma lista longa.
    const groups = new Map();
    for (const sm of list) {
        const key = `${sm.icon || '🪆'}|${sm.name || 'Boneco'}|${sm.mode || 'assist'}`;
        let g = groups.get(key);
        if (!g) {
            g = { icon: sm.icon || '🪆', name: sm.name || 'Boneco', mode: sm.mode || 'assist',
                count: 0, timeLeft: Infinity, hp: 0, maxHp: 0, attacks: 0, details: [] };
            groups.set(key, g);
        }
        g.count++;
        g.timeLeft = Math.min(g.timeLeft, Number(sm.timeLeft) || 0);
        g.hp += Math.max(0, Number(sm.hp) || 0);
        g.maxHp += Math.max(0, Number(sm.maxHp) || 0);
        if (sm.attacksLeft != null) g.attacks += Math.max(0, Number(sm.attacksLeft) || 0);
        g.details.push(`${sm.icon || '🪆'} ${sm.name || 'Boneco'}: ${Math.ceil((Number(sm.timeLeft) || 0) / 1000)}s${sm.maxHp ? ` · ${Math.ceil(sm.hp)}/${sm.maxHp} HP` : ''}`);
    }

    const rows = [...groups.values()].map(g => {
        const hpPct = g.maxHp ? Math.max(0, Math.min(100, (g.hp / g.maxHp) * 100)) : 0;
        const bits = [SUMMON_MODE[g.mode] || g.mode, `${Math.ceil(g.timeLeft / 1000)}s`];
        if (g.maxHp) bits.push(`${Math.ceil(g.hp)}/${g.maxHp} HP`);
        if (g.attacks > 0) bits.push(`${g.attacks} disparos`);
        return `<div class="summon" title="${esc(g.details.join(' · '))}">
            <span class="summon-top"><b>${g.count > 1 ? `${g.count}× ` : ''}${g.icon} ${esc(g.name)}</b><small>${esc(bits.join(' · '))}</small></span>
            ${g.maxHp ? `<span class="summon-hp"><i style="width:${hpPct}%"></i></span>` : ''}
        </div>`;
    }).join('');

    return `<div class="summons">${rows}</div>`;
}