// js/data/seasonal-events.js — eventos sazonais escolhidos pela data do aparelho.
// Módulo PURO (sem DOM, sem localStorage): serve ao topbar, à página de eventos, ao seletor e aos testes.
// Cada evento traz o próprio mundo (mapa/arcos/chefes), o próprio baú e os personagens exclusivos.
// O progresso fica separado em seasonal-progress.js; nada aqui mexe no pocketStory dos capítulos.

const pad = (n) => String(n).padStart(2, '0');
const md = (d) => `${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// Janela no formato MM-DD. Quando fim < início, a janela atravessa o Ano Novo.
export function eventWindow(ev, now = new Date()) {
    const y = now.getFullYear();
    const wrap = ev.end < ev.start;                    // ex.: 20/12 a 06/01
    const occurrence = (year) => ({
        start: new Date(`${year}-${ev.start}T00:00:00`).getTime(),
        end: new Date(`${year + (wrap ? 1 : 0)}-${ev.end}T23:59:59`).getTime()
    });
    const candidates = [occurrence(y)];
    if (wrap) candidates.unshift(occurrence(y - 1));   // janeiro ainda pode ser da ocorrência passada
    const t = now.getTime();
    const activeWin = candidates.find(w => t >= w.start && t <= w.end);
    if (activeWin) return { ...activeWin, active: true };
    // Fora da janela: devolve a PRÓXIMA abertura (nunca uma data passada).
    const next = candidates.find(w => w.start > t) || occurrence(y + 1);
    return { ...next, active: false };
}

export const eventActive = (ev, now = new Date()) => !!ev && eventWindow(ev, now).active;

export const activeSeasonalEvents = (now = new Date()) =>
    SEASONAL_EVENTS.filter(ev => eventActive(ev, now));

// Próximos eventos (ordenados por quando abrem). Na prática, hoje é Novembro e o Natal aparece aqui.
export function upcomingSeasonalEvents(now = new Date(), limit = 3) {
    return SEASONAL_EVENTS
        .map(ev => ({ ev, win: eventWindow(ev, now) }))
        .filter(x => !x.win.active)
        .map(x => {
            const t = now.getTime();
            const next = t < x.win.start ? x.win.start
                : new Date(`${now.getFullYear() + 1}-${x.ev.start}T00:00:00`).getTime();
            return { ...x, startsAt: next, days: Math.max(0, Math.ceil((next - t) / 86400000)) };
        })
        .sort((a, b) => a.startsAt - b.startsAt)
        .slice(0, limit);
}

export function getSeasonalEvent(id) {
    return SEASONAL_EVENTS.find(e => e.id === id) || null;
}

// Fichas que vivem só no código do evento (não são escritas no Firestore). Hoje: o chefe final.
// `shopOnly` impede que o Papai Noel caia no baú/prêmio de chefe: ele é exclusivo da loja.
const SANTA = {
    id: 'papai_noel',
    name: 'Papai Noel',
    world: 'natal',
    role: 'Heroi',
    types: ['Luz', 'Neutro'],
    rarity: 'legendary',
    hp: 320, maxHp: 320, atk: 26, crit: 6, eva: 14,
    image: '',
    npc: true,
    obtencao: ['evento'],
    eventId: 'natal',
    shopOnly: true,
    skills: [
        { name: 'Saco de Presentes', cost: 20, type: 'buff', mult: 0, hits: 0, critBonus: 0, critMult: 1,
          desc: 'Tira presentes do saco: ganha pressa, escudo e caixas para o time.',
          effects: [{ type: 'haste', target: 'self', duration: 4 },
                    { type: 'shield', target: 'self', duration: 6 },
                    { type: 'box', target: 'self', count: 2 }] },
        { name: 'Chicote das Renas', cost: 40, type: 'dmg', mult: 0.8, hits: 2, critBonus: 0, critMult: 1,
          desc: 'Dois golpes rápidos que esvaziam a barra de energia do alvo.',
          effects: [{ type: 'freeze_total', target: 'enemy' }] },
        { name: 'Meia-Noite', cost: 70, type: 'dmg', mult: 1.4, hits: 1, aoe: true, critBonus: 10, critMult: 1,
          desc: 'Presentes em chamas para todo o time: queima, sangra e rouba vida.',
          effects: [{ type: 'flames', target: 'enemy', value: 4, every: 1, duration: 5 },
                    { type: 'bleed', target: 'enemy', value: 3, every: 1, duration: 5, selfPct: 20 },
                    { type: 'lifesteal', target: 'self', value: 30 }] }
    ]
};

// Cópia das fichas extras do evento. Usada pelo story.js para que o chefe final exista
// no catálogo da luta mesmo sem estar no banco de dados.
export function seasonalExtraCatalog(ev) {
    return (ev?.extraChars || []).map(c => JSON.parse(JSON.stringify(c)));
}

// Vitrine da loja: resolve os ids das fichas no catálogo (banco + extras do evento) e
// junta o preço em Cristais Dimensional. Não filtra posse: isso é feito na compra.
// `skinCatalog` traz as skins do Criador com `eventId === ev.id`; elas não aparecem na
// loja comum e entram aqui com o mesmo preço, agora em 💎.
export function seasonalShopItems(ev, catalog = [], skinCatalog = []) {
    if (!ev) return { chars: [], skins: [] };
    const all = [...seasonalExtraCatalog(ev), ...(Array.isArray(catalog) ? catalog : [])];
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

// Fases do evento. Segue o formato que story.js já entende (n/id/arc/name/boss/level/enemies/...),
// com `seasonalId` para o motor saber que NÃO deve mexer no progresso dos mundos normais.
// `tier` separa 20 fases fáceis, 20 médias e 20 endgame; `crystalReward` é o prêmio em Cristais.
export function buildSeasonalStages(ev, catalog = []) {
    if (!ev) return [];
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
        // Tropas diferentes em cada posição. Os personagens do evento entram no pool de
        // inimigos: dá para enfrentar (e depois comprar) quem é exclusivo do Natal.
        const rotation = Array.from({ length: 3 }, (_, k) => mobs[(j + k) % mobs.length]);
        // Se o banco trouxer uma versão nova do chefe, usa o id dela; senão fica o id do evento.
        const bossLive = boss && catalog.length ? catalog.find(c => c.id === b.id) : null;
        const bossId = boss ? (bossLive?.id || b.id) : null;
        const enemies = bossId
            ? [bossId, ...rotation.filter(id => id !== bossId), ...mobs].filter((id, idx, all) => all.indexOf(id) === idx).slice(0, 3)
            : rotation;
        // `enemyG` é só a escala de força; as recompensas usam `crystalReward` (1..60).
        const level = tier.level;
        const enemyG = 24 + n * 8;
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
            extra: boss ? { [bossId]: b.extra || 0 } : {},
            bonusPts: boss ? (b.bonusPts || 0) : 0,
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
        currency: 'cristal',           // moeda exclusiva do evento (Cristal Dimensional)
        start: '12-20',
        end: '01-06',
        tagline: '60 fases, três níveis de dificuldade e o Papai Noel no final',
        desc: 'A vila inteira se prepara para a ceia, mas algo derrubou os enfeites e assustou as renas. '
            + 'São 60 fases: 20 fáceis, 20 médias e 20 de endgame, com o Papai Noel esperando no fim. '
            + 'Cada vitória rende Cristais Dimensionais para abrir o baú ou comprar personagens e skins '
            + 'natalinos na loja do evento — alguns deles também aparecem como inimigos nas fases.',
        stages: 60,
        stagesPerArc: 5,
        tiers: [
            { id: 'facil',   name: '🟢 Fácil · fases 1–20',   from: 1,  to: 20, level: 1, crystals: 20, color: '#2ecc71' },
            { id: 'medio',   name: '🟡 Médio · fases 21–40',  from: 21, to: 40, level: 2, crystals: 40, color: '#f1c40f' },
            { id: 'endgame', name: '🔴 Endgame · fases 41–60', from: 41, to: 60, level: 4, crystals: 80, color: '#e17055' }
        ],
        world: {
            id: 'natal',
            name: 'Vila do Natal',
            icon: '🎄',
            color: '#2ecc71',
            tagline: 'Evento de Natal',
            desc: 'Pinheiros, neve, presentes e sessenta fases exclusivas. As duas primeiras dezenas '
                + 'são acessíveis; a última é nível endgame, culminando na batalha contra o Papai Noel.',
            arcs: [
                { name: 'Vila Nevada',           mobs: ['npc_mg_pescador', 'npc_mg_arqueiro_fiorde', 'npc_mg_lobo_branco', 'lalatina_rena'] },
                { name: 'Praça das Luzes',       mobs: ['npc_mg_ronin', 'npc_mg_valkiria_corrompida', 'npc_mg_draugr', 'lalatina_rena'] },
                { name: 'Bosque dos Presentes',  mobs: ['npc_mg_pescador', 'npc_mg_lobo_branco', 'kuai_liang_boneco_de_neve', 'npc_mg_ronin'] },
                { name: 'Oficina das Renas',     mobs: ['npc_mg_arqueiro_fiorde', 'npc_mg_draugr', 'kuai_liang_boneco_de_neve', 'npc_mg_valkiria_corrompida'] },
                { name: 'Ladeira da Neve',       mobs: ['npc_mg_valkiria_corrompida', 'npc_mg_pescador', 'testr', 'npc_mg_lobo_branco'] },
                { name: 'Casa dos Doces',        mobs: ['npc_mg_ronin', 'npc_mg_draugr', 'testr', 'npc_mg_arqueiro_fiorde'] },
                { name: 'Lago Congelado',        mobs: ['npc_mg_lobo_branco', 'npc_mg_valkiria_corrompida', 'o_homem_do_saco', 'npc_mg_pescador'] },
                { name: 'Alameda dos Sinos',     mobs: ['npc_mg_draugr', 'npc_mg_arqueiro_fiorde', 'o_homem_do_saco', 'npc_mg_ronin'] },
                { name: 'Monte da Meia-Noite',   mobs: ['npc_mg_jotun_frost', 'npc_mg_senhor_sombra', 'testr', 'npc_mg_draugr'] },
                { name: 'Trem do Polo Norte',    mobs: ['npc_mg_senhor_sombra', 'npc_mg_jotun_frost', 'kuai_liang_boneco_de_neve', 'npc_mg_valkiria_corrompida'] },
                { name: 'Arsenal de Brinquedos', mobs: ['npc_mg_draugr', 'npc_mg_senhor_sombra', 'o_homem_do_saco', 'npc_mg_lobo_branco'] },
                { name: 'Ceia Final',            mobs: ['npc_mg_jotun_frost', 'npc_mg_senhor_sombra', 'lalatina_rena', 'testr'] }
            ],
            bosses: [
                { n: 10, id: 'npc_mg_jotun_frost',          name: 'Boneco de Neve Gigante', hpMult: 1.6, bonusPts: 4,  extra: 4 },
                { n: 20, id: 'npc_mg_senhor_sombra',        name: 'Sombra do Papai Noel',   hpMult: 1.8, bonusPts: 6,  extra: 6 },
                { n: 30, id: 'npc_mg_valkiria_corrompida',  name: 'Valkíria da Neve',       hpMult: 2.0, bonusPts: 8,  extra: 8 },
                { n: 40, id: 'npc_mg_draugr',               name: 'Draugr da Meia-Noite',   hpMult: 2.1, bonusPts: 10, extra: 10 },
                { n: 50, id: 'kuai_liang_boneco_de_neve',   name: 'General das Neves',      hpMult: 2.2, bonusPts: 12, extra: 12 },
                { n: 60, id: 'papai_noel',                  name: 'Papai Noel',             hpMult: 2.6, bonusPts: 15, extra: 15, crystals: 200 }
            ],
            auxPool: []
        },
        // Ficha própria do chefe final, injetada no catálogo da luta sem escrever no banco.
        extraChars: [SANTA],
        chest: {
            id: 'bau_natal',
            name: 'Baú de Presentes',
            icon: '🎁',
            price: 180,
            odds: { normal: 55, rare: 35, epic: 10 }
        },
        // Loja de Natal: personagens do evento (inclusive o Papai Noel) e skins exclusivas.
        // Tudo é pago com Cristal Dimensional, a mesma moeda do baú.
        shop: {
            chars: [
                { id: 'lalatina_rena', price: 200 },
                { id: 'kuai_liang_boneco_de_neve', price: 200 },
                { id: 'testr', price: 200 },
                { id: 'o_homem_do_saco', price: 350 },
                { id: 'papai_noel', price: 600 }
            ],
            skins: [
                { id: 'skin_natal_rena_rudolph', name: 'Rudolph Reluzente', charId: 'lalatina_rena',
                  price: 120, image: 'https://i.ibb.co/1fQmZ7CX/1845df4e7dd1.png', desc: 'O nariz vermelho brilha mesmo na neve.' },
                { id: 'skin_natal_kuai_derretido', name: 'Boneco Derretido', charId: 'kuai_liang_boneco_de_neve',
                  price: 120, image: '', desc: 'O inverno não dura para sempre.' },
                { id: 'skin_natal_saco_presentes', name: 'Saco de Presentes', charId: 'o_homem_do_saco',
                  price: 180, image: 'https://i.ibb.co/5bWV1dy/d240da0b03e8.png', desc: 'Ele não vem só para assustar as crianças.' },
                { id: 'skin_natal_coisa_assustada', name: 'A Coisa de Presente', charId: 'testr',
                  price: 180, image: 'https://i.ibb.co/Wv21x2R0/fc541b8772b0.png', desc: 'Surpresa embrulhada, mas não é presente.' }
            ]
        }
        // Os personagens comuns do evento continuam vindo do Criador ( Firestore ):
        // basta a ficha ter `eventId: 'natal'` e `obtencao: ['evento']`.
    }
];
