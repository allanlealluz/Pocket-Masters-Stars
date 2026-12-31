// js/modes/seasonal.js — navegação e recompensas dos eventos sazonais.
// Reaproveita o motor do Modo História (seletor -> luta -> storyGameOver), mas grava progresso,
// chefes e recompensas em um espaço separado. Não importa story.js para evitar ciclo de import.
//
// Personagens do evento NÃO ficam hardcoded aqui: vêm do catálogo com `eventId === ev.id`
// e `obtencao: ['evento']` — exatamente o que o Criador grava. A moeda é só o Cristal Dimensional.
// A loja vende só skins exclusivas; personagens saem do baú do evento.
import { NOW_KEY } from './events.js';
import { addXp, addDimensionalCrystals, spendDimensionalCrystals, buyChest, grantSkin,
         activateSkin, owns, ownedSkinIds, getProfile } from '../core/save.js';
import { coinsFor, xpFor, REPLAY_FACTOR } from '../core/progression.js';
import { availableOdds } from '../core/chests.js';
import { seasonalShopItems } from '../data/seasonal-events.js';
import {
    countSeasonalChest, countIncursionChest, markSeasonalBoss, markSeasonalCleared, seasonalCleared,
    incursionPlanetCleared
} from '../core/seasonal-progress.js';
import {
    isIncursionEvent, isIncursionStage, resolveIncursionEdition, getIncursionState,
    canFightIncursionPlanet, recordIncursionVictory
} from './incursao.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DEF_BTN = 'padding:12px 22px; font-size:1rem; background:#222; color:white; border:2px solid #2ecc71; border-radius:10px; cursor:pointer;';

// Fase atual do evento. Mesma chave do Modo História, mas com `seasonalId` no lugar de `worldId`.
// Eventos com edição (Incursão) também guardam `editionId` e `planetId`.
export function setSeasonalStage(ev, n, opts = {}) {
    const data = { seasonalId: ev.id, n };
    if (opts?.editionId) data.editionId = opts.editionId;
    if (opts?.planetId) data.planetId = opts.planetId;
    sessionStorage.setItem(NOW_KEY, JSON.stringify(data));
}

// Pool dinâmico: só quem foi criado para ESTE evento e marcado como obtenção por evento.
// A marcação precisa ser EXPLÍCITA: uma ficha sem `obtencao` cairia no evento legado e poderia
// vazar para o baú normal. Personagens de baú, time inicial, história ou coliseu ficam de fora.
const explicitEvent = (c) => Array.isArray(c?.obtencao)
    ? c.obtencao.includes('evento')
    : !!(c?.obtencao && typeof c.obtencao === 'object' && c.obtencao.evento === true);

// `noReward` marca inimigos/NPCs do evento (ex.: goblin natalino): eles entram nas fases
// como lutadores, mas nunca viram prêmio de baú nem vão para a coleção.
export function seasonalPool(ev, catalog = []) {
    const id = ev?.id;
    return (Array.isArray(catalog) ? catalog : [])
        .filter(c => c && c.eventId === id && explicitEvent(c) && !c.shopOnly && !c.noReward);
}

export const seasonalOdds = (ev, catalog = [], origem = 'evento') =>
    availableOdds(ev.chest, seasonalPool(ev, catalog), origem);

// Abre o baú do evento. `rand` é injetável para testes. Cobra Cristais Dimensionais.
// Em eventos com edição (Incursão), `opts.editionId` escolhe a contagem por edição.
export function buySeasonalChest(ev, catalog = [], rand = Math.random, opts = {}) {
    const pool = seasonalPool(ev, catalog);
    if (!pool.length) return { ok: false, reason: 'empty' };
    const r = buyChest(ev.chest, pool, 0.25, rand, 'evento', 'cristal');
    if (r.ok) {
        r.opened = opts?.editionId ? countIncursionChest(ev.id, opts.editionId) : countSeasonalChest(ev.id);
    }
    return r;
}

// Loja do evento: só skins. A skin entra em `profile.skins` e já é ativada no dono.
// Personagens (inclusive o Papai Noel) vêm do baú do evento.
export function buySeasonalSkin(ev, id, skinCatalog = []) {
    if (!ev?.shop) return { ok: false, reason: 'empty' };
    const skin = seasonalShopItems(ev, [], skinCatalog).skins.find(s => s.id === id);
    if (!skin) return { ok: false, reason: 'empty' };
    if (ownedSkinIds().includes(id)) return { ok: false, reason: 'owned' };
    if (!spendDimensionalCrystals(Number(skin.price) || 0)) return { ok: false, reason: 'crystals' };
    grantSkin(id);
    // Só ativa automaticamente se o dono da skin já estiver na coleção.
    if (skin.charId && owns(skin.charId)) activateSkin(skin.charId, id);
    return { ok: true, skin };
}

// Saldo usado pela vitrine da loja (o mesmo Cristal do baú e das fases).
export const seasonalBalance = () => Number(getProfile().dimensionalCrystals) || 0;

const INCURSION_BLOCK_MSG = {
    destroyed: '💥 Este planeta já foi destruído.',
    ended: '🌌 A Incursão desta edição já terminou.',
    no_protection: '🛡️ Escolha primeiro um planeta para proteger.',
    lost: '💔 Você perdeu o progresso deste planeta.',
    planet: 'Planeta inválido.',
    edition: 'Edição da Incursão inválida.'
};

// Fim de luta da Incursão: valida o planeta atacado, paga cristais/XP (30% na repetição),
// registra o dano global e mostra destruição/sobrevivente/colapso e bônus do protegido.
function incursionOverHtml({ win, ev, stage, ids = [], trained = [], btn = DEF_BTN, editionId = null, planetId = null, now = Date.now() }) {
    const info = resolveIncursionEdition(ev, editionId || stage?.editionId, now);
    const eid = info.editionId;
    const pid = planetId || stage?.planetId || null;
    const planetDef = (info.edition?.planets || []).find(p => p?.id === pid) || null;
    const planetName = planetDef?.name || pid || 'Planeta';
    const planetIcon = planetDef?.icon || '🪐';
    let body = '';
    let next = false;

    if (win) {
        const gate = canFightIncursionPlanet(ev, eid, pid, now);
        if (!gate.ok) {
            body = `<p style="margin:0;color:#ff7675;font-size:1.05rem">${esc(INCURSION_BLOCK_MSG[gate.reason] || 'Não foi possível atacar este planeta.')}</p>`;
        } else {
            const replay = stage.n <= incursionPlanetCleared(ev.id, eid, pid);
            const g = stage.n;
            const base = Number(stage.crystalReward) || coinsFor(g, stage.boss, false);
            const crystals = Math.max(1, Math.round(base * (replay ? REPLAY_FACTOR : 1)));
            const xp = xpFor(g, stage.boss, replay);
            addDimensionalCrystals(crystals);
            const ups = addXp(ids, xp);
            const before = getIncursionState(ev, eid, now);
            const wasDestroyed = !!before?.planets?.[pid]?.destroyed;
            const rec = recordIncursionVictory(ev, eid, pid, stage, { now });
            if (rec.ok) {
                const dmgLine = rec.protectedPlanet
                    ? `<p style="margin:0;color:#55efc4;font-size:1rem">🛡️ ${planetIcon} ${esc(planetName)} (protegido): fase ${stage.n}/${ev.stages} concluída — vitórias aqui não causam dano global</p>`
                    : `<p style="margin:0;color:#a29bfe;font-size:1rem">${planetIcon} ${esc(planetName)}: -${rec.damage} de integridade`
                        + (rec.planetHp != null ? ` (${Math.max(0, rec.planetHp)}/${Math.max(1, rec.planetMaxHp)})` : '') + `</p>`;
                body = `<p style="margin:0;color:#f1c40f;font-size:1.1rem">+${crystals} 💎 · +${xp} XP${replay ? ' (fase repetida)' : ''}</p>`
                    + dmgLine
                    + (rec.bossFirst ? `<p style="margin:0;color:#ffeaa7;font-size:1.05rem">👑 ${esc(stage.name)} derrotado!</p>` : '');
                if (rec.planetDestroyed && !wasDestroyed) {
                    body += `<p style="margin:0;color:#ff7675;font-size:1.1rem">💥 ${esc(planetName)} foi destruído e saiu da Incursão!</p>`;
                }
                if (rec.reconciled?.lost) {
                    body += `<p style="margin:0;color:#ff7675;font-size:1rem">💔 Seu planeta protegido foi destruído: o progresso e os bônus restantes dele foram perdidos.</p>`;
                }
                if (rec.ended) {
                    if (rec.survivor) {
                        const surv = (info.edition?.planets || []).find(p => p.id === rec.survivor);
                        body += `<p style="margin:0;color:#55efc4;font-size:1.15rem">🏆 ${esc(surv?.name || rec.survivor)} é o planeta sobrevivente da Incursão!</p>`;
                    } else if (rec.collapsed) {
                        body += `<p style="margin:0;color:#ff7675;font-size:1.1rem">🌌 O prazo acabou: os planetas restantes colidiram e não sobrou nenhum.</p>`;
                    }
                }
                for (const b of rec.bonus?.paid || []) {
                    const label = b.key === 'protectedSurvive' ? 'Bônus de sobrevivência do protegido' : 'Bônus de conclusão do protegido';
                    body += `<p style="margin:0;color:#f1c40f;font-size:1.05rem">🎁 ${label}: +${b.crystals} 💎</p>`;
                }
                body += ups.map(u => `<p style="margin:0;color:#55efc4">⬆️ ${esc(u.id)} subiu para o nível ${u.to}</p>`).join('');
                if (trained.length) body += `<p style="margin:0;color:#74b9ff">🏋️ Um treino terminou! Busque no Treinador.</p>`;
                next = stage.n < ev.stages && canFightIncursionPlanet(ev, eid, pid, now).ok;
            } else {
                body = `<p style="margin:0;color:#ff7675;font-size:1.05rem">${esc(INCURSION_BLOCK_MSG[rec.reason] || 'Não foi possível registrar a vitória.')}</p>`;
            }
        }
    } else {
        body = `<p style="margin:0;color:#ff7675;font-size:1.1rem">💨 ${esc(stage.name)} venceu desta vez. A Incursão continua aberta.</p>`;
    }

    const done = win && stage.n === ev.stages;
    const tail = `<div style="display:flex; gap:12px; flex-wrap:wrap; justify-content:center; margin-top:10px">
        ${next ? `<button onclick="storyNext()" style="${btn}">Próxima fase</button>
                  <button onclick="storyChangeTeam()" style="${btn}">Trocar time</button>` : ''}
        <button onclick="location.replace('pages/eventos.html?evento=${encodeURIComponent(ev.id)}&edicao=${encodeURIComponent(eid || '')}&planeta=${encodeURIComponent(pid || '')}')" style="${btn}">Mapa do evento</button>
        <button onclick="location.replace('pages/colecao.html')" style="${btn}">Coleção</button>
    </div>`;
    const head = `<p style="margin:0;color:#ccc">${ev.icon || '🪐'} ${esc(ev.name)} — ${planetIcon} ${esc(planetName)} · ${esc(stage.name)}</p>`
        + (done ? `<p style="margin:0;color:#f1c40f;font-size:1.15rem">🎉 Você concluiu ${esc(planetName)}!</p>` : '');
    return head + body + tail;
}

// Fim da luta de um evento sazonal. Devolve o HTML da tela final (o story.js guarda em cache).
// As fases pagam só Cristal Dimensional e XP: personagem NÃO cai de fase (só do baú).
export function seasonalOver({ win, event: ev, stage, ids = [], trained = [], btn = DEF_BTN, editionId = null, planetId = null, now = Date.now() }) {
    if (!ev) return '';
    if (isIncursionEvent(ev) || isIncursionStage(stage)) {
        return incursionOverHtml({ win, ev, stage, ids, trained, btn, editionId, planetId, now });
    }
    let body = '';

    if (win) {
        const replay = stage.n <= seasonalCleared(ev.id);
        const g = stage.n;                         // fases do evento têm escala própria (1..N)
        // Eventos com prêmio own (Natal) pagam 20/40/80 e 200 na fase final; os demais
        // seguem a curva da História. Fase repetida rende 30% do valor cheio.
        const base = Number(stage.crystalReward) || coinsFor(g, stage.boss, false);
        const crystals = Math.max(1, Math.round(base * (replay ? REPLAY_FACTOR : 1)));
        const xp = xpFor(g, stage.boss, replay);
        addDimensionalCrystals(crystals);
        const ups = addXp(ids, xp);
        markSeasonalCleared(ev.id, stage.n);

        body = `<p style="margin:0;color:#f1c40f;font-size:1.1rem">+${crystals} 💎 · +${xp} XP${replay ? ' (fase repetida)' : ''}</p>`
            + ups.map(u => `<p style="margin:0;color:#55efc4">⬆️ ${esc(u.id)} subiu para o nível ${u.to}</p>`).join('');

        if (stage.boss && !replay && markSeasonalBoss(ev.id, stage.n)) {
            body += `<p style="margin:0;color:#ffeaa7;font-size:1.05rem">👑 ${esc(stage.name)} derrotado!</p>`;
        }
        if (trained.length) body += `<p style="margin:0;color:#74b9ff">🏋️ Um treino terminou! Busque no Treinador.</p>`;
    } else {
        body = `<p style="margin:0;color:#ff7675;font-size:1.1rem">💨 ${esc(stage.name)} venceu desta vez. O evento continua aberto.</p>`;
    }

    const next = win && stage.n < ev.stages;
    const done = win && stage.n === ev.stages;
    const tail = `<div style="display:flex; gap:12px; flex-wrap:wrap; justify-content:center; margin-top:10px">
        ${next ? `<button onclick="storyNext()" style="${btn}">Próxima fase</button>
                  <button onclick="storyChangeTeam()" style="${btn}">Trocar time</button>` : ''}
        <button onclick="location.replace('pages/eventos.html?evento=${encodeURIComponent(ev.id)}')" style="${btn}">Mapa do evento</button>
        <button onclick="location.replace('pages/colecao.html')" style="${btn}">Coleção</button>
    </div>`;
    const head = `<p style="margin:0;color:#ccc">${ev.icon} ${esc(ev.name)} — ${esc(stage.name)}</p>`
        + (done ? `<p style="margin:0;color:#f1c40f;font-size:1.15rem">🎉 Você concluiu o ${esc(ev.name)}!</p>` : '');
    return head + body + tail;
}
