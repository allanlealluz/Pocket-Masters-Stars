// js/ui-keyboard.js — teclas 1..3 (ou o que o jogador configurou) acionam as habilidades,
// J/K/L alternam os lutadores da frente e U usa o Artefato. Tudo pela MESMA porta dos cliques
// (o mousedown dos botões), então vale para habilidade normal, coringa, roubo e cópia — inclusive o
// caso em que o roubo/cópia abre a lista de escolha.
//
// As teclas podem ser reconfiguradas na página ⌨️ Controles (pages/controles.html),
// que salva em localStorage ("pocketKeybinds") e este arquivo lê de js/core/keybinds.js.
//
// Sem efeito enquanto um modal estiver aberto (seletor do roubo/ficha) ou ao digitar num campo.
import { getKeybinds, parseKey, actionForKey } from '../core/keybinds.js';

if (typeof document !== 'undefined' && !document.getElementById('ui-keyboard')) {
    const st = document.createElement('style');
    st.id = 'ui-keyboard';
    st.textContent = `.skills .skill.kb-press,#hud-me .team-icon.kb-press{outline:2px solid #f1c40f;outline-offset:1px;transform:scale(.92)}`;
    document.head.appendChild(st);

    const CFG = getKeybinds();                       // mapa atual; a página Controles reescreve se o jogador mudar
    const TAG = /^(INPUT|TEXTAREA|SELECT)$/;

    const press = (el) => {
        if (!el) return;
        el.classList.add('kb-press');
        setTimeout(() => el.classList.remove('kb-press'), 140);
        el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    };

    document.addEventListener('keydown', (e) => {
        const k = parseKey(e.key);
        if (!k) return;
        const action = actionForKey(CFG, k);
        if (!action) return;
        if (e.repeat || (e.target && TAG.test(e.target.tagName || ''))) return;
        if (document.getElementById('info-modal') || document.getElementById('gameover')) return;   // modal de escolha / fim de jogo

        // skill1/skill2/skill3 -> botões de habilidade
        if (action.startsWith('skill')) {
            const idx = Number(action.slice('skill'.length)) - 1;
            const btn = document.querySelectorAll('#hud-me .skill')[idx];
            if (!btn) return;
            e.preventDefault();
            press(btn);
            return;
        }
        // char1/char2/char3 -> ícone do aliado na roster
        if (action.startsWith('char')) {
            const idx = Number(action.slice('char'.length)) - 1;
            const btn = document.querySelectorAll('#hud-me .team-icon')[idx];
            if (!btn) return;
            // só troca se for um aliado trocável (vivo e não é o da frente: o botão já respeita isso)
            if (btn.classList.contains('dead') || btn.classList.contains('active')) return;
            e.preventDefault();
            press(btn);
            return;
        }
        // aux -> painel do artefato
        if (action === 'aux') {
            const btn = document.querySelector('#hud-me .aux');
            if (!btn) return;
            e.preventDefault();
            press(btn);
            return;
        }
    });
}
