// js/ui.js — orquestrador: só junta os módulos. Cada pedaço da tela fica no seu arquivo.
import { state, ctx } from './state.js';
import { renderStage } from './ui-stage.js';
import { renderHud } from './ui-hud.js';
import { renderBoxes } from './ui-drops.js';
import { sendSync } from './network.js';

export { renderBoxes };

export function log(msg, cls) {
    const c = cls === 'l-dmg' ? '#ff7675' : cls === 'l-heal' ? '#55efc4' : cls === 'l-buff' ? '#f6b93b' : '#aaa';
    state.logs.unshift({ t: new Date().toLocaleTimeString().slice(0, 5), m: msg, c, ts: Date.now() });
    if (state.logs.length > 20) state.logs.pop();
}

export function render() {
    if (!state.running) return;
    const me = ctx.myRole === 'host' ? 'p1' : 'p2';
    const foe = me === 'p1' ? 'p2' : 'p1';

    renderStage(me, foe);              // arena com os lutadores
    renderHud('hud-foe', foe, false);  // oponente em cima (compacto)
    renderHud('hud-me', me, true);     // você embaixo (com skills)
    renderBoxes();
    document.getElementById('log-area').innerHTML =
        state.logs.map(l => `<div style="border-bottom:1px solid #222; padding:2px 0; color:${l.c}">[${l.t}] ${l.m}</div>`).join('');
}

// Chamada pelos DOIS lados: por quem causou a vitória (combat.js) e por quem recebe o SYNC com state.winner.
export function showGameOver(winnerKey) {
    if (document.getElementById('gameover')) return;          // só uma vez por jogador
    state.running = false;
    state.winner = winnerKey;                                  // vai junto no SYNC para o outro jogador
    sendSync();

    const isWinner = (ctx.myRole === 'host' ? 'p1' : 'p2') === winnerKey;
    const color = isWinner ? '#f1c40f' : '#e74c3c';
    const btn = `padding:14px 26px; font-size:1.1rem; background:#222; color:white; border:2px solid ${color}; border-radius:10px; cursor:pointer;`;
    const overlay = document.createElement('div');
    overlay.id = 'gameover';
    overlay.style.cssText = 'position:absolute; inset:0; background:rgba(0,0,0,0.85); z-index:10000; display:flex; flex-direction:column; justify-content:center; align-items:center; text-align:center; gap:24px;';
    overlay.innerHTML = `
        <h1 style="color:${color}; font-size:3rem; text-shadow:2px 2px 10px black;">${isWinner ? '🏆 VOCÊ VENCEU!' : '💀 VOCÊ PERDEU!'}</h1>
        <div style="display:flex; gap:12px;">
            <button onclick="location.reload()" style="${btn}">Jogar de novo</button>
            <button onclick="location.href='index.html'" style="${btn}">Menu</button>
        </div>`;
    document.getElementById('screen-arena').appendChild(overlay);
}