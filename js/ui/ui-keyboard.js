// js/ui-keyboard.js — teclas 1/2/3 acionam as skills do seu lutador, igual tocar no botão da tela.
// Usa o MESMO caminho dos toques (o mousedown do botão), então vale para habilidade normal,
// coringa, roubo e cópia — incluindo o caso em que o roubo/cópia abre a lista de escolha.
// Sem efeito enquanto um modal estiver aberto (seletor do roubo/ficha) ou ao digitar num campo.
if (typeof document !== 'undefined' && !document.getElementById('ui-keyboard')) {
    const st = document.createElement('style');
    st.id = 'ui-keyboard';
    st.textContent = `.skills .skill.kb-press{outline:2px solid #f1c40f;outline-offset:1px;transform:scale(.97)}`;
    document.head.appendChild(st);

    const KEYS = new Set(['1', '2', '3']);
    const TAG = /^(INPUT|TEXTAREA|SELECT)$/;
    document.addEventListener('keydown', (e) => {
        if (e.repeat || !KEYS.has(e.key)) return;
        if (e.target && TAG.test(e.target.tagName || '')) return;      // digitando em campos
        if (document.getElementById('info-modal') || document.getElementById('gameover')) return;  // seletor aberto / fim de jogo
        const btn = document.querySelectorAll('#hud-me .skill')[Number(e.key) - 1];
        if (!btn) return;
        e.preventDefault();
        btn.classList.add('kb-press');                               // feedback visual do "aperto"
        setTimeout(() => btn.classList.remove('kb-press'), 140);
        btn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    });
}
