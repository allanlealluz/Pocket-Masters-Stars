// js/data/transcendence-data.js — definições manuais de Transcendência (1 por personagem).
//
// Cada entrada é manual: você define os nós, custos, buffs, troca de visual e de habilidades.
// O sistema (js/core/transcendence.js) só lê esta ficha e aplica.
//
// Schema de cada personagem:
// {
//   id: 'char_xx',                 // id do personagem no catálogo
//   name: 'Transcendência do ...', // (opcional) título exibido
//   nodes: [                       // em ordem; cada nó desbloqueia o próximo
//     {
//       id: 't1',                  // id único dentro do personagem
//       label: 'Nome do nó',
//       desc: 'Texto curto (opcional).',
//       cost: { stardust: 5, crystals: 10 }, // cristais = do elemento do personagem
//       buffs: { hpPct: 0, atkPct: 0, crit: 0, eva: 0 }, // % em hp/atk; pontos em crit/eva
//       image: 'img/...png',       // (opcional) novo visual a partir deste nó
//       displayName: 'Nome Novo',  // (opcional) nome exibido a partir deste nó
//       skillOverrides: {          // (opcional) substitui skills por índice (0-based)
//         0: { name: '...', cost: 20, type: 'dmg', mult: 1.2, hits: 1, critBonus: 0, critMult: 1, effects: [] }
//       }
//     }
//   ]
// }
//
// Notas:
// - `crystals` é sempre o cristal do ELEMENTO do personagem (tipos[0] do catálogo).
// - buffs.hpPct/atkPct são percentuais somados sobre o atributo base (ex.: 10 = +10%).
// - buffs.crit/eva são pontos somados (respeitam os tetos normais do jogo).
// - skillOverrides substitui a skill inteira naquele índice; índices ausentes ficam como eram.

export const TRANSCENDENCE_DEFS = [
    // EXEMPLO (descomente e ajuste para usar):
    // {
    //     id: 'char_01',
    //     name: 'Transcendência do Allone',
    //     nodes: [
    //         {
    //             id: 't1',
    //             label: 'Limite Rompido',
    //             desc: '+10% HP e +10% ATK.',
    //             cost: { stardust: 10, crystals: 20 },
    //             buffs: { hpPct: 10, atkPct: 10, crit: 0, eva: 0 },
    //             image: 'img/allone_transcendido.png',
    //             displayName: 'Allone Transcendido',
    //             skillOverrides: {
    //                 2: { name: 'Golpe Supremo', cost: 60, type: 'dmg', mult: 2.2, hits: 1, critBonus: 10, critMult: 1.5, effects: [] }
    //             }
    //         }
    //     ]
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
