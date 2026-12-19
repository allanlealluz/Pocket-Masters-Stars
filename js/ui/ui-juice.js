// js/ui/ui-juice.js — efeitos visuais da batalha, 100% derivados do snapshot.
// O host e o convidado recebem os mesmos `cues`, `logs` e deltas de HP, então os dois veem o mesmo feedback.
// Nada aqui altera regras: não mexe em dano, RNG do jogo, progressão, recompensas nem estado do motor.
// A "aleatoriedade" abaixo é ruído visual determinístico (hash): a mesma luta sempre desenha o mesmo efeito.

import { state, ctx } from '../game/state.js';
import { playCue, playHit, playHeal, playFaint } from '../audio/audio.js';

const FX_KEY = 'pocketBattleFx';
const LAYER_ID = 'juice-layer';
const COMBO_MS = 2400;
const GOLDEN = 2.399963;                 // distribuição em espiral: menos "leque perfeito" que passos fixos

let initialized = false;
let fxToggleReady = false;
let cursor = -1;                 // último id de cue já processado
let seq = 0;                     // semente visual (não é o RNG da partida)
let reduced = false;
const mem = {};                  // hp/lutador anterior por lado
const critAt = {};               // quando cada lado levou um crítico (para casar com o número de dano)
const combos = {};               // contador por jogador
const lastFx = {};               // rate limit por lado/tipo: evita estroboscópio em golpes múltiplos

const TONE_COLOR = {
    dmg: '#ff6b6b', heal: '#55efc4', buff: '#f6b93b', debuff: '#c58cff', info: '#00d2d3'
};

// ---------- preferência do jogador ----------

function prefersReduced() {
    try {
        return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
            && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch { return false; }
}

function readPref() {
    try { return localStorage.getItem(FX_KEY); } catch { return null; }
}

function readReduced() {
    const pref = readPref();
    if (pref === 'reduced') return true;
    if (pref === 'full') return false;              // escolha explícita vence a preferência do sistema
    return prefersReduced();                        // padrão: respeita prefers-reduced-motion
}

export function isReduced() { return reduced; }

function syncToggleButton() {
    const btn = document.getElementById('fx-link');
    if (!btn) return;
    btn.textContent = reduced ? '🔇' : '✨';
    btn.title = reduced ? 'Efeitos reduzidos — toque para ativar' : 'Efeitos cheios — toque para reduzir';
    btn.setAttribute('aria-pressed', String(!reduced));
}

function applyFxMode() {
    reduced = readReduced();
    document.body?.classList.toggle('j-fx-reduced', reduced);
    document.body?.classList.toggle('j-fx-full', !reduced && readPref() === 'full');
    syncToggleButton();
}

function initFxToggle() {
    if (typeof document === 'undefined') return;
    const btn = document.getElementById('fx-link');
    if (fxToggleReady && btn?._juiceBound) return;
    applyFxMode();
    if (!btn || btn._juiceBound) return;
    btn._juiceBound = true;
    btn.addEventListener('click', () => {
        try { localStorage.setItem(FX_KEY, reduced ? 'full' : 'reduced'); } catch {}
        applyFxMode();
        if (reduced) clearEffects();
    });
    fxToggleReady = true;
}

// ---------- ruído visual determinístico ----------

function hash(n) {
    const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
    return x - Math.floor(x);
}
const h1 = (n) => hash(n * 97 + 13);
const h2 = (n) => hash(n * 57 + 71);
const h3 = (n) => hash(n * 31 + 151);
const magOf = (amount) => Math.max(0, Math.min(1, (Number(amount) || 0) / 45));

// liberar um efeito só se passou o intervalo: multi-hit vira um flourish, não um pisca-pisca
function gate(role, kind, ms) {
    const now = Date.now();
    const box = lastFx[role] || (lastFx[role] = {});
    if (now - (box[kind] || 0) < ms) return false;
    box[kind] = now;
    return true;
}

// ---------- helpers de DOM ----------

function layer() {
    const stage = document.getElementById('stage');
    if (!stage) return null;
    let el = document.getElementById(LAYER_ID);
    if (!el) {
        el = document.createElement('div');
        el.id = LAYER_ID;
        stage.appendChild(el);
    }
    return el;
}

function fighterOf(role) { return document.querySelector(`#stage .fighter.${role}`); }

function pointOf(role, jitter = 0, seed = seq) {
    const stage = document.getElementById('stage');
    const f = fighterOf(role);
    if (!stage) return { x: 0, y: 0 };
    const s = stage.getBoundingClientRect();
    const r = f?.getBoundingClientRect();
    let x, y;
    if (r && r.width) { x = r.left - s.left + r.width / 2; y = r.top - s.top + r.height * .45; }
    else { x = s.width * (role === 'me' ? .25 : .75); y = s.height * .55; }   // jsdom / sem layout
    if (jitter) {
        x += (h1(seed) - .5) * jitter;
        y += (h2(seed) - .5) * jitter;
    }
    return { x, y };
}

function spawn(tag, cls, css, parent, ms) {
    if (!parent) return null;
    const el = document.createElement(tag);
    el.className = cls;
    if (css) el.style.cssText = css;
    parent.appendChild(el);
    if (ms > 0) setTimeout(() => el.remove(), ms);
    return el;
}

function pulseClass(el, cls, ms = 500) {
    if (!el?.classList) return;
    el.classList.remove(cls);
    void el.offsetWidth;                      // força reiniciar a animação
    el.classList.add(cls);
    setTimeout(() => el.classList.remove(cls), ms);
}

function posCss(p) { return `--j-x:${Math.round(p.x)}px;--j-y:${Math.round(p.y)}px;`; }
function nextSeed() { return ++seq; }

function pop(role, text, cls, { ms = 950, mag = .5, seed = seq, rise, tilt, delay, peak } = {}) {
    const p = pointOf(role, 14, seed);
    const css = posCss(p)
        + `--j-rise:${Math.round(rise ?? (100 + h1(seed) * 80))}px;`
        + `--j-tilt:${(tilt ?? ((h2(seed) - .5) * 18)).toFixed(1)}deg;`
        + `--j-peak:${(peak ?? (1.16 + h3(seed) * .28 + mag * .1)).toFixed(2)};`
        + `--j-delay:${Math.round(delay ?? h2(seed + 5) * 45)}ms;`
        + `--j-pop-dur:${Math.round(760 + h3(seed + 9) * 320)}ms;`;
    const el = spawn('div', `j-pop ${cls}`, css, layer(), ms + 200);
    if (el) el.textContent = text;
    return el;
}

function flash(role, color, mag = .5, force = false) {
    if (reduced || (!force && !gate(role, 'flash', 190))) return;
    const seed = nextSeed();
    const p = pointOf(role, 18, seed);
    spawn('div', 'j-flash', `${posCss(p)}--j-c:${color};`
        + `--j-flash-op:${(.22 + mag * .58).toFixed(2)};--j-size:${Math.round(44 + mag * 26)}%;`, layer(), 340);
}

function ring(role, color, ms = 560, { scale, dashed = false, force = false } = {}) {
    if (reduced || (!force && !gate(role, 'ring', 170))) return;
    const seed = nextSeed();
    const p = pointOf(role, 10, seed);
    spawn('div', `j-ring${dashed ? ' j-dashed' : ''}`, `${posCss(p)}--j-c:${color};`
        + `--j-dur:${ms}ms;--j-ring-end:${(9 * (scale ?? (.85 + h2(seed) * .4))).toFixed(1)};`
        + `--j-delay:${Math.round(h1(seed) * 40)}ms;`, layer(), ms + 120);
}

function sparks(role, color, count = 8, { mag = .5, seed = nextSeed() } = {}) {
    if (reduced) return;
    const p = pointOf(role, 12, seed), L = layer();
    if (!L) return;
    const base = h1(seed) * Math.PI * 2;
    for (let i = 0; i < count; i++) {
        const a = base + (i + h2(seed + i) * .55) * GOLDEN;
        const d = (20 + mag * 26) + h3(seed + i) * 44;
        const dx = Math.round(Math.cos(a) * d), dy = Math.round(Math.sin(a) * d * .85);
        const round = h2(seed + i * 3) > .72 ? ' j-round' : '';
        spawn('i', `j-spark${round}`, `${posCss(p)}--j-c:${color};--dx:${dx}px;--dy:${dy}px;`
            + `--j-dur:${Math.round(380 + h1(seed + i) * 320)}ms;`
            + `--j-delay:${Math.round(h3(seed + i * 5) * 90)}ms;`
            + `--j-rot:${Math.round((h2(seed + i * 7) - .5) * 180)}deg;`
            + `--j-s:${(4 + h3(seed + i * 11) * 7).toFixed(1)}px;`, L, 900);
    }
}

function shake(role, mag = .5) {
    if (!gate(role, 'shake', 140)) return;
    const f = fighterOf(role);
    if (!f) return;
    f.style.setProperty('--j-amp', `${Math.round(5 + mag * 9)}px`);
    pulseClass(f, 'j-shake', 340);
}

function hit(role, mag = .5) {
    const img = fighterOf(role)?.querySelector('.f-sprite img');
    if (!img) return;
    img.style.setProperty('--j-hit-dur', `${Math.round(220 + mag * 140)}ms`);
    pulseClass(img, 'j-hit', 380);
}

function cast(role, color, text) {
    const seed = nextSeed();
    const img = fighterOf(role)?.querySelector('.f-sprite img');
    if (img) {
        img.style.setProperty('--j-c', color);
        img.style.setProperty('--j-lunge', `${Math.round(24 + h1(seed) * 28)}px`);
        img.style.setProperty('--j-cast-dur', `${Math.round(360 + h2(seed) * 180)}ms`);
        pulseClass(img, 'j-cast', 600);
    }
    ring(role, color, 520 + Math.round(h3(seed) * 180), { dashed: h2(seed) > .5, force: true });
    sparks(role, color, 6 + Math.round(h1(seed) * 7), { mag: .35, seed });
}

function enter(role) {
    const f = fighterOf(role);
    if (!f) return;
    const seed = nextSeed();
    f.classList.remove('j-faint');
    f.style.setProperty('--j-enter-dur', `${Math.round(420 + h1(seed) * 180)}ms`);
    f.style.setProperty('--j-enter-tilt', `${((h2(seed) - .5) * 8).toFixed(1)}deg`);
    pulseClass(f, 'j-enter', 640);
}

function faint(role) {
    const f = fighterOf(role);
    if (!f) return;
    const seed = nextSeed();
    f.style.setProperty('--j-fall', `${((h1(seed) - .5) * 8).toFixed(1)}deg`);
    f.classList.add('j-faint');
    sparks(role, '#ff1744', 12 + Math.round(h2(seed) * 9), { mag: .9, seed });
    flash(role, '#ff5e57', .7, true);
}

// ---------- combo ----------

function addCombo(key, role) {
    const now = Date.now();
    const c = combos[key] || (combos[key] = { n: 0, at: 0, el: null });
    if (now - c.at > COMBO_MS) { c.n = 0; c.el?.remove(); c.el = null; }
    c.n++; c.at = now;
    if (c.n < 2) return;
    const f = fighterOf(role);
    if (!f) return;
    if (!c.el || !c.el.isConnected) c.el = spawn('div', 'j-combo', '', f, 0);
    c.el.textContent = `x${c.n} COMBO!`;
    c.el.dataset.n = String(Math.min(c.n, 9));
    pulseClass(c.el, 'j-bump', 280);
}

function decayCombos(now) {
    for (const key of Object.keys(combos)) {
        const c = combos[key];
        if (c.n && now - c.at > COMBO_MS) { c.n = 0; c.el?.remove(); c.el = null; }
    }
}

// ---------- cues: fatos já presentes no snapshot ----------

function cueEffects(meKey) {
    for (const c of state.cues || []) {
        if (!(c.id > cursor)) continue;
        cursor = c.id;
        if ((state.time || 0) - (c.t || 0) > 1000) continue;
        // O host já toca os eventos estruturados; o convidado reconstrói o som pelos cues.
        if (ctx.myRole !== 'host') playCue(c);
        const role = c.key === meKey ? 'me' : 'foe';
        const text = String(c.text || '');
        const seed = nextSeed();
        const roll = h1(seed);

        if (c.kind === 'banner') { cast(role, TONE_COLOR[c.tone] || TONE_COLOR.dmg, text); continue; }

        if (/CRÍTICO/.test(text)) {
            critAt[role] = Date.now();
            pop(role, '💥 CRÍTICO!', 'j-status j-crit-label', { seed, mag: .8 });
            flash(role, '#ffd32a', .6, true);
            sparks(role, '#ffd32a', 10 + Math.round(roll * 7), { mag: .7, seed });
            shake(role, .7);
        } else if (/RENASCEU|RENASCIMENTO/.test(text)) {
            pop(role, '🔥 RENASCEU!', 'j-status j-heal', { seed, ms: 1200 });
            ring(role, '#f1c40f', 720, { scale: 1.1, force: true });
            sparks(role, '#f1c40f', 12 + Math.round(roll * 9), { mag: .8, seed });
            enter(role);
        } else if (/INVERSO|REFLEXO|REFLEXÃO/.test(text)) {
            pop(role, '🔁 REFLEXÃO', 'j-status', { seed });
            if (roll > .35) ring(role, '#8e44ad', 520, { dashed: roll > .7 });
            sparks(role, '#b07cc6', 6 + Math.round(roll * 7), { seed });
        } else if (/CONTRA-ATACOU|DEVOLVEU/.test(text)) {
            pop(role, '⚔️ CONTRA-ATAQUE!', 'j-status', { seed });
            if (roll > .35) ring(role, '#ff9f43', 520, { dashed: roll > .7 });
            sparks(role, '#ff9f43', 6 + Math.round(roll * 7), { seed });
        } else if (/ESQUIVOU|INTANGÍVEL/.test(text)) {
            pop(role, text, 'j-status', { seed, ms: 780 });
            if (roll > .5) sparks(role, '#a29bfe', 5 + Math.round(roll * 4), { seed });
        } else if (/BLOQUEOU|ESCUDO|GUARDA|MURALHA|PROTETOR|ABSORVEU/i.test(text)) {
            ring(role, '#74b9ff', 460 + Math.round(roll * 180), { dashed: roll > .6 });
            if (roll > .8) sparks(role, '#74b9ff', 5, { seed });
        } else if (/INFECTADO|VENENO|TOXIC/i.test(text)) {
            if (roll > .35) pop(role, '🦠TOXIC', 'j-status', { seed, ms: 780 });
            sparks(role, '#2ecc71', 4 + Math.round(roll * 5), { seed });
        } else if (/CHAMAS|PEGANDO FOGO/i.test(text)) {
            sparks(role, '#ff6b35', 5 + Math.round(roll * 7), { mag: .4, seed });
        } else if (/SHOCK|CHOQUE/i.test(text)) {
            if (roll > .4) ring(role, '#3dc6ff', 380 + Math.round(roll * 160), { dashed: roll > .75 });
            sparks(role, '#3dc6ff', 4 + Math.round(roll * 4), { seed });
        } else if (/CONGELADA|ATORDOADO|MALDIÇÃO|VULNERÁVEL|FRAQUEZA|WEAK|CONTROLE|FERIDA/i.test(text)) {
            if (roll > .4) ring(role, '#a29bfe', 380 + Math.round(roll * 160), { dashed: roll > .75 });
            sparks(role, '#a29bfe', 4 + Math.round(roll * 4), { seed });
        } else if (/CARGA MÁXIMA|TRANSFORMA|INVOCADO|ATIVADO|BARRA QUEBRADA/.test(text)) {
            ring(role, '#f1c40f', 600 + Math.round(roll * 200), { scale: .9 + roll * .4, force: true });
            sparks(role, '#f1c40f', 7 + Math.round(roll * 9), { mag: .55, seed });
        }
    }
}

// ----------- deltas de HP: dano, cura, morte, troca e combo ----------

function sideEffects(role, key, otherKey) {
    const p = state[key];
    const c = p?.team?.[p.activeIdx];
    if (!c) return;
    const m = mem[key] || (mem[key] = { idx: p.activeIdx, hp: c.hp });
    if (m.idx !== p.activeIdx) {                 // troca: não é dano/cura
        m.idx = p.activeIdx; m.hp = c.hp;
        enter(role);
        return;
    }
    const d = c.hp - m.hp;
    if (d <= -1) {
        const amount = Math.ceil(-d), mag = magOf(amount);
        const crit = Date.now() - (critAt[role] || 0) < 700;
        const seed = nextSeed();
        pop(role, `-${amount}`, crit ? 'j-crit' : 'j-dmg', { seed, mag });
        if (crit) critAt[role] = 0;
        hit(role, mag);
        if (ctx.myRole !== 'host') playHit({ crit, mag });
        if (amount >= 4 || crit) shake(role, mag);
        if (amount >= 8 || crit) flash(role, crit ? '#ffd32a' : '#ff5e57', mag);
        sparks(role, crit ? '#ffcc00' : '#ff6b6b',
            3 + Math.round(mag * 11) + (crit ? 6 : 0), { mag, seed });
        if (amount >= 3 || crit) addCombo(otherKey, role === 'me' ? 'foe' : 'me');
    } else if (d >= 1) {
        const amount = Math.floor(d), mag = magOf(amount);
        const seed = nextSeed();
        pop(role, `+${amount}`, 'j-heal', { seed, mag });
        if (ctx.myRole !== 'host') playHeal(amount);
        ring(role, '#55efc4', 400 + Math.round(h1(seed) * 180));
        sparks(role, '#55efc4', 4 + Math.round(mag * 7), { mag, seed });
    }
    if (c.hp <= 0 && m.hp > 0) {
        faint(role);
        if (ctx.myRole !== 'host') playFaint();
    }
    m.hp = c.hp;
}

// ---------- API ----------

export function clearEffects() {
    const stage = document.getElementById('stage');
    stage?.querySelectorAll('.j-pop,.j-flash,.j-ring,.j-spark,.j-combo').forEach(el => el.remove());
    for (const key of Object.keys(combos)) { combos[key].el = null; combos[key].n = 0; }
    for (const key of Object.keys(lastFx)) delete lastFx[key];
}

export function resetJuice() {
    initFxToggle();
    applyFxMode();               // reaplica a preferência atual de efeitos (pode ter mudado no teste/outra aba)
    cursor = Math.max(-1, ...(state.cues || []).map(c => Number(c.id) || 0));
    seq = 0;
    for (const k of Object.keys(mem)) delete mem[k];
    for (const k of Object.keys(critAt)) delete critAt[k];
    for (const k of Object.keys(combos)) delete combos[k];
    clearEffects();
    document.querySelectorAll('#stage .fighter').forEach(f => {
        f.classList.remove('j-faint', 'j-enter', 'j-shake');
        ['--j-amp', '--j-enter-dur', '--j-enter-tilt', '--j-fall'].forEach(p => f.style.removeProperty(p));
    });
    document.querySelectorAll('#stage .f-sprite img').forEach(i => {
        i.classList.remove('j-hit', 'j-cast');
        ['--j-c', '--j-lunge', '--j-cast-dur', '--j-hit-dur'].forEach(p => i.style.removeProperty(p));
    });
    initialized = true;
}

export function renderJuice(meKey, foeKey) {
    if (!fxToggleReady) initFxToggle();
    if (!initialized) resetJuice();
    if (!document.getElementById('stage')) return;
    cueEffects(meKey);
    sideEffects('me', meKey, foeKey);
    sideEffects('foe', foeKey, meKey);
    decayCombos(Date.now());
}

// Chamado por showGameOver(): confete e brilho no próprio overlay de resultado.
export function victoryFlourish(container, isWinner) {
    if (!container) return;
    const box = spawn('div', 'j-win-layer', '', container, 0);
    if (!reduced) {
        const color = isWinner ? '#f1c40f' : '#ff5e57';
        const count = 22 + Math.round(h1(seq + 3) * 12);
        for (let i = 0; i < count; i++) {
            const seed = seq * 53 + i;
            const round = h2(seed) > .65 ? ' j-round' : '';
            spawn('i', `j-spark${round}`, `--j-x:${(6 + h1(seed) * 88).toFixed(1)}%;`
                + `--j-y:${(18 + h2(seed) * 62).toFixed(1)}%;`
                + `--j-c:${h3(seed) > .75 ? '#fff' : color};`
                + `--dx:${Math.round((h1(seed + 9) - .5) * 100)}px;`
                + `--dy:-${Math.round(24 + h2(seed + 9) * 90)}px;`
                + `--j-dur:${Math.round(650 + h3(seed + 9) * 700)}ms;`
                + `--j-delay:${Math.round(h1(seed + 17) * 350)}ms;`
                + `--j-rot:${Math.round((h2(seed + 17) - .5) * 320)}deg;`
                + `--j-s:${(4 + h3(seed + 17) * 8).toFixed(1)}px;`, box, 1900);
        }
        seq++;
    }
    const title = container.querySelector('h1');
    if (title) pulseClass(title, 'j-win-glow', 1500);
    setTimeout(() => box.remove(), 1900);
}
