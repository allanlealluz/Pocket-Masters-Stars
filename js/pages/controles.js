// js/pages/controles.js — página ⌨️ Controles: trocar as teclas de combate.
import { KEY_ACTIONS, getKeybinds, setKeybinds, resetKeybinds, colliding, parseKey } from '../core/keybinds.js';
import { topbar } from '../ui/meta-ui.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

$('top').innerHTML = topbar('controles');

let capturing = null;             // id da ação aguardando o jogador digitar a tecla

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
        btn.onclick = () => { capturing = capturing === btn.dataset.action ? null : btn.dataset.action; renderTable(); };
    });
};

// Escuta global de teclas: quando capturando a ação, cada tecla vira o novo bind (ou cancela com Esc).
document.addEventListener('keydown', (e) => {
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
const hrefBack = new URLSearchParams(location.search).get('back');
$('backBtn').href = hrefBack || 'pages/seletor.html';
renderTable();
