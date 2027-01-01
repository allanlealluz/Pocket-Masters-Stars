// js/ui-hud.js — painel de cada equipe (fica fora da arena): roster, status, HP, energia, skills
import { state } from '../game/state.js';
import { energyBar, patchEnergyBar } from './ui-energy.js';
import { skillsGrid, patchSkillsGrid, patchAuxItem, auxPanel, structPanel, summonPanel } from './ui-skills.js';
import { ph, tagSpan } from './ui-util.js';
import { imgSrc, safeImageUrl } from './img.js';
import { woundPct } from './ui-wound.js';
import { secs } from './ui-util.js';
import { hudTags } from './hud-tags.js';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));

// Modelo de cada ícone do roster. O HTML inicial e a atualização no lugar usam os mesmos
// campos, então a imagem só troca de `src` quando o personagem/skin muda de verdade.
function charSlotModel(c, i, p, key, mine) {
    const limbo = !!c.limbo;
    const canSwitch = mine && !limbo && i !== p.activeIdx && c.hp > 0;
    const cooling = canSwitch && p.switchCooldown > 0;
    const wound = woundPct(c.name);
    const hpPct = Math.max(0, Math.min(100, c.maxHp > 0 ? (c.hp / c.maxHp) * 100 : 0)) * (1 - wound);
    const cls = `team-icon ${i === p.activeIdx ? 'active' : ''} ${c.hp <= 0 ? 'dead' : ''} ${limbo ? 'limbo' : ''}`;
    const clickAttrs = canSwitch
        ? { onpointerdown: `switchChar('${key}', ${i})`, oncontextmenu: `showInfo('${key}', ${i}); return false;` }
        : !mine ? { onclick: `showInfo('${key}', ${i})` } : {};   // reserva do inimigo: toque para ver quem é
    const style = limbo ? 'filter:grayscale(1) brightness(.35); cursor:not-allowed;' : cooling ? 'filter:brightness(.4); cursor:wait;' : canSwitch ? 'cursor:pointer;' : '';
    const title = `${c.name} · ${Math.ceil(c.hp)}/${c.maxHp} HP${wound ? ` · 🩸 máx -${Math.round(wound * 100)}%` : ''}${limbo ? ' · 🌑 LIMBO (fora da luta, sofre dano)' : ''}`;
    const mini = `hp-mini${wound ? ' wounded' : ''}`;
    const miniStyle = wound ? `--wound:${(wound * 100).toFixed(1)}%` : '';
    return { kind: 'char', src: imgSrc(c), cls, clickAttrs, style, title, mini, miniStyle, hpPct };
}

const attrStr = (attrs) => Object.entries(attrs).map(([k, v]) => ` ${k}="${esc(v)}"`).join('');

function charSlotHtml(m) {
    return `<span class="team-slot" data-kind="char"><img src="${esc(m.src)}" class="${esc(m.cls)}" style="${esc(m.style)}"${attrStr(m.clickAttrs)} title="${esc(m.title)}" decoding="async"><i class="${esc(m.mini)}"${m.miniStyle ? ` style="${esc(m.miniStyle)}"` : ''}><b style="width:${m.hpPct}%"></b></i></span>`;
}

function rosterHtml(p, key, mine) {
    return p.team.map((c, i) => charSlotHtml(charSlotModel(c, i, p, key, mine))).join('') + invocationSlotHtml(p);
}

// Slot da invocação completa: quadradinho à parte, com ícone/borda próprios e barra de HP.
function invocationSlotModel(inv) {
    const maxHp = Number(inv.maxHp) || 0;
    const hp = Math.max(0, Math.min(maxHp || 0, Number(inv.hp) || 0));
    const hpPct = maxHp > 0 ? (hp / maxHp) * 100 : 0;
    const secs = Math.max(0, Math.ceil((Number(inv.timeLeft) || 0) / 1000));
    const energy = inv.energyMode === 'free' ? 'LIVRE'
        : inv.energyMode === 'owner' ? 'ENERGIA DO DONO'
        : `${Math.floor(Number(inv.energy) || 0)}/${Math.floor(Number(inv.energyMax) || 100)} E`;
    const skills = (inv.skills || []).map((s, i) => {
        const left = Array.isArray(inv.usesLeft) ? inv.usesLeft[i] : null;
        if (!s.name) return '';
        return left === null || left === undefined ? s.name : `${s.name} (${left} uso${left === 1 ? '' : 's'})`;
    }).filter(Boolean).join(', ');
    const title = `${inv.name}${inv.ownerName ? ` (de ${inv.ownerName})` : ''} · ${Math.ceil(hp)}/${maxHp} HP · ${secs}s · ${energy}${skills ? ` · ${skills}` : ''}`;
    const icon = String(inv.icon || '✨');
    const glyph = icon.length > 2 ? icon.slice(0, 2) : icon;
    const img = safeImageUrl(inv.image);
    return { kind: 'inv', title, hpPct, glyph, name: inv.name || 'Invocação', src: img ? imgSrc(img) : '' };
}

function invocationSlotHtml(p) {
    const inv = p.invocation || (p.invocations && p.invocations[0]);
    if (!inv) return '';
    const m = invocationSlotModel(inv);
    const face = m.src
        ? `<img class="invoke-icon invoke-img" src="${esc(m.src)}" alt="${esc(m.name)}" decoding="async">`
        : `<span class="invoke-icon" aria-label="${esc(m.name)}">${esc(m.glyph)}</span>`;
    return `<span class="team-slot invoke-slot" data-kind="inv" title="${esc(m.title)}">
        ${face}
        <i class="hp-mini invoke-hp"><b style="width:${m.hpPct}%"></b></i>
    </span>`;
}

function setImgSrc(img, src) {
    if (img.getAttribute('src') !== src) img.setAttribute('src', src);
}

function setOrRemoveAttr(el, name, value) {
    if (value) {
        if (el.getAttribute(name) !== value) el.setAttribute(name, value);
    } else if (el.hasAttribute(name)) {
        el.removeAttribute(name);
    }
}

// Atualiza o roster sem recriar os <img>: mudar HP/atributos altera o title e a barra,
// mas mantém o mesmo nó de imagem (e o decode/HTTP cache) de cada personagem.
function patchCharSlot(slot, c, i, p, key, mine) {
    if (!slot || slot.dataset.kind !== 'char') return false;
    const m = charSlotModel(c, i, p, key, mine);
    const img = slot.querySelector('img');
    const mini = slot.querySelector('.hp-mini');
    const fill = mini && mini.querySelector('b');
    if (!img || !mini || !fill) return false;
    if (img.className !== m.cls) img.className = m.cls;
    setImgSrc(img, m.src);
    setOrRemoveAttr(img, 'style', m.style);
    setOrRemoveAttr(img, 'title', m.title);
    for (const ev of ['onpointerdown', 'oncontextmenu', 'onclick']) setOrRemoveAttr(img, ev, m.clickAttrs[ev]);
    if (mini.className !== m.mini) mini.className = m.mini;
    setOrRemoveAttr(mini, 'style', m.miniStyle);
    const width = `${m.hpPct}%`;
    if (fill.style.width !== width) fill.style.width = width;
    return true;
}

function patchInvSlot(slot, inv) {
    if (!slot || slot.dataset.kind !== 'inv') return false;
    const m = invocationSlotModel(inv);
    const face = slot.firstElementChild;
    const mini = slot.querySelector('.hp-mini');
    const fill = mini && mini.querySelector('b');
    if (!face || !mini || !fill) return false;
    setOrRemoveAttr(slot, 'title', m.title);
    if (m.src) {
        if (face.tagName !== 'IMG') return false;
        if (face.className !== 'invoke-icon invoke-img') face.className = 'invoke-icon invoke-img';
        setImgSrc(face, m.src);
        setOrRemoveAttr(face, 'alt', m.name);
    } else {
        if (face.tagName === 'IMG') return false;
        if (face.className !== 'invoke-icon') face.className = 'invoke-icon';
        setOrRemoveAttr(face, 'aria-label', m.name);
        if (face.textContent !== m.glyph) face.textContent = m.glyph;
    }
    const width = `${m.hpPct}%`;
    if (fill.style.width !== width) fill.style.width = width;
    return true;
}

function patchTop(topEl, p, key, mine, statsHtml) {
    const statsEl = topEl.querySelector('.hud-stats');
    if (statsEl && statsEl._h !== statsHtml) {
        statsEl.innerHTML = statsHtml;
        statsEl._h = statsHtml;
    }
    const box = topEl.querySelector('.team-roster');
    if (!box) return;
    const inv = p.invocation || (p.invocations && p.invocations[0]);
    let ok = box.children.length === p.team.length + (inv ? 1 : 0);
    for (let i = 0; ok && i < p.team.length; i++) {
        ok = patchCharSlot(box.children[i], p.team[i], i, p, key, mine);
    }
    if (ok && inv) ok = patchInvSlot(box.children[p.team.length], inv);
    if (!ok) box.innerHTML = rosterHtml(p, key, mine);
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
        [st.frostbite > 0, '#74b9ff', `❄️GEL${cd('frostbite')}`, 'Gelo: reduz a ESQ do time'],
        [st.incuravel > 0, '#b2bec3', `🚫INCUR${cd('incuravel')}`, 'Incurável: não pode receber cura'],
        [st.blind > 0, '#fd79a8', `🙈CEGO${cd('blind')}`, 'Cegueira: o time erra 50% dos golpes'],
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
        [c.limbo, '#a29bfe', `🌑LIMBO${cd('limbo')}`, 'Limbo: fora da luta e sofrendo dano'],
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

// Seções do HUD na ordem em que aparecem. Cada uma é reconciliada só quando muda;
// barra de vida, energia e skills são atualizadas no lugar (sem recriar o DOM).
const HUD_PARTS = ['top', 'syn', 'name', 'hp', 'ward', 'energy', 'skills', 'aux', 'struct', 'summon'];

function htmlNodes(html) {
    if (!html) return [];
    const box = document.createElement('div');
    box.innerHTML = html;
    return Array.from(box.children);
}

function nextPartNode(el, h, fromIdx) {
    for (let j = fromIdx + 1; j < HUD_PARTS.length; j++) {
        const n = h.nodes[HUD_PARTS[j]]?.[0];
        if (n && n.parentNode === el) return n;
    }
    return null;
}

function replacePart(el, h, part, html) {
    const idx = HUD_PARTS.indexOf(part);
    const old = h.nodes[part] || [];
    const oldRef = old.find(n => n.parentNode === el) || null;
    const ref = oldRef || nextPartNode(el, h, idx);
    const fresh = htmlNodes(html);
    for (const n of fresh) el.insertBefore(n, ref && ref.parentNode === el ? ref : null);
    for (const n of old) if (n.parentNode === el) el.removeChild(n);
    h.nodes[part] = fresh;
    h.html[part] = html;
}

function hpSectionHtml(p, c) {
    const wound = woundPct(c.name);
    const hpPct = Math.max(0, (c.hp / c.maxHp) * 100) * (1 - wound);
    const woundTitle = wound ? ` title="🩸 Ferida: vida máxima -${Math.round(wound * 100)}% (trecho hachurado cortado)"` : '';
    return `<div class="hp-track${wound ? ' wounded' : ''}"${woundTitle}>
            <div class="hp-fill ${c.isToxic ? 'toxic-bar' : ''}" style="width:${hpPct}%; ${c.isToxic ? ph(2000) : ''}"></div>
            ${wound ? `<div class="hp-wound" style="left:${(1 - wound) * 100}%"></div>` : ''}
            <span>${Math.ceil(c.hp)} / ${c.maxHp}</span>
        </div>`;
}

function patchHpTrack(root, c) {
    if (!root) return;
    const refsOk = root._hpRefs && root._hpRefs.fill?.parentNode && root.contains(root._hpRefs.fill);
    if (!refsOk) {
        root._hpRefs = {
            fill: root.querySelector('.hp-fill'),
            val: root.querySelector('span'),
            wound: root.querySelector('.hp-wound')
        };
    }
    const r = root._hpRefs;
    if (!r.fill) return;
    const wound = woundPct(c.name);
    const hpPct = Math.max(0, (c.hp / c.maxHp) * 100) * (1 - wound);
    const trackCls = `hp-track${wound ? ' wounded' : ''}`;
    if (root.className !== trackCls) root.className = trackCls;
    if (wound) {
        const title = `🩸 Ferida: vida máxima -${Math.round(wound * 100)}% (trecho hachurado cortado)`;
        if (root.title !== title) root.title = title;
    } else if (root.hasAttribute('title')) {
        root.removeAttribute('title');
    }
    const fillCls = c.isToxic ? 'hp-fill toxic-bar' : 'hp-fill';
    if (r.fill.className !== fillCls) {
        r.fill.className = fillCls;
        if (c.isToxic) r.fill.style.setProperty('--ph', `-${((Date.now() % 2000) / 1000).toFixed(3)}s`);
    }
    const width = `${hpPct}%`;
    if (r.fill.style.width !== width) r.fill.style.width = width;
    if (wound > 0) {
        if (!r.wound || !root.contains(r.wound)) {
            r.wound = document.createElement('div');
            r.wound.className = 'hp-wound';
            root.insertBefore(r.wound, r.val || null);
        }
        const left = `${(1 - wound) * 100}%`;
        if (r.wound.style.left !== left) r.wound.style.left = left;
    } else if (r.wound) {
        r.wound.remove();
        r.wound = null;
    }
    const txt = `${Math.ceil(c.hp)} / ${c.maxHp}`;
    if (r.val && r.val.textContent !== txt) r.val.textContent = txt;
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

    const statsHtml = `<span>⚔️ <b>${Math.round((c.atk + (p.buffs.atk || 0)) * (p.mult?.atk ?? 1))}</b></span> <span>🎯 <b>${Math.round((c.crit + (p.buffs.crit || 0)) * (p.mult?.crit ?? 1))}</b></span> <span>💨 <b>${Math.round((c.eva + (p.buffs.eva || 0)) * (p.mult?.eva ?? 1))}</b></span>`;
    const parts = {
        top: `<div class="hud-top"><div class="team-roster">${rosterHtml(p, key, mine)}</div> <div class="hud-stats">${statsHtml}</div></div>`,
        syn: synHtml,
        name: `<div class="hud-name"><b>${c.name}</b><button class="info-btn" onclick="showInfo('${key}', ${p.activeIdx})" title="Ver detalhes">ℹ️</button>${p.phases?.length ? '<span class="tag boss">👹 CHEFE</span>' : ''}${phaseTags(p)}${tags}${statusTags(p, c)}</div>`,
        hp: hpSectionHtml(p, c),
        ward: wardPanel(p),
        aux: auxPanel(p, key, mine),
        summon: summonPanel(p)
    };

    let h = el._hud;
    // Se o HUD ainda não foi montado (ou algo externo mexeu no elemento), cria a estrutura uma vez.
    if (!h || h.nodes?.top?.[0]?.parentNode !== el) {
        const full = {
            ...parts,
            energy: energyBar(p, c),
            skills: mine ? skillsGrid(p, c, key) : '',
            struct: structPanel(p)
        };
        el.textContent = '';
        h = el._hud = { nodes: {}, html: {} };
        for (const part of HUD_PARTS) {
            const nodes = htmlNodes(full[part]);
            for (const n of nodes) el.appendChild(n);
            h.nodes[part] = nodes;
            h.html[part] = full[part];
        }
        // Inicializa os caches das partes atualizadas no lugar (sem esperar o próximo quadro).
        const en0 = h.nodes.energy?.[0];
        if (en0) patchEnergyBar(en0, p, c);
        const sk0 = h.nodes.skills?.[0];
        if (sk0 && mine) patchSkillsGrid(sk0, p, c, key);
        const aux0 = h.nodes.aux?.[0];
        if (aux0 && p.aux) patchAuxItem(aux0, p.aux, { mine, key });
        const structList = p.structs?.length ? p.structs : (p.struct ? [p.struct] : []);
        if (structList.length) structList.forEach((s, i) => patchAuxItem(h.nodes.struct[i], s, { isStruct: true }));
        return;
    }

    for (let idx = 0; idx < HUD_PARTS.length; idx++) {
        const part = HUD_PARTS[idx];
        if (part === 'top') {
            const topEl = h.nodes.top?.[0];
            if (!topEl || topEl.parentNode !== el) {
                replacePart(el, h, 'top', parts.top);
            } else if (parts.top !== h.html.top) {
                patchTop(topEl, p, key, mine, statsHtml);
                h.html.top = parts.top;
            }
            continue;
        }
        if (part === 'hp') {
            let hpEl = h.nodes.hp?.[0];
            if (!hpEl || hpEl.parentNode !== el) {
                replacePart(el, h, 'hp', parts.hp);
                h.html.hp = parts.hp;
            } else {
                patchHpTrack(hpEl, c);
            }
            continue;
        }
        if (part === 'energy') {
            let enEl = h.nodes.energy?.[0];
            if (!enEl || enEl.parentNode !== el) {
                replacePart(el, h, 'energy', energyBar(p, c));
                enEl = h.nodes.energy?.[0];
            }
            if (enEl) patchEnergyBar(enEl, p, c);
            continue;
        }
        if (part === 'skills') {
            let skEl = h.nodes.skills?.[0];
            if (!mine) {
                if (skEl && skEl.parentNode === el) replacePart(el, h, 'skills', '');
                continue;
            }
            if (!skEl || skEl.parentNode !== el || !patchSkillsGrid(skEl, p, c, key)) {
                replacePart(el, h, 'skills', skillsGrid(p, c, key));
                skEl = h.nodes.skills?.[0];
                if (skEl) patchSkillsGrid(skEl, p, c, key);
            }
            continue;
        }
        if (part === 'aux') {
            const root = h.nodes.aux?.[0];
            if (!p.aux) {
                if (root && root.parentNode === el) replacePart(el, h, 'aux', '');
                continue;
            }
            if (!root || root.parentNode !== el) {
                replacePart(el, h, 'aux', auxPanel(p, key, mine));
                continue;
            }
            patchAuxItem(root, p.aux, { mine, key });
            continue;
        }
        if (part === 'struct') {
            const list = p.structs?.length ? p.structs : (p.struct ? [p.struct] : []);
            const roots = h.nodes.struct || [];
            if (!list.length) {
                if (roots.some(n => n.parentNode === el)) replacePart(el, h, 'struct', '');
                continue;
            }
            if (roots.length !== list.length || roots.some(n => n.parentNode !== el)) {
                replacePart(el, h, 'struct', structPanel(p));
                continue;
            }
            list.forEach((s, i) => patchAuxItem(roots[i], s, { isStruct: true }));
            continue;
        }
        if (parts[part] !== h.html[part]) replacePart(el, h, part, parts[part]);
    }
}