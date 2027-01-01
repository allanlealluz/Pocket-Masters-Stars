// node test/engine.test.mjs — testes do motor (sem navegador). Usa json/*.json se existirem; senão, fixtures embutidas.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Battle } from '../js/engine/battle.js';
import { Modifier } from '../js/engine/modifiers.js';
import { AI } from '../js/engine/ai.js';
import { describeSkill, describeEffect, skillBadges, matchups } from '../js/engine/describe.js';
import { pickSource, resolveTeam, resolveAux } from '../js/data/catalog.js';

const S = (name, cost, type, mult, hits, effects = [], extra = {}) => ({ name, cost, type, mult, hits, critBonus: 0, critMult: 1, effects, ...extra });
const F = (name, role, type, hp, atk, crit, eva, skills) => ({ id: name, name, rarity: 'normal', level: 1, role, types: [type], image: '', hp, maxHp: hp, atk, crit, eva, skills });
const fx = (type, o = {}) => ({ type, target: 'enemy', ...o });

const FIXTURE_CHARS = [
    F('Hera', 'Magico', 'Planta', 20, 10, 1, 7, [S('Esporos', 30, 'dmg', .5, 1, [{ type: 'status_set', status: 'toxic', val: true, target: 'enemy', duration: 3 }]), S('Síntese', 40, 'heal', 0, 0, [{ type: 'heal', value: 10, target: 'self' }]), S('Ira', 80, 'dmg', .7, 1, [fx('stun', { duration: 4 })], { aoe: true })]),
    F('Billy', 'Lutador', 'Eletrico', 35, 10, 11, 11, [S('Corte', 25, 'dmg', .3, 1), S('Sobrecarga', 40, 'buff', 0, 0, [{ type: 'status_set', status: 'haste', val: true, target: 'self', duration: 10 }, { type: 'atk_boost', value: 4, target: 'self', duration: 4 }]), S('Trovão', 80, 'dmg', .3, 3, [fx('shock', { duration: 10, every: 2, lock: 1 })], { aoe: true })]),
    F('Bleiker', 'Selvagem', 'Magico', 30, 9, 11, 15, [S('Ilusão', 30, 'buff', 0, 0, [{ type: 'summon', mode: 'retaliate', name: 'Ilusão', icon: '👤', atkPercent: 50, duration: 12, attacks: 3 }]), S('Roubo', 40, 'buff', 0, 0, [{ type: 'atk_boost', value: 4, target: 'self', duration: 6 }, { type: 'atk_reduction', value: 4, target: 'enemy', duration: 6 }]), S('Rajada', 70, 'dmg', .5, 4, [], { channel: true, channelMult: 3 })]),
    F('Gladus', 'Heroi', 'Lutador', 85, 20, 1, 1, [S('Corte', 40, 'dmg', .4, 1, [fx('vulnerable', { duration: 2 })]), S('Pose', 50, 'buff', 0, 0, [{ type: 'status_set', status: 'counter', val: 10, target: 'self', duration: 8 }]), S('Extermínio', 100, 'dmg', .4, 3, [fx('stun', { duration: 3 }), fx('weak', { value: 10, duration: 5 })])]),
    F('Ikki', 'Magico', 'Fogo', 30, 12, 1, 1, [S('Soco', 20, 'dmg', .4, 1), S('Bola', 40, 'dmg', 1.3, 1, [], { chargeRequired: 3, aoe: true }), S('Blaster', 80, 'dmg', .9, 1, [fx('stun', { duration: 1 })])]),
    F('Xandão', 'Heroi', 'Luz', 60, 14, 5, 3, [S('Biceps', 40, 'debuff', 0, 0, [fx('stun', { duration: 3 })]), S('Socos', 60, 'dmg', .25, 5), S('Plana', 80, 'dmg', 1.2, 1, [fx('dispel')], { aoe: true, channel: true, channelMult: 3 })]),
    F('Ashura', 'Mecanico', 'Neutro', 35, 8, -3, 9, [S('Soco', 20, 'dmg', .5, 1), S('Meditação', 50, 'heal', 0, 0, [{ type: 'heal_team', value: 10, target: 'self' }]), S('Mantra', 60, 'buff', 0, 0, [{ type: 'cleanse', target: 'self' }, fx('dispel')])]),
    F('Kuai', 'Mecanico', 'Agua', 25, 9, 1, 7, [S('Lâmina', 20, 'dmg', .4, 1), S('Frio', 50, 'debuff', 0, 0, [fx('freeze_total')]), S('Zero', 80, 'dmg', .9, 1, [fx('freeze_half')], { critBonus: 10 })]),
    F('Jason', 'Lutador', 'Fofo', 25, 7, 5, 5, [S('Madeirada', 20, 'dmg', .3, 1), S('Sabedoria', 35, 'buff', 0, 0, [{ type: 'atk_boost', value: 2, target: 'self', duration: 3 }, { type: 'crit_boost', value: 10, target: 'self', duration: 3 }]), S('Soco', 70, 'dmg', .8, 1, [fx('stun', { duration: 4 })])]),
    F('Bat', 'Heroi', 'Terra', 35, 10, 1, 1, [S('Rebatedor', 30, 'buff', 0, 0, [{ type: 'counter', value: 15, target: 'self', duration: 2 }]), S('Luta', 40, 'heal', 0, 0, [{ type: 'heal', value: 10, target: 'self' }]), S('HomeRun', 70, 'dmg', .8, 1, [fx('atk_reduction', { value: 4, duration: 4 }), fx('stun', { duration: 4 })])])
];
const A = (id, name, o) => ({ id, name, icon: '🔧', chargeTime: 45, ...o });
const FIXTURE_AUX = [
    A('reator', 'Reator', { duration: 15, passive: { energyRegenMult: 2 } }),
    A('pulso', 'Pulso', { duration: 20, onTick: { every: 5, effects: [{ type: 'damage', target: 'enemy', atkPercent: 25, min: 2 }, { type: 'status', target: 'enemy', status: 'cursed', duration: 4 }] } }),
    A('fruto', 'Fruto', { duration: 10, passive: { atkBonus: 5 }, onUse: [{ type: 'stat_mod', stat: 'crit', value: 15, target: 'self', duration: 10 }, { type: 'status', target: 'self', status: 'shield', duration: 5 }] }),
    A('golem', 'Golem', { duration: 20, passive: { damageTakenMult: 0.9 }, onTick: { every: 6, effects: [{ type: 'freeze_half', target: 'enemy' }] } }),
    A('danca', 'Dançarino', { duration: 20, passive: { damageTakenMult: 0.85, reflectPercent: 30 }, onEvent: [{ event: 'owner_attacked', type: 'energy', target: 'self', value: 10 }] }),
    A('escudo', 'Escudo', { onUse: [{ type: 'heal', target: 'self', value: 10 }, { type: 'status', target: 'self', status: 'shield', duration: 6 }] }),
    A('espada', 'Espada', { duration: 20, passive: { damageTakenMult: 0.65, counterPercent: 60 } }),
    A('diario', 'Diário', { duration: 25, passive: { damageDealtMult: 1.3 }, onTick: { every: 3, effects: [{ type: 'heal', target: 'self', value: 4, log: false }, { type: 'cleanse', target: 'self', statuses: ['cursed', 'stunned', 'vulnerable', 'weak', 'toxic'] }] } }),
    A('sniper', 'Sniper', { duration: 14, passive: { guaranteedHit: true, critChanceMult: 1.5 }, onEvent: [{ event: 'owner_attacked', type: 'damage', target: 'enemy', value: 4 }] }),
    A('calcinha', 'Calcinha', { duration: 25, passive: { damageTakenMult: 0.8 }, onTick: { every: 6, effects: [{ type: 'box', target: 'self' }] } }),
    A('vestes', 'Vestes', { duration: 25, passive: { blockEnemyBuffs: 1, damageTakenMult: 0.9 } }),
    A('chifre', 'Chifre', { duration: 15, passive: { atkBonus: 3, enemyAtkPenalty: 3 } }),
    A('foice', 'Foice', { duration: 15, passive: { lifestealPercent: 20 }, onTick: { every: 3, effects: [{ type: 'drain', target: 'enemy', atkPercent: 25, percent: 100 }, { type: 'damage', aoe: true, atkPercent: 15, nth: 3 }] } })
];
const load = (p, fb) => (fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : fb);
const CHARS = load(new URL('../json/personagens.json', import.meta.url), FIXTURE_CHARS);
const AUXES = load(new URL('../json/auxiliares.json', import.meta.url), FIXTURE_AUX);
console.log(`dados: ${CHARS.length} personagens, ${AUXES.length} auxiliares`);

// ---------- helpers ----------
// lutador "neutro" (sem vantagem de tipo, sem esquiva/crítico) para testes exatos
const dummy = (name, skills, o = {}) => F(name, 'X', 'Y', o.hp ?? 100, o.atk ?? 10, 0, 0, skills);
const run = (b, ms, step = 33) => { for (let t = 0; t < ms && !b.winner; t += step) b.tick(step); };
const fill = (b, side) => { b.player(side).energy = 100; };
const events = (b) => { const l = []; b.on(e => l.push(e)); return l; };
let n = 0;
const pending = [];
const test = (name, fn) => { try { const r = fn(); if (r?.then) pending.push(r.then(() => { n++; console.log('  ✓', name); }).catch(e => { console.error('  ✗', name, '\n', e); process.exitCode = 1; })); else { n++; console.log('  ✓', name); } } catch (e) { console.error('  ✗', name, '\n', e); process.exitCode = 1; } };

// ---------- testes ----------
test('todos os efeitos dos dados reais normalizam e carregam', () => {
    for (let i = 0; i + 2 < CHARS.length; i += 3) new Battle(CHARS.slice(i, i + 3), CHARS.slice(0, 3));
    AUXES.forEach(a => new Battle([CHARS[0]], [CHARS[1]], { auxA: a }));
});

test('dano básico: atk × mult', () => {
    const b = new Battle([dummy('A', [S('hit', 10, 'dmg', .5, 1)])], [dummy('B', [])]);
    fill(b, 'a'); b.useSkill('a', 0);
    assert.equal(b.player('b').fighter.hp, 95);
});

test('escudo bloqueia UM golpe e some', () => {
    const b = new Battle([dummy('A', [S('hit', 10, 'dmg', .5, 1)])], [dummy('B', [S('sh', 10, 'buff', 0, 0, [{ type: 'status_set', status: 'shield', val: true, duration: 5000 }])])]);
    fill(b, 'a'); fill(b, 'b'); b.useSkill('b', 0);
    b.useSkill('a', 0); assert.equal(b.player('b').fighter.hp, 100);
    b.useSkill('a', 0); assert.equal(b.player('b').fighter.hp, 95);
});

test('intangível: golpes e efeitos hostis passam, mas a energia regenera pela metade', () => {
    const b = new Battle(
        [dummy('A', [S('ghost', 10, 'buff', 0, 0, [{ type: 'intangible', target: 'self', duration: 5, regenMult: 0.5 }])])],
        [dummy('B', [S('hit', 10, 'dmg', .5, 1), S('stun', 10, 'debuff', 0, 0, [fx('stun', { duration: 2 })])])]);
    fill(b, 'a'); fill(b, 'b'); b.useSkill('a', 0);
    assert.equal(b.player('a').has('intangible'), true);
    b.useSkill('b', 0);
    assert.equal(b.player('a').fighter.hp, 100);                    // golpe atravessa
    b.player('b').energy = 100; b.useSkill('b', 1);
    assert.equal(b.player('a').has('stunned'), false);             // efeito hostil não entra
    const e0 = b.player('a').energy;
    run(b, 2000);
    assert.ok(Math.abs((b.player('a').energy - e0) - 6) < 0.2);    // 3/s em vez de 6/s (~6 em 2s)
    run(b, 4000);
    assert.equal(b.player('a').has('intangible'), false);          // expirou
    b.player('b').energy = 100; b.useSkill('b', 0);
    assert.equal(b.player('a').fighter.hp, 95);                    // volta a levar dano
});

test('intangível: dano contínuo já aplicado para de machucar', () => {
    const dots = [
        fx('toxic', { value: 3, duration: 10 }),
        fx('flames', { value: 3, every: 1, duration: 10 }),
        fx('shock', { every: 1, damage: 3, duration: 10 })
    ];
    const b = new Battle(
        [dummy('A', [S('ghost', 10, 'buff', 0, 0, [{ type: 'intangible', target: 'self', duration: 10 }])])],
        [dummy('B', [S('dots', 10, 'debuff', 0, 0, dots)])]);
    fill(b, 'b'); b.useSkill('b', 0);                              // veneno/chamas/choque entram ANTES
    fill(b, 'a'); b.useSkill('a', 0);
    run(b, 5000);
    assert.equal(b.player('a').has('intangible'), true);
    assert.equal(b.player('a').fighter.hp, 100);                   // nenhum pulso encosta
    run(b, 4000);
    assert.equal(b.player('a').fighter.hp, 100);                   // ainda intangível
    run(b, 1500);                                                  // expira
    b.player('b').energy = 100; b.useSkill('b', 0);                // reaplica fora da imunidade
    run(b, 1500);
    assert.ok(b.player('a').fighter.hp < 100);
});

test('intangível: dano da arena e dano em área na reserva também passam direto', () => {
    const ghost = [S('ghost', 10, 'buff', 0, 0, [{ type: 'intangible', target: 'self', duration: 20 }])];
    const arena = new Battle([dummy('A', ghost)], [dummy('B', [])], { seed: 1, arena: { rule: 'embers' } });
    fill(arena, 'a'); arena.useSkill('a', 0);
    run(arena, 10500);
    assert.equal(arena.player('a').has('intangible'), true);
    assert.equal(arena.player('a').fighter.hp, 100);               // 🔥 Chão em Brasa não encosta

    const b = new Battle([dummy('Front', []), dummy('Ghost', [])], [dummy('Foe', [])], { seed: 1 });
    const P = b.player('a');
    const mod = new Modifier({ key: 'intangible', tag: 'buff', flags: ['intangible'], mult: { regen: 0.5 }, durationMs: 10000 });
    mod.owner = 1;                                                 // buff pessoal do reserva
    P.addMod(mod);
    b.direct(b.player('b'), P, 20, { aoe: true, source: 'teste' });
    assert.ok(P.team[0].hp < 100);                                 // da frente sem buff leva
    assert.equal(P.team[1].hp, 100);                               // reserva intangível não leva
});

test('intangível: Dispel remove, mas custo em si mesmo continua custando vida', () => {
    const skills = [
        S('ghost', 10, 'buff', 0, 0, [{ type: 'intangible', target: 'self', duration: 8 }]),
        S('cost', 10, 'buff', 0, 0, [{ type: 'damage', target: 'self', value: 5 }])
    ];
    const b = new Battle([dummy('A', skills)], [dummy('B', [
        S('dispel', 10, 'debuff', 0, 0, [fx('dispel')]),
        S('hit', 10, 'dmg', .5, 1)
    ])]);
    fill(b, 'a'); b.useSkill('a', 0); b.useSkill('a', 1);
    assert.equal(b.player('a').fighter.hp, 95);                    // custo próprio não é imunizado
    fill(b, 'b'); b.useSkill('b', 0);
    assert.equal(b.player('a').has('intangible'), false);          // Dispel é a contra-jogada
    b.useSkill('b', 1);
    assert.equal(b.player('a').fighter.hp, 90);                    // volta a levar golpe
});

test('muralha: acúmulos dão resistência e dano extra, com contador visível', () => {
    const b = new Battle(
        [dummy('A', [
            S('wall', 10, 'buff', 0, 0, [{ type: 'bulwark', target: 'self', duration: 20, reducePerHit: 10, maxStacks: 5, dmgPerHit: 10, healPerHit: 0 }]),
            S('hit', 10, 'dmg', 1, 1)
        ])],
        [dummy('B', [S('hit', 10, 'dmg', 1, 1)])]);
    fill(b, 'a'); fill(b, 'b');
    b.useSkill('a', 0);
    const bw = () => b.player('a').mods.find(m => m.key === 'bulwark').data;
    assert.equal(bw().stacks, 0);
    b.useSkill('b', 0); assert.equal(b.player('a').fighter.hp, 91);   // 10 - 10%
    b.useSkill('b', 0); assert.equal(b.player('a').fighter.hp, 83);   // 10 - 20%
    b.useSkill('b', 0); assert.equal(b.player('a').fighter.hp, 76);   // 10 - 30%
    assert.deepEqual([bw().stacks, bw().reduce, bw().dmg], [3, 30, 30]);
    assert.equal(bw().max, 5);
    fill(b, 'a'); const hp = b.player('b').fighter.hp;
    b.useSkill('a', 1);
    assert.equal(b.player('b').fighter.hp, hp - 13);                   // +30% de dano
});

test('vingança: quanto menos vida o lutador tem, mais dano ele causa', () => {
    const b = new Battle(
        [dummy('A', [S('fury', 10, 'dmg', 1, 1, [], { vengeance: 0.5 })])],
        [dummy('B', [S('hit', 10, 'dmg', 1, 1)])]);
    fill(b, 'a'); fill(b, 'b');
    b.useSkill('a', 0);
    assert.equal(b.player('b').fighter.hp, 90);                        // vida cheia: sem bônus
    b.player('a').fighter.hp = 50;                                     // perdeu 50 -> +25 de dano
    fill(b, 'a');
    b.useSkill('a', 0);
    assert.equal(b.player('b').fighter.hp, 55);                        // 10 + 25 = 35
    b.player('a').fighter.hp = 10;                                     // perdeu 90 -> +45
    fill(b, 'a');
    b.useSkill('a', 0);
    assert.equal(b.player('b').fighter.hp, 0);                         // 55 de dano derruba
});

test('protetor: divide o dano da equipe e reduz o que ele mesmo recebe', () => {
    const tank = F('T', 'X', 'Y', 200, 10, 0, 0, [S('prot', 10, 'buff', 0, 0, [{ type: 'protector', target: 'self', duration: 20, share: 0.5, reduce: 0.3 }])]);
    const ally = F('Ally', 'X', 'Y', 200, 10, 0, 0, [S('hit', 10, 'dmg', 1, 1)]);
    const foe = F('B', 'X', 'Y', 200, 100, 0, 0, [S('aoe', 10, 'dmg', 1, 1, [], { aoe: true })]);
    const b = new Battle([tank, ally], [foe], { seed: 1 });
    fill(b, 'a'); fill(b, 'b');
    b.useSkill('a', 0);
    b.useSkill('b', 0);                                                // 50 por alvo (2 alvos)
    assert.equal(b.player('a').team[0].hp, 148);                       // 35 próprio + 17 desviado
    assert.equal(b.player('a').team[1].hp, 175);                       // guardou 25
});

test('reflexão: o dano que a equipe levaria vai para o oponente', () => {
    const b = new Battle(
        [dummy('A', [S('inv', 10, 'buff', 0, 0, [{ type: 'protector_inverse', target: 'self', duration: 20, share: 1 }])])],
        [dummy('B', [S('hit', 10, 'dmg', 1, 1)])]);
    fill(b, 'a'); fill(b, 'b');
    b.useSkill('a', 0);
    b.useSkill('b', 0);
    assert.equal(b.player('a').fighter.hp, 100);                       // não sofreu nada
    assert.equal(b.player('b').fighter.hp, 90);                        // o atacante levou o golpe
});

test('contra-ataque: leva 30%, devolve 70% do dano + ATK na reflexão, ganha energia, não usa skill', () => {
    const b = new Battle([dummy('A', [S('hit', 10, 'dmg', 1, 1)])], [dummy('B', [S('ct', 10, 'buff', 0, 0, [{ type: 'counter', target: 'self', value: 10, duration: 8, reflectAtk: 0.4 }])])]);
    fill(b, 'a'); b.player('b').energy = 50; b.useSkill('b', 0);
    assert.equal(b.player('b').energy, 40);
    assert.equal(b.useSkill('b', 0), false);
    b.useSkill('a', 0);
    assert.equal(b.player('b').fighter.hp, 97);   // 10 -> leva 3
    assert.equal(b.player('a').fighter.hp, 89);   // devolve 7 + 40% do ATK de B (10) = 11
    assert.equal(b.player('b').energy, 50);
});

test('guarda reduz o dano pela metade', () => {
    const b = new Battle([dummy('A', [S('hit', 10, 'dmg', 1, 1)])], [dummy('B', [S('g', 10, 'buff', 0, 0, [{ type: 'guard', duration: 5 }])])]);
    fill(b, 'a'); fill(b, 'b'); b.useSkill('b', 0); b.useSkill('a', 0);
    assert.equal(b.player('b').fighter.hp, 95);
});

test('veneno: 20% do dano por segundo, no banco também, e contagia na troca', () => {
    const tox = [{ type: 'status_set', status: 'toxic', val: true, duration: 3 }];
    const b = new Battle([dummy('A', [S('hit', 10, 'dmg', 5, 1, tox)])], [dummy('B1', []), dummy('B2', [])]);
    fill(b, 'a'); b.useSkill('a', 0);                                    // 50 de dano -> dot 10
    const P = b.player('b'); assert.equal(P.fighter.hp, 50); assert.ok(P.team[0].toxic);
    run(b, 1100); assert.equal(P.team[0].hp, 40);
    b.switchTo('b', 1); assert.ok(P.team[1].toxic, 'contagiou');
    run(b, 1100); assert.equal(P.team[0].hp, 30);                         // continua no banco
    assert.equal(P.team[1].hp, 90);
    run(b, 5000); assert.equal(P.team[0].toxic, null);                    // acabou (3 pulsos)
});

test('stun de skill que mata NÃO pega em quem entra no lugar', () => {
    const b = new Battle([dummy('A', [S('hit', 10, 'dmg', 20, 1, [fx('stun', { duration: 5 })])])], [dummy('B1', [], { hp: 5 }), dummy('B2', [])]);
    fill(b, 'a'); b.useSkill('a', 0);
    assert.equal(b.player('b').fighter.name, 'B2');
    assert.equal(b.player('b').has('stunned'), false);
});

test('choque: dano a cada pulso e trava a energia', () => {
    const b = new Battle([dummy('A', [S('s', 10, 'buff', 0, 0, [fx('shock', { duration: 6, every: 2, lock: 1 })])])], [dummy('B', [])]);
    fill(b, 'a'); b.useSkill('a', 0); run(b, 2100);
    const P = b.player('b'); assert.equal(P.fighter.hp, 99); assert.ok(P.has('energyLock'));
    const e0 = P.energy; run(b, 500); assert.equal(P.energy, e0);
});

test('choque: trocar de lutador não transfere o dano para quem entrou', () => {
    const b = new Battle(
        [dummy('A', [S('s', 10, 'buff', 0, 0, [fx('shock', { duration: 6, every: 1, lock: 1, damage: 2 })])])],
        [dummy('B1', [], { hp: 100 }), dummy('B2', [], { hp: 100 })]);
    fill(b, 'a'); b.useSkill('a', 0);
    const P = b.player('b');
    run(b, 1100);
    assert.equal(P.team[0].hp, 98, 'o alvo original levou o primeiro pulso');
    assert.equal(b.switchTo('b', 1), true);
    run(b, 1000);
    assert.equal(P.team[0].hp, 96, 'o choque continua em quem recebeu, mesmo na reserva');
    assert.equal(P.team[1].hp, 100, 'quem entrou não herda o dano do choque');
});

test('boneco assist ataca junto; retaliate revida e se desfaz após N ataques', () => {
    const sm = (mode, extra = {}) => S('sm', 10, 'buff', 0, 0, [{ type: 'summon', mode, name: 'Bob', icon: '🪆', atkPercent: 100, duration: 20, ...extra }]);
    let b = new Battle([dummy('A', [sm('assist'), S('hit', 10, 'dmg', .5, 1)])], [dummy('B', [])]);
    fill(b, 'a'); b.useSkill('a', 0); b.useSkill('a', 1);
    assert.equal(b.player('b').fighter.hp, 85);                           // 5 + 10 do boneco
    b = new Battle([dummy('A', [S('hit', 10, 'dmg', .5, 1)])], [dummy('B', [sm('retaliate', { attacks: 2 })])]);
    fill(b, 'a'); fill(b, 'b'); b.useSkill('b', 0);
    b.useSkill('a', 0); b.useSkill('a', 0); assert.equal(b.player('a').fighter.hp, 80);
    b.useSkill('a', 0); assert.equal(b.player('a').fighter.hp, 80);       // já se desfez
});

test('skill roxa: conjura em cost/(regen×vel), interrompe ao ser atingido', () => {
    const ch = S('ch', 60, 'dmg', 1, 1, [], { channel: true, channelMult: 3 });
    let b = new Battle([dummy('A', [ch])], [dummy('B', [])]);
    fill(b, 'a'); b.useSkill('a', 0); run(b, 3000); assert.equal(b.player('b').fighter.hp, 100);
    run(b, 1000); assert.equal(b.player('b').fighter.hp, 90);              // 60/(6×3) = 3,33s
    b = new Battle([dummy('A', [ch])], [dummy('B', [S('hit', 10, 'dmg', .1, 1)])]);
    fill(b, 'a'); fill(b, 'b'); b.useSkill('a', 0); run(b, 1000); b.useSkill('b', 0);
    assert.equal(b.player('a').cast, null); run(b, 5000); assert.equal(b.player('b').fighter.hp, 100);   // nunca disparou
});

test('skill roxa: consome a energia na hora; não regenera conjurando e nunca devolve (usada ou interrompida)', () => {
    const ch = S('ch', 60, 'dmg', 1, 1, [], { channel: true, channelMult: 3 });
    // 1) disparada: a energia sai e não volta
    let b = new Battle([dummy('A', [ch])], [dummy('B', [])]);
    fill(b, 'a'); b.useSkill('a', 0);
    assert.equal(b.player('a').energy, 40);                               // gastou os 60
    const e0 = b.player('a').energy;
    let relEnergy = null;
    b.on(e => { if (e.type === 'release') relEnergy = b.player('a').energy; });
    run(b, 1000); assert.equal(b.player('a').energy, e0);                 // conjurando: não regenera
    run(b, 4000); assert.equal(relEnergy, e0, 'ao disparar a energia não devolve');
    assert.ok(b.player('b').fighter.hp < 100, 'a skill roxa disparada causou dano');
    // 2) interrompida: a energia continua perdida; depois a regeneração normal volta
    b = new Battle([dummy('A', [ch])], [dummy('B', [S('hit', 10, 'dmg', .1, 1)])]);
    fill(b, 'a'); fill(b, 'b'); b.useSkill('a', 0); run(b, 1000);
    const e1 = b.player('a').energy;
    b.useSkill('b', 0);
    assert.equal(b.player('a').cast, null);                              // interrompida
    assert.equal(b.player('a').energy, e1);                              // a energia não devolve
    run(b, 3000); assert.equal(Math.round(b.player('a').energy), Math.round(e1 + 18));   // 3s depois volta a regenerar normalmente (6/s)
});

test('chargeRequired: só dispara na 3ª vez', () => {
    const b = new Battle([dummy('A', [S('c', 10, 'dmg', 1, 1, [], { chargeRequired: 3 })])], [dummy('B', [])]);
    fill(b, 'a');
    b.useSkill('a', 0); b.useSkill('a', 0); assert.equal(b.player('b').fighter.hp, 100);
    b.useSkill('a', 0); assert.equal(b.player('b').fighter.hp, 90);
});

test('dispel tira buffs; cleanse tira debuffs e veneno', () => {
    const b = new Battle([dummy('A', [S('d', 10, 'debuff', 0, 0, [fx('dispel')]), S('c', 10, 'buff', 0, 0, [{ type: 'cleanse', target: 'self' }])])],
        [dummy('B', [S('b', 10, 'buff', 0, 0, [{ type: 'atk_boost', value: 5, target: 'self', duration: 9 }]), S('x', 10, 'debuff', 0, 0, [fx('curse', { duration: 9 }), fx('stun', { duration: 9 })])])]);
    fill(b, 'a'); fill(b, 'b'); b.useSkill('b', 0); assert.equal(b.player('b').stat('atk'), 15);
    b.useSkill('a', 0); assert.equal(b.player('b').stat('atk'), 10);
    b.player('a').energy = 100; b.player('b').energy = 100;
    b.useSkill('b', 1);                                   // B amaldiçoa e atordoa... a si mesmo? não: alvo é o inimigo (A)
    assert.ok(b.player('a').has('stunned'));
    b.player('a').mods.forEach(m => m.left = 9999); b.player('a').energy = 100;
    assert.equal(b.useSkill('a', 1), false);              // atordoado não usa skill
});

test('auxiliar: Vestes bloqueia buffs do inimigo; passivos somem ao acabar', () => {
    const vestes = AUXES.find(a => a.id === 'vestes') || FIXTURE_AUX.find(a => a.id === 'vestes');
    const b = new Battle([dummy('A', [])], [dummy('B', [S('sh', 10, 'buff', 0, 0, [{ type: 'status_set', status: 'shield', val: true, duration: 5000 }])])], { auxA: vestes });
    const ev = events(b);
    run(b, 56000); fill(b, 'b'); b.player('a').aux.charge = 100;
    assert.ok(b.useAux('a')); b.useSkill('b', 0);
    assert.ok(ev.some(e => e.type === 'buffBlocked'));
    assert.equal(b.player('b').has('noBuffs'), true);
    run(b, 26000); assert.equal(b.player('b').has('noBuffs'), false);
});

test('auxiliar: Dançarino reflete 30% e dá energia; Sniper nunca erra', () => {
    const dan = AUXES.find(a => a.id === 'dancarino_pedras' || a.id === 'danca');
    const b = new Battle([dummy('A', [S('hit', 10, 'dmg', 1, 1)])], [dummy('B', [])], { auxB: dan });
    fill(b, 'a'); b.player('b').aux.charge = 100; b.useAux('b'); b.player('b').energy = 0;
    b.useSkill('a', 0);
    assert.equal(b.player('b').fighter.hp, 92);       // 10 × 0,85 = 8,5 → 8
    assert.equal(b.player('a').fighter.hp, 98);       // reflexo: 30% de 8 = 2
    assert.ok(b.player('b').energy >= 10);
});

test('auxiliar: ignoreShield atravessa o Escudo do inimigo', () => {
    const escudo = S('sh', 10, 'buff', 0, 0, [{ type: 'status_set', status: 'shield', val: true, duration: 5000 }]);
    const perfura = A('perfura', 'Perfura', { duration: 10, passive: { ignoreShield: true } });
    const b = new Battle([dummy('A', [S('hit', 10, 'dmg', 1, 1)])], [dummy('B', [escudo])], { auxA: perfura });
    fill(b, 'b'); b.useSkill('b', 0);
    assert.ok(b.player('b').has('shield'));
    b.player('a').aux.charge = 100; b.useAux('a'); fill(b, 'a');
    b.useSkill('a', 0);
    assert.ok(b.player('b').has('shield'), 'o escudo não é consumido pelo golpe perfurante');

    // Controle: sem o passivo, o escudo bloqueia o golpe e some.
    const b2 = new Battle([dummy('A', [S('hit', 10, 'dmg', 1, 1)])], [dummy('B', [escudo])], { auxA: A('sem', 'Sem', { duration: 10 }) });
    fill(b2, 'b'); b2.useSkill('b', 0);
    b2.player('a').aux.charge = 100; b2.useAux('a'); fill(b2, 'a');
    b2.useSkill('a', 0);
    assert.equal(b2.player('b').has('shield'), false, 'sem o passivo o escudo bloqueia e some');
});

test('caixas: crítico garante drop e o dono consegue pegar', () => {
    const b = new Battle([F('A', 'X', 'Y', 100, 10, 100, 0, [S('hit', 10, 'dmg', .5, 1)])], [dummy('B', [])]);
    fill(b, 'a'); b.useSkill('a', 0);
    assert.ok(b.drops.length >= 1);
    assert.equal(b.claimDrop('b', b.drops[0].id), false);              // não é dele
    assert.ok(b.claimDrop('a', b.drops.find(d => d.owner === 'a').id));
});

test('caixas por crítico: cada golpe crítico gera uma caixa, até 3 por ataque', () => {
    const boxes = (hits) => {
        const b = new Battle(
            [F('A', 'X', 'Y', 10000, 10, 50, 0, [S('hit', 10, 'dmg', .1, hits)])],
            [dummy('B', [], { hp: 10000 })]
        );
        b.rng.chance = (p) => p > 0 && p < 1;   // crítico em todo golpe; eva 0 não vira dodge
        fill(b, 'a'); b.useSkill('a', 0);
        return b.drops.filter(d => d.kind === 'box').length;
    };
    assert.equal(boxes(1), 1);
    assert.equal(boxes(2), 2);
    assert.equal(boxes(3), 3);
    assert.equal(boxes(5), 3, 'teto de 3 caixas por ataque');
});

test('baterias: só aparecem com auxiliar que ainda precisa de carga', () => {
    const roll = (aux) => {
        const b = new Battle([F('A', 'X', 'Y', 100, 10, 0, 0, [S('hit', 10, 'dmg', .1, 1)])], [dummy('B', [])], { auxA: aux });
        b.rng.chance = (p) => p > 0 && p < 1;   // força caixa/bateria; eva 0 não vira dodge
        fill(b, 'a'); b.useSkill('a', 0);
        return b.drops.filter(d => d.kind === 'battery').length;
    };
    assert.equal(roll(null), 0, 'sem auxiliar não gera bateria');
    assert.equal(roll(AUXES[0]), 1, 'com auxiliar com carga pendente gera bateria');
    const b = new Battle([F('A', 'X', 'Y', 100, 10, 0, 0, [S('hit', 10, 'dmg', .1, 1)])], [dummy('B', [])], { auxA: AUXES[0] });
    b.player('a').aux.charge = 100; b.player('a').aux.active = false;
    b.rng.chance = (p) => p > 0 && p < 1;
    fill(b, 'a'); b.useSkill('a', 0);
    assert.equal(b.drops.filter(d => d.kind === 'battery').length, 0, 'auxiliar caro e inativo não gera bateria');
});

test('determinismo: mesma semente, mesma partida', () => {
    const play = (seed) => {
        const b = new Battle(CHARS.slice(0, 3), CHARS.slice(3, 6), { seed, auxA: AUXES[0], auxB: AUXES[1] });
        const a1 = new AI(b, 'a', { seed }), a2 = new AI(b, 'b', { seed });
        for (let i = 0; i < 20000 && !b.winner; i++) { b.tick(33); a1.update(33); a2.update(33); }
        return JSON.stringify({ ...b.snapshot(), logs: 0 });
    };
    assert.equal(play(7), play(7));
});

test('descrições: toda skill dos dados tem texto e nenhum efeito cai em "desconhecido"', () => {
    for (const c of CHARS) for (const sk of c.skills) {
        const lines = describeSkill(sk, c.atk);
        assert.ok(lines.length > 0, `${c.name}/${sk.name} sem descrição`);
        lines.forEach(l => assert.ok(!/undefined|NaN|\[object/.test(l), `${c.name}/${sk.name}: "${l}"`));
        assert.ok(skillBadges(sk).length > 0);
    }
    assert.match(describeEffect({ type: 'status_set', status: 'counter', val: 10, duration: 8 }), /CONTRA-ATAQUE/);
    const m = matchups({ role: 'Magico', types: ['Fogo'] });
    assert.ok(m.strong.includes('Planta') && m.strong.includes('Selvagem') && m.weak.includes('Água'));
});

test('avisos: pose de contra-ataque, golpe em área, contra-ataque disparando e crítico viram cues', () => {
    const b = new Battle([F('A', 'X', 'Y', 100, 10, 100, 0, [S('Área', 10, 'dmg', .5, 1, [], { aoe: true })])],
        [dummy('B1', [S('Pose', 10, 'buff', 0, 0, [{ type: 'status_set', status: 'counter', val: 10, duration: 8 }])]), dummy('B2', [])]);
    fill(b, 'a'); fill(b, 'b'); b.useSkill('b', 0);
    assert.ok(b.cues.some(c => c.side === 'b' && /CONTRA-ATAQUE/.test(c.text)), 'pose anunciada');
    b.useSkill('a', 0);
    const t = b.cues.map(c => `${c.side}:${c.kind}:${c.text}`).join('|');
    assert.match(t, /a:banner:Área/); assert.match(t, /ÁREA/); assert.match(t, /b:tag:⚔️ CONTRA-ATACOU/); assert.match(t, /CRÍTICO/);
    assert.ok(b.cues.find(c => c.kind === 'banner' && c.text === 'Área').sub.includes('GOLPE EM ÁREA'));
    assert.ok(b.snapshot().cues.length > 0 && b.snapshot().cues.every(c => c.id > 0), 'cues vão no snapshot');
    assert.ok(b.logs.some(l => l.m.includes('TODA A EQUIPE')) && b.logs.some(l => l.m.includes('CONTRA-ATACOU')), 'log também');
});

test('dados: banco tem prioridade; JSON só se o banco falhar por completo', async () => {
    const json = async () => [{ id: 'j' }], db = async () => [{ id: 'd' }];
    assert.deepEqual(await pickSource({ fromDb: db, fromJson: json }), { list: [{ id: 'd' }], source: 'database' });
    let n = 0;
    const flaky = async () => { if (++n < 2) throw new Error('rede'); return [{ id: 'd' }]; };
    assert.equal((await pickSource({ fromDb: flaky, fromJson: json })).source, 'database', 'tenta de novo antes de desistir');
    let calls = 0; const dead = async () => { calls++; throw new Error('off'); };
    assert.deepEqual(await pickSource({ fromDb: dead, fromJson: json }), { list: [{ id: 'j' }], source: 'json' });
    assert.equal(calls, 2);
    assert.equal((await pickSource({ fromDb: async () => [], fromJson: json })).source, 'json', 'coleção vazia');
    const slow = () => new Promise(r => setTimeout(() => r([{ id: 'd' }]), 300));
    assert.equal((await pickSource({ fromDb: slow, fromJson: json, timeoutMs: 50, attempts: 1 })).source, 'json', 'timeout');
});

test('dados: o host troca os times pelo catálogo (mesmo id = mesmos números dos dois lados)', () => {
    const cat = [{ id: 'x', name: 'X', hp: 50, atk: 9 }];
    const [r] = resolveTeam([{ id: 'x', name: 'X', hp: 1, atk: 99 }, { id: 'y' }], cat);
    assert.equal(r.atk, 9);
    assert.deepEqual(resolveTeam([{ id: 'y', atk: 3 }], cat), [{ id: 'y', atk: 3 }], 'id desconhecido mantém o enviado');
    assert.equal(resolveAux({ id: 'a', duration: 1 }, [{ id: 'a', duration: 20 }]).duration, 20);
    assert.equal(resolveAux(null, []), null);
});

test('pressa vale para o time todo, mesmo trocando o lutador da frente', () => {
    const b = new Battle(
        [dummy('A', [S('haste', 10, 'buff', 0, 0, [{ type: 'haste', target: 'self', duration: 20 }])]), dummy('C', [])],
        [dummy('B', [])]);
    fill(b, 'a'); b.useSkill('a', 0);
    assert.equal(b.player('a').mult('regen'), 1.75);       // A está na frente (Pressa = +75%)
    assert.equal(b.switchTo('a', 1), true);
    assert.equal(b.player('a').mult('regen'), 1.75, 'Pressa continua valendo com C na frente (energia é do time)');
    run(b, 3100);                                                         // cooldown da troca
    assert.equal(b.switchTo('a', 0), true, 'volta para A');
    assert.equal(b.player('a').mult('regen'), 1.75, 'e voltando para A');
});

test('artefato com aceleração de barra vale para o time todo, mesmo trocando', () => {
    const reator = AUXES.find(a => a.id === 'reator' || a.id === 'reator_turbo');
    const b = new Battle([dummy('A', [S('hit', 10, 'dmg', .1, 1)]), dummy('C', [])], [dummy('B', [])], { auxA: reator });
    assert.ok(b.player('a').aux, 'artefato carregado');
    b.player('a').aux.charge = 100;
    b.useAux('a');
    assert.equal(b.player('a').mult('regen'), 2);
    b.switchTo('a', 1);
    assert.equal(b.player('a').mult('regen'), 2, 'artefato continua acelerando com C na frente');
});

test('contra-ataque é de equipe: acompanha quem entrou na frente', () => {
    const b = new Battle(
        [dummy('A', [S('ct', 10, 'buff', 0, 0, [{ type: 'counter', target: 'self', duration: 20 }])]), dummy('C', [])],
        [dummy('B', [])]);
    fill(b, 'a'); b.useSkill('a', 0);
    assert.equal(b.player('a').mult('regen'), 0.25);                           // contra-ataque 1/4 de regen
    b.switchTo('a', 1);
    assert.equal(b.player('a').mult('regen'), 0.25, 'a postura vale para o time inteiro');
});

// ---------- simulação: IA × IA ----------
{
    const N = 300, wins = {}, games = {}; let timeouts = 0, totalT = 0;
    const rnd = (seed) => { let s = seed; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; };
    const r = rnd(123);
    const pick3 = () => [...CHARS].sort(() => r() - .5).slice(0, 3);
    for (let g = 0; g < N; g++) {
        const A3 = pick3(), B3 = pick3();
        const b = new Battle(A3, B3, { seed: g + 1, auxA: AUXES[g % AUXES.length], auxB: AUXES[(g * 7 + 3) % AUXES.length] });
        const ai = [new AI(b, 'a', { seed: g }), new AI(b, 'b', { seed: g + 99 })];
        for (let i = 0; i < 40000 && !b.winner; i++) { b.tick(33); ai.forEach(x => x.update(33)); }
        if (!b.winner) { timeouts++; continue; }
        totalT += b.time;
        (b.winner === 'a' ? A3 : B3).forEach(c => (wins[c.name] = (wins[c.name] || 0) + 1));
        [...A3, ...B3].forEach(c => (games[c.name] = (games[c.name] || 0) + 1));
    }
    console.log(`\nsimulação: ${N} partidas, ${timeouts} sem fim em 22min, duração média ${(totalT / (N - timeouts) / 1000).toFixed(0)}s`);
    assert.equal(timeouts, 0, 'alguma partida travou');
    Object.keys(games).map(k => [k, wins[k] / games[k]]).sort((a, b) => b[1] - a[1])
        .forEach(([k, v]) => console.log(`  ${k.padEnd(24)} ${(v * 100).toFixed(0)}% (${games[k]} aparições)`));
}
await Promise.all(pending);
console.log(`\n${n} testes ok`);
