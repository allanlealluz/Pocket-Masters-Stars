// js/awaken-style.js — borda dourada para a habilidade desperta (botão da batalha e ficha de informações).
// Basta importar: o estilo é injetado uma vez. Dourado cintilante, igual ao trevo do canto das skins/Estrelar.
if (typeof document !== 'undefined' && !document.getElementById('awaken-style')) {
    const st = document.createElement('style');
    st.id = 'awaken-style';
    st.textContent = `
.skills .skill.awake{border:2px solid #ffd700;box-shadow:0 0 12px rgba(255,215,0,.45),inset 0 0 10px rgba(255,215,0,.15);animation:awaken-glow 2.4s ease-in-out infinite alternate}
.skills .skill.awake.ready{box-shadow:0 0 14px rgba(255,215,0,.65),inset 0 0 12px rgba(255,215,0,.25)}
@keyframes awaken-glow{0%,100%{border-color:#ffd700}50%{border-color:#ffea80;box-shadow:0 0 18px rgba(255,234,128,.6),inset 0 0 12px rgba(255,215,0,.3)}}
.skills .skill.awake .s-awake-icon{color:#ffd700;margin-right:2px}
.inf-skill.awake{border:2px solid #ffd700 !important;box-shadow:0 0 10px rgba(255,215,0,.35)}
.inf-skill.awake .inf-n{background:#3b2f00;color:#ffd700;border-color:#ffd700}
@media (prefers-reduced-motion:reduce){.skills .skill.awake{animation:none}}`;
    document.head.appendChild(st);
}
