// js/ui-transform.js — escolha do personagem da Transformação total (modo "escolha").
// Lista todos os participantes da batalha (Azul e Vermelho) e manda a escolha no comando da skill.
import { state } from '../game/state.js';
import { imgSrc } from './img.js';

if (typeof document !== 'undefined' && !document.getElementById('transform-style')) {
    const st = document.createElement('style');
    st.id = 'transform-style';
    st.textContent = `
.skills .skill.tf{border:2px solid #f39c12;box-shadow:0 0 12px rgba(243,156,18,.45)}
.skills .skill.tf .s-note{color:#ffd166;font-weight:800}
.skills .skill.tf.ready{box-shadow:0 0 0 1px rgba(243,156,18,.65),0 0 20px rgba(243,156,18,.8)}
#info-modal.transform-modal .inf-card{max-width:460px}
#info-modal.transform-modal .steal-title{color:#ffd166}`;
    document.head.appendChild(st);
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const KEY = { a: 'p1', b: 'p2' };
const SIDE = { p1: 'a', p2: 'b' };
let overlay = null;
let openedAt = 0;

function close() {
    overlay?.remove();
    overlay = null;
    document.removeEventListener('keydown', onKey);
}
function onKey(e) { if (e.key === 'Escape') close(); }

// Personagens que podem ser escolhidos: todos os vivos do seu time e todos os vivos do outro.
function listOf(key) {
    const mine = state[key]?.team || [];
    const otherKey = key === 'p1' ? 'p2' : 'p1';
    const foe = state[otherKey]?.team || [];
    return [
        ...mine.map((f, i) => ({ side: SIDE[key], f, sideLabel: 'Você' })),
        ...foe.map((f, i) => ({ side: SIDE[otherKey], f, sideLabel: 'Inimigo' }))
    ].filter(x => x.f?.alive !== false && (x.f?.hp ?? 0) > 0);
}

// A grade de skills usa isto para esconder o botão de escolha quando não há ninguém para transformar (impossível ter lista vazia, pois seu time sempre existe).
export const transformHasTargets = (key) => listOf(key).length > 0;

function transformContext(key, idx) {
    const p = state[key];
    const actor = p?.team?.[p.activeIdx];
    const own = actor?.skills?.[idx];
    if (!own) return null;
    const isChoice = (own.effects || []).some(e => e && e.type === 'transform' && e.intoMode === 'choice');
    if (!isChoice) return null;
    return { p, own, list: listOf(key) };
}

// grade de skills usa isto para esconder o botão de escolha quando não há ninguém para transformar (impossível ter lista vazia, pois seu time sempre existe).
export const transformChoose = (key, idx) => transformContext(key, idx);

export function openTransformPicker(key, idx) {
    const ctx = transformContext(key, idx);
    if (!ctx || !ctx.list.length) return false;
    const { own, list } = ctx;

    close();
    document.getElementById('info-modal')?.remove();     // não empilha com a ficha do personagem do lutador
    openedAt = Date.now();

    const ov = document.createElement('div');
    ov.id = 'info-modal';
    ov.className = 'transform-modal';
    let downOnBackdrop = false;
    ov.onmousedown = (ev) => { downOnBackdrop = ev.target === ov; };
    ov.onclick = (ev) => { if (ev.target === ov && downOnBackdrop) close(); downOnBackdrop = false; };
    ov.innerHTML = `<div class="inf-card">
        <button class="inf-close" aria-label="Fechar">✕</button>
        <div class="inf-body">
            <h2 class="steal-title">✨ Transformação</h2>
            <p class="steal-sub">Escolha em quem <b>${esc(own.name)}</b> se transforma. Você herda o nível/atributos do escolhido e fica <b>${esc(own.duration || 0)}s</b> com essa forma.</p>
            <div class="steal-list">${list.map((x, k) => `
                <button class="steal-pick" data-k="${k}">
                    <span class="sp-ico"><img src="${esc(imgSrc(x.f))}" alt="" loading="lazy" decoding="async" style="width:44px;height:44px;border-radius:8px;object-fit:cover"></span>
                    <span class="sp-body">
                        <b>${esc(x.f.name)}</b>
                        <small>${esc((x.f.types || []).join(' / '))}${x.sideLabel === 'Inimigo' ? ' · oponente' : ' · você'}</small>
                    </span>
                    <span class="sp-cost">${x.sideLabel === 'Inimigo' ? 'Inimigo' : 'Você'}</span>
                </button>`).join('')}</div>
            <p class="steal-tip">Uma forma por vez. Ao fim da duração, volta ao normal.</p>
        </div>
    </div>`;
    ov.querySelector('.inf-close').onclick = close;
    ov.querySelectorAll('.steal-pick').forEach(btn => {
        let down = false;
        btn.onmousedown = () => { down = true; };
        btn.onclick = (ev) => {
            const keyboard = ev.detail === 0;
            if ((!keyboard && !down) || Date.now() - openedAt < 350) { down = false; return; }
            const x = list[Number(btn.dataset.k)];
            if (!x) return;
            close();
            window.clickSkill?.(key, idx, { into: x.f.id, intoSide: x.side });
        };
    });
    document.body.appendChild(ov);
    document.addEventListener('keydown', onKey);
    overlay = ov;
    return true;
}

// a UI da batalha chama esta função pelo onmousedown/ontouchstart do botão da skill
if (typeof window !== 'undefined') window.chooseTransform = (key, idx) => openTransformPicker(key, idx);
