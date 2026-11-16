// js/raid-hook.js — Fortaleza: tela de resultado da invasão (anexa-criada no diretório do Overlay #gameover).
// Espelha o coliseu-hook.js: intercepta o overlay, chama settleRaid(win) e troca o conteúdo do fim da luta.
import { isRaid, settleRaid } from './raid-run.js';

// Sincroniza a conta (registra o gancho que envia o progresso para o banco) quando for raid — boa prática igual aos outros modos.
if (isRaid()) import('../data/cloud.js').then(m => m.requireLogin()).catch(e => console.warn('[cloud]', e));

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function screen(win, btn) {
    const r = settleRaid(win);
    if (!r) return '';
    const head = `<p style="margin:0;color:#ccc">🏰 Invasão a ${esc(r.victim || 'uma base rival')}</p>`;
    const body = win
        ? `<p style="margin:0;font-size:1.5rem;color:#f1c40f">🏆 +${r.coins} 🪙${r.duplicate ? ' (🃏 duplicata → 400 🪙)' : r.auxId ? ' + 🎒 um artefato!' : ''}</p>
           <p style="margin:0;color:#ffeaa7;font-size:.9rem">A vítima só vai perceber quando abrir a Fortaleza dela.</p>`
        : `<p style="margin:0;color:#ff9d9d">A defesa daquela Fortaleza resistiu. Nenhum loot desta vez.</p>
           <p style="margin:0;color:#9a9ab0;font-size:.85rem">A dona da base vê a sua tentativa no histórico dela — ela sabe que você esteve lá.</p>`;
    return `${head}${body}
        <div style="display:flex; gap:12px; flex-wrap:wrap; justify-content:center;">
            <button onclick="location.replace('pages/fortaleza.html')" style="${btn}">🏰 Voltar à Fortaleza</button>
            <button onclick="location.replace('pages/coliseu.html')" style="${btn}">🏟️ Coliseu</button>
        </div>`;
}

function handle(overlay) {
    if (overlay.dataset.raid || !isRaid()) return;
    overlay.dataset.raid = '1';
    const win = /VENCEU/i.test(overlay.textContent);
    const btn = overlay.querySelector('button')?.getAttribute('style') || '';
    const html = screen(win, btn);
    if (!html) return;
    const title = overlay.querySelector('h1');
    overlay.innerHTML = '';
    if (title) overlay.appendChild(title);
    overlay.insertAdjacentHTML('beforeend', html);
}

new MutationObserver(() => {
    const overlay = document.getElementById('gameover');
    if (overlay) handle(overlay);
}).observe(document.documentElement, { childList: true, subtree: true });
