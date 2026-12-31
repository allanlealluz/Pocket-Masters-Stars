// node test/controle-auto.test.mjs — personagem do JOGADOR sob Controle Mental usa habilidades sozinho.
// Só age depois da janela de 2s, só com habilidades dentro do teto e para quando o controle acaba.
import assert from 'node:assert/strict';
import { Battle } from '../js/engine/battle.js';
import { AutoControle } from '../js/engine/auto-controle.js';

const S = (name, cost, type, mult, hits, effects = [], extra = {}) =>
    ({ name, cost, type, mult, hits, critBonus: 0, critMult: 1, effects, ...extra });
const F = (id, name, hp, atk, skills, o = {}) => ({
    id, name, rarity: 'normal', role: 'Lutador', types: ['Neutro'], image: '', hp, maxHp: hp, atk, crit: 0, eva: 0, skills, ...o
});
const fill = (b, side) => { b.player(side).energy = 100; };
const CTRL = (cost = 50, duration = 10) => S('Controle mental', cost, 'debuff', 0, 0, [{ type: 'controle', target: 'enemy', duration }]);
const CHEAP = S('Golpe', 30, 'dmg', 1, 1);
const BIG = S('Ultimate', 80, 'dmg', 2, 1);

// --- 1) Controlado pelo jogador usa a habilidade automaticamente (e acerta a própria equipe) ---
{
    const a = F('a', 'Brigao', 80, 20, [CHEAP]);
    const e = F('e', 'Charmer', 100, 10, [CTRL(50, 10)]);
    const b = new Battle([a], [e], { seed: 9 });
    const ev = [];
    b.on(x => ev.push(x));
    fill(b, 'a'); fill(b, 'b');
    b.useSkill('b', 0);                       // inimigo aplica o controle no jogador
    const auto = new AutoControle(b, 'a', { seed: 42 });

    // Janela de 2s: ainda age normalmente — o piloto automático não dispara nada.
    for (let i = 0; i < 10; i++) { b.tick(100); auto.update(100); }
    assert.equal(b.player('a').fighter.hp, 80, 'durante a janela do controle o jogador não se machuca sozinho');
    assert.equal(ev.filter(x => x.type === 'skill' && x.side === 'a').length, 0, 'piloto não age na janela de 2s');

    // Depois de trancar: o piloto escolhe/usar a habilidade sozinho e o golpe cai no próprio time.
    let acted = 0;
    b.on(x => { if (x.type === 'skill' && x.side === 'a') acted++; });
    for (let i = 0; i < 100 && !b.winner; i++) { b.tick(100); auto.update(100); }
    assert.ok(acted >= 1, 'o personagem controlado usou habilidade sozinho');
    assert.ok(ev.some(x => x.type === 'damage' && x.side === 'a' && x.amount > 0), 'o golpe automático machucou o próprio lado');
    assert.ok(b.player('a').fighter.hp < 80 || b.winner === 'b', 'o controle agora tem consequência de verdade');
    console.log('ok - personagem do jogador usa habilidade automaticamente sob Controle Mental');
}

// --- 2) Respeita o teto de custo e para quando o controle termina ---
{
    const a = F('a', 'Brigao', 500, 20, [BIG]);
    const e = F('e', 'Charmer', 100, 10, [CTRL(40, 4)]);
    const b = new Battle([a], [e], { seed: 3 });
    fill(b, 'a'); fill(b, 'b');
    b.useSkill('b', 0);                       // teto 40E; Ultimate custa 80E
    const auto = new AutoControle(b, 'a', { seed: 7 });
    for (let i = 0; i < 80; i++) { b.tick(100); auto.update(100); }
    assert.equal(b.player('a').fighter.hp, 500, 'habilidade acima do teto não é conjurada pelo piloto');
    assert.equal(b.player('a').energy, 100, 'e não gasta energia tentando');
    console.log('ok - piloto automático respeita o teto de energia do controle');
}

// --- 3) Controle expira: o piloto para de jogar pelo jogador ---
{
    const a = F('a', 'Brigao', 500, 20, [CHEAP]);
    const e = F('e', 'Charmer', 100, 10, [CTRL(50, 4)]);
    const b = new Battle([a], [e], { seed: 5 });
    const casts = [];
    b.on(x => { if (x.type === 'skill' && x.side === 'a') casts.push(x.t); });
    fill(b, 'a'); fill(b, 'b');
    b.useSkill('b', 0);
    const auto = new AutoControle(b, 'a', { seed: 11 });
    for (let i = 0; i < 120; i++) { b.tick(100); auto.update(100); }
    assert.ok(casts.length >= 1, 'usou habilidade enquanto o controle estava ativo');
    assert.ok(casts.every(t => t < 4200), 'nenhuma habilidade automática depois de o controle expirar');
    console.log('ok - piloto automático só age enquanto o Controle Mental está ativo');
}
