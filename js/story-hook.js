import { getCurrentStage, storyGameOver } from './story.js';

function handle(overlay) {
    if (overlay.dataset.story) return;                 // já tratado
    if (!getCurrentStage()) return;                    // não é Modo História
    overlay.dataset.story = '1';

    const isWinner = /VENCEU/i.test(overlay.textContent);
    const btnStyle = overlay.querySelector('button')?.getAttribute('style') || '';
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