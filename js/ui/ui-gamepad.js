// js/ui/ui-gamepad.js — suporte a controle de videogame (Gamepad API).
//
// Na batalha os botões usam as mesmas ações do teclado (triggerBattleAction): habilidades,
// troca de aliado e Artefato. Nos menus (e nas janelas de escolha/fim de jogo) o direcional
// ou o analógico esquerdo move o foco, A/✕ confirma e B/○ volta/fecha.
//
// O mapeamento fica em js/core/gamepad.js e pode ser trocado na página ⚙️ Controles.
// Controles "standard mapping" (Xbox/PlayStation) funcionam direto; modelos genéricos também
// são lidos pelo índice dos botões e, para navegar, pelo analógico esquerdo.
import {
    getGamepadConfig, newGamepadActions, gamepadDirection, connectedGamepads
} from '../core/gamepad.js';
import { triggerBattleAction } from './ui-keyboard.js';

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"]),[role="button"]';
const OVERLAY_SELECTORS = ['#info-modal', '#gameover', '.vn-overlay', '[role="dialog"]', '.tab-overlay', '.modal', '.event-modal'];

const isBrowser = typeof window !== 'undefined' && typeof document !== 'undefined';
const now = () => (typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now());

const prevButtons = new Map();      // index do gamepad -> Set de botões pressionados no quadro anterior
const navRepeat = new Map();        // index -> { dir, nextAt } para repetir o direcional ao segurar
let currentOverlay = null;
let usingGamepad = false;
let markedFocus = null;

function injectStyle() {
    if (document.getElementById('ui-gamepad')) return;
    const st = document.createElement('style');
    st.id = 'ui-gamepad';
    st.textContent = `.gp-focus{outline:3px solid #22e0e2 !important;outline-offset:2px;box-shadow:0 0 0 3px rgba(34,224,226,.3) !important}`;
    document.head.appendChild(st);
}

function isVisible(el) {
    if (!el || el.hidden) return false;
    if (el.closest?.('[hidden]')) return false;
    if (el.getAttribute?.('aria-hidden') === 'true') return false;
    if (typeof getComputedStyle === 'function') {
        const cs = getComputedStyle(el);
        if (cs && (cs.display === 'none' || cs.visibility === 'hidden')) return false;
    }
    return true;
}

function isArenaActive() {
    const arena = document.getElementById('screen-arena');
    if (!arena) return false;
    if (arena.style.display === 'none') return false;
    if (typeof getComputedStyle === 'function') {
        const cs = getComputedStyle(arena);
        if (cs && (cs.display === 'none' || cs.visibility === 'hidden')) return false;
    }
    return true;
}

function activeOverlay() {
    const seen = new Set();
    const found = [];
    const add = (el) => {
        if (!el || seen.has(el) || !isVisible(el)) return;
        seen.add(el);
        found.push(el);
    };
    if (isArenaActive()) {
        add(document.getElementById('info-modal'));
        add(document.getElementById('gameover'));
        document.querySelectorAll('.vn-overlay').forEach(add);
    } else {
        for (const sel of OVERLAY_SELECTORS) document.querySelectorAll(sel).forEach(add);
    }
    return found.length ? found[found.length - 1] : null;
}

function visibleFocusables(scope) {
    if (!scope) return [];
    const out = [];
    for (const el of scope.querySelectorAll(FOCUSABLE)) {
        if (!isVisible(el) || el.disabled) continue;
        // Em um navegador real getClientRects() é vazio para elementos escondidos por CSS.
        // No jsdom (sem layout) todos são zero, então só aplicamos esse filtro se houver layout.
        if (typeof el.getClientRects === 'function') {
            const hasLayout = document.body && document.body.getBoundingClientRect().width > 0;
            if (hasLayout && el.getClientRects().length === 0) continue;
        }
        out.push(el);
    }
    return out;
}

function focusElement(el) {
    if (!el || typeof el.focus !== 'function') return;
    try { el.focus({ preventScroll: false }); } catch { try { el.focus(); } catch {} }
}

function firstOverlayFocus(overlay) {
    const preferred = overlay.querySelector('.steal-pick, .inf-action, .vn-box, [data-autofocus]');
    if (preferred && isVisible(preferred)) return preferred;
    return visibleFocusables(overlay)[0] || null;
}

function clearMarkedFocus() {
    if (markedFocus) markedFocus.classList?.remove('gp-focus');
    markedFocus = null;
}

function markFocus() {
    if (!usingGamepad) return;
    const el = document.activeElement;
    if (markedFocus && markedFocus !== el) markedFocus.classList?.remove('gp-focus');
    if (el && el !== document.body && el.classList) {
        el.classList.add('gp-focus');
        markedFocus = el;
    }
}

// Move o foco pela geometria dos elementos (cima/baixo/esquerda/direita).
function moveFocusSpatial(scope, dir) {
    const els = visibleFocusables(scope);
    if (!els.length) return false;
    const cur = document.activeElement;
    if (!cur || !els.includes(cur)) {
        focusElement(els[0]);
        return true;
    }
    const cr = cur.getBoundingClientRect();
    const cx = cr.left + cr.width / 2;
    const cy = cr.top + cr.height / 2;
    const horizontal = dir === 'left' || dir === 'right';
    let best = null, bestScore = Infinity;
    for (const el of els) {
        if (el === cur) continue;
        const r = el.getBoundingClientRect();
        const dx = (r.left + r.width / 2) - cx;
        const dy = (r.top + r.height / 2) - cy;
        const forward = dir === 'right' ? dx : dir === 'left' ? -dx : dir === 'down' ? dy : -dy;
        if (forward <= 4) continue;
        const ortho = Math.abs(horizontal ? dy : dx);
        const score = forward + ortho * 2.2;
        if (score < bestScore) { bestScore = score; best = el; }
    }
    if (best) { focusElement(best); return true; }
    // Sem layout (ex.: jsdom) ou sem candidato na direção: em ambiente sem geometria,
    // cai numa navegação linear para não deixar o controle sem resposta.
    const hasLayout = document.body && document.body.getBoundingClientRect().width > 0;
    if (!hasLayout) {
        const idx = els.indexOf(cur);
        if (idx >= 0) {
            const step = (dir === 'right' || dir === 'down') ? 1 : -1;
            focusElement(els[(idx + step + els.length) % els.length]);
            return true;
        }
    }
    return false;
}

// Nas janelas de escolha a navegação é linear na ordem visual (mais previsível em listas).
function moveFocusInOverlay(overlay, dir) {
    const els = visibleFocusables(overlay);
    if (!els.length) return false;
    const cur = document.activeElement;
    let idx = els.indexOf(cur);
    if (idx < 0) {
        focusElement(firstOverlayFocus(overlay) || els[0]);
        return true;
    }
    if (dir === 'up' || dir === 'left') idx = (idx - 1 + els.length) % els.length;
    else idx = (idx + 1) % els.length;
    focusElement(els[idx]);
    return true;
}

function closeOverlay(overlay) {
    if (!overlay) return false;
    if (overlay.id === 'gameover') return false;           // fim de jogo não tem "cancelar"
    const closeBtn = overlay.querySelector('.inf-close, .tab-close, .vn-skip, [data-close]');
    if (closeBtn && isVisible(closeBtn)) { closeBtn.click(); return true; }
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    return true;
}

function clickFocused(scope, overlay) {
    let el = document.activeElement;
    if (!el || el === document.body || !scope?.contains(el)) {
        const target = overlay ? firstOverlayFocus(overlay) : visibleFocusables(scope)[0];
        if (target) focusElement(target);
        return false;                                      // primeiro A só foca; o próximo confirma
    }
    if (typeof el.click === 'function') el.click();
    return true;
}

function goBackInMenu() {
    const ae = document.activeElement;
    if (ae && /^(INPUT|SELECT|TEXTAREA)$/.test(ae.tagName || '')) { ae.blur?.(); return; }
    const back = document.querySelector('.topbar .tab[title^="Voltar"], .topbar button[title^="Voltar"], #backBtn');
    if (back && isVisible(back)) { back.click(); return; }
    if (window.history && window.history.length > 1) window.history.back();
}

function handleDirection(padIndex, dir, repeatNow, move) {
    const st = navRepeat.get(padIndex) || { dir: null, nextAt: 0 };
    if (!dir) { st.dir = null; navRepeat.set(padIndex, st); return; }
    if (st.dir !== dir) {
        st.dir = dir;
        st.nextAt = repeatNow + 380;                       // pausa inicial antes de repetir
        navRepeat.set(padIndex, st);
        move(dir);
        return;
    }
    if (repeatNow >= st.nextAt) {
        st.nextAt = repeatNow + 160;
        navRepeat.set(padIndex, st);
        move(dir);
    }
}

function tick() {
    if (typeof document !== 'undefined' && document.hidden) return;
    const cfg = getGamepadConfig();
    if (!cfg.enabled) {
        prevButtons.clear();
        navRepeat.clear();
        return;
    }

    const pads = connectedGamepads();
    const seen = new Set();
    const ts = now();
    const overlay = activeOverlay();
    const arena = isArenaActive();

    if (overlay !== currentOverlay) {
        currentOverlay = overlay;
        navRepeat.clear();
        if (overlay && usingGamepad) {
            const target = firstOverlayFocus(overlay);
            if (target) focusElement(target);
        }
    }

    for (const pad of pads) {
        const idx = Number.isFinite(Number(pad.index)) ? Number(pad.index) : 0;
        seen.add(idx);
        const prev = prevButtons.get(idx) || new Set();
        const { actions, down } = newGamepadActions(pad, prev, cfg.bindings);
        prevButtons.set(idx, down);

        const pressedNow = (button) => down.has(button) && !prev.has(button);
        const dir = gamepadDirection(pad);
        if (down.size || dir) usingGamepad = true;

        if (overlay) {
            // Janela de escolha / ficha / fim de jogo: navega e confirma com A, fecha com B.
            if (dir) {
                handleDirection(idx, dir, ts, (d) => moveFocusInOverlay(overlay, d));
            } else {
                handleDirection(idx, null, ts, () => {});
            }
            if (pressedNow(0)) clickFocused(overlay, overlay);
            if (pressedNow(1)) closeOverlay(overlay);
            continue;
        }

        if (arena) {
            // Batalha: as mesmas ações do teclado, sem navegação por foco.
            navRepeat.delete(idx);
            for (const action of actions) triggerBattleAction(action);
            continue;
        }

        // Menus: direcional/analógico navega, A confirma e B volta.
        if (dir) {
            handleDirection(idx, dir, ts, (d) => moveFocusSpatial(document.body, d));
        } else {
            handleDirection(idx, null, ts, () => {});
        }
        if (pressedNow(0)) clickFocused(document.body, null);
        if (pressedNow(1)) goBackInMenu();
    }

    for (const idx of [...prevButtons.keys()]) {
        if (!seen.has(idx)) { prevButtons.delete(idx); navRepeat.delete(idx); }
    }
    markFocus();
}

if (isBrowser && !window.__POCKET_GAMEPAD_DISABLE__) {
    injectStyle();

    window.addEventListener('gamepadconnected', (e) => {
        const idx = Number(e?.gamepad?.index);
        if (Number.isFinite(idx)) { prevButtons.delete(idx); navRepeat.delete(idx); }
    });
    window.addEventListener('gamepaddisconnected', (e) => {
        const idx = Number(e?.gamepad?.index);
        if (Number.isFinite(idx)) { prevButtons.delete(idx); navRepeat.delete(idx); }
        else { prevButtons.clear(); navRepeat.clear(); }
    });
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden) { prevButtons.clear(); navRepeat.clear(); }
    });
    document.addEventListener('pointerdown', () => {
        usingGamepad = false;
        clearMarkedFocus();
    }, true);
    document.addEventListener('keydown', () => {
        usingGamepad = false;
        clearMarkedFocus();
    }, true);

    setInterval(tick, 16);
}
