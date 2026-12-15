// js/pages/transcendencia.js — aba de Transcendência (manual por personagem).
import { getProfile, spendStardust } from '../core/save.js';
import { getCharacters } from '../data/catalog.js';
import { getTranscendenceDef, listTranscendenceDefs } from '../data/transcendence-data.js';
import {
    charElement, getElementalCrystals, getCrystalAmount, unlockedNodes, nextNode,
    canUnlockNode, unlockNextNode
} from '../core/transcendence.js';
import { topbar, refreshCoins, esc } from '../ui/meta-ui.js';
import { requireLogin } from '../data/cloud.js';

const $ = (id) => document.getElementById(id);
const toast = (msg) => {
    let t = $('toast');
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

await requireLogin();
$('top').innerHTML = topbar('transcendencia');

const charsRes = await getCharacters();
const catalog = charsRes?.list || [];
const byId = new Map(catalog.map(c => [c.id, c]));
let selectedId = null;

function balanceHtml() {
    const p = getProfile();
    const crystals = getElementalCrystals(p);
    const parts = Object.entries(crystals)
        .filter(([, n]) => n > 0)
        .map(([el, n]) => `${esc(el)} <b>${n}</b>`);
    return `✨ Poeira <b>${p.stardust || 0}</b> <small>+ 💎 ${parts.length ? parts.join(' · ') : 'nenhum cristal'}</small>`;
}

function listHtml() {
    const p = getProfile();
    const defs = listTranscendenceDefs().filter(d => p.chars[d.id] && byId.has(d.id));
    if (!defs.length) return '<div class="t-empty">Nenhum personagem com Transcendência disponível no momento.</div>';
    if (selectedId && !defs.some(d => d.id === selectedId)) selectedId = defs[0].id;
    return defs.map(d => {
        const c = byId.get(d.id);
        const count = unlockedNodes(d.id, p).length;
        const total = (d.nodes || []).length;
        return `<button class="t-pick ${selectedId === d.id ? 'on' : ''}" data-pick="${esc(d.id)}">
            <img src="${esc(c.image)}" alt="">
            <span><b>${esc(d.name || c.name)}</b><small>${count}/${total} conquistado(s)</small></span>
        </button>`;
    }).join('');
}

function buffBadges(node) {
    const b = node.buffs || {};
    const out = [];
    if (b.hpPct) out.push(`+${b.hpPct}% HP`);
    if (b.atkPct) out.push(`+${b.atkPct}% ATK`);
    if (b.critPct) out.push(`+${b.critPct}% CRIT`);
    if (b.crit) out.push(`+${b.crit} CRIT`);
    if (b.eva) out.push(`+${b.eva} ESQ`);
    if (node.image) out.push('Novo visual');
    if (node.displayName) out.push('Novo nome');
    if (node.skill) out.push('Habilidade melhorada');
    if (node.skillOverrides && Object.keys(node.skillOverrides).length) out.push('Habilidades alteradas');
    return out.map(x => `<span class="t-badge">${esc(x)}</span>`).join('');
}

function routeHtml() {
    const def = getTranscendenceDef(selectedId);
    if (!def) return '<div class="t-empty">Selecione um personagem.</div>';
    const c = byId.get(selectedId);
    const p = getProfile();
    const done = unlockedNodes(selectedId, p);
    const doneIds = new Set(done.map(n => n.id));
    const next = nextNode(selectedId, p);
    const check = canUnlockNode(selectedId, c, p);
    const el = charElement(c);
    const haveCrystal = getCrystalAmount(el, p);

    const allNodes = [
        ...(def.upgrades || []).map(n => ({ ...n, _phase: 'upgrade' })),
        ...(def.awaken ? [{ ...def.awaken, _phase: 'awaken' }] : []),
        ...(def.nodes || [])
    ];
    const nodes = allNodes.map((node, i) => {
        const isDone = doneIds.has(node.id);
        const isNext = next && node.id === next.id;
        const cost = node.cost || {};
        const dust = Math.max(0, Number(cost.stardust) || 0);
        const crystals = Math.max(0, Number(cost.crystals) || 0);
        const needDust = !isDone && p.stardust < dust;
        const needCrystal = !isDone && haveCrystal < crystals;
        let button = '';
        if (isDone) button = '<b style="color:var(--cyan)">Concluído ✓</b>';
        else if (isNext) {
            const disabled = !check.ok;
            const label = check.reason === 'stardust' ? `Faltam ${check.need - check.have} poeira`
                : check.reason === 'crystals' ? `Faltam ${check.need - check.have} cristal de ${el}`
                : check.reason === 'maxed' ? 'Completo' : 'Transcender';
            button = `<button data-unlock="${esc(node.id)}" ${disabled ? 'disabled' : ''}>${esc(label)}</button>`;
        } else if (i < done.length) button = '';
        else button = '<small style="color:var(--dim)">Bloqueado</small>';

        return `<div class="t-node ${isDone ? 'done' : ''} ${isNext ? 'next' : ''}">
            <div class="t-body">
                <h3>${node._phase === 'awaken' ? '✨ ' : ''}${esc(node.label || `Nível ${i + 1}`)}</h3>
                ${node.desc ? `<p>${esc(node.desc)}</p>` : ''}
                <div class="t-badges">${buffBadges(node)}</div>
                <div class="t-cost">
                    <span class="${needDust ? 'miss' : ''}">✨ ${dust}${needDust ? ` (tem ${p.stardust})` : ''}</span>
                    <span class="${needCrystal ? 'miss' : ''}">💎 ${crystals} ${esc(el)}${needCrystal ? ` (tem ${haveCrystal})` : ''}</span>
                </div>
                ${button}
            </div>
        </div>`;
    }).join('');

    return `<div class="t-route">
        <h2>${esc(def.name || `Transcendência de ${c?.name || selectedId}`)}</h2>
        <p class="sub">Elemento: <b>${esc(el)}</b> · use cristais de ${esc(el)} para evoluir.</p>
        ${nodes || '<div class="t-empty">Esta Transcendência ainda não tem nós cadastrados.</div>'}
    </div>`;
}

function render() {
    $('balance').innerHTML = balanceHtml();
    $('view').className = 't-layout';
    $('view').innerHTML = `<div class="t-list">${listHtml()}</div><div>${routeHtml()}</div>`;
}

$('view').addEventListener('click', (e) => {
    const pick = e.target.closest('[data-pick]');
    if (pick) { selectedId = pick.dataset.pick; render(); return; }
    const btn = e.target.closest('[data-unlock]');
    if (!btn || btn.disabled) return;
    const c = byId.get(selectedId);
    const r = unlockNextNode(selectedId, c);
    if (!r.ok) {
        toast(r.reason === 'stardust' ? 'Falta poeira estelar.' : r.reason === 'crystals' ? `Falta cristal de ${charElement(c)}.` : 'Não foi possível transcender.');
        return;
    }
    toast(`Transcendência: ${r.node.label || 'nova forma'} desbloqueada!`);
    refreshCoins();
    render();
});

render();
