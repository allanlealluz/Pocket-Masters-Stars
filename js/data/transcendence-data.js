import { readCatalogCache } from './catalog-cache.js';

// js/data/transcendence-data.js — definições manuais de Transcendência (1 por personagem).
//
// Cada entrada é manual: você define os nós, custos, buffs, troca de visual e de habilidades.
// O sistema (js/core/transcendence.js) só lê esta ficha e aplica.
//
// Schema novo (melhorias + despertar final):
// {
//   id: 'char_04', name: 'Transcendência do Allone',
//   upgrades: [ // 10 melhorias, cada uma com preço próprio
//     { id: 'agulhas', label: 'Agulhas Aprimoradas', type: 'stat', cost: { stardust: 5, crystals: 3 },
//       buffs: { atkPct: 5 }, desc: '+5% de ataque.' },
//     { id: 'precisao', label: 'Precisão', type: 'stat', cost: { stardust: 7, crystals: 4 },
//       buffs: { critPct: 10 }, desc: '+10% de crítico.' },
//     { id: 'vortice', label: 'Vórtice Aprimorado', type: 'skill', cost: { stardust: 15, crystals: 10 },
//       skill: { match: { name: 'Vórtice Mercúrio' }, set: { hits: 5, mult: 0.32 },
//                addEffects: [{ type: 'bleed', target: 'enemy', value: 3, duration: 5, selfPct: 20 }] },
//       desc: 'Ataca 5 vezes, com um pouco menos de dano, e causa sangramento.' },
//     { id: 'eficiencia', label: 'Eficiência Mercurial', type: 'skill', cost: { stardust: 12, crystals: 8 },
//       skill: { match: { name: 'Replicador de Metal' }, addEffects: [{ type: 'efficiency', target: 'self', value: 25, duration: 6 }] },
//       desc: 'A habilidade do meio reduz o custo das habilidades por 6s.' }
//   ],
//   awaken: { id: 'despertar', label: 'Despertar Total', cost: { stardust: 40, crystals: 30 },
//             image: 'img/allone_transcendido.png', displayName: 'Allone Transcendido',
//             buffs: { hpPct: 20, atkPct: 20 }, desc: 'Nova forma.' }
// }
//
// `critPct` é porcentagem aditiva somada ao crítico do personagem. `crit` continua disponível como pontos fixos.
// `skill.match` localiza a habilidade pelo nome (ou índice); `set` troca campos e `addEffects` acrescenta efeitos.
// Compat: o formato antigo (`nodes`) ainda funciona para os testes e dados já escritos.

export const TRANSCENDENCE_DEFS = [
    // EXEMPLO (descomente e ajuste para usar):
    // {
    //     id: 'char_04',
    //     name: 'Transcendência do Allone',
    //     upgrades: [
    //         { id: 'agulhas', label: 'Agulhas Aprimoradas', type: 'stat', cost: { stardust: 5, crystals: 3 }, buffs: { atkPct: 5 }, desc: '+5% de ataque.' },
    //         { id: 'precisao', label: 'Precisão', type: 'stat', cost: { stardust: 7, crystals: 4 }, buffs: { critPct: 10 }, desc: '+10% de crítico.' },
    //         { id: 'vortice', label: 'Vórtice Aprimorado', type: 'skill', cost: { stardust: 15, crystals: 10 }, desc: '5 golpes e sangramento.',
    //           skill: { match: { name: 'Vórtice Mercúrio' }, set: { hits: 5, mult: 0.32 }, addEffects: [{ type: 'bleed', target: 'enemy', value: 3, duration: 5 }] } },
    //         { id: 'eficiencia', label: 'Eficiência Mercurial', type: 'skill', cost: { stardust: 12, crystals: 8 }, desc: 'Reduz o custo das habilidades.',
    //           skill: { match: { name: 'Replicador de Metal' }, addEffects: [{ type: 'efficiency', target: 'self', value: 25, duration: 6 }] } }
    //     ],
    //     awaken: { id: 'despertar', label: 'Despertar Total', cost: { stardust: 40, crystals: 30 },
    //               image: 'img/allone_transcendido.png', displayName: 'Allone Transcendido',
    //               buffs: { hpPct: 20, atkPct: 20 } }
    // },
];

export const TRANSCENDENCE_BY_ID = Object.freeze(
    Object.fromEntries(TRANSCENDENCE_DEFS.map(d => [d.id, d]))
);

export function getTranscendenceDef(charId) {
    // Defs são manualmente editáveis e podem ser adicionados em runtime (testes); procure sempre na lista.
    return TRANSCENDENCE_DEFS.find(d => d.id === charId) || null;
}

export function listTranscendenceDefs() {
    return TRANSCENDENCE_DEFS;
}

// Junta as fichas locais com as remotas. A ficha remota (Firestore) tem prioridade
// sobre a local de mesmo id; fichas remotas sem par local entram no fim.
export function mergeTranscendenceDefs(remoteList, localList = TRANSCENDENCE_DEFS) {
    const out = [];
    const index = new Map();
    const add = (def) => {
        if (!def || typeof def !== 'object' || Array.isArray(def)) return;
        if (typeof def.id !== 'string' || !def.id.trim()) return;
        if (index.has(def.id)) out[index.get(def.id)] = def;
        else { index.set(def.id, out.length); out.push(def); }
    };
    for (const def of localList || []) add(def);
    for (const def of remoteList || []) add(def);
    return out;
}

const withTimeout = (p, ms) => new Promise((resolve, reject) => {
    const id = setTimeout(() => reject(new Error(`timeout de ${ms}ms`)), ms);
    Promise.resolve(p).then(
        v => { clearTimeout(id); resolve(v); },
        e => { clearTimeout(id); reject(e); }
    );
});

let remoteLoad = null;

// Puxa as fichas de `transcendencias` no Firestore e mistura em TRANSCENDENCE_DEFS.
// Se o banco falhar/estiver vazio ou demorar, mantém as fichas locais (fallback).
export function loadTranscendenceDefsFromDb({ force = false } = {}) {
    if (force) remoteLoad = null;
    if (remoteLoad) return remoteLoad;
    const applyRemote = (list) => {
        if (list.length) {
            const merged = mergeTranscendenceDefs(list, TRANSCENDENCE_DEFS);
            TRANSCENDENCE_DEFS.splice(0, TRANSCENDENCE_DEFS.length, ...merged);
            console.info(`[transcendence] ${list.length} ficha(s) carregada(s) do Firestore`);
            return { list: TRANSCENDENCE_DEFS, source: 'database', remoteCount: list.length };
        }
        return { list: TRANSCENDENCE_DEFS, source: 'local', remoteCount: 0 };
    };
    if (!force) {
        const cached = readCatalogCache('transcendencias');
        if (cached?.fresh) {
            remoteLoad = Promise.resolve({ ...applyRemote(cached.list), cached: true });
            return remoteLoad;
        }
    }
    remoteLoad = (async () => {
        try {
            const db = await withTimeout(import('./db.js'), 8000);
            const remote = await withTimeout(db.loadTranscendences({ force }), 8000);
            const list = Array.isArray(remote) ? remote : [];
            return applyRemote(list);
        } catch (err) {
            console.warn('[transcendence] Firestore indisponível; usando fichas locais:', err?.message || err);
            return { list: TRANSCENDENCE_DEFS, source: 'local', remoteCount: 0 };
        }
    })();
    return remoteLoad;
}
