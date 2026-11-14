// js/ui-steal.js — escolha da habilidade roubada. Abre uma lista com as skills válidas do pool
// (mesma regra de js/engine/steal.js) e manda a escolha no comando da skill.
import { state } from '../game/state.js';
import { stealCfg, stealSides, stealPool } from '../engine/steal.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const KEY = { a: 'p1', b: 'p2' };
const SIDE = { p1: 'a', p2: 'b' };
const ICON = { dmg: '⚔️', heal: '💚', buff: '⬆️', debuff: '⬇️' };
let overlay = null;

function close() {
    overlay?.remove();
    overlay = null;
    document.removeEventListener('keydown', onKey);
}
function onKey(e) { if (e.key === 'Escape') close(); }

export function openStealPicker(key, idx) {
    const p = state[key];
    const actor = p?.team?.[p.activeIdx];
    const own = actor?.skills?.[idx];
    const cfg = stealCfg(own);
    const side = SIDE[key];
    if (!cfg || !side) return false;

    const sides = stealSides(cfg, side).map(s => ({ side: s, team: state[KEY[s]]?.team || [] }));
    const pool = stealPool(own, sides);
    if (!pool.length) return false;

    close();
    document.getElementById('info-modal')?.remove();     // não empilha com a ficha do personagem

    const ov = document.createElement('div');
    ov.id = 'info-modal';
    ov.className = 'steal-modal';
    ov.onclick = (ev) => { if (ev.target === ov) close(); };
    ov.innerHTML = `<div class="inf-card">
        <button class="inf-close" aria-label="Fechar">✕</button>
        <div class="inf-body">
            <h2 class="steal-title">🌀 Roubo de Habilidade</h2>
            <p class="steal-sub">Escolha a skill que vai ocupar o lugar de <b>${esc(own.name)}</b> por ${cfg.duration}s.
                O dono original <b>não perde</b> a habilidade.</p>
            <div class="steal-list">${pool.map((x, k) => `
                <button class="steal-pick" data-k="${k}" data-type="${esc(x.skill.type || '')}">
                    <span class="sp-ico">${ICON[x.skill.type] || '✨'}</span>
                    <span class="sp-body">
                        <b>${esc(x.skill.name)}</b>
                        <small>${esc(x.from)} · ${esc(x.skill.cost)} de energia${x.skill.channel ? ' · 🟣 roxa' : ''}${x.skill.chargeRequired ? ` · ⏳ ${x.skill.chargeRequired} cargas` : ''}</small>
                    </span>
                    <span class="sp-cost">${esc(x.skill.cost)} E</span>
                </button>`).join('')}</div>
            <p class="steal-tip">A skill roubada usa o seu ATK, crítico e buffs. Ao fim do tempo, ${esc(own.name)} volta ao normal.</p>
        </div>
    </div>`;
    ov.querySelector('.inf-close').onclick = close;
    ov.querySelectorAll('.steal-pick').forEach(btn => {
        btn.onclick = () => {
            const x = pool[Number(btn.dataset.k)];
            if (!x) return;
            close();
            window.clickSkill?.(key, idx, { side: x.side, char: x.char, slot: x.slot });
        };
    });
    document.body.appendChild(ov);
    document.addEventListener('keydown', onKey);
    overlay = ov;
    return true;
}

// a UI da batalha chama esta função pelo onclick do botão da skill
if (typeof window !== 'undefined') window.chooseSteal = (key, idx) => openStealPicker(key, idx);

