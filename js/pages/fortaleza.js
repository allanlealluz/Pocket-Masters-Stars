// js/pages/fortaleza.js — Fortaleza do jogador: cofre, guardiões, artefatos expostos e troféus.
// A página exige login (como as outras áreas da conta): a base pertence à sua conta e
// precisa existir para outras pessoas te atacarem / você atacá-las.
import { getProfile, ownedAuxIds, isTraining, STORY_KEY, GUARD_MAX,
    CARRY_MAX, VAULT_AUX_MAX, getAuxLocations, moveAux, setDefenseAux,
    vaultTick, vaultDeposit, vaultWithdraw, toggleGuard, guardClear } from '../core/save.js';
import { getCharacters, getAux, getNpcs } from '../data/catalog.js';
import { applyProgress, RARITY_LABEL, rarityKey } from '../core/progression.js';
import { imgSrc } from '../ui/img.js';
// Missions moved to conta.html
import { showCharInfo, showTeamInfo } from '../ui/ui-info.js';
import { buildRaidEnemy, baseDefenseEntries, lootCoins } from '../modes/raid-run.js';
import { threatLevel, formatThreat, isTooWeak, TOO_WEAK_MSG } from '../core/threat.js';
import { WORLDS, STARTER_AUX, worldAuxIds } from '../data/story-data.js';
import { DOMINATION_WORLDS, getTerritory } from '../data/domination-data.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const fmt = (n) => Number(n).toLocaleString('pt-BR');
const story = (() => { try { return JSON.parse(localStorage.getItem(STORY_KEY) || '{}'); } catch { return {}; } })();
const auxCache = new Map();                                   // id -> { id, name, icon, ... }
const charCatalog = [];                                        // fichas do catálogo (uma vez só)

const toast = (msg) => {
    const t = $('toast');
    if (!t) return;
    t.textContent = msg;
    t.style.display = 'block';
    setTimeout(() => { t.style.display = 'none'; }, 3500);
};

// ---------- cofre da Fortaleza ----------
function renderCoins() {
    const p = getProfile();
    $('vault-balance').textContent = `${fmt(p.base.vault)} 🪙`;
    $('pocket-balance').textContent = `${fmt(p.coins)} 🪙`;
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
        <b>${esc(name)}</b>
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
    return threatLevel(guards, charCatalog);
}

async function attackTarget(t) {
    if (!t) return;
    const def = threatLevel(t.guards?.length ? t.guards : (t.defenders?.length ? t.defenders : baseDefenseEntries(t, charCatalog)), charCatalog);
    if (isTooWeak(def.total, myThreat().total)) { toast(TOO_WEAK_MSG); return; }
    const rr = await tryRaidRun();
    if (!rr) { $('attack-status').textContent = 'Sem conexão — check a internet/Firebase.'; return; }
    rr.setRaidTarget(t);
    rr.startRaidRun(t);
    // Registra a tentativa IMEDIATAMENTE: se a pessoa desistir, travar ou perder, a dona da base
    // vê que você tentou (a claim fica "rebatida"). Se ganhar, a claim de vitória entra logo em seguida
    // e a vítima colapsa as duas em uma única entrada "venceu".
    try {
        const bp = await tryBasePublic();
        if (bp) await bp.claimRaidOnVictim(t, {
            coins: 0, auxId: null, win: false, attempted: true,
            territoryId: t.territoryId || null, kind: t.kind === 'territory' ? 'territory' : 'base', capture: !!t.capture,
            team: rr.raidAttackerTeam()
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
        const thr = threatLevel(guards.length ? guards : (t.defenders?.length ? t.defenders : baseDefenseEntries(t, charCatalog)), charCatalog);
        const tooWeak = isTooWeak(thr.total, mine.total);
        const canAttack = !tooWeak;                 // base sem guardiões pode ser atacada; só o "muito fraca" bloqueia
        const thrColor = thr.color;
        const dom = t.domination;
        const domWorld = dom?.worldId ? (DOMINATION_WORLDS[dom.worldId]?.name || dom.worldId) : '';
        const domCount = Array.isArray(dom?.conquered) ? dom.conquered.length : 0;
        return `<div class="pick${canAttack ? '' : ' disabled'}" data-inspect="${i}" role="button" tabindex="0" aria-label="Ver os guardiões de ${esc(t.username || 'Sem nome')}" title="Toque para ver os guardiões antes de atacar">
            <span style="font-size:1.6rem;line-height:1">🏰</span>
            <b>${esc(t.username || 'Sem nome')}</b>
            ${domWorld ? `<span class="tag" style="color:#00d2d3;font-weight:700">⚔️ Dominação: ${esc(domWorld)}${domCount ? ` · ${domCount} territ.` : ''}</span>` : ''}
            <span class="lv">${n ? `${n} guardiã(s) · Nv ≈ ${avg}` : 'Sem guardiões · defesa local'}</span>
            <span class="tag" style="color:${thrColor};font-weight:700">⚡ Ameaça: ${thr.total} — ${thr.label}</span>
            ${tooWeak ? '<span class="tag" style="color:#ff7675">🚫 Muito fraca para você</span>' : ''}
            <span class="tag">Cofre: ${fmt(t.vault || 0)} 🪙</span>
            <span class="tag">⚠️ ${loose} desprotegido(s)</span>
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
        const defThreat = threatLevel(t.guards?.length ? t.guards : (t.defenders?.length ? t.defenders : baseDefenseEntries(t, charCatalog)), charCatalog);
        const weak = isTooWeak(defThreat.total, myThreat().total);
        const banner = `🏰 Base de <b>${esc(t.username || 'Sem nome')}</b> — ${loot.length ? `se vencer, você leva ${loot.join(' + ')}.` : 'sem loot no momento.'}${defTxt}`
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
function renderRaidLog() {
    const log = getProfile().base.raidLog || [];
    $('raid-log').innerHTML = log.length
        ? log.map(r => {
            const aux = r.auxId ? (auxCache.get(r.auxId)?.name || r.auxId) : '';
            const time = r.at ? new Date(r.at).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
            const place = r.territoryName || (r.territoryId ? (getTerritory(getProfile().domination?.worldId || 'azaroth', r.territoryId)?.name || r.territoryId) : null);
            const outcome = r.outcome || (r.win ? 'win' : 'loss');
            const action = outcome === 'win'
                ? (place ? ` conquistou ${esc(place)} — você perdeu o território` : ' venceu a invasão')
                : outcome === 'npc_defended'
                    ? (place ? ` atacou ${esc(place)} (NPC) — você defendeu` : ' atacou sua base (NPC) — você defendeu')
                : outcome === 'npc_territory_lost'
                    ? ` tomou ${esc(place || 'um território')} (NPC) — território perdido`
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
                    ${team.map(c => `<span style="display:inline-flex;gap:5px;align-items:center;padding:2px 6px;border-radius:999px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.08);font-size:.72rem;color:#ddd">
                        <img src="${esc(imgSrc(c))}" alt="" style="width:18px;height:18px;border-radius:50%;object-fit:cover;background:#333" onerror="this.style.display='none'">
                        ${esc(c.name || '???')}<span style="color:#8b8b99">Nv ${Math.max(1, Number(c.level || 1))}</span>
                    </span>`).join('')}
                   </div>`
                : '';
            return `<div style="padding:8px 0;border-bottom:1px solid rgba(255,255,255,.06)"><b>${esc(r.who || 'Invasor')}</b> — ${action}${diffTag}${simTag}${r.coins ? ` · <b>${fmt(r.coins)} 🪙</b> saqueado(s)` : ''}${aux ? ` · 🧰 ${esc(aux)}` : ''}${r.win && r.duplicate ? ' · 🃏 duplicata (virou 400 🪙)' : ''}${time ? ` <small style="color:#7d7d90">(${time})</small>` : ''}${teamHtml}</div>`;
        }).join('')
        : '<div class="empty">Nenhuma invasão registrada ainda. Publique a sua base e espere alguém tentar a sorte.</div>';
}

// ---------- invasão NPC ----------
// A UI global (npc-raid-global.js) cuida do aviso/defesa; aqui só garantimos a checagem com o catálogo já carregado.
async function handleNpcRaid() {
    try {
        const mod = await import('../modes/npc-raid-global.js');
        await mod.checkNpcRaidGlobal?.();
    } catch (e) { console.warn('[fortaleza] npc raid falhou', e); }
}

// ---------- arranque ----------
async function boot() {
    try {
        await (await import('../data/cloud.js')).requireLogin();   // corta tudo antes de ler o perfil: a base pertence à conta

        // Rendimento do cofre (20%/dia, calculado ao abrir a base) — só depois do login sincronizar o perfil
        const tick = vaultTick();
        if (tick.gained > 0) toast(`🏛️ Seu cofre rendeu +${fmt(tick.gained)} moedas!`);

        const bp = await tryBasePublic();
        setAttackEnabled(!!bp);

        if (bp) {
            try {
                const settled = await bp.settleMyBase();
                if (settled) {
                    const bits = [];
                    if (settled.wins) bits.push(`${fmt(settled.coins)} 🪙${settled.auxIds.length ? ` e ${settled.auxIds.length} artefato(s)` : ''} levado(s) na sua base`);
                    if (settled.fails) bits.push(`${settled.fails} invasão(ões) rebatida(s)`);
                    if (settled.lostTerritories?.length) bits.push(`${settled.lostTerritories.length} território(s) perdido(s): ${settled.lostTerritories.join(', ')}`);
                    toast(`⚔️ ${bits.join(' · ') || 'Sua base foi invadida'}.`);
                    renderCoins(); renderAux(); renderRaidLog();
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
                                const bits = [];
                                if (settled.wins) bits.push(`${fmt(settled.coins)} 🪙${settled.auxIds.length ? ` + ${settled.auxIds.length} artefato(s)` : ''} levado(s)`);
                                if (settled.fails) bits.push(`${settled.fails} rebatida(s)`);
                                if (settled.lostTerritories?.length) bits.push(`${settled.lostTerritories.length} território(s) perdido(s): ${settled.lostTerritories.join(', ')}`);
                                toast(`⚡ Sua base está sendo invadida agora — ${bits.join(' · ') || `${fmt(settled.settled)} fatura(s)`}.`);
                                renderCoins(); renderAux(); renderRaidLog();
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
