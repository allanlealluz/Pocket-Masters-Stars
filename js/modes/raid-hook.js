// js/raid-hook.js — Fortaleza: tela de resultado da invasão (anexa-criada no diretório do Overlay #gameover).
// Espelha o coliseu-hook.js: intercepta o overlay, chama settleRaid(win) e troca o conteúdo do fim da luta.
import { isRaid, settleRaid, getRaidTarget } from './raid-run.js';

// Sincroniza a conta (registra o gancho que envia o progresso para o banco) quando for raid — boa prática igual aos outros modos.
if (isRaid()) import('../data/cloud.js').then(m => m.requireLogin()).catch(e => console.warn('[cloud]', e));

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n) => Number(n).toLocaleString('pt-BR');

function screenNpc(win, btn) {
    let result = null;
    let raid = null;
    try {
        raid = JSON.parse(sessionStorage.getItem('pocketNpcRaid') || 'null');
        const { applyNpcRaidResult } = requireNpcRaidSync();
        const { getProfile } = requireSaveSync();
        if (raid && applyNpcRaidResult && getProfile) {
            result = applyNpcRaidResult(getProfile(), raid, win, { simulated: false });
            sessionStorage.removeItem('pocketNpcRaid');
            import('../data/base-public.js').then(bp => bp.syncMyBase?.()).catch(() => {});
        }
    } catch (e) { console.warn('[raid-hook] npc settle falhou', e); }
    const isTerritory = raid?.kind === 'npc_territory';
    const place = isTerritory ? (raid.territoryName || raid.territoryId || 'território') : 'Fortaleza';
    const head = `<p style="margin:0;color:#ccc">🛡️ Defesa ${isTerritory ? `de ${esc(place)}` : 'da Fortaleza'} contra invasores NPC</p>`;
    const body = win
        ? `<p style="margin:0;font-size:1.5rem;color:#2ecc71">🏆 Você defendeu ${isTerritory ? esc(place) : 'sua base'}!</p>
           <p style="margin:0;color:#9a9ab0;font-size:.9rem">Os invasores foram repelidos.</p>`
        : isTerritory
            ? `<p style="margin:0;color:#ff9d9d">Os invasores NPC tomaram ${esc(place)}.</p>
               <p style="margin:0;color:#f1c40f;font-size:1.1rem">O território foi perdido.</p>`
            : `<p style="margin:0;color:#ff9d9d">Os invasores NPC romperam sua defesa.</p>
               <p style="margin:0;color:#f1c40f;font-size:1.1rem">Eles saquearam ${fmt(result?.coins || 0)} 🪙 do cofre.</p>`;
    return `${head}${body}
        <div style="display:flex; gap:12px; flex-wrap:wrap; justify-content:center;">
            <button onclick="location.replace('${isTerritory ? 'pages/dominacao.html' : 'pages/fortaleza.html'}')" style="${btn}">${isTerritory ? '🗺️ Voltar à Dominação' : '🏰 Voltar à Fortaleza'}</button>
        </div>`;
}

let _npcRaidMod = null;
let _saveMod = null;
function requireNpcRaidSync() {
    if (_npcRaidMod) return _npcRaidMod;
    // module may have been preloaded by hook init
    return _npcRaidMod || {};
}
function requireSaveSync() { return _saveMod || {}; }
async function preloadNpcRaid() {
    try { _npcRaidMod = await import('./npc-raid.js'); } catch (e) { console.warn('[raid-hook] npc-raid preload', e); }
    try { _saveMod = await import('../core/save.js'); } catch (e) { console.warn('[raid-hook] save preload', e); }
}
if (isRaid() && (['npc', 'npc_territory'].includes(getRaidTarget()?.kind) || getRaidTarget()?.npcRaid)) preloadNpcRaid();

async function screen(win, btn) {
    const r = await settleRaid(win);
    if (!r) return '';
    const head = `<p style="margin:0;color:#ccc">🏰 Invasão a ${esc(r.victim || 'uma base rival')}</p>`;
    const body = win
        ? `<p style="margin:0;font-size:1.5rem;color:#f1c40f">🏆 +${r.coins} 🪙${r.duplicate ? ' (🃏 duplicata → 400 🪙)' : r.auxId ? ' + 🎒 um artefato!' : ''}</p>
           <p style="margin:0;color:#ffeaa7;font-size:.9rem">A vítima só vai perceber quando abrir a Fortaleza dela.</p>`
        : `<p style="margin:0;color:#ff9d9d">A defesa daquela Fortaleza resistiu. Nenhum loot desta vez.</p>
           <p style="margin:0;color:#9a9ab0;font-size:.85rem">A dona da base vê a sua tentativa no histórico dela — ela sabe que você esteve lá.</p>`;
    // Ataque a vila/castelo rival sai da Dominação: o retorno principal volta ao mapa.
    const target = getRaidTarget();
    const fromDomination = target?.kind === 'territory' || !!target?.capture;
    const back = fromDomination
        ? `<button onclick="location.replace('pages/dominacao.html')" style="${btn}">🗺️ Voltar à Dominação</button>
           <button onclick="location.replace('pages/fortaleza.html')" style="${btn}">🏰 Fortaleza</button>`
        : `<button onclick="location.replace('pages/fortaleza.html')" style="${btn}">🏰 Voltar à Fortaleza</button>
           <button onclick="location.replace('pages/coliseu.html')" style="${btn}">🏟️ Coliseu</button>`;
    return `${head}${body}
        <div style="display:flex; gap:12px; flex-wrap:wrap; justify-content:center;">
            ${back}
        </div>`;
}

async function handle(overlay) {
    if (overlay.dataset.raid || !isRaid()) return;
    overlay.dataset.raid = '1';
    const win = /VENCEU/i.test(overlay.textContent);
    const btn = overlay.querySelector('button')?.getAttribute('style') || '';
    const target = getRaidTarget();
    const npcRaid = ['npc', 'npc_territory'].includes(target?.kind) || target?.npcRaid;
    let html = '';
    if (npcRaid) {
        await preloadNpcRaid();
        html = screenNpc(win, btn);
    } else {
        html = await screen(win, btn);
    }
    if (!html) return;
    const title = overlay.querySelector('h1');
    overlay.innerHTML = '';
    if (title) overlay.appendChild(title);
    overlay.insertAdjacentHTML('beforeend', html);
}

new MutationObserver(() => {
    const overlay = document.getElementById('gameover');
    if (overlay) handle(overlay);
}).observe(document.documentElement, { childList: true, subtree: true });
