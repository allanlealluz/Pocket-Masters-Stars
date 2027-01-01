// js/ui-stage.js — a ARENA: dois lutadores de pé, de frente um para o outro.
// O DOM é criado uma vez e só atualizado (assim as animações não reiniciam a cada frame).
import { state } from '../game/state.js';
import { imgSrc } from './img.js';
import { typeMult, typesOf } from '../engine/types.js';
import { woundPct } from './ui-wound.js';
import { esc, secs } from './ui-util.js';
import { isBossFighter } from '../core/balance.js';

const mem = {};   // memória por lado: quem estava em campo, HP e energia no frame anterior
const STATUS_CLS = ['stunned', 'shield', 'haste', 'focus', 'efficiency', 'cursed', 'guard', 'critResist', 'vulnerable', 'counter', 'intangible', 'bulwark', 'protector', 'protectorInverse', 'flames', 'immortal', 'toxic', 'blind'];
// selos fixos embaixo do nome: o que está ativo AGORA naquele lado
// A cor/ícone segue o HUD: 🔁INVERSO roxo, 🔌SHOCK azul, 🦠TOXIC verde e um único 📉WEAK.
const BADGES = [
    ['counter', '⚔️ CONTRA-ATAQUE', 'good', 'Devolve parte do dano recebido'], ['shield', '🔰 ESCUDO', 'good', 'Bloqueia o próximo golpe'],
    ['guard', '🛡️ GUARDA', 'good', 'Reduz o dano recebido'], ['critResist', '🛡️ RESIST. CRÍTICO', 'good', 'Corta só o dano de crítico'],
    ['haste', '⚡ PRESSA', 'good', 'Energia da equipe regenera mais rápido'], ['regen', '🌿 REGEN', 'good', 'Cura a equipe com o tempo'],
    ['intangible', '👻 INTANGÍVEL', 'good', 'Golpes e efeitos passam direto'], ['bulwark', '🧱 MURALHA', 'good', 'Acumula cargas ao levar golpes'],
    ['protector', '🛡️ PROTETOR', 'good', 'Desvia parte do dano da equipe'],
    ['protectorInverse', '🔁 INVERSO', 'inv', 'Devolve parte do dano ao oponente'],
    ['focus', '🎯 FOCO', 'good', 'Acertos garantidos'], ['efficiency', '⚡ EFICIÊNCIA', 'good', 'Habilidades custam menos energia'],
    ['stunned', '⛔ ATORDOADO', 'bad', 'Não usa habilidades'], ['cursed', '☠️ MALDIÇÃO', 'bad', 'Recupera energia pela metade'],
    ['vulnerable', '💔 VULNERÁVEL', 'bad', 'Recebe mais dano'], ['weak', '📉 WEAK', 'weak', 'Causa menos dano'], ['frostbite', '❄️ GELO', 'bad', 'Reduz a ESQ do time'], ['incuravel', '🚫 INCURÁVEL', 'bad', 'Não pode receber cura'],
    ['blind', '🙈 CEGUEIRA', 'bad', 'Acerto do time reduzido em 50%'],
    ['bleed', '🩸 SANGRAMENTO', 'bad', 'Leva dano nos pulsos e pelo dano que causa'],
    ['revive', '🔥 RENASCIMENTO', 'good', 'Volta uma vez ao cair'], ['immortal', '✨ IMORTAL', 'good', 'Não cai abaixo de 1 HP uma vez'],
    ['controle', '😵 CONTROLE MENTAL', 'bad', 'Ataca a própria equipe'],
    ['shock', '🔌 SHOCK', 'shock', 'Dano em quem recebe e barra de energia travada para o time'],
    ['buffBlock', '🚫 SEM BUFFS', 'bad', 'Não pode receber buffs'], ['switchBlock', '⛓️ SEM TROCA', 'bad', 'Não pode trocar de lutador'],
    ['flames', '🔥 CHAMAS', 'bad', 'Dano por segundo e sem cura']
];

// Selos do palco. `status.timers` traz os ms restantes de cada efeito (view-state.js),
// então "✨ IMORTAL 6s", "⚡ PRESSA 4s", "🛡️ GUARDA 3s"... contam junto com a luta.
export function badgeHtml(st = {}, c = {}) {
    const tm = st.timers || {};
    const tail = (k) => { const s = secs(tm[k]); return s ? ` <b class="cd">${s}s</b>` : ''; };
    const chip = (cls, txt, tip) => `<span class="${cls}"${tip ? ` title="${esc(tip)}"` : ''}>${txt}</span>`;
    const chips = BADGES.filter(([k]) => st[k] && st[k] !== 0).map(([k, txt, tone, tip]) => {
        if (k === 'bulwark') {
            const b = st.bulwark || {};
            const extra = b.reduce ? ` -${Math.round(b.reduce)}%` : '';
            return chip(tone, `🧱 MURALHA ${b.stacks ?? 0}/${b.max ?? 0}${extra}${tail(k)}`, tip);
        }
        if (k === 'protector') return chip(tone, `🛡️ PROTETOR ${Math.round((st.protector?.share ?? 0) * 100)}%${tail(k)}`, tip);
        if (k === 'protectorInverse') return chip(tone, `🔁 REFLEXÃO${tail(k)}`, tip);
        if (k === 'controle') {
            const label = st.controle === 'pending' ? '😵 CONTROLE' : '😵 CONTROLE MENTAL';
            return chip(tone, `${label}${tail(k)}`, tip);
        }
        return chip(tone, `${txt}${tail(k)}`, tip);
    });
    // Buffs de atributo (statfixo/stat_pct) também são selos da plaquinha, com tempo restante.
    for (const [k, ico, label] of [['atk', '⚔️', 'ATAQUE'], ['crit', '🎯', 'CRIT'], ['eva', '💨', 'EVASÃO']]) {
        const b = st.statBuffs?.[k];
        if (!b || (!b.flat && !b.pct)) continue;
        const bits = [];
        if (b.flat) bits.push(`${b.flat > 0 ? '+' : ''}${b.flat}`);
        if (b.pct) bits.push(`${b.pct > 0 ? '+' : ''}${b.pct}%`);
        const s = secs(b.left || 0);
        chips.push(chip(b.flat + b.pct >= 0 ? 'good' : 'bad',
            `${ico} ${label} ${bits.join(' ')}${s ? ` <b class="cd">${s}s</b>` : ''}`, 'Bônus temporário de atributo'));
    }
    if (c.isToxic) chips.push(chip('toxic', `🦠TOXIC${c.toxic?.ticks ? ` ${c.toxic.ticks}` : ''}`,
        c.toxic ? `Veneno: ${c.toxic.dmg} de dano por segundo, ${c.toxic.ticks} pulso(s) restante(s)` : 'Envenenado'));
    if (st.channel) chips.push(chip('chan', '🟣 CANALIZANDO', 'Carregando habilidade'));
    return chips.join('');
}

const play = (el, frames, ms, fill) =>
    el.animate(frames, { duration: ms, easing: 'ease-out', fill: fill || 'none' });

function build(stage) {
    const fighter = (role) => `
        <div class="fighter ${role}">
            <div class="f-plate">
                <div class="f-match"></div>
                <div class="f-name"><span></span><small></small></div>
                <div class="f-hp"><i></i></div>
                <div class="f-badges"></div>
            </div>
            <div class="f-cues"></div>
            <div class="f-sprite"><img alt="" decoding="async" fetchpriority="high"></div>
            <div class="f-shadow"></div>
            <div class="f-summon"></div>
        </div>`;
    stage.insertAdjacentHTML('afterbegin', `<div class="stage-bg"></div><div class="stage-vs">VS</div>${fighter('foe')}${fighter('me')}`);
    stage.dataset.ready = '1';
    stage._fighterRefs = null;
    for (const k of Object.keys(mem)) delete mem[k];   // DOM novo: memória de cache recomeça
}

// Números, shake, explosões e combos agora moram em ui-juice.js (um único lugar para host e convidado).

// Elementos fixos do lutador: buscados uma vez por partida, não a cada quadro.
function fighterRefs(stage, role) {
    if (!stage._fighterRefs) stage._fighterRefs = {};
    let r = stage._fighterRefs[role];
    if (r && r.f.isConnected) return r;
    const f = stage.querySelector(`.fighter.${role}`);
    if (!f) return null;
    r = stage._fighterRefs[role] = {
        f, sprite: f.querySelector('.f-sprite'), img: f.querySelector('img'),
        match: f.querySelector('.f-match'), name: f.querySelector('.f-name span'),
        hpNum: f.querySelector('.f-name small'), track: f.querySelector('.f-hp'),
        bar: f.querySelector('.f-hp i'), badges: f.querySelector('.f-badges'),
        summon: f.querySelector('.f-summon')
    };
    return r;
}

function updateFighter(stage, role, key, otherKey) {
    const p = state[key];
    const c = p.team[p.activeIdx];
    if (!c) return;
    const r = fighterRefs(stage, role);
    if (!r) return;
    const { f, sprite, img } = r;
    // Chefes (Boss Hunt e boss fights da Crônica) têm sprite maior que um lutador comum.
    const bossSig = isBossFighter(c) ? '1' : '0';
    const dir = role === 'me' ? -1 : 1;              // para que lado o lutador "sai" da arena
    const m = mem[role] || (mem[role] = { name: null });

    // ----- SELO DE TIPO: usa o MESMO multiplicador do log ("Efetivo", "Pouco efetivo") -----
    // 👍 = causo mais dano nele | 👍👍 = super efetivo (×2 ou mais)
    // 👎 = causo menos dano     | 👎👎 = muito menos (×0,5 ou menos) | nada = neutro (×1)
    const o = state[otherKey];
    const oc = o?.team?.[o.activeIdx];
    let kind = '', n = 0;
    if (oc) {
        const mult = typeMult(typesOf(c), typesOf(oc));
        if (mult > 1) { kind = 'good'; n = mult >= 2 ? 2 : 1; }
        else if (mult < 1) { kind = 'bad'; n = mult <= 0.5 ? 2 : 1; }
    }
    const sig = `${kind}${n}`;
    if (m.match !== sig) {
        m.match = sig;
        const badge = r.match;
        badge.className = `f-match ${kind}`;
        badge.textContent = (kind === 'good' ? '👍' : '👎').repeat(n);
        badge.title = kind === 'good' ? (n > 1 ? 'Super efetivo contra o oponente' : 'Vantagem de tipo') : kind === 'bad' ? (n > 1 ? 'Muito pouco efetivo contra o oponente' : 'Desvantagem de tipo') : '';
        // com dois joinhas o círculo vira uma pílula
        badge.style.width = n > 1 ? 'auto' : '';
        badge.style.padding = n > 1 ? '0 6px' : '';
        badge.style.borderRadius = n > 1 ? '13px' : '';
    }

    // ----- TROCA DE LUTADOR: o antigo sai, o novo entra -----
    if (m.name !== c.name) {
        const first = m.name === null;
        m.name = c.name; m.hp = c.hp;
        r.name.textContent = c.name;
        const enter = () => {
            img.src = imgSrc(c);                      // sem imagem (ou imagem que já falhou) = boneco em branco
            play(sprite, [
                { transform: `translateX(${-dir * 70}px) scale(.8)`, opacity: 0 },
                { transform: 'none', opacity: 1 }
            ], 380);
        };
        if (first) enter();
        else {
            const out = play(sprite, [
                { transform: 'none', opacity: 1 },
                { transform: `translateX(${dir * 70}px) scale(.8)`, opacity: 0 }
            ], 220, 'forwards');
            out.onfinish = () => { out.cancel(); enter(); };
        }
    }

    // ----- PLACA (nome + HP) -----
    // A barra representa o máximo ORIGINAL: o trecho hachurado é a vida máxima cortada pela ferida.
    // Os números continuam sendo os reais (hp/maxHp já ferido); só o desenho muda.
    const wound = woundPct(c.name);
    const pct = Math.max(0, c.hp / (c.maxHp || 1));
    const hpTxt = `${Math.ceil(c.hp)}/${c.maxHp}`;
    if (m.hpTxt !== hpTxt) { m.hpTxt = hpTxt; r.hpNum.textContent = hpTxt; }
    const barW = `${pct * (1 - wound) * 100}%`;
    if (m.barW !== barW) { m.barW = barW; r.bar.style.width = barW; }
    const low = pct <= 0.25;
    if (m.low !== low) { m.low = low; r.bar.classList.toggle('low', low); }
    const wounded = wound > 0;
    if (m.wounded !== wounded) {
        m.wounded = wounded;
        r.track.classList.toggle('wounded', wounded);
        if (!wounded) { r.track.style.removeProperty('--wound'); r.track.removeAttribute('title'); m.woundTxt = 0; }
    }
    if (wounded) {
        const wPct = `${wound * 100}%`;
        if (m.woundTxt !== wPct) {
            m.woundTxt = wPct;
            r.track.style.setProperty('--wound', wPct);
            r.track.title = `🩸 Ferida: vida máxima -${Math.round(wound * 100)}% (trecho hachurado cortado)`;
        }
    }

    // ----- REAÇÕES: ui-juice.js cuida de dano, cura, skills, impactos e combos -----
    // Aqui só guardamos o que precisa para a próxima comparação; os efeitos usam o próprio snapshot.
    m.hp = c.hp;

    // ----- AURAS DE STATUS -----
    const st = p.status || {};
    let stSig = bossSig + (c.isToxic ? 't' : '') + (st.shock ? 's' : '');
    for (const s of STATUS_CLS) stSig += st[s] ? '1' : '0';
    if (m.stSig !== stSig) {
        m.stSig = stSig;
        f.classList.toggle('is-boss', bossSig === '1');
        STATUS_CLS.forEach(s => f.classList.toggle(`st-${s}`, !!st[s]));
        f.classList.toggle('st-toxic', !!c.isToxic);
        f.classList.toggle('st-shock', !!st.shock);
    }
    const html = badgeHtml(st, c);
    const bd = r.badges;
    if (bd._h !== html) { bd.innerHTML = html; bd._h = html; }
    // Vários bonecos (ex.: drones do Aleph) aparecem como contador, não como uma fila de ícones.
    const summonList = p.summons?.length ? p.summons : (p.summon ? [p.summon] : []);
    const icons = new Map();
    for (const sm of summonList) {
        const ic = sm.icon || '🪆';
        icons.set(ic, (icons.get(ic) || 0) + 1);
    }
    const parts = [...icons].slice(0, 3).map(([ic, n]) => n > 1 ? `${ic}×${n}` : ic);
    if (icons.size > 3) parts.push(`+${icons.size - 3}`);
    const summonTxt = parts.join(' ');
    if (m.summonTxt !== summonTxt) {
        m.summonTxt = summonTxt;
        r.summon.textContent = summonTxt;
    }
}

export function renderStage(meKey, foeKey) {
    const stage = document.getElementById('stage');
    if (!stage) return;
    if (!stage.dataset.ready) build(stage);
    updateFighter(stage, 'me', meKey, foeKey);
    updateFighter(stage, 'foe', foeKey, meKey);
}