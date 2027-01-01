// node test/boss-hunt.test.mjs — Modo Boss Hunt: catálogo, escala, mecânicas (fases, barras de luz,
// roubo/trava de energia) e recompensas. Sem navegador e sem localStorage.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Battle } from '../js/engine/battle.js';
import { normalize } from '../js/engine/effects.js';
import { MECHANICS, describeMechanic } from '../js/engine/mechanics.js';
import { AI } from '../js/engine/ai.js';
import { AI_LEVELS, bossAiLevel } from '../js/core/ai-levels.js';
import { describeEffect } from '../js/engine/describe.js';
import { Modifier } from '../js/engine/modifiers.js';
import { BOSS, avgLevel, bossLevel, scaleBoss, bossMatch, bossRewards, ascensionDisplay, isValidBoss, REWARD } from '../js/modes/boss-hunt.js';
import { TRUE_FORMS } from '../js/data/story-bosses.js';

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
test('json/bosses.json: 6 chefes válidos, mundos e fases', () => {
    assert.equal(BOSSES.length, 6);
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
    assert.deepEqual(BOSSES.map(b => b.world).sort(), ['azaroth', 'condor', 'midgard', 'sabath', 'silversword', 'tellus']);
    const mandra = BOSSES.find(b => b.id === 'boss_mandragora');
    const aleph = BOSSES.find(b => b.id === 'boss_aleph');
    assert.deepEqual(mandra.types, ['Agua']);
    assert.equal(mandra.role, 'Selvagem');
    assert.equal(aleph.role, 'Mecanico');
    assert.deepEqual(aleph.types, ['Neutro']);
    assert.ok(mandra.mechanics.some(m => m.type === 'engulf'), 'mandragora tem Engolida');
    assert.ok(aleph.mechanics.some(m => m.type === 'weakness'), 'aleph tem fraqueza elétrica');
    assert.ok(aleph.mechanics.some(m => m.type === 'dampen'), 'aleph tem freio contra Fofos');
    assert.ok(aleph.mechanics.some(m => m.type === 'pulse' && (m.effects || []).some(e => e.mode === 'volley')), 'aleph invoca drones');
    assert.ok(aleph.mechanics.some(m => m.type === 'pulse' && (m.effects || []).some(e => e.mode === 'shared')), 'aleph ergue escudo de plasma');
    assert.ok(aleph.mechanics.some(m => m.type === 'pulse' && (m.effects || []).some(e => e.mode === 'buff')), 'aleph invoca gerador tático');
    // drone para abaixo de 50% de vida; o núcleo não
    const drone = aleph.mechanics.find(m => m.type === 'pulse' && (m.effects || []).some(e => e.mode === 'volley'));
    assert.equal(drone.stopBelow, 0.5);
    const shield = aleph.mechanics.find(m => m.type === 'pulse' && (m.effects || []).some(e => e.mode === 'shared'));
    assert.equal(shield.stopBelow, undefined);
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
test('ascensão: cada vitória deixa o chefe um pouco mais forte (teto 15)', () => {
    assert.equal(BOSS.ascension.maxLevel, 15, 'teto de ascensão é 15');
    const cap = BOSS.ascension.maxLevel;
    const b = BOSSES[2], team3 = team(1, 1, 1);
    const s0 = scaleBoss(b, team3, 0), s1 = scaleBoss(b, team3, 1), sCap = scaleBoss(b, team3, cap);
    assert.ok(s1.maxHp > s0.maxHp && s1.atk >= s0.atk, 'subiu de vida/ataque com 1 ascensão');
    const hpMult = 1 + BOSS.ascension.hpPerWin * cap;
    assert.equal(sCap.maxHp, Math.round((b.maxHp ?? b.hp) * BOSS.hpTeam(3) * hpMult));
    assert.ok(sCap.atk > s1.atk, 'o ataque também cresce até o teto');
    // acima do teto retorna o mesmo que o teto
    const s99 = scaleBoss(b, team3, 99);
    assert.equal(s99.maxHp, sCap.maxHp);
    assert.equal(s99.atk, sCap.atk);
});

test('cartão do chefe mostra vida/ataque já com a ascensão', () => {
    const b = BOSSES[0], baseHp = Math.round(b.hp ?? b.maxHp), baseAtk = Math.round(b.atk);
    const d0 = ascensionDisplay(b, 0), dCap = ascensionDisplay(b, BOSS.ascension.maxLevel);
    assert.equal(d0.hp, baseHp, 'sem ascensão mostra a vida base');
    assert.equal(d0.atk, baseAtk, 'sem ascensão mostra o ataque base');
    assert.equal(dCap.hp, Math.round(baseHp * (1 + BOSS.ascension.maxLevel * BOSS.ascension.hpPerWin)));
    assert.equal(dCap.atk, Math.round(baseAtk * (1 + BOSS.ascension.maxLevel * BOSS.ascension.atkPerWin)));
    assert.equal(ascensionDisplay(b, 99).hp, dCap.hp, 'acima do teto mantém o teto');
});

test('bossMatch propaga a ascensão (título e ficha)', () => {
    const b = BOSSES[0], trio = team(3, 3, 3);
    const m = bossMatch({ boss: b, team: trio, ascension: 2 });
    assert.equal(m.ascension, 2);
    assert.match(m.title, /Ascensão 2/);
    assert.equal(m.aiLevel, BOSS.aiLevel, 'abaixo do teto continua na IA Difícil');
    assert.equal(m.ascensionMax, false);
    const m0 = bossMatch({ boss: b, team: trio });
    assert.equal(m0.ascension, 0);
});

test('ascensão no teto (15/15): PROTOCOLO FINAL — IA Mestre e mecânicas pulsadas mais frequentes', () => {
    const cap = BOSS.ascension.maxLevel;
    const b = BOSSES.find(x => (x.mechanics || []).some(m => m.type === 'pulse'));
    assert.ok(b, 'nenhum chefe de teste tem mecânica pulse');
    const trio = team(3, 3, 3);
    const mCap = bossMatch({ boss: b, team: trio, ascension: cap });
    assert.equal(mCap.aiLevel, BOSS.ascension.masterAi, 'no teto joga na IA Mestre');
    assert.equal(mCap.ascensionMax, true);
    assert.match(mCap.title, /PROTOCOLO FINAL/);
    const mBelow = bossMatch({ boss: b, team: trio, ascension: cap - 1 });
    assert.equal(mBelow.aiLevel, BOSS.aiLevel, `${cap - 1}/${cap} ainda é Difícil`);
    assert.equal(mBelow.ascensionMax, false);
    // as mecânicas pulsadas do chefe final ficam ~15% mais frequentes
    const pulses = (mechs) => mechs.filter(m => m.type === 'pulse');
    const before = pulses(b.mechanics);
    const after = pulses(mCap.teamB[0].mechanics);
    assert.equal(after.length, before.length, 'nenhuma mecânica sumiu');
    for (let i = 0; i < before.length; i++) {
        assert.ok(after[i].every <= before[i].every, `pulse ${i} não acelerou`);
        assert.equal(after[i].every, Math.max(1, Math.ceil(before[i].every * BOSS.ascension.pulseMult)));
        if (Number(before[i].first) > 0) assert.equal(after[i].first, Math.max(1, Math.ceil(before[i].first * BOSS.ascension.pulseMult)));
    }
    // abaixo do teto, as mecânicas passam intactas
    const belowMechs = pulses(mBelow.teamB[0].mechanics);
    for (let i = 0; i < before.length; i++) assert.equal(belowMechs[i].every, before[i].every, 'sem teto, pulsos intactos');
    console.log('ok - PROTOCOLO FINAL:', b.name, '| pulsos:', before.map(p => p.every).join(','), '->', after.map(p => p.every).join(','));
});

test('recompensa cresce com a ascensão', () => {
    const cap = BOSS.ascension.maxLevel;
    const b = BOSSES[0], team3 = team(1, 1, 1);
    const r0 = bossRewards({ boss: b, team: team3, ascension: 0 });
    const rCap = bossRewards({ boss: b, team: team3, ascension: cap });
    assert.equal(rCap.coins, Math.round((REWARD.coins + REWARD.coinsPerLevel * 1) * (1 + cap * REWARD.ascensionPerLevel)));
    assert.equal(rCap.xp, Math.round((REWARD.xp + REWARD.xpPerLevel * 1) * (1 + cap * REWARD.ascensionPerLevel)));
    assert.ok(rCap.coins > r0.coins && rCap.xp > r0.xp);
    assert.equal(rCap.ascension, cap);
    // acima do teto, permanece no teto
    const r99 = bossRewards({ boss: b, team: team3, ascension: 99 });
    assert.equal(r99.ascension, cap);
    assert.equal(r99.coins, rCap.coins);
    assert.equal(r99.xp, rCap.xp);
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

test('todo chefe é imune a atordoamento desde o início, sem depender de fase', () => {
    const atordoar = S('Atordoar', 10, 'debuff', 0, 0, [{ type: 'stun', target: 'enemy', duration: 2 }]);
    const cards = [...BOSSES, ...Object.values(TRUE_FORMS)];
    for (const card of cards) {
        assert.equal(card.boss, true, `${card.id}: marcado como chefe`);
        // Sem mecânicas: a imunidade tem que vir do motor, não de uma fase.
        const b = new Battle([F('Herói', 100, 1, [atordoar])], [{ ...card, mechanics: [] }], { seed: 1 });
        assert.equal(b.player('b').has('immune:stunned'), true, `${card.id}: imunidade instalada`);
        b.player('a').energy = 100;
        b.useSkill('a', 0);
        assert.equal(b.player('b').has('stunned'), false, `${card.id}: atordoamento não cola`);
    }
    const normal = new Battle([F('Herói', 100, 1, [atordoar])], [F('Inimigo', 100, 1, [])], { seed: 1 });
    normal.player('a').energy = 100;
    normal.useSkill('a', 0);
    assert.equal(normal.player('b').has('stunned'), true, 'lutador normal continua atordoável');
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

// ---------- summon: novos modos (bonecos com novas funções) ----------
test('boneco de disparo fere o inimigo a cada intervalo', () => {
    const b = new Battle(
        [F('Herói', 200, 10, [S('Golpe', 10, 'dmg', 1, 1)])],
        [boss([{ type: 'pulse', every: 1, first: 1, effects: [
            { type: 'summon', target: 'self', mode: 'volley', name: 'Drone', icon: '🛸', atkPercent: 50, duration: 5, every: 1, attacks: 3 }
        ] }])]
    );
    const before = b.player('a').fighter.hp;
    run(b, 2500);
    assert.ok(b.player('a').fighter.hp < before, 'o drone disparou');
    const sm = b.player('b').mods.find(m => m.tag === 'summon');
    assert.ok(sm && sm.data.attacksLeft >= 0, 'o drone conta disparos');
});

test('boneco de HP compartilhado absorve e devolve dano (e quebra)', () => {
    const A = F('Carapaça', 100, 5, [S('Carapaça', 10, 'buff', 0, 0, [
        { type: 'summon', target: 'self', mode: 'shared', name: 'Escudo', icon: '🛡️', hp: 12, redirect: 0.5, share: 0.5, duration: 10 }
    ])]);
    const B = F('Punho', 200, 24, [S('Golpe', 10, 'dmg', 1, 1)]);
    const b = new Battle([A], [B]);
    fill(b, 'a'); b.useSkill('a', 0);                    // 12 de absorção, mas a mecânica é opcional no JSON
    fill(b, 'b'); b.useSkill('b', 0);                    // 24 de dano: 12absorvidos + 12 restante + 6 devolvidos
    assert.equal(b.player('a').fighter.hp, 82, 'absordeu 12 e devolveu 6 (24-12-6)');
    assert.equal(b.player('a').mods.some(m => m.tag === 'summon'), false, 'o escudo quebrou');
});

test('boneco de buff aumenta o atributo enquanto vive e some no fim', () => {
    const A = F('Gerador', 100, 5, [S('Pollo', 10, 'buff', 0, 0, [
        { type: 'summon', target: 'self', mode: 'buff', name: 'Gerador', icon: '🔧', duration: 2, buff: { stats: { atk: 3 } } }
    ])]);
    const b = new Battle([A], [F('Herói', 100, 1, [S('Golpe', 10, 'dmg', 1, 1)])]);
    const base = b.player('a').stat('atk');
    fill(b, 'a'); b.useSkill('a', 0);
    assert.equal(b.player('a').stat('atk'), base + 3, 'buff ativo enquanto o boneco vive');
    run(b, 2300);
    assert.equal(b.player('a').stat('atk'), base, 'buff some quando o boneco expira');
});

test('boneco de buff não recria o modifier a cada tick (o tempo do buff avança)', () => {
    const A = F('Gerador', 100, 5, [S('Pollo', 10, 'buff', 0, 0, [
        { type: 'summon', target: 'self', mode: 'buff', name: 'Gerador', icon: '🔧', duration: 5, buff: { stats: { atk: 3 } } }
    ])]);
    const b = new Battle([A], [F('Herói', 100, 1, [S('Golpe', 10, 'dmg', 1, 1)])]);
    fill(b, 'a'); b.useSkill('a', 0);
    const buff = () => b.player('a').mods.find(m => m.tag === 'buff');
    const first = buff();
    assert.ok(first, 'buff foi concedido');
    const leftAtStart = first.left;                  // captura o número: first e current são o MESMO objeto
    assert.ok(leftAtStart <= 5000 && leftAtStart > 4900, 'começa com a duração cheia');
    run(b, 1500);
    const current = buff();
    assert.equal(current, first, 'é o MESMO modifier, não um novo a cada tick');
    assert.ok(current.left < leftAtStart - 1000, 'o relógio do buff avançou');
});

test('vários bonecos convivem ao mesmo tempo', () => {
    const A = F('Quarto do Condor', 100, 5, [S('Arsenal', 10, 'buff', 0, 0, [
        { type: 'summon', target: 'self', mode: 'volley', name: 'Drone', icon: '🛸', atkPercent: 10, duration: 5, every: 2, attacks: 2 },
        { type: 'summon', target: 'self', mode: 'shared', name: 'Escudo', icon: '🛡️', hp: 20, redirect: 1, share: 0, duration: 5 },
        { type: 'summon', target: 'self', mode: 'buff', name: 'Gerador', icon: '🔧', duration: 5, buff: { stats: { atk: 2 } } }
    ])]);
    const b = new Battle([A], [F('Herói', 100, 1, [S('Golpe', 10, 'dmg', 1, 1)])]);
    fill(b, 'a'); b.useSkill('a', 0);
    assert.equal(b.player('a').mods.filter(m => m.tag === 'summon').length, 3);
    assert.equal(b.player('a').stat('atk'), 5 + 2);
});

test('teto de 6 bonecos ativos: o mais antigo é substituído e leva o buff junto', () => {
    const effects = [];
    for (let i = 1; i <= 8; i++) {
        effects.push({
            type: 'summon', target: 'self', mode: 'assist', name: `Boneco ${i}`, icon: '🪆',
            duration: 20, attacks: 99, ...(i === 1 ? { buff: { stats: { atk: 5 } } } : {})
        });
    }
    const A = F('Invocador', 100, 5, [S('Enxame', 10, 'buff', 0, 0, effects)]);
    const b = new Battle([A], [F('Alvo', 200, 1, [S('Golpe', 10, 'dmg', 1, 1)])]);
    fill(b, 'a');
    const ended = [];
    b.on(e => { if (e.type === 'summonEnd') ended.push(e); });
    assert.equal(b.useSkill('a', 0), true);
    const P = b.player('a');
    const summons = P.mods.filter(m => m.tag === 'summon');
    assert.equal(summons.length, 6, 'no máximo 6 ativos');
    assert.deepEqual(summons.map(m => m.data.name), ['Boneco 3', 'Boneco 4', 'Boneco 5', 'Boneco 6', 'Boneco 7', 'Boneco 8'],
        'os mais antigos saem e os mais novos ficam');
    assert.equal(ended.length, 2, 'os dois excedentes foram encerrados');
    assert.ok(ended.every(e => e.reason === 'replaced'), 'foram substituídos');
    assert.equal(P.mods.some(m => m.key.startsWith('summonBuff:')), false, 'buff do boneco substituído saiu junto');
    assert.equal(P.stat('atk'), 5, 'sem o bônus do buff antigo');
});

test('Aleph também respeita o teto de 6 bonecos ativos', () => {
    const [contencao, ataque] = BOSSES.find(b => b.id === 'boss_aleph').skills;
    const b = new Battle([F('Herói', 500, 1, [])], [F('Aleph', 500, 6, [contencao, ataque], { rarity: 'legendary' })]);
    const B = b.player('b');
    B.energy = 100;
    assert.equal(b.useSkill('b', 0), true);     // 3 bonecos
    B.energy = 100;
    assert.equal(b.useSkill('b', 1), true);     // 5 bonecos
    B.energy = 100;
    assert.equal(b.useSkill('b', 1), true);     // 7 -> corta para 6
    const summons = B.mods.filter(m => m.tag === 'summon');
    assert.equal(summons.length, 6, 'nunca passa de 6');
    assert.equal(summons.filter(m => m.data.mode === 'volley').length, 4, 'os 4 drones mais recentes ficam');
    assert.equal(summons.filter(m => m.data.mode === 'shared').length, 1, 'o escudo mais antigo saiu');
    assert.equal(summons.filter(m => m.data.mode === 'buff').length, 1, 'o gerador permanece');
});

// ---------- mecânica: engolida (Mandragora) ----------
test('engolida: arena vermelha, todo mundo sangra, o chefe recebe o dobro de dano', () => {
    const b = new Battle(
        [F('Herói', 200, 20, [S('Golpe', 10, 'dmg', 1, 1)])],
        [boss([{ type: 'engulf', every: 60, first: 1, duration: 3, dps: 4, takenMult: 2 }])]
    );
    const hero = b.player('a').fighter, foe = b.player('b').fighter;
    const heroHp = hero.hp, bossHp = foe.hp;
    run(b, 1100);                                        // abre em 1s
    assert.equal(b.snapshot().fx.engulf, true, 'arena vermelha ligada');
    assert.equal(b.player('b').mult('taken'), 2, 'o chefe recebe o dobro de dano');
    run(b, 2200);                                        // 2s de veneno global
    assert.ok(hero.hp < heroHp, 'o time jogador sangrou');
    assert.ok(foe.hp < bossHp, 'o chefe sangrou');
    const before = foe.hp;
    fill(b, 'a'); b.useSkill('a', 0);                    // 20 de ATK, mult 1, type sem vantagem, taken x2 = 40
    assert.equal(before - foe.hp, 40, 'o chefe recebeu o dobro (40) durante a engolida');
    run(b, 4000);                                       // termina
    assert.equal(b.snapshot().fx.engulf, false, 'arena voltou ao normal');
    assert.equal(b.player('b').mult('taken'), 1);
});

// ---------- mecânica: fraqueza e freio (Aleph Goldstein) ----------
test('fraqueza elétrica: Elétrico frita o chassi (+50% de dano)', () => {
    const b = new Battle(
        [F('Eletricista', 200, 20, [S('Golpe', 10, 'dmg', 1, 1)], { role: 'Lutador', types: ['Eletrico'] })],
        [boss([{ type: 'weakness', types: ['Eletrico'], mult: 1.5 }])]
    );
    const bossHp = b.player('b').fighter.hp;
    fill(b, 'a'); b.useSkill('a', 0);
    assert.equal(bossHp - b.player('b').fighter.hp, 30, '20 de ATK × 1,5 de fraqueza');
});

test('freio anti-sofeio: 70% menos dano a personagens Fofos', () => {
    const b = new Battle(
        [F('Porquinho', 200, 1, [S('Golpe', 10, 'dmg', 1, 1)], { role: 'Fofo', types: ['Terra'] })],
        [F('Chefe', 1000, 10, [S('Canhão', 20, 'dmg', 1, 1)], { rarity: 'legendary', mechanics: [{ type: 'dampen', role: 'Fofo', mult: 0.3 }] })]
    );
    fill(b, 'b'); b.useSkill('b', 0);
    assert.equal(b.player('a').fighter.hp, 200 - 3, '10 de ATK × 0,3 (freio) = 3 de dano');
});

test('os dois novos chefes montam com mundo e bg certos', () => {
    const trio = team(1, 1, 1);
    const a = bossMatch({ boss: BOSSES.find(x => x.id === 'boss_mandragora'), team: trio });
    assert.equal(a.bg, 'world-tellus');
    const b = bossMatch({ boss: BOSSES.find(x => x.id === 'boss_aleph'), team: trio });
    assert.equal(b.bg, 'world-condor');
});

// ---------- mecânica: cuspe de ácido (Mandragora) ----------
test('acidSpit atinge a retaguarda e poupa quem está na frente; solo não tem alvo', () => {
    const trio = [
        F('Primeiro', 200, 5, [S('Soco', 10, 'dmg', 1, 1)]),
        F('Segundo', 200, 1, [S('Soco', 10, 'dmg', 1, 1)]),
        F('Terceiro', 200, 1, [S('Soco', 10, 'dmg', 1, 1)])
    ];
    const b = new Battle(
        trio,
        [boss([{ type: 'acidSpit', every: 2, first: 1, damage: 50, toxicDmg: 2, toxicDuration: 5 }])]
    );
    const frontHp = b.player('a').fighter.hp;
    const secondHp = b.player('a').team[1].hp;
    const thirdHp = b.player('a').team[2].hp;
    run(b, 1200);                                // o ácido abre em 1s
    assert.equal(b.player('a').fighter.hp, frontHp, 'o da frente NÃO foi atingido');
    assert.ok(b.player('a').team[1].hp < secondHp, 'o segundo foi atingido');
    assert.ok(b.player('a').team[2].hp < thirdHp, 'o terceiro foi atingido');
    assert.ok(b.player('a').team[1]?.toxic, 'o segundo ficou envenenado');

    // Solo: só o da frente — a mecânica não acha alvo e fica quietíssima
    const solo = new Battle(
        [F('Solo', 200, 10, [S('Soco', 10, 'dmg', 1, 1)])],
        [boss([{ type: 'acidSpit', every: 1, first: 1, damage: 50, toxicDmg: 2, toxicDuration: 5 }])]
    );
    const h = solo.player('a').fighter.hp;
    run(solo, 4000);
    assert.equal(solo.player('a').fighter.hp, h, 'solo não tem retaguarda => nada acontece');
});

// ---------- ward por golpes (o Ganesha agora quebra por hits, não por dano) ----------
test('barras por golpes: 5 hits quebram, bônus enquanto de pé, vulnerável ao quebrar todas', () => {
    const b = new Battle(
        [F('Herói', 200, 20, [S('Soco', 10, 'dmg', 0.1, 1)])],
        [boss([{ type: 'ward', every: 2, first: 1, count: 2, hits: 5, window: 30, atkPerAliveBar: 2, regenMult: 1.3, atkPerBar: 2, breakVulnerable: 5 }])]
    );
    const baseRegen = b.player('b').regenPerSec();
    const baseAtk = b.player('b').stat('atk');
    run(b, 1100);                                     // abre em 1s
    assert.equal(b.player('b').stat('atk'), baseAtk + 4, '+2 ATK por barra viva (2 barras)');
    assert.ok(b.player('b').regenPerSec() > baseRegen, 'energia 30% mais rapida enquanto as barras estao de pe');
    const bossHp = b.player('b').fighter.hp;
    fill(b, 'a');
    for (let k = 0; k < 5; k++) b.useSkill('a', 0);   // 5 golpes derrubam a primeira barra
    assert.equal(b.player('b').stat('atk'), baseAtk + 2, 'quebrou uma: +2 ATK');
    for (let k = 0; k < 5; k++) b.useSkill('a', 0);   // mais 5 derrubam a segunda
    assert.equal(b.player('b').stat('atk'), baseAtk, 'quebrou tudo: sem ATK extra');
    assert.ok(b.player('b').has('vulnerable'), 'todas quebradas -> chefe vulneravel');
    assert.equal(b.player('b').regenPerSec(), baseRegen, 'bonus de energia acabou');
    assert.ok(b.player('b').fighter.hp < bossHp, 'as barras por golpes nao absorvem dano');
});

// ---------- rebalanceamento dos chefes da Caçada ----------
test('fase pode conceder efeitos ao chefe (último suspiro)', () => {
    const b = new Battle(
        [F('Herói', 100, 1, [S('Golpe', 10, 'dmg', 1, 1)])],
        [boss([{ type: 'phase', hpBelow: 0.5, effects: [{ type: 'immortal', target: 'self', duration: 5 }] }])]
    );
    b.player('b').fighter.hp = 400;                       // 40% da barra: dispara a fase
    run(b, 100);
    const mod = b.player('b').mods.find(m => m.key === 'immortal');
    assert.ok(mod, 'a fase aplicou imortalidade no chefe');
    assert.equal(mod.total, 5000, '5s viraram 5000ms');
    b.damageFighter(b.player('b'), b.player('b').fighter, 9999, {});
    assert.equal(b.player('b').fighter.hp, 1, 'a imortalidade segurou a queda');
});

test('piso de dificuldade maior: solárico não derrete mais o chefe', () => {
    const byId = (id) => BOSSES.find(b => b.id === id);
    assert.ok(BOSS.hpTeam(1) >= 0.75, 'o solo deixou de ser 40% da vida');
    assert.ok(BOSS.hpTeam(3) > BOSS.hpTeam(1), 'o time ainda aumenta a vida');
    assert.ok(BOSS.atkTeam(1) >= 0.95, 'ataque base também subiu');
    assert.ok(BOSS.ascension.pulseMult <= 0.8, 'pulsos aceleram sem sufocar no teto');
    for (const b of BOSSES) assert.ok(b.maxHp >= 180, `${b.id}: vida base reforçada`);
    const mef = byId('boss_mefyst');
    assert.ok(scaleBoss(mef, team(1), 0).maxHp >= mef.maxHp * 0.75, 'solo recebe pelo menos 75% da vida base');
});

test('Mefyst: dreno passivo, juízo, vingança e último suspiro imortal', () => {
    const mef = BOSSES.find(b => b.id === 'boss_mefyst');
    const rift = mef.mechanics.find(m => m.type === 'rift');
    assert.ok(rift && rift.drainHp >= 2 && rift.drainEvery <= 3 && rift.drainEnergy > 0, 'fome passiva configurada');
    assert.ok(mef.mechanics.some(m => m.type === 'phase' && (m.effects || []).some(e => e.type === 'immortal')), 'fase imortal');
    assert.ok(mef.mechanics.some(m => m.type === 'pulse' && m.stopAbove != null && (m.effects || []).some(e => e.type === 'damage')), 'pulse só no último suspiro');
    assert.ok(mef.skills.some(s => s.missingHp > 0), 'skill com Juízo');
    assert.ok(mef.skills.some(s => s.vengeance > 0), 'skill com Vingança');

    const b = new Battle(
        [F('Herói', 200, 1, [S('Golpe', 10, 'dmg', 0.1, 1)])],
        [boss([{ type: 'rift', every: 9999, drainEvery: 1, drainHp: 5, drainEnergy: 40 }])]
    );
    b.player('a').energy = 50;
    const hp = b.player('a').fighter.hp;
    run(b, 1200);
    assert.ok(b.player('a').fighter.hp < hp, 'a fome tira vida sem precisar de skill');
    assert.ok(b.player('a').energy < 50, 'a fome também morde a energia');
});

test('Ganesha ataca em vez de ficar só se curando', () => {
    const g = BOSSES.find(b => b.id === 'boss_ganesha');
    const prece = g.skills.find(s => s.name === 'Prece de Ganesha');
    const golpe = g.skills.find(s => s.name === 'Golpe Solar');
    assert.ok(prece.cooldown >= 10, 'a cura tem recarga longa');
    assert.ok(prece.effects.some(e => e.type === 'heal' && e.value === 15), 'a prece cura 15 HP');
    assert.ok(golpe.mult >= 0.7, 'o golpe solar continua sendo o ataque principal');

    // Com a IA Difícil, o ataque vale mais que a cura+haste num duelo normal.
    // (Sem o aquecimento: durante ele o chefe não conjura e não regenera energia.)
    const acordado = { ...g, mechanics: g.mechanics.filter(m => m.type !== 'warmup') };
    const b = new Battle(
        [F('Herói', 400, 6, [S('Golpe', 20, 'dmg', 0.8, 1)])],
        [acordado]
    );
    const ai = new AI(b, 'b', { seed: 3 });
    const ctx = ai.read(b.player('b'), b.player('a'), b.player('b').fighter);
    assert.ok(ai.skillValue(golpe, ctx) > ai.skillValue(prece, ctx), 'o dano pontua mais que a prece');
});

test('Ganesha tem exatamente três habilidades: Solar, Prece e Investida', () => {
    const g = BOSSES.find(b => b.id === 'boss_ganesha');
    assert.deepEqual(g.skills.map(s => s.name), ['Golpe Solar', 'Prece de Ganesha', 'Investida da Luz']);
    const investida = g.skills.find(s => s.name === 'Investida da Luz');
    assert.ok(investida.cooldown >= 10, 'a área tem recarga longa');

    const b = new Battle(
        [F('Herói', 100000, 1, [])],
        [{ ...g }],
        { seed: 7 }
    );
    const ai = new AI(b, 'b', { seed: 7, level: bossAiLevel(3) });
    let areas = 0;
    b.on(e => {
        if (e.type !== 'skill' || e.name !== 'Ganesha') return;
        if (e.aoe) areas++;
    });
    for (let t = 0; t < 60000 && !b.winner; t += 100) {
        b.tick(100);
        ai.update(100);
    }
    assert.ok(areas <= 2, `os ataques em área não podem virar spam (${areas} em 60s)`);
});

test('Ganesha: Prece 30E limpa/cura/pressa, Solar 30E e Investida 50E com dispel em área', () => {
    const g = BOSSES.find(b => b.id === 'boss_ganesha');
    const prece = g.skills.find(s => s.name === 'Prece de Ganesha');
    const solar = g.skills.find(s => s.name === 'Golpe Solar');
    const investida = g.skills.find(s => s.name === 'Investida da Luz');

    assert.equal(prece.cost, 30);
    assert.equal(prece.cooldown, 10);
    assert.deepEqual(prece.effects.map(e => e.type), ['cleanse', 'heal', 'haste']);
    assert.equal(prece.effects.find(e => e.type === 'heal').value, 15);
    assert.equal(prece.effects.find(e => e.type === 'haste').duration, 8);
    assert.equal(solar.cost, 30);
    assert.equal(solar.mult, 0.7);
    assert.equal(solar.hits, 1);
    assert.equal(solar.effects.find(e => e.type === 'vulnerable').duration, 10);
    assert.equal(investida.cost, 50);
    assert.equal(investida.aoe, true);
    const dispel = investida.effects.find(e => e.type === 'dispel');
    assert.ok(dispel?.aoe, 'o dispel da Investida atinge o time inimigo');
    assert.match(describeEffect(dispel), /TODO o time inimigo/);
});

test('Prece de Ganesha limpa debuffs, cura e dá pressa', () => {
    const prece = BOSSES.find(b => b.id === 'boss_ganesha').skills.find(s => s.name === 'Prece de Ganesha');
    const b = new Battle(
        [F('Herói', 100, 1, [])],
        [F('Ganesha', 1000, 6, [prece], { rarity: 'legendary' })]
    );
    const P = b.player('b');
    P.fighter.hp = 20;
    P.addMod(new Modifier({ key: 'veneno', tag: 'debuff', durationMs: 10000 }));
    P.energy = 100;
    assert.equal(b.useSkill('b', 0), true);
    assert.equal(P.fighter.hp, 35, 'cura 15 HP');
    assert.equal(P.has('veneno'), false, 'removeu o debuff');
    assert.ok(P.has('haste'), 'ganhou pressa');
});

test('Investida da Luz dispela todos os inimigos vivos, inclusive a reserva', () => {
    const investida = BOSSES.find(b => b.id === 'boss_ganesha').skills.find(s => s.name === 'Investida da Luz');
    const b = new Battle(
        [F('A', 100, 1, []), F('B', 100, 1, []), F('C', 100, 1, [])],
        [F('Ganesha', 1000, 6, [investida], { rarity: 'legendary' })]
    );
    const P = b.player('a');
    for (let i = 0; i < P.team.length; i++) {
        P.active = i;
        P.addMod(new Modifier({ key: `buff${i}`, tag: 'buff', durationMs: 10000 }));
    }
    P.active = 0;
    assert.equal(P.mods.filter(m => m.tag === 'buff').length, 3);
    b.player('b').energy = 100;
    assert.equal(b.useSkill('b', 0), true);
    assert.equal(P.mods.filter(m => m.tag === 'buff').length, 0, 'limpou os três lutadores');
});

test('habilidade com cooldown só volta depois da recarga (e a IA não a considera)', () => {
    const cdSkill = S('Golpe Lento', 10, 'dmg', 0.2, 1, [], { cooldown: 3 });
    const b = new Battle(
        [F('A', 100, 5, [cdSkill])],
        [F('B', 100000, 1, [S('Golpe', 10, 'dmg', 0.1, 1)])]
    );
    const ai = new AI(b, 'a', { seed: 4 });
    const ready = () => b.player('a').skillCdLeft(b.player('a').fighter, 0, b.time);
    const me = () => b.player('a'), foe = () => b.player('b');
    assert.equal(ready(), 0, 'começa pronta');
    b.player('a').energy = 100;
    assert.equal(b.useSkill('a', 0), true);
    assert.ok(ready() > 2900 && ready() <= 3000, 'a recarga começou');
    b.player('a').energy = 100;
    assert.equal(b.useSkill('a', 0), false, 'não dispara durante a recarga');
    assert.equal(ai.pickDumb(me(), foe(), me().fighter), -1, 'a IA distraída não sortea skill em recarga');
    ai.smart(me(), foe(), me().fighter);
    assert.equal(me().energy, 100, 'a IA esperta não conjura skill em recarga');
    run(b, 3100);
    assert.equal(ready(), 0, 'a recarga terminou');
    b.player('a').energy = 100;
    assert.equal(b.useSkill('a', 0), true, 'pode usar de novo');
});

test('Cthulhu: pulsos mais espaçados, travas curtas e cooldown nas habilidades', () => {
    const cth = BOSSES.find(b => b.id === 'boss_cthulhu');
    for (const s of cth.skills) assert.ok(s.cooldown >= 8, `${s.name}: cooldown generoso`);
    const toque = cth.skills.find(s => s.name === 'Toque do Vazio');
    assert.ok(toque.effects.some(e => e.type === 'energylock' && e.duration <= 2), 'a trava da skill é curta');
    const dil = cth.mechanics.find(m => m.banner === '⏳ DILATAÇÃO TEMPORAL');
    assert.ok(dil.every >= 42 && dil.first >= 24, 'a primeira dilatação demora mais');
    assert.ok((dil.effects || []).some(e => e.type === 'energylock' && e.duration <= 3), 'a trava do pulso é curta');
    const ruin = cth.mechanics.find(m => m.banner === '🌀 DESTRUIÇÃO TEMPORAL');
    assert.ok(ruin.every >= 52 && ruin.first >= 34, 'a destruição também espaçou');
    const fast = scaleBoss(cth, team(1, 1, 1), BOSS.ascension.maxLevel)
        .mechanics.find(m => m.banner === '⏳ DILATAÇÃO TEMPORAL');
    assert.equal(fast.every, Math.max(1, Math.ceil(dil.every * BOSS.ascension.pulseMult)));
    assert.ok(fast.every >= 25, 'no PROTOCOLO FINAL ainda volta antes, mas sem sufocar');
});

test('Cthulhu: Espiral inverte efeitos e troca energia; Colapso é 3x0,5 em área sem roxa', () => {
    const cth = BOSSES.find(b => b.id === 'boss_cthulhu');
    const espiral = cth.skills.find(s => s.name === 'Espiral Temporal');
    assert.equal(espiral.cost, 30);
    assert.deepEqual(espiral.effects.map(e => e.type), ['invert_buffs', 'swap_energy']);
    assert.match(describeEffect(espiral.effects[0]), /INVERSÃO/);
    assert.match(describeEffect(espiral.effects[1]), /TROCA DE ENERGIA/);
    const colapso = cth.skills.find(s => s.name === 'Colapso Temporal');
    assert.equal(colapso.channel, undefined, 'não é skill roxa');
    assert.equal(colapso.mult, 0.5);
    assert.equal(colapso.hits, 3);
    assert.equal(colapso.aoe, true);
    const wound = colapso.effects.find(e => e.type === 'wound');
    const stun = colapso.effects.find(e => e.type === 'stun');
    assert.ok(wound?.aoe && wound.percent === 10);
    assert.ok(stun?.aoe && stun.duration === 1.2);
    assert.match(describeEffect(wound), /EM ÁREA/);
});

test('Espiral Temporal: buffs/debuffs invertem e as barras trocam depois do custo', () => {
    const espiral = BOSSES.find(b => b.id === 'boss_cthulhu').skills.find(s => s.name === 'Espiral Temporal');
    const b = new Battle(
        [F('Herói', 200, 5, [])],
        [F('Cthulhu', 1000, 6, [espiral], { rarity: 'legendary' })]
    );
    const A = b.player('a'), B = b.player('b');
    A.addMod(new Modifier({ key: 'escudo', tag: 'buff', durationMs: 10000, stats: { atk: 5 } }));
    A.addMod(new Modifier({ key: 'fraqueza', tag: 'debuff', durationMs: 10000, stats: { atk: -2 } }));
    B.addMod(new Modifier({ key: 'veneno', tag: 'debuff', durationMs: 10000, mult: { regen: 0.5 } }));
    B.addMod(new Modifier({ key: 'pressa', tag: 'buff', durationMs: 10000, mult: { regen: 1.5 } }));
    A.energy = 25;
    B.energy = 70;                                     // 30E do custo saem antes da troca: 40E
    assert.equal(b.useSkill('b', 0), true);
    assert.equal(B.has('escudo'), true, 'o buff do herói foi para o chefe');
    assert.equal(A.has('escudo'), false);
    assert.equal(B.has('fraqueza'), true, 'o debuff do herói foi para o chefe');
    assert.equal(A.has('fraqueza'), false);
    assert.equal(A.has('veneno'), true, 'o debuff do chefe veio para o herói');
    assert.equal(B.has('veneno'), false);
    assert.equal(A.has('pressa'), true, 'o buff do chefe veio para o herói');
    assert.equal(B.has('pressa'), false);
    assert.equal(B.energy, 25, 'o chefe ficou com a energia do herói');
    assert.equal(A.energy, 40, 'o herói ficou com a energia do chefe depois do custo');
});

test('Colapso Temporal: fere e atordoa toda a equipe, sem virar canalização', () => {
    const colapso = BOSSES.find(b => b.id === 'boss_cthulhu').skills.find(s => s.name === 'Colapso Temporal');
    const b = new Battle(
        [F('A', 400, 1, []), F('B', 400, 1, [])],
        [F('Cthulhu', 1000, 20, [colapso], { rarity: 'legendary' })]
    );
    const A = b.player('a'), B = b.player('b');
    B.energy = 100;
    assert.equal(b.useSkill('b', 0), true);
    assert.equal(B.cast, null, 'skill normal: não fica conjurando');
    for (let i = 0; i < 2; i++) {
        A.active = i;
        assert.ok(A.fighter.hp < 400, `lutador ${i} levou dano`);
        assert.ok(A.fighter.woundPct > 0, `lutador ${i} ficou ferido`);
        assert.ok(A.has('stun'), `lutador ${i} foi atordoado`);
    }
});

test('Rei Demônio: ataque e reação ao crítico foram suavizados', () => {
    const rei = BOSSES.find(b => b.id === 'boss_rei_demonio');
    assert.ok(rei.atk <= 6, 'ataque base reduzido');
    assert.ok(rei.mechanics.some(m => m.type === 'charge'), 'golpe carregado continua avisando');
    const charge = rei.mechanics.find(m => m.type === 'charge');
    assert.ok(charge.atkPercent <= 120 && charge.windup >= 3, 'o golpe carregado avisa mais e dói menos');
    const crown = rei.mechanics.find(m => m.type === 'crit_react');
    assert.ok(crown.reflect >= 0.1 && crown.reflect <= 0.2 && crown.cooldown >= 8, 'coroa reflete menos e espaceja');
    const ceia = rei.mechanics.find(m => m.banner === '🔥 CEIA DE ALMAS');
    assert.ok(ceia.effects.some(e => e.type === 'drain' && e.atkPercent <= 30), 'o dreno foi reduzido');
});

test('Rei Demônio: Postura Púrpura reflete tudo; Garras, Imps e Coroa foram reajustados', () => {
    const rei = BOSSES.find(b => b.id === 'boss_rei_demonio');
    const postura = rei.mechanics.find(m => m.banner === '🟣 POSTURA PÚRPURA');
    assert.deepEqual(postura.effects.map(e => e.type), ['protector_inverse'], 'não é mais contra-ataque');
    assert.equal(postura.effects[0].duration, 4);
    assert.equal(postura.effects[0].share, 1, 'reflete tudo');
    assert.match(describeMechanic(postura), /REFLEXÃO TOTAL/);

    const garras = rei.skills.find(s => s.name === 'Garras do Rei');
    assert.equal(garras.cost, 25);
    assert.equal(garras.mult, 0.6);
    assert.equal(garras.hits, 1);
    assert.equal(garras.effects.find(e => e.type === 'weak').duration, 8);

    const imps = rei.skills.find(s => s.name === 'Imps Vorazes');
    assert.equal(imps.cost, 30);
    assert.deepEqual(imps.effects.map(e => e.type), ['summon'], 'agora invoca em vez de bater com veneno');
    const inv = imps.effects[0];
    assert.equal(inv.mode, 'volley');
    assert.equal(inv.name, 'Imp Infernal');
    assert.equal(inv.atkPercent, 38);
    assert.equal(inv.every, 3);
    assert.equal(inv.duration, 13);
    assert.equal(inv.aoe, undefined);

    const coroa = rei.skills.find(s => s.name === 'Coroa de Fogo');
    assert.equal(coroa.cost, 60);
    assert.equal(coroa.mult, 1);
    assert.equal(coroa.hits, 1);
    assert.equal(coroa.unavoidable, true, 'acerto garantido');
    assert.equal(coroa.channel, undefined, 'não é skill roxa');
    assert.equal(coroa.aoe, undefined, 'um alvo só');
    assert.equal(coroa.reaperEnergy, 40);
    assert.equal(coroa.reaperHeal, 20);
});

test('Postura Púrpura: o dano vai todo para quem atacou o Rei', () => {
    const postura = BOSSES.find(b => b.id === 'boss_rei_demonio')
        .mechanics.find(m => m.banner === '🟣 POSTURA PÚRPURA').effects[0];
    const b = new Battle(
        [F('Herói', 200, 10, [S('Golpe', 10, 'dmg', 1, 1)])],
        [F('Rei', 200, 1, [S('Postura', 10, 'buff', 0, 0, [postura])], { rarity: 'legendary' })]
    );
    fill(b, 'a'); fill(b, 'b');
    assert.equal(b.useSkill('b', 0), true);
    assert.equal(b.useSkill('a', 0), true);
    assert.equal(b.player('b').fighter.hp, 200, 'o Rei não recebeu o golpe');
    assert.equal(b.player('a').fighter.hp, 190, 'o golpe voltou para quem atacou');
});

test('Garras do Rei: custa 25E, um golpe de 60% e fraqueza de 8s', () => {
    const garras = BOSSES.find(b => b.id === 'boss_rei_demonio').skills.find(s => s.name === 'Garras do Rei');
    const b = new Battle(
        [F('Herói', 500, 10, [])],
        [F('Rei', 500, 10, [garras], { rarity: 'legendary' })]
    );
    const A = b.player('a'), B = b.player('b');
    B.energy = 100;
    assert.equal(b.useSkill('b', 0), true);
    assert.equal(B.energy, 75);
    assert.equal(A.fighter.hp, 494, 'um golpe de 60% do ATK (10 × 0,6)');
    const weak = A.mods.find(m => m.key === 'weak');
    assert.ok(weak, 'o alvo ficou fraco');
    assert.equal(weak.total, 8000);
});

test('Imps Vorazes: invoca imps que disparam sozinhos', () => {
    const imps = BOSSES.find(b => b.id === 'boss_rei_demonio').skills.find(s => s.name === 'Imps Vorazes');
    const b = new Battle(
        [F('Herói', 500, 1, [])],
        [F('Rei', 500, 10, [imps], { rarity: 'legendary' })]
    );
    const B = b.player('b');
    const shots = [];
    b.on(e => { if (e.type === 'damage' && /dispara/.test(e.source || '')) shots.push(e); });
    B.energy = 100;
    assert.equal(b.useSkill('b', 0), true);
    assert.equal(B.energy, 70);
    const m = B.mods.find(x => x.tag === 'summon');
    assert.ok(m, 'o imp foi invocado');
    assert.equal(m.data.mode, 'volley');
    assert.equal(m.data.name, 'Imp Infernal');
    run(b, 9000);
    assert.ok(shots.length >= 2, 'os imps dispararam mais de uma vez');
});

test('Coroa de Fogo: 100% do ATK em um alvo, acerto garantido, sem roxa, e ceifa ao matar', () => {
    const coroa = BOSSES.find(b => b.id === 'boss_rei_demonio').skills.find(s => s.name === 'Coroa de Fogo');
    const b = new Battle(
        [F('Herói', 10, 1, [], { eva: 100 })],
        [F('Rei', 200, 10, [coroa], { rarity: 'legendary' })]
    );
    const A = b.player('a'), B = b.player('b');
    A.fighter.hp = 8;                                   // o golpe de 10 derruba
    B.fighter.hp = 150;                                 // sobra espaço para a cura
    B.energy = 100;
    const reaps = [];
    b.on(e => { if (e.type === 'reaper') reaps.push(e); });
    assert.equal(b.useSkill('b', 0), true);
    assert.equal(B.cast, null, 'não ficou conjurando');
    assert.equal(A.fighter.alive, false, 'acertou mesmo com 100 de esquiva');
    assert.equal(B.energy, 80, 'gastou 60E e recuperou 40E ao ceifar');
    assert.equal(B.fighter.hp, 170, 'curou 20 HP');
    assert.equal(reaps.length, 1);
    assert.equal(reaps[0].energy, 40);
    assert.equal(reaps[0].heal, 20);
});

test('Aleph: três habilidades antes dos 50% — contenção, ataque e sobrecarga', () => {
    const aleph = BOSSES.find(b => b.id === 'boss_aleph');
    assert.equal(aleph.skills.length, 3);
    assert.deepEqual(aleph.skills.map(s => s.name),
        ['Protocolo de Contenção', 'Protocolo de Ataque', 'Sobrecarga']);
    assert.deepEqual(aleph.skills.map(s => s.cost), [30, 25, 65]);
    for (const s of aleph.skills) assert.equal(s.type, 'buff', `${s.name}: não bate fisicamente`);

    const contencao = aleph.skills[0];
    assert.deepEqual(contencao.effects.map(e => e.type), ['summon', 'summon', 'summon']);
    assert.equal(contencao.effects.filter(e => e.mode === 'shared' && e.name === 'Escudo de Plasma').length, 2);
    assert.equal(contencao.effects.filter(e => e.mode === 'buff' && e.name === 'Gerador Tático').length, 1);
    const ataque = aleph.skills[1];
    assert.equal(ataque.effects.length, 2);
    assert.ok(ataque.effects.every(e => e.mode === 'volley' && e.name === 'Drone de Combate'));
    const sobrecarga = aleph.skills[2];
    assert.deepEqual(sobrecarga.effects.map(e => e.type), ['haste', 'shock']);
    assert.equal(sobrecarga.effects[0].duration, 8);
    assert.equal(sobrecarga.effects[1].duration, 5);
    assert.equal(sobrecarga.effects[1].damage, 2);
});

test('Aleph: ao cair abaixo de 50% troca as três habilidades pelos socos', () => {
    const aleph = BOSSES.find(b => b.id === 'boss_aleph');
    const fase = aleph.mechanics.find(m => m.type === 'phase' && m.hpBelow === 0.5);
    assert.deepEqual((fase.skills || []).map(s => s.name), ['Soco Pesado', 'Pisão Pesado', 'Mega Soco']);
    assert.deepEqual((fase.skills || []).map(s => s.cost), [25, 40, 65]);
    assert.equal(fase.skills[0].mult, 0.7);
    assert.equal(fase.skills[0].effects[0].type, 'stun');
    assert.equal(fase.skills[1].aoe, true);
    assert.equal(fase.skills[1].effects[0].value, 5);
    assert.equal(fase.skills[2].mult, 1.5);
    assert.equal(fase.skills[2].effects[0].type, 'shock');

    const b = new Battle(
        [F('Herói', 1000, 1, [])],
        [F('Aleph', 200, 6, aleph.skills, { rarity: 'legendary', mechanics: [fase] })]
    );
    const swaps = [];
    b.on(e => { if (e.type === 'skillSwap') swaps.push(e); });
    b.player('b').fighter.hp = 90;
    b.tick(33);
    assert.equal(swaps.length, 1);
    assert.deepEqual(b.player('b').fighter.skills.map(s => s.name),
        ['Soco Pesado', 'Pisão Pesado', 'Mega Soco']);
    assert.equal(b.player('b').fighter.skills[0].effects[0].target, 'enemy', 'efeitos da fase normalizados');
});

test('Protocolos de Contenção e Ataque invocam a quantidade pedida', () => {
    const [contencao, ataque, sobrecarga] = BOSSES.find(b => b.id === 'boss_aleph').skills;
    const b = new Battle([F('Herói', 500, 1, [])], [F('Aleph', 500, 6, [contencao, ataque, sobrecarga], { rarity: 'legendary' })]);
    const A = b.player('a'), B = b.player('b');
    B.energy = 100;
    assert.equal(b.useSkill('b', 0), true);
    let summons = B.mods.filter(m => m.tag === 'summon');
    assert.equal(summons.length, 3, 'dois escudos e um gerador');
    assert.equal(summons.filter(m => m.data.mode === 'shared').length, 2);
    assert.equal(summons.filter(m => m.data.mode === 'buff').length, 1);
    assert.ok(summons.filter(m => m.data.mode === 'shared').every(m => m.data.redirect === 0.5));

    B.energy = 100;
    assert.equal(b.useSkill('b', 1), true);
    summons = B.mods.filter(m => m.tag === 'summon');
    assert.equal(summons.filter(m => m.data.mode === 'volley').length, 2, 'dois drones');

    B.energy = 100;
    assert.equal(b.useSkill('b', 2), true);
    assert.equal(B.mods.find(m => m.key === 'haste')?.total, 8000);
    assert.equal(A.mods.find(m => m.key === 'shock')?.total, 5000);
});

test('invocados: redirect padrão é 0,2 e dano em área acerta o boneco inteiro sem tirar o do invocador', () => {
    const invocar = S('Invocar', 10, 'buff', 0, 0, [
        { type: 'summon', target: 'self', mode: 'shared', name: 'Escudo', icon: '🛡️', hp: 20, share: 0, duration: 20 }
    ]);
    const b = new Battle(
        [F('Herói', 100, 1, [invocar])],
        [F('Chefe', 100, 5, [S('Golpe', 10, 'dmg', 1, 1)])]
    );
    const A = b.player('a');
    A.energy = 100;
    assert.equal(b.useSkill('a', 0), true);
    const boneco = A.mods.find(m => m.tag === 'summon');
    assert.equal(boneco.data.redirect, 0.2, 'padrão do motor');

    fill(b, 'b');
    b.useSkill('b', 0);                                   // golpe normal: só 20% no boneco
    assert.equal(boneco.data.hp, 19);
    assert.equal(A.fighter.hp, 96, 'o boneco absorveu 1 dos 5');

    const area = new Battle(
        [F('Herói', 100, 1, [invocar])],
        [F('Chefe', 100, 5, [S('Área', 10, 'dmg', 1, 1, [], { aoe: true })])]
    );
    const A2 = area.player('a');
    A2.energy = 100;
    area.useSkill('a', 0);
    const boneco2 = A2.mods.find(m => m.tag === 'summon');
    fill(area, 'b');
    area.useSkill('b', 0);                                // área: boneco leva o golpe inteiro
    assert.equal(boneco2.data.hp, 15, '5 de dano cheio no boneco');
    assert.equal(A2.fighter.hp, 95, 'o invocador continua levando os 5 dele');
});

test('invocados: HP padrão em todos os modos; só shared (ou redirect explícito) absorve dano', () => {
    const invoke = (mode) => S('Invocar', 10, 'buff', 0, 0, [
        { type: 'summon', target: 'self', mode, name: `Boneco ${mode}`, icon: '🪆', duration: 20 }
    ]);
    for (const mode of ['assist', 'retaliate', 'volley', 'buff', 'shared']) {
        const b = new Battle(
            [F('Herói', 100, 1, [invoke(mode)])],
            [F('Chefe', 100, 5, [S('Golpe', 10, 'dmg', 1, 1)])]
        );
        const A = b.player('a');
        A.energy = 100;
        assert.equal(b.useSkill('a', 0), true, mode);
        const puppet = A.mods.find(m => m.tag === 'summon');
        assert.equal(puppet.data.mode, mode);
        assert.equal(puppet.data.hp, 30, `${mode}: HP padrão do invocado`);

        fill(b, 'b');
        b.useSkill('b', 0);
        if (mode === 'shared') {
            assert.equal(puppet.data.redirect, 0.2, 'shared: redirect padrão 0,2');
            assert.equal(puppet.data.hp, 29, 'shared: absorveu 1 do golpe');
            assert.equal(A.fighter.hp, 96, 'shared: dono levou 4');
            b.damageFighter(A, A.fighter, 10, { source: '🦠 TOXIC' });
            assert.equal(puppet.data.hp, 27, 'shared: dano contínuo também chega ao boneco');
            b.damageFighter(A, A.fighter, 5, { source: '🔥 Chão em brasa' });
            assert.equal(puppet.data.hp, 26, 'shared: dano da arena também chega ao boneco');
            b.damageFighter(A, A.fighter, 10, { redirected: true, source: '🛡️ redirecionado' });
            assert.equal(puppet.data.hp, 24, 'shared: dano redirecionado também chega ao boneco');
            assert.ok(b.logs.some(l => /Boneco/.test(l.m) && /levou/.test(l.m)), 'shared: absorção aparece no log');
            assert.ok(b.cues.some(c => String(c.text).includes(`Boneco ${mode}`)), 'shared: absorção vira aviso');
        } else {
            assert.equal(puppet.data.redirect, 0, `${mode}: ofensivo não absorve por padrão`);
            assert.equal(puppet.data.hp, 30, `${mode}: golpe não atinge boneco ofensivo`);
            assert.equal(A.fighter.hp, 95, `${mode}: dono leva o dano cheio`);
            b.damageFighter(A, A.fighter, 10, { source: '🦠 TOXIC' });
            assert.equal(puppet.data.hp, 30, `${mode}: dano contínuo não atinge boneco ofensivo`);
            b.damageFighter(A, A.fighter, 5, { source: '🔥 Chão em brasa' });
            assert.equal(puppet.data.hp, 30, `${mode}: dano da arena não atinge boneco ofensivo`);
            b.damageFighter(A, A.fighter, 10, { redirected: true, source: '🛡️ redirecionado' });
            assert.equal(puppet.data.hp, 30, `${mode}: dano redirecionado não atinge boneco ofensivo`);
        }
    }
});

test('nerf global: os 6 chefes do Boss Hunt causam menos dano e não escalam agressividade sem limite', () => {
    assert.ok(BOSS.ascension.atkPerWin <= 0.01, 'ascensão não pode inflar o ataque');
    assert.ok(BOSS.atkPerLevel <= 0.03, 'nível médio não pode inflar o ataque');
    for (const b of BOSSES) {
        assert.ok(b.atk <= 7, `${b.id}: ataque base contido`);
        for (const m of b.mechanics || []) {
            if (m.type === 'phase') assert.ok((m.mult?.dealt ?? 1) <= 1.05, `${b.id}: fase sem surto de dano`);
            if (m.type === 'enrage') assert.ok(m.max <= 3, `${b.id}: fúria limitada`);
            if (m.type === 'charge') assert.ok(m.atkPercent <= 120, `${b.id}: carga enfraquecida`);
            for (const e of m.effects || []) {
                if (e.type === 'damage' || e.type === 'drain' || e.type === 'flames') {
                    assert.ok((e.atkPercent ?? 0) <= 30, `${b.id}: pulso de dano contido`);
                }
            }
        }
        for (const s of b.skills || []) {
            if (s.type === 'dmg') assert.ok(s.mult <= 1.1, `${b.id}/${s.name}: golpe contido`);
        }
    }
});

test('IA de chefe é mais calma que a IA normal, sem alterar os outros combates', () => {
    for (const lvl of [3, 4]) {
        const base = AI_LEVELS[lvl], calm = bossAiLevel(lvl);
        assert.ok(calm.reaction[0] > base.reaction[0] && calm.reaction[1] > base.reaction[1], `nível ${lvl}: reação mais lenta`);
        assert.ok(calm.smart < base.smart && calm.noise > base.noise, `nível ${lvl}: pensa menos e erra mais`);
        assert.ok(calm.finish < base.finish && calm.interrupt < base.interrupt && calm.defend < base.defend,
            `nível ${lvl}: menos pressão no jogador`);
    }
    assert.deepEqual(AI_LEVELS[4].reaction, [300, 700], 'IA Mestre dos combates normais intacta');
});

test('página Boss Hunt usa o design de info de personagem', () => {
    const html = fs.readFileSync(new URL('../pages/boss-hunt.html', import.meta.url), 'utf8');
    assert.ok(html.includes('<link rel="stylesheet" href="CSS/info.css">'), 'carrega CSS/info.css');
    assert.ok(html.includes('import { showCharInfo } from \'./js/ui/ui-info.js\';'), 'usa showCharInfo');
    assert.ok(html.includes('class="info-btn" data-info="${esc(b.id)}"'), 'botão info-btn 🔍');
    assert.ok(html.includes('>🔍</button>'), 'ícone 🔍');
    assert.ok(html.includes('const bossToChar = (b, ascensionWins = 0) => {'), 'converte chefe para ficha de personagem');
    assert.ok(html.includes('ascensionDisplay(b, ascensionWins)'), 'stats da ficha usam ascensão atual');
    assert.ok(html.includes('showCharInfo([bossToChar(b, hunt.seen[b.id] || 0)], 0)'), 'abre ficha com ascensão do chefe');
    assert.ok(!html.includes('id="info-modal"'), 'sem modal custom do chefe');
});

test('loadBosses filtra apenas chefes canônicos do json/bosses.json (sem vazamento do banco)', () => {
    const src = fs.readFileSync(new URL('../js/modes/boss-hunt-run.js', import.meta.url), 'utf8');
    assert.ok(src.includes("fetch('json/bosses.json')"), 'lê ids canônicos do json');
    assert.ok(src.includes('jsonIds.has(b.id)'), 'filtra por id canônico');
    assert.ok(src.includes('!jsonIds || jsonIds.has(b.id)'), 'fallback seguro se json não carregar');
});

console.log(`\n${n} testes ok`);
