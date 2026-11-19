// js/pages/seletor/ai-level.js — controle segmentado da dificuldade da IA.

import { AI_LEVELS, clampLevel, DEFAULT_AI_LEVEL } from '../../core/ai-levels.js';

export function currentAILevel() {
    return clampLevel(sessionStorage.getItem('pocketAILevel') || DEFAULT_AI_LEVEL);
}

export function renderAiButtons(box, { onChange } = {}) {
    if (!box) return;
    const current = currentAILevel();
    box.className = 'match-seg ai-seg';
    box.innerHTML = Object.entries(AI_LEVELS).map(([n, l]) =>
        `<button type="button" data-n="${n}" class="ai-btn${Number(n) === current ? ' active' : ''}">${l.icon} ${l.name}</button>`
    ).join('');

    box.querySelectorAll('button').forEach(btn => {
        btn.onclick = () => {
            const n = Number(btn.dataset.n);
            sessionStorage.setItem('pocketAILevel', String(n));
            box.querySelectorAll('button').forEach(other => other.classList.toggle('active', other === btn));
            onChange?.(n);
        };
    });
}
