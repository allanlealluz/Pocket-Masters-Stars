// js/data/story-bosses.js — os chefes do Modo História como BOSS FIGHTS de verdade.
//
// Capítulo 1: as fases 5/10/15/20 viram lutas de um chefe só, com fases e mecânicas próprias.
//             É o ARAUTO da distorção usando a máscara visível daquele arco (Rei Demônio,
//             Conselho Oligarca, Mestre de Umbra...). Mais difícil que um chefe comum,
//             mais brando que a criatura real.
// Capítulo 2: só a fase 20. Aqui o inimigo é a CRIATURA VERDADEIRA por trás da máscara,
//             com ficha própria, IA Mestre e mecânicas únicas. Tellus não tem arauto e
//             por isso não tem essa luta.
//
// As fichas são compatíveis com `bossMatch()`/`scaleBoss()` (mesmo formato de json/bosses.json),
// mas ficam aqui em código: não aparecem na seleção do Boss Hunt e não dependem de fetch.

const phase = (hpBelow, banner, extra = {}) => ({ type: 'phase', hpBelow, banner, ...extra });
const pulse = (every, banner, effects, extra = {}) => ({
    type: 'pulse', every, first: extra.first ?? Math.max(4, Math.round(every / 2)), banner, effects, ...extra
});
const aura = (banner, extra = {}) => ({ type: 'aura', banner, ...extra });
const enrage = (afterS, banner, extra = {}) => ({ type: 'enrage', afterS, banner, ...extra });
const ward = (extra) => ({ type: 'ward', ...extra });
const critReact = (banner, extra) => ({ type: 'crit_react', banner, ...extra });
const armor = (reduction, extra = {}) => ({ type: 'armor', reduction, ...extra });
const weakness = (types, mult = 1.5) => ({ type: 'weakness', types, mult });
const roleWeakness = (roles, mult = 1.5) => ({ type: 'weakness', roles, mult });
const warmup = (until, banner, extra = {}) => ({ type: 'warmup', until, banner, ...extra });
const engulf = (extra) => ({ type: 'engulf', ...extra });
const starve = (mult) => ({ type: 'starve', mult });
const acid = (extra) => ({ type: 'acidSpit', ...extra });
const dampen = (role, mult) => ({ type: 'dampen', role, mult });
const charge = (extra) => ({ type: 'charge', ...extra });

const steal = (value) => ({ type: 'steal_energy', target: 'enemy', value });
const lock = (duration) => ({ type: 'energylock', target: 'enemy', duration });
const curse = (duration) => ({ type: 'curse', target: 'enemy', duration });
const weak = (duration, value = 8) => ({ type: 'weak', target: 'enemy', duration, value });
const flames = (duration, atkPercent = 10) => ({ type: 'flames', target: 'enemy', duration, atkPercent });
const vuln = (duration) => ({ type: 'vulnerable', target: 'enemy', duration });
const stat = (name, value, duration) => ({ type: 'stat', stat: name, value, target: 'enemy', duration });
const stun = (duration) => ({ type: 'stun', target: 'enemy', duration });
const healSelf = (value) => ({ type: 'heal', target: 'self', value });
const shieldSelf = (duration) => ({ type: 'shield', target: 'self', duration });
const hasteSelf = (duration) => ({ type: 'haste', target: 'self', duration });
const dispelFoe = () => ({ type: 'dispel', target: 'enemy' });
const counterAura = (duration, value, reflectAtk) => ({ type: 'counter', target: 'self', duration, value, reflectAtk });
const impVolley = () => ({ type: 'summon', target: 'self', mode: 'volley', name: 'Imp Infernal', icon: '👹', atkPercent: 38, every: 3, duration: 13 });
const burst = (atkPercent) => ({ type: 'damage', target: 'enemy', atkPercent, aoe: true });
const lifeDrain = (atkPercent, percent) => ({ type: 'drain', target: 'enemy', atkPercent, percent, aoe: true });

const skill = (name, cost, type, mult, hits, effects = [], extra = {}) =>
    ({ name, cost, type, mult, hits, critBonus: 0, critMult: 1, effects, ...extra });

// ---------- CAPÍTULO 1: o arauto na máscara visível do arco ----------
// Cada mundo tem 4 boss fights (fases 5, 10, 15, 20). `npcId` é o chefe fixo do Cap. 1.
// hpScale/atkScale transformam a ficha comum do NPC em chefe de boss fight.
export const ARCO_BOSS_FIGHTS = {
    azaroth: {
        5: {
            npcId: 'npc_az_zarg', herald: 'Behemoth', title: 'Zarg, o Primeiro ECHO',
            phases: [0.66, 0.33], hpScale: 2.0, atkScale: 1.05, aiLevel: 2,
            line: 'Behemoth usa a coroa de Zarg para repetir o mesmo reinado antes dele existir.',
            mechanics: [
                { ...phase(0.66, '👑 ECO DA COROA', { atkBonus: 2, mult: { dealt: 1.08 } }), desc: 'Abaixo de 66%: +2 ATK e dano reforçado.' },
                { ...pulse(20, '🐺 CHAMADO DA MATILHA', [stat('atk', 5, 6)], { desc: 'A cada 20s os goblins ganham +5 ATK por 6s.' }) },
                { ...enrage(45, '🔥 REINADO SEM FIM', { atk: 1, everyS: 12, max: 4 }), desc: 'Depois de 45s o ATK sobe aos poucos.' }
            ]
        },
        10: {
            npcId: 'char_08', herald: 'Behemoth', title: 'Gladus, General Sem Lado',
            phases: [0.7, 0.35], hpScale: 2.2, atkScale: 1.1, aiLevel: 2,
            line: 'Metade anjo, metade demônio: Gladus muda de natureza no meio da luta.',
            mechanics: [
                { ...warmup(0.82, '⚔️ O GENERAL SE LEVANTA', { dealt: 0.5, atk: 3 }), desc: 'Começa contido e acorda ao perder vida.' },
                { ...phase(0.7, '🜏 MUDOU DE LADO', { atkBonus: 3, critBonus: 5, immune: ['stunned'] }), desc: 'Abaixo de 70%: +3 ATK, +5 crítico e imune a atordoamento.' },
                { ...phase(0.35, '🩸 LÂMINA DA CONTRADIÇÃO', { atkBonus: 4, heal: 15, mult: { dealt: 1.12 } }), desc: 'Abaixo de 35%: +4 ATK, cura 15 e mais dano.' }
            ]
        },
        15: {
            npcId: 'npc_az_cavaleiro_valmont', herald: 'Behemoth', title: 'O Último Cavaleiro',
            phases: [0.66, 0.3], hpScale: 2.3, atkScale: 1.12, aiLevel: 3,
            line: 'O cavaleiro protege uma coroa que já não existe.',
            mechanics: [
                { ...ward({ every: 22, first: 10, count: 2, hp: 18, window: 8, atkPerBar: 3, breakMult: 1.5,
                    banner: '🛡️ JURAMENTO DE VALMONT', breakBanner: '💥 JURAMENTO QUEBRADO' }), desc: 'Levanta 2 barreiras: quebre as duas ou ele ganha ATK permanente.' },
                { ...phase(0.66, '⚔️ GUARDA NEGRA', { atkBonus: 3, evaBonus: 6 }), desc: 'Abaixo de 66%: +3 ATK e +6 esquiva.' },
                { ...critReact('💢 VINGANÇA DO JURAMENTO', { reflect: 0.15, cooldown: 6, max: 4 }), desc: 'Reflete 15% do crítico recebido (até 4 vezes).' }
            ]
        },
        20: {
            npcId: 'npc_az_rei_demonio', herald: 'Behemoth', title: 'Rei Demônio, a Máscara',
            phases: [], hpScale: 2.6, atkScale: 1.15, aiLevel: 3,
            line: 'Por trás do trono, Behemoth decidiu que nenhuma coroa terá começo nem fim.',
            mechanics: [
                { ...pulse(14, '💜 AURA RÓXEA', [counterAura(5, 18, 0.9)], {
                    first: 6,
                    desc: 'A cada 14s fica 5s com a aura roxa: recebe só 30% do golpe e devolve o resto + 90% do ATK.'
                }) },
                { ...pulse(16, '👹 INVOCÇÃO INFERNAL', [impVolley()], {
                    first: 9,
                    desc: 'A cada 16s invoca imps que disparam contra a sua frente a cada 3s por 13s.'
                }) },
                { ...critReact('💢 FÚRIA DO CRÍTICO', {
                    cooldown: 6, effectsTarget: 'critter',
                    effects: [burst(22), lifeDrain(15, 60)],
                    desc: 'Quando você crita, ele revira: dano em área no seu time e se cura com 60% do dreno (a cada 6s).'
                }) }
            ]
        }
    },

    silversword: {
        5: {
            npcId: 'npc_sv_cacador_rebeldes', herald: 'Asmotheus', title: 'O Caçador, primeiro marido',
            phases: [], hpScale: 2.0, atkScale: 1.05, aiLevel: 2,
            line: 'O rei morreu, o monstro ficou. Ele ainda cobra o primeiro dos sete casamentos.',
            mechanics: [
                { ...pulse(18, '💀 MALDIÇÃO DO VIÚVO', [curse(5), weak(5, 5)], { first: 6,
                    desc: 'A cada 18s amaldiçoa sua energia e tira 5 de ATK por 5s.' }) },
                { ...pulse(22, '🔥 CHAMAS DO PACTO', [flames(4, 8)], { first: 11,
                    desc: 'A cada 22s acende chamas por 4s: quebram escudos e impedem cura.' }) }
            ]
        },
        10: {
            npcId: 'npc_sv_capitao_guarda', herald: 'Asmotheus', title: 'Capitão da Guarda, escravo do pacto',
            phases: [], hpScale: 2.2, atkScale: 1.1, aiLevel: 2,
            line: 'A guarda obedece ao rei que nunca deveria ter voltado.',
            mechanics: [
                { ...dampen('Mecânico', 0.6), desc: 'Máquinas não sentem a luxúria: causa 40% menos dano a Mecânicos.' },
                { ...pulse(16, '☠️ MALDIÇÃO DA GUARDA', [curse(6), weak(6, 7)], { first: 6,
                    desc: 'A cada 16s amaldiçoa sua energia e tira 7 de ATK por 6s.' }) },
                { ...pulse(20, '🔥 CHAMAS DO PACTO', [flames(5, 10)], { first: 10,
                    desc: 'A cada 20s acende chamas por 5s.' }) }
            ]
        },
        15: {
            npcId: 'npc_sv_executor_coroa', herald: 'Asmotheus', title: 'Executor da Coroa, braço do monstro',
            phases: [], hpScale: 2.3, atkScale: 1.12, aiLevel: 3,
            line: 'Sete maridos, uma coroa e um juramento que não aceita fim.',
            mechanics: [
                { ...dampen('Mecânico', 0.5), desc: 'Causa 50% menos dano a Mecânicos.' },
                { ...roleWeakness(['Fofo'], 1.4), desc: 'Leva 40% mais dano de Fofos — algo nele lembra a esposa.' },
                { ...pulse(14, '💀 MALDIÇÃO DO EXECUTOR', [curse(6), weak(6, 9)], { first: 5,
                    desc: 'A cada 14s amaldiçoa energia e tira 9 de ATK por 6s.' }) },
                { ...pulse(18, '🔥 CHAMAS DO PACTO', [flames(5, 12)], { first: 9,
                    desc: 'A cada 18s acende chamas por 5s.' }) }
            ]
        },
        20: {
            npcId: 'npc_sv_conselho', herald: 'Asmotheus', title: 'Conselho Oligarca, a Máscara',
            phases: [], hpScale: 2.7, atkScale: 1.15, aiLevel: 3,
            line: 'O Conselho ganhou poder com Asmodeus e virou escravo dele — agora repete o veneno.',
            mechanics: [
                { ...dampen('Mecânico', 0.45), desc: 'Causa 55% menos dano a Mecânicos: máquinas não caem na luxúria.' },
                { ...roleWeakness(['Fofo'], 1.5), desc: 'Leva 50% mais dano de Fofos — o monstro se lembra dela.' },
                { ...pulse(12, '💀 MALDIÇÃO DO CONSELHO', [curse(6), weak(6, 10)], { first: 5,
                    desc: 'A cada 12s amaldiçoa a energia e tira 10 de ATK por 6s.' }) },
                { ...pulse(16, '🔥 LUXÚRIA CORROMPIDA', [curse(5), weak(5, 6), flames(5, 12)], { first: 9,
                    desc: 'A cada 16s junta maldição, fraqueza e chamas.' }) }
            ]
        }
    },

    midgard: {
        5: {
            npcId: 'npc_mg_batedor_nivargar', herald: 'Mefyst', title: 'Batedor do Portal',
            phases: [0.66, 0.3], hpScale: 2.0, atkScale: 1.05, aiLevel: 2,
            line: 'Mefyst manda o batedor para medir o gelo que ainda não existe.',
            mechanics: [
                { ...phase(0.66, '❄️ GELO QUE NÃO DERRETE', { atkBonus: 2, evaBonus: 5 }), desc: 'Abaixo de 66%: +2 ATK e +5 esquiva.' },
                { ...pulse(20, '🌀 CORRENTE DO NORTE', [stat('eva', -10, 6)], { desc: 'A cada 20s reduz sua esquiva em 10 por 6s.' }) }
            ]
        },
        10: {
            npcId: 'npc_mg_jarl', herald: 'Mefyst', title: 'Jarl do Inverno Repetido',
            phases: [0.68, 0.34], hpScale: 2.2, atkScale: 1.1, aiLevel: 2,
            line: 'Cada estação repete a anterior, e o Jarl nunca envelhece.',
            mechanics: [
                { ...phase(0.68, '🌨️ NEVE SEM FIM', { atkBonus: 3, regenMult: 1.15 }), desc: 'Abaixo de 68%: +3 ATK e regeneração acelerada.' },
                { ...engulf({ every: 30, first: 16, duration: 6, dps: 2, takenMult: 1.6,
                    banner: '🌪️ TEMPESTADE DE GELO', endBanner: '❄️ A NEVE ASSENTA' }), desc: 'A cada 30s a tempestade ferroa todos por 6s; ele recebe 60% mais dano nela.' },
                { ...weakness(['Fogo'], 1.4), desc: 'Leva 40% mais dano de fogo.' }
            ]
        },
        15: {
            npcId: 'npc_mg_samurai_corrompido', herald: 'Mefyst', title: 'Samurai Sem Amanhã',
            phases: [0.66, 0.3], hpScale: 2.3, atkScale: 1.12, aiLevel: 3,
            line: 'O samurai já perdeu a luta que ainda vai travar.',
            mechanics: [
                { ...warmup(0.85, '🗡️ O SABRE DESPERTA', { dealt: 0.45, atk: 4 }), desc: 'Começa contido e desperta ao perder vida.' },
                { ...phase(0.66, '⚔️ CORTE FORA DO TEMPO', { atkBonus: 4, critBonus: 8 }), desc: 'Abaixo de 66%: +4 ATK e +8 crítico.' },
                { ...critReact('💢 CONTRA-CORTE', { reflect: 0.18, cooldown: 5 }), desc: 'Reflete 18% do crítico recebido.' }
            ]
        },
        20: {
            npcId: 'npc_mg_senhor_sombra', herald: 'Mefyst', title: 'Senhor da Energia Sombria, a Máscara',
            phases: [0.7, 0.4, 0.15], hpScale: 2.8, atkScale: 1.15, aiLevel: 3,
            line: 'Mefyst não veio conquistar Midgard: veio provar que ele cabe inteiro na sua fome.',
            mechanics: [
                { ...starve(0.6), desc: 'Regenera energia mais devagar enquanto você concentra o time.' },
                { ...phase(0.7, '🌀 PORTAL DE GELO', { atkBonus: 3, immune: ['stunned'] }), desc: 'Abaixo de 70%: +3 ATK e imunidade a atordoamento.' },
                { ...phase(0.4, '❄️ INVERNO SOMBRIO', { atkBonus: 5, critBonus: 8, heal: 20 }), desc: 'Abaixo de 40%: +5 ATK, +8 crítico e cura 20.' },
                { ...pulse(26, '🕳️ FOME INTERDIMENSIONAL', [steal(15), curse(5)], { desc: 'A cada 26s rouba 15 energia e amaldiçoa por 5s.' }) }
            ]
        }
    },

    sabath: {
        5: {
            npcId: 'npc_sb_guardiao_redoma', herald: 'Nidere', title: 'Guardião da Fresta',
            phases: [0.66, 0.3], hpScale: 2.0, atkScale: 1.05, aiLevel: 2,
            line: 'Nidere não habita as trevas: habita a fresta entre elas e o mundo.',
            mechanics: [
                { ...aura('🌑 ENTRE-LUGAR', { foeFlags: ['noSwitch'] }), desc: 'Enquanto ele está em campo, você não consegue trocar de lutador.' },
                { ...phase(0.66, '🕳️ REDOMA RACHADA', { atkBonus: 2, evaBonus: 5 }), desc: 'Abaixo de 66%: +2 ATK e +5 esquiva.' }
            ]
        },
        10: {
            npcId: 'npc_sb_grande_inquisidor', herald: 'Cthullu', title: 'Inquisidor do Segundo Perdido',
            phases: [0.68, 0.32], hpScale: 2.2, atkScale: 1.1, aiLevel: 2,
            line: 'O inquisidor condena pecados que ainda não foram cometidos.',
            mechanics: [
                { ...phase(0.68, '🔥 HEREGE DO FUTURO', { atkBonus: 3, critBonus: 5 }), desc: 'Abaixo de 68%: +3 ATK e +5 crítico.' },
                { ...pulse(22, '⏳ SEGUNDO ROUBADO', [lock(2), steal(10)], { desc: 'A cada 22s trava sua energia por 2s e rouba 10.' }) },
                { ...weakness(['Agua'], 1.35), desc: 'Leva 35% mais dano de água.' }
            ]
        },
        15: {
            npcId: 'npc_sb_lider_oposicao', herald: 'Cthullu', title: 'Líder da Oposição Fora do Tempo',
            phases: [0.66, 0.3], hpScale: 2.3, atkScale: 1.12, aiLevel: 3,
            line: 'A oposição já ganhou a discussão que ainda não começou.',
            mechanics: [
                { ...phase(0.66, '⚖️ EQUILÍBRIO PARTIDO', { atkBonus: 4, mult: { dealt: 1.1 } }), desc: 'Abaixo de 66%: +4 ATK e +10% de dano.' },
                { ...critReact('💢 ECO DA DISCUSSÃO', { reflect: 0.2, cooldown: 6 }), desc: 'Reflete 20% do crítico recebido.' },
                { ...pulse(25, '🕳️ LIMBO RESPIRA', [curse(5), vuln(3)], { desc: 'A cada 25s amaldiçoa e abre uma brecha por 3s.' }) }
            ]
        },
        20: {
            npcId: 'npc_sb_mestre_umbra', herald: 'Cthullu', title: 'Mestre de Umbra, a Máscara',
            phases: [0.7, 0.4, 0.15], hpScale: 2.8, atkScale: 1.15, aiLevel: 3,
            line: 'Cthullu dorme entre as dobras do tempo e acorda devendo-lhe todos os segundos.',
            mechanics: [
                { ...starve(0.55), desc: 'Sua regeneração de energia é bem mais lenta.' },
                { ...phase(0.7, '⏳ DILATAÇÃO', { atkBonus: 3, regenMult: 1.2, immune: ['stunned'] }), desc: 'Abaixo de 70%: +3 ATK, energia rápida e imunidade a atordoamento.' },
                { ...phase(0.4, '🌀 VÉU RASGADO', { atkBonus: 4, critBonus: 8, heal: 20 }), desc: 'Abaixo de 40%: +4 ATK, +8 crítico e cura 20.' },
                { ...pulse(24, '🌑 NIDERE SAI DA FRESTA', [lock(2), vuln(3)], { desc: 'A cada 24s trava sua energia e abre uma brecha.' }) }
            ]
        }
    },

    tellus: {
        5: {
            npcId: 'char_07', title: 'Koudra, a Fúria da Vila',
            phases: [0.66, 0.3], hpScale: 2.0, atkScale: 1.05, aiLevel: 2,
            line: 'Tellus nunca teve um arauto — apenas gente comum que não sabia a própria força.',
            mechanics: [
                { ...phase(0.66, '💢 FÚRIA COMUM', { atkBonus: 2, critBonus: 4 }), desc: 'Abaixo de 66%: +2 ATK e +4 crítico.' },
                { ...pulse(22, '🔥 GEMIDO DE MANA', [stat('atk', 4, 6)], { desc: 'A cada 22s ganha +4 ATK por 6s.' }) }
            ]
        },
        10: {
            npcId: 'npc_tl_urso_rei', title: 'Urso Rei do Deserto',
            phases: [0.68, 0.32], hpScale: 2.2, atkScale: 1.1, aiLevel: 2,
            line: 'O deserto tem dono, e ele não aceita revisão.',
            mechanics: [
                { ...armor(20), desc: 'A pele espessa reduz 20% do dano recebido.' },
                { ...phase(0.68, '🐾 PATADA DE AREIA', { atkBonus: 3 }), desc: 'Abaixo de 68%: +3 ATK.' },
                { ...enrage(40, '🌪️ FOME DO DESERTO', { atk: 1, everyS: 10, max: 5 }), desc: 'Depois de 40s o ATK sobe aos poucos.' }
            ]
        },
        15: {
            npcId: 'npc_tl_mestre_saqueador', title: 'Mestre dos Saqueadores',
            phases: [0.66, 0.3], hpScale: 2.3, atkScale: 1.12, aiLevel: 3,
            line: 'Ele rouba o que sobrou da cerimônia — inclusive o tempo.',
            mechanics: [
                { ...pulse(20, '🎒 SAQUE RELÂMPAGO', [steal(12), vuln(3)], { desc: 'A cada 20s rouba 12 energia e abre uma brecha.' }) },
                { ...phase(0.66, '🗡️ BANDO REUNIDO', { atkBonus: 4, evaBonus: 6 }), desc: 'Abaixo de 66%: +4 ATK e +6 esquiva.' },
                { ...critReact('💢 RETALHO', { reflect: 0.15, cooldown: 5 }), desc: 'Reflete 15% do crítico recebido.' }
            ]
        },
        20: {
            npcId: 'npc_tl_lalatina_dustford', title: 'Lalatina Dustford, a Cavaleira Mágica',
            phases: [0.7, 0.4, 0.15], hpScale: 2.5, atkScale: 1.12, aiLevel: 3,
            line: 'Tellus fecha seu capítulo sem arauto: talvez isso seja a vitória.',
            mechanics: [
                { ...ward({ every: 24, first: 12, count: 2, hp: 20, window: 8, atkPerBar: 3,
                    banner: '🔮 GRIMÓRIO ABERTO', breakBanner: '💥 GRIMÓRIO FECHADO' }), desc: 'Levanta 2 barreiras mágicas; quebrá-las expõe a cavaleira.' },
                { ...phase(0.7, '✨ MANA SELVAGEM', { atkBonus: 3, regenMult: 1.2 }), desc: 'Abaixo de 70%: +3 ATK e regeneração acelerada.' },
                { ...phase(0.4, '⚔️ JURAMENTO DE TELUS', { atkBonus: 4, critBonus: 8, heal: 15 }), desc: 'Abaixo de 40%: +4 ATK, +8 crítico e cura 15.' }
            ]
        }
    },

    condor: {
        5: {
            npcId: 'npc_cd_lider_quadrilha', herald: 'Belzebu', title: 'Líder da Quadrilha, Pista nº 1',
            phases: [0.66, 0.3], hpScale: 2.0, atkScale: 1.05, aiLevel: 2,
            line: 'Belzebu escreve o final do inquérito antes da primeira pista.',
            mechanics: [
                { ...phase(0.66, '🪶 PISTA FALSA', { atkBonus: 2, evaBonus: 5 }), desc: 'Abaixo de 66%: +2 ATK e +5 esquiva.' },
                { ...pulse(20, '📁 DOSSIÊ FORJADO', [curse(4)], { desc: 'A cada 20s amaldiçoa sua regeneração.' }) }
            ]
        },
        10: {
            npcId: 'npc_cd_matador_aluguel', herald: 'Belzebu', title: 'Matador de Aluguel do Amanhã',
            phases: [0.68, 0.32], hpScale: 2.2, atkScale: 1.1, aiLevel: 2,
            line: 'O crime já está no relatório; falta só acontecer.',
            mechanics: [
                { ...warmup(0.85, '🔫 O CONTRATO chega', { dealt: 0.45, atk: 4 }), desc: 'Começa contido e desperta ao perder vida.' },
                { ...phase(0.68, '🎯 ALVO ERRADO', { atkBonus: 4, critBonus: 6 }), desc: 'Abaixo de 68%: +4 ATK e +6 crítico.' },
                { ...acid({ every: 26, first: 14, damage: 45, toxicDmg: 2, toxicDuration: 5,
                    banner: '🧪 VENENO NA RETAGUARDA' }), desc: 'A cada 26s envenena quem está atrás na sua equipe.' }
            ]
        },
        15: {
            npcId: 'npc_cd_delegado', herald: 'Belzebu', title: 'Delegado Corrupto, Modo Overdrive',
            phases: [0.66, 0.28], hpScale: 2.4, atkScale: 1.14, aiLevel: 3,
            line: 'A rede inteira trabalha em silêncio para que o relatório nunca mude.',
            mechanics: [
                { ...aura('📡 VIGILÂNCIA TOTAL', { foeFlags: ['noBuffs'] }), desc: 'Enquanto ele está em campo, você não recebe buffs.' },
                { ...phase(0.66, '🪶 CORRUPÇÃO SISTÊMICA', { atkBonus: 4, mult: { dealt: 1.1 } }), desc: 'Abaixo de 66%: +4 ATK e +10% de dano.' },
                { ...pulse(24, '📁 RELATÓRIO REESCRITO', [steal(12), vuln(3)], { desc: 'A cada 24s rouba energia e abre uma brecha.' }) }
            ]
        },
        20: {
            npcId: 'npc_cd_condor', herald: 'Belzebu', title: 'O Condor, a Máscara',
            phases: [0.7, 0.4, 0.15], hpScale: 2.7, atkScale: 1.16, aiLevel: 3,
            line: 'Belzebu não esconde o esquema: escreve o final antes do inquérito começar.',
            mechanics: [
                { ...phase(0.7, '🪶 SOMBRA TOTAL', { atkBonus: 3, evaBonus: 6 }), desc: 'Abaixo de 70%: +3 ATK e +6 esquiva.' },
                { ...phase(0.4, '📡 REDE CORROMPIDA', { atkBonus: 5, critBonus: 8, immune: ['stunned'] }), desc: 'Abaixo de 40%: +5 ATK, +8 crítico e imunidade a atordoamento.' },
                { ...phase(0.15, '🔥 PROTOCOLO FINAL', { atkBonus: 6, mult: { dealt: 1.2 } }), desc: 'Abaixo de 15%: +6 ATK e +20% de dano.' },
                { ...critReact('💢 DELAÇÃO', { reflect: 0.2, cooldown: 5, max: 5 }), desc: 'Reflete 20% do crítico recebido (até 5 vezes).' }
            ]
        }
    }
};

// ---------- CAPÍTULO 2: a criatura verdadeira (só fase 20, nunca em Tellus) ----------
// Fichas completas, no mesmo formato de json/bosses.json. IA Mestre, mais fases e
// combinações de mecânicas mais cruéis que as do Cap. 1.
export const TRUE_FORMS = {
    azaroth: {
        id: 'true_behemoth', name: 'Behemoth', icon: '🜏', npc: true, boss: true, tier: 'boss',
        world: 'azaroth', bg: 'world-azaroth', rarity: 'legendary', level: 1,
        role: 'Mistico', types: ['Trevas', 'Luz'],
        image: 'img/bosses/boss_rei_demonio.svg',
        desc: 'Uma criatura titânica: pele de ferro, força descomunal e duas naturezas em conflito.',
        lore: 'Behemoth não quer o trono: quer que nenhuma coroa tenha começo nem fim.',
        phases: [0.5], hp: 420, maxHp: 420, atk: 26, crit: 10, eva: 8,
        mechanics: [
            { ...armor(18), desc: 'Pele titânica: reduz 18% de todo o dano recebido. Sem escudo, é uma parede.' },
            { ...charge({
                every: 20, first: 9, windup: 2.5, atkPercent: 220, vulnMult: 2.5, vulnS: 6,
                banner: '💥 CABEÇADA TITÂNICA', sub: 'ele recua para o golpe — use intangível ou escudo!',
                dodgeBanner: '💥 ELE BATE A CABEÇA!',
                desc: 'A cada 20s avisa e carrega por 2,5s um golpe de 220% do ATK. Se você evitar com intangível ou escudo, ele bate a cabeça e leva 2,5x de dano por 6s.'
            }) },
            { ...pulse(12, '😇 TOQUE DA LUZ', [hasteSelf(6), healSelf(18), dispelFoe()], {
                stopBelow: 0.5,
                desc: 'Na fase Luz (acima de 50%): dá pressa, cura 18 e DISSIPA seus buffs a cada 12s — inclusive o intangível! Cuidado com a cabeçada em seguida.'
            }) },
            { ...phase(0.5, '😈 LADO TREVAS', { atkBonus: 6, critBonus: 8, immune: ['stunned'] }),
                desc: 'Ao cair abaixo de 50%: +6 ATK, +8 crítico e imunidade a atordoamento.' },
            { ...pulse(12, '🌑 JUÍZO DAS TREVAS', [lifeDrain(35, 60), curse(5)], {
                stopAbove: 0.5,
                desc: 'Na fase Trevas (abaixo de 50%): drena vida em área e amaldiçoa sua regeneração a cada 12s.'
            }) }
        ],
        skills: [
            skill('Toque da Luz', 25, 'dmg', 0.9, 1, [healSelf(10)]),
            skill('Dreno de Vida', 40, 'dmg', 0.95, 1, [{ type: 'drain', target: 'enemy', atkPercent: 40, percent: 70 }]),
            skill('Juízo das Trevas', 65, 'dmg', 1.25, 1, [vuln(4), curse(5)], { channel: true, channelMult: 3, aoe: true })
        ]
    },

    silversword: {
        id: 'true_asmotheus', name: 'Asmotheus', icon: '👑', npc: true, boss: true, tier: 'boss',
        world: 'silversword', bg: 'world-silversword', rarity: 'legendary', level: 1,
        role: 'Magico', types: ['Trevas'],
        image: 'img/bosses/boss_ganesha.svg',
        desc: 'Um rei que virou monstro por amor: matou os sete maridos que a esposa teve depois dele.',
        lore: 'Para amá-la por toda a eternidade ele fez um pacto e perdeu a forma humana. Matou os sete maridos que ela teve depois da morte dele.',
        phases: [], hp: 300, maxHp: 300, atk: 20, crit: 12, eva: 10,
        mechanics: [
            { ...dampen('Mecânico', 0.4), desc: 'Máquinas não são tão atingidas pela luxúria: causa 60% menos dano a Mecânicos.' },
            { ...roleWeakness(['Fofo'], 1.6), desc: 'Fofos lembram a esposa perdida: leva 60% mais dano deles.' },
            { ...pulse(11, '💀 MALDIÇÃO DO REI', [curse(7), weak(7, 12)], { first: 5,
                desc: 'A cada 11s amaldiçoa sua regeneração e tira 12 de ATK por 7s.' }) },
            { ...pulse(15, '🔥 CHAMAS DO PACTO', [flames(6, 14)], { first: 8,
                desc: 'A cada 15s acende chamas por 6s: quebram escudos e bloqueiam cura.' }) },
            { ...pulse(20, '🩸 LUXÚRIA ETERNA', [curse(6), weak(6, 8), flames(5, 10)], { first: 14,
                desc: 'A cada 20s junta maldição, fraqueza e chamas num só ataque.' }) }
        ],
        skills: [
            skill('Maldição do Viúvo', 25, 'debuff', 0, 0, [curse(6), weak(6, 8)]),
            skill('Chamas do Pacto', 45, 'dmg', 0.9, 1, [flames(5, 12)]),
            skill('Luxúria Eterna', 65, 'dmg', 1.2, 1, [curse(6), weak(6, 10), flames(5, 14)], { channel: true, channelMult: 3, aoe: true })
        ]
    },

    midgard: {
        id: 'true_mefyst', name: 'Mefyst', icon: '🌀', npc: true, boss: true, tier: 'boss',
        world: 'midgard', bg: 'world-midgard', rarity: 'legendary', level: 1,
        role: 'Mistico', types: ['Trevas'],
        image: 'img/bosses/boss_mefyst.svg',
        desc: 'A Fome Interdimensional. Portais que engolem o amanhã de Midgard.',
        lore: 'Mefyst veio provar que nenhum mundo é grande o bastante para caber a sua fome.',
        phases: [0.75, 0.5, 0.25], hp: 320, maxHp: 320, atk: 21, crit: 10, eva: 8,
        mechanics: [
            { ...starve(0.4), desc: 'Sua regeneração de energia cai bastante.' },
            { ...aura('🌀 FOME INTERDIMENSIONAL', { foeFlags: ['noSwitch'] }), desc: 'Enquanto ele está em campo, você não troca de lutador.' },
            { ...phase(0.75, '🕳️ PORTAL DE GELO', { atkBonus: 4, regenMult: 1.2, immune: ['stunned'] }), desc: 'Abaixo de 75%: +4 ATK, energia rápida e imune a atordoamento.' },
            { ...phase(0.5, '❄️ INVERNO DEVORADO', { atkBonus: 6, heal: 25, mult: { dealt: 1.15 } }), desc: 'Abaixo de 50%: +6 ATK, cura 25 e +15% de dano.' },
            { ...phase(0.25, '🌀 FIM DO AMANHÃ', { atkBonus: 8, critBonus: 10, mult: { dealt: 1.25 } }), desc: 'Abaixo de 25%: +8 ATK, +10 crítico e +25% de dano.' },
            { ...engulf({ every: 32, first: 16, duration: 8, dps: 3, takenMult: 2,
                banner: '🕳️ GOELA DO PORTAL', endBanner: '❄️ A ARENA RESPIRA' }), desc: 'A cada 32s a goela se abre por 8s: todos sangram, mas ele leva o dobro de dano.' }
        ],
        skills: [
            skill('Sucção', 25, 'dmg', 0.8, 1, [steal(15)]),
            skill('Portal', 45, 'debuff', 0, 0, [lock(2), curse(5)]),
            skill('Fome Total', 65, 'dmg', 1.3, 1, [vuln(4), stun(1)], { channel: true, channelMult: 3, aoe: true })
        ]
    },

    sabath: {
        id: 'true_cthullu', name: 'Cthullu', icon: '⏳', npc: true, boss: true, tier: 'boss',
        world: 'sabath', bg: 'world-sabath', rarity: 'legendary', level: 1,
        role: 'Magico', types: ['Trevas'],
        image: 'img/bosses/boss_cthulhu.svg',
        desc: 'O Devorador de Segundos. Nidere respira na fresta entre as redomas.',
        lore: 'Cthullu dorme entre as dobras do tempo. Cada segundo que você passa acordado já foi devorado por ele.',
        phases: [0.75, 0.5, 0.25], hp: 310, maxHp: 310, atk: 20, crit: 12, eva: 9,
        mechanics: [
            { ...warmup(0.85, '⏳ ELE DESPERTA', { dealt: 0.35, atk: 6 }), desc: 'Acorda ao perder 15% da vida: antes disso não ataca com força.' },
            { ...starve(0.45), desc: 'Sua energia regenera bem mais devagar.' },
            { ...phase(0.75, '🌀 DILATAÇÃO TEMPORAL', { atkBonus: 4, regenMult: 1.2, immune: ['stunned'] }), desc: 'Abaixo de 75%: +4 ATK, energia rápida, imune a atordoamento.' },
            { ...phase(0.5, '🕳️ FIM DOS TEMPOS', { atkBonus: 6, critBonus: 10, heal: 25 }), desc: 'Abaixo de 50%: +6 ATK, +10 crítico e cura 25.' },
            { ...phase(0.25, '🌑 NIDERE SAI DO LIMBO', { atkBonus: 8, mult: { dealt: 1.25 } }), desc: 'Abaixo de 25%: +8 ATK e +25% de dano.' },
            { ...pulse(24, '⏳ SEGUNDO ROUBADO', [steal(18), lock(2)], { desc: 'A cada 24s trava sua barra e rouba 18 energia.' }) },
            { ...pulse(32, '🌑 INTERVALO DO LIMBO', [curse(6), vuln(4)], { desc: 'A cada 32s amaldiçoa e expõe você por 4s.' }) }
        ],
        skills: [
            skill('Toque do Vazio', 25, 'dmg', 0.75, 1, [lock(2)]),
            skill('Espiral Temporal', 45, 'debuff', 0, 0, [steal(18), stat('eva', -15, 6)]),
            skill('Colapso Temporal', 65, 'dmg', 1.25, 1, [stun(1.5), vuln(4)], { channel: true, channelMult: 3, aoe: true })
        ]
    },

    condor: {
        id: 'true_belzebu', name: 'Belzebu', icon: '🪶', npc: true, boss: true, tier: 'boss',
        world: 'condor', bg: 'world-condor', rarity: 'legendary', level: 1,
        role: 'Mecanico', types: ['Neutro'],
        image: 'img/bosses/boss_aleph.svg',
        desc: 'O Senhor da Corrupção. O Condor era só o nome impresso no relatório.',
        lore: 'Belzebu não esconde o esquema: ele escreve o final antes do inquérito começar.',
        phases: [0.75, 0.5, 0.25], hp: 330, maxHp: 330, atk: 22, crit: 11, eva: 10,
        mechanics: [
            { ...aura('📡 CORRUPÇÃO TOTAL', { foeFlags: ['noBuffs'], foeMult: { regen: 0.7 } }), desc: 'Você não recebe buffs e regenera 30% mais devagar.' },
            { ...phase(0.75, '🪶 PISTA REESCRITA', { atkBonus: 4, evaBonus: 8 }), desc: 'Abaixo de 75%: +4 ATK e +8 esquiva.' },
            { ...phase(0.5, '📁 DOSSIÊ FANTASMA', { atkBonus: 6, critBonus: 8, immune: ['stunned'] }), desc: 'Abaixo de 50%: +6 ATK, +8 crítico, imune a atordoamento.' },
            { ...phase(0.25, '🔥 PROTOCOLO FINAL', { atkBonus: 8, mult: { dealt: 1.25 } }), desc: 'Abaixo de 25%: +8 ATK e +25% de dano.' },
            { ...critReact('💢 DELAÇÃO IMEDIATA', { reflect: 0.25, cooldown: 4, max: 6 }), desc: 'Reflete 25% do crítico recebido (até 6 vezes).' },
            { ...pulse(26, '📄 RELATÓRIO FORJADO', [steal(15), vuln(4)], { desc: 'A cada 26s rouba 15 energia e expõe você por 4s.' }) }
        ],
        skills: [
            skill('Delação', 25, 'debuff', 0, 0, [curse(6), stat('atk', -12, 6)]),
            skill('Vigilância', 45, 'dmg', 0.9, 2, [stun(1)]),
            skill('Protocolo Final', 65, 'dmg', 1.3, 1, [vuln(4), shieldSelf(5)], { channel: true, channelMult: 3, aoe: true })
        ]
    }
};

export const STORY_BOSS_AI = { herald: 3, trueForm: 4 };

// Uma fase é boss fight? Cap. 1: todo chefe (5/10/15/20). Cap. 2: só a 20, e nunca Tellus.
export const isStoryBossFight = (worldId, n, chapter) =>
    chapter === 1 ? !!ARCO_BOSS_FIGHTS[worldId]?.[Number(n)]
        : !!TRUE_FORMS[worldId] && Number(n) === 20;

export function storyBossFightInfo(worldId, n, chapter) {
    const num = Number(n);
    if (chapter === 1) {
        const a = ARCO_BOSS_FIGHTS[worldId]?.[num];
        return a ? { ...a, chapter: 1, n: num, kind: 'herald', aiLevel: a.aiLevel ?? STORY_BOSS_AI.herald } : null;
    }
    const card = TRUE_FORMS[worldId];
    return card && num === 20
        ? { npcId: card.id, herald: null, creature: card.name, title: card.name,
            line: card.lore, phases: card.phases, mechanics: card.mechanics, chapter: 2, n: num,
            kind: 'trueForm', aiLevel: STORY_BOSS_AI.trueForm, card }
        : null;
}

// Devolve uma ficha no formato de json/bosses.json, pronta para bossMatch().
// `catalog` é o catálogo do banco (onde estão os NPCs do Cap. 1).
export function storyBossCard({ worldId, n, chapter, catalog = [] }) {
    const info = storyBossFightInfo(worldId, n, chapter);
    if (!info) return null;
    // Cópia profunda: escalar/alterar a carta da luta não pode modificar o catálogo em código.
    if (info.kind === 'trueForm') return { ...info.card, mechanics: JSON.parse(JSON.stringify(info.card.mechanics)) };
    const npc = catalog.find(c => c.id === info.npcId) || {};
    const hp = Math.round((npc.maxHp ?? npc.hp ?? 80) * (info.hpScale ?? 2));
    const atk = Math.max(1, Math.round((npc.atk ?? 10) * (info.atkScale ?? 1.1)));
    return {
        ...npc,
        id: npc.id || info.npcId,
        name: npc.name || info.title,
        npc: true, boss: true, tier: 'boss', world: worldId, bg: `world-${worldId}`,
        rarity: npc.rarity || 'legendary',
        icon: npc.icon || '👹',
        desc: info.line,
        lore: info.line,
        phases: info.phases,
        mechanics: JSON.parse(JSON.stringify(info.mechanics)),
        hp, maxHp: hp, atk,
        skills: npc.skills?.length ? npc.skills : [skill('Golpe do Arauto', 20, 'dmg', 0.8, 1)]
    };
}
