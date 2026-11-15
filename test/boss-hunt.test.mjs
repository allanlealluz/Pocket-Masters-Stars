// node test/boss-hunt.test.mjs — Modo Boss Hunt: catálogo, escala, mecânicas (fases, barras de luz,
// roubo/trava de energia) e recompensas. Sem navegador e sem localStorage.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Battle } from '../js/engine/battle.js';
import { normalize } from '../js/engine/effects.js';
import { MECHANICS, describeMechanic } from '../js/engine/mechanics.js';
import { BOSS, avgLevel, bossLevel, scaleBoss, bossMatch, bossRewards, isValidBoss, REWARD } from '../js/modes/boss-hunt.js';

const read = (p) => JSON.parse(fs.readFileSync(new URL(p, import.meta.url), 'utf8'));
const BOSSES = read('../json/bosses.json');

const S = (name, cost, type, mult, hits, effects = [], extra = {}) => ({ name, cost, type, mult, hits, critBonus: 0, critMult: 1, effects, ...extra });
const F = (name, hp, atk, skills, extra = {}) => ({ id: name, name, rarity: 'normal', level: 1, role: 'X', types: ['Y'], image: '', hp, maxHp: hp, atk, crit: 0, eva: 0, skills, ...extra });
const boss = (mechanics, extra = {}) => F('Chefe', 1000, 10, [S('Golpe', 20, 'dmg', 0.5, 1)], { rarity: 'legendary', mechanics, ...extra });
const run = (b, ms, step = 33) => { for (let t = 0; t < ms && !b.winner; t += step) b.tick(step); };
const fill = (b, side) => { b.player(side).energy = 100; };
const team = (...lv) => lv.map((l, i) => ({ id: `c${i}`, name: `Lutador ${i}`, level: l }));
let n = 0;
const test = (name, fn) => { try { fn(); n++; console.log('  ✓', name); } catch (e) { console.error('  ✗', name, '\n', e); process.exitCode = 1; } };

// ---------- catálogo ----------
test('json/bosses.json: 4 chefes válidos, mundos e fases', () => {
    assert.equal(BOSSES.length, 4);
    for (const b of BOSSES) {
        assert.ok(isValidBoss(b), `${b.id}: ficha incompleta`);
        assert.ok(b.boss && b.world && b.bg, `${b.id}: boss/world/bg`);
        assert.ok(b.image && b.icon && b.desc, `${b.id}: image/icon/desc`);
        assert.ok(Array.isArray(b.phases) && b.phases.length, `${b.id}: fases`);
        for (const p of b.phases) assert.ok(p > 0 && p < 1, `${b.id}: fase ${p} fora de 0..1`);
        assert.deepEqual(b.phases, [...b.phases].sort((x, y) => y - x), `${b.id}: fases fora de ordem`);
        assert.ok(b.mechanics?.length, `${b.id}: mecânicas`);
        assert.ok(b.skills?.length >= 2, `${b.id}: skills`);
    }
    assert.deepEqual(BOSSES.map(b => b.world).sort(), ['azaroth', 'midgard', 'sabath', 'silversword']);
});

test('todas as mecânicas e efeitos dos chefes são conhecidos', () => {
    for (const b of BOSSES) {
        for (const m of b.mechanics) {
            assert.ok(MECHANICS[m.type], `${b.id}: mecânica "${m.type}" não existe`);
            assert.equal(typeof describeMechanic(m), 'string');
            for (const ef of m.effects || []) assert.doesNotThrow(() => normalize(ef), `${b.id}: efeito inválido ${ef.type}`);
        }
        for (const s of b.skills) for (const ef of s.effects || []) assert.doesNotThrow(() => normalize(ef), `${b.id}/${s.name}: ${ef.type}`);
    }
});

// ---------- escala / montagem ----------
test('nível do chefe acompanha a média do time', () => {
    assert.equal(avgLevel(team(1)), 1);
    assert.equal(avgLevel(team(10, 4)), 7);
    assert.equal(avgLevel(team(10, 4, 1)), 5);
    assert.equal(bossLevel(0), 1);
    assert.equal(bossLevel(7.4), 7);
});

test('vida cresce com o time e com o nível; o chefe entra sozinho', () => {
    const b = BOSSES[2], one = team(1), three = team(1, 1, 1), high = team(20, 20, 20);
    const s1 = scaleBoss(b, one), s3 = scaleBoss(b, three), sh = scaleBoss(b, high);
    assert.ok(s3.maxHp > s1.maxHp * 1.4, `${s1.maxHp} -> ${s3.maxHp}`);
    assert.ok(sh.maxHp > s1.maxHp, `nível: ${s1.maxHp} -> ${sh.maxHp}`);
    assert.equal(s1.hp, s1.maxHp);
    assert.ok(s1.atk >= 1 && s1.level === 1);

    const m = bossMatch({ boss: b, team: three });
    assert.equal(m.teamB.length, 1);
    assert.equal(m.teamB[0].id, b.id);
    assert.equal(m.bg, 'world-midgard');
    assert.equal(m.aiLevel, BOSS.aiLevel);
    assert.equal(m.teamA.length, 3);
    assert.match(m.title, /Midgard|Mefyst/);
});

// ---------- ascensão ----------
test('ascensão: cada vitória deixa o chefe um pouco mais forte (teto 10)', () => {
    const b = BOSSES[2], team3 = team(1, 1, 1);
    const s0 = scaleBoss(b, team3, 0), s1 = scaleBoss(b, team3, 1), s10 = scaleBoss(b, team3, 10);
    assert.ok(s1.maxHp > s0.maxHp && s1.atk >= s0.atk, 'subiu de vida/ataque com 1 ascensão');
    const hpMult = 1 + BOSS.ascension.hpPerWin * 10, atkMult = 1 + BOSS.ascension.atkPerWin * 10;
    assert.equal(s10.maxHp, Math.round((b.maxHp ?? b.hp) * BOSS.hpTeam(3) * hpMult));
    // acima do teto retorna o mesmo que o teto
    const s99 = scaleBoss(b, team3, 99);
    assert.equal(s99.maxHp, s10.maxHp);
    assert.equal(s99.atk, s10.atk);
});

test('bossMatch propaga a ascensão (título e ficha)', () => {
    const b = BOSSES[0], trio = team(3, 3, 3);
    const m = bossMatch({ boss: b, team: trio, ascension: 2 });
    assert.equal(m.ascension, 2);
    assert.match(m.title, /Ascensão 2/);
    const m0 = bossMatch({ boss: b, team: trio });
    assert.equal(m0.ascension, 0);
});

test('recompensa cresce com a ascensão', () => {
    const b = BOSSES[0], team3 = team(1, 1, 1);
    const r0 = bossRewards({ boss: b, team: team3, ascension: 0 });
    const r10 = bossRewards({ boss: b, team: team3, ascension: 10 });
    assert.equal(r10.coins, Math.round((REWARD.coins + REWARD.coinsPerLevel * 1) * (1 + 10 * REWARD.ascensionPerLevel)));
    assert.equal(r10.xp, Math.round((REWARD.xp + REWARD.xpPerLevel * 1) * (1 + 10 * REWARD.ascensionPerLevel)));
    assert.ok(r10.coins > r0.coins && r10.xp > r0.xp);
    assert.equal(r10.ascension, 10);
    // acima do teto, permanece no teto
    const r99 = bossRewards({ boss: b, team: team3, ascension: 99 });
    assert.equal(r99.ascension, 10);
    assert.equal(r99.coins, r10.coins);
    assert.equal(r99.xp, r10.xp);
});

// ---------- recompensas ----------
test('recompensa cresce com o nível e a 1ª vitória paga bônus', () => {
    const b = BOSSES[0];
    const low = bossRewards({ boss: b, team: team(1) });
    const high = bossRewards({ boss: b, team: team(10) });
    const first = bossRewards({ boss: b, team: team(1), firstClear: true });
    assert.ok(high.coins > low.coins && high.xp > low.xp);
    assert.equal(first.coins, low.coins + REWARD.firstCoins);
    assert.equal(first.xp, low.xp + REWARD.firstXp);
    assert.equal(first.first, true);
    assert.deepEqual(first.ids, ['c0']);
});

// ---------- mecânica: barras de luz (ward) ----------
test('barras de luz absorvem dano; quebrar todas deixa o chefe vulnerável', () => {
    const b = new Battle(
        [F('Herói', 100, 30, [S('Golpe', 10, 'dmg', 1, 1)])],
        [boss([{ type: 'ward', every: 2, first: 1, count: 2, hp: 10, window: 3, atkPerBar: 4, breakVulnerable: 4 }])]
    );
    const wards = [];
    b.on(e => { if (e.type === 'ward') wards.push(e); });
    run(b, 1000);                                         // primeira janela abre em 1s
    assert.ok(wards.some(e => e.bars?.length === 2), 'janela abriu');
    fill(b, 'a'); b.useSkill('a', 0);                     // 30 de dano: 2 barra(s) de 10 = 20 absorvidos
    assert.equal(b.player('b').fighter.hp, 990);
    assert.equal(b.player('b').has('vulnerable'), true);
    assert.ok(wards.some(e => e.bars?.length === 0));
    assert.ok(!wards.some(e => e.failed), 'quebrar todas não conta como falha');
});

test('barra que sobra na janela dá ATK permanente', () => {
    const b = new Battle(
        [F('Herói', 200, 1, [S('Golpe', 10, 'dmg', 1, 1)])],
        [boss([{ type: 'ward', every: 2, first: 1, count: 2, hp: 50, window: 1, atkPerBar: 4 }])]
    );
    const base = b.player('b').stat('atk');
    run(b, 1000);                                         // abre
    run(b, 1200);                                         // fecha sem quebrar
    assert.equal(b.player('b').stat('atk'), base + 8);
    assert.ok(b.player('b').has('mech:0'), 'a mecânica continua instalada');
});

// ---------- mecânica: fase ----------
test('fase ativa bônus (e imune a atordoamento) abaixo do gatilho', () => {
    const b = new Battle(
        [F('Herói', 100, 1, [S('Golpe', 10, 'dmg', 1, 1)])],
        [boss([{ type: 'phase', hpBelow: 0.5, atkBonus: 5, critBonus: 10, immune: ['stunned'] }])]
    );
    const base = b.player('b').stat('atk');
    b.player('b').fighter.hp = 400;
    run(b, 100);
    assert.equal(b.player('b').stat('atk'), base + 5);
    assert.equal(b.player('b').stat('crit'), 10);
    assert.equal(b.player('b').has('immune:stunned'), true);
});

// ---------- mecânica: roubo / trava de energia ----------
test('pulso rouba energia e trava a barra do time', () => {
    const b = new Battle(
        [F('Herói', 200, 1, [S('Golpe', 10, 'dmg', 1, 1)])],
        [boss([{ type: 'pulse', every: 3, first: 1, effects: [
            { type: 'steal_energy', target: 'enemy', value: 40 },
            { type: 'energylock', target: 'enemy', duration: 4 }
        ] }])]
    );
    const evts = [];
    b.on(e => { if (e.type === 'steal') evts.push(e); });
    b.player('a').energy = 80;
    run(b, 1000);
    assert.ok(evts.length, 'roubo aconteceu');
    assert.equal(evts[0].amount, 40);
    assert.ok(b.player('b').energy >= 40, `chefe ganhou a energia (${b.player('b').energy})`);
    assert.ok(b.player('a').energy < 80, `alvo perdeu energia (${b.player('a').energy})`);
    assert.equal(b.player('a').has('energyLock'), true);
    assert.equal(b.player('a').regenPerSec(), 0);
});

test('trava expira e a barra volta a regenerar', () => {
    const b = new Battle(
        [F('Herói', 200, 1, [S('Golpe', 10, 'dmg', 1, 1)])],
        [boss([{ type: 'pulse', every: 2, first: 1, effects: [{ type: 'energylock', target: 'enemy', duration: 1 }] }])]
    );
    run(b, 1000);
    assert.equal(b.player('a').regenPerSec(), 0);
    run(b, 1200);
    assert.ok(b.player('a').regenPerSec() > 0);
});

console.log(`\n${n} testes ok`);
