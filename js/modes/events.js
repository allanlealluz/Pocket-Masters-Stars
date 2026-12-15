// js/events.js — eventos aleatórios do Modo História: EMBOSCADA (rouba moedas se perder) e MINICHEFE (chance de ganhar o personagem).
// A EMBOSCADA pode vir vazia ou trazer um personagem do mundo (chance de capturar ao vencer, por raridade: normal 45% / raro 25% / épico e lendário 10%).
// Lendário aparece com menos frequência e entra com mais pontos e nível (luta bem difícil; ainda assim 10% de chance de capturar).
// Não importa o story.js (o story.js é quem importa este arquivo). Todo o balanceamento está em CFG.
//
// Fluxo:  vence uma fase -> rollEvent() sorteia -> fica "pendente" no localStorage -> jogador escolhe
//         Lutar / Fugir -> luta (fase sintética, ver eventStage) -> eventOver() paga ou cobra e limpa o pendente.
// Anti-fuga: o pendente vira "started" quando a luta começa. Se a página recarregar ou o jogador sair do
// meio da luta, o mapa (resolveAbandoned) ou o próprio recarregamento (beginEvent) conta como derrota.
import { WORLDS, worldCharIds, buildStages, STAGES_PER_WORLD, CHAPTER2,
    STORY_CRYSTAL_GAIN, storyCrystalForStage } from '../data/story-data.js';
import { getProfile, spendCoins, addCoins, addXp, grantChar, owns } from '../core/save.js';
import { addElementalCrystals } from '../core/transcendence.js';
import { globalStage, coinsFor, xpFor, rarityKey } from '../core/progression.js';
import { getCharacters } from '../data/catalog.js';
import { personagensDeEventoGenerico } from '../core/acquisition.js';

export const NOW_KEY = 'pocketStageNow';     // mesma chave que o story.js usa para "fase atual"
const KEY = 'pocketEvents';                  // { pending, cooldown, msg }

export const CFG = {
    minStage: 2,                 // nunca na fase 1 de um mundo
    ambushChance: 0.25,          // depois de vencer uma fase comum
    minibossChance: 0.20,
    cooldown: 1,                 // vitórias sem evento depois de um evento

    // emboscada
    minCoinsAmbush: 30,          // com menos moedas que isso não rola (não tem o que roubar)
    lossPct: 0.20,               // perde 20% das moedas...
    lossMin: 15,                 // ...no mínimo 15...
    lossCapMult: 4,              // ...e no máximo 4x o que a fase paga
    fleePct: 0.5,                // fugir custa metade da perda
    ambushRewardMult: 0.6,       // vencer paga 60% de uma fase normal
    ambCharChance: 0.35,         // chance da emboscada vir com um personagem do mundo
    ambLegendaryChance: 0.10,    //   ...e chance de ser um lendário (luta absurda, épico comprimido)
    ambBonusPts: { normal: 2, rare: 4, epic: 6, legendary: 12 },   // pontos extras que ele recebe na emboscada
    ambLegendLevel: 2,           // lendário entra 2 níveis acima (em vez de 1); os outros entram igual/1 acima
    captureAmb: { normal: 0.45, rare: 0.25, epic: 0.10, legendary: 0.10 }, // chance de capturar ao vencer a emboscada

    // minichefe
    miniBonusPts: { normal: 4, rare: 6, epic: 8, legendary: 10 },       // pontos extras no personagem
    capture: { normal: 0.60, rare: 0.35, epic: 0.15, legendary: 0.08 }, // chance base de ganhar ao vencer
    capturePerAlive: 0.07,       // + por lutador seu ainda vivo no fim
    captureFast: 0.10,           // + se vencer rápido
    captureFastMs: 60000,
    captureMax: 0.95,
    miniDupCoins: 20             // se por acaso você já tinha ganhado ele
};

// ---------- estado salvo ----------
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const write = (s) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { console.warn('[events] não consegui salvar', e); } };
export const pendingEvent = () => read().pending || null;
const clearPending = () => { const s = read(); delete s.pending; write(s); };
const setMsg = (m) => { const s = read(); s.msg = m; write(s); };
export function takeMessage() { const s = read(); const m = s.msg || null; if (m) { delete s.msg; write(s); } return m; }

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// o catálogo carrega em segundo plano (precisamos saber a raridade e o mundo do personagem do minichefe)
let CATALOG = [];
if (typeof window !== 'undefined') getCharacters().then(r => { CATALOG = r.list; }).catch(() => {});

// dados da última luta (o story-hook preenche antes de pagar)
let battleInfo = { alive: 0, time: Infinity };
export const noteBattle = (i) => { battleInfo = { ...battleInfo, ...i }; };

// ---------- sorteio ----------
// Eventos do Capítulo 2 usam os arcos remixados; os do Capítulo 1 continuam nos arcos originais.
const worldForStage = (world, stage) => {
    const c2 = stage?.chapter === 2 ? CHAPTER2.worlds[world.id] : null;
    return c2 ? { ...world, arcs: c2.arcs } : world;
};
const arcOf = (world, n, stage) => worldForStage(world, stage).arcs[Math.floor((n - 1) / 5)];
const newId = () => `evt-${Date.now().toString(36)}`;

// chances de um personagem aparecer como inimigo na emboscada
function ambCharDetails(world, stage) {
    const pool = worldCharIds(world.id, personagensDeEventoGenerico(CATALOG)).filter(id => !owns(id))
        .map(id => CATALOG.find(c => c.id === id)).filter(Boolean);
    if (!pool.length) return null;
    const leg = pool.filter(c => rarityKey(c.rarity) === 'legendary');
    const nonLeg = pool.filter(c => rarityKey(c.rarity) !== 'legendary');
    const legendary = leg.length && Math.random() < CFG.ambLegendaryChance;
    const c = legendary ? pick(leg) : pick(nonLeg.length ? nonLeg : pool);
    const rk = rarityKey(c.rarity);
    const mobs = arcOf(world, stage.n, stage).mobs;
    const pickMob = () => mobs[Math.floor(Math.random() * mobs.length)] || mobs[0];
    const bonus = CFG.ambBonusPts[rk] ?? 2;
    return {
        enemies: [c.id, pickMob(), pickMob()].filter(Boolean),
        extra: { [c.id]: bonus },
        level: Math.min(5, stage.level + (rk === 'legendary' ? CFG.ambLegendLevel : 1)),
        charId: c.id, charName: c.name, image: c.image || '', rarity: rk
    };
}

function makeAmbush(world, stage) {
    const coins = getProfile().coins;
    if (coins < CFG.minCoinsAmbush) return null;
    const g = globalStage(world.id, stage.n, stage.chapter);
    const cap = CFG.lossCapMult * coinsFor(g, false, false);
    const loss = Math.min(coins, Math.max(CFG.lossMin, Math.min(cap, Math.round(coins * CFG.lossPct))));
    // chance de o inimigo conhecido subir a emboscada (se não tiver ninguém para usar, vira emboscada comum)
    const c = Math.random() < CFG.ambCharChance ? ambCharDetails(world, stage) : null;
    return {
        id: newId(), kind: 'ambush', worldId: world.id, n: stage.n, chapter: stage.chapter || 1,
        name: c ? `${c.charName} bloqueia o caminho` : 'Emboscada!',
        enemies: c ? c.enemies : shuffle(arcOf(world, stage.n, stage).mobs),
        aux: stage.n > 10 ? pick(world.auxPool) : null,
        level: c ? c.level : stage.level,
        loss, flee: Math.min(coins, Math.round(loss * CFG.fleePct)),
        extra: c ? c.extra : {},
        ...(c ? { charId: c.charId, charName: c.charName, image: c.image, rarity: c.rarity } : {}),
        started: false, bg: stage.bg || null
    };
}

function makeMiniboss(world, stage) {
    // personagens cujo campo "world" (ou a lista reserva) é este mundo e que o jogador ainda não tem
    const pool = worldCharIds(world.id, personagensDeEventoGenerico(CATALOG)).filter(id => !owns(id)).map(id => CATALOG.find(c => c.id === id)).filter(Boolean);
    if (!pool.length) return null;                       // mundo sem personagens cadastrados ou catálogo ainda carregando
    const c = pick(pool), rk = rarityKey(c.rarity), mobs = arcOf(world, stage.n, stage).mobs;
    return {
        id: newId(), kind: 'miniboss', worldId: world.id, n: stage.n, chapter: stage.chapter || 1, name: `${c.name} (Minichefe)`,
        charId: c.id, charName: c.name, image: c.image || '', rarity: rk,
        enemies: [c.id, mobs[1], mobs[2]], extra: { [c.id]: CFG.miniBonusPts[rk] ?? 4 },
        aux: stage.n > 10 ? pick(world.auxPool) : null,
        level: Math.min(4, stage.level + 1), started: false,
        bg: stage.bg || null
    };
}

// Chame depois de pagar a vitória de uma fase COMUM. Devolve o evento pendente ou null.
// Se o evento sorteado não puder rolar (ex.: sem moedas para a emboscada), tenta o outro.
export function rollEvent(world, stage) {
    if (stage.boss || stage.kind || stage.n < CFG.minStage) return null;
    const s = read();
    if (s.pending) return null;
    if ((s.cooldown || 0) > 0) { s.cooldown--; write(s); return null; }
    const r = Math.random();
    let ev = null;
    if (r < CFG.ambushChance) ev = makeAmbush(world, stage) || makeMiniboss(world, stage);
    else if (r < CFG.ambushChance + CFG.minibossChance) ev = makeMiniboss(world, stage) || makeAmbush(world, stage);
    if (!ev) return null;
    ev.chapter = stage.chapter || 1;
    s.pending = ev; s.cooldown = CFG.cooldown;
    write(s);
    return ev;
}

// Fase sintética para o story.js (mesmo formato de buildStages, mais kind e extra).
export function eventStage(id) {
    const p = pendingEvent();
    if (!p || p.id !== id) return null;
    return { n: p.n, id: p.id, chapter: p.chapter || 1, arc: 'Evento', name: p.name, boss: false, level: p.level, enemies: p.enemies,
        aux: p.aux, drops: [], kind: p.kind, extra: p.extra || {}, bg: p.bg || null };
}

// ---------- começo / abandono ----------
const applyLoss = (amount) => { const lost = Math.min(amount, getProfile().coins); if (lost > 0) spendCoins(lost); return lost; };

function abandon(p) {
    clearPending();
    if (p.kind === 'ambush') {
        const lost = applyLoss(p.loss);
        setMsg(`💸 Você abandonou a emboscada e perdeu ${lost} 🪙.`);
    } else setMsg(`${p.charName} foi embora.`);
}

// Chamado quando a luta do evento começa. Como o startAIMatch chama getStageSetup duas vezes
// (uma sem catálogo de auxiliares e outra com), o beginEvent é idempotente: se já começou,
// apenas retorna true sem abandonar (o abandono real é detectado por resolveAbandoned ao abrir o mapa).
export function beginEvent(id) {
    const s = read(), p = s.pending;
    if (!p || p.id !== id) return false;
    if (p.started) return true;   // já começou: a luta está em andamento (ou recarregou)
    p.started = true;
    write(s);
    return true;
}

// Chamado ao abrir o mapa: luta começada e nunca terminada (aba fechada, voltar do navegador) = derrota.
// Verifica também se há batalha ativa (battle object existente no sessionStorage) para não contar
// como fuga quando o jogador simplesmente mudou de tela sem finalizar a batalha atual.
export function resolveAbandoned() {
    const p = pendingEvent();
    // Se já estava marcado como "começado", conta como abandono (fuga/derrota)
    if (p && p.started) { abandon(p); return; }
    // Se não começou mas há battle salvo (ex.: jogador saiu no meio da carga), também trata como derrota
    if (p && sessionStorage.getItem('pocketBattle')) { abandon(p); return; }
    // Caso contrário, nada a fazer — o evento segue pendente para próxima tentativa
}

// ---------- botões ----------
export function acceptEvent() {
    const p = pendingEvent();
    if (!p || p.started) return;
    sessionStorage.setItem(NOW_KEY, JSON.stringify({ worldId: p.worldId, n: p.n, chapter: p.chapter || 1, event: p.id }));
    location.replace('pages/seletor.html?modo=historia');
}

export function fleeEvent() {
    const p = pendingEvent();
    if (!p || p.started) return;
    if (p.kind === 'ambush') setMsg(`🏃 Você fugiu da emboscada e deixou ${applyLoss(p.flee)} 🪙 para trás.`);
    else setMsg(`Você deixou ${p.charName} para lá.`);
    clearPending();
    location.replace('pages/historia.html');
}

function nextStage(worldId, n, chapter = 1, changeTeam = false) {
    if (n >= STAGES_PER_WORLD) return location.replace('pages/historia.html');
    const next = n + 1;
    sessionStorage.setItem(NOW_KEY, JSON.stringify({ worldId, n: next, chapter }));
    const world = WORLDS.find(w => w.id === worldId);
    const stage = world ? buildStages(world, chapter)[next - 1] : null;
    if (stage?.level != null) sessionStorage.setItem('pocketAILevel', String(stage.level));
    location.replace(changeTeam ? 'pages/seletor.html?modo=historia' : 'pages/luta.html');
}

if (typeof window !== 'undefined') {
    window.eventAccept = acceptEvent;
    window.eventFlee = fleeEvent;
    window.eventNext = (worldId, n, chapter = 1) => nextStage(worldId, n, chapter);
    window.eventNextTeam = (worldId, n, chapter = 1) => nextStage(worldId, n, chapter, true);
}

// ---------- telas ----------
const DEF_BTN = 'padding:12px 22px; font-size:1rem; background:#222; color:white; border:2px solid #e67e22; border-radius:10px; cursor:pointer;';
const box = (color, inner) => `<div style="background:#1f1f2b; border:2px solid ${color}; border-radius:12px; padding:14px 18px; max-width:440px; display:flex; flex-direction:column; gap:8px; align-items:center;">${inner}</div>`;

// chances de captura em minichefe (raro/épico tem chance por raridade; lendário 8%)
export const captureChance = (p) => {
    const c = CFG, base = c.capture[p.rarity] ?? 0.3;
    const bonus = battleInfo.alive * c.capturePerAlive + (battleInfo.time < c.captureFastMs ? c.captureFast : 0);
    return Math.min(c.captureMax, base + bonus);
};

// chances de captura numa emboscada com personagem (normal 45%/raro 25%/épico/lendário 10%)
export const ambCaptureChance = (p) => {
    const c = CFG, base = c.captureAmb[p.rarity] ?? 0.3;
    const bonus = battleInfo.alive * c.capturePerAlive + (battleInfo.time < c.captureFastMs ? c.captureFast : 0);
    return Math.min(c.captureMax, base + bonus);
};

// Cartão de oferta: aparece no fim da fase e no mapa (se o jogador saiu sem escolher).
export function eventCardHtml(p, btn = DEF_BTN) {
    if (p.kind === 'ambush') {
        if (p.charId) {
            const base = Math.round((CFG.captureAmb[p.rarity] ?? 0.3) * 100);
            return box('#e74c3c', `
                <b style="color:#e74c3c; font-size:1.2rem">⚠️ EMBOSCADA!</b>
                ${p.image ? `<img src="${esc(p.image)}" alt="" style="width:72px; height:72px; image-rendering:pixelated" onerror="this.style.display='none'">` : ''}
                <p style="margin:0;color:#ffd700;font-size:1rem;font-weight:700">${esc(p.charName)} bloqueia o caminho</p>
                <span style="color:#ccc">${p.rarity === 'legendary'
                    ? 'Um <b>lendário</b> aparece na sua frente — é uma luta que poucos vencem.'
                    : 'Um conhecido da região aparece na sua frente.'}</span>
                <span style="color:#f1c40f">Perder: −${p.loss} 🪙 · Fugir: −${p.flee} 🪙</span>
                <span style="color:#55efc4">Chance de capturar ao vencer: ~${base}% (mais se vencer rápido e sem baixas)</span>
                <div style="display:flex; gap:10px; flex-wrap:wrap; justify-content:center">
                    <button onclick="eventAccept()" style="${btn}">⚔️ Lutar</button>
                    <button onclick="eventFlee()" style="${btn}">🏃 Fugir (−${p.flee} 🪙)</button>
                </div>`);
        }
        return box('#e74c3c', `
            <b style="color:#e74c3c; font-size:1.2rem">⚠️ EMBOSCADA!</b>
            <span style="color:#ccc">Inimigos surgem no caminho e querem as suas moedas.</span>
            <span style="color:#f1c40f">Perder: −${p.loss} 🪙 · Fugir: −${p.flee} 🪙 · Vencer: recompensa</span>
            <div style="display:flex; gap:10px; flex-wrap:wrap; justify-content:center">
                <button onclick="eventAccept()" style="${btn}">⚔️ Lutar</button>
                <button onclick="eventFlee()" style="${btn}">🏃 Fugir (−${p.flee} 🪙)</button>
            </div>`);
    }
    const base = Math.round((CFG.capture[p.rarity] ?? 0.3) * 100);
    const crystalEl = (p.chapter || 1) === 2 ? storyCrystalForStage(p.worldId, p.n) : null;
    return box('#2ecc71', `
        <b style="color:#2ecc71; font-size:1.2rem">🌟 Você encontrou ${esc(p.charName)}!</b>
        ${p.image ? `<img src="${esc(p.image)}" alt="" style="width:72px; height:72px; image-rendering:pixelated" onerror="this.style.display='none'">` : ''}
        <span style="color:#ccc">Ele não vai se juntar a você sem uma luta, escoltado por dois aliados.</span>
        <span style="color:#f1c40f">Chance de ganhar ao vencer: ~${base}% (mais se vencer rápido e sem baixas)</span>
        ${crystalEl ? `<span style="color:#81ecec">💎 Vencer também dá +${STORY_CRYSTAL_GAIN.miniboss} cristal de ${esc(crystalEl)}.</span>` : ''}
        <div style="display:flex; gap:10px; flex-wrap:wrap; justify-content:center">
            <button onclick="eventAccept()" style="${btn}">⚔️ Desafiar</button>
            <button onclick="eventFlee()" style="${btn}">Deixar pra lá</button>
        </div>`);
}

// Fim da luta de um evento: paga/cobra, limpa o pendente e devolve o HTML da tela final.
export function eventOver({ win, world, stage, ids, btn = DEF_BTN }) {
    const p = pendingEvent();
    const buttons = (next) => `<div style="display:flex; gap:12px; flex-wrap:wrap; justify-content:center">
        ${next ? `<button onclick="eventNext('${world.id}', ${stage.n}, ${stage.chapter || 1})" style="${btn}">Próxima fase</button>
                  <button onclick="eventNextTeam('${world.id}', ${stage.n}, ${stage.chapter || 1})" style="${btn}">Trocar time</button>` : ''}
        <button onclick="location.replace('pages/historia.html')" style="${btn}">Mapa</button>
        ${win ? `<button onclick="location.replace('pages/colecao.html')" style="${btn}">Coleção</button>` : ''}</div>`;
    if (!p || p.id !== stage.id) return `<p style="margin:0;color:#ccc">Evento já encerrado.</p>${buttons(false)}`;

    const g = globalStage(world.id, stage.n, stage.chapter);
    let body = '';
    if (p.kind === 'ambush') {
        if (win) {
            const coins = Math.max(1, Math.round(coinsFor(g, false, false) * CFG.ambushRewardMult));
            const xp = Math.max(1, Math.round(xpFor(g, false, false) * CFG.ambushRewardMult));
            addCoins(coins); addXp(ids, xp);
            if (p.charId) {
                const chance = ambCaptureChance(p);
                const reward = `<p style="margin:0;color:#f1c40f">+${coins} 🪙 · +${xp} XP</p>`;
                if (Math.random() < chance) {
                    const isNew = grantChar({ id: p.charId, rarity: p.rarity });
                    if (!isNew) addCoins(CFG.miniDupCoins);
                    body = `<p style="margin:0;color:#55efc4;font-size:1.1rem">🛡️ Você repeliu ${esc(p.charName)} e ganhou a batalha!</p>
                        <p style="margin:0;color:#ffeaa7;font-size:1rem">🌟 ${esc(p.charName)} se juntou a você!</p>
                        ${reward}
                        <p style="margin:0;color:#ccc">${isNew ? 'Adicionado à sua coleção.' : `Você já tinha: +${CFG.miniDupCoins} 🪙`} (chance era ${Math.round(chance * 100)}%)</p>`;
                } else {
                    body = `<p style="margin:0;color:#55efc4;font-size:1.1rem">🛡️ Você venceu a emboscada!</p>
                        <p style="margin:0;color:#ffeaa7;font-size:1.05rem">${esc(p.charName)} escapou por pouco.</p>
                        ${reward}
                        <p style="margin:0;color:#ccc">A chance de capturar era ${Math.round(chance * 100)}%. Ele pode aparecer de novo.</p>`;
                }
            } else {
                body = `<p style="margin:0;color:#55efc4;font-size:1.1rem">🛡️ Você repeliu a emboscada!</p>
                    <p style="margin:0;color:#f1c40f">+${coins} 🪙 · +${xp} XP</p>`;
            }
        } else {
            body = `<p style="margin:0;color:#ff7675;font-size:1.1rem">💸 ${p.charId ? esc(p.charName) : 'Os bandidos'} levaram ${applyLoss(p.loss)} 🪙.</p>`;
        }
    } else if (win) {
        const chance = captureChance(p);
        addXp(ids, Math.max(1, Math.round(xpFor(g, false, false) * 0.5)));
        if (Math.random() < chance) {
            const isNew = grantChar({ id: p.charId, rarity: p.rarity });
            if (!isNew) addCoins(CFG.miniDupCoins);
            body = `<p style="margin:0;color:#2ecc71;font-size:1.2rem">🌟 ${esc(p.charName)} se juntou a você!</p>
                    <p style="margin:0;color:#ccc">${isNew ? 'Adicionado à sua coleção.' : `Você já tinha: +${CFG.miniDupCoins} 🪙`} (chance era ${Math.round(chance * 100)}%)</p>`;
        } else {
            body = `<p style="margin:0;color:#f6b93b;font-size:1.1rem">Por pouco! ${esc(p.charName)} escapou.</p>
                    <p style="margin:0;color:#ccc">A chance de ganhar era ${Math.round(chance * 100)}%. Ele pode aparecer de novo.</p>`;
        }
        // Cristal de minichefe: só no Capítulo 2, e toda vitória paga (refazer também rende).
        if ((stage.chapter || p.chapter || 1) === 2) {
            const el = storyCrystalForStage(world.id, stage.n);
            if (el) {
                const n = STORY_CRYSTAL_GAIN.miniboss;
                addElementalCrystals(el, n);
                body += `<p style="margin:0;color:#81ecec">💎 +${n} Cristal de ${esc(el)}!</p>`;
            }
        }
    } else {
        body = `<p style="margin:0;color:#ff7675;font-size:1.1rem">${esc(p.charName)} foi embora.</p>`;
    }
    clearPending();
    return body + buttons(stage.n < STAGES_PER_WORLD);
}