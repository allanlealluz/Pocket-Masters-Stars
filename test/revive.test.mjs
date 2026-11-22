// node test/revive.test.mjs — Renascimento (revive): marca pessoal que devolve o lutador ao cair.
import assert from 'node:assert/strict';
import { Battle } from '../js/engine/battle.js';

const S = (name, cost, type, mult, hits, effects = [], extra = {}) =>
    ({ name, cost, type, mult, hits, critBonus: 0, critMult: 1, effects, ...extra });
const F = (id, name, role, type, hp, atk, crit, eva, skills) =>
    ({ id, name, rarity: 'normal', role, types: [type], image: '', hp, maxHp: hp, atk, crit, eva, skills });
const fill = (b, side) => { b.player(side).energy = 100; };
const fx = (type, o = {}) => ({ type, target: 'self', ...o });
const REVIVE = (value = 30) => fx('revive', { value });
const LETHAL = [S('Golpe', 10, 'dmg', 10, 1)];
const AOE = [S('Aniquilar', 10, 'dmg', 10, 1, [], { aoe: true })];
const DISPEL = [S('Dispel', 5, 'buff', 0, 0, [fx('dispel', { target: 'enemy' })])];
const t = (name, fn) => { fn(); console.log('ok -', name); };
// captura eventos emitidos pelo motor
const collect = (b) => { const list = []; b.on(e => list.push(e)); return list; };

// --- 1) marca aplicada; cai; renasce com o percentual; barra zerada; marca consumida ---
{
    const A = F('a', 'Ankha', 'Lutador', 'Neutro', 50, 10, 0, 0, [S('Renascer', 0, 'buff', 0, 0, [REVIVE(30)])]);
    const B = F('b', 'Brutus', 'Lutador', 'Neutro', 999, 20, 0, 0, LETHAL);
    const b = new Battle([A], [B]);
    const ev = collect(b);
    fill(b, 'a'); fill(b, 'b');
    b.useSkill('a', 0);
    assert.ok(b.player('a').mods.some(m => m.key === 'revive'), 'marca aplicada');
    b.useSkill('b', 0);                                   // embate fatal
    const f = b.player('a').fighter;
    assert.equal(f.hp, Math.floor(50 * 0.3), 'renasceu com 30% da vida máxima');
    assert.ok(f.alive, 'continua vivo');
    assert.equal(b.player('a').energy, 0, 'barra zerada ao renascer');
    assert.ok(!b.player('a').mods.some(m => m.key === 'revive'), 'a marca foi consumida');
    assert.ok(ev.some(e => e.type === 'revive'), 'o motor anunciou o renascimento');
    assert.equal(b.winner, null, 'não houve vitória para o adversário');
    // segunda queda: sem a marca, cai e a equipe perde
    b.useSkill('b', 0);
    assert.equal(b.winner, 'b', 'segunda queda encerra para o adversário');
    console.log('ok - renascimento: uso único, % da vida máxima, barra zerada, sem forma');
}

// --- 2) Dispel INIMIGO remove a marca: o golpe fatal derruba de vez (o nerf) ---
{
    const A = F('a', 'Ankha', 'Lutador', 'Neutro', 50, 10, 0, 0, [S('Renascer', 0, 'buff', 0, 0, [REVIVE(40)])]);
    const B = F('b', 'Brutus', 'Lutador', 'Neutro', 999, 20, 0, 0, [...DISPEL, ...LETHAL]);
    const b = new Battle([A], [B]);
    fill(b, 'a'); fill(b, 'b');
    b.useSkill('a', 0);
    b.useSkill('b', 0);                                   // dispel
    assert.ok(!b.player('a').mods.some(m => m.key === 'revive'), 'marca removida pelo dispel');
    b.useSkill('b', 1);                                   // Golpe letal
    assert.equal(b.player('a').fighter.alive, false, 'sem a marca, caiu de vez');
    assert.equal(b.winner, 'b');
    console.log('ok - dispel inimigo remove a marca (nerf)');
}

// --- 3) a retaguarda marcada também renasce (inclusive em área que zere o time) ---
{
    const M = F('m', 'Marcado', 'Lutador', 'Neutro', 80, 10, 0, 0, [S('Renascer', 0, 'buff', 0, 0, [REVIVE(50)])]);
    const N = F('n', 'Nova', 'Lutador', 'Neutro', 200, 10, 0, 0, []);
    const B = F('b', 'BigAoe', 'Lutador', 'Neutro', 999, 20, 0, 0, AOE);
    const b = new Battle([M, N], [B]);
    fill(b, 'a'); fill(b, 'b');
    b.useSkill('a', 0);                                   // M se marca
    b.switchTo('a', 1);                                   // M sai para a reserva (marca owner=0)
    assert.equal(b.player('a').active, 1);
    // o adversário usa Aniquilar (aoe): 10x ATK 20 -> mata M (80) e quase mata N (200)
    b.useSkill('b', 0);
    const m = b.player('a').team[0];
    assert.ok(m.alive, 'a retaguarda marcada renasceu');
    assert.equal(m.hp, Math.floor(80 * 0.5), 'renasceu com 50% da vida máxima');
    assert.equal(b.winner, null);
    console.log('ok - retaguarda marcada renasce em área');
}

// --- 4) área fatal no time todo: o da frente marcado renasce (o time não perde a luta na hora) ---
{
    const M = F('m', 'Marcado', 'Lutador', 'Neutro', 80, 10, 0, 0, [S('Renascer', 0, 'buff', 0, 0, [REVIVE(40)])]);
    const N = F('n', 'Nova', 'Lutador', 'Neutro', 60, 10, 0, 0, []);
    const B = F('b', 'BigAoe', 'Lutador', 'Neutro', 999, 20, 0, 0, AOE);
    const b = new Battle([M, N], [B]);
    fill(b, 'a'); fill(b, 'b');
    b.useSkill('a', 0);                                   // M marcado (da frente, index 0)
    b.useSkill('b', 0);                                   // aoe fatal nos dois
    assert.equal(b.player('a').fighter.hp, Math.floor(80 * 0.4), 'a frente marcada renasceu na hora');
    assert.equal(b.winner, null, 'a luta continua');
    assert.equal(b.player('a').active, 0, 'M continua na frente');
    console.log('ok - aoe fatal: o da frente marcado renasce');
}

// --- 5) quem renasce sai da forma (a morte desfaz a transformação) e volta sem ela ---
{
    const M = F('m', 'Mudorforma', 'Lutador', 'Neutro', 50, 10, 0, 0, [
        S('Renascer', 0, 'buff', 0, 0, [REVIVE(30)]),
        S('Agigantar', 0, 'buff', 0, 0, [{ type: 'transform', target: 'self', duration: 10, form: { name: 'Gigante', stats: { atk: 20 } } }])
    ]);
    const B = F('b', 'Brutus', 'Lutador', 'Neutro', 999, 20, 0, 0, LETHAL);
    const b = new Battle([M], [B]);
    fill(b, 'a'); fill(b, 'b');
    b.useSkill('a', 1);                                   // entra na forma
    assert.ok(b.player('a').fighter.form, 'em forma antes de morrer');
    b.useSkill('a', 0);                                   // se marca
    b.useSkill('b', 0);                                   // golpe fatal
    const f = b.player('a').fighter;
    assert.equal(f.form, null, 'a forma se desfaz ao renascer');
    assert.ok(f.alive, 'renasceu');
    assert.equal(b.player('a').energy, 0);
    console.log('ok - renascer sai da forma e zera a barra');
}

// --- 6) limitador: "1x por batalha" vale mesmo se a skill for usada de novo ---
{
    const A = F('a', 'Ankha', 'Lutador', 'Neutro', 50, 10, 0, 0, [S('Renascer', 0, 'buff', 0, 0, [REVIVE(30)])]);
    const B = F('b', 'Brutus', 'Lutador', 'Neutro', 999, 20, 0, 0, LETHAL);
    const b = new Battle([A], [B]);
    const ev = collect(b);
    fill(b, 'a'); fill(b, 'b');
    b.useSkill('a', 0);                                   // marca
    b.useSkill('b', 0);                                   // primeira queda: renasce
    assert.ok(b.player('a').fighter.alive, 'primeira volta');
    fill(b, 'a');
    b.useSkill('a', 0);                                   // tenta se marcar de novo
    assert.ok(!b.player('a').mods.some(m => m.key === 'revive'), 'a segunda marca não entra');
    assert.ok(ev.some(e => e.type === 'buffBlocked'), 'o motor avisa que já foi usado');
    b.useSkill('b', 0);                                   // segunda queda: agora é definitiva
    assert.equal(b.winner, 'b');
    assert.equal(ev.filter(e => e.type === 'revive').length, 1, 'renasceu só uma vez na batalha');
    console.log('ok - limitador 1x por batalha (reenviar a skill não dá outro renascimento)');
}

// --- 7) o criador gera um efeito válido (normalize + describe) ---
{
    const { normalize } = await import('../js/engine/effects.js');
    const { describeEffect } = await import('../js/engine/describe.js');
    const e = normalize({ type: 'revive', value: 25, target: 'self' });
    assert.equal(e.type, 'revive');
    assert.equal(e.target, 'self');
    const txt = describeEffect(e);
    assert.match(txt, /RENASCIMENTO/);
    console.log('ok - criador: revive normaliza e descreve');
}

// --- 8) dois lutadores diferentes do mesmo time podem ter marca própria ---
// (regressão: addMod substituía a marca pessoal por "mesma key", apagando a do outro)
{
    const A1 = F('a1', 'Papaco', 'Lutador', 'Neutro', 100, 10, 0, 0, [S('Renascer', 0, 'buff', 0, 0, [REVIVE(30)])]);
    const A2 = F('a2', 'Sisori', 'Lutador', 'Neutro', 100, 10, 0, 0, [S('Renascer', 0, 'buff', 0, 0, [REVIVE(30)])]);
    const B = F('b', 'Carrasco', 'Lutador', 'Neutro', 999, 30, 0, 0, LETHAL);
    const b = new Battle([A1, A2], [B]);
    fill(b, 'a'); fill(b, 'b');
    b.useSkill('a', 0); // A1 marca
    b.switchTo('a', 1);
    fill(b, 'a');
    b.useSkill('a', 0); // A2 marca
    const marks = b.player('a').mods.filter(m => m.key === 'revive');
    assert.equal(marks.length, 2, 'as duas marcas pessoais coexistem');
    assert.deepEqual(marks.map(m => m.owner).sort(), [0, 1]);

    // mata A2 (frente), ele renasce; depois mata A1 na retaguarda com área e ele também renasce
    b.useSkill('b', 0);
    assert.ok(b.player('a').team[1].alive, 'A2 renasceu');
    assert.equal(b.player('a').team[1].hp, 30);
    // mata A1 que está na retaguarda
    b.player('a').team[0].hp = 1;
    const AOE = [S('Aniquilar', 10, 'dmg', 10, 1, [], { aoe: true })];
    b.player('b').fighter.skills = AOE;
    fill(b, 'b');
    b.useSkill('b', 0);
    assert.ok(b.player('a').team[0].alive, 'A1 também renasceu');
    assert.equal(b.player('a').team[0].hp, 30);
    console.log('ok - duas marcas de renascimento no mesmo time, uma por lutador');
}
