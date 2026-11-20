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

// Fases do evento. Segue o formato que story.js já entende (n/id/arc/name/boss/level/enemies/...),
// com `seasonalId` para o motor saber que NÃO deve mexer no progresso dos mundos normais.
export function buildSeasonalStages(ev, catalog = []) {
    if (!ev) return [];
    const arcs = ev.world.arcs;
    const bosses = ev.world.bosses;
    return Array.from({ length: ev.stages }, (_, i) => {
        const n = i + 1;
        const a = Math.floor(i / 5);
        const j = i % 5;
        const arc = arcs[a];
        const boss = j === 4;
        const b = boss ? bosses[a] : null;
        const mobs = arc.mobs;
        // Mesma ideia dos arcos do Capítulo 1: uma tropa diferente em cada posição, sem repetir.
        const enemySet = [
            [mobs[0], mobs[1], mobs[2]],
            [mobs[1], mobs[0], mobs[2]],
            [mobs[2], mobs[0], mobs[1]],
            [mobs[2], mobs[1], mobs[0]]
        ][j % 4];
        // Se o banco trouxer uma versão nova do chefe, usa o id dela; senão fica o id do evento.
        const bossLive = boss && catalog.length ? catalog.find(c => c.id === b.id) : null;
        const bossId = boss ? (bossLive?.id || b.id) : null;
        // Dificuldade média com curva: começo acessível, 1º chefe já exige atenção,
        // reta final e 2º chefe usam IA difícil. `enemyG` é só a escala de força dos
        // inimigos; as recompensas continuam na escala 1..10 do evento.
        const level = a === 0 ? (j < 2 ? 1 : 2) : (j < 2 ? 2 : 3);
        const enemyG = 24 + n * 8;
        return {
            n,
            id: `${ev.id}-${n}`,
            seasonalId: ev.id,
            arc: arc.name,
            name: boss ? b.name : `${arc.name} ${j + 1}`,
            boss,
            level,
            enemyG,
            enemies: boss ? [bossId, mobs[1], mobs[2]] : enemySet,
            aux: null,
            drops: [],
            extra: boss ? { [bossId]: b.extra || 0 } : {},
            bonusPts: boss ? (b.bonusPts || 0) : 0,
            hpMult: boss ? (b.hpMult || 1) : 1,
            crystals: boss ? (b.crystals || 0) : 0,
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
        tagline: 'Um inverno de neve, presentes e chefes exclusivos',
        desc: 'A vila inteira se prepara para a ceia, mas algo derrubou os enfeites e assustou as renas. '
            + 'Percorra o mapa de Natal, derrube os chefes e use Cristais Dimensionais no Baú de Presentes '
            + 'para conseguir personagens exclusivos criados para este evento.',
        stages: 10,
        world: {
            id: 'natal',
            name: 'Vila do Natal',
            icon: '🎄',
            color: '#2ecc71',
            tagline: 'Evento de Natal',
            desc: 'Pinheiros, neve e presentes espalhados por dez fases exclusivas.',
            arcs: [
                { name: 'Vila Nevada', mobs: ['npc_mg_pescador', 'npc_mg_arqueiro_fiorde', 'npc_mg_lobo_branco'] },
                { name: 'Bosque dos Presentes', mobs: ['npc_mg_ronin', 'npc_mg_valkiria_corrompida', 'npc_mg_draugr'] }
            ],
            bosses: [
                { id: 'npc_mg_jotun_frost', name: 'Boneco de Neve Gigante', hpMult: 1.8, bonusPts: 4, extra: 4, crystals: 1 },
                { id: 'npc_mg_senhor_sombra', name: 'Sombra do Papai Noel', hpMult: 2.4, bonusPts: 8, extra: 8, crystals: 2 }
            ],
            auxPool: []
        },
        chest: {
            id: 'bau_natal',
            name: 'Baú de Presentes',
            icon: '🎁',
            price: 180,
            odds: { normal: 55, rare: 35, epic: 10 }
        }
        // Sem lista fixa de personagens: o baú e os chefes usam quem foi criado no Criador com
        // `obtencao: ['evento']` e `eventId: 'natal'`. Assim o evento se enche sozinho quando você criar as fichas.
    }
];
