// js/data/story-bosses.js — os chefes do Modo História como BOSS FIGHTS de verdade.
//
// Capítulo 1: as fases 5/10/15/20 viram lutas de um chefe só, com fases e mecânicas próprias.
//             É o ARAUTO da distorção usando a máscara visível daquele arco (Rei Demônio,
//             Conselho Oligarca, Mestre de Umbra...). Mais difícil que um chefe comum,
//             mais brando que a criatura real.
// Capítulo 2: só a fase 20. Aqui o inimigo é a CRIATURA VERDADEIRA por trás da máscara,
//             com ficha própria, IA Mestre (perfil calmo de chefe) e mecânicas únicas. Tellus não tem arauto e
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
const rift = (extra) => ({ type: 'rift', ...extra });
const mirrorPact = (extra) => ({ type: 'mirrorPact', ...extra });

// Personagens de outros mundos que as rupturas de Mefyst podem trazer. Todos viram Trevas ao cruzar.
const RIFT_ROSTER = [
    { name: 'Zarg Corrompido', icon: '👹', world: 'Azaroth' },
    { name: 'Koudra Corrompida', icon: '🌀', world: 'Tellus' },
    { name: 'Jarl Corrompido', icon: '❄️', world: 'Midgard' },
    { name: 'Inquisidor Corrompido', icon: '⛓️', world: 'Sabath' },
    { name: 'Cobrador Corrompido', icon: '⚔️', world: 'Silversword' },
    { name: 'Capanga Corrompido', icon: '🗡️', world: 'Condor' }
];
const riftRoster = (n) => RIFT_ROSTER.slice(0, n);

const steal = (value) => ({ type: 'steal_energy', target: 'enemy', value });
const lock = (duration) => ({ type: 'energylock', target: 'enemy', duration });
const curse = (duration) => ({ type: 'curse', target: 'enemy', duration });
const weak = (duration, value = 8) => ({ type: 'weak', target: 'enemy', duration, value });
const intangible = (duration) => ({ type: 'intangible', target: 'self', duration });
const flames = (duration, atkPercent = 10) => ({ type: 'flames', target: 'enemy', duration, atkPercent });
const bleed = (duration, atkPercent, selfPct = 15) => ({ type: 'bleed', target: 'enemy', duration, every: 1, atkPercent, selfPct });
const poison = (value, duration) => ({ type: 'toxic', target: 'enemy', value, duration });
const wound = (percent) => ({ type: 'wound', target: 'enemy', percent, aoe: true });
const drainFoe = (atkPercent, percent, value = 1) => ({ type: 'drain', target: 'enemy', atkPercent, percent, value });
const vuln = (duration) => ({ type: 'vulnerable', target: 'enemy', duration });
const stat = (name, value, duration) => ({ type: 'stat', stat: name, value, target: 'enemy', duration });
const stun = (duration) => ({ type: 'stun', target: 'enemy', duration });
const healSelf = (value) => ({ type: 'heal', target: 'self', value });
const shieldSelf = (duration) => ({ type: 'shield', target: 'self', duration });
const hasteSelf = (duration) => ({ type: 'haste', target: 'self', duration });
const dispelFoe = () => ({ type: 'dispel', target: 'enemy' });
const cleanseSelf = () => ({ type: 'cleanse', target: 'self' });
const counterAura = (duration, value, reflectAtk) => ({ type: 'counter', target: 'self', duration, value, reflectAtk });
const impVolley = () => ({ type: 'summon', target: 'self', mode: 'volley', name: 'Imp Infernal', icon: '👹', atkPercent: 38, every: 3, duration: 13 });
const burst = (atkPercent) => ({ type: 'damage', target: 'enemy', atkPercent, aoe: true });
const lifeDrain = (atkPercent, percent) => ({ type: 'drain', target: 'enemy', atkPercent, percent, aoe: true });

const skill = (name, cost, type, mult, hits, effects = [], extra = {}) =>
    ({ name, cost, type, mult, hits, critBonus: 0, critMult: 1, effects, ...extra });

// ---------- CAPÍTULO 1: o arauto na máscara visível do arco ----------
// Cada mundo tem 4 boss fights (fases 5, 10, 15, 20). `npcId` é o chefe fixo do Cap. 1.
// hpScale/atkScale transformam a ficha comum do NPC em chefe de boss fight.
// Cap. 1 calibrado para o início da História: hpScale ≈ 80% do valor antigo (arredondado para
// baixo) e atkScale ≈ 95%, com piso de 1,05 para o chefe continuar acima do NPC comum.
export const ARCO_BOSS_FIGHTS = {
    azaroth: {
        5: {
            npcId: 'npc_az_zarg', herald: 'Behemoth', title: 'Zarg, o Primeiro ECHO',
            phases: [0.66, 0.33], hpScale: 1.6, atkScale: 1.05, aiLevel: 2,
            line: 'Behemoth usa a coroa de Zarg para repetir o mesmo reinado antes dele existir.',
            mechanics: [
                { ...phase(0.66, '👑 ECO DA COROA', { atkBonus: 2, mult: { dealt: 1.08 } }), desc: 'Abaixo de 66%: +2 ATK e dano reforçado.' },
                { ...pulse(20, '🐺 CHAMADO DA MATILHA', [stat('atk', 5, 6)], { desc: 'A cada 20s os goblins ganham +5 ATK por 6s.' }) },
                { ...enrage(45, '🔥 REINADO SEM FIM', { atk: 1, everyS: 12, max: 4 }), desc: 'Depois de 45s o ATK sobe aos poucos.' }
            ]
        },
        10: {
            npcId: 'char_08', herald: 'Behemoth', title: 'Gladus, General Sem Lado',
            phases: [0.7, 0.35], hpScale: 1.7, atkScale: 1.05, aiLevel: 2,
            line: 'Metade anjo, metade demônio: Gladus muda de natureza no meio da luta.',
            mechanics: [
                { ...warmup(0.82, '⚔️ O GENERAL SE LEVANTA', { dealt: 0.5, atk: 3 }), desc: 'Começa contido e acorda ao perder vida.' },
                { ...phase(0.7, '🜏 MUDOU DE LADO', { atkBonus: 3, critBonus: 5, immune: ['stunned'] }), desc: 'Abaixo de 70%: +3 ATK, +5 crítico e imune a atordoamento.' },
                { ...phase(0.35, '🩸 LÂMINA DA CONTRADIÇÃO', { atkBonus: 4, heal: 15, mult: { dealt: 1.12 } }), desc: 'Abaixo de 35%: +4 ATK, cura 15 e mais dano.' }
            ]
        },
        15: {
            npcId: 'npc_az_cavaleiro_valmont', herald: 'Behemoth', title: 'O Último Cavaleiro',
            phases: [0.66, 0.3], hpScale: 1.8, atkScale: 1.06, aiLevel: 3,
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
            phases: [], hpScale: 2.0, atkScale: 1.09, aiLevel: 3,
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
            phases: [], hpScale: 1.6, atkScale: 1.05, aiLevel: 2,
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
            phases: [], hpScale: 1.7, atkScale: 1.05, aiLevel: 2,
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
            phases: [], hpScale: 1.8, atkScale: 1.06, aiLevel: 3,
            line: 'Sete maridos, uma coroa e um juramento que não aceita fim.',
            mechanics: [
                { ...dampen('Mecânico', 0.5), desc: 'Causa 50% menos dano a Mecânicos.' },
                { ...roleWeakness(['Fofo'], 1.4), desc: 'Leva 40% mais dano de Fofos — algo nele lembra a esposa.' },
                { ...pulse(14, '💀 MALDIÇÃO DO EXECUTOR', [curse(6), weak(6, 9)], { first: 5,
                    desc: 'A cada 14s amaldiçoa energia e tira 9 de ATK por 6s.' }) },
                { ...pulse(18, '🔥 CHAMAS DO PACTO', [flames(5, 12)], { first: 9,
                    desc: 'A cada 18s acende chamas por 5s.' }) },
                { ...pulse(16, '👻 SOMBRA IMATERIAL', [intangible(5)], { first: 8,
                    desc: 'Fica intangível 5 em cada 16s: DISPEL arranca o buff.' }) }
            ]
        },
        20: {
            npcId: 'npc_sv_conselho', herald: 'Asmotheus', title: 'Conselho Oligarca, a Máscara',
            phases: [], hpScale: 2.1, atkScale: 1.09, aiLevel: 3,
            line: 'O Conselho ganhou poder com Asmodeus e virou escravo dele — agora repete o veneno.',
            mechanics: [
                { ...dampen('Mecânico', 0.45), desc: 'Causa 55% menos dano a Mecânicos: máquinas não caem na luxúria.' },
                { ...roleWeakness(['Fofo'], 1.5), desc: 'Leva 50% mais dano de Fofos — o monstro se lembra dela.' },
                { ...pulse(12, '💀 MALDIÇÃO DO CONSELHO', [curse(6), weak(6, 10)], { first: 5,
                    desc: 'A cada 12s amaldiçoa a energia e tira 10 de ATK por 6s.' }) },
                { ...pulse(16, '🔥 LUXÚRIA CORROMPIDA', [curse(5), weak(5, 6), flames(5, 12)], { first: 9,
                    desc: 'A cada 16s junta maldição, fraqueza e chamas.' }) },
                { ...pulse(12, '👻 MÁSCARA IMATERIAL', [intangible(8)], { first: 4,
                    desc: 'Fica intangível 8 em cada 12s: use DISPEL para arrancar o buff e atacar.' }) }
            ]
        }
    },

    midgard: {
        5: {
            npcId: 'npc_mg_batedor_nivargar', herald: 'Mefyst', title: 'Batedor dos Adoradores',
            phases: [], hpScale: 1.6, atkScale: 1.05, aiLevel: 2,
            line: 'Os adoradores de Mefyst medem o gelo que ainda não existe.',
            mechanics: [
                { ...rift({ every: 34, first: 16, drainEvery: 3, drainHp: 1, drainEnergy: 2,
                    atkPercent: 30, summonEvery: 4, duration: 10, roster: riftRoster(2),
                    banner: '🕳️ FISSURA: {name}', sub: '{world} · corrompido para Trevas' }),
                    desc: 'Drena 1 HP e 2 energia a cada 3s. A cada 34s abre uma fissura e traz um corrompido de outro mundo por 10s.' },
                { ...pulse(22, '🩸 FOME DO BATEDOR', [lifeDrain(20, 50)], { first: 10,
                    desc: 'A cada 22s drena vida e se cura com metade do dreno.' }) }
            ]
        },
        10: {
            npcId: 'npc_mg_jarl', herald: 'Mefyst', title: 'Jarl, Adorador do Inverno',
            phases: [], hpScale: 1.7, atkScale: 1.05, aiLevel: 2,
            line: 'O Jarl se curvou ao símbolo da energia sombria para que o inverno nunca acabasse.',
            mechanics: [
                { ...rift({ every: 30, first: 13, drainEvery: 3, drainHp: 2, drainEnergy: 3,
                    atkPercent: 35, summonEvery: 4, duration: 12, roster: riftRoster(3),
                    banner: '🕳️ FISSURA: {name}', sub: '{world} · corrompido para Trevas' }),
                    desc: 'Drena 2 HP e 3 energia a cada 3s; a cada 30s invoca um corrompido de outro mundo por 12s.' },
                { ...pulse(18, '🩸 FOME DO JARL', [lifeDrain(28, 60), steal(8)], { first: 8,
                    desc: 'A cada 18s drena vida em área, cura-se e rouba 8 energia.' }) }
            ]
        },
        15: {
            npcId: 'npc_mg_samurai_corrompido', herald: 'Mefyst', title: 'Samurai Devorado',
            phases: [], hpScale: 1.8, atkScale: 1.06, aiLevel: 3,
            line: 'Ele já trocou sua natureza por Trevas — e ainda serve o deus que o corrompeu.',
            mechanics: [
                { ...rift({ every: 26, first: 11, drainEvery: 2, drainHp: 2, drainEnergy: 4,
                    atkPercent: 40, summonEvery: 3, duration: 13, roster: riftRoster(4),
                    banner: '🕳️ FISSURA: {name}', sub: '{world} · corrompido para Trevas' }),
                    desc: 'Drena 2 HP e 4 energia a cada 2s; a cada 26s traz um corrompido por 13s.' },
                { ...pulse(15, '🩸 SAMURAI DEVORADO', [lifeDrain(30, 65), steal(10)], { first: 7,
                    desc: 'A cada 15s drena vida e rouba 10 energia.' }) }
            ]
        },
        20: {
            npcId: 'npc_mg_senhor_sombra', herald: 'Mefyst', title: 'Senhor da Energia Sombria, o Adorador',
            phases: [], hpScale: 2.2, atkScale: 1.09, aiLevel: 3,
            line: 'O sumo adorador abre as rupturas por onde a fome de Mefyst entra em Midgard.',
            mechanics: [
                { ...rift({ every: 24, first: 10, drainEvery: 2, drainHp: 3, drainEnergy: 5,
                    atkPercent: 45, summonEvery: 3, duration: 14, roster: riftRoster(5),
                    banner: '🕳️ RUPTURA: {name}', sub: '{world} · corrompido para Trevas' }),
                    desc: 'Drena 3 HP e 5 energia a cada 2s; a cada 24s invoca um corrompido de outro mundo por 14s.' },
                { ...pulse(14, '🩸 FOME DE PLANETAS', [lifeDrain(35, 70), steal(15)], { first: 6,
                    desc: 'A cada 14s drena vida em área, cura-se com 70% e rouba 15 energia.' }) },
                { ...starve(0.6), desc: 'Sua regeneração de energia é mais lenta enquanto ele concentra o time.' }
            ]
        }
    },

    sabath: {
        5: {
            npcId: 'npc_sb_guardiao_redoma', herald: 'Nidere', title: 'Guardião da Fresta',
            phases: [0.66, 0.3], hpScale: 1.6, atkScale: 1.05, aiLevel: 2,
            line: 'Nidere não habita as trevas: habita a fresta entre elas e o mundo.',
            mechanics: [
                { ...aura('🌑 ENTRE-LUGAR', { foeFlags: ['noSwitch'] }), desc: 'Enquanto ele está em campo, você não consegue trocar de lutador.' },
                { ...phase(0.66, '🕳️ REDOMA RACHADA', { atkBonus: 2, evaBonus: 5 }), desc: 'Abaixo de 66%: +2 ATK e +5 esquiva.' }
            ]
        },
        10: {
            npcId: 'npc_sb_grande_inquisidor', herald: 'Cthullu', title: 'Inquisidor do Segundo Perdido',
            phases: [0.68, 0.32], hpScale: 1.7, atkScale: 1.05, aiLevel: 2,
            line: 'O inquisidor condena pecados que ainda não foram cometidos.',
            mechanics: [
                { ...phase(0.68, '🔥 HEREGE DO FUTURO', { atkBonus: 3, critBonus: 5 }), desc: 'Abaixo de 68%: +3 ATK e +5 crítico.' },
                { ...pulse(22, '⏳ SEGUNDO ROUBADO', [lock(2), steal(10)], { desc: 'A cada 22s trava sua energia por 2s e rouba 10.' }) },
                { ...weakness(['Agua'], 1.35), desc: 'Leva 35% mais dano de água.' }
            ]
        },
        15: {
            npcId: 'npc_sb_lider_oposicao', herald: 'Cthullu', title: 'Líder da Oposição Fora do Tempo',
            phases: [0.66, 0.3], hpScale: 1.8, atkScale: 1.06, aiLevel: 3,
            line: 'A oposição já ganhou a discussão que ainda não começou.',
            mechanics: [
                { ...phase(0.66, '⚖️ EQUILÍBRIO PARTIDO', { atkBonus: 4, mult: { dealt: 1.1 } }), desc: 'Abaixo de 66%: +4 ATK e +10% de dano.' },
                { ...critReact('💢 ECO DA DISCUSSÃO', { reflect: 0.2, cooldown: 6 }), desc: 'Reflete 20% do crítico recebido.' },
                { ...pulse(25, '🕳️ LIMBO RESPIRA', [curse(5), vuln(3)], { desc: 'A cada 25s amaldiçoa e abre uma brecha por 3s.' }) }
            ]
        },
        20: {
            npcId: 'npc_sb_mestre_umbra', herald: 'Cthullu', title: 'Mestre de Umbra, a Máscara',
            phases: [0.7, 0.4, 0.15], hpScale: 2.2, atkScale: 1.09, aiLevel: 3,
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
            phases: [0.66, 0.3], hpScale: 1.6, atkScale: 1.05, aiLevel: 2,
            line: 'Tellus nunca teve um arauto — apenas gente comum que não sabia a própria força.',
            mechanics: [
                { ...phase(0.66, '💢 FÚRIA COMUM', { atkBonus: 2, critBonus: 4 }), desc: 'Abaixo de 66%: +2 ATK e +4 crítico.' },
                { ...pulse(22, '🔥 GEMIDO DE MANA', [stat('atk', 4, 6)], { desc: 'A cada 22s ganha +4 ATK por 6s.' }) }
            ]
        },
        10: {
            npcId: 'npc_tl_urso_rei', title: 'Urso Rei do Deserto',
            phases: [0.68, 0.32], hpScale: 1.7, atkScale: 1.05, aiLevel: 2,
            line: 'O deserto tem dono, e ele não aceita revisão.',
            mechanics: [
                { ...armor(20), desc: 'A pele espessa reduz 20% do dano recebido.' },
                { ...phase(0.68, '🐾 PATADA DE AREIA', { atkBonus: 3 }), desc: 'Abaixo de 68%: +3 ATK.' },
                { ...enrage(40, '🌪️ FOME DO DESERTO', { atk: 1, everyS: 10, max: 5 }), desc: 'Depois de 40s o ATK sobe aos poucos.' }
            ]
        },
        15: {
            npcId: 'npc_tl_mestre_saqueador', title: 'Mestre dos Saqueadores',
            phases: [0.66, 0.3], hpScale: 1.8, atkScale: 1.06, aiLevel: 3,
            line: 'Ele purifica o que sobrou da cerimônia — inclusive o tempo.',
            mechanics: [
                { ...pulse(20, '✨ PURIFICAÇÃO RELÂMPAGO', [dispelFoe(), cleanseSelf()], { desc: 'A cada 20s dissipa os buffs do inimigo e limpa seus próprios debuffs.' }) },
                { ...phase(0.66, '🗡️ BANDO REUNIDO', { atkBonus: 4, evaBonus: 6 }), desc: 'Abaixo de 66%: +4 ATK e +6 esquiva.' },
                { ...critReact('💢 RETALHO', { reflect: 0.15, cooldown: 5 }), desc: 'Reflete 15% do crítico recebido.' }
            ]
        },
        20: {
            npcId: 'npc_tl_lalatina_dustford', title: 'Lalatina Dustford, a Cavaleira Mágica',
            phases: [0.7, 0.4, 0.15], hpScale: 2.0, atkScale: 1.06, aiLevel: 3,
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
            phases: [0.66, 0.3], hpScale: 1.6, atkScale: 1.05, aiLevel: 2,
            line: 'Belzebu escreve o final do inquérito antes da primeira pista.',
            mechanics: [
                { ...phase(0.66, '🪶 PISTA FALSA', { atkBonus: 2, evaBonus: 5 }), desc: 'Abaixo de 66%: +2 ATK e +5 esquiva.' },
                { ...pulse(20, '📁 DOSSIÊ FORJADO', [curse(4)], { desc: 'A cada 20s amaldiçoa sua regeneração.' }) }
            ]
        },
        10: {
            npcId: 'npc_cd_matador_aluguel', herald: 'Belzebu', title: 'Matador de Aluguel do Amanhã',
            phases: [0.68, 0.32], hpScale: 1.7, atkScale: 1.05, aiLevel: 2,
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
            phases: [0.66, 0.28], hpScale: 1.9, atkScale: 1.08, aiLevel: 3,
            line: 'A rede inteira trabalha em silêncio para que o relatório nunca mude.',
            mechanics: [
                { ...aura('📡 VIGILÂNCIA TOTAL', { foeFlags: ['noBuffs'] }), desc: 'Enquanto ele está em campo, você não recebe buffs.' },
                { ...phase(0.66, '🪶 CORRUPÇÃO SISTÊMICA', { atkBonus: 4, mult: { dealt: 1.1 } }), desc: 'Abaixo de 66%: +4 ATK e +10% de dano.' },
                { ...pulse(24, '📁 RELATÓRIO REESCRITO', [steal(12), vuln(3)], { desc: 'A cada 24s rouba energia e abre uma brecha.' }) }
            ]
        },
        20: {
            npcId: 'npc_cd_condor', herald: 'Belzebu', title: 'O Condor, a Máscara',
            phases: [0.7, 0.4, 0.15], hpScale: 2.1, atkScale: 1.10, aiLevel: 3,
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
// Personagens jogáveis que podem aparecer no Pacto da Máscara do Asmodeus.
// NPC, chefe e ficha "somente forma" ficam de fora: são destinos de transformação, não lutadores comuns.
export const mirrorPool = (catalog = []) => (Array.isArray(catalog) ? catalog : [])
    .filter(c => c && c.id && c.name && !c.npc && !c.boss && c.tier !== 'boss' && !c.formOnly
        && Array.isArray(c.skills) && c.skills.length > 0)
    .map(c => ({
        id: c.id, name: c.name, image: c.image, icon: c.icon, rarity: c.rarity,
        role: c.role, types: c.types, hp: c.maxHp ?? c.hp, maxHp: c.maxHp ?? c.hp,
        atk: c.atk, crit: c.crit, eva: c.eva, skills: c.skills, mechanics: c.mechanics
    }));

export const TRUE_FORMS = {
    azaroth: {
        id: 'true_behemoth', name: 'Behemoth', icon: '🜏', npc: true, boss: true, tier: 'boss',
        world: 'azaroth', bg: 'world-azaroth', rarity: 'legendary', level: 1,
        role: 'Mistico', types: ['Trevas', 'Luz'],
        image: 'img/bosses/true_behemoth.png',
        desc: 'Uma criatura titânica: pele de ferro, força descomunal e duas naturezas em conflito.',
        lore: 'Behemoth não quer o trono: quer que nenhuma coroa tenha começo nem fim.',
        phases: [0.5], hp: 420, maxHp: 420, atk: 17, crit: 6, eva: 8,
        mechanics: [
            { ...armor(18), desc: 'Pele titânica: reduz 18% de todo o dano recebido. Sem escudo, é uma parede.' },
            { ...charge({
                every: 24, first: 12, windup: 3, atkPercent: 150, vulnMult: 2.5, vulnS: 6,
                banner: '💥 CABEÇADA TITÂNICA', sub: 'ele recua para o golpe — use intangível ou escudo!',
                dodgeBanner: '💥 ELE BATE A CABEÇA!',
                desc: 'A cada 24s avisa e carrega por 3s um golpe de 150% do ATK. Se você evitar com intangível ou escudo, ele bate a cabeça e leva 2,5x de dano por 6s.'
            }) },
            { ...pulse(16, '😇 TOQUE DA LUZ', [hasteSelf(6), healSelf(10), dispelFoe()], {
                stopBelow: 0.5,
                desc: 'Na fase Luz (acima de 50%): dá pressa, cura 10 e DISSIPA seus buffs a cada 16s — inclusive o intangível! Cuidado com a cabeçada em seguida.'
            }) },
            { ...phase(0.5, '😈 LADO TREVAS', { atkBonus: 3, critBonus: 4, immune: ['stunned'] }),
                desc: 'Ao cair abaixo de 50%: +3 ATK, +4 crítico e imunidade a atordoamento.' },
            { ...pulse(16, '🌑 JUÍZO DAS TREVAS', [lifeDrain(25, 40), curse(4)], {
                stopAbove: 0.5,
                desc: 'Na fase Trevas (abaixo de 50%): drena vida em área e amaldiçoa sua regeneração a cada 16s.'
            }) },
            { ...starve(0.5), desc: 'O titã é lento: sua energia regenera na metade do ritmo, então os golpes demoram a chegar.' }
        ],
        // O titã é lento: golpes caros espaçam os ataques em vez de repetir o barato a cada poucos segundos.
        skills: [
            skill('Toque da Luz', 55, 'dmg', 0.7, 1, [healSelf(10)]),
            skill('Dreno de Vida', 70, 'dmg', 0.75, 1, [{ type: 'drain', target: 'enemy', atkPercent: 25, percent: 50 }]),
            skill('Juízo das Trevas', 90, 'dmg', 1, 1, [vuln(4), curse(4)], { channel: true, channelMult: 3, aoe: true })
        ]
    },

    silversword: {
        id: 'true_asmotheus', name: 'Asmotheus', icon: '👑', npc: true, boss: true, tier: 'boss',
        world: 'silversword', bg: 'world-silversword', rarity: 'legendary', level: 1,
        role: 'Magico', types: ['Trevas'],
        image: 'img/bosses/true_asmotheus.png',
        desc: 'Um rei que virou monstro por amor: não é material, e matou os sete maridos que a esposa teve depois dele.',
        lore: 'Para amá-la por toda a eternidade ele fez um pacto e perdeu a forma humana — e a material. Matou os sete maridos que ela teve depois da morte dele.',
        phases: [], hp: 240, maxHp: 240, atk: 14, crit: 7, eva: 10,
        mechanics: [
            { ...dampen('Mecânico', 0.4), desc: 'Máquinas não são tão atingidas pela luxúria: causa 60% menos dano a Mecânicos.' },
            { ...roleWeakness(['Fofo'], 1.6), desc: 'Fofos lembram a esposa perdida: leva 60% mais dano deles.' },
            { ...pulse(16, '💀 MALDIÇÃO DO REI', [curse(7), weak(7, 8)], { first: 8,
                desc: 'A cada 16s amaldiçoa sua regeneração e tira 8 de ATK por 7s.' }) },
            { ...pulse(20, '🔥 CHAMAS DO PACTO', [flames(5, 10)], { first: 12,
                desc: 'A cada 20s acende chamas por 5s: quebram escudos e bloqueiam cura.' }) },
            { ...pulse(26, '🩸 LUXÚRIA ETERNA', [curse(6), weak(6, 5), flames(4, 8)], { first: 18,
                desc: 'A cada 26s junta maldição, fraqueza e chamas num só ataque.' }) },
            { ...pulse(24, '👻 FORMA IMATERIAL', [intangible(8)], { first: 8,
                desc: 'Passa 8 em cada 24 segundos INTANGÍVEL: golpes e efeitos passam direto. Use DISPEL nele para arrancar o buff e abrir a janela de dano.' }) },
            { ...mirrorPact({ every: 30, first: 15, duration: 10, hpBonusPercent: 15,
                banner: '🪞 PACTO DA MÁSCARA',
                desc: 'A cada 30s sortea um personagem do catálogo e, por 10s, ou Asmodeus vira uma versão dele com +15% de vida e os despertares dele, ou você vira essa versão. Nunca os dois ao mesmo tempo.' }) }
        ],
        skills: [
            skill('Maldição do Viúvo', 35, 'debuff', 0, 0, [curse(6), weak(6, 6)]),
            skill('Chamas do Pacto', 45, 'dmg', 0.7, 1, [flames(4, 9)]),
            skill('Luxúria Eterna', 65, 'dmg', 0.95, 1, [curse(6), weak(6, 6), flames(4, 10)], { channel: true, channelMult: 3, aoe: true })
        ]
    },

    midgard: {
        id: 'true_mefyst', name: 'Mefyst', icon: '🌀', npc: true, boss: true, tier: 'boss',
        world: 'midgard', bg: 'world-midgard', rarity: 'legendary', level: 1,
        role: 'Mistico', types: ['Trevas'],
        image: 'img/bosses/true_mefyst.png',
        desc: 'Um ser interdimensional cuja fome devora a energia vital de planetas inteiros.',
        lore: 'Em Midgard é adorado como o símbolo da energia sombria. Suas rupturas trazem personagens de outros mundos — corrompidos, com o tipo trocado por Trevas.',
        phases: [], hp: 320, maxHp: 320, atk: 15, crit: 6, eva: 8,
        mechanics: [
            { ...rift({ every: 30, first: 14, drainEvery: 3, drainHp: 2, drainEnergy: 3,
                atkPercent: 30, summonEvery: 4, duration: 12, roster: RIFT_ROSTER,
                banner: '🕳️ RUPTURA: {name}', sub: '{world} · corrompido para Trevas' }),
                desc: 'Drena 2 HP e 3 energia de todos a cada 3s. A cada 30s abre uma ruptura e invoca um personagem aleatório de outro mundo, corrompido para Trevas, que dispara por 12s.' },
            { ...pulse(20, '🩸 FOME DE PLANETAS', [lifeDrain(25, 50), steal(12)], { first: 10,
                desc: 'A cada 20s drena vida em área, cura-se com 50% do dreno e rouba 12 energia.' }) },
            { ...starve(0.4), desc: 'Sua regeneração de energia cai bastante — a fome é dele, não sua.' }
        ],
        skills: [
            skill('Sucção de Energia', 25, 'dmg', 0.65, 1, [steal(10)]),
            skill('Ruptura', 45, 'debuff', 0, 0, [{ type: 'summon', target: 'self', mode: 'volley',
                name: 'Zarg Corrompido', icon: '👹', atkPercent: 25, every: 4, duration: 12,
                corruptedTypes: ['Trevas'], world: 'Azaroth' }]),
            skill('Fome Total', 65, 'dmg', 1, 1, [lifeDrain(25, 50), vuln(4)], { channel: true, channelMult: 3, aoe: true })
        ]
    },

    sabath: {
        id: 'true_cthullu', name: 'Cthullu', icon: '⏳', npc: true, boss: true, tier: 'boss',
        world: 'sabath', bg: 'world-sabath', rarity: 'legendary', level: 1,
        role: 'Magico', types: ['Trevas'],
        image: 'img/bosses/true_cthullu.png',
        desc: 'O Devorador de Segundos. Nidere respira na fresta entre as redomas.',
        lore: 'Cthullu dorme entre as dobras do tempo. Cada segundo que você passa acordado já foi devorado por ele.',
        phases: [0.75, 0.5, 0.25], hp: 310, maxHp: 310, atk: 14, crit: 7, eva: 9,
        mechanics: [
            { ...warmup(0.85, '⏳ ELE DESPERTA', { dealt: 0.35, atk: 3 }), desc: 'Acorda ao perder 15% da vida: antes disso não ataca com força.' },
            { ...starve(0.45), desc: 'Sua energia regenera bem mais devagar.' },
            { ...phase(0.75, '🌀 DILATAÇÃO TEMPORAL', { atkBonus: 2, regenMult: 1.1, immune: ['stunned'] }), desc: 'Abaixo de 75%: +2 ATK, energia um pouco mais rápida, imune a atordoamento.' },
            { ...phase(0.5, '🕳️ FIM DOS TEMPOS', { atkBonus: 3, critBonus: 5, heal: 15 }), desc: 'Abaixo de 50%: +3 ATK, +5 crítico e cura 15.' },
            { ...phase(0.25, '🌑 NIDERE SAI DO LIMBO', { atkBonus: 4, mult: { dealt: 1.05 } }), desc: 'Abaixo de 25%: +4 ATK e +5% de dano.' },
            { ...pulse(32, '⏳ SEGUNDO ROUBADO', [steal(12), lock(2)], { desc: 'A cada 32s trava sua barra e rouba 12 energia.' }) },
            { ...pulse(40, '🌑 INTERVALO DO LIMBO', [curse(6), vuln(4)], { desc: 'A cada 40s amaldiçoa e expõe você por 4s.' }) }
        ],
        skills: [
            skill('Toque do Vazio', 25, 'dmg', 0.6, 1, [lock(2)]),
            skill('Espiral Temporal', 45, 'debuff', 0, 0, [steal(12), stat('eva', -10, 6)]),
            skill('Colapso Temporal', 65, 'dmg', 1, 1, [stun(1.5), vuln(4)], { channel: true, channelMult: 3, aoe: true })
        ]
    },

    condor: {
        id: 'true_belzebu', name: 'Belzebu', icon: '🪶', npc: true, boss: true, tier: 'boss',
        world: 'condor', bg: 'world-condor', rarity: 'legendary', level: 1,
        role: 'Mecanico', types: ['Neutro'],
        image: 'img/bosses/true_belzebu.png',
        desc: 'O Senhor da Corrupção. O Condor era só o nome impresso no relatório.',
        lore: 'Belzebu não esconde o esquema: ele escreve o final antes do inquérito começar.',
        phases: [0.75, 0.5, 0.25], hp: 200, maxHp: 200, atk: 15, crit: 6, eva: 10,
        mechanics: [
            { ...aura('📡 CORRUPÇÃO TOTAL', { foeFlags: ['noBuffs'], foeMult: { regen: 0.7 } }), desc: 'Você não recebe buffs e regenera 30% mais devagar.' },
            { ...phase(0.75, '🪶 PISTA REESCRITA', { atkBonus: 2, evaBonus: 5 }), desc: 'Abaixo de 75%: +2 ATK e +5 esquiva.' },
            { ...phase(0.5, '📁 DOSSIÊ FANTASMA', { atkBonus: 3, critBonus: 4, immune: ['stunned'] }), desc: 'Abaixo de 50%: +3 ATK, +4 crítico, imune a atordoamento.' },
            { ...phase(0.25, '🔥 PROTOCOLO FINAL', { atkBonus: 4, mult: { dealt: 1.05 } }), desc: 'Abaixo de 25%: +4 ATK e +5% de dano.' },
            { ...critReact('💢 DELAÇÃO IMEDIATA', { reflect: 0.15, cooldown: 8, max: 4 }), desc: 'Reflete 15% do crítico recebido (até 4 vezes).' },
            { ...pulse(34, '📄 RELATÓRIO FORJADO', [steal(10), vuln(4)], { desc: 'A cada 34s rouba 10 energia e expõe você por 4s.' }) },
            // Belzebu começa com a menor vida das formas verdadeiras e compensa com desgaste:
            // dreno, ferida, chamas, sangramento, maldição e muito veneno (frente + retaguarda).
            { ...pulse(20, '🩸 CORRUPÇÃO QUE SANGRA', [drainFoe(30, 70), wound(4)], { first: 9,
                desc: 'A cada 20s drena 30% do ATK + 1 (cura 70% do dano) e abre ferida de 4% da vida máxima no time todo.' }) },
            { ...pulse(18, '🔥 PROCESSO INFLAMATÓRIO', [flames(5, 10), bleed(5, 8), curse(6)], { first: 7,
                desc: 'A cada 18s acende chamas por 5s, causa sangramento por 5s e amaldiçoa sua regeneração por 6s.' }) },
            { ...pulse(12, '☠️ VÍRUS DO RELATÓRIO', [poison(3, 6)], { first: 5,
                desc: 'A cada 12s aplica 3 de veneno por 6s na sua frente — a marca do Belzebu.' }) },
            { ...acid({ every: 16, first: 8, damage: 30, toxicDmg: 3, toxicDuration: 6,
                banner: '🧪 VENENO NOS DOCUMENTOS' }), desc: 'A cada 16s envenena quem está atrás (3 por 6s) e causa 30% do ATK.' }
        ],
        skills: [
            skill('Delação', 25, 'debuff', 0, 0, [curse(6), stat('atk', -8, 6)]),
            skill('Vigilância', 45, 'dmg', 0.7, 2, [stun(1)]),
            skill('Protocolo Final', 65, 'dmg', 1, 1, [vuln(4), shieldSelf(5)], { channel: true, channelMult: 3, aoe: true })
        ]
    }
};

export const STORY_BOSS_AI = { herald: 3, trueForm: 4 };

// Uma fase é boss fight? Cap. 1: todo chefe (5/10/15/20). Cap. 2: só a 20, e nunca Tellus.
export const isStoryBossFight = (worldId, n, chapter) =>
    chapter === 1 ? !!ARCO_BOSS_FIGHTS[worldId]?.[Number(n)]
        : !!TRUE_FORMS[worldId] && Number(n) === 20;

const cloneStory = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const storyChapter = (chapter) => (Number(chapter) === 2 ? 2 : 1);

// Identidade estável de cada chefe da História. O Criador salva a versão editada na
// coleção `chefes` com `storyKey` (e id `story_<chave>`); o Modo História procura por
// essa chave antes de cair na ficha estática em código.
export const storyBossKey = (worldId, n, chapter = 1) =>
    isStoryBossFight(worldId, Number(n), storyChapter(chapter))
        ? `${storyChapter(chapter) === 2 ? 'cap2' : 'cap1'}_${worldId}_${Number(n)}`
        : null;

export const storyBossDocId = (key) => `story_${key}`;

const storySlug = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
const storyAutoId = (name) => {
    const base = storySlug(name);
    if (!base) return '';
    return base.startsWith('boss_') ? base : `boss_${base}`;
};

// Ids oficiais do Boss Hunt (json/bosses.json): não podem ser confundidos com cópias
// antigas salvas pelo Criador (ex.: boss_mefyst / boss_cthullu).
const RESERVED_BOSS_IDS = new Set([
    'boss_cthullu', 'boss_ganesha', 'boss_mefyst', 'boss_rei_demonio', 'boss_mandragora', 'boss_aleph'
]);

let STORY_SLOTS = null;
function storySlots() {
    if (STORY_SLOTS) return STORY_SLOTS;
    const byKey = new Map(), byLegacyId = new Map();
    const add = (worldId, n, chapter) => {
        const key = `${chapter === 2 ? 'cap2' : 'cap1'}_${worldId}_${n}`;
        const info = storyBossFightInfo(worldId, n, chapter);
        if (!info) return;
        const legacyId = storyAutoId(info.title);
        const slot = { key, worldId, n, chapter, title: info.title, legacyId };
        byKey.set(key, slot);
        if (legacyId && !RESERVED_BOSS_IDS.has(legacyId)) byLegacyId.set(legacyId, slot);
    };
    for (const worldId of Object.keys(ARCO_BOSS_FIGHTS)) {
        for (const n of Object.keys(ARCO_BOSS_FIGHTS[worldId]).map(Number).sort((a, b) => a - b)) add(worldId, n, 1);
    }
    for (const worldId of Object.keys(TRUE_FORMS)) add(worldId, 20, 2);
    return (STORY_SLOTS = { byKey, byLegacyId });
}

export const storyKeyOfBoss = (boss) => {
    if (!boss) return null;
    const slots = storySlots();
    const explicit = typeof boss.storyKey === 'string' ? boss.storyKey.trim() : '';
    if (explicit && slots.byKey.has(explicit)) return explicit;
    const id = String(boss.id || '');
    if (id.startsWith('story_')) {
        const key = id.slice('story_'.length);
        if (slots.byKey.has(key)) return key;
    }
    return null;
};

export const isStoryBossOverride = (boss) => !!storyKeyOfBoss(boss);

export function storyBossFightInfo(worldId, n, chapter, override = null) {
    const num = Number(n);
    const ch = storyChapter(chapter);
    let base = null;
    if (ch === 1) {
        const a = ARCO_BOSS_FIGHTS[worldId]?.[num];
        base = a ? { ...a, chapter: 1, n: num, kind: 'herald', aiLevel: a.aiLevel ?? STORY_BOSS_AI.herald } : null;
    } else {
        const card = TRUE_FORMS[worldId];
        base = card && num === 20
            ? { npcId: card.id, herald: null, creature: card.name, title: card.name,
                line: card.lore, phases: card.phases, mechanics: card.mechanics, chapter: 2, n: num,
                kind: 'trueForm', aiLevel: STORY_BOSS_AI.trueForm, card }
            : null;
    }
    if (!base || !override) return base;
    const title = override.name || base.title;
    return {
        ...base,
        npcId: override.id || base.npcId,
        title,
        creature: base.kind === 'trueForm' ? title : base.creature,
        line: override.lore || override.desc || base.line,
        phases: cloneStory(override.phases ?? base.phases) || [],
        mechanics: cloneStory(override.mechanics ?? base.mechanics) || [],
        override
    };
}

// Procura a versão salva de um chefe da História na coleção `chefes`.
// Aceita o vínculo explícito (`storyKey`), o id determinístico (`story_<chave>`) e,
// para compatibilidade, o id antigo gerado pelo Criador a partir do nome do chefe.
export function findStoryBossOverride(bosses, worldId, n, chapter = 1) {
    const key = storyBossKey(worldId, n, chapter);
    if (!key) return null;
    const list = Array.isArray(bosses) ? bosses : [];
    const docId = storyBossDocId(key);
    let found = list.find(b => storyKeyOfBoss(b) === key);
    if (found) return found;
    found = list.find(b => b?.id === docId);
    if (found) return found;
    const slot = storySlots().byKey.get(key);
    if (slot?.legacyId && storySlots().byLegacyId.get(slot.legacyId) === slot) {
        found = list.find(b => b?.id === slot.legacyId && (!b.storyKey || b.storyKey === key));
        if (found) return found;
    }
    return null;
}

export function buildStoryBossOverrides(bosses = []) {
    const slots = storySlots();
    const ranked = new Map();   // key -> { boss, priority }
    const put = (key, boss, priority) => {
        const prev = ranked.get(key);
        if (!prev || priority >= prev.priority) ranked.set(key, { boss, priority });
    };
    for (const boss of (Array.isArray(bosses) ? bosses : [])) {
        if (!boss) continue;
        const explicit = typeof boss.storyKey === 'string' ? boss.storyKey.trim() : '';
        const keyFromId = String(boss.id || '').startsWith('story_')
            ? String(boss.id).slice('story_'.length) : '';
        if (explicit && slots.byKey.has(explicit)) put(explicit, boss, 3);
        else if (keyFromId && slots.byKey.has(keyFromId)) put(keyFromId, boss, 2);
        else {
            const slot = slots.byLegacyId.get(String(boss.id || ''));
            if (slot) put(slot.key, boss, 1);
        }
    }
    return new Map([...ranked].map(([key, v]) => [key, v.boss]));
}

function normalizeStoryOverride(override, info, worldId) {
    const card = cloneStory(override);
    delete card.storyKey;
    const mechanics = Array.isArray(card.mechanics) ? card.mechanics : cloneStory(info.mechanics) || [];
    const phases = Array.isArray(card.phases) ? card.phases : cloneStory(info.phases) || [];
    const hp = card.hp ?? card.maxHp;
    const maxHp = card.maxHp ?? card.hp;
    return {
        ...card,
        id: card.id || info.npcId,
        name: card.name || info.title,
        npc: true, boss: true,
        tier: card.tier || 'boss',
        world: card.world || worldId,
        bg: card.bg || `world-${card.world || worldId}`,
        rarity: card.rarity || 'legendary',
        icon: card.icon || '👹',
        desc: card.desc || info.line,
        lore: card.lore || info.line,
        phases,
        mechanics,
        hp, maxHp, atk: card.atk,
        skills: Array.isArray(card.skills) && card.skills.length
            ? card.skills : [skill('Golpe do Chefe', 20, 'dmg', 0.8, 1)]
    };
}

// Devolve uma ficha no formato de json/bosses.json, pronta para bossMatch().
// `catalog` é o catálogo do banco (onde estão os NPCs do Cap. 1).
// `override` é a ficha salva no Criador de Chefes para este chefe, quando houver.
export function storyBossCard({ worldId, n, chapter, catalog = [], override = null }) {
    const saved = override || findStoryBossOverride(catalog, worldId, n, chapter);
    const info = storyBossFightInfo(worldId, n, chapter, saved);
    if (!info) return null;
    if (saved) {
        const card = normalizeStoryOverride(saved, info, worldId);
        for (const m of card.mechanics) if (m.type === 'mirrorPact') m.intoPool = mirrorPool(catalog);
        return card;
    }
    // Cópia profunda: escalar/alterar a carta da luta não pode modificar o catálogo em código.
    if (info.kind === 'trueForm') {
        const mechanics = JSON.parse(JSON.stringify(info.card.mechanics));
        for (const m of mechanics) if (m.type === 'mirrorPact') m.intoPool = mirrorPool(catalog);
        return { ...info.card, mechanics };
    }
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

// Lista todos os chefes do Modo História (Cap. 1 e Cap. 2) como fichas prontas para o
// Criador de Chefes puxar para edição/importação. `catalog` precisa trazer os NPCs do Cap. 1
// (e, de preferência, os personagens jogáveis para o pool do mirrorPact).
// `overrides` pode ser a coleção de chefes cadastrados; quando há uma versão salva,
// a lista do Criador já mostra essa versão.
export function listStoryBosses(catalog = [], overrides = []) {
    const out = [];
    const withOverride = (worldId, n, chapter, extra) => {
        const info = storyBossFightInfo(worldId, n, chapter);
        if (!info) return;
        const saved = findStoryBossOverride(overrides, worldId, n, chapter);
        const card = storyBossCard({ worldId, n, chapter, catalog, override: saved });
        if (!card) return;
        out.push({
            ...extra,
            worldId, chapter, n,
            title: saved?.name || info.title,
            card: saved ? { ...card, id: saved.id || card.id } : card,
            overridden: !!saved,
            overrideId: saved?.id || null
        });
    };
    for (const worldId of Object.keys(ARCO_BOSS_FIGHTS)) {
        const stages = Object.keys(ARCO_BOSS_FIGHTS[worldId]).map(Number).sort((a, b) => a - b);
        for (const n of stages) {
            const info = storyBossFightInfo(worldId, n, 1);
            withOverride(worldId, n, 1, {
                key: `cap1_${worldId}_${n}`, kind: 'herald', herald: info?.herald || null
            });
        }
    }
    for (const worldId of Object.keys(TRUE_FORMS)) {
        withOverride(worldId, 20, 2, {
            key: `cap2_${worldId}_20`, kind: 'trueForm', herald: null
        });
    }
    return out;
}
