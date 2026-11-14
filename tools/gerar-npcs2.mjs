// tools/gerar-npcs.mjs — FONTE EDITÁVEL dos NPCs. Gera json/npcs.json.
//   node tools/gerar-npcs.mjs
// Edite as fichas aqui embaixo (uma linha por habilidade) e rode de novo. O script:
//   1. valida cada habilidade (efeito conhecido, alvo certo, carga/roxa só em skill de dano...)
//   2. se o motor estiver na pasta (js/engine), normaliza todos os efeitos com o normalize() de verdade
//      e joga uma partida IA x IA por NPC para ver se alguma trava
//   3. escreve json/npcs.json e mostra um resumo do que foi usado
import fs from 'node:fs';

// ======================= EFEITOS =======================
const st = (stat, value, duration, target) => ({ type: 'stat', stat, value, target, duration });
const E = {
    heal:    (value) => ({ type: 'heal', target: 'self', value }),
    team:    (value) => ({ type: 'heal_team', target: 'self', value }),
    en:      (value) => ({ type: 'energy', target: 'self', value }),
    drainEn: (v) => ({ type: 'energy', target: 'enemy', value: -v }),
    atk:     (v, d) => st('atk', v, d, 'self'),
    crit:    (v, d) => st('crit', v, d, 'self'),
    eva:     (v, d) => st('eva', v, d, 'self'),
    crit2:   (d) => st('crit', 100, d, 'self'),                 // "crítico garantido" por d segundos
    atkDn:   (v, d) => st('atk', -v, d, 'enemy'),
    critDn:  (v, d) => st('crit', -v, d, 'enemy'),
    evaDn:   (v, d) => st('eva', -v, d, 'enemy'),
    weak:    (value, duration) => ({ type: 'weak', target: 'enemy', value, duration }),
    stun:    (duration) => ({ type: 'stun', target: 'enemy', duration }),
    curse:   (duration) => ({ type: 'curse', target: 'enemy', duration }),
    vuln:    (duration) => ({ type: 'vulnerable', target: 'enemy', duration }),
    nobuffs: (duration) => ({ type: 'nobuffs', target: 'enemy', duration }),
    noswitch:(duration) => ({ type: 'noswitch', target: 'enemy', duration }),
    haste:   (duration) => ({ type: 'haste', target: 'self', duration }),
    shield:  (duration) => ({ type: 'shield', target: 'self', duration }),
    guard:   (duration, keep) => ({ type: 'guard', target: 'self', duration, ...(keep ? { value: keep } : {}) }),
    counter: (value, duration) => ({ type: 'counter', target: 'self', value, duration }),
    dispel:  () => ({ type: 'dispel', target: 'enemy' }),
    cleanse: () => ({ type: 'cleanse', target: 'self' }),
    toxic:   (duration, value) => ({ type: 'toxic', target: 'enemy', duration, ...(value ? { value } : {}) }),   // sem value = 20% do dano causado
    shock:   (duration, every, lock, damage) => ({ type: 'shock', target: 'enemy', duration, every, lock, damage }),
    direct:  (atkPercent, source) => ({ type: 'damage', target: 'enemy', atkPercent, source }),               // dano direto: não esquiva
    drain:   (atkPercent, percent) => ({ type: 'drain', target: 'enemy', atkPercent, percent }),              // dano direto + cura
    leech:   (percent) => ({ type: 'lifesteal', target: 'self', percent, floor1: true }),                     // só em skill de dano
    box:     (count) => ({ type: 'box', target: 'self', count }),
    summon:  (mode, name, icon, atkPercent, duration, attacks) =>
        ({ type: 'summon', target: 'self', mode, name, icon, atkPercent, duration, ...(attacks ? { attacks } : {}) }),
    half:    () => ({ type: 'freeze_half', target: 'enemy' }),
    total:   () => ({ type: 'freeze_total', target: 'enemy' })
};
const { heal, team, en, drainEn, atk, crit, eva, crit2, atkDn, critDn, evaDn, weak, stun, curse, vuln, nobuffs, noswitch,
    haste, shield, guard, counter, dispel, cleanse, toxic, shock, direct, drain, leech, box, summon, half, total } = E;

// ======================= HABILIDADES =======================
// D(nome, custo, mult, golpes, {opções}, [efeitos])   dano     opções: cb (bônus crítico), cm (mult. de crítico),
// B(nome, custo, [efeitos])                           buff              aoe, channel (roxa: n = velocidade), charge (n cargas),
// X(nome, custo, [efeitos])                           debuff            recoil (% do dano causado volta pra ele)
// H(nome, custo, [efeitos])                           cura
const make = (name, cost, type, mult, hits, o, effects) => {
    const s = { name, cost, type, mult, hits, critBonus: o.cb || 0, critMult: o.cm || 1, effects };
    if (o.aoe) s.aoe = true;
    if (o.channel) { s.channel = true; s.channelMult = o.channel === true ? 3 : o.channel; }
    if (o.charge) s.chargeRequired = o.charge;
    if (o.recoil) s.recoil = o.recoil;
    return s;
};
const D = (name, cost, mult, hits, o = {}, fx = []) => (Array.isArray(o) ? make(name, cost, 'dmg', mult, hits, {}, o) : make(name, cost, 'dmg', mult, hits, o, fx));
const B = (name, cost, fx) => make(name, cost, 'buff', 0, 0, {}, fx);
const X = (name, cost, fx) => make(name, cost, 'debuff', 0, 0, {}, fx);
const H = (name, cost, fx) => make(name, cost, 'heal', 0, 0, {}, fx);

// ======================= NPCs =======================
const WORLDS = {
    az: { id: 'azaroth',     arcs: ['Estradas de Azaroth', 'Acampamentos Orks', 'Fortaleza de Valmont', 'Trono do Rei Demônio'] },
    sv: { id: 'silversword', arcs: ['Vilas Oprimidas', 'Guardas da Oligarquia', 'Distrito dos Nobres', 'Salão dos Oligarcas'] },
    mg: { id: 'mitgard',     arcs: ['Fiordes Gelados', 'Clãs Vikings', 'Templo dos Samurais', 'Coração Corrompido'] },
    sb: { id: 'sabath',      arcs: ['Redomas de Sabath', 'A Inquisição', 'A Oposição', 'Umbra'] },
    tl: { id: 'tellus',      arcs: ['Vilarejos de Tellus', 'Academia de Magia', 'Cavaleiros Mágicos', 'Torre dos Grimórios'] },
    cd: { id: 'condor',      arcs: ['Ruas da Cidade', 'Facção do Tráfico', 'Esquema na Polícia', 'Sombra do Condor'] }
};
const PNG = new Set(['npc_az_goblin_batedor', 'npc_az_zarg']);   // as outras imagens são .svg
const NPCS = [];
// add(mundo, arco 0-3, 'mob'|'boss', chave, nome, função, elemento, [vida, ataque, crítico, esquiva], [3 skills])
const add = (w, arcIdx, tier, key, name, role, elem, [hp, at, cr, ev], skills) => {
    const W = WORLDS[w], id = `npc_${w}_${key}`;
    NPCS.push({
        id, name, npc: true, world: W.id, arc: W.arcs[arcIdx], tier,
        rarity: tier === 'boss' ? 'epic' : arcIdx < 2 ? 'normal' : 'rare', level: 1, role, types: [elem],
        image: `img/npcs/${id}.${PNG.has(id) ? 'png' : 'svg'}`,
        hp, maxHp: hp, atk: at, crit: cr, eva: ev, skills
    });
};
const AZ = (...a) => add('az', ...a), SV = (...a) => add('sv', ...a), MG = (...a) => add('mg', ...a),
      SB = (...a) => add('sb', ...a), TL = (...a) => add('tl', ...a), CD = (...a) => add('cd', ...a);

// ---------------------------------------------------------------- AZAROTH
AZ(0, 'mob', 'goblin_batedor', 'Goblin Batedor', 'Selvagem', 'Terra', [18, 10, 13, 11], [
    D('Adaga Enferrujada', 20, 0.4, 1, { cb: 10 }, [toxic(3)]),
    B('Passo Sombrio', 25, [eva(15, 4), crit(15, 4)]),
    D('Facada nas Costas', 55, 1.0, 1, { cb: 25 })
]);
AZ(0, 'mob', 'goblin_arqueiro', 'Goblin Arqueiro', 'Selvagem', 'Planta', [20, 10, 9, 9], [
    D('Flecha Farpada', 20, 0.3, 2, { cb: 5 }),
    X('Mira nos Joelhos', 35, [evaDn(20, 5)]),
    D('Chuva de Flechas', 60, 0.55, 3, { aoe: true, channel: 4 })
]);
AZ(0, 'mob', 'bandido', 'Bandido de Estrada', 'Lutador', 'Neutro', [34, 8, 1, 1], [
    D('Machadada', 20, 0.5, 1),
    B('Guarda Improvisada', 30, [guard(4)]),
    D('Roubo de Carteira', 35, 0.5, 1, [drainEn(20)])
]);
AZ(0, 'boss', 'zarg', 'Zarg, Rei Goblin', 'Selvagem', 'Terra', [50, 10, 5, 3], [
    B('Grito de Guerra Goblin', 35, [atk(4, 6), haste(6)]),
    D('Saque Selvagem', 45, 0.6, 2, { cb: 5 }, [box(1)]),
    D('Horda Goblin', 80, 0.4, 2, { aoe: true }, [summon('assist', 'Goblin da Horda', '👺', 50, 15)])
]);

AZ(1, 'mob', 'ork_guerreiro', 'Ork Guerreiro', 'Lutador', 'Fogo', [36, 9, 1, 1], [
    D('Clava Ork', 20, 0.5, 1),
    X('Rugido Intimidador', 35, [weak(6, 5)]),
    D('Esmagar Crânio', 70, 1.2, 1, { cb: 5 }, [stun(2)])
]);
AZ(1, 'mob', 'ork_xama', 'Ork Xamã', 'Magico', 'Terra', [24, 9, 3, 5], [
    D('Raio Tribal', 25, 0.4, 1, [toxic(3)]),
    X('Praga dos Ancestrais', 40, [curse(5), atkDn(4, 5)]),
    H('Totem de Cura', 50, [team(8), cleanse()])
]);
AZ(1, 'mob', 'ork_berserker', 'Ork Berserker', 'Lutador', 'Fogo', [28, 10, 7, 3], [
    D('Machado Duplo', 20, 0.5, 1),
    B('Sede de Sangue', 30, [haste(8), atk(3, 4)]),
    D('Fúria Cega', 55, 0.45, 3, { recoil: 25 })
]);

AZ(2, 'mob', 'valmont_soldado', 'Soldado de Valmont', 'Lutador', 'Luz', [46, 9, 1, 1], [
    D('Lança de Valmont', 25, 0.5, 1),
    B('Escudo de Valmont', 35, [shield(6)]),
    D('Investida em Formação', 65, 0.9, 1, [vuln(3)])
]);
AZ(2, 'mob', 'valmont_arqueiro', 'Arqueiro de Valmont', 'Heroi', 'Vento', [24, 11, 9, 9], [
    D('Virote Real', 20, 0.3, 2, { cb: 5 }),
    B('Olho de Águia', 30, [crit(20, 5), atk(2, 5)]),
    D('Disparo de Balista', 35, 2.2, 1, { charge: 2, cb: 10 })
]);
AZ(2, 'mob', 'valmont_clerigo', 'Clérigo de Valmont', 'Magico', 'Luz', [34, 10, 3, 3], [
    D('Martelo Sagrado', 20, 0.4, 1),
    H('Bênção de Valmont', 45, [team(8), cleanse()]),
    D('Castigo Divino', 70, 1.8, 1, { channel: 3 }, [dispel(), vuln(3)])
]);
AZ(2, 'boss', 'cavaleiro_valmont', 'Cavaleiro de Valmont', 'Heroi', 'Luz', [70, 15, 5, 3], [
    B('Juramento de Valmont', 40, [shield(6), atk(5, 6)]),
    D('Lâmina Consagrada', 50, 0.6, 2, { cb: 5 }, [leech(50)]),
    D('Carga Sagrada', 90, 0.5, 3, { aoe: true, channel: 4 }, [stun(2), vuln(4)])
]);

AZ(3, 'mob', 'sombra_rastejante', 'Sombra Rastejante', 'Selvagem', 'Trevas', [22, 12, 13, 11], [
    D('Garra Sombria', 20, 0.4, 1, { cb: 10 }),
    B('Fundir-se à Escuridão', 30, [eva(20, 4), crit2(4)]),
    D('Golpe das Trevas', 55, 1.0, 1, { cb: 20 }, [leech(40)])
]);
AZ(3, 'mob', 'cultista_trevas', 'Cultista das Trevas', 'Magico', 'Trevas', [30, 12, 3, 5], [
    D('Ritual Sombrio', 25, 0.4, 1, [toxic(4)]),
    X('Pacto Maldito', 40, [curse(5), vuln(4)]),
    D('Sacrifício Profano', 50, 1.6, 1, { recoil: 40 })
]);
AZ(3, 'mob', 'besta_sombria', 'Besta Sombria', 'Selvagem', 'Trevas', [38, 11, 7, 3], [
    D('Mordida das Trevas', 20, 0.5, 1, [leech(30)]),
    B('Uivo Sombrio', 30, [haste(8), atk(3, 6)]),
    D('Dilacerar', 65, 0.4, 4, { cb: 10 }, [weak(5, 5)])
]);
AZ(3, 'boss', 'rei_demonio', 'Rei Demônio', 'Magico', 'Trevas', [74, 19, 9, 7], [
    B('Legião de Imps', 35, [summon('retaliate', 'Imp Infernal', '👿', 60, 15, 3)]),
    D('Chama Infernal', 55, 0.9, 1, [stun(2), curse(4)]),
    D('Eclipse do Rei Demônio', 100, 0.6, 3, { aoe: true, channel: 4 }, [vuln(4), nobuffs(5)])
]);

// ---------------------------------------------------------------- SILVERSWORD
SV(0, 'mob', 'cobrador', 'Cobrador de Impostos', 'Lutador', 'Neutro', [34, 8, 1, 1], [
    D('Cajado de Cobrança', 20, 0.5, 1),
    D('Taxa Abusiva', 35, 0.4, 1, [drainEn(25), en(10)]),
    X('Dívida Impagável', 45, [curse(5), evaDn(10, 5)])
]);
SV(0, 'mob', 'capanga', 'Capanga Contratado', 'Lutador', 'Neutro', [26, 10, 9, 5], [
    D('Faca Curta', 20, 0.4, 1, { cb: 10 }),
    B('Postura de Briga', 35, [counter(15, 3)]),
    D('Pancada Dupla', 55, 0.5, 2, { cb: 5 }, [stun(1)])
]);
SV(0, 'mob', 'delator', 'Delator da Coroa', 'Fofo', 'Vento', [20, 9, 9, 9], [
    D('Besta Leve', 20, 0.3, 2, { cb: 5 }),
    X('Denúncia Falsa', 35, [noswitch(6), evaDn(10, 5)]),
    B('Chamar a Guarda', 50, [summon('assist', 'Guarda Convocado', '💂', 45, 12)])
]);
SV(0, 'boss', 'cacador_rebeldes', 'Caçador de Rebeldes', 'Selvagem', 'Vento', [46, 11, 13, 13], [
    X('Armadilha de Ferro', 35, [noswitch(8), evaDn(20, 6)]),
    D('Flecha Envenenada', 50, 0.7, 2, { cb: 15 }, [toxic(5)]),
    D('Tiro Certeiro', 75, 2.0, 1, { channel: 3, cb: 20 }, [vuln(4)])
]);

SV(1, 'mob', 'guarda', 'Guarda da Oligarquia', 'Lutador', 'Neutro', [42, 8, 1, 1], [
    D('Espada Longa', 25, 0.5, 1),
    B('Postura Defensiva', 35, [counter(10, 3)]),
    D('Pancada de Escudo', 55, 0.7, 1, [stun(2)])
]);
SV(1, 'mob', 'besteiro', 'Besteiro Real', 'Selvagem', 'Vento', [22, 10, 9, 7], [
    D('Virote de Aço', 20, 0.3, 2, { cb: 5 }),
    D('Besta Pesada', 35, 2.2, 1, { charge: 2 }),
    X('Virote Paralisante', 45, [direct(35, '🏹 Virote Paralisante'), stun(2)])
]);
SV(1, 'mob', 'sargento', 'Sargento de Ferro', 'Mecanico', 'Terra', [38, 9, 3, 1], [
    D('Maça de Ferro', 20, 0.5, 1),
    B('Ordem de Avançar', 30, [atk(4, 5), haste(5)]),
    D('Golpe de Comando', 60, 0.8, 1, [dispel(), weak(6, 5)])
]);
SV(1, 'boss', 'capitao_guarda', 'Capitão da Guarda', 'Lutador', 'Terra', [68, 12, 3, 1], [
    B('Formação Fechada', 40, [guard(6), heal(10), atk(4, 6)]),
    D('Varredura da Guarda', 35, 1.4, 1, { aoe: true, charge: 3 }, [stun(2)]),
    D('Muralha de Aço', 80, 1.0, 2, [noswitch(8), vuln(4), weak(8, 5)])
]);

SV(2, 'mob', 'nobre_duelista', 'Nobre Duelista', 'Lutador', 'Luz', [24, 12, 13, 11], [
    D('Florete Dourado', 20, 0.4, 1, { cb: 10 }),
    B('Postura de Riposta', 30, [counter(20, 3), eva(10, 3)]),
    D('Estocada Fatal', 60, 1.1, 1, { cb: 30, cm: 1.5 }, [vuln(3)])
]);
SV(2, 'mob', 'mago_corte', 'Mago da Corte', 'Magico', 'Fogo', [28, 12, 3, 3], [
    D('Chama Ornamental', 20, 0.45, 1),
    D('Bola de Fogo da Corte', 40, 1.5, 1, { aoe: true, charge: 3 }),
    H('Cura Real', 40, [heal(10), cleanse()])
]);
SV(2, 'mob', 'guarda_costas', 'Guarda-costas Nobre', 'Heroi', 'Terra', [48, 10, 1, 1], [
    D('Alabarda Cerimonial', 25, 0.5, 1),
    B('Interposição', 35, [guard(5, 0.4)]),
    D('Agarrão Real', 50, 0.6, 1, [noswitch(8), stun(2)])
]);
SV(2, 'boss', 'executor_coroa', 'Executor da Coroa', 'Lutador', 'Trevas', [72, 15, 5, 3], [
    X('Sentença Real', 40, [vuln(6), nobuffs(6)]),
    D('Lâmina do Carrasco', 55, 0.6, 2, { cb: 10 }, [leech(35)]),
    D('Execução Pública', 80, 1.8, 1, { channel: 3, cb: 20 }, [stun(2)])
]);

SV(3, 'mob', 'oligarca_arcano', 'Oligarca Arcano', 'Magico', 'Luz', [34, 12, 3, 5], [
    D('Cetro de Ouro', 20, 0.4, 1),
    X('Suborno Arcano', 45, [dispel(), nobuffs(6)]),
    H('Bênção da Fortuna', 55, [team(10), shield(5)])
]);
SV(3, 'mob', 'elite_coroa', 'Elite da Coroa', 'Heroi', 'Luz', [34, 12, 7, 5], [
    D('Espada de Honra', 20, 0.5, 1),
    B('Disciplina de Elite', 30, [haste(8), crit(15, 6)]),
    D('Golpe da Coroa', 70, 0.35, 5, { cb: 10 })
]);
SV(3, 'mob', 'carrasco', 'Carrasco Mascarado', 'Lutador', 'Trevas', [42, 11, 1, 1], [
    D('Machado do Carrasco', 20, 0.5, 1),
    X('Corrente do Carrasco', 40, [noswitch(8), curse(5)]),
    D('Guilhotina', 40, 2.4, 1, { charge: 2 }, [stun(1)])
]);
SV(3, 'boss', 'conselho', 'Conselho Oligarca', 'Magico', 'Neutro', [74, 19, 9, 7], [
    X('Voto Unânime', 40, [curse(5), nobuffs(6), atkDn(5, 6)]),
    B('Guarda do Conselho', 55, [summon('assist', 'Guarda de Elite', '💂', 60, 15), shield(5)]),
    D('Ordem Final do Conselho', 100, 0.5, 4, { aoe: true, channel: 4 }, [vuln(4), dispel()])
]);

// ---------------------------------------------------------------- MITGARD
MG(0, 'mob', 'pescador', 'Pescador Guerreiro', 'Lutador', 'Agua', [34, 8, 1, 1], [
    D('Arpão', 20, 0.5, 1),
    D('Rede de Pesca', 35, 0.3, 1, [noswitch(6), evaDn(15, 5)]),
    D('Maré Gélida', 60, 0.9, 1, [half()])
]);
MG(0, 'mob', 'arqueiro_fiorde', 'Arqueiro dos Fiordes', 'Selvagem', 'Vento', [20, 10, 9, 9], [
    D('Flecha de Gelo', 20, 0.3, 2, { cb: 5 }),
    X('Flecha Congelante', 35, [direct(25, '🏹 Flecha Congelante'), half()]),
    B('Vento Favorável', 30, [haste(7), crit(15, 6)])
]);
MG(0, 'mob', 'lobo_branco', 'Lobo Branco', 'Selvagem', 'Agua', [20, 10, 11, 11], [
    D('Mordida Gélida', 20, 0.4, 1, { cb: 10 }, [leech(40)]),
    B('Uivo da Matilha', 30, [haste(8), eva(15, 5)]),
    D('Salto Fatal', 55, 1.1, 1, { cb: 25 })
]);
MG(0, 'boss', 'batedor_nivargar', 'Batedor da Nivargar', 'Lutador', 'Agua', [46, 11, 13, 13], [
    B('Rastro Gelado', 35, [eva(20, 5), crit(20, 5)]),
    D('Lâmina Envenenada', 55, 0.6, 2, { cb: 15 }, [toxic(4)]),
    D('Golpe de Patrulha', 90, 1.4, 1, [total(), vuln(4)])
]);

MG(1, 'mob', 'viking_berserker', 'Viking Berserker', 'Lutador', 'Fogo', [30, 10, 7, 3], [
    D('Machado de Guerra', 20, 0.5, 1),
    B('Transe de Berserker', 30, [haste(8), atk(4, 5)]),
    D('Machado de Valhalla', 30, 2.4, 1, { charge: 2 }, [leech(40)])
]);
MG(1, 'mob', 'escudeiro', 'Escudeiro Viking', 'Lutador', 'Terra', [42, 8, 1, 1], [
    D('Muro de Escudos', 25, 0.5, 1),
    B('Parede de Escudos', 35, [shield(6)]),
    D('Investida de Escudo', 60, 0.7, 1, [stun(2), weak(5, 5)])
]);
MG(1, 'mob', 'skald', 'Skald de Guerra', 'Magico', 'Eletrico', [28, 9, 3, 3], [
    D('Trovão Rúnico', 20, 0.4, 1),
    B('Canção de Guerra', 40, [en(20), team(5)]),
    X('Saga do Relâmpago', 55, [shock(6, 2, 1, 2)])
]);
MG(1, 'boss', 'jarl', 'Jarl dos Clãs do Norte', 'Heroi', 'Agua', [60, 13, 5, 3], [
    B('Rugido do Jarl', 40, [atk(5, 6), crit(10, 6), haste(6)]),
    D('Martelo do Norte', 55, 0.6, 2, { cb: 5 }, [stun(1), weak(6, 5)]),
    D('Tempestade de Aço', 35, 1.5, 1, { aoe: true, charge: 3 }, [shock(8, 2, 1, 1), vuln(4)])
]);

MG(2, 'mob', 'ronin', 'Ronin Errante', 'Lutador', 'Neutro', [24, 12, 13, 11], [
    D('Iaijutsu', 20, 0.4, 1, { cb: 10 }),
    B('Foco Absoluto', 30, [crit2(4), haste(4)]),
    D('Corte Sem Sombra', 70, 2.0, 1, { channel: 4, cb: 20 })
]);
MG(2, 'mob', 'yumi', 'Arqueiro Yumi', 'Selvagem', 'Vento', [24, 11, 9, 9], [
    D('Flecha do Vento', 20, 0.3, 2, { cb: 5 }),
    X('Flecha Desarmadora', 35, [atkDn(4, 6), critDn(15, 6)]),
    D('Flecha Perfurante', 35, 2.2, 1, { charge: 2, cb: 15 })
]);
MG(2, 'mob', 'monge_guerreiro', 'Monge Guerreiro', 'Lutador', 'Terra', [46, 9, 3, 1], [
    D('Punho de Pedra', 25, 0.5, 1),
    H('Respiração Profunda', 40, [heal(10), cleanse()]),
    D('Palma Vibrante', 60, 0.8, 1, [stun(2), drainEn(20)])
]);
MG(2, 'boss', 'samurai_corrompido', 'Samurai Corrompido', 'Lutador', 'Trevas', [68, 17, 13, 13], [
    B('Névoa Carmesim', 35, [eva(20, 5), crit2(5)]),
    D('Katana Corrompida', 55, 0.6, 2, { cb: 15 }, [toxic(4), leech(30)]),
    D('Corte Sem Retorno', 90, 1.8, 1, { channel: 4, cb: 25 }, [stun(3), vuln(4)])
]);

MG(3, 'mob', 'corrompido', 'Corrompido', 'Selvagem', 'Trevas', [38, 11, 1, 1], [
    D('Garra Corrompida', 20, 0.5, 1, [toxic(3)]),
    B('Mutação', 35, [atk(5, 6), heal(8)]),
    D('Explosão Corrompida', 50, 2.0, 1, { recoil: 40 })
]);
MG(3, 'mob', 'sacerdote_sombrio', 'Sacerdote Sombrio', 'Magico', 'Trevas', [30, 11, 3, 5], [
    D('Cântico Sombrio', 25, 0.45, 1),
    X('Silêncio Profano', 40, [nobuffs(7), dispel()]),
    D('Drenar Alma', 70, 1.4, 1, { channel: 3 }, [drain(40, 60)])
]);
MG(3, 'mob', 'draugr', 'Draugr Corrompido', 'Lutador', 'Trevas', [36, 11, 7, 3], [
    D('Lâmina Morta', 20, 0.5, 1, [leech(30)]),
    B('Levante dos Mortos', 40, [summon('retaliate', 'Esqueleto', '💀', 60, 15, 3)]),
    D('Toque Gélido', 55, 0.9, 1, [half(), curse(4)])
]);
MG(3, 'boss', 'senhor_sombra', 'Senhor da Energia Sombria', 'Magico', 'Trevas', [74, 19, 9, 7], [
    X('Drenar Energia', 40, [drainEn(40), curse(5), atkDn(5, 6)]),
    D('Pulso Sombrio Maior', 60, 0.9, 1, [stun(2), shock(6, 2, 1, 1)]),
    D('Coração das Trevas', 100, 1.8, 1, { channel: 4 }, [leech(80), vuln(4)])
]);

// ---------------------------------------------------------------- SABATH
SB(0, 'mob', 'sentinela', 'Sentinela da Redoma', 'Heroi', 'Luz', [40, 8, 1, 1], [
    D('Lança de Luz', 25, 0.5, 1),
    B('Barreira da Redoma', 35, [shield(6), heal(5)]),
    D('Pulso Luminoso', 55, 0.7, 1, [dispel()])
]);
SB(0, 'mob', 'aldeao_possuido', 'Aldeão Possuído', 'Fofo', 'Trevas', [28, 10, 7, 3], [
    D('Garras Trêmulas', 20, 0.5, 1),
    X('Lamento Sombrio', 30, [curse(4), weak(4, 4)]),
    D('Surto Violento', 50, 0.4, 4, { recoil: 20 })
]);
SB(0, 'mob', 'sombra_errante', 'Sombra Errante', 'Selvagem', 'Trevas', [20, 11, 13, 11], [
    D('Toque Espectral', 20, 0.4, 1, { cb: 10 }),
    B('Forma Etérea', 30, [eva(25, 4), shield(4)]),
    D('Dreno Espectral', 55, 0.9, 1, { cb: 20 }, [leech(50)])
]);
SB(0, 'boss', 'guardiao_redoma', 'Guardião da Redoma', 'Heroi', 'Luz', [54, 10, 3, 1], [
    B('Barreira de Sabath', 40, [atk(5, 6), heal(10), shield(5)]),
    D('Pulso da Redoma', 50, 1.0, 1, { aoe: true }, [stun(2)]),
    D('Selo Absoluto', 90, 1.2, 1, { aoe: true, channel: 3 }, [vuln(4), noswitch(8), weak(8, 5)])
]);

SB(1, 'mob', 'soldado_inq', 'Soldado da Inquisição', 'Lutador', 'Luz', [40, 8, 1, 1], [
    D('Espada Santa', 25, 0.5, 1),
    B('Escudo da Fé', 35, [guard(5)]),
    D('Martelo da Fé', 60, 0.8, 1, [dispel(), weak(4, 5)])
]);
SB(1, 'mob', 'inquisidor_flamejante', 'Inquisidor Flamejante', 'Magico', 'Fogo', [24, 11, 3, 3], [
    D('Fogo Purificador', 20, 0.45, 1),
    D('Chamas da Penitência', 30, 0.4, 1, [toxic(4, 2)]),
    D('Explosão de Fé', 80, 1.8, 1, { channel: 3, cb: 5 }, [vuln(3)])
]);
SB(1, 'mob', 'cacador_hereges', 'Caçador de Hereges', 'Selvagem', 'Neutro', [22, 10, 9, 9], [
    D('Virote Bento', 20, 0.3, 2, { cb: 5 }),
    X('Rede de Prata', 35, [noswitch(7), dispel()]),
    D('Estaca no Coração', 35, 2.2, 1, { charge: 2, cb: 10 })
]);
SB(1, 'boss', 'grande_inquisidor', 'Grande Inquisidor', 'Magico', 'Luz', [52, 14, 9, 7], [
    X('Interrogatório', 40, [curse(5), atkDn(5, 6), noswitch(8)]),
    D('Chama da Purificação', 55, 0.9, 1, [stun(2), toxic(4, 2)]),
    D('Ressurreição de Sabath', 100, 0.45, 3, { aoe: true, channel: 4 }, [vuln(4), heal(15)])
]);

SB(2, 'mob', 'guerrilheiro', 'Guerrilheiro da Oposição', 'Lutador', 'Terra', [24, 12, 13, 11], [
    D('Emboscada', 20, 0.4, 1, { cb: 10 }),
    D('Granada de Fumaça', 35, 0.5, 1, { aoe: true }, [evaDn(20, 5)]),
    D('Sabotagem', 55, 0.6, 1, [drainEn(35), weak(5, 5)])
]);
SB(2, 'mob', 'sabio_equilibrio', 'Sábio do Equilíbrio', 'Magico', 'Neutro', [34, 9, 3, 3], [
    D('Cajado do Equilíbrio', 20, 0.4, 1),
    H('Equilibrar', 45, [team(8), en(15)]),
    X('Sentença do Equilíbrio', 60, [dispel(), cleanse(), curse(4)])
]);
SB(2, 'mob', 'guardiao_equilibrio', 'Guardião do Equilíbrio', 'Mecanico', 'Neutro', [46, 8, 1, 1], [
    D('Escudo Rúnico', 25, 0.5, 1),
    B('Postura de Pedra', 35, [counter(10, 3)]),
    D('Punho do Guardião', 40, 2.0, 1, { charge: 2 }, [stun(2)])
]);
SB(2, 'boss', 'lider_oposicao', 'Líder da Oposição', 'Heroi', 'Neutro', [72, 15, 5, 3], [
    B('Chamado às Armas', 40, [summon('assist', 'Guerrilheiro', '🥷', 50, 15), atk(4, 6)]),
    D('Golpe do Equilíbrio', 55, 0.6, 2, { cb: 5 }, [stun(1), dispel()]),
    D('Balança Final', 85, 0.5, 3, [stun(2), vuln(4), cleanse()])
]);

SB(3, 'mob', 'discipulo_umbra', 'Discípulo de Umbra', 'Magico', 'Trevas', [30, 12, 3, 5], [
    D('Chama Negra', 25, 0.45, 1, [curse(3)]),
    D('Laço de Sombras', 40, 0.5, 1, [noswitch(8), evaDn(15, 5)]),
    D('Eclipse Menor', 70, 1.7, 1, { channel: 3 }, [nobuffs(5)])
]);
SB(3, 'mob', 'besta_domada', 'Besta Domada', 'Selvagem', 'Trevas', [38, 11, 7, 3], [
    D('Garra Domada', 20, 0.5, 1),
    B('Instinto Predador', 30, [haste(8), crit(15, 6)]),
    D('Dilaceração', 60, 0.4, 4, { cb: 10 }, [leech(40)])
]);
SB(3, 'mob', 'sombra_servil', 'Sombra Servil', 'Fofo', 'Trevas', [24, 12, 13, 11], [
    D('Lâmina de Sombra', 20, 0.4, 1, { cb: 10 }),
    B('Duplicata Sombria', 40, [summon('retaliate', 'Duplo Sombrio', '👥', 50, 12, 3)]),
    D('Estocada do Vazio', 65, 1.3, 1, { cb: 20 }, [half()])
]);
SB(3, 'boss', 'mestre_umbra', 'Mestre de Umbra', 'Magico', 'Trevas', [74, 19, 9, 7], [
    X('Controle das Trevas', 40, [curse(5), atkDn(5, 6), drainEn(30)]),
    D('Tentáculos Sombrios', 55, 0.5, 3, { cb: 10 }, [stun(2), toxic(5, 2)]),
    D('Redenção Sombria', 100, 0.6, 3, { aoe: true, channel: 4 }, [vuln(4), summon('assist', 'Sombra Libertada', '🌑', 60, 15)])
]);

// ---------------------------------------------------------------- TELLUS
TL(0, 'mob', 'bandido_sem_mana', 'Bandido sem Mana', 'Lutador', 'Neutro', [34, 8, 1, 1], [
    D('Porrete', 20, 0.5, 1),
    D('Pegar Desprevenido', 35, 0.6, 1, { cb: 20 }, [stun(1)]),
    B('Saque do Vilarejo', 45, [box(2), heal(8)])
]);
TL(0, 'mob', 'aprendiz_fugitivo', 'Aprendiz Fugitivo', 'Magico', 'Fogo', [22, 10, 3, 3], [
    D('Bola de Fogo Fraca', 20, 0.45, 1),
    B('Escudo de Mana', 35, [shield(5)]),
    D('Magia Instável', 35, 1.5, 1, { aoe: true, charge: 3 })
]);
TL(0, 'mob', 'lobo_mana', 'Lobo da Mana', 'Selvagem', 'Planta', [28, 10, 7, 3], [
    D('Mordida Mágica', 20, 0.5, 1),
    B('Uivo de Mana', 30, [en(25), haste(5)]),
    D('Garras de Mana', 55, 0.4, 3, { cb: 10 }, [leech(30)])
]);
TL(0, 'boss', 'aprendiz_rebelde', 'Aprendiz Rebelde', 'Magico', 'Vento', [42, 11, 9, 7], [
    X('Magia Descontrolada', 35, [shock(5, 2, 1, 1), atkDn(4, 5)]),
    D('Tornado Rebelde', 50, 1.1, 1, { aoe: true }, [stun(1)]),
    D('Mana Descontrolada', 90, 0.5, 3, { aoe: true, channel: 4, recoil: 15 }, [vuln(4)])
]);

TL(1, 'mob', 'estudante_veterano', 'Estudante Veterano', 'Magico', 'Agua', [24, 10, 3, 3], [
    D('Jato de Água', 20, 0.45, 1),
    H('Ondas Curativas', 40, [heal(10), cleanse()]),
    D('Maremoto', 75, 1.5, 1, { aoe: true, channel: 3 }, [half()])
]);
TL(1, 'mob', 'familiar', 'Familiar Mágico', 'Fofo', 'Eletrico', [20, 11, 13, 11], [
    D('Faísca Travessa', 20, 0.4, 1, { cb: 10 }),
    X('Descarga Estática', 35, [shock(4, 2, 1, 1), evaDn(10, 4)]),
    B('Truque do Familiar', 40, [summon('retaliate', 'Clone Brilhante', '✨', 50, 12, 3), eva(15, 4)])
]);
TL(1, 'mob', 'monitor', 'Monitor da Academia', 'Heroi', 'Terra', [38, 8, 1, 1], [
    D('Muralha de Terra', 25, 0.5, 1),
    B('Disciplina', 35, [guard(5), cleanse()]),
    D('Detenção', 55, 0.8, 1, [noswitch(8), weak(5, 5)])
]);
TL(1, 'boss', 'reitor', 'Reitor da Academia', 'Magico', 'Luz', [52, 14, 9, 7], [
    X('Aula Magna', 40, [curse(5), atkDn(5, 6), nobuffs(5)]),
    B('Grimório do Reitor', 50, [summon('assist', 'Livro Voador', '📘', 60, 15), haste(6)]),
    D('Prova Final', 35, 1.6, 1, { aoe: true, charge: 3 }, [vuln(4), dispel()])
]);

TL(2, 'mob', 'cavaleiro_aprendiz', 'Cavaleiro Aprendiz', 'Heroi', 'Fogo', [34, 11, 7, 3], [
    D('Espada Flamejante', 20, 0.5, 1, [toxic(3, 2)]),
    B('Chama Interior', 30, [haste(8), atk(3, 5)]),
    D('Lâmina de Fênix', 30, 2.4, 1, { charge: 2 }, [leech(40)])
]);
TL(2, 'mob', 'arqueiro_magico', 'Arqueiro Mágico', 'Selvagem', 'Vento', [24, 11, 9, 9], [
    D('Flecha de Mana', 20, 0.3, 2, { cb: 5 }),
    B('Flecha Guiada', 30, [crit2(4), eva(10, 4)]),
    D('Salva de Mana', 60, 0.55, 3, { aoe: true, channel: 4 })
]);
TL(2, 'mob', 'curandeiro_real', 'Curandeiro Real', 'Magico', 'Luz', [34, 9, 3, 3], [
    D('Toque Restaurador', 20, 0.4, 1, [leech(40)]),
    H('Cura em Massa', 45, [team(10), cleanse()]),
    D('Luz Sagrada', 70, 1.5, 1, { channel: 3 }, [dispel(), weak(6, 5)])
]);
TL(2, 'boss', 'capitao_cavaleiros', 'Capitão dos Cavaleiros Mágicos', 'Heroi', 'Fogo', [72, 15, 5, 3], [
    B('Grito do Capitão', 40, [atk(5, 6), shield(6), en(15)]),
    D('Lâmina de Mana', 55, 0.6, 2, { cb: 5 }, [stun(1), toxic(4, 2)]),
    D('Carga dos Cavaleiros', 70, 1.0, 1, { aoe: true }, [stun(2), vuln(4)])
]);

TL(3, 'mob', 'mago_elite', 'Mago de Elite', 'Magico', 'Trevas', [30, 12, 3, 5], [
    D('Maldição Arcana', 25, 0.45, 1, [toxic(4)]),
    X('Quebra de Feitiço', 40, [dispel(), nobuffs(6), curse(4)]),
    D('Raio Arcano', 70, 2.0, 1, { channel: 3, cb: 10 })
]);
TL(3, 'mob', 'grimorio_vivo', 'Grimório Vivo', 'Fofo', 'Neutro', [26, 11, 3, 3], [
    D('Página Cortante', 20, 0.45, 1, { cb: 10 }),
    B('Folhear Páginas', 40, [summon('assist', 'Marcador Arcano', '📜', 50, 15), en(15)]),
    D('Explosão de Tinta', 45, 1.5, 1, { aoe: true, charge: 3 }, [evaDn(15, 5)])
]);
TL(3, 'mob', 'golem_runico', 'Golem Rúnico', 'Mecanico', 'Terra', [48, 9, 1, 1], [
    D('Punho Rúnico', 25, 0.5, 1),
    B('Runa de Proteção', 40, [guard(6, 0.4), cleanse()]),
    D('Terremoto Rúnico', 35, 1.6, 1, { aoe: true, charge: 3 }, [stun(1)])
]);
TL(3, 'boss', 'mago_supremo', 'Mago Supremo', 'Magico', 'Luz', [74, 19, 9, 7], [
    B('Sabedoria Infinita', 40, [atk(4, 8), en(30), shield(5)]),
    B('Espelho Arcano', 50, [summon('retaliate', 'Reflexo Arcano', '🪞', 70, 15, 3), haste(6)]),
    D('Magia Suprema', 100, 1.8, 1, { channel: 4 }, [vuln(4), dispel()])
]);

// ---------------------------------------------------------------- CONDOR
CD(0, 'mob', 'ladrao', 'Ladrão de Rua', 'Lutador', 'Neutro', [20, 11, 13, 11], [
    D('Faca de Ponta', 20, 0.4, 1, { cb: 10 }),
    D('Furto', 30, 0.3, 1, [drainEn(20), en(10)]),
    B('Fuga em Moto', 40, [eva(30, 4), haste(6)])
]);
CD(0, 'mob', 'olheiro', 'Olheiro da Quadrilha', 'Selvagem', 'Neutro', [20, 9, 9, 9], [
    D('Estilingue Pesado', 20, 0.3, 2, { cb: 5 }),
    X('Sinalizar o Alvo', 30, [vuln(5), evaDn(10, 5)]),
    B('Assobio de Alerta', 35, [summon('assist', 'Moleque de Moto', '🛵', 40, 12)])
]);
CD(0, 'mob', 'capanga_esquina', 'Capanga de Esquina', 'Lutador', 'Neutro', [34, 8, 1, 1], [
    D('Barra de Ferro', 20, 0.5, 1),
    B('Segurar o Rojão', 35, [guard(5)]),
    D('Voadora', 50, 0.9, 1, [stun(2)])
]);
CD(0, 'boss', 'lider_quadrilha', 'Líder da Quadrilha', 'Lutador', 'Terra', [48, 10, 5, 3], [
    B('Ordem da Quadrilha', 40, [atk(5, 6), summon('assist', 'Capanga Armado', '🕴️', 50, 12)]),
    D('Soco Inglês', 50, 0.6, 2, { cb: 5 }, [stun(1), weak(5, 5)]),
    D('Rendição ou Bala', 80, 0.5, 3, [noswitch(8), vuln(4)])
]);

CD(1, 'mob', 'soldado_faccao', 'Soldado da Facção', 'Lutador', 'Fogo', [30, 10, 7, 3], [
    D('Rajada de Pistola', 20, 0.25, 3, { cb: 5 }),
    B('Colete Reforçado', 35, [shield(6), atk(2, 5)]),
    D('Granada', 35, 1.5, 1, { aoe: true, charge: 3 })
]);
CD(1, 'mob', 'atirador_faccao', 'Atirador da Facção', 'Selvagem', 'Eletrico', [22, 10, 9, 9], [
    D('Tiro de Fuzil', 20, 0.3, 2, { cb: 5 }),
    D('Rajada de Fuzil', 60, 0.3, 6, { channel: 4, cb: 5 }),
    X('Choque de Taser', 40, [shock(4, 2, 1, 1), stun(1)])
]);
CD(1, 'mob', 'seguranca', 'Segurança Pesado', 'Heroi', 'Terra', [40, 8, 1, 1], [
    D('Cassetete Reforçado', 25, 0.5, 1),
    B('Escudo Antitumulto', 35, [counter(10, 3)]),
    D('Algemar', 50, 0.7, 1, [noswitch(8), stun(1)])
]);
CD(1, 'boss', 'matador_aluguel', 'Matador de Aluguel', 'Selvagem', 'Trevas', [57, 14, 13, 13], [
    B('Silenciador', 35, [eva(20, 5), crit2(5)]),
    D('Tiro na Nuca', 55, 0.7, 2, { cb: 20 }, [vuln(4)]),
    D('Contrato Fechado', 35, 2.2, 1, { charge: 2, cb: 20 }, [stun(3)])
]);

CD(2, 'mob', 'policial_corrupto', 'Policial Corrupto', 'Lutador', 'Neutro', [40, 10, 1, 1], [
    D('Cassetete', 20, 0.5, 1),
    D('Achaque', 40, 0.4, 1, [drainEn(30), en(15)]),
    D('Enquadro', 55, 0.8, 1, [stun(2), noswitch(6)])
]);
CD(2, 'mob', 'investigador_vendido', 'Investigador Vendido', 'Mecanico', 'Eletrico', [28, 10, 3, 5], [
    D('Pistola de Serviço', 20, 0.4, 1, { cb: 5 }),
    X('Grampo Ilegal', 40, [nobuffs(7), dispel()]),
    D('Falso Flagrante', 60, 1.0, 1, [curse(5), vuln(4)])
]);
CD(2, 'mob', 'atirador_tropa', 'Atirador da Tropa', 'Selvagem', 'Vento', [24, 11, 9, 9], [
    D('Tiro de Precisão', 20, 0.3, 2, { cb: 5 }),
    B('Posição Elevada', 30, [crit(25, 6), eva(10, 6)]),
    D('Tiro de Elite', 40, 2.2, 1, { charge: 2, cb: 20 })
]);
CD(2, 'boss', 'delegado', 'Delegado Corrupto', 'Heroi', 'Neutro', [72, 15, 5, 3], [
    B('Carteirada', 40, [shield(6), en(20)]),
    D('Voz de Prisão', 55, 0.6, 2, { cb: 5 }, [stun(1), noswitch(8)]),
    D('Operação Abafa', 85, 0.5, 3, [dispel(), nobuffs(6), drainEn(30)])
]);

CD(3, 'mob', 'capanga_condor', 'Capanga do Condor', 'Lutador', 'Trevas', [36, 11, 7, 3], [
    D('Soco Sombrio', 20, 0.5, 1),
    B('Lealdade Cega', 35, [atk(5, 5), guard(4)]),
    D('Missão Suicida', 50, 2.2, 1, { recoil: 45 })
]);
CD(3, 'mob', 'assassino_condor', 'Assassino do Condor', 'Selvagem', 'Trevas', [22, 12, 13, 11], [
    D('Lâmina Silenciosa', 20, 0.4, 1, { cb: 10 }, [toxic(3)]),
    B('Alvo Marcado', 30, [crit2(5), atk(3, 5)]),
    D('Golpe de Misericórdia', 65, 1.6, 1, { cb: 25, cm: 1.5 }, [vuln(3)])
]);
CD(3, 'mob', 'hacker', 'Hacker do Condor', 'Mecanico', 'Eletrico', [28, 10, 3, 5], [
    D('Invasão de Sistema', 25, 0.4, 1, [shock(3, 1, 1, 1)]),
    X('Vírus Ransomware', 40, [nobuffs(7), curse(5)]),
    B('Drones de Ataque', 50, [summon('assist', 'Drone', '🚁', 55, 15), shield(4)])
]);
CD(3, 'boss', 'condor', 'O Condor', 'Selvagem', 'Trevas', [80, 20, 13, 13], [
    B('Sombra no Céu', 35, [eva(20, 5), crit2(5), haste(5)]),
    D('Garras do Condor', 60, 0.6, 3, { cb: 15 }, [toxic(4), leech(30)]),
    D('Queda do Condor', 100, 1.8, 1, { channel: 4, cb: 20 }, [stun(3), vuln(4)])
]);


// ======================= CAMPEÕES DA ARENA (Modo Coliseu) =======================
// Vão para json/campeoes.json. A vida real é multiplicada no jogo (ver championHpMult em js/coliseu.js) e o nível sobe com o seu time.
//   mech = mecânica própria (MECH em js/engine/arena.js)    rule = dinâmica de arena fixa dele (RULES no mesmo arquivo)
const CAMPEOES = [];
const champ = (key, name, icon, role, elem, [hp, at, cr, ev], mech, rule, desc, skills) => CAMPEOES.push({
    id: `camp_${key}`, name, npc: true, champion: true, tier: 'champion', rarity: 'legendary', level: 1, role, types: [elem],
    image: `img/npcs/camp_${key}.svg`, icon, mech, rule, desc, hp, maxHp: hp, atk: at, crit: cr, eva: ev, skills
});

champ('colosso', 'Colosso de Pedra', '🗿', 'Lutador', 'Terra', [40, 12, 1, 1], 'colosso', 'fury',
    'Imune a atordoamento. A cada 15s assume postura de contra-ataque.', [
    D('Punho de Granito', 25, 0.6, 1, [weak(5, 5)]),
    B('Pele de Pedra', 35, [guard(6, 0.4), cleanse()]),
    D('Terremoto', 40, 1.5, 1, { aoe: true, charge: 3 }, [stun(2)])
]);
champ('ceifador', 'Ceifador', '💀', 'Selvagem', 'Trevas', [32, 13, 9, 9], 'ceifador', 'crit',
    'Rouba 15% do dano que causa. Abaixo de 50% de vida entra em frenesi.', [
    D('Foice Giratória', 20, 0.35, 2, { cb: 10 }),
    X('Marca da Morte', 35, [vuln(5), curse(5)]),
    D('Colheita de Almas', 70, 1.8, 1, { channel: 3, cb: 15 }, [leech(50)])
]);
champ('hidra', 'Hidra', '🐍', 'Selvagem', 'Agua', [38, 11, 3, 3], 'hidra', 'chests',
    'A cada 20s nasce uma cabeça que revida 3 golpes. Veneno em área.', [
    D('Mordida Tripla', 25, 0.35, 3, [toxic(4)]),
    B('Regeneração', 40, [heal(14), haste(6)]),
    D('Sopro Venenoso', 50, 0.5, 2, { aoe: true }, [toxic(5, 2), weak(4, 5)])
]);
champ('oraculo', 'Oráculo', '🔮', 'Magico', 'Luz', [30, 14, 9, 7], 'oraculo', 'glass',
    'A cada 10s remove os seus buffs; a cada 30s sela os seus buffs por 8s.', [
    D('Raio Profético', 20, 0.45, 1, { cb: 5 }),
    X('Visão do Fim', 40, [evaDn(20, 6), critDn(15, 6), curse(4)]),
    D('Sentença do Oráculo', 80, 2.0, 1, { channel: 4, cb: 10 }, [vuln(4)])
]);
champ('tempestade', 'Tempestade Viva', '⚡', 'Magico', 'Eletrico', [34, 12, 5, 9], 'tempestade', 'tide',
    'A cada 12s um choque cai em quem está na frente e trava a energia.', [
    D('Relâmpago', 20, 0.4, 1, { cb: 10 }),
    B('Olho da Tempestade', 40, [eva(25, 5), haste(6), shield(4)]),
    D('Cadeia de Raios', 45, 1.3, 1, { aoe: true, charge: 3 }, [shock(6, 2, 1, 1)])
]);

// ======================= VALIDAÇÃO =======================
const SELF = new Set(['heal', 'heal_team', 'haste', 'shield', 'guard', 'counter', 'cleanse', 'box', 'summon', 'lifesteal']);
const FOE = new Set(['weak', 'stun', 'curse', 'vulnerable', 'nobuffs', 'noswitch', 'dispel', 'toxic', 'shock', 'damage', 'drain', 'freeze_half', 'freeze_total']);
const errors = [], warns = [];
const bad = (n, s, m) => errors.push(`${n.id}${s ? ' / ' + s.name : ''}: ${m}`);

const ids = new Set(), allIds = new Set();
for (const n of [...NPCS, ...CAMPEOES]) {
    if (allIds.has(n.id)) bad(n, null, 'id repetido');
    allIds.add(n.id);
    if (!n.champion) ids.add(n.id);
    if (n.skills.length !== 3) bad(n, null, 'precisa de exatamente 3 skills');
    if (n.skills.filter(s => s.chargeRequired).length > 1) bad(n, null, 'mais de uma skill de carga (o contador de cargas é um só por jogador)');
    const names = new Set();
    for (const s of n.skills) {
        if (names.has(s.name)) bad(n, s, 'nome repetido no mesmo NPC');
        names.add(s.name);
        if (!Number.isInteger(s.cost) || s.cost < 10 || s.cost > 100) bad(n, s, `custo inválido (${s.cost})`);
        const dmg = s.type === 'dmg';
        if (!['dmg', 'buff', 'debuff', 'heal'].includes(s.type)) bad(n, s, `tipo inválido "${s.type}"`);
        if (dmg && !(s.mult > 0 && s.hits >= 1)) bad(n, s, 'skill de dano precisa de mult > 0 e hits >= 1');
        if (!dmg && (s.mult !== 0 || s.hits !== 0)) bad(n, s, 'skill sem dano precisa de mult 0 e hits 0');
        if (!dmg && (s.aoe || s.channel || s.chargeRequired || s.recoil || s.critBonus)) bad(n, s, 'aoe/roxa/carga/recuo/crítico só em skill de dano');
        if (s.channel && s.chargeRequired) bad(n, s, 'roxa e carga na mesma skill');
        if (!dmg && !s.effects.length) bad(n, s, 'skill sem dano precisa de efeitos');
        for (const e of s.effects) {
            if (!(SELF.has(e.type) || FOE.has(e.type) || e.type === 'energy' || e.type === 'stat')) bad(n, s, `efeito desconhecido "${e.type}"`);
            if (SELF.has(e.type) && e.target !== 'self') bad(n, s, `${e.type} precisa de target self`);
            if (FOE.has(e.type) && e.target !== 'enemy') bad(n, s, `${e.type} precisa de target enemy`);
            if (e.type === 'lifesteal' && !dmg) bad(n, s, 'lifesteal só funciona em skill de dano');
            if (e.type === 'stat' && !['atk', 'crit', 'eva'].includes(e.stat)) bad(n, s, `atributo inválido "${e.stat}"`);
            if (e.type === 'stat' && !(e.value > 0) === (e.target === 'self')) bad(n, s, 'buff deve ser em si e debuff no inimigo');
        }
    }
}

// confere com o story-data.js (se existir): todo NPC citado nos arcos/chefes tem ficha, e nenhuma sobra
try {
    const { WORLDS: SW } = await import('../js/data/story-data.js');
    const need = new Set(SW.flatMap(w => [...w.arcs.flatMap(a => a.mobs), ...w.bosses.map(b => b.id)]).filter(i => i.startsWith('npc_')));
    need.forEach(i => { if (!ids.has(i)) errors.push(`${i}: citado no story-data.js mas sem ficha aqui`); });
    const sobra = [...ids].filter(i => !need.has(i));
    if (sobra.length) warns.push(`${sobra.length} NPC(s) com ficha mas sem fase: ${sobra.slice(0, 8).join(', ')}${sobra.length > 8 ? '...' : ''}`);
} catch { warns.push('story-data.js não encontrado: não conferi os ids das fases'); }

// campeões: regra e mecânica precisam existir em js/engine/arena.js
try {
    const { RULES, MECH } = await import('../js/engine/arena.js');
    for (const c of CAMPEOES) {
        if (!RULES[c.rule]) bad(c, null, `dinâmica de arena "${c.rule}" não existe em arena.js`);
        if (!MECH[c.mech]) bad(c, null, `mecânica "${c.mech}" não existe em arena.js`);
    }
} catch { warns.push('arena.js não encontrado: não conferi regra/mecânica dos campeões'); }

// motor de verdade (só roda dentro do projeto)
let engine = null;
try { engine = { ...(await import('../js/engine/effects.js')), ...(await import('../js/engine/battle.js')), ...(await import('../js/engine/ai.js')) }; }
catch { warns.push('motor (js/engine) não encontrado: pulei normalize() e a simulação'); }
if (engine) {
    for (const n of [...NPCS, ...CAMPEOES]) for (const s of n.skills) for (const e of s.effects) {
        try { engine.normalize(e); } catch (err) { bad(n, s, err.message); }
    }
}

if (errors.length) { console.error('\nERROS:\n' + errors.map(e => '  ✗ ' + e).join('\n')); process.exit(1); }

// ======================= SAÍDA =======================
fs.writeFileSync(new URL('../json/npcs.json', import.meta.url), JSON.stringify(NPCS, null, 2) + '\n');
console.log(`json/npcs.json gerado: ${NPCS.length} NPCs (${NPCS.filter(n => n.tier === 'boss').length} chefes)`);
fs.writeFileSync(new URL('../json/campeoes.json', import.meta.url), JSON.stringify(CAMPEOES, null, 2) + '\n');
console.log(`json/campeoes.json gerado: ${CAMPEOES.length} campeões`);
// retrato provisório (.svg) só para quem ainda não tem arte: nunca sobrescreve um arquivo existente
const GRAD = { colosso: ['#8d6e63', '#3e2723'], ceifador: ['#6a1b9a', '#12001f'], hidra: ['#00897b', '#00251f'], oraculo: ['#f9a825', '#3b2a00'], tempestade: ['#29b6f6', '#01263a'] };
for (const c of CAMPEOES) {
    const f = new URL('../' + c.image, import.meta.url);
    if (fs.existsSync(f)) continue;
    const [g1, g2] = GRAD[c.id.replace('camp_', '')] || ['#555', '#111'];
    fs.mkdirSync(new URL('../img/npcs/', import.meta.url), { recursive: true });
    fs.writeFileSync(f, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><defs><radialGradient id="g" cx="50%" cy="40%" r="70%"><stop offset="0" stop-color="${g1}"/><stop offset="1" stop-color="${g2}"/></radialGradient></defs><rect width="128" height="128" rx="14" fill="url(#g)"/><text x="64" y="86" font-size="70" text-anchor="middle">${c.icon}</text></svg>\n`);
}

// simulação IA x IA: cada NPC contra um personagem do catálogo (só avisa, não bloqueia)
if (engine) {
    try {
        const CH = JSON.parse(fs.readFileSync(new URL('../json/personagens.json', import.meta.url), 'utf8'));
        let stuck = [], wins = 0;
        [...NPCS, ...CAMPEOES].forEach((n, i) => {
            const foe = CH[i % CH.length];
            const b = new engine.Battle([n], [foe], { seed: i + 1 });
            const a1 = new engine.AI(b, 'a', { seed: i }), a2 = new engine.AI(b, 'b', { seed: i + 99 });
            for (let t = 0; t < 18000 && !b.winner; t++) { b.tick(33); a1.update(33); a2.update(33); }
            if (!b.winner) stuck.push(n.id); else if (b.winner === 'a') wins++;
        });
        console.log(`simulação: NPC venceu ${wins}/${NPCS.length + CAMPEOES.length} duelos contra personagens do catálogo; ${stuck.length} partidas travadas${stuck.length ? ': ' + stuck.join(', ') : ''}`);
    } catch (err) { console.warn('simulação falhou:', err.message); }
}

// resumo
const count = (m, k) => m.set(k, (m.get(k) || 0) + 1);
const fx = new Map(), mech = new Map(), types = new Map();
for (const n of NPCS) for (const s of n.skills) {
    count(types, s.type);
    if (s.channel) count(mech, 'roxa (channel)');
    if (s.chargeRequired) count(mech, 'carga (chargeRequired)');
    if (s.recoil) count(mech, 'recuo');
    if (s.aoe) count(mech, 'área (aoe)');
    if ((s.hits || 0) > 1) count(mech, 'multi-golpe');
    if (s.critMult > 1) count(mech, 'critMult');
    for (const e of s.effects) count(fx, e.type === 'stat' ? `stat:${e.stat}${e.value > 0 ? '+' : '-'}` : e.type === 'energy' ? `energy${e.target === 'self' ? '+' : '-'}` : e.type === 'summon' ? `summon:${e.mode}` : e.type);
}
const fmt = (m) => [...m].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(' · ');
console.log('\nmecânicas :', fmt(mech));
console.log('efeitos   :', fmt(fx));
console.log('tipos     :', fmt(types));
const dup = new Map();
NPCS.forEach(n => n.skills.forEach(s => dup.set(s.name, (dup.get(s.name) || 0) + 1)));
const rep = [...dup].filter(([, v]) => v > 1).map(([k, v]) => `${k} (${v})`);
if (rep.length) console.log('nomes de skill repetidos:', rep.join(', '));
warns.forEach(w => console.warn('aviso:', w));
