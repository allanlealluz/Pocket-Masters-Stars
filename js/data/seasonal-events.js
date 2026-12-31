// js/data/seasonal-events.js — eventos sazonais escolhidos pela data do aparelho.
// Módulo PURO (sem DOM, sem localStorage): serve ao topbar, à página de eventos, ao seletor e aos testes.
// Cada evento traz o próprio mundo (mapa/arcos/chefes), o próprio baú e os personagens exclusivos.
// O progresso fica separado em seasonal-progress.js; nada aqui mexe no pocketStory dos capítulos.

import { incursionDamageFor } from '../core/incursao.js';

const pad = (n) => String(n).padStart(2, '0');

// Um evento pode ter `windows` (janelas rotativas, cada uma com id/edição) ou o formato
// antigo `start`/`end` (MM-DD). Janela com `year` fixo acontece só naquele ano; sem `year`
// é recorrente todo ano e gera um `editionId` único por ano (`<base>_<ano>`).
// Quando fim < início, a janela atravessa o Ano Novo (ex.: 20/12 a 06/01).
function eventWindowsOf(ev) {
    if (Array.isArray(ev.windows) && ev.windows.length) return ev.windows;
    if (ev.start && ev.end) return [{ id: ev.id, editionId: ev.id, start: ev.start, end: ev.end }];
    return [];
}

function windowOccurrences(win, ev, now) {
    if (!win?.start || !win?.end) return [];
    const wrap = win.end < win.start;
    const baseKey = win.editionId || win.id || ev.id;
    const fixedYear = Number.isFinite(Number(win.year)) && Number(win.year) > 0 ? Number(win.year) : null;
    const y = now.getFullYear();
    const years = fixedYear ? [fixedYear] : Array.from({ length: 6 }, (_, i) => y - 1 + i);
    return years.map(year => {
        const start = new Date(`${year}-${win.start}T00:00:00`).getTime();
        const end = new Date(`${year + (wrap ? 1 : 0)}-${win.end}T23:59:59`).getTime();
        const uniqueYear = !fixedYear;
        return {
            start, end, year, active: false,
            window: win,
            editionKey: baseKey,
            editionId: uniqueYear ? `${baseKey}_${year}` : baseKey,
            winId: win.id || baseKey
        };
    });
}

function allOccurrences(ev, now = new Date()) {
    return eventWindowsOf(ev)
        .flatMap(win => windowOccurrences(win, ev, now))
        .filter(o => Number.isFinite(o.start) && Number.isFinite(o.end))
        .sort((a, b) => a.start - b.start);
}

// Janela ativa agora ou a PRÓXIMA a abrir (com editionId/editionKey). null se só há janelas
// fixas já encerradas.
export function activeEventWindow(ev, now = new Date()) {
    if (!ev) return null;
    const occ = allOccurrences(ev, now);
    if (!occ.length) return null;
    const t = now.getTime();
    const active = occ.find(o => t >= o.start && t <= o.end);
    if (active) return { ...active, active: true };
    const next = occ.find(o => o.start > t);
    return next ? { ...next, active: false } : null;
}

// Ocorrência de uma edição específica (para achar o prazo de uma edição já iniciada etc.).
// Aceita o id único da ocorrência ("inc1_2027") ou a chave base ("inc1"): para a chave
// base de uma janela recorrente, prefere a ocorrência ativa, depois a próxima, e só então
// a mais recente (não a mais antiga da lista).
export function editionOccurrence(ev, editionId, now = new Date()) {
    if (!ev || !editionId) return null;
    const occ = allOccurrences(ev, now);
    const exact = occ.find(o => o.editionId === editionId);
    if (exact) return exact;
    const keyed = occ.filter(o => o.editionKey === editionId);
    if (!keyed.length) return null;
    const t = now.getTime();
    return keyed.find(o => t >= o.start && t <= o.end)
        || keyed.find(o => o.start > t)
        || keyed[keyed.length - 1];
}

// Compatibilidade: devolve { start, end, active } (mais os metadados da janela/edição).
export function eventWindow(ev, now = new Date()) {
    const occ = activeEventWindow(ev, now);
    if (occ) return occ;
    const all = allOccurrences(ev, now);
    if (all.length) return { ...all[all.length - 1], active: false };
    return { start: 0, end: 0, active: false };
}

export const eventActive = (ev, now = new Date()) => !!ev && !!activeEventWindow(ev, now)?.active;

export const activeSeasonalEvents = (now = new Date()) =>
    SEASONAL_EVENTS.filter(ev => eventActive(ev, now));

// Próximos eventos (ordenados por quando abrem).
export function upcomingSeasonalEvents(now = new Date(), limit = 3) {
    const t = now.getTime();
    return SEASONAL_EVENTS
        .map(ev => ({ ev, win: activeEventWindow(ev, now) }))
        .filter(x => x.win && !x.win.active && x.win.start > t)
        .map(x => ({
            ...x,
            startsAt: x.win.start,
            days: Math.max(0, Math.ceil((x.win.start - t) / 86400000))
        }))
        .sort((a, b) => a.startsAt - b.startsAt)
        .slice(0, limit);
}

export function getSeasonalEvent(id) {
    return SEASONAL_EVENTS.find(e => e.id === id) || null;
}

// Resolve a edição base de um evento sazonal. Aceita tanto a chave da edição ("inc1")
// quanto o editionId único de uma janela recorrente ("inc1_2027").
export function seasonalEdition(ev, editionId) {
    const editions = ev?.editions;
    if (!editions) return null;
    if (!editionId) {
        if (Array.isArray(editions)) return editions[0] || null;
        return Object.values(editions)[0] || null;
    }
    if (Array.isArray(editions)) {
        return editions.find(e => e.id === editionId) || null;
    }
    if (editions[editionId]) return editions[editionId];
    const m = String(editionId).match(/^(.+)_(\d{4})$/);
    if (m && editions[m[1]]) return editions[m[1]];
    return null;
}

export function seasonalEditionKey(ev, editionId) {
    const ed = seasonalEdition(ev, editionId);
    if (ed?.id) return ed.id;
    if (editionId && ev?.editions && typeof ev.editions === 'object' && !Array.isArray(ev.editions) && ev.editions[editionId]) return editionId;
    return editionId || null;
}

// Mundo da fase: para eventos com edições (Incursão), o mundo é o planeta escolhido.
export function seasonalWorld(ev, editionId = null, planetId = null) {
    if (!ev) return null;
    if (!ev.editions) return ev.world || null;
    const edition = seasonalEdition(ev, editionId);
    if (!edition) return ev.world || null;
    const list = edition.planets || [];
    const planet = list.find(p => p && p.id === planetId) || list[0] || null;
    if (!planet) return ev.world || edition.world || null;
    return {
        id: planet.id,
        world: planet.world || null,
        name: planet.name || planet.id,
        icon: planet.icon || ev.icon || '🪐',
        color: planet.color || ev.color,
        tagline: planet.tagline || edition.tagline || ev.tagline || '',
        desc: planet.desc || edition.desc || ev.desc || '',
        arcs: planet.arcs || [],
        bosses: planet.bosses || [],
        auxPool: planet.auxPool || [],
        bg: planet.bg || edition.bg || ev.bg
    };
}

// Fichas que vivem só no código do evento (não são escritas no Firestore). Hoje: o chefe final.
// O Papai Noel também pode ser obtido: sai do baú do evento (lendário, chance pequena).
const SANTA = {
    id: 'papai_noel',
    name: 'Papai Noel',
    world: 'natal',
    role: 'Heroi',
    types: ['Luz'],
    rarity: 'legendary',
    hp: 150, maxHp: 150, atk: 10, crit: 6, eva: 10,
    image: 'img/bosses/boss_papai_noel.png',
    npc: true,
    obtencao: ['evento'],
    eventId: 'natal',
    skills: [
        { name: 'Saco de Presentes', cost: 35, type: 'buff', mult: 0, hits: 0, critBonus: 0, critMult: 1,
          desc: 'Tira presentes do saco: ganha pressa, escudo e caixas para o time.',
          effects: [{ type: 'haste', target: 'self', duration: 5 },
                    { type: 'box', target: 'self', count: 2 }] },
        { name: 'Chicote das Renas', cost: 45, type: 'dmg', mult: 0.50, hits: 2, critBonus: 0, critMult: 1,
          desc: 'Dois golpes rápidos que deixam o alvo gelado: a cada uso reduz a esquiva dele (acumula).',
          effects: [{ type: 'frostbite', target: 'enemy', value: 10 }]},
        { name: 'Meia-Noite', cost: 70, type: 'buff', mult: 0, hits: 0, critBonus: 0, critMult: 1,
          desc: 'As renas atendem ao chamado: uma Rena Natalina completa entra em campo e luta ao seu lado.',
          effects: [{ type: 'invoke', target: 'self', name: 'Rena Natalina', icon: '🦌',
                      image: 'img/npcs/npc_natal_rena.png', types: ['Vento'],
                      hp: 42, atkPercent: 100, duration: 15, every: 4,
                      criteria: { assist: true, autonomous: true },
                      energyMode: 'own', energyMax: 60, energyRegen: 6, energyStart: 20,
                      skillsMode: 'custom',
                      skills: [
                          { name: 'Investida de Chifres', cost: 20, type: 'dmg', mult: 0.95, hits: 1, critBonus: 0, critMult: 1, desc: 'Avança com os chifres.' },
                          { name: 'Luzes Cegantes', cost: 40, type: 'debuff', mult: 0.5, hits: 1, critBonus: 0, critMult: 1,
                            desc: 'O pisca-pisca ofusca o alvo e embaralha a regeneração dele.',
                            effects: [{ type: 'weak', target: 'enemy', value: 10, duration: 3 },
                                      { type: 'curse', target: 'enemy', duration: 4 }] },
                          { name: 'Galope de Natal', cost: 60, type: 'buff', mult: 0, hits: 0, critBonus: 0, critMult: 1,
                            desc: 'Ganha velocidade e energia.', effects: [{ type: 'haste', target: 'self', duration: 4 }, { type: 'energy', target: 'self', value: 15 }] }
                      ] }] }
    ],
    // Papai Noel é o chefe final do Natal: tanque/suporte que segura o trenó enquanto os aliados
    // vivos o protegem e recebem presentes. Contra-jogo: Sem Buffs/Dispel nos presentes e derrubar
    // os aliados — sozinho ele perde a guarda e fica exposto.
    mechanics: [
        { type: 'giftbag', every: 10, first: 4, atk: 2, max: 4, duration: 12,
          banner: '🎁 SACO DE PRESENTES', sub: 'os presentes fortalecem os aliados' },
        { type: 'sleighGuard', perAlly: 10, maxReduction: 30, aloneTaken: 1.25,
          banner: '🛷 GUARDA DO TRENÓ' },
        { type: 'phase', hpBelow: 0.5, banner: '🎄 ÚLTIMO PRESENTE',
          sub: 'a magia do Natal se volta para o trenó', atkBonus: 2, regenMult: 1.5, heal: 30,
          effects: [{ type: 'shield', target: 'self', duration: 5 },
                    { type: 'haste', target: 'self', duration: 5 }] }
    ]
};

// Cópia das fichas extras do evento. Usada pelo story.js para que o chefe final exista
// no catálogo da luta mesmo sem estar no banco de dados. Eventos com edições (Incursão)
// também podem trazer extras por edição e por planeta.
export function seasonalExtraCatalog(ev, editionId = null, planetId = null) {
    if (!ev) return [];
    const list = [...(ev.extraChars || [])];
    if (ev.editions) {
        const edition = seasonalEdition(ev, editionId);
        if (edition) {
            list.push(...(edition.extraChars || []));
            const planets = edition.planets || [];
            const planet = planets.find(p => p && p.id === planetId) || planets[0] || null;
            if (planet) list.push(...(planet.extraChars || []));
        }
    }
    const seen = new Set();
    const out = [];
    for (const c of list) {
        if (!c?.id || seen.has(c.id)) continue;
        seen.add(c.id);
        out.push(JSON.parse(JSON.stringify(c)));
    }
    return out;
}

// Vitrine da loja: resolve os ids das fichas no catálogo (banco + extras do evento) e
// junta o preço em Cristais Dimensional. Não filtra posse: isso é feito na compra.
// `skinCatalog` traz as skins do Criador com `eventId === ev.id`; elas não aparecem na
// loja comum e entram aqui com o mesmo preço, agora em 💎.
export function seasonalShopItems(ev, catalog = [], skinCatalog = [], opts = {}) {
    if (!ev) return { chars: [], skins: [] };
    const all = [...seasonalExtraCatalog(ev, opts.editionId, opts.planetId), ...(Array.isArray(catalog) ? catalog : [])];
    const chars = (ev.shop?.chars || []).map(item => {
        const c = all.find(x => x.id === item.id);
        return c ? { ...c, price: Math.max(0, Number(item.price) || 0) } : null;
    }).filter(Boolean);
    const price = (v) => Math.max(0, Number(v) || 0);
    const skins = new Map();
    for (const s of (ev.shop?.skins || [])) skins.set(s.id, { ...s, price: price(s.price), eventId: s.eventId || ev.id });
    for (const s of (Array.isArray(skinCatalog) ? skinCatalog : [])) {
        if (!s?.id || s.eventId !== ev.id || skins.has(s.id)) continue;
        skins.set(s.id, {
            id: s.id, name: s.name || s.id, charId: s.charId, image: s.image || '', desc: s.desc || '',
            price: price(s.price), eventId: ev.id, fromDb: true
        });
    }
    return { chars, skins: [...skins.values()] };
}

// Fases de uma edição com planetas (Incursão): cada planeta tem o próprio mapa de 20 fases
// (4 arcos de 5, chefes em 5/10/15/20), com dano de integridade já calculado.
function buildEditionStages(ev, catalog, edition, opts = {}) {
    if (!edition) return [];
    const planets = edition.planets || [];
    const planet = planets.find(p => p && p.id === opts.planetId) || planets[0] || null;
    if (!planet) return [];
    const editionId = opts.editionId || edition.id || '';
    const arcs = planet.arcs || edition.arcs || [];
    const bosses = planet.bosses || [];
    const perArc = ev.stagesPerArc || edition.stagesPerArc || 5;
    const total = Number(ev.stages) || (perArc * Math.max(1, arcs.length));
    const tiers = ev.tiers || edition.tiers || [{ from: 1, to: total, id: 'unico', name: '', level: 1, crystals: 30 }];
    return Array.from({ length: total }, (_, i) => {
        const n = i + 1;
        const tier = tiers.find(t => n >= t.from && n <= t.to) || tiers[tiers.length - 1];
        const tierIndex = Math.max(0, tiers.findIndex(t => t === tier));
        const arc = arcs[Math.min(Math.max(0, arcs.length - 1), Math.floor(i / perArc))] || { name: 'Setor', mobs: [] };
        const j = i % perArc;
        const b = bosses.find(x => x.n === n) || null;
        const boss = !!b;
        const mobs = arc.mobs || [];
        const rotation = Array.from({ length: 3 }, (_, k) => mobs[(j + k) % mobs.length]).filter(Boolean);
        const bossLive = boss && catalog.length ? catalog.find(c => c.id === b.id) : null;
        const bossId = boss ? (bossLive?.id || b.id) : null;
        const enemies = bossId
            ? [bossId, ...rotation.filter(id => id !== bossId), ...mobs].filter((id, idx, all) => all.indexOf(id) === idx).slice(0, 3)
            : rotation;
        const within = n - (tier.from || 1);
        const rawG = 5 + tierIndex * 12 + Math.round(within * 1.2);
        const bonusPts = boss ? Math.round((b.bonusPts || 0) + tierIndex * 2) : 0;
        const extraPts = boss ? Math.round((b.extra ?? b.bonusPts ?? 0) + tierIndex * 2) : 0;
        const stage = {
            n,
            id: `${ev.id}-${edition.id || editionId}-${planet.id}-${n}`,
            seasonalId: ev.id,
            editionId,
            editionKey: edition.id || null,
            planetId: planet.id,
            planetName: planet.name || planet.id,
            arc: arc.name,
            tier: tier.id,
            tierName: tier.name,
            name: boss ? b.name : `${arc.name} ${j + 1}`,
            boss,
            final: boss && n === total,
            level: tier.level,
            enemyG: Math.max(1, rawG),
            enemies,
            aux: null,
            drops: [],
            extra: boss ? { [bossId]: extraPts } : {},
            bonusPts,
            hpMult: boss ? (b.hpMult || 1) : 1,
            crystalReward: Number(b?.crystals) || Number(tier.crystals) || 0,
            crystals: 0,
            bg: planet.bg || edition.bg || ev.bg
        };
        stage.damage = incursionDamageFor(ev, edition, planet, stage);
        return stage;
    });
}

// Fases do evento. Segue o formato que story.js já entende (n/id/arc/name/boss/level/enemies/...),
// com `seasonalId` para o motor saber que NÃO deve mexer no progresso dos mundos normais.
// `tier` separa 20 fases fáceis, 20 médias e 20 endgame; `crystalReward` é o prêmio em Cristais.
// Em eventos com edições (Incursão), `opts = { editionId, planetId }` escolhe o planeta.
export function buildSeasonalStages(ev, catalog = [], opts = {}) {
    if (!ev) return [];
    if (ev.editions) {
        const edition = seasonalEdition(ev, opts.editionId);
        return buildEditionStages(ev, catalog, edition, opts);
    }
    const arcs = ev.world.arcs;
    const bosses = ev.world.bosses || [];
    const perArc = ev.stagesPerArc || 5;
    const tiers = ev.tiers || [{ from: 1, to: ev.stages, id: 'unico', name: '', level: 2, crystals: 20 }];
    return Array.from({ length: ev.stages }, (_, i) => {
        const n = i + 1;
        const tier = tiers.find(t => n >= t.from && n <= t.to) || tiers[tiers.length - 1];
        const arc = arcs[Math.min(arcs.length - 1, Math.floor(i / perArc))];
        const j = i % perArc;
        const b = bosses.find(x => x.n === n) || null;
        const boss = !!b;
        const mobs = arc.mobs;
        // Tropas diferentes em cada posição. Cada arco tem 5 mobs para que as 5 fases
        // usem trios diferentes (com 4 mobs a 5ª fase repetia a 1ª). Os personagens do
        // evento entram no pool de inimigos: dá para enfrentar (e depois comprar) quem é
        // exclusivo do Natal.
        const rotation = Array.from({ length: 3 }, (_, k) => mobs[(j + k) % mobs.length]);
        // Se o banco trouxer uma versão nova do chefe, usa o id dela; senão fica o id do evento.
        const bossLive = boss && catalog.length ? catalog.find(c => c.id === b.id) : null;
        const bossId = boss ? (bossLive?.id || b.id) : null;
        const enemies = bossId
            ? [bossId, ...rotation.filter(id => id !== bossId), ...mobs].filter((id, idx, all) => all.indexOf(id) === idx).slice(0, 3)
            : rotation;
        // `enemyG` é só a escala de força; as recompensas usam `crystalReward` (20/40/80, 200 na final).
        // Curva suave por faixa (fácil/médio/endgame). A partir da fase 40 aplica -20% em toda
        // a escala de força (pontos/chefes), sem alterar as fichas-base dos personagens.
        // A base do endgame (45) encosta no fim do médio (fase 45 = 49 cru) sem degrau negativo.
        const tierBase = { facil: 0, medio: 18, endgame: 45 };
        const base = tierBase[tier.id] ?? 0;
        const within = n - (tier.from || 1);
        const level = tier.level;
        const rawG = base + 5 + Math.round(within * 1.1);
        const late = n >= 40 ? 0.8 : 1;
        const enemyG = Math.round(rawG * late);
        const bonusPts = boss ? Math.round((b.bonusPts || 0) * late) : 0;
        const extraPts = boss ? Math.round((b.extra || 0) * late) : 0;
        return {
            n,
            id: `${ev.id}-${n}`,
            seasonalId: ev.id,
            arc: arc.name,
            tier: tier.id,
            tierName: tier.name,
            name: boss ? b.name : `${arc.name} ${j + 1}`,
            boss,
            level,
            enemyG,
            enemies,
            aux: null,
            drops: [],
            extra: boss ? { [bossId]: extraPts } : {},
            bonusPts,
            hpMult: boss ? (b.hpMult || 1) : 1,
            crystalReward: Number(b?.crystals) || tier.crystals,
            crystals: 0,                       // legado: bônus de chefe (já embutido em crystalReward)
            bg: ev.bg
        };
    });
}

export const SEASONAL_EVENTS = [
    {
        id: 'natal',
        name: 'Natal Mágico',
        icon: '🎄',
        color: '#2ecc71',
        image: 'img/eventos/natal.jpg',
        bg: 'evento-natal',
        intro: [
            { side: 'left',  name: 'Mr Pocket', image: 'img/npcs/npc_mr_pocket.png', text: 'Miro? O que está acontecendo aqui na Vila do Natal? Está tudo tão... estranho.' },
            { side: 'right', name: 'Miro',      image: 'img/npcs/npc_natal_elfo_miro.png',     text: 'Mr Pocket! Ainda bem que você chegou. Eu não sei o motivo... mas o Papai Noel perdeu a razão.' },
            { side: 'right', name: 'Miro',      image: 'img/npcs/npc_natal_elfo_miro.png',     text: 'Ele começou a criar brinquedos assassinos na oficina. As máquinas estão fora de controle!' },
            { side: 'left',  name: 'Mr Pocket', image: 'img/npcs/npc_mr_pocket.png', text: 'Brinquedos assassinos? Isso é muito pior do que eu imaginava...' },
            { side: 'right', name: 'Miro',      image: 'img/npcs/npc_natal_elfo_miro.png',     text: 'E tem mais: ele planeja destruir o Natal. Se ninguém detê-lo, a noite de presentes vai virar um desastre.' },
            { side: 'left',  name: 'Mr Pocket', image: 'img/npcs/npc_mr_pocket.png', text: 'Então não temos tempo a perder. Vamos passar por essas máquinas, descobrir o que houve e salvar o Natal!' }
        ],
        currency: 'cristal',           // moeda exclusiva do evento (Cristal Dimensional)
        start: '12-20',
        end: '01-06',
        tagline: '60 fases, três níveis de dificuldade e o Papai Noel no final',
        desc: 'A vila inteira se prepara para a ceia, mas algo derrubou os enfeites e assustou as renas. '
            + 'São 60 fases: 20 fáceis, 25 médias e 15 de endgame, com o Papai Noel esperando no fim. '
            + 'Cada vitória rende Cristais Dimensionais para abrir o Baú de Presentes ou comprar skins '
            + 'natalinas na loja do evento — e alguns dos personagens do baú também aparecem como inimigos nas fases.',
        stages: 60,
        stagesPerArc: 5,
        tiers: [
            { id: 'facil',   name: '🟢 Fácil · fases 1–20',   from: 1,  to: 20, level: 1, crystals: 20, color: '#2ecc71' },
            { id: 'medio',   name: '🟡 Médio · fases 21–45',  from: 21, to: 45, level: 2, crystals: 40, color: '#f1c40f' },
            { id: 'endgame', name: '🔴 Endgame · fases 46–60', from: 46, to: 60, level: 4, crystals: 80, color: '#e17055' }
        ],
        world: {
            id: 'natal',
            name: 'Vila do Natal',
            icon: '🎄',
            color: '#2ecc71',
            tagline: 'Evento de Natal',
            desc: 'Pinheiros, neve, presentes e sessenta fases exclusivas. A maior parte é acessível; '
                + 'o trecho final é nível endgame, culminando na batalha contra o Papai Noel.',
            arcs: [
                { name: 'Vila Nevada',           mobs: ['npc_natal_goblin', 'npc_mg_arqueiro_fiorde', 'npc_natal_rena', 'lalatina_rena', 'npc_mg_pescador'] },
                { name: 'Praça das Luzes',       mobs: ['npc_natal_goblin', 'npc_mg_valkiria_corrompida', 'npc_natal_maquina_brinquedos', 'lalatina_rena', 'npc_mg_skald'] },
                { name: 'Bosque dos Presentes',  mobs: ['npc_natal_rena', 'npc_mg_lobo_branco', 'kuai_liang_boneco_de_neve', 'npc_natal_goblin', 'npc_mg_corrompido'] },
                { name: 'Oficina das Renas',     mobs: ['npc_natal_maquina_brinquedos', 'npc_natal_elfo_miro', 'kuai_liang_boneco_de_neve', 'npc_natal_rena', 'npc_natal_goblin'] },
                { name: 'Ladeira da Neve',       mobs: ['npc_mg_valkiria_corrompida', 'npc_mg_pescador', 'testr', 'npc_mg_lobo_branco', 'npc_mg_viking_berserker'] },
                { name: 'Casa dos Doces',        mobs: ['npc_mg_ronin', 'npc_mg_draugr', 'testr', 'npc_mg_arqueiro_fiorde', 'npc_natal_elfo_miro'] },
                { name: 'Lago Congelado',        mobs: ['npc_mg_lobo_branco', 'npc_mg_valkiria_corrompida', 'o_homem_do_saco', 'npc_mg_pescador', 'lalatina_rena'] },
                { name: 'Alameda dos Sinos',     mobs: ['npc_mg_draugr', 'npc_mg_arqueiro_fiorde', 'o_homem_do_saco', 'npc_mg_ronin', 'npc_natal_elfo_miro'] },
                { name: 'Monte da Meia-Noite',   mobs: ['npc_mg_jotun_frost', 'npc_mg_senhor_sombra', 'testr', 'npc_mg_draugr', 'npc_mg_samurai_corrompido'] },
                { name: 'Trem do Polo Norte',    mobs: ['npc_mg_senhor_sombra', 'npc_mg_jotun_frost', 'kuai_liang_boneco_de_neve', 'npc_mg_valkiria_corrompida', 'npc_mg_jarl'] },
                { name: 'Arsenal de Brinquedos', mobs: ['npc_mg_draugr', 'npc_mg_senhor_sombra', 'o_homem_do_saco', 'npc_mg_lobo_branco', 'npc_natal_maquina_brinquedos'] },
                { name: 'Ceia Final',            mobs: ['npc_mg_jotun_frost', 'npc_mg_senhor_sombra', 'lalatina_rena', 'testr', 'npc_natal_rena'] }
            ],
            bosses: [
                { n: 10, id: 'npc_mg_jotun_frost',          name: 'Boneco de Neve Gigante', hpMult: 1.6, bonusPts: 4,  extra: 4 },
                { n: 20, id: 'npc_mg_senhor_sombra',        name: 'Sombra do Papai Noel',   hpMult: 1.8, bonusPts: 6,  extra: 6 },
                { n: 30, id: 'npc_mg_valkiria_corrompida',  name: 'Valkíria da Neve',       hpMult: 2.0, bonusPts: 8,  extra: 8 },
                { n: 40, id: 'npc_mg_draugr',               name: 'Draugr da Meia-Noite',   hpMult: 2.1, bonusPts: 10, extra: 10, crystals: 50 },
                { n: 50, id: 'kuai_liang_boneco_de_neve',   name: 'General das Neves',      hpMult: 2.2, bonusPts: 12, extra: 12 , crystals: 50},
                { n: 60, id: 'papai_noel',                  name: 'Papai Noel',             hpMult: 4.0, bonusPts: 15, extra: 15, crystals: 200 }
            ],
            auxPool: []
        },
        // Ficha própria do chefe final, injetada no catálogo da luta sem escrever no banco.
        extraChars: [
            {
                id: 'npc_natal_goblin', name: 'Goblin Natalino', world: 'natal', role: 'Selvagem',
                types: ['Terra'], rarity: 'normal', hp: 40, maxHp: 40, atk: 10, crit: 6, eva: 8,
                image: 'img/npcs/npc_natal_goblin.png', npc: true, noReward: true, obtencao: ['evento'], eventId: 'natal',
                skills: [
                    { name: 'Tacada de Doce', cost: 20, type: 'dmg', mult: 0.9, hits: 1, critBonus: 0, critMult: 1, desc: 'Bate com um bastão de doces.' },
                    { name: 'Armadilha de Presente', cost: 40, type: 'dmg', mult: 0.6, hits: 1, critBonus: 0, critMult: 1,
                      desc: 'Um presente falso explode e envenena.', effects: [{ type: 'toxic', target: 'enemy', value: 2, duration: 4 }] },
                    { name: 'Gatuno de Presentes', cost: 55, type: 'debuff', mult: 0, hits: 0, critBonus: 0, critMult: 1,
                      desc: 'Inverte o saco: troca todos os buffs e debuffs entre você e o inimigo.',
                      effects: [{ type: 'invert_buffs', target: 'enemy' }] }
                ]
            },
            {
                id: 'npc_natal_elfo_miro', name: 'Miro, o Elfo Gestor', world: 'natal', role: 'Fofo',
                types: ['Luz'], rarity: 'rare', hp: 55, maxHp: 55, atk: 12, crit: 5, eva: 10,
                image: 'img/npcs/npc_natal_elfo_miro.png', npc: true, noReward: true, obtencao: ['evento'], eventId: 'natal',
                skills: [
                    { name: 'Ordem de Oficina', cost: 20, type: 'buff', mult: 0, hits: 0, critBonus: 0, critMult: 1,
                      desc: 'Organiza a equipe e concede energia.', effects: [{ type: 'energy', target: 'self', value: 20 }] },
                    { name: 'Papelada Infinita', cost: 50, type: 'debuff', mult: 0.5, hits: 1, critBonus: 0, critMult: 1,
                      desc: 'Enrola o alvo em formulários e assume o controle da mente dele.',
                      effects: [{ type: 'controle', target: 'enemy', duration: 4 }] },
                    { name: 'Refração Prismática', cost: 45, type: 'buff', mult: 0, hits: 0, critBonus: 0, critMult: 1,
                      desc: 'Refrata a luz: entra em postura de contra-ataque e devolve parte de cada golpe.',
                      effects: [{ type: 'counter', target: 'self', duration: 3, value: 12, reflectAtk: 0.5 }] }
                ]
            },
            {
                id: 'npc_natal_maquina_brinquedos', name: 'Máquina de Brinquedo', world: 'natal', role: 'Mecânico',
                types: ['Terra'], rarity: 'rare', hp: 60, maxHp: 60, atk: 12, crit: 4, eva: 4,
                image: 'img/npcs/npc_natal_maquina_brinquedos.png', npc: true, noReward: true, obtencao: ['evento'], eventId: 'natal',
                skills: [
                    { name: 'Corte de Engrenagem', cost: 20, type: 'dmg', mult: 0.9, hits: 1, critBonus: 0, critMult: 1, desc: 'Golpe mecânico cortante.' },
                    { name: 'Abraço de Caixa', cost: 45, type: 'dmg', mult: 0.7, hits: 1, critBonus: 0, critMult: 1,
                      desc: 'Prende o alvo em uma caixa de brinquedo.', effects: [{ type: 'stun', target: 'enemy', duration: 1 }] },
                    { name: 'Fábrica de Bonecos', cost: 65, type: 'buff', mult: 0, hits: 0, critBonus: 0, critMult: 1,
                      desc: 'Monta soldadinhos de brinquedo que atiram sozinhos por alguns segundos.',
                      effects: [{ type: 'summon', target: 'self', name: 'Soldadinho de Brinquedo', icon: '🪆',
                                  mode: 'volley', hp: 18, atkPercent: 30, every: 3, duration: 9, attacks: 3 }] }
                ]
            },
            {
                id: 'npc_natal_rena', name: 'Rena Natalina', world: 'natal', role: 'Selvagem',
                types: ['Vento'], rarity: 'normal', hp: 42, maxHp: 42, atk: 11, crit: 8, eva: 12,
                image: 'img/npcs/npc_natal_rena.png', npc: true, noReward: true, obtencao: ['evento'], eventId: 'natal',
                skills: [
                    { name: 'Investida de Chifres', cost: 20, type: 'dmg', mult: 0.95, hits: 1, critBonus: 0, critMult: 1, desc: 'Avança com os chifres.' },
                    { name: 'Luzes Cegantes', cost: 40, type: 'debuff', mult: 0.5, hits: 1, critBonus: 0, critMult: 1,
                      desc: 'O pisca-pisca ofusca o alvo e embaralha a regeneração dele.',
                      effects: [{ type: 'weak', target: 'enemy', value: 10, duration: 3 },
                                { type: 'curse', target: 'enemy', duration: 4 }] },
                    { name: 'Galope de Natal', cost: 60, type: 'buff', mult: 0, hits: 0, critBonus: 0, critMult: 1,
                      desc: 'Ganha velocidade e energia.', effects: [{ type: 'haste', target: 'self', duration: 4 }, { type: 'energy', target: 'self', value: 15 }] }
                ]
            },
            SANTA
        ],
        chest: {
            id: 'bau_natal',
            name: 'Baú de Presentes',
            icon: '🎁',
            price: 200,
            odds: { normal: 30, rare: 30, epic: 15, legendary: 5, coins: 15, coal: 5 },
            coinAmount: 500
        },
        // Loja de Natal: SÓ skins exclusivas, e todas vêm do Criador (banco) marcadas com
        // `eventId: 'natal'` — nada de skins embutidas aqui. Personagens (inclusive o Papai
        // Noel) vêm do baú do evento, pagos com Cristal Dimensional.
        shop: {}
        // Os personagens comuns do evento continuam vindo do Criador ( Firestore ):
        // basta a ficha ter `eventId: 'natal'` e `obtencao: ['evento']`.
    },
    {
        // ---------- INCURSÃO (evento sazonal recorrente com edições) ----------
        // Três planetas colidem por edição. O jogador protege UM (travado ao confirmar) e
        // ataca os outros dois. Vitórias causam dano de integridade global (Firestore).
        // Planetas destruídos saem do evento; quando resta 1 ele sobrevive, e no prazo com
        // 2–3 vivos todos colidem (colapso). `windows` define as janelas/edições: com `year`
        // é fixa; sem `year` é recorrente todo ano com editionId "<editionId>_<ano>".
        id: 'incursao',
        name: 'Incursão',
        icon: '🪐',
        color: '#6c5ce7',
        image: 'img/eventos/incursao.jpg',
        bg: 'evento-incursao',
        currency: 'cristal',
        windows: [
            // 1ª edição: 10 a 24 de janeiro de 2027 (janela fixa).
            { id: 'inc1_jan_2027', editionId: 'inc1', start: '01-10', end: '01-24', year: 2027 }
        ],
        tagline: 'Três planetas em rota de colisão: proteja um e ataque os outros dois',
        desc: 'Três planetas foram puxados para a mesma órbita e vão colidir. Escolha UM para proteger '
            + 'e ataque os outros dois: cada vitória nas fases de um planeta inimigo reduz a integridade '
            + 'dele. Quando um planeta chega a zero, ele é destruído e sai do evento. A edição termina '
            + 'quando resta um planeta (o sobrevivente) ou no prazo — se ainda houver dois ou três de pé, '
            + 'todos colidem. Cada planeta tem 20 fases, quatro arcos e quatro chefes.',
        stages: 20,
        stagesPerArc: 5,
        tiers: [
            { id: 'facil',   name: '🟢 Fácil · fases 1–5',    from: 1,  to: 5,  level: 1, crystals: 30, color: '#2ecc71' },
            { id: 'medio',   name: '🟡 Médio · fases 6–10',   from: 6,  to: 10, level: 2, crystals: 45, color: '#f1c40f' },
            { id: 'dificil', name: '🟠 Difícil · fases 11–15', from: 11, to: 15, level: 3, crystals: 60, color: '#e67e22' },
            { id: 'endgame', name: '🔴 Endgame · fases 16–20', from: 16, to: 20, level: 4, crystals: 80, color: '#e17055' }
        ],
        world: {
            id: 'incursao',
            name: 'Incursão',
            icon: '🪐',
            color: '#6c5ce7',
            tagline: 'Evento de Incursão',
            desc: 'Cada edição reúne três planetas. Escolha um para proteger e ataque os outros dois.',
            arcs: [],
            bosses: [],
            auxPool: []
        },
        editions: {
            inc1: {
                id: 'inc1',
                name: 'Incursão 1 · Órbita de Jano',
                tagline: 'Gelo, forja e neon na mesma órbita',
                desc: 'Nívargar congelado, a Forja de Azaroth e o Neon do Condor colidem em janeiro. '
                    + 'Proteja um deles e derrube os outros dois.',
                planetHp: 1200,
                // Dano padrão configurável por edição: normal 1, chefe 4, chefe final 8.
                damage: { normal: 1, boss: 4, final: 8 },
                // Bônus em Cristal Dimensional (pagos uma vez por edição).
                bonuses: {
                    protectedClear: { crystals: 150 },
                    protectedSurvive: { crystals: 250 }
                },
                planets: [
                    {
                        id: 'inc1_gelo',
                        world: 'midgard',
                        name: 'Nívargar Congelado',
                        icon: '❄️',
                        color: '#74b9ff',
                        tagline: 'Tundras de Midgard sob uma tempestade eterna',
                        desc: 'Um mundo de fiordes, draugr e gigantes de gelo. Se ele cair, o inverno devora a órbita.',
                        bg: 'evento-incursao',
                        arcs: [
                            { name: 'Fiorde Selado',      mobs: ['npc_mg_pescador', 'npc_mg_arqueiro_fiorde', 'npc_mg_lobo_branco', 'npc_mg_batedor_nivargar', 'npc_mg_escudeiro'] },
                            { name: 'Vila dos Escudos',   mobs: ['npc_mg_viking_berserker', 'npc_mg_skald', 'npc_mg_jarl', 'npc_mg_ronin', 'npc_mg_yumi'] },
                            { name: 'Templo Sombrio',     mobs: ['npc_mg_monge_guerreiro', 'npc_mg_samurai_corrompido', 'npc_mg_corrompido', 'npc_mg_sacerdote_sombrio', 'npc_mg_draugr'] },
                            { name: 'Coração do Gelo',    mobs: ['npc_mg_senhor_sombra', 'npc_mg_valkiria_corrompida', 'npc_mg_jotun_frost', 'npc_mg_jarl', 'npc_mg_batedor_nivargar'] }
                        ],
                        bosses: [
                            { n: 5,  id: 'npc_mg_jotun_frost',         name: 'Jotun de Gelo',         hpMult: 1.6, bonusPts: 4,  extra: 4,  crystals: 60 },
                            { n: 10, id: 'npc_mg_valkiria_corrompida', name: 'Valkíria Congelada',    hpMult: 1.9, bonusPts: 7,  extra: 7,  crystals: 90 },
                            { n: 15, id: 'npc_mg_senhor_sombra',       name: 'Senhor das Sombras',    hpMult: 2.2, bonusPts: 10, extra: 10, crystals: 120 },
                            { n: 20, id: 'boss_mefyst',                name: 'Mefyst, o Inverno',     hpMult: 3.2, bonusPts: 15, extra: 15, crystals: 200 }
                        ]
                    },
                    {
                        id: 'inc1_forja',
                        world: 'azaroth',
                        name: 'Forja de Azaroth',
                        icon: '🔥',
                        color: '#e17055',
                        tagline: 'Fornalhas, orks e o trono do Rei Demônio',
                        desc: 'Cinzas, aço e fogo. Se esta forja explodir, a órbita inteira vira brasa.',
                        bg: 'evento-incursao',
                        arcs: [
                            { name: 'Trincheiras de Cinzas', mobs: ['npc_az_goblin_batedor', 'npc_az_goblin_arqueiro', 'npc_az_bandido', 'npc_az_zarg', 'npc_az_ork_guerreiro'] },
                            { name: 'Rota dos Orks',         mobs: ['npc_az_ork_xama', 'npc_az_ork_berserker', 'npc_az_valmont_soldado', 'npc_az_valmont_arqueiro', 'npc_az_valmont_clerigo'] },
                            { name: 'Muralha Valmont',       mobs: ['npc_az_cavaleiro_valmont', 'npc_az_sombra_rastejante', 'npc_az_cultista_trevas', 'npc_az_besta_sombria', 'npc_az_cavaleiro_cinzas'] },
                            { name: 'Trono de Fogo',         mobs: ['npc_az_rei_demonio', 'npc_az_bruxa_peste', 'npc_az_cultista_trevas', 'npc_az_valmont_clerigo', 'npc_az_cavaleiro_cinzas'] }
                        ],
                        bosses: [
                            { n: 5,  id: 'npc_az_ork_berserker',   name: 'Berserker Ork',      hpMult: 1.6, bonusPts: 4,  extra: 4,  crystals: 60 },
                            { n: 10, id: 'npc_az_cavaleiro_valmont', name: 'Cavaleiro de Valmont', hpMult: 1.9, bonusPts: 7, extra: 7, crystals: 90 },
                            { n: 15, id: 'npc_az_besta_sombria',   name: 'Besta Sombria',      hpMult: 2.2, bonusPts: 10, extra: 10, crystals: 120 },
                            { n: 20, id: 'boss_rei_demonio',       name: 'Rei Demônio',        hpMult: 3.2, bonusPts: 15, extra: 15, crystals: 200 }
                        ]
                    },
                    {
                        id: 'inc1_neon',
                        world: 'condor',
                        name: 'Neon do Condor',
                        icon: '🌃',
                        color: '#a29bfe',
                        tagline: 'Arranha-céus, drones e o núcleo do Condor',
                        desc: 'A cidade nunca dorme e cada luz é uma mira. Se o núcleo cair, a órbita apaga.',
                        bg: 'evento-incursao',
                        arcs: [
                            { name: 'Beco Neon',            mobs: ['npc_cd_ladrao', 'npc_cd_olheiro', 'npc_cd_capanga_esquina', 'npc_cd_lider_quadrilha', 'npc_cd_soldado_faccao'] },
                            { name: 'Distrito Industrial',  mobs: ['npc_cd_atirador_faccao', 'npc_cd_seguranca', 'npc_cd_matador_aluguel', 'npc_cd_policial_corrupto', 'npc_cd_investigador_vendido'] },
                            { name: 'Torre da Tropa',       mobs: ['npc_cd_atirador_tropa', 'npc_cd_delegado', 'npc_cd_capanga_condor', 'npc_cd_assassino_condor', 'npc_cd_hacker'] },
                            { name: 'Núcleo do Condor',     mobs: ['npc_cd_condor', 'npc_cd_agente_sombra', 'npc_cd_drone_vigilancia', 'npc_cd_hacker', 'npc_cd_delegado'] }
                        ],
                        bosses: [
                            { n: 5,  id: 'npc_cd_lider_quadrilha', name: 'Líder da Quadrilha', hpMult: 1.6, bonusPts: 4,  extra: 4,  crystals: 60 },
                            { n: 10, id: 'npc_cd_capanga_condor',  name: 'Capanga do Condor',  hpMult: 1.9, bonusPts: 7,  extra: 7,  crystals: 90 },
                            { n: 15, id: 'npc_cd_condor',          name: 'O Condor',           hpMult: 2.2, bonusPts: 10, extra: 10, crystals: 120 },
                            { n: 20, id: 'boss_aleph',             name: 'Aleph Goldstein',    hpMult: 3.2, bonusPts: 15, extra: 15, crystals: 200 }
                        ]
                    }
                ],
                // Personagens exclusivos da edição entram aqui (ou pelo Criador com eventId 'incursao').
                extraChars: []
            }
        },
        extraChars: [],
        chest: {
            id: 'bau_incursao',
            name: 'Baú da Incursão',
            icon: '🌌',
            price: 250,
            odds: { normal: 30, rare: 30, epic: 15, legendary: 5, coins: 15, coal: 5 },
            coinAmount: 500
        },
        shop: {}
    }
];
