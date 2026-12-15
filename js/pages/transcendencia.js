// js/pages/transcendencia.js — aba de Transcendência (manual por personagem).
import { getProfile, spendStardust } from '../core/save.js';
import { getCharacters } from '../data/catalog.js';
import { getTranscendenceDef, listTranscendenceDefs } from '../data/transcendence-data.js';
import {
    charElement, getElementalCrystals, getCrystalAmount, unlockedNodes, nextNode,
    canUnlockNode, unlockNextNode, transcendenceBonuses
} from '../core/transcendence.js';
import { topbar, refreshCoins, esc } from '../ui/meta-ui.js';
import { imgSrc } from '../ui/img.js';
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

const charsRes = await getCharacters();   // hidrata as fichas salvas no Firestore
const catalog = charsRes?.list || [];
const byId = new Map(catalog.map(c => [c.id, c]));
let selectedId = null;
let highlightedId = null;

// Todos os nós da ficha (melhorias + Despertar + formato legado `nodes`).
function defNodes(def) {
    if (!def) return [];
    return [
        ...(def.upgrades || []).map(n => ({ ...n, _phase: 'upgrade' })),
        ...(def.awaken ? [{ ...def.awaken, _phase: 'awaken' }] : []),
        ...(def.nodes || []).map(n => (typeof n === 'string' ? { id: n } : n))
    ];
}

// Posições das estrelas em % do mapa (até 11 nós cabem na trilha desenhada).
const STAR_POS = [
    [9, 62], [17, 34], [26, 57], [35, 28], [44, 52],
    [53, 22], [62, 48], [71, 26], [80, 54], [88, 32], [94, 14]
];
function starPos(i) {
    if (i < STAR_POS.length) return { x: STAR_POS[i][0], y: STAR_POS[i][1] };
    const k = i - STAR_POS.length;
    return { x: 10 + (k * 17) % 82, y: 40 + (k % 3) * 16 };
}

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
    // Fichas de personagens não possuídos continuam listadas (bloqueadas) para demonstrar a rota.
    const defs = listTranscendenceDefs().filter(d => byId.has(d.id));
    if (!defs.length) return '<div class="t-empty">Nenhuma Transcendência cadastrada ainda.</div>';
    if (selectedId && !defs.some(d => d.id === selectedId)) selectedId = null;   // ficha removida do banco
    return defs.map(d => {
        const c = byId.get(d.id);
        const owned = !!p.chars[d.id];
        const count = unlockedNodes(d.id, p).length;
        const total = defNodes(d).length;
        // Depois do Despertar Total, o nome/visual da ficha nova aparecem aqui também.
        const idn = transcendenceBonuses(d.id, p);
        const on = selectedId === d.id;
        return `<button class="t-pick ${on ? 'on' : ''} ${owned ? '' : 'locked'}" data-pick="${esc(d.id)}"
            title="${on ? 'Toque de novo para fechar' : 'Ver a rota de Transcendência'}">
            <img src="${esc(imgSrc(idn.image || c?.image))}" alt="">
            <span><b>${esc(idn.displayName || d.name || c?.name)}</b><small>${owned ? `${count}/${total} conquistado(s)` : 'não possui · demonstração'}</small></span>
        </button>`;
    }).join('');
}

// Mapa de estrelas: 10 melhorias + Despertar. Nós concluídos ficam acesos e ligados
// por traços brancos; o próximo brilha; os bloqueados ficam apagados.
function constellationHtml(def, done, next) {
    const nodes = defNodes(def);
    if (!nodes.length) return '';
    const doneIds = new Set(done.map(n => n.id));
    const pts = nodes.map((n, i) => ({ n, i, ...starPos(i) }));
    const lastDone = pts.reduce((acc, p, i) => (doneIds.has(p.n.id) ? i : acc), -1);
    const lines = pts.slice(0, -1).map((p, i) => {
        const q = pts[i + 1];
        const lit = i < lastDone;
        return `<line x1="${p.x}" y1="${p.y}" x2="${q.x}" y2="${q.y}" class="${lit ? 'lit' : ''}"></line>`;
    }).join('');
    const stars = pts.map((p, i) => {
        const isDone = doneIds.has(p.n.id);
        const isNext = next && p.n.id === next.id;
        const cls = isDone ? 'done' : isNext ? 'next' : 'off';
        const label = p.n._phase === 'awaken' ? 'Despertar Total' : (p.n.label || `Melhoria ${i + 1}`);
        return `<button type="button" class="c-star ${cls}" data-node="${esc(p.n.id)}"
            style="left:${p.x}%;top:${p.y}%" title="${esc(label)}" aria-label="${esc(label)}">
            <span class="c-core">${isDone || isNext ? '✦' : i + 1}</span>
        </button>`;
    }).join('');
    return `<div class="constellation" aria-hidden="false">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${lines}</svg>
        ${stars}
        <p class="const-hint">${done.length}/${nodes.length} estrelas acesas · toque numa estrela para ver a melhoria</p>
    </div>`;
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

    const owned = !!p.chars[selectedId];
    const allNodes = defNodes(def);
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
            const label = !owned ? 'Não possui o personagem'
                : check.reason === 'stardust' ? `Faltam ${check.need - check.have} poeira`
                : check.reason === 'crystals' ? `Faltam ${check.need - check.have} cristal de ${el}`
                : check.reason === 'maxed' ? 'Completo' : 'Transcender';
            button = `<button data-unlock="${esc(node.id)}" ${disabled ? 'disabled' : ''}>${esc(label)}</button>`;
        } else if (i < done.length) button = '';
        else button = '<small style="color:var(--dim)">Bloqueado</small>';

        return `<div class="t-node ${isDone ? 'done' : ''} ${isNext ? 'next' : ''} ${highlightedId === node.id ? 'flash' : ''}" data-node="${esc(node.id)}">
            <div class="t-body">
                <h3>${node._phase === 'awaken' ? '✨ ' : ''}${esc(node.label || `Nível ${i + 1}`)}</h3>
                ${node.desc ? `<p>${esc(node.desc)}</p>` : ''}
                ${node.displayName ? `<p class="t-evolve">✨ Nova forma: <b>${esc(node.displayName)}</b>${isDone ? ' (aplicada na ficha)' : ' (desbloqueie para usar)'}</p>` : ''}
                <div class="t-badges">${buffBadges(node)}</div>
                <div class="t-cost">
                    <span class="${needDust ? 'miss' : ''}">✨ ${dust}${needDust ? ` (tem ${p.stardust})` : ''}</span>
                    <span class="${needCrystal ? 'miss' : ''}">💎 ${crystals} ${esc(el)}${needCrystal ? ` (tem ${haveCrystal})` : ''}</span>
                </div>
                ${button}
            </div>
        </div>`;
    }).join('');

    const idn = transcendenceBonuses(selectedId, p);
    return `<div class="t-route">
        <h2>${esc(idn.displayName || def.name || `Transcendência de ${c?.name || selectedId}`)}</h2>
        <p class="sub">Elemento: <b>${esc(el)}</b> · use cristais de ${esc(el)} para evoluir.${owned ? '' : ' <b>(personagem não possuído: só demonstração)</b>'}</p>
        ${constellationHtml(def, done, next)}
        ${nodes || '<div class="t-empty">Esta Transcendência ainda não tem nós cadastrados.</div>'}
    </div>`;
}

function render() {
    $('balance').innerHTML = balanceHtml();
    // Sem personagem escolhido, a rota não ocupa a tela: só a lista, na largura toda.
    $('view').className = selectedId ? 't-layout' : '';
    $('view').innerHTML = selectedId
        ? `<div class="t-list">${listHtml()}</div><div>${routeHtml()}</div>`
        : `<div class="t-list t-list-collapsed">${listHtml()}</div>`;
}

$('view').addEventListener('click', (e) => {
    const pick = e.target.closest('[data-pick]');
    if (pick) {
        const id = pick.dataset.pick;
        selectedId = selectedId === id ? null : id;     // tocar de novo fecha a rota
        highlightedId = null;
        render();
        return;
    }
    const star = e.target.closest('.c-star');
    if (star) {
        highlightedId = star.dataset.node;
        render();
        const target = [...document.querySelectorAll('#view .t-node')].find(el => el.dataset.node === highlightedId);
        target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
    }
    const btn = e.target.closest('[data-unlock]');
    if (!btn || btn.disabled) return;
    const c = byId.get(selectedId);
    const r = unlockNextNode(selectedId, c);
    if (!r.ok) {
        toast(r.reason === 'stardust' ? 'Falta poeira estelar.'
            : r.reason === 'crystals' ? `Falta cristal de ${charElement(c)}.`
            : r.reason === 'not_owned' ? 'Você ainda não possui esse personagem.'
            : 'Não foi possível transcender.');
        return;
    }
    toast(`Transcendência: ${r.node.label || 'nova forma'} desbloqueada!`);
    refreshCoins();
    render();
});

render();
