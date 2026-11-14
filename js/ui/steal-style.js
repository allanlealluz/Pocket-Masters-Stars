// js/ui/steal-style.js — visual da skill de ROUBO (botão da batalha e ficha de informações).
// Basta importar: o estilo é injetado uma vez. Verde-esmeralda = pode escolher; dourado = slot roubado.
if (typeof document !== 'undefined' && !document.getElementById('steal-style')) {
    const st = document.createElement('style');
    st.id = 'steal-style';
    st.textContent = `
.skills .skill.steal{border:2px solid #1dd1a1;box-shadow:0 0 12px rgba(29,209,161,.45)}
.skills .skill.steal .s-note{color:#7bedce;font-weight:800}
.skills .skill.steal.ready{box-shadow:0 0 0 1px rgba(29,209,161,.65),0 0 20px rgba(29,209,161,.75)}
.skills .skill.copy{border:2px solid #54a0ff;box-shadow:0 0 12px rgba(84,160,255,.45)}
.skills .skill.copy .s-note{color:#a8ccff;font-weight:800}
.skills .skill.copy.ready{box-shadow:0 0 0 1px rgba(84,160,255,.65),0 0 20px rgba(84,160,255,.75)}
.skills .skill.locked{opacity:.62;filter:grayscale(.5)}
.skills .skill.locked .s-note{color:#ff9f9f;font-weight:800}
.skills .skill.stolen{border:2px dashed #f6b93b;box-shadow:0 0 12px rgba(246,185,59,.55);animation:stolen-glow 1.4s ease-in-out infinite alternate}
.skills .skill.stolen .s-note{color:#ffe08a;font-weight:800}
@keyframes stolen-glow{from{box-shadow:0 0 8px rgba(246,185,59,.35)}to{box-shadow:0 0 20px rgba(246,185,59,.8)}}
.inf-skill.steal{border:2px solid #1dd1a1 !important;box-shadow:0 0 10px rgba(29,209,161,.35)}
.inf-skill.copy{border:2px solid #54a0ff !important;box-shadow:0 0 10px rgba(84,160,255,.35)}
.inf-skill.locked{opacity:.72;border-color:#ff5e57 !important}
/* escolha da skill roubada/copiada (js/ui-steal.js) */
#info-modal.steal-modal .inf-card{max-width:460px}
.steal-title{margin:0 40px 4px 0;font-size:1.2rem;color:#7bedce}
#info-modal.copy-modal .steal-title{color:#a8ccff}
.steal-sub{margin:0 0 12px;font-size:.8rem;color:#aab;line-height:1.45}
.steal-list{display:grid;gap:8px}
.steal-pick{display:flex;align-items:center;gap:10px;width:100%;padding:10px;text-align:left;background:#1c1e26;
    border:1px solid #2c2f3a;border-left:4px solid #1dd1a1;border-radius:10px;color:#e1e1e6;cursor:pointer;transition:transform .1s,background .1s}
.steal-pick:hover{background:#20302c;border-color:#1dd1a1;transform:translateY(-1px)}
.steal-pick[data-type="dmg"]{border-left-color:#ff5e57}
.steal-pick[data-type="heal"]{border-left-color:#2ecc71}
.steal-pick[data-type="buff"]{border-left-color:#f6b93b}
.steal-pick[data-type="debuff"]{border-left-color:#a55eea}
.sp-ico{font-size:1.3rem;line-height:1}
.sp-body{flex:1;display:flex;flex-direction:column;gap:2px;min-width:0}
.sp-body b{font-size:.92rem}
.sp-body small{font-size:.68rem;color:#8b8b99;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sp-cost{font-family:monospace;font-size:.8rem;color:#00d2d3}
.steal-tip{margin:10px 0 0;font-size:.7rem;color:#8b8b99;text-align:center}
@media (prefers-reduced-motion:reduce){.skills .skill.stolen{animation:none}}`;
    document.head.appendChild(st);
}
