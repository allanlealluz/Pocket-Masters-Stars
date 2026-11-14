// js/ui-drops.js — caixas surpresa e baterias que aparecem em cima da arena
import { state, ctx } from '../game/state.js';

const dropEls = new Map();

export function renderBoxes() {
    const stage = document.getElementById('stage');
    if (!stage) return;

    let container = document.getElementById('box-container');
    if (!container) {
        container = document.createElement('div');
        container.id = 'box-container';
        stage.appendChild(container);
        dropEls.clear();
    }

    const myKey = ctx.myRole === 'host' ? 'p1' : 'p2';
    const seen = new Set();

    (state.boxes || []).forEach(box => {
        seen.add(box.id);
        if (dropEls.has(box.id)) return;

        const mine = box.owner === myKey;
        const el = document.createElement('div');
        el.className = `drop ${mine ? 'mine' : ''} ${box.kind === 'battery' ? 'battery' : ''}`;
        el.textContent = box.kind === 'battery' ? '🔋' : '🎁';
        el.style.left = `${box.x}%`;
        el.style.top = `${box.y}%`;
        if (mine) el.onpointerdown = (e) => { e.preventDefault(); window.clickBox(box.id); };
        container.appendChild(el);
        dropEls.set(box.id, el);
    });

    for (const [id, el] of dropEls) {
        if (!seen.has(id)) { el.remove(); dropEls.delete(id); }
    }
}
