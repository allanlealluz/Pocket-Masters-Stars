// js/pages/fortaleza.js — Fortaleza do jogador: cofre, guardiões, artefatos expostos e troféus.
// A página exige login (como as outras áreas da conta): a base pertence à sua conta e
// precisa existir para outras pessoas te atacarem / você atacá-las.
import { getProfile, saveProfile, ownedAuxIds, isTraining, STORY_KEY, GUARD_MAX,
    CARRY_MAX, VAULT_AUX_MAX, FORTRESS_DEFENSE_MAX, getAuxLocations, moveAux, setDefenseAux,
    vaultTick, vaultDeposit, vaultWithdraw, toggleGuard, guardClear, touchVault, touchDefense } from '../core/save.js';
import { getCharacters, getAux, getNpcs } from '../data/catalog.js';
import { applyProgress, RARITY_LABEL, rarityKey } from '../core/progression.js';
import { imgSrc } from '../ui/img.js';
import { topbar, refreshCoins } from '../ui/meta-ui.js';
// Missions moved to conta.html
import { showCharInfo, showTeamInfo, showAuxInfo } from '../ui/ui-info.js';
import { buildRaidEnemy, baseDefenseEntries, lootCoins } from '../modes/raid-run.js';
import { threatLevel, formatThreat, isTooWeak, TOO_WEAK_MSG } from '../core/threat.js';
import { WORLDS, STARTER_AUX, worldAuxIds } from '../data/story-data.js';
import { DOMINATION_WORLDS, getTerritory } from '../data/domination-data.js';
import { FORTRESS_DEFENSES, fortressDefenseById } from '../data/fortress-defenses.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const fmt = (n) => Number(n).toLocaleString('pt-BR');
const story = (() => { try { return JSON.parse(localStorage.getItem(STORY_KEY) || '{}'); } catch { return {}; } })();
const auxCache = new Map();                                   // id -> { id, name, icon, ... }
const charCatalog = [];                                        // fichas do catálogo (uma vez só)

const toast = (msg, erro = false) => {
    const t = $('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.toggle('erro', erro);
    t.style.display = 'block';
    clearTimeout(toast._tm);
    toast._tm = setTimeout(() => { t.style.display = 'none'; t.classList.remove('erro'); }, 4200);
};

// ---------- cofre da Fortaleza ----------
function renderCoins() {
    const p = getProfile();
    $('vault-balance').textContent = `${fmt(p.base.vault)} 🪙`;
    $('pocket-balance').textContent = `${fmt(p.coins)} 🪙`;
    refreshCoins();
}

function wireVault() {
    document.querySelectorAll('[data-dep]').forEach(btn => btn.addEventListener('click', () => {
        const p = getProfile();
        const amount = btn.dataset.dep === 'all' ? p.coins : Number(btn.dataset.dep);
        if (vaultDeposit(amount)) { toast(`🪙 Depositado ${fmt(amount)} moedas no cofre.`); renderCoins(); }
        else toast('Não deu para transferir tudo isso.');
    }));
    document.querySelectorAll('[data-wth]').forEach(btn => btn.addEventListener('click', () => {
        const p = getProfile();
        const amount = btn.dataset.wth === 'all' ? p.base.vault : Number(btn.dataset.wth);
        if (vaultWithdraw(amount)) { toast(`🪙 Sacado ${fmt(amount)} moedas do cofre.`); renderCoins(); }
        else toast('Não há tudo isso no cofre.');
    }));
}

// ---------- guardiões ----------
function renderGuards() {
    const p = getProfile();
    const owned = Object.entries(p.chars).map(([id, entry]) => {
        const ficha = charCatalog.find(c => c.id === id) || null;
        const prog = ficha ? applyProgress(ficha, entry) : null;
        return { id, entry, ficha, prog };
    });
    $('grid-owned').innerHTML = owned.length
        ? owned.map(({ id, entry, ficha, prog }) => {
            const name = ficha ? ficha.name : `Ficha #${id}`;
            const lv = prog?.level ?? entry.lv ?? 1;
            const rarity = ficha ? (RARITY_LABEL[rarityKey(ficha.rarity)] || '') : '';
            const training = isTraining(id);
            const on = p.base.guards.includes(id);
            return `<div class="pick-wrap">
                <button type="button" class="pick ${on ? 'on' : ''}${training ? ' disabled' : ''}" data-guard="${esc(id)}" ${training ? 'disabled' : ''}>
                    <img src="${esc(imgSrc(ficha))}" alt="${esc(name)}">
                    <b>${esc(name)}</b>
                    <span class="lv">Nv ${lv}${rarity ? ` · ${esc(rarity)}` : ''}</span>
                    ${training ? '<small>🏋️ em treino</small>' : ''}
                </button>
                <button type="button" class="info-btn" data-info="${esc(id)}" title="Ver ficha e habilidades de ${esc(name)}">🔍</button>
            </div>`;
        }).join('')
        : '<p style="grid-column:1/-1;color:#8b8b99">Você ainda não tem personagens. Escolha seu time base no menu Batalha.</p>';

    $('guards-count').textContent = `${p.base.guards.length}/${GUARD_MAX}`;
    $('guards-clear').disabled = p.base.guards.length === 0;

    $('grid-owned').querySelectorAll('[data-guard]').forEach(btn => {
        btn.addEventListener('click', () => toggleGuard(btn.dataset.guard) && refreshGuards());
    });
    $('grid-owned').querySelectorAll('[data-info]').forEach(btn => {
        btn.addEventListener('click', () => {
            const index = owned.findIndex(o => o.id === btn.dataset.info);
            if (index < 0 || !owned[index].ficha) return;
            const fighter = applyProgress(owned[index].ficha, owned[index].entry);
            showCharInfo([fighter], 0);
        });
    });
    renderSlots();
}

function renderSlots() {
    const p = getProfile();
    const slots = [];
    for (let i = 0; i < GUARD_MAX; i++) {
        const id = p.base.guards[i];
        if (!id) { slots.push('<div class="gslot"><span style="font-size:1.6rem">👤</span>Vazio</div>'); continue; }
        const ficha = charCatalog.find(c => c.id === id) || null;
        const name = ficha ? ficha.name : `#${id}`;
        slots.push(`<div class="gslot filled"><img src="${esc(imgSrc(ficha))}" alt="${esc(name)}" style="width:56px;height:56px;border-radius:50%;object-fit:cover;border:2px solid #1dd1a1"><b>${esc(name)}</b></div>`);
    }
    $('guards-slots').innerHTML = slots.join('');
}

function refreshGuards() { renderGuards(); }

// ---------- artefatos: mochila, cofre e desprotegidos ----------
// Você leva até 4 (usáveis nas lutas). O cofre guarda até 4 (seguros, mas inertes).
// O resto fica desprotegido: os guardiões podem usar 1 na defesa e invasores podem roubá-lo.
function auxCard(id, from) {
    const a = auxCache.get(id);
    const name = a?.name || id;
    const icon = a?.icon || '🧰';
    const loc = getAuxLocations();
    const btn = (to, label, disabled) => to === from ? ''
        : `<button type="button" class="btn ghost" data-aux="${esc(id)}" data-to="${to}" ${disabled ? 'disabled' : ''}>${label}</button>`;
    return `<div class="pick aux-item">
        <span class="aux-ico">${esc(icon)}</span>
        <b>${esc(name)} <button type="button" class="aux-info" data-auxinfo="${esc(id)}"
            title="Ver o que este artefato faz" aria-label="Ver detalhes de ${esc(name)}">ℹ️</button></b>
        <span class="tag">${from === 'carry' ? 'com você' : from === 'vault' ? 'no cofre' : 'desprotegido'}</span>
        <div class="aux-actions">
            ${btn('carry', '🎒 Levar', loc.carry.length >= CARRY_MAX)}
            ${btn('vault', '🔐 Cofre', loc.vaultAux.length >= VAULT_AUX_MAX)}
            ${btn('loose', '⚠️ Soltar', false)}
        </div>
    </div>`;
}

function renderAux() {
    const loc = getAuxLocations();
    $('aux-counts').textContent = `${loc.owned.length} artefato(s)`;
    $('carry-count').textContent = `${loc.carry.length}/${CARRY_MAX}`;
    $('vault-aux-count').textContent = `${loc.vaultAux.length}/${VAULT_AUX_MAX}`;
    $('loose-count').textContent = `${loc.loose.length}`;

    const empty = (txt) => `<p style="grid-column:1/-1;color:#8b8b99;font-size:.8rem">${txt}</p>`;
    $('grid-carry').innerHTML = loc.carry.length
        ? loc.carry.map(id => auxCard(id, 'carry')).join('')
        : empty('Nenhum artefato com você — leve um do cofre ou dos desprotegidos.');
    $('grid-vaultaux').innerHTML = loc.vaultAux.length
        ? loc.vaultAux.map(id => auxCard(id, 'vault')).join('')
        : empty('Cofre de artefatos vazio.');
    $('grid-loose').innerHTML = loc.loose.length
        ? loc.loose.map(id => auxCard(id, 'loose')).join('')
        : empty('Nenhum artefato desprotegido — todos estão com você ou no cofre.');

    const pick = $('defense-pick');
    pick.innerHTML = loc.loose.length
        ? `<button type="button" class="btn ${loc.defenseAux ? 'ghost' : 'deposit'}" data-def="__random">🎲 Aleatório</button>`
            + loc.loose.map(id => {
                const a = auxCache.get(id);
                const on = loc.defenseAux === id;
                return `<button type="button" class="btn ${on ? 'deposit' : 'ghost'}" data-def="${esc(id)}">${esc(a?.icon || '🧰')} ${esc(a?.name || id)}</button>`;
            }).join('')
        : '<p style="color:#8b8b99;font-size:.8rem;margin:0">Sem artefatos desprotegidos: a defesa luta sem artefato. Solte um da mochila/cofre para dar um item aos guardiões.</p>';

    document.querySelectorAll('#sec-aux [data-auxinfo]').forEach(btn => {
        btn.addEventListener('click', () => {
            const a = auxCache.get(btn.dataset.auxinfo);
            if (a) showAuxInfo(a);
        });
    });

    document.querySelectorAll('#sec-aux [data-aux]').forEach(btn => {
        btn.addEventListener('click', () => {
            const to = btn.dataset.to;
            if (moveAux(btn.dataset.aux, to)) { renderAux(); return; }
            toast(to === 'carry'
                ? `🎒 Sua mochila já tem ${CARRY_MAX} artefatos — solte ou guarde outro primeiro.`
                : `🔐 O cofre de artefatos já tem ${VAULT_AUX_MAX} — leve ou solte outro primeiro.`);
        });
    });

    pick.querySelectorAll('[data-def]').forEach(btn => {
        btn.addEventListener('click', () => {
            const id = btn.dataset.def === '__random' ? null : btn.dataset.def;
            if (!setDefenseAux(id)) { toast('Esse artefato não está mais desprotegido.'); return; }
            renderAux();
            toast(id ? '🛡️ A defesa vai usar esse artefato desprotegido.' : '🎲 A defesa vai sortear um artefato desprotegido.');
        });
    });
}

function renderFortressDefense() {
    const p = getProfile();
    const defs = Array.isArray(p.base.fortressDefenses) ? p.base.fortressDefenses : [];
    const currentBox = $('struct-current');
    const shop = $('struct-shop');
    if (!currentBox || !shop) return;

    currentBox.classList.add('fd-current');
    shop.classList.add('fd-shop');
    shop.classList.remove('grid');

    const slotCard = (slot) => {
        const cur = defs[slot];
        const curDef = cur ? fortressDefenseById(cur.id) : null;
        if (!cur || !curDef) {
            return `<div class="fd-empty">Slot ${slot + 1}: vazio. Instale uma defesa estrutural abaixo.</div>`;
        }
        const broken = (cur.durability || 0) <= 0;
        const pct = Math.max(0, Math.min(100, (cur.durability / cur.maxDurability) * 100));
        const state = broken ? 'bad' : pct <= 35 ? 'warn' : 'ok';
        const status = broken ? 'Quebrada' : pct <= 35 ? 'Danificada' : 'Ativa';
        const badgeCls = broken ? 'bad' : pct <= 35 ? 'warn' : 'ok';
        const repairCost = Math.max(1, Math.floor((curDef.repairCost || 200) * 0.25));
        const repairAmt = Math.min(25, Math.max(0, cur.maxDurability - cur.durability));
        return `
            <div class="fd-card ${broken ? 'is-broken' : 'is-active'}">
                <div class="fd-icon" aria-hidden="true">${esc(curDef.icon || '🏗️')}</div>
                <div class="fd-body">
                    <div class="fd-title">
                        <span>${esc(curDef.name)} <small style="color:#8b8b99;font-weight:400">Slot ${slot + 1}</small></span>
                        <span class="fd-badge ${badgeCls}">${broken ? '⚠️' : pct <= 35 ? '🛠️' : '✅'} ${status}</span>
                    </div>
                    <div class="fd-desc">${esc(curDef.desc)}</div>
                    <div class="fd-bar" role="progressbar" aria-label="Durabilidade da defesa" aria-valuemin="0" aria-valuemax="${cur.maxDurability}" aria-valuenow="${cur.durability}">
                        <i class="${state}" style="width:${pct}%"></i>
                    </div>
                    <div class="fd-meta">
                        <span>Durabilidade: <b>${cur.durability}/${cur.maxDurability}</b></span>
                        <span>Reparo: <b>+25</b> por ${fmt(repairCost)} 🪙</span>
                        ${broken ? '<span style="color:#ff7675">Inativa até ser reparada</span>' : ''}
                    </div>
                </div>
                <div class="fd-actions">
                    <button class="btn deposit" data-repair-slot="${slot}" ${repairAmt <= 0 ? 'disabled' : ''}>🔧 Reparar +${repairAmt} (${fmt(repairCost)} 🪙)</button>
                    <button class="btn ghost" data-remove-slot="${slot}" title="Remover defesa">Remover</button>
                </div>
            </div>`;
    };

    const slotsHtml = Array.from({ length: FORTRESS_DEFENSE_MAX }, (_, i) => slotCard(i)).join('<div style="height:8px"></div>');
    currentBox.innerHTML = `<div style="color:#bdbdc7;font-size:.82rem;margin-bottom:8px">Máximo ${FORTRESS_DEFENSE_MAX} defesas estruturais. Elas protegem sua base automaticamente nas invasões.</div>${slotsHtml}`;

    currentBox.querySelectorAll('[data-repair-slot]').forEach(btn => {
        btn.addEventListener('click', () => {
            const slot = Number(btn.dataset.repairSlot);
            const p2 = getProfile();
            const list = p2.base.fortressDefenses = Array.isArray(p2.base.fortressDefenses) ? p2.base.fortressDefenses : [];
            const d = list[slot];
            const def = d ? fortressDefenseById(d.id) : null;
            if (!d || !def) return;
            const amt = Math.min(25, Math.max(0, d.maxDurability - d.durability));
            const cost = Math.max(1, Math.floor((def.repairCost || 200) * 0.25));
            if (amt <= 0) return;
            if ((p2.base?.vault || 0) < cost) { toast(`Sem dinheiro suficiente no cofre da Fortaleza. Deposite moedas no cofre (faltam ${fmt(cost - (p2.base?.vault || 0))} 🪙).`, true); return; }
            p2.base.vault -= cost;
            touchVault(p2.base);
            d.durability = Math.min(d.maxDurability, d.durability + amt);
            touchDefense(p2.base, d.id);
            saveProfile(p2);
            toast(`🔧 ${def.name} reparada (+${amt}).`);
            renderCoins(); renderFortressDefense();
            import('../data/base-public.js').then(bp => bp.syncMyBase?.()).catch(() => {});
        });
    });
    currentBox.querySelectorAll('[data-remove-slot]').forEach(btn => {
        btn.addEventListener('click', () => {
            const slot = Number(btn.dataset.removeSlot);
            const p2 = getProfile();
            const list = p2.base.fortressDefenses = Array.isArray(p2.base.fortressDefenses) ? p2.base.fortressDefenses : [];
            const d = list[slot];
            if (!d) return;
            const name = fortressDefenseById(d.id)?.name || d.id;
            if (!confirm(`Remover ${name}? Você não recebe reembolso.`)) return;
            list.splice(slot, 1);
            touchDefense(p2.base, d.id);
            saveProfile(p2);
            toast(`🗑️ ${name} removida.`);
            renderFortressDefense();
            import('../data/base-public.js').then(bp => bp.syncMyBase?.()).catch(() => {});
        });
    });

    shop.innerHTML = FORTRESS_DEFENSES.map(def => {
        const installed = defs.find(d => d.id === def.id);
        const broken = installed && (installed.durability || 0) <= 0;
        const active = installed && !broken;
        const full = defs.length >= FORTRESS_DEFENSE_MAX && !broken;
        const status = active ? '<span class="fd-badge ok">✅ Instalada</span>' : broken ? '<span class="fd-badge bad">⚠️ Quebrada</span>' : '';
        const canBuy = !active && (!full || broken);
        const label = active ? 'Instalada' : broken ? 'Reinstalar' : full ? 'Slots cheios' : 'Comprar e instalar';
        return `<article class="fd-shop-card ${active ? 'is-installed' : ''} ${broken ? 'is-broken' : ''}">
            <div class="fd-shop-head">
                <div class="fd-shop-icon" aria-hidden="true">${esc(def.icon)}</div>
                <div style="min-width:0;flex:1">
                    <div class="fd-title"><span class="fd-shop-name">${esc(def.name)}</span>${status}</div>
                    <div class="fd-shop-desc">${esc(def.desc)}</div>
                </div>
            </div>
            <div class="fd-shop-stats">
                <span>🛡️ Durabilidade ${def.maxDurability}</span>
                <span>🔧 Reparo ${fmt(def.repairCost)} 🪙</span>
            </div>
            <div class="fd-shop-foot">
                <div class="fd-price">${fmt(def.cost)} 🪙 <small>${active ? 'em uso' : broken ? 'reinstalar' : 'instalação'}</small></div>
                <button class="btn ${canBuy ? 'deposit' : 'ghost'}" data-buy-struct="${esc(def.id)}" ${canBuy ? '' : 'disabled'}>${label}</button>
            </div>
        </article>`;
    }).join('');

    shop.querySelectorAll('[data-buy-struct]').forEach(btn => {
        btn.addEventListener('click', () => {
            const def = fortressDefenseById(btn.dataset.buyStruct);
            if (!def) return;
            const p2 = getProfile();
            const list = p2.base.fortressDefenses = Array.isArray(p2.base.fortressDefenses) ? p2.base.fortressDefenses : [];
            if (list.find(d => d.id === def.id && (d.durability || 0) > 0)) return;
            if (list.length >= FORTRESS_DEFENSE_MAX && !list.some(d => (d.durability || 0) <= 0 || d.id === def.id)) {
                toast(`Você já tem ${FORTRESS_DEFENSE_MAX} defesas instaladas. Remova ou espere quebrar para trocar.`, true); return;
            }
            if ((p2.base?.vault || 0) < def.cost) { toast(`Sem dinheiro suficiente no cofre da Fortaleza. Deposite moedas no cofre (faltam ${fmt(def.cost - (p2.base?.vault || 0))} 🪙).`, true); return; }
            p2.base.vault -= def.cost;
            touchVault(p2.base);
            const entry = { id: def.id, durability: def.maxDurability, maxDurability: def.maxDurability };
            const sameBroken = list.findIndex(d => d.id === def.id && (d.durability || 0) <= 0);
            if (sameBroken >= 0) list[sameBroken] = entry;
            else if (list.length < FORTRESS_DEFENSE_MAX) list.push(entry);
            else {
                const brokenIdx = list.findIndex(d => (d.durability || 0) <= 0);
                if (brokenIdx >= 0) {
                    const removedId = list[brokenIdx]?.id;
                    list[brokenIdx] = entry;
                    if (removedId && removedId !== def.id) touchDefense(p2.base, removedId);
                } else { toast(`Slots cheios.`, true); p2.base.vault += def.cost; touchVault(p2.base); saveProfile(p2); return; }
            }
            touchDefense(p2.base, def.id);
            saveProfile(p2);
            toast(`🏗️ ${def.name} instalada na Fortaleza!`);
            renderCoins(); renderFortressDefense();
            import('../data/base-public.js').then(bp => bp.syncMyBase?.()).catch(() => {});
        });
    });
}

// ---------- troféus ----------
function renderTrophies() {
    const p = getProfile();
    const owned = Object.entries(p.chars);
    const bestLv = owned.reduce((acc, [, e]) => Math.max(acc, e.lv || 1), owned.length ? 1 : 0);
    const bossesCleared = WORLDS.reduce((acc, w) => acc + w.bosses.filter((_, i) => (story[w.id] || 0) >= (i + 1) * 5).length, 0);
    const totalBosses = WORLDS.reduce((a, w) => a + w.bosses.length, 0);
    const totalAux = new Set([...STARTER_AUX, ...WORLDS.flatMap(w => worldAuxIds(w))]).size;

    $('trophies').innerHTML = [
        `<div class="trophy"><span class="big">${owned.length}</span><small>fichas no elenco</small></div>`,
        `<div class="trophy"><span class="big">${bestLv}</span><small>nível do herói mais forte</small></div>`,
        `<div class="trophy"><span class="big">${bossesCleared}<small style="font-size:.6em;color:#8b8b99">/${totalBosses}</small></span><small>chefes da história derrotados</small></div>`,
        `<div class="trophy"><span class="big">${ownedAuxIds().length}<small style="font-size:.6em;color:#8b8b99">/${totalAux}</small></span><small>artefatos na conta</small></div>`
    ].join('');
}

// ---------- invasões: listando e atacando outras bases ----------
const ATTACK_RESULTS = $('attack-results');
let basePublic = null;                                     // carregado sob demanda (Firestore só se existir)
let raidRun = null;
const tryBasePublic = async () => {
    if (basePublic) return basePublic;
    try { basePublic = await import('../data/base-public.js'); return basePublic; }
    catch (e) { console.warn('[fortaleza] base pública indisponível', e); return null; }
};
const tryRaidRun = async () => {
    if (raidRun) return raidRun;
    try { raidRun = await import('../modes/raid-run.js'); return raidRun; }
    catch (e) { console.warn('[fortaleza] módulo da raid indisponível', e); return null; }
};

// ---------- Fortaleza = online (requireLogin garante a conta); aqui, se a Firebase CDN não carrega, a seção fica desabilitada ----------
const setAttackEnabled = (enabled) => {
    const sec = $('sec-attack');
    sec.classList.toggle('locked', !enabled);
    sec.querySelectorAll('input, button').forEach(el => { el.disabled = !enabled; });
    $('attack-status').textContent = enabled ? '' : 'Sem conexão com a base pública — check a internet; suas raids estão fora do ar neste aparelho.';
};
let currentTargets = [];

function renderAttackStats() {
    const p = getProfile();
    $('my-raid-stats').textContent =
        `⚔️ Suas invasões: ${p.base.raids.won} ganha(s) · ${p.base.raids.lost} perdida(s) · ${fmt(p.base.raids.coinsLoot)} 🪙 saqueados`;
}

// Ameaça da SUA Fortaleza — é o limite usado para não atacar bases muito fracas.
function myThreat() {
    const p = getProfile();
    const guards = (p.base?.guards || []).map(id => {
        const e = p.chars[id];
        return e ? { id, lv: e.lv, spent: e.spent, awake: e.awake } : null;
    }).filter(Boolean);
    return threatLevel(guards, charCatalog, {
        fortressDefenses: p.base?.fortressDefenses || (p.base?.fortressDefense ? [p.base.fortressDefense] : []),
        defenseAux: p.base?.defenseAux || null
    });
}

async function attackTarget(t) {
    if (!t) return;
    const def = threatLevel(t.guards?.length ? t.guards : (t.defenders?.length ? t.defenders : baseDefenseEntries(t, charCatalog)), charCatalog, {
        fortressDefenses: t.fortressDefenses || (t.fortressDefense ? [t.fortressDefense] : []),
        defenseAux: t.defenseAux || null
    });
    if (isTooWeak(def.total, myThreat().total)) { toast(TOO_WEAK_MSG); return; }
    const rr = await tryRaidRun();
    if (!rr) { $('attack-status').textContent = 'Sem conexão — check a internet/Firebase.'; return; }
    rr.setRaidTarget(t);
    rr.startRaidRun(t);
    const raidId = rr.getRaidRun()?.raidId || null;
    // Registra a tentativa IMEDIATAMENTE: se a pessoa desistir, travar ou perder, a dona da base
    // vê que você tentou (a claim fica "rebatida"). Se ganhar, a claim de vitória entra logo em seguida
    // e a vítima colapsa as duas em uma única entrada "venceu" pelo raidId.
    try {
        const bp = await tryBasePublic();
        if (bp) await bp.claimRaidOnVictim(t, {
            coins: 0, auxId: null, win: false, attempted: true,
            territoryId: t.territoryId || null, kind: t.kind === 'territory' ? 'territory' : 'base', capture: !!t.capture,
            team: [], raidId
        });
    } catch (e) { console.warn('[fortaleza] não consegui registrar a tentativa na base da vítima', e); }
    window.location.href = 'pages/seletor.html?modo=raid';
}

function renderTargets(list, emptyMsg) {
    currentTargets = Array.isArray(list) ? list : [];
    if (!currentTargets.length) {
        ATTACK_RESULTS.innerHTML = '';
        $('attack-status').textContent = emptyMsg || 'Nenhuma base encontrada.';
        return;
    }
    $('attack-status').textContent = '';
    const mine = myThreat();
    ATTACK_RESULTS.innerHTML = currentTargets.map((t, i) => {
        const guards = t.guards || [];
        const n = guards.length;
        const avg = n ? Math.round(guards.reduce((s, g) => s + (g.lv || 1), 0) / n) : 0;
        const loose = (t.exposed || []).length;
        const thr = threatLevel(guards.length ? guards : (t.defenders?.length ? t.defenders : baseDefenseEntries(t, charCatalog)), charCatalog, {
            fortressDefenses: t.fortressDefenses || (t.fortressDefense ? [t.fortressDefense] : []),
            defenseAux: t.defenseAux || null
        });
        const tooWeak = isTooWeak(thr.total, mine.total);
        const canAttack = !tooWeak;                 // base sem guardiões pode ser atacada; só o "muito fraca" bloqueia
        const thrColor = thr.color;
        const dom = t.domination;
        const domWorld = dom?.worldId ? (DOMINATION_WORLDS[dom.worldId]?.name || dom.worldId) : '';
        const domCount = Array.isArray(dom?.conquered) ? dom.conquered.length : 0;
        const structDefs = (Array.isArray(t.fortressDefenses) ? t.fortressDefenses : (t.fortressDefense ? [t.fortressDefense] : [])).filter(d => d && d.id && (Number(d.durability) || 0) > 0);
        const structTag = structDefs.length
            ? `<span class="tag" style="color:#55efc4">🏗️ ${structDefs.map(d => { const df = fortressDefenseById(d.id); return `${df?.icon || '🏗️'}${df?.name || d.id}`; }).join(', ')}</span>`
            : `<span class="tag" style="color:#8b8b99">🏗️ Sem defesa estrutural</span>`;
        return `<div class="pick${canAttack ? '' : ' disabled'}" data-inspect="${i}" role="button" tabindex="0" aria-label="Ver os guardiões de ${esc(t.username || 'Sem nome')}" title="Toque para ver os guardiões antes de atacar">
            <span style="font-size:1.6rem;line-height:1">🏰</span>
            <b>${esc(t.username || 'Sem nome')}</b>
            ${domWorld ? `<span class="tag" style="color:#00d2d3;font-weight:700">⚔️ Dominação: ${esc(domWorld)}${domCount ? ` · ${domCount} territ.` : ''}</span>` : ''}
            <span class="lv">${n ? `${n} guardiã(s) · Nv ≈ ${avg}` : 'Sem guardiões · defesa local'}</span>
            <span class="tag" style="color:${thrColor};font-weight:700">⚡ Ameaça: ${thr.total} — ${thr.label}</span>
            ${tooWeak ? '<span class="tag" style="color:#ff7675">🚫 Muito fraca para você</span>' : ''}
            <span class="tag">Cofre: ${fmt(t.vault || 0)} 🪙</span>
            <span class="tag">⚠️ ${loose} desprotegido(s)</span>
            ${structTag}
            ${loose ? `<span class="tag" style="color:#f1c40f">🛡️ ${t.defenseAux ? 'defesa definida' : 'defesa aleatória'}</span>` : ''}
            <span class="tag" style="color:#f1c40f">👁️ ver guardiões</span>
            <button class="btn ${canAttack ? 'deposit' : 'ghost'}" data-idx="${i}" ${canAttack ? '' : 'disabled'}>⚔️ Atacar</button>
        </div>`;
    }).join('');
    ATTACK_RESULTS.querySelectorAll('[data-idx]').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            attackTarget(currentTargets[Number(btn.dataset.idx)]);
        });
    });
    const inspectTarget = (t) => {
        if (!t) return;
        const views = buildRaidEnemy(t, charCatalog);
        if (!views.length) {
            toast('Não foi possível montar a defesa desta base agora.');
            return;
        }
        const coins = lootCoins(t.vault);
        const loose = (t.exposed || []).length;
        const loot = [coins > 0 ? `${fmt(coins)} 🪙 do cofre` : '', loose ? '1 artefato desprotegido (duplicata vira 400 🪙)' : ''].filter(Boolean);
        const defName = t.defenseAux ? (auxCache.get(t.defenseAux)?.name || t.defenseAux) : null;
        const defTxt = loose
            ? (defName ? ` A defesa usa <b>${esc(defName)}</b>.` : ' A defesa sorteia um artefato desprotegido.')
            : ' A defesa luta sem artefato.';
        const structDefs = (Array.isArray(t.fortressDefenses) ? t.fortressDefenses : (t.fortressDefense ? [t.fortressDefense] : [])).filter(d => d && d.id);
        const structTxt = structDefs.length
            ? `<br>🏗️ Defesas estruturais: ${structDefs.map(d => {
                const def = fortressDefenseById(d.id);
                const broken = (Number(d.durability) || 0) <= 0;
                const pct = d.maxDurability ? Math.round((Math.max(0, d.durability) / d.maxDurability) * 100) : 0;
                return `<b>${esc(def?.icon || '🏗️')} ${esc(def?.name || d.id)}</b> <span style="color:${broken ? '#ff7675' : pct <= 35 ? '#f39c12' : '#55efc4'}">(${broken ? 'quebrada' : `${pct}%`})</span>`;
            }).join(', ')}`
            : '<br>🏗️ Defesas estruturais: <span style="color:#8b8b99">nenhuma</span>';
        const defThreat = threatLevel(t.guards?.length ? t.guards : (t.defenders?.length ? t.defenders : baseDefenseEntries(t, charCatalog)), charCatalog, {
            fortressDefenses: t.fortressDefenses || (t.fortressDefense ? [t.fortressDefense] : []),
            defenseAux: t.defenseAux || null
        });
        const weak = isTooWeak(defThreat.total, myThreat().total);
        const banner = `🏰 Base de <b>${esc(t.username || 'Sem nome')}</b> — ${loot.length ? `se vencer, você leva ${loot.join(' + ')}.` : 'sem loot no momento.'}${defTxt}${structTxt}`
            + `<br>⚡ Ameaça: ${defThreat.total} (${defThreat.label})${weak ? ` · <b style="color:#ff7675">${esc(TOO_WEAK_MSG)}</b>` : ''}`;
        showTeamInfo(views, {
            banner,
            action: { label: weak ? '🚫 Muito fraca' : '⚔️ Atacar esta base', onClick: () => attackTarget(t) }
        });
    };
    ATTACK_RESULTS.querySelectorAll('[data-inspect]').forEach(card => {
        card.addEventListener('click', (e) => {
            if (e.target.closest('[data-idx]')) return;
            inspectTarget(currentTargets[Number(card.dataset.inspect)]);
        });
        card.addEventListener('keydown', (e) => {
            if (e.target !== card || (e.key !== 'Enter' && e.key !== ' ')) return;
            e.preventDefault();
            inspectTarget(currentTargets[Number(card.dataset.inspect)]);
        });
    });
}

function wireAttack() {
    $('attack-recent-btn').addEventListener('click', async () => {
        $('attack-status').textContent = 'Carregando as bases mais recentes…';
        const bp = await tryBasePublic();
        if (!bp) { $('attack-status').textContent = 'Sem conexão com a base pública — check a internet/Firebase.'; return; }
        const list = await bp.listRecentBases(6);
        renderTargets(list, 'Nenhuma base pública encontrada ainda — publique a sua (basta abrir qualquer página do jogo com a conta e esperar uns segundos).');
    });
    $('attack-search-btn').addEventListener('click', doSearch);
    $('attack-search').addEventListener('keydown', (e) => { if (e.key === 'Enter') doSearch(); });
    renderAttackStats();
}

async function doSearch() {
    const q = $('attack-search').value.trim();
    if (!q) { $('attack-status').textContent = 'Digite um nome de usuário exato.'; return; }
    $('attack-status').textContent = `Procurando bases de "${q}"…`;
    const bp = await tryBasePublic();
    if (!bp) { $('attack-status').textContent = 'Sem conexão com a base pública — check a internet/Firebase.'; return; }
    const list = await bp.searchBases(q, 6);
    renderTargets(list, `Nada encontrado para "${q}". O nome precisa ser exato (maiúsculas e minúsculas tanto faz).`);
}

// ---------- invasões (registro) ----------
// Reconstrói os lutadores do time invasor a partir da claim (catálogo + nível + build salvos).
// Permite abrir a ficha completa de quem atacou a Fortaleza, com atributos e habilidades.
function openRaidTeam(r) {
    const members = (Array.isArray(r?.team) ? r.team : []).filter(Boolean).map(c => {
        const ficha = charCatalog.find(x => x.id === c.id) || charCatalog.find(x => x.name === c.name);
        if (!ficha) return null;
        const level = Math.max(1, Math.floor(Number(c.level || 1) || 1));
        const fighter = applyProgress(ficha, { lv: level, spent: c.spent || {}, awake: c.awake || {} });
        fighter.level = level;
        return fighter;
    }).filter(Boolean);
    if (!members.length) {
        toast('Não consegui abrir os personagens desse ataque (ficha fora do catálogo).');
        return;
    }
    const who = r?.who || 'Invasor';
    showTeamInfo(members, {
        label: r?.npc ? 'Invasor NPC' : 'Invasor',
        banner: `⚔️ Time de <b>${esc(who)}</b> que atacou sua Fortaleza`
    });
}

function renderRaidLog() {
    const log = [...(getProfile().base.raidLog || [])].sort((a, b) => (Number(b?.at) || 0) - (Number(a?.at) || 0));
    $('raid-log').innerHTML = log.length
        ? log.map((r, idx) => {
            const aux = r.auxId ? (auxCache.get(r.auxId)?.name || r.auxId) : '';
            const time = r.at ? new Date(r.at).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
            const place = r.territoryName || (r.territoryId ? (getTerritory(getProfile().domination?.worldId || 'azaroth', r.territoryId)?.name || r.territoryId) : null);
            const outcome = r.outcome || (r.win ? 'win' : 'loss');
            const action = outcome === 'win'
                ? (place ? ` conquistou ${esc(place)} — você perdeu o território` : ' venceu a invasão')
                : outcome === 'camp_destroyed'
                    ? ` destruiu o acampamento em ${esc(place || 'uma academia')} — região sem defesa reforçada`
                : outcome === 'npc_defended'
                    ? (place ? ` atacou ${esc(place)} (NPC) — você defendeu` : ' atacou sua base (NPC) — você defendeu')
                : outcome === 'npc_territory_lost'
                    ? ` tomou ${esc(place || 'um território')} (NPC) — território perdido`
                : outcome === 'npc_camp_destroyed'
                    ? ` destruiu o acampamento em ${esc(place || 'uma academia')} (NPC) — região sem defesa reforçada`
                : outcome === 'npc_loss'
                    ? ' atacou sua base (NPC) — você perdeu'
                : outcome === 'fled'
                    ? (place ? ` fugiu/desistiu em ${esc(place)}` : ' fugiu/desistiu da invasão')
                    : (place ? ` foi rebatido em ${esc(place)}` : ' perdeu a invasão');
            const simTag = r.npc && r.simulated ? ` <span style="color:#8b8b99">(${r.auto ? 'auto-simulada' : 'simulada'})</span>` : '';
            const diffTag = r.npc && r.difficulty ? ` <span style="color:${r.difficulty==='mestre'?'#ff7675':r.difficulty==='dificil'?'#f39c12':'#8b8b99'};font-size:.72rem">[${esc(r.difficulty==='mestre'?'Mestre':r.difficulty==='dificil'?'Difícil':'Moderado')}]</span>` : '';
            const team = Array.isArray(r.team) ? r.team.filter(Boolean) : [];
            const teamHtml = team.length
                ? `<div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap;align-items:center">
                    <span style="color:#9a9ab0;font-size:.75rem">Time:</span>
                    <button type="button" data-team="${idx}" title="Ver os personagens e a build de ${esc(r.who || 'Invasor')}" style="display:inline-flex;gap:8px;flex-wrap:wrap;align-items:center;padding:4px 8px;border-radius:10px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.1);cursor:pointer;color:#ddd;font:inherit">
                        ${team.map(c => `<span style="display:inline-flex;gap:5px;align-items:center;font-size:.72rem;color:#ddd">
                            <img src="${esc(imgSrc(c))}" alt="" style="width:28px;height:28px;border-radius:50%;object-fit:cover;background:#333" onerror="this.style.display='none'">
                            ${esc(c.name || '???')} <span style="color:#8b8b99">Nv ${Math.max(1, Number(c.level || 1))}</span>
                        </span>`).join('')}
                        <span style="color:#00d2d3;font-size:.72rem;font-weight:700">🔍 ver build</span>
                    </button>
                   </div>`
                : '';
            return `<div style="padding:8px 0;border-bottom:1px solid rgba(255,255,255,.06)"><b>${esc(r.who || 'Invasor')}</b> — ${action}${diffTag}${simTag}${r.coins ? ` · <b>${fmt(r.coins)} 🪙</b> saqueado(s)` : ''}${r.claimedCoins > r.coins ? ` · <span style="color:#8b8b99">reivindicado ${fmt(r.claimedCoins)}</span>` : ''}${aux ? ` · 🧰 ${esc(aux)}` : ''}${r.auxKept ? ' · 🛡️ artefato protegido (ficou)' : ''}${r.defenseDamage ? ` · 🏗️ −${fmt(r.defenseDamage)} de durabilidade` : ''}${r.win && r.duplicate ? ' · 🃏 duplicata (virou 400 🪙)' : ''}${time ? ` <small style="color:#7d7d90">(${time})</small>` : ''}${teamHtml}</div>`;
        }).join('')
        : '<div class="empty">Nenhuma invasão registrada ainda. Publique a sua base e espere alguém tentar a sorte.</div>';
    $('raid-log').querySelectorAll('[data-team]').forEach(btn => {
        btn.addEventListener('click', () => openRaidTeam(log[Number(btn.dataset.team)]));
    });
}

// ---------- invasão NPC ----------
// A UI global (npc-raid-global.js) cuida do aviso/defesa; aqui só garantimos a checagem com o catálogo já carregado.
async function handleNpcRaid() {
    try {
        const mod = await import('../modes/npc-raid-global.js');
        await mod.checkNpcRaidGlobal?.();
    } catch (e) { console.warn('[fortaleza] npc raid falhou', e); }
}

// Aviso único do que a liquidação aplicou. O boot e o onSnapshot podem pedir ao mesmo
// tempo: settleMyBase devolve a MESMA promessa/objeto, então guardamos o último anunciado.
let lastSettled = null;
function announceSettled(settled, { live = false } = {}) {
    if (!settled || settled === lastSettled) return;
    lastSettled = settled;
    const bits = [];
    if (settled.wins) {
        const loot = `${fmt(settled.coins)} 🪙${settled.auxIds.length ? ` e ${settled.auxIds.length} artefato(s)` : ''} levado(s)`;
        const short = settled.claimedCoins > settled.coins
            ? ` (reivindicado ${fmt(settled.claimedCoins)}; o cofre não tinha tudo)`
            : '';
        bits.push(loot + short);
    }
    if (settled.auxKept?.length) bits.push(`${settled.auxKept.length} artefato(s) protegido(s) do saque`);
    if (settled.defenseDamage) bits.push(`🏗️ defesas −${settled.defenseDamage} de durabilidade${settled.brokenDefenses?.length ? ` (${settled.brokenDefenses.length} quebrada(s))` : ''}`);
    if (settled.fails) bits.push(`${settled.fails} invasão(ões) rebatida(s)`);
    if (settled.lostTerritories?.length) bits.push(`${settled.lostTerritories.length} território(s) perdido(s): ${settled.lostTerritories.join(', ')}`);
    if (settled.destroyedCamps?.length) bits.push(`${settled.destroyedCamps.length} acampamento(s) destruído(s): ${settled.destroyedCamps.join(', ')} — região sem defesa reforçada`);
    if (!bits.length) return;
    toast(`${live ? '⚡ Sua base foi invadida agora' : '⚔️ Na sua base'}: ${bits.join(' · ')}.`);
}

// ---------- arranque ----------
async function boot() {
    try {
        await (await import('../data/cloud.js')).requireLogin();   // corta tudo antes de ler o perfil: a base pertence à conta
        document.getElementById('top').innerHTML = topbar('fortaleza');

        // Rendimento do cofre (20%/dia, calculado ao abrir a base) — só depois do login sincronizar o perfil
        const tick = vaultTick();
        refreshCoins();
        if (tick.gained > 0) toast(`🏛️ Seu cofre rendeu +${fmt(tick.gained)} moedas!`);

        const bp = await tryBasePublic();
        setAttackEnabled(!!bp);

        if (bp) {
            try {
                const settled = await bp.settleMyBase();
                if (settled) {
                    announceSettled(settled);
                    renderCoins(); renderAux(); renderFortressDefense(); renderRaidLog();
                }
            } catch (e) { console.warn('[fortaleza] não consegui ler a sua base pública', e); }

            try {
                await bp.syncMyBase();
                $('attack-status').textContent = '';
            } catch (e) {
                const msg = String(e?.message || e || '');
                const denied = /permission|insufficient/i.test(msg);
                $('attack-status').textContent = denied
                    ? '🔒 As suas regras do Firebase bloquearam a publicação da base. Inclua o bloco /bases/{uid} (ver `docs/firestore-bases.md`).'
                    : `❌ Não consegui publicar a sua base: ${msg}`;
                console.warn('[fortaleza] não consegui publicar a base', e);
            }

            // Vigilância em tempo real: se alguém atacar enquanto você está na Fortaleza, você vê na hora e o loot é debitado
            if (typeof bp.watchMyBase === 'function') {
                try {
                    const off = bp.watchMyBase(async (claims) => {
                        if (!claims.length) return;
                        try {
                            const settled = await bp.settleMyBase();
                            if (settled) {
                                announceSettled(settled, { live: true });
                                renderCoins(); renderAux(); renderFortressDefense(); renderRaidLog();
                            }
                        } catch (e) { console.warn('[fortaleza] não consegui debitar a invasão', e); }
                    });
                    if (typeof off === 'function') window.addEventListener('beforeunload', off);
                } catch (e) { console.warn('[fortaleza] não consegui ligar a vigilância da base', e); }
            }
        }

        const [charsRes, npcsRes, auxRes] = await Promise.all([getCharacters(), getNpcs(), getAux()]);
        charCatalog.push(...(charsRes?.list || []), ...(npcsRes?.list || []));
        (auxRes?.list || []).forEach(a => auxCache.set(a.id, a));
        $('guards-clear').addEventListener('click', () => { guardClear(); refreshGuards(); });
        renderCoins();
        wireVault();
        wireAttack();
        renderGuards();
        renderAux();
        renderFortressDefense();
        renderTrophies();
        renderRaidLog();
        await handleNpcRaid();
    } catch (e) {
        console.error('[fortaleza]', e);
        $('grid-owned').innerHTML = '<p style="color:#ff7675">Não consegui carregar o catálogo de personagens. Verifique a conexão e recarregue.</p>';
        $('grid-aux').innerHTML = '<p style="color:#ff7675">Catálogo indisponível.</p>';
    }
}
boot();
