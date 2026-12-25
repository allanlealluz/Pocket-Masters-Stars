// node test/controle.test.mjs — CONTROLE MENTAL: ofensiva do charmeado vira contra a própria equipe;
// teto de energia igual ao custo da skill de controle; chefes imunes; buffs self funcionam.
import assert from 'node:assert/strict';
import { Battle } from '../js/engine/battle.js';

const S = (name, cost, type, mult, hits, effects = [], extra = {}) =>
    ({ name, cost, type, mult, hits, critBonus: 0, critMult: 1, effects, ...extra });
const F = (id, name, hp, atk, skills, o = {}) => ({
    id, name, rarity: 'normal', role: 'Lutador', types: ['Neutro'], image: '', hp, maxHp: hp, atk, crit: 0, eva: 0, skills, ...o
});
const fill = (b, side) => { b.player(side).energy = 100; };
const CTRL = (cost = 50, duration = 10) => S('Controle mental', cost, 'debuff', 0, 0, [{ type: 'controle', target: 'enemy', duration }]);
const BIG = [S('Ultimate', 80, 'dmg', 2, 1)];
const CHEAP = [S('Golpe', 30, 'dmg', 1, 1)];
const KBIG = S('Bomba', 30, 'dmg', 4, 1, [], { aoe: true });
const eventsOf = (b) => { const list = []; b.on(e => list.push(e)); return list; };

// --- 1) Golpe do charmeado vira contra ele mesmo ---
{
    const ctrl = CTRL(50, 10);
    const a = F('a', 'Charmer', 100, 10, [ctrl]);
    const e = F('e', 'Brigao', 80, 20, CHEAP);
    const b = new Battle([a], [e]);
    const ev = eventsOf(b);
    fill(b, 'a'); fill(b, 'b');
    b.useSkill('a', 0);
    b.tick(2100);                    // charmeia
    assert.equal(b.player('b').has('charmed'), true, 'o inimigo está charmeado');
    assert.ok(ev.some(x => x.type === 'controle'), 'o motor emitiu o controle');
    b.useSkill('b', 0);                    // Brigao ataca -> acerta a si mesmo
    assert.equal(b.player('b').fighter.hp, 60, 'o golpe (20 de dano) atingiu o próprio charmeado');
    assert.equal(b.player('a').fighter.hp, 100, 'o charmeiador não foi tocado');
    console.log('ok - golpe do charmeado vira contra ele mesmo');
}

// --- 2) Teto de energia: custa 50, acima de 50 não conjura — e nem gasta energia ---
{
    const ctrl = CTRL(50, 10);
    const a = F('a', 'Charmer', 100, 10, [ctrl]);
    const e = F('e', 'Brigao', 80, 20, BIG);
    const b = new Battle([a], [e]);
    const ev = eventsOf(b);
    fill(b, 'a'); fill(b, 'b');
    b.useSkill('a', 0);
    b.tick(2100);
    b.useSkill('b', 0);                    // Ultimate 80E > teto 50E: bloqueada
    assert.equal(b.player('b').fighter.hp, 80, 'a Ultimate não acertou ninguém');
    assert.equal(b.player('b').energy, 100, 'não gastou energia');
    assert.ok(ev.some(x => x.type === 'controleBlocked'), 'o motor avisou do bloqueio');
    console.log('ok - teto de energia: skills caras são bloqueadas sem custo');
}

// --- 3) AoE do charmeado acerta o time dele inteiro (ajunta-os como inimigos) ---
{
    const ctrl = CTRL(50, 10);
    const a = F('a', 'Charmer', 100, 10, [ctrl]);
    const e1 = F('e1', 'Brigao', 100, 20, [KBIG]);
    const e2 = F('e2', 'Reserva', 100, 20, []);
    const b = new Battle([a], [e1, e2]);
    fill(b, 'a'); fill(b, 'b');
    b.player('b').energy = 100;
    b.useSkill('a', 0);
    b.tick(2100);                    // charme
    b.useSkill('b', 0);                    // Bomba em área: 3x ATK = 60 em todos do time dele
    assert.equal(b.player('b').team[0].hp, 60, 'o charmeado levou o próprio AoE (100 - 4x20/2)');
    assert.equal(b.player('b').team[1].hp, 60, 'a reserva também levou (time dele)');
    assert.equal(b.player('a').fighter.hp, 100, 'o charmeiador não foi tocado');
    console.log('ok - AoE do charmeado acerta o time dele inteiro');
}

// --- 4) Efeitos hostis do charmeado vão para a equipe dele (veneno) ---
{
    const ctrl = CTRL(50, 10);
    const poisonSelf = S('Veneno inferior', 30, 'dmg', 0.5, 1, [{ type: 'toxic', target: 'enemy', value: 5, duration: 3 }]);
    const a = F('a', 'Charmer', 100, 10, [ctrl]);
    const e = F('e', 'Brigao', 100, 10, [poisonSelf]);
    const b = new Battle([a], [e]);
    fill(b, 'a'); fill(b, 'b');
    b.useSkill('a', 0);
    b.tick(2100);
    b.useSkill('b', 0);                    // veneno nele mesmo
    assert.ok(b.player('b').fighter.toxic, 'o charmeado envenenou a si mesmo');
    assert.equal(b.player('a').fighter.toxic, null, 'o charmeiador ficou limpo');
    console.log('ok - efeito hostil do charmeado vira contra ele');
}

// --- 5) Cura/buff do charmeado vai para o time do controlador (suporte invertido) ---
{
    const ctrl = CTRL(50, 10);
    const a = F('a', 'Charmer', 100, 10, [ctrl]);
    const e = F('e', 'Brigao', 50, 10, [S('Cura', 30, 'heal', 0, 0, [{ type: 'heal', target: 'self', value: 30 }])]);
    const b = new Battle([a], [e]);
    fill(b, 'a'); fill(b, 'b');
    b.player('a').fighter.hp = 40;
    b.player('b').fighter.hp = 20;
    b.useSkill('a', 0);
    b.tick(2100);                    // charmeia o Brigao
    b.useSkill('b', 0);                    // cura do charmeado vai pro controlador
    assert.equal(b.player('b').fighter.hp, 20, 'o charmeado nao se curou');
    assert.ok(b.player('a').fighter.hp > 40, 'o controlador recebeu a cura');
    console.log('ok - cura do charmeado vai para o controlador');
}

// --- 7) auto-derrota: o charmeado eliminando o próprio time encerra a luta pro outro lado ---
{
    const ctrl = CTRL(50, 10);
    const a = F('a', 'Charmer', 100, 10, [ctrl]);
    const e = F('e', 'Brigao', 200, 80, [S('Aniquilar', 40, 'dmg', 5, 1, [], { aoe: true })]);  // 5x80=400 com aoe (metade = 200+ cada)
    const b = new Battle([a], [e]);
    fill(b, 'a'); fill(b, 'b');
    b.useSkill('a', 0);
    b.tick(2100);                    // charme
    b.useSkill('b', 0);                    // Aniquilar: derruba a si mesmo? não: (c) 200+ de dano na equipe dele -> o charmeado cai
    // o dano não atinge a equipe charmed se ela não tiver gente? o próprio charmeado é alvo do próprio AoE
    assert.equal(b.winner, 'a', 'o charmeado eliminando o próprio time entrega a vitória ao controlador');
    console.log('ok - auto-derrota: charme derruba a própria equipe e encerra a luta');
}

// --- 8) O controlador paga: não conjura enquanto o controle durar e a barra regenera pela metade ---
{
    const ctrl = CTRL(50, 10);
    const a1 = F('a1', 'Charmer', 100, 10, [ctrl]);
    const a2 = F('a2', 'ReservaA', 100, 10, [CHEAP]);
    const e = F('e', 'Brigao', 80, 20, CHEAP);
    const b = new Battle([a1, a2], [e]);
    fill(b, 'a'); b.player('a').energy = 100;
    b.useSkill('a', 0);                    // charmeia o inimigo
    b.tick(100);
    const energyBefore = b.player('a').energy;
    const ok = b.useSkill('a', 0);         // controlador tenta skill: bloqueado (não pode usar HABS)
    assert.equal(ok, false, 'quem controla não conjura');
    assert.equal(b.player('a').energy, energyBefore, 'sem habilidades, e nem gasta energia');
    // a barra anda de metade: zera e deixa o motor andar 1s
    b.player('a').energy = 0;
    b.tick(1000);
    assert.equal(Math.round(b.player('a').energy), 3, 'regen pela metade enquanto controla (3E/s)');
    console.log('ok - controlador: sem habs e barra de metade durante o controle');
}

// --- 9) Dentro da janela de 2s o charmeado age normalmente (sem inverso) ---
{
    const ctrl = CTRL(50, 10);
    const a = F('a', 'Charmer', 100, 10, [ctrl]);
    const e = F('e', 'Brigao', 80, 20, CHEAP);
    const b = new Battle([a], [e]);
    fill(b, 'a'); fill(b, 'b');
    b.useSkill('a', 0);                    // charme entra
    b.useSkill('b', 0);                    // o charmeado age ANTES da janela fechar: ataca normalmente o charmeiador
    assert.ok(b.player('a').fighter.hp < 100, 'dentro da janela ele ataca quem ele quiser? não: como qualquer inimigo — o alvo normal');
    assert.equal(b.player('b').fighter.hp, 80, 'o charmeado não levou dano');
    console.log('ok - janela de 2s: o charmeado age normalmente (antes de trancar)');
}

// --- 10) cleanse remove o controle — controlando e controlado ficam livres ---
{
    const ctrl = CTRL(50, 10);
    const cleanse = S('Purificar', 30, 'buff', 0, 0, [{ type: 'cleanse', target: 'self' }]);
    const a = F('a', 'Charmer', 100, 10, [ctrl]);
    const e = F('e', 'Brigao', 80, 20, [cleanse]);
    const b = new Battle([a], [e]);
    fill(b, 'a'); fill(b, 'b');
    b.useSkill('a', 0);
    assert.equal(b.player('b').has('charmed'), true);
    b.useSkill('b', 0);                    // limpeza: controle cai
    assert.equal(b.player('b').has('charmed'), false, 'cleanse derrubou o controle');
    // regen volta a normal imediatamente após a queda do controle
    b.player('a').energy = 0;
    b.tick(1000);
    assert.equal(Math.round(b.player('a').energy), 6, 'regen voltou ao normal');
    b.player('a').energy = 100;
    const ok = b.useSkill('a', 0);         // controlador livre pra conjurar de novo
    assert.equal(ok, true, 'controlador livre de novo');
    console.log('ok - cleanse remove o controle: controlador e controlado livres');
}

// --- 11) Se o controlador troca de lutador, o controle acaba na hora ---
{
    const ctrl = CTRL(50, 10);
    const a1 = F('a1', 'Charmer', 100, 10, [ctrl]);
    const a2 = F('a2', 'ReservaA', 100, 10, [CHEAP]);
    const e = F('e', 'Brigao', 80, 20, CHEAP);
    const b = new Battle([a1, a2], [e]);
    fill(b, 'a'); fill(b, 'b');
    b.useSkill('a', 0);
    assert.equal(b.player('b').has('charmed'), true);
    b.switchTo('a', 1);                    // controlador troca de lutador -> controle acaba
    assert.equal(b.player('b').has('charmed'), false, 'o controle acabou na hora da troca');
    console.log('ok - controle acaba quando o controlador troca de lutador');
}

// --- 12) charmeado usando skill de SUPORTE (não-dano) com efeito hostil (ex.: dreno): o dreno cai na PRÓPRIA equipe ---
{
    const ctrl = CTRL(50, 10);
    const drainSupport = S('Dreno de sangue', 30, 'buff', 0, 0, [{ type: 'drain', target: 'enemy', atkPercent: 100, percent: 50 }]);
    const a = F('a', 'Charmer', 100, 10, [ctrl]);
    const e = F('e', 'Brigao', 80, 20, [drainSupport]);
    const b = new Battle([a], [e]);
    fill(b, 'a'); fill(b, 'b');
    b.useSkill('a', 0);
    b.tick(2100);                    // charme trava
    b.useSkill('b', 0);              // charmeado lança skill de dreno
    assert.equal(b.player('a').fighter.hp, 100, 'o charmeiador não levou dano de dreno');
    assert.ok(b.player('b').fighter.hp < 80, 'o charmeado se drenou sozinho');
    console.log('ok - charmeado: dreno de skill de suporte cai na própria equipe');
}

// --- 6) Chefes são imunes ---
{
    const ctrl = CTRL(50, 10);
    const a = F('a', 'Charmer', 100, 10, [ctrl]);
    const boss = F('boss', 'Chefe', 999, 50, [], { boss: true });
    const b = new Battle([a], [boss]);
    fill(b, 'a'); fill(b, 'b');
    b.useSkill('a', 0);
    b.tick(2100);
    assert.equal(b.player('b').has('charmed'), false, 'chefes não podem ser charmiados');
    console.log('ok - chefes são imunes ao controle');
}
