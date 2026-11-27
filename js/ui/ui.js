import { state, ctx } from '../game/state.js';
import { renderStage } from './ui-stage.js';
import { renderHud } from './ui-hud.js';
import { renderBoxes } from './ui-drops.js';
import { renderCues } from './ui-cues.js';
import { renderArena } from './ui-arena.js';
import { showCharInfo } from './ui-info.js';
import { renderJuice, resetJuice, victoryFlourish } from './ui-juice.js';
import { trackWounds, resetWound } from './ui-wound.js';

export { renderBoxes };

let wasRunning = false;
let lastLogKey = '';

export function render() {
    if (!state.running) { wasRunning = false; lastLogKey = ''; return; }
    if (!wasRunning) { resetJuice(); resetWound(); wasRunning = true; lastLogKey = ''; }   // nova partida: limpa efeitos da anterior
    trackWounds();                                // lê os logs da foto e guarda a ferida de cada lutador
    const me = ctx.myRole === 'host' ? 'p1' : 'p2';
    const foe = me === 'p1' ? 'p2' : 'p1';

    renderStage(me, foe);
    renderHud('hud-foe', foe, false);
    renderHud('hud-me', me, true);
    renderBoxes();
    renderCues(me);
    renderArena();
    renderJuice(me, foe);              // efeitos derivados do snapshot (host e convidado veem o mesmo)
    const logs = state.logs || [];
    const last = logs[logs.length - 1];
    const logKey = logs.length + ':' + (last ? last.t + '|' + last.m + '|' + last.c : '');
    if (logKey !== lastLogKey) {
        lastLogKey = logKey;
        const logArea = document.getElementById('log-area');
        if (logArea) logArea.innerHTML = logs.slice(-60).map(l => `<div style="border-bottom:1px solid #222; padding:2px 0; color:${l.c}">[${l.t}] ${l.m}</div>`).join('');
    }
}

// Chamada pelos DOIS lados quando o snapshot traz um vencedor (game.js).
export function showGameOver(winnerKey) {
    if (document.getElementById('gameover')) return;          // só uma vez por jogador
    state.running = false;
    sessionStorage.removeItem('pocketBattle');

    const isWinner = (ctx.myRole === 'host' ? 'p1' : 'p2') === winnerKey;
    const color = isWinner ? '#f1c40f' : '#e74c3c';
    const btn = `padding:14px 26px; font-size:1.1rem; background:#222; color:white; border:2px solid ${color}; border-radius:10px; cursor:pointer;`;
    const overlay = document.createElement('div');
    overlay.id = 'gameover';
    overlay.style.cssText = 'position:absolute; inset:0; background:rgba(0,0,0,0.85); z-index:10000; display:flex; flex-direction:column; justify-content:center; align-items:center; text-align:center; gap:24px;';
    overlay.innerHTML = `
        <h1 style="color:${color}; font-size:clamp(1.8rem, 6vw, 3rem); text-shadow:2px 2px 10px black;">${isWinner ? '🏆 VOCÊ VENCEU!' : '💀 VOCÊ PERDEU!'}</h1>
        <div style="display:flex; gap:12px; flex-wrap:wrap; justify-content:center;">
            <button onclick="location.reload()" style="${btn}">Jogar de novo</button>
            <button onclick="location.replace('index.html')" style="${btn}">Menu</button>
        </div>`;
    document.getElementById('screen-arena').appendChild(overlay);
    victoryFlourish(overlay, isWinner);
}

// Chamado pelos botões ℹ️ do HUD: mostra o time inteiro daquele lado, com o HP de agora.
window.showInfo = (key, idx) => { const p = state[key]; if (p) showCharInfo(p.team, idx, { live: true }); };
