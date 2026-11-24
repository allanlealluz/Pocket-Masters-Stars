// node test/coliseu.test.mjs — Modo Coliseu: dinâmicas de arena, campeões, matchmaking e recompensas (sem navegador).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Battle } from '../js/engine/battle.js';
import { AI } from '../js/engine/ai.js';
import { RULES, MECH } from '../js/engine/arena.js';
import { EFFECTS } from '../js/engine/effects.js';
import { describeEffect } from '../js/engine/describe.js';
import { makeRng } from '../js/engine/rng.js';
import { coliseuMatch, buildOpponents, pickRule, rewardsFor, isChampionFight, championFor, avgLevel,
    CHAMPION_EVERY, championHpMult, CHAMPION_LEVEL_BONUS } from '../js/modes/coliseu.js';
import { rarityKey } from '../js/core/progression.js';

const read = (p) => JSON.parse(fs.readFileSync(new URL(p, import.meta.url), 'utf8'));
const CHAMPS = read('../json/campeoes.json'), NPCS = read('../json/npcs.json'), CHARS = read('../json/personagens.json');
const POOL = [...CHARS, ...NPCS];

const S = (name, cost, type, mult, hits, effects = [], extra = {}) => ({ name, cost, type, mult, hits, critBonus: 0, critMult: 1, effects, ...extra });
const F = (name, hp, atk, crit, eva, skills, extra = {}) => ({ id: name, name, rarity: 'normal', level: 1, role: 'X', types: ['Y'], image: '', hp, maxHp: hp, atk, crit, eva, skills, ...extra });
const run = (b, ms, step = 33) => { for (let t = 0; t < ms && !b.winner; t += step) b.tick(step); };
const fill = (b, side) => { b.player(side).energy = 100; };
let n = 0;
const test = (name, fn) => { try { fn(); n++; console.log('  ✓', name); } catch (e) { console.error('  ✗', name, '\n', e); process.exitCode = 1; } };

// ---------- dados ----------
test('campeões: regra e mecânica existem, ficha completa', () => {
    assert.ok(CHAMPS.length >= 5);
    for (const c of CHAMPS) {
        assert.ok(RULES[c.rule], `${c.id}: regra ${c.rule}`);
        assert.ok(MECH[c.mech] || (Array.isArray(c.mechanics) && c.mechanics.length), `${c.id}: mecânica ${c.mech || 'mechanics[]'}`);
        assert.ok(c.desc && c.icon && c.image, `${c.id}: desc/icon/image`);
        assert.equal(c.skills.length, 3);
    }
});

// ---------- dinâmicas de arena ----------
test('crítico brutal: ×2 em vez de ×1,5', () => {
    const mk = (arena) => { const b = new Battle([F('A', 100, 10, 100, 0, [S('hit', 10, 'dmg', 1, 1)])], [F('B', 100, 1, 0, 0, [])], { arena }); fill(b, 'a'); b.useSkill('a', 0); return b.player('b').fighter.hp; };
    assert.equal(mk(null), 85);
    assert.equal(mk({ rule: 'crit' }), 80);
});

test('chão em brasa: 6 de dano nos dois a cada 10s', () => {
    const b = new Battle([F('A', 100, 1, 0, 0, [])], [F('B', 100, 1, 0, 0, [])], { arena: { rule: 'embers' } });
    run(b, 9900); assert.equal(b.player('a').fighter.hp, 100);
    run(b, 400); assert.equal(b.player('a').fighter.hp, 94); assert.equal(b.player('b').fighter.hp, 94);
    run(b, 10000); assert.equal(b.player('a').fighter.hp, 88);
});

test('chão em brasa mata e dá vitória (sem travar)', () => {
    const b = new Battle([F('A', 5, 1, 0, 0, [])], [F('B', 50, 1, 0, 0, [])], { arena: { rule: 'embers' } });
    run(b, 11000); assert.equal(b.winner, 'b');
});

test('vidro ×1,3 de dano recebido; fúria ×1,25 de dano causado', () => {
    const hit = (rule) => { const b = new Battle([F('A', 100, 10, 0, 0, [S('hit', 10, 'dmg', 1, 1)])], [F('B', 100, 1, 0, 0, [])], { arena: { rule } }); fill(b, 'a'); b.useSkill('a', 0); return 100 - b.player('b').fighter.hp; };
    assert.equal(hit(null), 10); assert.equal(hit('glass'), 13); assert.equal(hit('fury'), 12);
});

test('sem cura: cura vale 0', () => {
    const heal = S('h', 10, 'heal', 0, 0, [{ type: 'heal', value: 10, target: 'self' }]);
    const mk = (rule) => { const b = new Battle([F('A', 100, 1, 0, 0, [heal])], [F('B', 100, 1, 0, 0, [])], { arena: { rule } }); b.player('a').fighter.hp = 50; fill(b, 'a'); b.useSkill('a', 0); return b.player('a').fighter.hp; };
    assert.equal(mk(null), 60); assert.equal(mk('nohealing'), 50);
});

test('silêncio arcano: buffs não entram; trancados: sem troca', () => {
    const buff = S('b', 10, 'buff', 0, 0, [{ type: 'atk_boost', value: 5, target: 'self', duration: 5 }]);
    let b = new Battle([F('A', 100, 10, 0, 0, [buff])], [F('B', 100, 1, 0, 0, [])], { arena: { rule: 'silence' } });
    fill(b, 'a'); b.useSkill('a', 0); assert.equal(b.player('a').stat('atk'), 10);
    b = new Battle([F('A1', 100, 1, 0, 0, []), F('A2', 100, 1, 0, 0, [])], [F('B', 100, 1, 0, 0, [])], { arena: { rule: 'lockdown' } });
    assert.equal(b.switchTo('a', 1), false);
    b = new Battle([F('A1', 100, 1, 0, 0, []), F('A2', 100, 1, 0, 0, [])], [F('B', 100, 1, 0, 0, [])]);
    assert.equal(b.switchTo('a', 1), true);
});

test('maré de energia (+50%), sangue quente (cura 20% do dano), chuva de caixas', () => {
    let b = new Battle([F('A', 100, 1, 0, 0, [])], [F('B', 100, 1, 0, 0, [])], { arena: { rule: 'tide' } });
    run(b, 1000); assert.ok(Math.abs(b.player('a').energy - 9) < 0.5);
    b = new Battle([F('A', 100, 10, 0, 0, [S('hit', 10, 'dmg', 1, 1)])], [F('B', 100, 1, 0, 0, [])], { arena: { rule: 'bloodthirst' } });
    b.player('a').fighter.hp = 50; fill(b, 'a'); b.useSkill('a', 0);
    assert.equal(b.player('a').fighter.hp, 52);
    b = new Battle([F('A', 100, 10, 0, 0, [S('hit', 10, 'dmg', 0.1, 1)])], [F('B', 100, 1, 0, 0, [])], { arena: { rule: 'chests' }, seed: 3 });
    let drops = 0; for (let i = 0; i < 40; i++) { fill(b, 'a'); b.useSkill('a', 0); } drops = b.dropSeq;
    assert.ok(drops >= 15, `esperava muitas caixas, vieram ${drops}`);
});

test('tempestade: raio cai em alguém e trava a energia', () => {
    const b = new Battle([F('A', 100, 1, 0, 0, [])], [F('B', 100, 1, 0, 0, [])], { arena: { rule: 'storm' } });
    run(b, 12100);
    const shocked = ['a', 'b'].filter(s => b.player(s).mods.some(m => m.key === 'shock'));
    assert.equal(shocked.length, 1);
});

test('a dinâmica não some com dispel/cleanse nem quando o lutador da frente cai', () => {
    const b = new Battle([F('A', 5, 1, 0, 0, []), F('A2', 50, 1, 0, 0, [])], [F('B', 100, 1, 0, 0, [])], { arena: { rule: 'glass' } });
    b.player('a').removeMods(m => m.tag === 'buff' || m.tag === 'debuff');
    assert.equal(b.player('a').mult('taken'), 1.3);
    b.player('a').fighter.hp = 0; b.checkDeaths(b.player('a'));
    assert.equal(b.player('a').mult('taken'), 1.3);
});

test('todas as dinâmicas: IA x IA termina sem erro', () => {
    for (const id of Object.keys(RULES)) {
        const A3 = CHARS.slice(0, 3), B3 = CHARS.slice(3, 6);
        const b = new Battle(A3, B3, { seed: 11, arena: { rule: id } });
        const a1 = new AI(b, 'a', { seed: 1 }), a2 = new AI(b, 'b', { seed: 2 });
        for (let i = 0; i < 18000 && !b.winner; i++) { b.tick(33); a1.update(33); a2.update(33); }
        assert.ok(b.winner, `${id}: partida não terminou`);
        const s = JSON.parse(JSON.stringify(b.snapshot()));
        assert.equal(s.arena.rule, id);
    }
});

// ---------- campeões ----------
const champBattle = (champ, team = [F('A', 200, 5, 0, 0, [])]) => {
    const m = coliseuMatch({ team, pool: POOL, champions: [champ], fight: CHAMPION_EVERY, rng: makeRng(1) });
    return { m, b: new Battle(m.teamA, m.teamB, { seed: 1, arena: m.arena }) };
};
const by = (id) => CHAMPS.find(c => c.id === id);

test('colosso: imune a stun e entra em postura de contra-ataque a cada 15s', () => {
    const stun = S('s', 10, 'debuff', 0, 0, [{ type: 'stun', target: 'enemy', duration: 5 }]);
    const { b } = champBattle(by('camp_colosso'), [F('A', 200, 5, 0, 0, [stun])]);
    fill(b, 'a'); b.useSkill('a', 0); b.tick(40);
    assert.equal(b.player('b').has('stunned'), false);
    run(b, 15100); assert.ok(b.player('b').has('counterStance') || b.cues.some(c => /PEDRA/.test(c.text || '')));
});

test('ceifador: frenesi abaixo de 50% de vida; rouba vida', () => {
    const { b } = champBattle(by('camp_ceifador'));
    const f = b.player('b').fighter; f.hp = Math.floor(f.maxHp * 0.4);
    run(b, 100); assert.ok(b.player('b').mods.some(m => m.key === 'champ:frenzy'));
    assert.ok(b.player('b').stat('atk') >= f.atk + 4);
});

test('hidra: nasce uma cabeça que revida', () => {
    const { b } = champBattle(by('camp_hidra'));
    run(b, 11000); // a mecânica nasce a primeira cabeça aos 10s
    const sm = b.player('b').mods.find(m => m.tag === 'summon');
    assert.ok(sm && sm.data.mode === 'retaliate');
});

test('oráculo: remove os buffs do jogador; sela buffs aos 20s', () => {
    const buff = S('b', 10, 'buff', 0, 0, [{ type: 'atk_boost', value: 5, target: 'self', duration: 60 }]);
    const { b } = champBattle(by('camp_oraculo'), [F('A', 400, 5, 0, 0, [buff])]);
    fill(b, 'a'); b.useSkill('a', 0); assert.equal(b.player('a').stat('atk'), 10);
    run(b, 10100); assert.equal(b.player('a').stat('atk'), 5);
    run(b, 10000); assert.ok(b.player('a').has('noBuffs'));
});

test('tempestade viva: choque no jogador aos 6s', () => {
    const { b } = champBattle(by('camp_tempestade'));
    run(b, 6100); assert.ok(b.player('a').mods.some(m => m.key === 'shock'));
});

test('congelar aceita valor configurado (o padrão continua 50)', () => {
    const b = new Battle([F('A', 100, 1, 0, 0, [])], [F('B', 100, 1, 0, 0, [])]);
    const P = b.player('a');
    P.energy = 90;
    EFFECTS.freeze_half.apply({ b, dst: P, ef: { type: 'freeze_half', target: 'enemy' } });
    assert.equal(P.energy, 40, 'sem valor: congela 50');
    P.energy = 90;
    EFFECTS.freeze_half.apply({ b, dst: P, ef: { type: 'freeze_half', target: 'enemy', value: 20 } });
    assert.equal(P.energy, 70, 'com valor: congela só o configurado');
    assert.match(describeEffect({ type: 'freeze_half', value: 20 }), /20 de energia/);
});

test('colosso glacial: dreno fraco, pulso espaçado e Era Glacial com recarga', () => {
    const c = by('camp_colosso_glacial');
    const aura = c.mechanics.find(m => m.type === 'aura');
    const pulse = c.mechanics.find(m => m.type === 'pulse');
    const era = c.skills.find(s => s.name === 'Era Glacial');
    assert.equal(aura.foeMult.regen, 0.9);
    assert.ok(pulse.every >= 28 && pulse.first >= 16, 'a tempestade não chega cedo nem seguida');
    assert.equal(pulse.effects[0].value, 20, 'a tempestade tira 20, não 50');
    assert.ok(era.cooldown >= 15 && era.effects[0].value === 20, 'a Era Glacial tem recarga e congela 20');

    const { b } = champBattle(c, [F('A', 5000, 1, 0, 0, [])]);
    const P = b.player('a');
    let drained = 0, freezes = 0;
    b.on(e => { if (e.type === 'freeze') { drained += e.amount; freezes++; } });
    for (let t = 0; t < 60000 && !b.winner; t += 100) {
        P.energy = 100;                                  // isola o dreno: a barra sempre começa cheia
        b.tick(100);
    }
    assert.ok(freezes <= 3, `a tempestade não pode virar spam (${freezes} em 60s)`);
    assert.ok(drained <= 60, `o gelo não pode sugar a barra inteira (${drained} em 60s)`);
});

test('conde e banshee: menos roubo de vida e dreno de energia', () => {
    const conde = by('camp_conde_carmesim');
    const pulse = conde.mechanics.find(m => m.type === 'pulse');
    const banquete = conde.skills.find(s => s.name === 'Banquete Sombrio');
    assert.ok(pulse.every >= 20 && pulse.effects[0].atkPercent <= 20, 'o dreno do conde é mais brando');
    assert.ok(banquete.effects[0].percent <= 40, 'o banquete não rouba tanta vida');

    const banshee = by('camp_banshee');
    const lamento = banshee.mechanics.find(m => m.type === 'pulse');
    assert.ok(lamento.every >= 18 && lamento.effects[0].value >= -20, 'o lamento drena menos e mais espaçado');
});

test('campeões: sobrevivem à queda do lutador e partidas terminam (IA x IA)', () => {
    for (const c of CHAMPS) {
        const team = CHARS.slice(0, 3);
        const m = coliseuMatch({ team, pool: POOL, champions: [c], fight: CHAMPION_EVERY, rng: makeRng(5) });
        const b = new Battle(m.teamA, m.teamB, { seed: 5, arena: m.arena });
        const a1 = new AI(b, 'a', { seed: 1 }), a2 = new AI(b, 'b', { seed: 2 });
        for (let i = 0; i < 30000 && !b.winner; i++) { b.tick(33); a1.update(33); a2.update(33); }
        assert.ok(b.winner, `${c.id}: não terminou`);
    }
});

// ---------- matchmaking e recompensas ----------
const myTeam = [F('x1', 30, 10, 0, 0, [], { rarity: 'normal', level: 4 }), F('x2', 30, 10, 0, 0, [], { rarity: 'rare', level: 6 }), F('x3', 30, 10, 0, 0, [], { rarity: 'normal', level: 2 })];

test('rival: um por lutador, mesma raridade, nível = média ±1', () => {
    const avg = avgLevel(myTeam); assert.equal(avg, 4);
    for (let s = 1; s <= 30; s++) {
        const opp = buildOpponents({ pool: POOL, team: myTeam, rng: makeRng(s), avg });
        assert.equal(opp.length, 3);
        assert.deepEqual(opp.map(o => rarityKey(o.rarity)), ['normal', 'rare', 'normal']);
        opp.forEach(o => assert.ok(o.level >= avg - 1 && o.level <= avg + 1, `nível ${o.level}`));
        assert.equal(new Set(opp.map(o => o.id)).size, 3);
    }
});

test('raridade que não existe no catálogo cai na mais próxima', () => {
    const lend = [F('L', 30, 10, 0, 0, [], { rarity: 'legendary', level: 3 })];
    const opp = buildOpponents({ pool: POOL.filter(p => rarityKey(p.rarity) !== 'legendary'), team: lend, rng: makeRng(1), avg: 3 });
    assert.equal(rarityKey(opp[0].rarity), 'epic');
});

test('luta normal: dinâmica sorteada (sem repetir a anterior); campeão a cada 5 lutas, sozinho e com mais vida', () => {
    for (let fight = 1; fight < 20; fight++) {
        const m = coliseuMatch({ team: myTeam, pool: POOL, champions: CHAMPS, fight, rng: makeRng(fight), lastRule: 'crit' });
        if (isChampionFight(fight)) {
            assert.equal(m.teamB.length, 1); assert.equal(m.champion.id, championFor(fight, CHAMPS).id);
            assert.equal(m.arena.rule, m.champion.rule); assert.equal(m.arena.champion.id, m.champion.id);
            const base = m.champion.maxHp;
            assert.ok(m.teamB[0].maxHp > base * championHpMult(3) * 0.99, 'vida do campeão');
            assert.ok(m.teamB[0].level >= avgLevel(myTeam) + CHAMPION_LEVEL_BONUS);
        } else {
            assert.equal(m.teamB.length, 3); assert.notEqual(m.arena.rule, 'crit'); assert.ok(RULES[m.arena.rule]);
            assert.equal(m.arena.champion, null);
        }
    }
    assert.deepEqual([5, 10, 15, 20].map(f => championFor(f, CHAMPS).id), [CHAMPS[0].id, CHAMPS[1].id, CHAMPS[2].id, CHAMPS[3].id]);
});

test('"Trancados" só sai com 2+ lutadores', () => {
    for (let s = 0; s < 200; s++) assert.notEqual(pickRule(makeRng(s), { teamSize: 1 }), 'lockdown');
    assert.ok(Array.from({ length: 300 }, (_, s) => pickRule(makeRng(s), { teamSize: 3 })).includes('lockdown'));
});

test('recompensas: campeão paga mais; quem está 3+ níveis abaixo da média ganha +50% XP', () => {
    const team = [{ id: 'a', level: 8 }, { id: 'b', level: 8 }, { id: 'c', level: 2 }];
    const avg = 6, r = rewardsFor({ fight: 3, champion: false, avgLv: avg, team }), rc = rewardsFor({ fight: 5, champion: true, avgLv: avg, team });
    assert.deepEqual(r.weak, ['c']); assert.deepEqual(r.normal, ['a', 'b']);
    assert.equal(r.weakXp, Math.round(r.xp * 1.5));
    assert.ok(rc.coins >= r.coins * 4 && rc.xp === r.xp * 3);
});

test('o time inteiro de 1 lutador funciona (1v1)', () => {
    const m = coliseuMatch({ team: [{ ...myTeam[0], skills: [S('hit', 20, 'dmg', 0.5, 1)] }], pool: POOL, champions: CHAMPS, fight: 2, rng: makeRng(2) });
    assert.equal(m.teamB.length, 1);
    const b = new Battle(m.teamA, m.teamB, { seed: 2, arena: m.arena });
    const a1 = new AI(b, 'a', { seed: 1 }), a2 = new AI(b, 'b', { seed: 2 });
    for (let i = 0; i < 30000 && !b.winner; i++) { b.tick(33); a1.update(33); a2.update(33); }
    assert.ok(b.winner);
});

console.log(`\n${n} testes ok`);
