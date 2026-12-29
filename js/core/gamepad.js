// js/core/gamepad.js — mapeamento e leitura do controle (Gamepad API).
// Módulo puro (sem DOM): o núcleo lê o estado do gamepad, o mapeamento salvo e devolve ações.
// O resto do jogo importa daqui — nunca espalha índices de botão soltos pelo código.
//
// Mapeamento padrão (controles com "standard mapping", Xbox/PlayStation):
//   A / ✕ (0)       -> Habilidade 1
//   B / ○ (1)       -> Habilidade 2
//   X / □ (2)       -> Habilidade 3
//   Y / △ (3)       -> Artefato
//   LB / L1 (4)     -> Aliado anterior
//   RB / R1 (5)     -> Próximo aliado
//   D-pad / analógico esquerdo -> navegação nos menus e nas janelas de escolha
//   A / ✕ -> confirma · B / ○ -> volta / fecha
//
// O jogador pode remapear os botões na página ⚙️ Controles (localStorage "pocketGamepad").
export const GAMEPAD_ACTIONS = [
    { id: 'skill1',  label: 'Habilidade 1',    defaultButton: 0 },
    { id: 'skill2',  label: 'Habilidade 2',    defaultButton: 1 },
    { id: 'skill3',  label: 'Habilidade 3',    defaultButton: 2 },
    { id: 'aux',     label: 'Artefato',        defaultButton: 3 },
    { id: 'prevChar', label: 'Aliado anterior', defaultButton: 4 },
    { id: 'nextChar', label: 'Próximo aliado',  defaultButton: 5 }
];

export const GAMEPAD_BUTTON_LABELS = {
    0: 'A / ✕', 1: 'B / ○', 2: 'X / □', 3: 'Y / △',
    4: 'LB / L1', 5: 'RB / R1', 6: 'LT / L2', 7: 'RT / R2',
    8: 'Back / Share', 9: 'Start / Options', 10: 'L3', 11: 'R3',
    12: 'D-pad ↑', 13: 'D-pad ↓', 14: 'D-pad ←', 15: 'D-pad →', 16: 'Guide'
};

export const DEFAULT_GAMEPAD_BINDINGS = Object.fromEntries(
    GAMEPAD_ACTIONS.map(a => [a.id, a.defaultButton])
);

export const GAMEPAD_DEADZONE = 0.55;
export const MAX_GAMEPAD_BUTTON = 31;
const STORAGE_KEY = 'pocketGamepad';

// Nome amigável do botão. Em controles sem mapeamento padrão o índice sozinho é mais honesto.
export function gamepadButtonLabel(index, { standard = true } = {}) {
    const n = Number(index);
    if (!Number.isInteger(n) || n < 0) return '—';
    if (standard && GAMEPAD_BUTTON_LABELS[n]) return GAMEPAD_BUTTON_LABELS[n];
    return `Botão ${n}`;
}

// Configuração atual: { enabled, bindings }. Sempre volta com todas as ações presentes.
export function getGamepadConfig() {
    const out = { enabled: true, bindings: { ...DEFAULT_GAMEPAD_BINDINGS } };
    try {
        const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
        if (stored && typeof stored === 'object') {
            if (stored.enabled === false) out.enabled = false;
            for (const a of GAMEPAD_ACTIONS) {
                const raw = stored.bindings?.[a.id];
                const n = Number(raw);
                if (Number.isInteger(n) && n >= 0 && n <= MAX_GAMEPAD_BUTTON) out.bindings[a.id] = n;
            }
        }
    } catch { /* storage corrompido ou indisponível: fica no padrão */ }
    return out;
}

function saveGamepadConfig(cfg) {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({
            enabled: cfg.enabled !== false,
            bindings: { ...cfg.bindings }
        }));
    } catch {}
    return getGamepadConfig();
}

export function setGamepadEnabled(enabled) {
    const cfg = getGamepadConfig();
    cfg.enabled = !!enabled;
    return saveGamepadConfig(cfg);
}

export function setGamepadBinding(action, button) {
    if (!GAMEPAD_ACTIONS.some(a => a.id === action)) return getGamepadConfig();
    const n = Number(button);
    if (!Number.isInteger(n) || n < 0 || n > MAX_GAMEPAD_BUTTON) return getGamepadConfig();
    const cfg = getGamepadConfig();
    cfg.bindings[action] = n;
    return saveGamepadConfig(cfg);
}

export function resetGamepadConfig() {
    try { localStorage.removeItem(STORAGE_KEY); } catch {}
    return getGamepadConfig();
}

// Lista as ações que dividem o mesmo botão ([] = sem colisão).
export function collidingGamepad(bindings) {
    const seen = new Map();
    for (const a of GAMEPAD_ACTIONS) {
        const v = bindings?.[a.id];
        if (v === undefined || v === null) continue;
        const k = String(v);
        if (!seen.has(k)) seen.set(k, []);
        seen.get(k).push(a.id);
    }
    return [...seen.values()].filter(v => v.length > 1).flat();
}

export function gamepadButtonDown(pad, index, threshold = 0.5) {
    const b = pad?.buttons?.[index];
    if (b === undefined || b === null) return false;
    if (typeof b === 'number') return b > threshold;
    if (b.pressed === true) return true;
    const value = Number(b.value);
    return Number.isFinite(value) && value > threshold;
}

export function actionForGamepadButton(bindings, buttonIndex) {
    for (const a of GAMEPAD_ACTIONS) {
        if (bindings?.[a.id] === buttonIndex) return a.id;
    }
    return null;
}

// Compara o estado atual do controle com o da leitura anterior (edge detection):
// só dispara quando o botão é apertado, nunca enquanto fica segurado.
export function newGamepadActions(pad, previousDown, bindings, { threshold = 0.5 } = {}) {
    const prev = previousDown instanceof Set ? previousDown : new Set(previousDown || []);
    const down = new Set();
    const actions = [];
    const buttons = pad?.buttons;
    const total = buttons && typeof buttons.length === 'number' ? buttons.length : 0;
    for (let i = 0; i < total; i++) {
        if (!gamepadButtonDown(pad, i, threshold)) continue;
        down.add(i);
        if (prev.has(i)) continue;
        const action = actionForGamepadButton(bindings, i);
        if (action && !actions.includes(action)) actions.push(action);
    }
    return { actions, down };
}

// Direção do D-pad ou do analógico esquerdo para navegar nos menus.
export function gamepadDirection(pad, { deadzone = GAMEPAD_DEADZONE, threshold = 0.5, includeAxes = true } = {}) {
    if (gamepadButtonDown(pad, 12, threshold)) return 'up';
    if (gamepadButtonDown(pad, 13, threshold)) return 'down';
    if (gamepadButtonDown(pad, 14, threshold)) return 'left';
    if (gamepadButtonDown(pad, 15, threshold)) return 'right';
    if (!includeAxes) return null;
    const ax = Number(pad?.axes?.[0]) || 0;
    const ay = Number(pad?.axes?.[1]) || 0;
    if (Math.abs(ax) < deadzone && Math.abs(ay) < deadzone) return null;
    if (Math.abs(ax) >= Math.abs(ay)) return ax > 0 ? 'right' : 'left';
    return ay > 0 ? 'down' : 'up';
}

// Controles conectados no navegador ([] sem Gamepad API, ex.: Node).
export function connectedGamepads() {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return [];
    try {
        return Array.from(navigator.getGamepads() || []).filter(gp => gp && gp.connected !== false);
    } catch {
        return [];
    }
}
