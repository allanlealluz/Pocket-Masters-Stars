// js/ui/ui-juice.js — efeitos visuais da batalha (arcade), 100% derivados do snapshot.
// O host e o convidado recebem os mesmos `cues`, `logs` e deltas de HP, então os dois veem o mesmo feedback.
// Nada aqui altera regras: não mexe em dano, RNG, progressão, recompensas nem no estado do motor.

import { state } from '../game/state.js';

const FX_KEY = 'pocketBattleFx';
const LAYER_ID = 'juice-layer';
const COMBO_MS = 2400;

let initialized = false;
let cursor = -1;                 // último id de cue já processado
let seq = 0;                     // só varia a geometria das partículas (não é RNG do jogo)
let reduced = false;
const mem = {};                  // hp/lutador anterior por lado
const critAt = {};               // quando cada lado levou um crítico (para casar com o número de dano)
const combos = {};               // contador por jogador

const TONE_COLOR = {
    dmg: '#ff6b6b', heal: '#55efc4', buff: '#f6b93b', debuff: '#c58cff', info: '#00d2d3'
};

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
    if (pref === 'full') return false;              // escolha explícita do jogador vence a preferência do sistema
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
    applyFxMode();
    const btn = document.getElementById('fx-link');
    if (!btn || btn._juiceBound) return;
    btn._juiceBound = true;
    btn.addEventListener('click', () => {
        try { localStorage.setItem(FX_KEY, reduced ? 'full' : 'reduced'); } catch {}
        applyFxMode();
        if (reduced) clearEffects();
    });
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

function pointOf(role) {
    const stage = document.getElementById('stage');
    const f = fighterOf(role);
    if (!stage) return { x: 0, y: 0 };
    const s = stage.getBoundingClientRect();
    const r = f?.getBoundingClientRect();
    if (r && r.width) return { x: r.left - s.left + r.width / 2, y: r.top - s.top + r.height * .45 };
    // jsdom / antes do layout: posição aproximada só para não quebrar
    return { x: s.width * (role === 'me' ? .25 : .75), y: s.height * .55 };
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

function pop(role, text, cls, ms = 950) {
    const p = pointOf(role);
    const el = spawn('div', `j-pop ${cls}`, posCss(p), layer(), ms);
    if (el) el.textContent = text;
    return el;
}

function flash(role, color) {
    if (reduced) return;
    const p = pointOf(role);
    spawn('div', 'j-flash', `${posCss(p)}--j-c:${color};`, layer(), 340);
}

function ring(role, color, ms = 560) {
    if (reduced) return;
    const p = pointOf(role);
    spawn('div', 'j-ring', `${posCss(p)}--j-c:${color};--j-dur:${ms}ms;`, layer(), ms + 60);
}

function sparks(role, color, count = 9) {
    if (reduced) return;
    const p = pointOf(role), L = layer();
    if (!L) return;
    for (let i = 0; i < count; i++) {
        const a = ((seq * 13 + i * 37) % 360) * Math.PI / 180;
        const d = 28 + ((seq * 7 + i * 19) % 48);
        const dx = Math.round(Math.cos(a) * d), dy = Math.round(Math.sin(a) * d);
        spawn('i', 'j-spark', `${posCss(p)}--j-c:${color};--dx:${dx}px;--dy:${dy}px;`
            + `--j-dur:${440 + (i % 4) * 70}ms;--j-s:${5 + (i % 5)}px;`, L, 800);
    }
    seq++;
}

function shake(role) { pulseClass(fighterOf(role), 'j-shake', 340); }
function hit(role) { pulseClass(fighterOf(role)?.querySelector('.f-sprite img'), 'j-hit', 300); }

function cast(role, color) {
    const img = fighterOf(role)?.querySelector('.f-sprite img');
    if (img) {
        img.style.setProperty('--j-c', color);
        pulseClass(img, 'j-cast', 460);
    }
    ring(role, color, 620);
    sparks(role, color, 11);
}

function enter(role) {
    const f = fighterOf(role);
    if (!f) return;
    f.classList.remove('j-faint');
    pulseClass(f, 'j-enter', 520);
}

function faint(role) {
    const f = fighterOf(role);
    if (!f) return;
    f.classList.add('j-faint');
    sparks(role, '#ff1744', 18);
    flash(role, '#ff5e57');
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
        const role = c.key === meKey ? 'me' : 'foe';
        const text = String(c.text || '');

        if (c.kind === 'banner') { cast(role, TONE_COLOR[c.tone] || TONE_COLOR.dmg); continue; }

        if (/CRÍTICO/.test(text)) {
            critAt[role] = Date.now();
            pop(role, '💥 CRÍTICO!', 'j-status j-crit-label', 900);
            flash(role, '#ffd32a');
            sparks(role, '#ffd32a', 14);
            shake(role);
        } else if (/RENASCEU|RENASCIMENTO/.test(text)) {
            pop(role, '🔥 RENASCEU!', 'j-status j-heal', 1100);
            ring(role, '#f1c40f', 800);
            sparks(role, '#f1c40f', 18);
            enter(role);
        } else if (/CONTRA-ATACOU|REFLEXO|REFLEXÃO|DEVOLVEU/.test(text)) {
            pop(role, '⚔️ CONTRA-ATAQUE!', 'j-status', 1000);
            ring(role, '#ff9f43');
            sparks(role, '#ff9f43', 12);
        } else if (/ESQUIVOU|INTANGÍVEL/.test(text)) {
            pop(role, text, 'j-status', 800);
            sparks(role, '#a29bfe', 7);
        } else if (/BLOQUEOU|ESCudo|ESCUDO|GUARDA|MURALHA|PROTETOR|ABSORVEU/i.test(text)) {
            ring(role, '#74b9ff');
            pulseClass(fighterOf(role), 'j-shake', 200);
        } else if (/INFECTADO|VENENO|TOXIC/i.test(text)) {
            pop(role, '🦠 VENENO', 'j-status', 800);
            sparks(role, '#2ecc71', 8);
        } else if (/CHAMAS|PEGANDO FOGO/i.test(text)) {
            sparks(role, '#ff6b35', 10);
        } else if (/CHOQUE|CONGELADA|ATORDOADO|MALDIÇÃO|VULNERÁVEL|FRAQUEZA|CONTROLE|FERIDA/i.test(text)) {
            ring(role, '#a29bfe', 420);
            sparks(role, '#a29bfe', 6);
        } else if (/CARGA MÁXIMA|TRANSFORMA|INVOCADO|ATIVADO|BARRA QUEBRADA/.test(text)) {
            ring(role, '#f1c40f', 700);
            sparks(role, '#f1c40f', 13);
        }
    }
}

// ----------- deltas de HP: dano, cura, morte, troca e combo ----------

function sideEffects(role, key, otherKey) {
    const p = state[key];
    const c = p?.team?.[p.activeIdx];
    if (!c) return;
    const teamHp = (p.team || []).map(x => x.hp || 0);
    const m = mem[key] || (mem[key] = { idx: p.activeIdx, hp: c.hp, team: teamHp });
    if (m.idx !== p.activeIdx) {                 // troca: não é dano/cura
        m.idx = p.activeIdx; m.hp = c.hp; m.team = teamHp;
        enter(role);
        return;
    }
    const d = c.hp - m.hp;
    if (d <= -1) {
        const crit = Date.now() - (critAt[role] || 0) < 700;
        pop(role, `-${Math.ceil(-d)}`, crit ? 'j-crit' : 'j-dmg');
        if (crit) critAt[role] = 0;
        hit(role); shake(role);
        flash(role, crit ? '#ffd32a' : '#ff5e57');
        sparks(role, crit ? '#ffcc00' : '#ff6b6b', crit ? 16 : 9);
        addCombo(otherKey, role === 'me' ? 'foe' : 'me');
    } else if (d >= 1) {
        pop(role, `+${Math.floor(d)}`, 'j-heal');
        ring(role, '#55efc4', 500);
        sparks(role, '#55efc4', 8);
    }
    if (c.hp <= 0 && m.hp > 0) faint(role);
    m.hp = c.hp; m.team = teamHp;
}

// ---------- API ----------

export function clearEffects() {
    const stage = document.getElementById('stage');
    stage?.querySelectorAll('.j-pop,.j-flash,.j-ring,.j-spark,.j-combo').forEach(el => el.remove());
    for (const key of Object.keys(combos)) { combos[key].el = null; combos[key].n = 0; }
}

export function resetJuice() {
    initFxToggle();
    cursor = Math.max(-1, ...(state.cues || []).map(c => Number(c.id) || 0));
    seq = 0;
    for (const k of Object.keys(mem)) delete mem[k];
    for (const k of Object.keys(critAt)) delete critAt[k];
    for (const k of Object.keys(combos)) delete combos[k];
    clearEffects();
    document.querySelectorAll('#stage .fighter').forEach(f => f.classList.remove('j-faint', 'j-enter', 'j-shake'));
    document.querySelectorAll('#stage .f-sprite img').forEach(i => i.classList.remove('j-hit', 'j-cast'));
    initialized = true;
}

export function renderJuice(meKey, foeKey) {
    initFxToggle();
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
        for (let i = 0; i < 28; i++) {
            spawn('i', 'j-spark', `--j-x:${10 + (i * 37) % 80}%;--j-y:${20 + (i * 23) % 60}%;`
                + `--j-c:${i % 3 === 0 ? '#fff' : color};--dx:${(i * 17) % 80 - 40}px;`
                + `--dy:-${(i * 29) % 70 + 20}px;--j-dur:${700 + (i % 5) * 120}ms;--j-s:${5 + i % 6}px;`, box, 1500);
        }
    }
    const title = container.querySelector('h1');
    if (title) pulseClass(title, 'j-win-glow', 1500);
    setTimeout(() => box.remove(), 1700);
}
