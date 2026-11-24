// js/boss-hunt-hook.js — fim da luta no Boss Hunt: paga moedas/XP, registra o tempo e troca os botões da tela final.
// Mesmo esquema do coliseu-hook.js: observa o overlay #gameover que o ui.js cria.
import { isBossHunt, settleBoss } from './boss-hunt-run.js';
import { BOSS } from './boss-hunt.js';
import { state } from '../game/state.js';

// A conta sincroniza o progresso do modo (profile.bossHunt) pelo js/cloud.js.
if (isBossHunt()) import('../data/cloud.js').then(m => m.requireLogin()).catch(e => console.warn('[cloud]', e));

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const time = (ms) => {
    const s = Math.max(0, Math.round(ms / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

function screen(win, btn) {
    const r = settleBoss(win, state.time);
    if (!r) return '';
    const head = `<p style="margin:0;color:#ccc">👹 Boss Hunt — ${esc(r.icon)} ${esc(r.name)}</p>`;
    const body = win
        ? `<p style="margin:0;color:#f1c40f;font-size:1.2rem">+${r.coins} 🪙 · +${r.xp} XP</p>`
            + (r.ascension > 0 ? `<p style="margin:0;color:#c7ecee;font-size:.9rem">👑 Ascensão ${r.ascension}${r.ascension >= BOSS.ascension.maxLevel ? ' (máximo)' : ''}: +${r.ascension * 20}% de recompensa</p>` : '')
            + (r.first ? `<p style="margin:0;color:#ffeaa7;font-size:.95rem">🏅 Primeira vitória contra este chefe: bônus incluído!</p>` : '')
            + (r.aux ? (r.aux.isNew
                ? `<p style="margin:0;color:#a29bfe;font-size:1rem">🧩 Artefato exclusivo do Boss Hunt: <b style="color:#fff">${esc(r.aux.icon || '')} ${esc(r.aux.name)}</b>!</p>`
                : `<p style="margin:0;color:#a29bfe;font-size:.95rem">✨ +1 poeira estelar (${esc(r.aux.name)} já era seu).</p>`) : '')
            + (r.weak?.length ? `<p style="margin:0;color:#55efc4;font-size:.9rem">⭐ +50% de XP (${r.weakXp}) para ${r.weak.map(id => esc(r.names[id] || id)).join(', ')}: nível efetivo bem abaixo do time</p>` : '')
            + `<p style="margin:0;color:#dfe6e9;font-size:.95rem">⏱️ Tempo: ${time(r.ms)}${r.nextBest ? ' · 🥇 novo recorde!' : r.best ? ` · melhor: ${time(r.best)}` : ''}</p>`
            + r.ups.map(u => `<p style="margin:0;color:#55efc4">⬆️ ${esc(r.names[u.id] || u.id)} subiu para o nível ${u.to}! +${u.to - u.from} ponto(s) para distribuir</p>`).join('')
        : `<p style="margin:0;color:#ff9d9d">O chefe venceu. Sem recompensa desta vez — ajuste o time e tente de novo.</p>`;

    return `${head}${body}
        <div style="display:flex; gap:12px; flex-wrap:wrap; justify-content:center;">
            <button onclick="location.reload()" style="${btn}">${win ? 'Caçar de novo' : 'Tentar de novo'}</button>
            <button onclick="location.replace('pages/seletor.html?modo=bosshunt&amp;boss=${encodeURIComponent(r.boss)}')" style="${btn}">Trocar time</button>
            <button onclick="location.replace('pages/boss-hunt.html')" style="${btn}">Boss Hunt</button>
            ${win ? `<button onclick="location.replace('pages/colecao.html')" style="${btn}">Coleção</button>` : ''}
        </div>`;
}

function handle(overlay) {
    if (overlay.dataset.bosshunt || !isBossHunt()) return;
    overlay.dataset.bosshunt = '1';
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
