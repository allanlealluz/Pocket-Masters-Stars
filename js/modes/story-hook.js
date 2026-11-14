import '../data/cloud.js';   // registra o gancho que envia moedas/XP/vitórias para a conta (sem isso a luta só grava no aparelho)
import { getCurrentStage, storyGameOver } from './story.js';
import { noteBattle } from './events.js';
import { state } from '../game/state.js';

function handle(overlay) {
    if (overlay.dataset.story) return;                 // já tratado
    if (!getCurrentStage()) return;                    // não é Modo História
    overlay.dataset.story = '1';

    const isWinner = /VENCEU/i.test(overlay.textContent);
    const btnStyle = overlay.querySelector('button')?.getAttribute('style') || '';

    // dados da luta para o minichefe (bônus de captura por lutadores vivos e por rapidez)
    const me = state.p1;
    noteBattle({ alive: me ? me.team.filter(c => c.hp > 0).length : 0, time: state.time || Infinity });

    const html = storyGameOver(isWinner, btnStyle);    // paga só uma vez por partida (cache interno)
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