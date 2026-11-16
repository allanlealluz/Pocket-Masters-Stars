// js/ui-steal.js — escolha da habilidade roubada. Abre uma lista com as skills válidas do pool
// (mesma regra de js/engine/steal.js) e manda a escolha no comando da skill.
import { state } from '../game/state.js';
import { stealCfg, stealSides, stealPool, COPY_COST_MULT } from '../engine/steal.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const KEY = { a: 'p1', b: 'p2' };
const SIDE = { p1: 'a', p2: 'b' };
const ICON = { dmg: '⚔️', heal: '💚', buff: '⬆️', debuff: '⬇️' };
let overlay = null;
let openedAt = 0;

function close() {
    overlay?.remove();
    overlay = null;
    document.removeEventListener('keydown', onKey);
}
function onKey(e) { if (e.key === 'Escape') close(); }

// Pool atual + config do roubo. Devolve null se o slot não é um roubo válido.
function stealContext(key, idx) {
    const p = state[key];
    const actor = p?.team?.[p.activeIdx];
    const own = actor?.skills?.[idx];
    const cfg = stealCfg(own);
    const side = SIDE[key];
    if (!cfg || !side) return null;
    const sides = stealSides(cfg, side).map(s => ({ side: s, team: state[KEY[s]]?.team || [] }));
    const pool = stealPool(own, sides, { side, char: p.activeIdx });
    return { p, own, cfg, pool };
}

// A grade de skills usa isto para mostrar "SEM ALVO" quando não há o que roubar.
export const stealHasTargets = (key, idx) => (stealContext(key, idx)?.pool.length || 0) > 0;

export function openStealPicker(key, idx) {
    const ctx = stealContext(key, idx);
    if (!ctx || !ctx.pool.length) return false;
    const { own, cfg, pool } = ctx;

    close();
    document.getElementById('info-modal')?.remove();     // não empilha com a ficha do personagem
    openedAt = Date.now();                               // ignora o "clique fantasma" do toque que abriu a lista

    const ov = document.createElement('div');
    ov.id = 'info-modal';
    ov.className = cfg.mode === 'copy' ? 'steal-modal copy-modal' : 'steal-modal';
    // fecha no fundo só quando o toque/mouse COMEÇOU no fundo: o clique que sobra do
    // toque que abriu a lista (que começou no botão da skill) não fecha nada.
    let downOnBackdrop = false;
    ov.onmousedown = (ev) => { downOnBackdrop = ev.target === ov; };
    ov.onclick = (ev) => { if (ev.target === ov && downOnBackdrop) close(); downOnBackdrop = false; };
    ov.innerHTML = `<div class="inf-card">
        <button class="inf-close" aria-label="Fechar">✕</button>
        <div class="inf-body">
            <h2 class="steal-title">${cfg.mode === 'copy' ? '📋 Cópia de Habilidade' : '🌀 Roubo de Habilidade'}</h2>
            <p class="steal-sub">Escolha a skill que vai ocupar o lugar de <b>${esc(own.name)}</b> por ${cfg.duration}s.
                ${cfg.mode === 'copy'
                    ? 'O dono original continua com ela e pode usá-la normalmente.'
                    : 'O dono original <b>não consegue usar</b> essa skill enquanto você a tiver.'}</p>
            <div class="steal-list">${pool.map((x, k) => {
                // no modo cópia, o desconto aparece no custo da skill copiada
                const cost = cfg.mode === 'copy' ? Math.max(1, Math.round((Number(x.skill.cost) || 0) * COPY_COST_MULT)) : Number(x.skill.cost) || 0;
                return `
                <button class="steal-pick" data-k="${k}" data-type="${esc(x.skill.type || '')}">
                    <span class="sp-ico">${ICON[x.skill.type] || '✨'}</span>
                    <span class="sp-body">
                        <b>${esc(x.skill.name)}</b>
                        <small>${esc(x.from)} · ${cost} de energia${cfg.mode === 'copy' ? ' (−25%)' : ''}${x.skill.channel ? ' · 🟣 roxa' : ''}${x.skill.chargeRequired ? ` · ⏳ ${x.skill.chargeRequired} cargas` : ''}</small>
                    </span>
                    <span class="sp-cost">${cost} E</span>
                </button>`;
            }).join('')}</div>
            <p class="steal-tip">A skill ${cfg.mode === 'copy' ? `copiada custa 25% menos e usa` : 'roubada usa'} o seu ATK, crítico e buffs. Ao fim do tempo, ${esc(own.name)} volta ao normal.</p>
        </div>
    </div>`;
    ov.querySelector('.inf-close').onclick = close;
    ov.querySelectorAll('.steal-pick').forEach(btn => {
        let down = false;
        btn.onmousedown = () => { down = true; };
        btn.onclick = (ev) => {
            const keyboard = ev.detail === 0;
            // só escolhe se o clique começou na própria opção e depois do "clique fantasma"
            if ((!keyboard && !down) || Date.now() - openedAt < 350) { down = false; return; }
            const x = pool[Number(btn.dataset.k)];
            if (!x) return;
            close();
            window.clickSkill?.(key, idx, { steal: { side: x.side, char: x.char, slot: x.slot } });
        };
    });
    document.body.appendChild(ov);
    document.addEventListener('keydown', onKey);
    overlay = ov;
    return true;
}

// a UI da batalha chama esta função pelo onmousedown/ontouchstart do botão da skill
if (typeof window !== 'undefined') window.chooseSteal = (key, idx) => openStealPicker(key, idx);

