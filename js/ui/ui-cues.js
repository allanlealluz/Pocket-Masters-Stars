// js/ui-cues.js — avisos de combate na arena: banner da skill ("🌪️ GOLPE EM ÁREA") e etiquetas
// sobre o lutador ("⚔️ POSE DE CONTRA-ATAQUE", "💥 CRÍTICO!"). Vêm do motor dentro do snapshot,
// então o convidado também vê (ele não recebe os eventos, só o estado).
import { state } from '../game/state.js';

let lastId = 0;
const SHOW_MS = 1500;   // aviso mais velho que isso (tempo de jogo) é ignorado, ex.: reconexão

export function renderCues(meKey) {
    const stage = document.getElementById('stage');
    if (!stage) return;
    for (const c of state.cues || []) {
        if (c.id <= lastId) continue;
        lastId = c.id;
        if (state.time - c.t > SHOW_MS) continue;
        const role = c.key === meKey ? 'me' : 'foe';
        if (c.kind === 'banner') banner(stage, role, c);
        else tag(stage, role, c);
    }
}

function banner(stage, role, c) {
    stage.querySelector('.skill-banner')?.remove();
    const el = document.createElement('div');
    el.className = `skill-banner ${role} t-${c.tone || 'dmg'}`;
    el.innerHTML = `<b></b>${c.sub ? '<small></small>' : ''}`;
    el.querySelector('b').textContent = c.text;
    if (c.sub) el.querySelector('small').textContent = c.sub;
    stage.appendChild(el);
    setTimeout(() => el.remove(), 1700);
}

function tag(stage, role, c) {
    const box = stage.querySelector(`.fighter.${role} .f-cues`);
    if (!box) return;
    while (box.children.length >= 4) box.firstChild.remove();
    const el = document.createElement('div');
    el.className = `f-cue ${c.tone || 'info'}`;
    el.textContent = c.text;
    box.appendChild(el);
    setTimeout(() => el.remove(), 1600);
}
