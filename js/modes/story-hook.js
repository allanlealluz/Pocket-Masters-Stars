import '../data/cloud.js';   // registra o gancho que envia moedas/XP/vit?rias para a conta (sem isso a luta s? grava no aparelho)
import { getCurrentStage, storyGameOver, getStoryGauntlet, clearStoryGauntlet } from './story.js';
import { noteBattle } from './events.js';
import { state } from '../game/state.js';
import { advanceStoryGauntletWave } from '../game/game.js';

function handle(overlay) {
    if (overlay.dataset.story) return;                 // j? tratado
    if (!getCurrentStage()) return;                    // n?o ? Modo Hist?ria
    overlay.dataset.story = '1';

    const isWinner = /VENCEU/i.test(overlay.textContent);
    const btnStyle = overlay.querySelector('button')?.getAttribute('style') || '';

    // dados da luta para o minichefe (b?nus de captura por lutadores vivos e por rapidez)
    const me = state.p1;
    noteBattle({ alive: me ? me.team.filter(c => c.hp > 0).length : 0, time: state.time || Infinity });

    // Gauntlet Cap. 2: vit?ria em onda intermedi?ria -> pr?xima equipe (sem recompensa ainda).
    const g = getStoryGauntlet();
    if (isWinner && g && g.total > 1 && g.current < g.total) {
        const next = g.current + 1;
        const cur = getCurrentStage();
        const giveUp = cur?.seasonal ? `pages/eventos.html?evento=${cur.seasonal.id}` : 'pages/historia.html';
        const title = overlay.querySelector('h1');
        overlay.innerHTML = '';
        if (title) overlay.appendChild(title);
        overlay.insertAdjacentHTML('beforeend', `
            <p style="font-size:1.1rem;color:#7ee081;margin:0;">Equipe ${g.current}/${g.total} derrotada!</p>
            <p style="font-size:.95rem;color:#ddd;margin:0;">A pr?xima equipe j? est? chegando. Seu time mant?m vida, efeitos e energia.</p>
            <div style="display:flex;gap:12px;flex-wrap:wrap;justify-content:center;">
                <button id="story-next-wave" style="${btnStyle}">Pr?xima equipe (${next}/${g.total})</button>
                <button style="${btnStyle}filter:grayscale(.35);" onclick="location.href='${giveUp}'">Desistir</button>
            </div>`);
        overlay.querySelector('#story-next-wave')?.addEventListener('click', async () => {
            try { await advanceStoryGauntletWave(); }
            catch (e) { console.error(e); alert('N?o foi poss?vel iniciar a pr?xima equipe: ' + e.message); }
        });
        return;
    }

    // Derrota no meio do gauntlet (ou vit?ria final): limpa estado do gauntlet.
    if (g && g.total > 1) clearStoryGauntlet();

    const html = storyGameOver(isWinner, btnStyle);    // paga s? uma vez por partida (cache interno)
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
