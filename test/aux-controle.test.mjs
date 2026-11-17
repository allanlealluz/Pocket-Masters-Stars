// node test/aux-controle.test.mjs — Artefato de Controle: aplica o charme na ativação, dura enquanto o artefato estiver ativo.
// O usuário do artefato continua jogando normalmente (sem o preço do controle de skill); chefes imunes.
import assert from 'node:assert/strict';
import { Battle } from '../js/engine/battle.js';

const S = (name, cost, type, mult, hits, effects = [], extra = {}) =>
    ({ name, cost, type, mult, hits, critBonus: 0, critMult: 1, effects, ...extra });
const F = (id, name, hp, atk, skills, o = {}) => ({
    id, name, rarity: 'normal', role: 'Lutador', types: ['Neutro'], image: '', hp, maxHp: hp, atk, crit: 0, eva: 0, skills, ...o
});
const FILL = [S('Golpe', 30, 'dmg', 1, 1)];
const fill = (b, side) => { b.player(side).energy = 100; };
const AUX = { id: 'virote', name: 'Virote Delay', icon: '😵', duration: 5, chargeTime: 500,
    onUse: [{ type: 'controle', target: 'enemy', pending: 1 }] };
const useAux = (b, side) => b.useAux(side);

// --- 1) ativar o artefato charmeia o inimigo e o charme SOMEM ao expirar o artefato ---
{
    const b = new Battle([F('a', 'Charmer', 100, 10, [])], [F('e', 'Brigao', 80, 20, FILL)], { auxA: AUX });
    fill(b, 'a'); fill(b, 'b');
    b.player('a').aux.charge = 100;
    b.useAux('a');
    assert.equal(b.player('b').has('charmed'), true, 'o charme entrou no inimigo');
    assert.ok(b.player('b').mods.some(m => m.key === 'controle' && m.data?.paid === false), 'é o controle de artefato (sem preço pro dono)');
    b.tick(1000);                        // 0.5s depois: ainda valendo
    assert.equal(b.player('b').has('charmed'), true);
    b.tick(4100);                        // >5s: o artefato expirou
    assert.equal(b.player('b').has('charmed'), false, 'expirou com o artefato');
    assert.equal(b.player('b').mods.some(m => m.require = true), false, 'nenhum mod remanescente');
    console.log('ok - charme do artefato dura enquanto ele está ativo');
}

// --- 2) o dono do artefato NÃO sofre o preço (energia normal, habilidades normais) ---
{
    const a = F('a', 'Charmer', 100, 10, FILL);
    const e = F('e', 'Brigao', 80, 20, FILL);
    const b = new Battle([a], [e], { auxA: AUX });
    fill(b, 'a'); fill(b, 'b');
    b.player('a').aux.charge = 100;
    b.useAux('a');
    b.player('a').energy = 0;
    b.tick(1000);                        // regen normal (6/s); o controle não toma mente do dono
    assert.equal(Math.round(b.player('a').energy), 6, 'regen normal (sem o preço do controle de skill)');
    b.player('a').energy = 100;
    const ok = b.useSkill('a', 0);       // o dono continua jogando enquanto o artefato está ativo
    assert.equal(ok, true, 'o dono do artefato ainda usa habilidades');
    console.log('ok - artefato não trava o dono');
}

// --- 3) ofensiva do inimigo charmeado vai pro próprio time ---
{
    const b = new Battle([F('a', 'Charmer', 100, 10, [])], [F('e', 'Brigao', 80, 20, FILL), F('e2', 'Reserva', 80, 20, [])], { auxA: AUX });
    fill(b, 'a'); fill(b, 'b');
    b.player('a').aux.charge = 100;
    b.useAux('a');
    b.tick(1100);                        // 1s depois: saiu da janela de reação (pending 1s) → travou
    b.useSkill('b', 0);                  // o charmeado ataca a si mesmo
    assert.equal(b.player('b').team[0].hp, 60, 'o golpe do charmeado acertou nele mesmo');
    console.log('ok - charme do artefato inverte a ofensiva');
}

// --- 4) artefato contra chefes: chefes são imunes ---
{
    const boss = F('boss', 'Chefe', 999, 50, [], { boss: true });
    const b = new Battle([F('a', 'Charmer', 100, 10, [])], [boss], { auxA: AUX });
    fill(b, 'a'); fill(b, 'b');
    b.player('a').aux.charge = 100;
    b.useAux('a');
    assert.equal(b.player('b').has('charmed'), false, 'chefes imunes ao artefato');
    console.log('ok - chefes imunes ao artefato de controle');
}
