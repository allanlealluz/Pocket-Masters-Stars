// js/coliseu-hook.js — fim da luta no Modo Coliseu: paga moedas/XP, avança a rodada e troca os botões da tela final.
// Mesmo esquema do story-hook.js: observa o overlay #gameover que o ui.js cria.
import { isColiseu, settleMatch } from './coliseu-run.js';
import { isChampionFight } from './coliseu.js';

// Carrega a sincronização com a conta (registra o gancho que envia o progresso para o banco).
if (isColiseu()) import('../data/cloud.js').then(m => m.requireLogin()).catch(e => console.warn('[cloud]', e));

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function screen(win, btn) {
    const r = settleMatch(win);
    if (!r) return '';
    const head = `<p style="margin:0;color:#ccc">🏟️ Coliseu — Ciclo ${(r.cycle || 0) + 1} · ${r.champion ? '👑 ' + esc(r.champion.name) : 'Luta ' + r.fight}</p>`;
    let body = '';
    if (win) {
        body = (r.cycleClear ? `<p style="margin:0;color:#f1c40f;font-size:1.3rem">🏆 CICLO ${r.cycle + 1} CONCLUÍDO!</p>
                <p style="margin:0;color:#ffeaa7;font-size:.95rem">Novo ciclo: os chefes mudam e os inimigos ficam mais fortes (e pagam mais).</p>` : '')
            + `<p style="margin:0;color:#f1c40f;font-size:1.1rem">+${r.coins} 🪙 · +${r.xp} XP</p>`
            + (r.dust ? `<p style="margin:0;color:#a29bfe;font-size:1.05rem">✨ +${r.dust} poeira estelar ${r.cycleClear ? 'do ciclo concluído' : 'do campeão'}!</p>` : '')
            + (r.cycleBonus ? `<p style="margin:0;color:#ffeaa7;font-size:.9rem">🎖️ Inclui +${r.cycleBonus} 🪙 de bônus por concluir o ciclo</p>` : '')
            + (r.aux ? (r.aux.isNew
                ? `<p style="margin:0;color:#a29bfe;font-size:1rem">🧩 Artefato exclusivo do Coliseu: <b style="color:#fff">${esc(r.aux.icon || '')} ${esc(r.aux.name)}</b>!</p>`
                : `<p style="margin:0;color:#a29bfe;font-size:.95rem">✨ +1 poeira estelar (${esc(r.aux.name)} já era seu).</p>`) : '')
            + (r.weak?.length ? `<p style="margin:0;color:#55efc4;font-size:.9rem">⭐ +50% de XP (${r.weakXp}) para ${r.weak.map(id => esc(r.names[id])).join(', ')}: estavam bem abaixo da média do time (nível efetivo por raridade)</p>` : '')
            + (r.champion && !r.cycleClear ? `<p style="margin:0;color:#ffeaa7;font-size:1.05rem">👑 Campeão derrotado!</p>` : '')
            + (r.char ? (r.char.isNew
                ? `<p style="margin:0;color:#55efc4;font-size:1.05rem">🌟 ${esc(r.char.name)} se juntou a você!</p>`
                : `<p style="margin:0;color:#a29bfe;font-size:.95rem">✨ +1 poeira estelar (${esc(r.char.name)} já era seu).</p>`) : '')
            + r.ups.map(u => `<p style="margin:0;color:#55efc4">⬆️ ${esc(r.names[u.id] || u.id)} subiu para o nível ${u.to}! +${u.to - u.from} ponto(s) para distribuir</p>`).join('');
    } else {
        body = `<p style="margin:0;color:#ff9d9d">Sem recompensa desta vez. A rodada continua na luta ${r.nextFight}.</p>`;
    }
    const nextLabel = r.cycleClear
        ? `Ciclo ${r.nextCycle + 1}: Luta 1`
        : `Luta ${r.nextFight}${isChampionFight(r.nextFight) ? ' (👑 campeão)' : ''}`;
    return `${head}${body}
        <div style="display:flex; gap:12px; flex-wrap:wrap; justify-content:center;">
            <button onclick="location.reload()" style="${btn}">${win ? 'Próxima: ' + nextLabel : 'Tentar de novo'}</button>
            <button onclick="location.replace('pages/seletor.html?modo=coliseu')" style="${btn}">Trocar time</button>
            <button onclick="location.replace('pages/coliseu.html')" style="${btn}">Coliseu</button>
            ${win ? `<button onclick="location.replace('pages/colecao.html')" style="${btn}">Coleção</button>` : ''}
        </div>`;
}

function handle(overlay) {
    if (overlay.dataset.coliseu || !isColiseu()) return;
    overlay.dataset.coliseu = '1';
    const win = /VENCEU/i.test(overlay.textContent);
    const btn = overlay.querySelector('button')?.getAttribute('style') || '';
    const html = screen(win, btn);
    if (!html) return;
    const title = overlay.querySelector('h1');
    overlay.innerHTML = '';
    if (title) overlay.appendChild(title);
    overlay.insertAdjacentHTML('beforeend', html);
}

document.addEventListener('pocket:gameover', () => {
    const overlay = document.getElementById('gameover');
    if (overlay) handle(overlay);
});