// js/modes/domination-hook.js — fim da luta de conquista da Dominação.
// Observa o overlay #gameover criado pelo ui.js e aplica o resultado da conquista.

import '../data/cloud.js'; // registra sync para a conta
import { isDomination, settleDomination } from './domination-run.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function handle(overlay) {
    if (overlay.dataset.domination) return;
    if (!isDomination()) return;
    overlay.dataset.domination = '1';

    const win = /VENCEU/i.test(overlay.textContent);
    const btnStyle = overlay.querySelector('button')?.getAttribute('style') || '';
    const r = settleDomination(win);
    if (!r) return;

    // publica imediatamente o novo resumo de dominação (a fortaleza do mundo fica visível aos rivais)
    if (r.conquered) {
        import('../data/base-public.js')
            .then(m => m.syncMyBase?.())
            .catch(e => console.warn('[dominação] não consegui publicar a base', e));
    }

    const title = overlay.querySelector('h1');
    overlay.innerHTML = '';
    if (title) overlay.appendChild(title);

    const coins = r.coins ? `<p style="margin:0;color:${r.coins > 0 ? '#f1c40f' : '#ff7675'};font-size:1.1rem">${r.coins > 0 ? '+' : ''}${r.coins} 🪙</p>` : '';
    const artifact = r.artifactGained && r.artifact
        ? `<p style="margin:0;color:#a29bfe">🧩 Artefato exclusivo encontrado: <b style="color:#fff">${r.artifact.icon || ''} ${r.artifact.name}</b></p>` : '';
    const ambushPend = r.ambush?.territoryId && r.ambush?.rewardCoins && r.kind !== 'ambush'
        ? `<p style="margin:0;color:#ff7675;font-weight:700">⚠️ Emboscada! ${esc(r.ambush.attackerName || 'Outros atacantes')} atacou logo após a conquista. Enfrente os atacantes na tela de Dominação para garantir a recompensa extra.</p>` : '';
    let body;
    if (r.kind === 'ambush') {
        body = r.win
            ? `<p style="margin:0;color:#ccc">Você venceu a emboscada em <b style="color:#fff">${r.name}</b>!</p>${coins}<p style="margin:0;color:#8b8b99;font-size:.9rem">A recompensa extra foi garantida.</p>`
            : `<p style="margin:0;color:#ccc">A emboscada em <b style="color:#fff">${r.name}</b> terminou em derrota.</p>${coins}<p style="margin:0;color:#8b8b99;font-size:.9rem">O território continua seu; a recompensa da emboscada foi perdida.</p>`;
    } else if (r.conquered) {
        body = `<p style="margin:0;color:#ccc">Você conquistou <b style="color:#fff">${r.name}</b>!</p>${coins}${artifact}${ambushPend}<p style="margin:0;color:#8b8b99;font-size:.9rem">O território agora gera renda e pode receber guarnição.</p>`;
    } else if (win) {
        body = `<p style="margin:0;color:#f1c40f">Vitória registrada, mas o território não pôde ser consolidado agora.</p>`;
    } else {
        body = `<p style="margin:0;color:#ccc">A conquista de <b style="color:#fff">${r.name}</b> falhou. Reorganize seu time e tente de novo.</p>`;
    }

    overlay.insertAdjacentHTML('beforeend', `
        <div style="display:flex; flex-direction:column; gap:10px; align-items:center; text-align:center; max-width:520px;">
            ${body}
            <div style="display:flex; gap:12px; flex-wrap:wrap; justify-content:center; margin-top:6px;">
                ${r.conquered || r.kind === 'ambush' ? '' : `<button onclick="location.reload()" style="${btnStyle}">Tentar de novo</button>`}
                <button onclick="location.replace('pages/dominacao.html')" style="${btnStyle}">Voltar à Dominação</button>
                <button onclick="location.replace('index.html')" style="${btnStyle}">Menu</button>
            </div>
        </div>`);
}

new MutationObserver(() => {
    const overlay = document.getElementById('gameover');
    if (overlay) handle(overlay);
}).observe(document.documentElement, { childList: true, subtree: true });
