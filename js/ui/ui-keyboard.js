// js/ui/ui-keyboard.js — teclas 1..3 (ou o que o jogador configurou) acionam as habilidades,
// J/K/L alternam os lutadores da frente e U usa o Artefato. Tudo pela MESMA porta dos cliques
// (o pointerdown dos botões), então vale para habilidade normal, coringa, roubo e cópia — inclusive o
// caso em que o roubo/cópia abre a lista de escolha.
//
// As teclas podem ser reconfiguradas na página ⌨️ Controles (pages/controles.html),
// que salva em localStorage ("pocketKeybinds") e este arquivo lê de js/core/keybinds.js.
//
// triggerBattleAction() também é usado pelo controle (js/ui/ui-gamepad.js), para teclado e
// gamepad acionarem exatamente os mesmos botões e respeitarem os mesmos bloqueios.
//
// Sem efeito enquanto um modal estiver aberto (seletor do roubo/ficha) ou ao digitar num campo.
import { getKeybinds, parseKey, actionForKey } from '../core/keybinds.js';

const TAG = /^(INPUT|TEXTAREA|SELECT)$/;

const press = (el) => {
    if (!el) return false;
    el.classList.add('kb-press');
    setTimeout(() => el.classList.remove('kb-press'), 140);
    el.dispatchEvent(new Event('pointerdown', { bubbles: true, cancelable: true }));
    return true;
};

// Executa uma ação de combate (skill1..3, char1..3, prevChar, nextChar, aux) pela mesma
// porta dos cliques do HUD. Devolve true quando havia um botão válido para acionar.
export function triggerBattleAction(action) {
    if (typeof document === 'undefined' || !action) return false;
    if (document.getElementById('info-modal') || document.getElementById('gameover')) return false;   // modal de escolha / fim de jogo

    // skill1/skill2/skill3 -> botões de habilidade
    if (action.startsWith('skill')) {
        const idx = Number(action.slice('skill'.length)) - 1;
        const btn = document.querySelectorAll('#hud-me .skill')[idx];
        if (!btn) return false;
        return press(btn);
    }
    // char1/char2/char3 -> ícone do aliado na roster
    if (action.startsWith('char')) {
        const idx = Number(action.slice('char'.length)) - 1;
        const btn = document.querySelectorAll('#hud-me .team-icon')[idx];
        // só troca se for um aliado trocável (vivo, fora do Limbo e não é o da frente)
        if (!btn || btn.classList.contains('dead') || btn.classList.contains('limbo') || btn.classList.contains('active')) return false;
        return press(btn);
    }
    // prevChar/nextChar (controle) -> percorre os aliados trocáveis, pulando os mortos
    if (action === 'prevChar' || action === 'nextChar') {
        const icons = [...document.querySelectorAll('#hud-me .team-icon')];
        if (icons.length < 2) return false;
        const active = icons.findIndex(el => el.classList.contains('active'));
        const step = action === 'nextChar' ? 1 : -1;
        for (let n = 1; n <= icons.length; n++) {
            const idx = active < 0
                ? (step > 0 ? n - 1 : icons.length - n)
                : (active + step * n + icons.length) % icons.length;
            const btn = icons[idx];
            if (!btn || btn.classList.contains('dead') || btn.classList.contains('limbo') || btn.classList.contains('active')) continue;
            return press(btn);
        }
        return false;
    }
    // aux -> painel do artefato
    if (action === 'aux') {
        const btn = document.querySelector('#hud-me .aux');
        if (!btn) return false;
        return press(btn);
    }
    return false;
}

if (typeof document !== 'undefined' && !document.getElementById('ui-keyboard')) {
    const st = document.createElement('style');
    st.id = 'ui-keyboard';
    st.textContent = `.skills .skill.kb-press,#hud-me .team-icon.kb-press{outline:2px solid #f1c40f;outline-offset:1px;transform:scale(.92)}`;
    document.head.appendChild(st);

    const CFG = getKeybinds();                       // mapa atual; a página Controles reescreve se o jogador mudar

    document.addEventListener('keydown', (e) => {
        const k = parseKey(e.key);
        if (!k) return;
        const action = actionForKey(CFG, k);
        if (!action) return;
        if (e.repeat || (e.target && TAG.test(e.target.tagName || ''))) return;
        if (document.getElementById('info-modal') || document.getElementById('gameover')) return;   // modal de escolha / fim de jogo
        if (triggerBattleAction(action)) e.preventDefault();
    });
}
