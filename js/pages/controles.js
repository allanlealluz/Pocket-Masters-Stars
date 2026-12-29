// js/pages/controles.js — página ⌨️🎮 Controles: trocar as teclas e os botões do controle.
import { KEY_ACTIONS, getKeybinds, setKeybinds, resetKeybinds, colliding, parseKey } from '../core/keybinds.js';
import {
    GAMEPAD_ACTIONS, getGamepadConfig, setGamepadEnabled, setGamepadBinding,
    resetGamepadConfig, collidingGamepad, gamepadButtonLabel, connectedGamepads
} from '../core/gamepad.js';
import { topbar } from '../ui/meta-ui.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

$('top').innerHTML = topbar('controles');

let capturing = null;             // id da ação aguardando o jogador digitar a tecla
let capturingGp = null;           // id da ação aguardando o jogador apertar um botão do controle
let lastGpStatus = '';
const gpPrev = new Map();         // index do controle -> Set de botões da leitura anterior

const renderTable = () => {
    const tbody = $('table').querySelector('tbody');
    const map = getKeybinds();
    const dups = new Set(colliding(map));
    tbody.innerHTML = KEY_ACTIONS.map(a => `<tr>
        <td>${esc(a.label)}</td>
        <td><button type="button" class="key ${dups.has(a.id) ? 'conflict' : ''} ${capturing === a.id ? 'capturing' : ''}" data-action="${esc(a.id)}" aria-label="Trocar tecla de ${esc(a.label)}">${esc(map[a.id])}</button></td>
    </tr>`).join('');
    $('warn').textContent = dups.size ? '⚠️ As mesmas teclas estão valendo para várias ações — ajuste para que fique distinto.' : '';

    tbody.querySelectorAll('.key').forEach(btn => {
        btn.onclick = () => {
            const hadGpCapture = !!capturingGp;
            capturingGp = null;
            if (hadGpCapture) renderGpTable();
            capturing = capturing === btn.dataset.action ? null : btn.dataset.action;
            renderTable();
        };
    });
};

const renderGpStatus = () => {
    const status = $('gp-status');
    if (!status) return;
    const pads = connectedGamepads();
    let text;
    if (!pads.length) {
        text = '🎮 Nenhum controle detectado. Conecte um controle USB/Bluetooth e aperte qualquer botão.';
        status.classList.remove('on');
    } else {
        const pad = pads[0];
        const std = pad.mapping === 'standard';
        const extra = pads.length > 1 ? ` (+${pads.length - 1})` : '';
        text = `🟢 Controle conectado: ${pad.id || 'Controle'}${extra} · mapeamento ${std ? 'padrão' : 'genérico'}`;
        status.classList.add('on');
    }
    if (text !== lastGpStatus) { status.textContent = text; lastGpStatus = text; }
};

const renderGpTable = () => {
    const tbody = $('gp-table')?.querySelector('tbody');
    if (!tbody) return;
    const cfg = getGamepadConfig();
    const pads = connectedGamepads();
    const standard = !pads.length || pads[0].mapping === 'standard';
    const dups = new Set(collidingGamepad(cfg.bindings));
    tbody.innerHTML = GAMEPAD_ACTIONS.map(a => `<tr>
        <td>${esc(a.label)}</td>
        <td><button type="button" class="key ${dups.has(a.id) ? 'conflict' : ''} ${capturingGp === a.id ? 'capturing' : ''}" data-action="${esc(a.id)}" aria-label="Trocar botão de ${esc(a.label)}">${esc(gamepadButtonLabel(cfg.bindings[a.id], { standard }))}</button></td>
    </tr>`).join('');
    $('gp-warn').textContent = dups.size
        ? '⚠️ Os mesmos botões estão valendo para várias ações — ajuste para que fique distinto.'
        : (cfg.enabled ? '' : '🎮 Controle desativado: ative para usar na batalha e nos menus.');

    tbody.querySelectorAll('.key').forEach(btn => {
        btn.onclick = () => {
            capturing = null;
            renderTable();
            capturingGp = capturingGp === btn.dataset.action ? null : btn.dataset.action;
            renderGpTable();
        };
    });
    const toggle = $('gp-toggle');
    if (toggle) {
        toggle.textContent = cfg.enabled ? '🎮 Controle ativado (clique para desativar)' : '🎮 Controle desativado (clique para ativar)';
        toggle.setAttribute('aria-pressed', String(cfg.enabled));
    }
    renderGpStatus();
};

// Escuta global de teclas: quando capturando a ação, cada tecla vira o novo bind (ou cancela com Esc).
document.addEventListener('keydown', (e) => {
    if (capturingGp) {
        if (e.key === 'Escape') {
            e.preventDefault();
            capturingGp = null;
            renderGpTable();
        }
        return;
    }
    if (!capturing) return;
    if (e.key === 'Escape') { capturing = null; renderTable(); return; }
    const k = parseKey(e.key);
    if (!k) return;
    e.preventDefault();
    const map = getKeybinds();
    map[capturing] = k;
    setKeybinds(map);                    // grava na hora
    capturing = null;
    renderTable();
});

$('btnReset').onclick = () => {
    if (confirm('Voltar todas as teclas ao padrão?')) {
        resetKeybinds();
        capturing = null;
        renderTable();
    }
};

$('btnGpReset').onclick = () => {
    if (confirm('Voltar os botões do controle ao padrão?')) {
        resetGamepadConfig();
        capturingGp = null;
        gpPrev.clear();
        renderGpTable();
    }
};

$('gp-toggle').onclick = () => {
    const cfg = getGamepadConfig();
    setGamepadEnabled(!cfg.enabled);
    renderGpTable();
};

// Lê os controles para capturar o próximo botão apertado (e atualiza o status de conexão).
const pressedButtons = (pad) => {
    const down = new Set();
    const buttons = pad?.buttons || [];
    for (let i = 0; i < buttons.length; i++) {
        const b = buttons[i];
        const pressed = typeof b === 'number' ? b > 0.5 : !!(b && (b.pressed || Number(b.value) > 0.5));
        if (pressed) down.add(i);
    }
    return down;
};

const pollGamepads = () => {
    const pads = connectedGamepads();
    const seen = new Set();
    for (const pad of pads) {
        const idx = Number.isFinite(Number(pad.index)) ? Number(pad.index) : 0;
        seen.add(idx);
        const prev = gpPrev.get(idx) || new Set();
        const down = pressedButtons(pad);
        gpPrev.set(idx, down);
        if (!capturingGp) continue;
        const button = [...down].find(i => !prev.has(i));
        if (button === undefined) continue;
        setGamepadBinding(capturingGp, button);
        capturingGp = null;
        renderGpTable();
    }
    for (const idx of [...gpPrev.keys()]) if (!seen.has(idx)) gpPrev.delete(idx);
    renderGpStatus();
};

window.addEventListener('gamepadconnected', renderGpStatus);
window.addEventListener('gamepaddisconnected', renderGpStatus);
setInterval(pollGamepads, 30);

const hrefBack = new URLSearchParams(location.search).get('back');
$('backBtn').href = hrefBack || 'pages/seletor.html';
renderTable();
renderGpTable();
