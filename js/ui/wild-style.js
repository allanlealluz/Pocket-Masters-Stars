// js/wild-style.js — borda diferente para a skill CORINGA (botão da batalha e ficha de informações).
// Basta importar: o estilo é injetado uma vez. Rosa tracejado que pisca para dourado (a roxa é a de canalizar).
if (typeof document !== 'undefined' && !document.getElementById('wild-style')) {
    const st = document.createElement('style');
    st.id = 'wild-style';
    st.textContent = `
.skills .skill.wild{border:2px dashed #ff4fd8;box-shadow:0 0 12px rgba(255,79,216,.5);animation:wild-glow 2.2s ease-in-out infinite;animation-delay:var(--ph,0s)}
.skills .skill.wild .s-note{color:#ff9bea;font-weight:800}
.skills .skill.wild.ready{box-shadow:0 0 0 1px rgba(255,79,216,.7),0 0 20px rgba(255,79,216,.85)}
@keyframes wild-glow{0%,100%{border-color:#ff4fd8}50%{border-color:#ffc247;box-shadow:0 0 16px rgba(255,194,71,.6)}}
.inf-skill.wild{border:2px dashed #ff4fd8 !important;box-shadow:0 0 10px rgba(255,79,216,.35)}
/* marcador da skill coringa na barra de energia */
.e-mark.wild{box-shadow:0 0 0 2px #ff4fd8,0 0 8px rgba(255,79,216,.7)}
@media (prefers-reduced-motion:reduce){.skills .skill.wild{animation:none}}`;
    document.head.appendChild(st);
}