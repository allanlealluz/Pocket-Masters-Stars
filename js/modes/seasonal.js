// js/modes/seasonal.js — navegação e recompensas dos eventos sazonais.
// Reaproveita o motor do Modo História (seletor -> luta -> storyGameOver), mas grava progresso,
// chefes e recompensas em um espaço separado. Não importa story.js para evitar ciclo de import.
//
// Personagens do evento NÃO ficam hardcoded aqui: vêm do catálogo com `eventId === ev.id`
// e `obtencao: ['evento']` — exatamente o que o Criador grava. A moeda é só o Cristal Dimensional.
// A loja vende esses mesmos personagens e skins exclusivas pelo mesmo Cristal.
import { NOW_KEY } from './events.js';
import { addXp, addDimensionalCrystals, spendDimensionalCrystals, buyChest, grantChar, grantSkin,
         activateSkin, owns, ownedSkinIds, getProfile } from '../core/save.js';
import { coinsFor, xpFor, REPLAY_FACTOR } from '../core/progression.js';
import { availableOdds } from '../core/chests.js';
import { seasonalShopItems } from '../data/seasonal-events.js';
import { countSeasonalChest, markSeasonalBoss, markSeasonalCleared, seasonalCleared } from '../core/seasonal-progress.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DEF_BTN = 'padding:12px 22px; font-size:1rem; background:#222; color:white; border:2px solid #2ecc71; border-radius:10px; cursor:pointer;';

// Fase atual do evento. Mesma chave do Modo História, mas com `seasonalId` no lugar de `worldId`.
export function setSeasonalStage(ev, n) {
    sessionStorage.setItem(NOW_KEY, JSON.stringify({ seasonalId: ev.id, n }));
}

// Pool dinâmico: só quem foi criado para ESTE evento e marcado como obtenção por evento.
// A marcação precisa ser EXPLÍCITA: uma ficha sem `obtencao` cairia no evento legado e poderia
// vazar para o baú normal. Personagens de baú, time inicial, história ou coliseu ficam de fora.
const explicitEvent = (c) => Array.isArray(c?.obtencao)
    ? c.obtencao.includes('evento')
    : !!(c?.obtencao && typeof c.obtencao === 'object' && c.obtencao.evento === true);

// `noReward` marca inimigos/NPCs do evento (ex.: goblin natalino): eles entram nas fases
// como lutadores, mas nunca viram prêmio de baú/chefe nem vão para a coleção.
export function seasonalPool(ev, catalog = []) {
    const id = ev?.id;
    return (Array.isArray(catalog) ? catalog : [])
        .filter(c => c && c.eventId === id && explicitEvent(c) && !c.shopOnly && !c.noReward);
}

export const seasonalOdds = (ev, catalog = [], origem = 'evento') =>
    availableOdds(ev.chest, seasonalPool(ev, catalog), origem);

// Abre o baú do evento. `rand` é injetável para testes. Cobra Cristais Dimensionais.
export function buySeasonalChest(ev, catalog = [], rand = Math.random) {
    const pool = seasonalPool(ev, catalog);
    if (!pool.length) return { ok: false, reason: 'empty' };
    const r = buyChest(ev.chest, pool, 0.25, rand, 'evento', 'cristal');
    if (r.ok) r.opened = countSeasonalChest(ev.id);
    return r;
}

// Loja do evento: compra direta com Cristal Dimensional. O personagem entra na coleção
// como qualquer outro (`grantChar`); a skin entra em `profile.skins` e já é ativada no dono.
export function buySeasonalChar(ev, catalog = [], id) {
    if (!ev?.shop) return { ok: false, reason: 'empty' };
    const item = seasonalShopItems(ev, catalog).chars.find(c => c.id === id);
    if (!item) return { ok: false, reason: 'empty' };
    if (owns(id)) return { ok: false, reason: 'owned' };
    if (!spendDimensionalCrystals(item.price)) return { ok: false, reason: 'crystals' };
    grantChar(item);
    return { ok: true, char: item };
}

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

// Prêmio de chefe: primeiro personagem do evento ainda não obtido. Repetido vira Cristal Dimensional.
function bossReward(ev, pool, bonus = 0) {
    const next = pool.find(c => !owns(c.id));
    if (!next) {
        return {
            html: `<p style="margin:0;color:#ffeaa7;font-size:1.05rem">🎁 Nenhum personagem deste evento foi cadastrado no Criador ainda.</p>`,
            bonus: bonus + 1
        };
    }
    const isNew = grantChar(next);
    return {
        html: `<p style="margin:0;color:#55efc4;font-size:1.1rem">🌟 ${esc(next.name)} se juntou a você!</p>`
            + (isNew ? '' : `<p style="margin:0;color:#a29bfe">✨ Já era seu: +1 Cristal Dimensional.</p>`),
        bonus: bonus + (isNew ? 0 : 1)
    };
}

// Fim da luta de um evento sazonal. Devolve o HTML da tela final (o story.js guarda em cache).
export function seasonalOver({ win, event: ev, stage, ids = [], trained = [], btn = DEF_BTN, catalog = [] }) {
    if (!ev) return '';
    const pool = seasonalPool(ev, catalog);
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
            const r = bossReward(ev, pool, Number(stage.crystals) || 0);
            if (r.bonus) addDimensionalCrystals(r.bonus);
            body += `<p style="margin:0;color:#ffeaa7;font-size:1.05rem">👑 ${esc(stage.name)} derrotado!</p>`
                + r.html
                + (r.bonus ? `<p style="margin:0;color:#a29bfe">✨ +${r.bonus} Cristal Dimensional de bônus!</p>` : '');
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
