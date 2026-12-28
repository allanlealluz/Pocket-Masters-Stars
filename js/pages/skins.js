// js/pages/skins.js — Skins: compre com poeira estelar e ative por personagem.
// Duplicados vindos de baú dão 1 poeira estelar (ver js/core/save.js -> buyChest).
import { getProfile, buySkin, activateSkin } from '../core/save.js';
import { getCharacters, getSkins } from '../data/catalog.js';
import { getSeasonalEvent } from '../data/seasonal-events.js';
import { topbar, refreshCoins, esc } from '../ui/meta-ui.js';
import { imgSrc } from '../ui/img.js';
import { requireLogin } from '../data/cloud.js';

const $ = (id) => document.getElementById(id);
const toast = (msg) => {
    let t = document.getElementById('toast');
    if (!t) {
        t = document.createElement('div');
        t.id = 'toast';
        t.style.cssText = 'position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:1000;max-width:92%;padding:10px 18px;border-radius:10px;background:var(--surface2);border:1px solid var(--cyan);color:#ffeaa7;font:600 .85rem "Segoe UI",sans-serif;text-align:center;box-shadow:0 6px 18px rgba(0,0,0,.5)';
        document.body.appendChild(t);
    }
    t.textContent = msg;
    t.style.opacity = '1';
    clearTimeout(t._timer);
    t._timer = setTimeout(() => { t.style.opacity = '0'; }, 3500);
};

await requireLogin();      // a conta guarda a sua poeira estelar e a skin ativa de cada personagem
$('top').innerHTML = topbar('skins');

let catalog = [], skins = [];
const byChar = (id) => catalog.find(c => c.id === id) || null;

function cardHtml(s) {
    const p = getProfile();
    const c = byChar(s.charId);
    const charName = c ? c.name : (s.charId || 'personagem desconhecido');
    const ownedChar = !!p.chars[s.charId];
    const owned = p.skins.includes(s.id);
    const active = p.activeSkins?.[s.charId] === s.id;
    const price = Math.max(0, Math.floor(Number(s.price) || 0));
    const img = s.image || c?.image || '';
    const ev = s.eventId && getSeasonalEvent(s.eventId);

    let button;
    if (ev && !owned) button = `<button disabled>🎁 Só na loja de ${esc(ev.name)}</button>`;
    else if (!ownedChar) button = `<button disabled>🔒 ${esc(charName)} não coletado</button>`;
    else if (active) button = `<button class="on" data-act="${esc(s.id)}">✓ Ativa — toque para desativar</button>`;
    else if (owned) button = `<button class="own" data-act="${esc(s.id)}">Ativar</button>`;
    else if (ev) button = `<button disabled>🎁 Exclusiva de ${esc(ev.name)}</button>`;
    else if (p.stardust < price) button = `<button disabled>Faltam ${price - p.stardust} ✨</button>`;
    else button = `<button class="buy" data-buy="${esc(s.id)}">Comprar ${price} ✨</button>`;

    return `<div class="skin-card ${active ? 'active' : ''} ${ownedChar ? '' : 'locked'}">
        <img src="${esc(imgSrc(img))}" alt="${esc(s.name)}">
        <h3>${esc(s.name)}</h3>
        <div class="owner">Skin de ${esc(charName)}</div>
        ${owned ? `<div class="tag-ok">${active ? '✓ ativa' : '✔ sua'}</div>` : ev ? `<div class="tag-ok">🎁 Exclusiva de ${esc(ev.name)}</div>` : `<div class="price">✨ ${price}</div>`}
        ${s.desc ? `<small class="owner">${esc(s.desc)}</small>` : ''}
        ${button}
    </div>`;
}

function render() {
    const p = getProfile();
    $('balance').innerHTML = `✨ ${p.stardust} <small>poeira estelar</small>`;
    refreshCoins();

    if (!skins.length) {
        $('view').innerHTML = `<p class="msg">Ainda não há skins no catálogo.<br><a href="pages/criador-skin.html" class="link">Cadastre a primeira</a></p>`;
        return;
    }

    const groups = new Map();
    skins.forEach(s => { const id = s.charId || ''; (groups.get(id) || groups.set(id, []).get(id)).push(s); });

    $('view').innerHTML = [...groups].map(([charId, list]) => {
        const c = byChar(charId);
        const name = c ? c.name : (charId || 'desconhecido');
        return `<div class="section-skin">
            <h2>${esc(name)} — ${list.length} skin${list.length === 1 ? '' : 's'}</h2>
            <div class="mgrid">${list.map(cardHtml).join('')}</div>
        </div>`;
    }).join('');
}

$('view').addEventListener('click', (ev) => {
    const p = getProfile();
    const buy = ev.target.closest('[data-buy]');
    const act = ev.target.closest('[data-act]');
    if (buy) {
        const s = skins.find(x => x.id === buy.dataset.buy); if (!s) return;
        if (s.eventId) { toast('Essa skin é exclusiva da loja do evento.'); render(); return; }
        if (buySkin(s.id, s.price)) toast(`✨ ${s.name} comprada por ${Math.max(0, Math.floor(Number(s.price) || 0))} poeira estelar.`);
        else toast('Não deu para comprar: poeira estelar insuficiente ou já é sua.');
        render();
        return;
    }
    if (act) {
        const s = skins.find(x => x.id === act.dataset.act); if (!s) return;
        const isActive = getProfile().activeSkins?.[s.charId] === s.id;
        if (!activateSkin(s.charId, isActive ? null : s.id)) {
            toast('Não foi possível ativar esta skin.');
        } else {
            toast(isActive ? `${s.name} desativada.` : `${s.name} ativada para ${byChar(s.charId)?.name || s.charId}.`);
        }
        render();
        return;
    }
});

try {
    const [charsRes, skinsRes] = await Promise.all([getCharacters(), getSkins()]);
    catalog = charsRes?.list || [];
    const all = (skinsRes?.list || []).filter(s => s && s.id);
    // Skins marcadas para um evento saem da vitrine: só a loja do evento vende.
    // Quem já comprou uma continua aparecendo aqui, apenas para ativar/desativar.
    const owned = new Set(getProfile().skins || []);
    skins = all.filter(s => !s.eventId || owned.has(s.id));
    render();
} catch (e) {
    console.error('[skins]', e);
    $('view').innerHTML = '<p class="msg err">Não consegui carregar as skins. Rode por um servidor (http://) e recarregue.</p>';
}
