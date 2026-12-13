// js/pages/seletor/team.js — seleção do time (cards) e barra fixa do rodapé.

import { state } from './state.js';
import { esc } from './util.js';
import { imgSrc } from '../../ui/img.js';
import { refreshSynergyUI } from './synergy-ui.js';

let onSend = () => {};

export function initTeamBar(sendCallback) {
    onSend = sendCallback;
    const btn = document.getElementById('btn-enviar');
    if (btn) {
        btn.onclick = () => onSend();
        btn.removeAttribute('onclick');
    }
    renderTeamBar();
}

export function canStart() {
    const n = state.team.length;
    return n >= state.flags.minTeam && n <= state.flags.maxTeam;
}

export function markSelectedCards() {
    const ids = new Set(state.team.map(c => c.id));
    document.querySelectorAll('.char-card').forEach(card => {
        card.classList.toggle('selected', ids.has(card.id.replace('card-', '')));
    });
    document.querySelectorAll('.aux-card').forEach(card => {
        card.classList.toggle('selected', !!state.aux && card.id === `aux-${state.aux.id}`);
    });
}

export function renderTeamBar() {
    const slots = document.getElementById('sel-team-slots');
    if (slots) {
        slots.innerHTML = '';
        for (let i = 0; i < 3; i++) {
            const char = state.team[i];
            const slot = document.createElement('div');
            slot.className = `team-slot ${char ? 'filled' : ''}`;

            if (char) {
                slot.innerHTML = `
                    <span class="slot-num">${i + 1}</span>
                    <img src="${esc(imgSrc(char))}" alt="${esc(char.name)}">
                    <button type="button" class="slot-x" aria-label="Remover ${esc(char.name)}">✕</button>`;
                slot.title = char.name;
                slot.style.cursor = 'pointer';
                slot.onclick = (event) => {
                    if (event.target.closest('.slot-x')) return;
                    document.getElementById(`card-${char.id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
                };
                slot.querySelector('.slot-x').onclick = () => removeFromTeam(i);
            } else {
                slot.innerHTML = `<span class="slot-num">${i + 1}</span><span class="empty-label">Sol${i + 1}</span>`;
            }
            slots.appendChild(slot);
        }
    }

    const counter = document.getElementById('sel-count');
    if (counter) counter.textContent = `${state.team.length}/3`;

    const hiddenCounter = document.getElementById('select-count');
    if (hiddenCounter) hiddenCounter.textContent = String(state.team.length);

    const btn = document.getElementById('btn-enviar');
    if (btn) btn.style.display = canStart() ? 'block' : 'none';

    markSelectedCards();
    try { refreshSynergyUI(); } catch (e) { console.warn('[synergy-ui]', e); }
}

export function toggleSelect(charId) {
    const index = state.team.findIndex(c => c.id === charId);
    if (index > -1) {
        state.team.splice(index, 1);
    } else {
        if (state.team.length >= state.flags.maxTeam) {
            alert('Sua equipe já está cheia! Desmarque um lutador para escolher outro.');
            return;
        }
        const char = state.allCharacters.find(c => c.id === charId);
        if (!char) return;
        if (char.__fatigued) {
            alert(`${char.name} está cansado e só pode participar de raids/Coliseu/Dominação novamente amanhã.`);
            return;
        }
        state.team.push(JSON.parse(JSON.stringify(char)));
    }
    renderTeamBar();
}

export function removeFromTeam(index) {
    if (!state.team[index]) return;
    state.team.splice(index, 1);
    renderTeamBar();
}

export function toggleAux(auxId) {
    if (state.aux && state.aux.id === auxId) {
        state.aux = null;
        markSelectedCards();
        return;
    }
    const aux = state.allAux.find(a => a.id === auxId);
    if (!aux) return;
    state.aux = JSON.parse(JSON.stringify(aux));
    markSelectedCards();
}

export function clearAux() {
    state.aux = null;
    markSelectedCards();
}
