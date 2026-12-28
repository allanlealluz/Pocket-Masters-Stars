// js/modes/npc-raid-global.js — verificação global de invasões NPC.
// Mostra aviso compacto em qualquer página; em batalha não bloqueia. Auto-simula se ignorado/offline catch-up.
import { getProfile, saveProfile } from '../core/save.js';
import { getCharacters, getNpcs } from '../data/catalog.js';
import { imgSrc } from '../ui/img.js';
import { maybeCreatePendingNpcRaid, simulateNpcRaid, getPendingNpcRaid, NPC_RAID_AUTO_MS, NPC_RAID_MIN_MS } from './npc-raid.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n) => Number(n).toLocaleString('pt-BR');
let catalog = null;
let timer = null;
let autoTimer = null;
let busy = false;

function isBattlePage() {
    const inFight = /luta\.html/i.test(location.pathname) || !!document.getElementById('screen-arena');
    if (!inFight) return false;
    const over = document.getElementById('gameover');
    return !(over && getComputedStyle(over).display !== 'none');
}
function isFortalezaPage() { return /fortaleza\.html/i.test(location.pathname); }

async function ensureCatalog() {
    if (catalog) return catalog;
    const [c, n] = await Promise.all([getCharacters().catch(() => ({ list: [] })), getNpcs().catch(() => ({ list: [] }))]);
    catalog = [...(c?.list || []), ...(n?.list || [])];
    return catalog;
}

function removeBanner() {
    document.getElementById('npc-raid-banner')?.remove();
    if (autoTimer) { clearTimeout(autoTimer); autoTimer = null; }
}

function toast(msg) {
    const t = document.getElementById('toast');
    if (t) { t.textContent = msg; t.style.display = 'block'; setTimeout(() => { t.style.display = 'none'; }, 3500); }
}

function renderBanner(raid) {
    if (document.getElementById('npc-raid-banner')) return;
    const battle = isBattlePage();
    const team = Array.isArray(raid.attackerTeam) ? raid.attackerTeam : [];
    const teamHtml = team.map(c => `<span style="display:inline-flex;gap:4px;align-items:center;padding:2px 6px;border-radius:999px;background:rgba(255,255,255,.06);font-size:.72rem;color:#ddd">
        <img src="${esc(imgSrc(c))}" alt="" style="width:16px;height:16px;border-radius:50%;object-fit:cover;background:#333" onerror="this.style.display='none'">
        ${esc(c.name || '???')} Nv${Math.max(1, Number(c.level || 1))}
    </span>`).join('');
    const diff = raid.difficultyLabel || 'Moderado';
    const isTerritory = raid.kind === 'npc_territory' && !!raid.territoryId;
    const targetLabel = isTerritory ? `Território ${raid.territoryName || raid.territoryId}` : 'Fortaleza';
    const wrap = document.createElement('div');
    wrap.id = 'npc-raid-banner';
    wrap.style.cssText = `position:fixed;${battle ? 'top:8px;left:8px;right:8px;max-width:520px;' : 'right:16px;bottom:16px;max-width:420px;'}z-index:10000;background:rgba(26,26,36,.96);border:1px solid rgba(241,196,15,.45);box-shadow:0 10px 30px rgba(0,0,0,.45);border-radius:12px;padding:${battle ? '8px 10px' : '12px'};color:#eee;font-family:inherit;backdrop-filter:blur(4px);`;
    wrap.innerHTML = `
        <div style="display:flex;gap:8px;align-items:flex-start;justify-content:space-between;">
            <div style="min-width:0">
                <div style="font-weight:700;font-size:${battle ? '.85rem' : '.95rem'};color:#f1c40f">⚔️ ${esc(targetLabel)} sob ataque NPC</div>
                <div style="font-size:${battle ? '.72rem' : '.8rem'};color:#bbb;margin-top:2px">Dificuldade: <b>${esc(diff)}</b>${isTerritory ? ' · se perder, o território é tomado' : ''}. ${battle ? 'Defenda após a luta ou simule.' : 'Defenda agora ou deixe simular.'}</div>
                ${battle ? '' : `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">${teamHtml || ''}</div>`}
            </div>
            <button id="npc-raid-banner-close" style="background:none;border:none;color:#999;font-size:1rem;cursor:pointer;line-height:1">✕</button>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:${battle ? '6px' : '10px'};justify-content:flex-end">
            ${battle ? '' : `<button id="npc-raid-banner-fort" style="padding:6px 10px;border-radius:8px;border:1px solid rgba(255,255,255,.15);background:#222;color:#ddd;cursor:pointer;font-size:.78rem">Fortaleza</button>`}
            <button id="npc-raid-banner-sim" style="padding:6px 10px;border-radius:8px;border:1px solid rgba(255,255,255,.15);background:#222;color:#ddd;cursor:pointer;font-size:.78rem">Simular</button>
            ${battle ? `<span style="font-size:.72rem;color:#8b8b99;align-self:center">Defesa manual disponível fora da batalha</span>` : `<button id="npc-raid-banner-def" style="padding:6px 10px;border-radius:8px;border:none;background:#f1c40f;color:#111;font-weight:700;cursor:pointer;font-size:.78rem">Defender agora</button>`}
        </div>`;
    document.body.appendChild(wrap);

    wrap.querySelector('#npc-raid-banner-close').onclick = () => removeBanner();
    wrap.querySelector('#npc-raid-banner-sim').onclick = () => {
        const p = getProfile();
        const r = simulateNpcRaid(p, raid);
        removeBanner();
        const msg = r.defenderWon
            ? '🛡️ Invasão NPC repelida (simulada).'
            : (r.campDestroyed ? `⚠️ Invasão NPC: acampamento destruído em ${raid.territoryName || raid.territoryId} — a região ficou sem defesa reforçada.`
                : r.territoryLost ? `⚠️ Invasão NPC: você perdeu o território ${raid.territoryName || raid.territoryId}.`
                    : `⚠️ Invasão NPC: ${fmt(r.coins)} 🪙 saqueado(s) do cofre.`);
        toast(msg);
        import('../data/base-public.js').then(bp => bp.syncMyBase?.()).catch(() => {});
        if (isFortalezaPage()) setTimeout(() => location.reload(), 350);
    };
    const fort = wrap.querySelector('#npc-raid-banner-fort');
    if (fort) fort.onclick = () => { location.href = 'pages/fortaleza.html'; };
    const def = wrap.querySelector('#npc-raid-banner-def');
    if (def) def.onclick = async () => {
        removeBanner();
        try {
            const rr = await import('./raid-run.js');
            const target = {
                uid: 'npc', username: 'Invasores NPC',
                kind: isTerritory ? 'npc_territory' : 'npc',
                npcRaid: true, guards: raid.attackers, worldId: raid.worldId,
                territoryId: raid.territoryId || null, territoryName: raid.territoryName || null,
                vault: 0, exposed: [], defenseAux: null
            };
            rr.setRaidTarget(target);
            rr.startRaidRun(target);
            sessionStorage.setItem('pocketMode', 'raid');
            sessionStorage.setItem('pocketNpcRaid', JSON.stringify(raid));
            location.href = 'pages/seletor.html?modo=raid';
        } catch (e) { console.warn('[npc-raid-global] defender', e); toast('Não consegui iniciar a defesa.'); }
    };

    const scheduleAuto = () => {
        const age = Date.now() - Number(raid.createdAt || raid.at || Date.now());
        const remaining = Math.max(5000, NPC_RAID_AUTO_MS - age);
        if (autoTimer) clearTimeout(autoTimer);
        autoTimer = setTimeout(() => {
            const pending = getPendingNpcRaid();
            if (!pending || pending.id !== raid.id) return;
            if (isBattlePage()) { scheduleAuto(); return; } // em batalha, espera terminar
            const p = getProfile();
            const r = simulateNpcRaid(p, pending);
            removeBanner();
            const msg = r.defenderWon
                ? '🛡️ Invasão NPC auto-simulada: defesa venceu.'
                : (r.campDestroyed ? `⚠️ Invasão NPC auto-simulada: acampamento destruído em ${pending.territoryName || pending.territoryId} — região sem defesa reforçada.`
                    : r.territoryLost ? `⚠️ Invasão NPC auto-simulada: você perdeu o território ${pending.territoryName || pending.territoryId}.`
                        : `⚠️ Invasão NPC auto-simulada: ${fmt(r.coins)} 🪙 saqueado(s) do cofre.`);
            toast(msg, !r.defenderWon);
            import('../data/base-public.js').then(bp => bp.syncMyBase?.()).catch(() => {});
            if (isFortalezaPage() || isDominacaoPage()) setTimeout(() => location.reload(), 350);
        }, remaining);
    };
    scheduleAuto();
}

export async function checkNpcRaidGlobal() {
    if (busy) return;
    busy = true;
    try {
        const p = getProfile();
        if (!p?.baseDone) return;
        let raid;
        if (p.base.pendingNpcRaid) {
            raid = maybeCreatePendingNpcRaid();
        } else {
            const last = Number(p.base.lastNpcRaidAt) || 0;
            if (!last || Date.now() - last >= NPC_RAID_MIN_MS) {
                const cat = await ensureCatalog();
                raid = maybeCreatePendingNpcRaid(cat);
            }
        }
        // Aviso único das invasões NPC simuladas em lote (catch-up offline): mostra e consome.
        const pNow = getProfile();
        const catchup = pNow.base.lastCatchup;
        if (catchup) {
            pNow.base.lastCatchup = null;
            saveProfile(pNow);
            toast(`⚔️ ${catchup.raids} invasão(ões) NPC enquanto você estava fora: ${fmt(catchup.coins)} 🪙 saqueado(s)${catchup.damage ? ` · ${catchup.damage} de durabilidade nas defesas` : ''}.`);
        }
        if (raid) renderBanner(raid);
        else removeBanner();
    } catch (e) { console.warn('[npc-raid-global]', e); }
    finally { busy = false; }
}

function init() {
    if (window.__npcRaidGlobalInit) return;
    window.__npcRaidGlobalInit = true;
    const run = () => { checkNpcRaidGlobal(); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run, { once: true });
    else run();
    timer = setInterval(run, 60 * 1000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) run(); });
}

init();