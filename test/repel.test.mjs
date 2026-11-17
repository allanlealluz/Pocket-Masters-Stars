// node test/repel.test.mjs — Empurrão: troca forçada do inimigo com trava de troca; não funciona em chefes.
import assert from 'node:assert/strict';
import { Battle } from '../js/engine/battle.js';

const S = (name, cost, type, mult, hits, effects = [], extra = {}) =>
    ({ name, cost, type, mult, hits, critBonus: 0, critMult: 1, effects, ...extra });
const F = (id, name, hp, atk, skills, o = {}) => ({
    id, name, rarity: 'normal', role: 'Lutador', types: ['Neutro'], image: '', hp, maxHp: hp, atk, crit: 0, eva: 0, skills, ...o
});
const LETHAL = [S('Golpe', 10, 'dmg', 10, 1)];
const t = (name, fn) => { fn(); console.log('ok -', name); };
const collect = (b) => { const list = []; b.on(e => list.push(e)); return list; };
const fill = (b, side) => { b.player(side).energy = 100; };

// --- 1) empurrão: a vítima sai, o próximo vivo entra e ela fica sem poder trocar ---
{
    const ATK = [S('Empurrao', 10, 'buff', 0, 0, [{ type: 'repel', target: 'enemy', swapLock: 4 }])];
    const a = F('a', 'Vento', 100, 10, ATK);
    const e1 = F('e1', 'Frente', 60, 10, []);
    const e2 = F('e2', 'Reserva', 60, 10, []);
    const b = new Battle([a], [e1, e2]);
    const ev = collect(b);
    fill(b, 'a');
    b.useSkill('a', 0);
    assert.equal(b.player('b').team[1].name, 'Reserva', 'a reserva entrou no lugar');
    assert.equal(b.player('b').active, 1);
    assert.equal(b.player('b').has('noSwitch'), true, 'a vítima ficou sem poder trocar');
    assert.ok(ev.some(e => e.type === 'repel'), 'emitido evento repel');
    // nem a vítima nem o time conseguem trocar com a trava ativa
    b.player('b').energy = 100;
    assert.equal(b.switchTo('b', 0), false, 'a trava bloqueia a troca de volta');
    console.log('ok - empurrão: troca forçada + trava de 4s');
}

// --- 2) empurrão em chefe: não faz nada (não tem reserva) ---
{
    const ATK = [S('Empurrao', 10, 'buff', 0, 0, [{ type: 'repel', target: 'enemy', swapLock: 4 }])];
    const a = F('a', 'Vento', 100, 10, ATK);
    const boss = F('boss', 'Chefe', 999, 50, [], { boss: true, mechanics: [{ type: 'pulse', every: 5, effects: [] }] });
    const b = new Battle([a], [boss]);
    fill(b, 'a');
    b.useSkill('a', 0);
    assert.equal(b.player('b').active, 0, 'o chefe não troca');
    assert.equal(b.player('b').has('noSwitch'), false, 'nem a trava é aplicada');
    console.log('ok - empurrão: chefe imune');
}

// --- 3) empurrão em time de 1 (sem reserva): não faz nada ---
{
    const ATK = [S('Empurrao', 10, 'buff', 0, 0, [{ type: 'repel', target: 'enemy', swapLock: 4 }])];
    const a = F('a', 'Vento', 100, 10, ATK);
    const solo = F('solo', 'Solo', 60, 10, []);
    const b = new Battle([a], [solo]);
    fill(b, 'a');
    b.useSkill('a', 0);
    assert.equal(b.player('b').active, 0);
    assert.equal(b.player('b').has('noSwitch'), false);
    console.log('ok - empurrão: sem reserva, sem efeito');
}

// --- 4) Protetor continua valendo na reserva (e desviando o dano para ele) ---
{
    const PROT = [S('Protetor', 0, 'buff', 0, 0, [{ type: 'protector', target: 'self', share: 1, reduce: 0, duration: 30 }])];
    const a1 = F('a1', 'Guarda', 100, 10, PROT);
    const a2 = F('a2', 'Fofinha', 80, 10, []);
    const e = F('e', 'Brigao', 300, 50, LETHAL);
    const b = new Battle([a1, a2], [e]);
    fill(b, 'a'); fill(b, 'b');
    b.useSkill('a', 0);                       // a1 se declara protetor
    assert.ok(b.player('a').mods.some(m => m.key === 'protector'), 'marca aplicada');
    b.switchTo('a', 1);                       // a1 SAI para a reserva
    assert.equal(b.player('a').active, 1);
    assert.ok(b.player('a').mods.some(m => m.key === 'protector'), 'a marca continua na reserva');
    b.useSkill('b', 0);                       // o inimigo golpeia a2
    const a2f = b.player('a').team[1];
    const a1f = b.player('a').team[0];
    assert.equal(a2f.hp, a2f.maxHp, 'a2 não levou dano — tudo foi para o protetor');
    assert.ok(a1f.hp < a1f.maxHp, `a1 ${a1f.hp}/${a1f.maxHp} recebeu o dano desviado`);
    console.log('ok - protetor: continua na reserva e recebe o dano');
}

// --- 5) Muralha continua valendo na reserva (as cargas não somem na troca) ---
{
    const WALL = [S('Muralha', 0, 'buff', 0, 0, [{ type: 'bulwark', target: 'self', duration: 30, reducePerHit: 20, maxStacks: 5, maxReduce: 100 }])];
    const a = F('a', 'Muralha', 100, 10, WALL);
    const a2 = F('a2', 'Fofinha', 80, 10, []);
    const e = F('e', 'Brigao', 300, 20, [S('Soco', 10, 'dmg', 0.5, 1)], );
    const b = new Battle([a, a2], [e]);
    fill(b, 'a'); fill(b, 'b');
    b.useSkill('a', 0);
    b.useSkill('b', 0);                       // a leva um golpe: acumula 1 carga
    b.switchTo('a', 1);                       // a SAI para a reserva
    const bw = b.player('a').mods.find(m => m.key === 'bulwark');
    assert.ok(bw, 'a muralha continua na reserva');
    assert.equal(bw.data.stacks, 1, 'as cargas continuam contando');
    console.log('ok - muralha: persiste na reserva com as cargas');
}
