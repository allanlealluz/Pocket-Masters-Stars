// js/data/characters.js — catálogo de exemplo. "formOnly" = só existe como forma (nunca entra na equipe direto).
// Tempos em SEGUNDOS (cooldown, cast, duration, every).
export const CHARACTERS = [
    // ---- TRANSFORMAÇÃO PARCIAL: muda atributos, nome/imagem/tipos e troca skills por slot ----
    {
        id: 'kael', name: 'Kael', image: 'img/kael.png', rarity: 'rare', role: 'dps', types: ['fogo'],
        atk: 20, crit: 0.10, eva: 0.05, maxHp: 200,
        skills: [
            { name: 'Corte', cooldown: 2, effects: [{ type: 'damage', power: 1 }] },
            {
                name: 'Chama Interior', cooldown: 12, cast: 1.5,
                effects: [{
                    type: 'transform', duration: 15,
                    form: {
                        name: 'Kael Ardente', image: 'img/kael_ardente.png', types: ['fogo', 'luz'],
                        stats: { atk: 10, crit: 0.10 }, mult: { atk: 1.25 },
                        skills: {                                                     // slot -> skill que substitui
                            0: { name: 'Golpe Ardente', cooldown: 1.5, effects: [{ type: 'damage', power: 1.8 }] },
                            1: { name: 'Encerrar forma', cooldown: 1, effects: [{ type: 'revert' }] }
                        }
                    }
                }]
            },
            { name: 'Escudo de Brasa', cooldown: 10, effects: [{ type: 'buff', key: 'escudo', duration: 2, flags: ['immune'] }] }
        ]
    },

    // ---- TRANSFORMAÇÃO TOTAL: vira outro personagem (vida proporcional) ----
    {
        id: 'draquinho', name: 'Draquinho', image: 'img/draquinho.png', rarity: 'epic', role: 'tank', types: ['dragão'],
        atk: 15, crit: 0.05, eva: 0.05, maxHp: 200,
        skills: [
            { name: 'Mordida', cooldown: 2, effects: [{ type: 'damage', power: 1 }] },
            { name: 'Despertar', cooldown: 40, cast: 2, effects: [{ type: 'transform', duration: 20, into: 'drago-ancestral' }] }
        ]
    },
    {
        id: 'drago-ancestral', formOnly: true, name: 'Drago Ancestral', image: 'img/drago_ancestral.png',
        rarity: 'legendary', role: 'dps', types: ['dragão', 'fogo'],
        atk: 45, crit: 0.15, eva: 0.02, maxHp: 600,
        skills: [
            { name: 'Sopro Ancestral', cooldown: 3, effects: [{ type: 'damage', power: 2 }] },
            { name: 'Encerrar forma', cooldown: 1, effects: [{ type: 'revert' }] }
        ]
    },

    // ---- CHEFE com mecânica (pulso a cada 8s) ----
    {
        id: 'sentinela', name: 'Sentinela', image: 'img/sentinela.png', rarity: 'boss', role: 'boss', types: ['pedra'],
        atk: 18, crit: 0, eva: 0, maxHp: 500,
        mechanics: [{ every: 8, effects: [{ type: 'damage', power: 0.5 }] }],
        skills: [{ name: 'Pancada', cooldown: 3, effects: [{ type: 'damage', power: 1 }] }]
    },

    // ---- figurantes ----
    { id: 'novato', name: 'Novato', image: 'img/novato.png', rarity: 'common', role: 'dps', types: ['neutro'], atk: 12, crit: 0.05, eva: 0.05, maxHp: 120,
      skills: [{ name: 'Golpe', cooldown: 2, effects: [{ type: 'damage', power: 1 }] }] },
    { id: 'boneco', name: 'Boneco de Treino', image: 'img/boneco.png', rarity: 'common', role: 'tank', types: ['neutro'], atk: 5, crit: 0, eva: 0, maxHp: 2000,
      skills: [{ name: 'Soco', cooldown: 3, effects: [{ type: 'damage', power: 1 }] }] }
];

export const byId = (id) => CHARACTERS.find(c => c.id === id);