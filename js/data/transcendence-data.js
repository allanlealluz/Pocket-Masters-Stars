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
