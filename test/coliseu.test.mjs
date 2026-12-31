// node test/coliseu.test.mjs — Modo Coliseu: dinâmicas de arena, campeões, matchmaking e recompensas (sem navegador).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Battle } from '../js/engine/battle.js';
import { AI } from '../js/engine/ai.js';
import { RULES } from '../js/engine/arena.js';
import { MECHANICS, describeMechanic } from '../js/engine/mechanics.js';
import { EFFECTS } from '../js/engine/effects.js';
import { describeEffect } from '../js/engine/describe.js';
import { makeRng } from '../js/engine/rng.js';
import { coliseuMatch, buildOpponents, pickRule, rewardsFor, isChampionFight, championFor, avgLevel,
    CHAMPION_EVERY, championHpMult, CHAMPION_LEVEL_BONUS, REWARD } from '../js/modes/coliseu.js';
import { rarityKey } from '../js/core/progression.js';
import { onlyCurrentChampions } from '../js/modes/coliseu-run.js';

const read = (p) => JSON.parse(fs.readFileSync(new URL(p, import.meta.url), 'utf8'));
const CHAMPS = read('../json/campeoes.json'), NPCS = read('../json/npcs.json'), CHARS = read('../json/personagens.json');
const POOL = [...CHARS, ...NPCS];
const by = (id) => CHAMPS.find(c => c.id === id);

const S = (name, cost, type, mult, hits, effects = [], extra = {}) => ({ name, cost, type, mult, hits, critBonus: 0, critMult: 1, effects, ...extra });
const F = (name, hp, atk, crit, eva, skills, extra = {}) => ({ id: name, name, rarity: 'normal', level: 1, role: 'X', types: ['Y'], image: '', hp, maxHp: hp, atk, crit, eva, skills, ...extra });
const run = (b, ms, step = 33) => { for (let t = 0; t < ms && !b.winner; t += step) b.tick(step); };
const fill = (b, side) => { b.player(side).energy = 100; };
let n = 0;
const test = (name, fn) => { try { fn(); n++; console.log('  ✓', name); } catch (e) { console.error('  ✗', name, '\n', e); process.exitCode = 1; } };

// ---------- dados ----------
test('campeões: 20 chefes, regra e mecânicas-assinatura existem, ficha completa', () => {
    assert.equal(CHAMPS.length, 20);
    assert.deepEqual(CHAMPS.map(c => c.order), Array.from({ length: 20 }, (_, i) => i + 1));
    assert.equal(new Set(CHAMPS.map(c => c.id)).size, 20);
    const sigs = new Set();
    for (const c of CHAMPS) {
        assert.ok(RULES[c.rule], `${c.id}: regra ${c.rule}`);
        assert.ok(Array.isArray(c.mechanics) && c.mechanics.length === 1, `${c.id}: mechanics[] com 1 assinatura`);
        for (const m of c.mechanics) {
            assert.ok(MECHANICS[m.type], `${c.id}: mecânica ${m.type}`);
            const d = describeMechanic(m);
            assert.ok(d && !/^Mecânica: /.test(d), `${c.id}: descrição de ${m.type}`);
            sigs.add(m.type);
        }
        assert.ok(c.desc && c.icon && c.image, `${c.id}: desc/icon/image`);
        assert.match(c.image, /^img\/npcs\/camp_[a-z_]+\.png$/, `${c.id}: imagem PNG`);
        const pngFile = new URL(`../${c.image}`, import.meta.url);
        assert.ok(fs.existsSync(pngFile), `${c.id}: sprite faltando (${c.image})`);
        const png = fs.readFileSync(pngFile);
        assert.equal(png.readUInt32BE(0), 0x89504e47, `${c.id}: PNG inválido`);
        assert.equal(png[25], 6, `${c.id}: PNG precisa ter canal alpha`);
        assert.ok(png.readUInt32BE(16) >= 128 && png.readUInt32BE(20) >= 128, `${c.id}: sprite pequeno demais`);
        assert.equal(c.skills.length, 3);
    }
    assert.equal(sigs.size, 20, 'cada chefe tem uma mecânica-assinatura única');
    assert.match(describeMechanic(by('camp_pompeu').mechanics[0]), /não pode trocar/);
    assert.match(describeMechanic(by('camp_pompeu').mechanics[0]), /ATK/);
});

test('roster do Coliseu: só os 20 atuais; campeões antigos do banco são ignorados', () => {
    const fromDb = [
        { id: 'camp_colosso', name: 'Colosso de Pedra', order: 1, image: 'img/npcs/camp_colosso.svg' },
        { id: 'camp_ceifador', name: 'Ceifador', order: 2, image: 'img/npcs/camp_ceifador.svg' },
        { id: 'camp_adriano', name: 'Adriano (banco)', desc: 'desc do banco', order: 99, image: 'img/npcs/camp_adriano.svg' },
    ];
    const list = onlyCurrentChampions(CHAMPS, fromDb);
    assert.equal(list.length, 20);
    assert.deepEqual(list.map(c => c.id), CHAMPS.map(c => c.id));
    assert.ok(!list.some(c => c.id === 'camp_colosso' || c.id === 'camp_ceifador'));
    const adriano = list.find(c => c.id === 'camp_adriano');
    assert.equal(adriano.name, 'Adriano (banco)');
    assert.equal(adriano.desc, 'desc do banco');
    assert.equal(adriano.order, CHAMPS[0].order, 'a ordem local prevalece');
    assert.equal(adriano.image, CHAMPS[0].image, 'a arte local prevalece');
});

// Regressão do "hit kill" do Tito: o documento antigo no Firestore (atkPercent 180, vulnMult 2.25,
// hp 39, atk 14, chargeRequired 3, custos 25/35) não pode sobrescrever a ficha local do JSON.
test('ficha local manda: documento atrasado do banco não ressuscita o Tito antigo', () => {
    const local = by('camp_tito');
    const titoVelhoDoBanco = {
        id: 'camp_tito', name: 'Tito (banco)', desc: 'desc velha do banco', order: 5, image: 'img/npcs/camp_tito.svg',
        hp: 39, maxHp: 39, atk: 14, crit: 4, eva: 3,
        mechanics: [{ type: 'charge', every: 20, first: 8, windup: 2.5, atkPercent: 180, vulnMult: 2.25, vulnS: 5 }],
        skills: local.skills.map(s => ({ ...s, cost: 25, chargeRequired: 3 }))
    };
    const merged = onlyCurrentChampions(CHAMPS, [titoVelhoDoBanco]).find(c => c.id === 'camp_tito');
    assert.equal(merged.mechanics[0].atkPercent, local.mechanics[0].atkPercent, 'atkPercent local (50) prevalece sobre o 180 do banco');
    assert.equal(merged.mechanics[0].vulnMult, local.mechanics[0].vulnMult, 'vulnMult local prevalece');
    assert.equal(merged.hp, local.hp, 'stats locais prevalecem');
    assert.equal(merged.atk, local.atk, 'stats locais prevalecem');
    assert.deepEqual(merged.skills.map(s => s.cost), local.skills.map(s => s.cost), 'skills locais prevalecem');
    assert.equal(merged.name, 'Tito (banco)', 'apresentação (nome) pode vir do banco');
    assert.equal(merged.order, local.order, 'ordem local');
    assert.equal(merged.image, local.image, 'arte local');
});

test('Tito: carga é 50% do ATK (nem 180% do hit kill, nem o typo 0.5%)', () => {
    const m = by('camp_tito').mechanics[0];
    assert.equal(m.type, 'charge');
    assert.equal(m.atkPercent, 50, '50% do ATK: a investida machuca sem one-shot');
    assert.ok(m.vulnMult <= 1.5, 'janela de exposição contida');
    // Na prática: com ATK 26 (luta 30 realista), a investida dá floor(26*0.5)*1.3 ≈ 16 — não mata
    // ninguém de vida cheia. Com 180% dava floor(26*1.8)*1.3 ≈ 60: hit kill.
    const hit50 = Math.floor(26 * 0.5) * 1.3;
    const hit180 = Math.floor(26 * 1.8) * 1.3;
    assert.ok(hit50 < 20 && hit180 > 55, '50% é golpe de trueiro; 180% é atropelamento');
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
const hitFoe = (b, { amount = 20, from = 'a', direct = false, crit = false } = {}) => {
    const A = b.player(from), D = b.player(from === 'a' ? 'b' : 'a');
    return b.deliver({ amount, crit, blocked: false, attacker: A, defender: D, target: D.fighter, direct, source: 'teste' });
};

test('Adriano: guarda reduz o dano normalmente e abre janelas em que ele leva mais dano', () => {
    const { b } = champBattle(by('camp_adriano'), [F('A', 400, 5, 0, 0, [])]);
    const P = b.player('b');
    assert.equal(P.mult('regen'), 0.75);
    assert.equal(hitFoe(b, { amount: 20, direct: true }), 9);          // 20 × 0.45 (guarda fechada)
    const opened = [];
    b.on(e => { if (e.type === 'opening' && e.open) opened.push(e); });
    run(b, 8200);
    assert.equal(opened.length, 1, 'janela de guarda aberta aos 8s');
    assert.equal(hitFoe(b, { amount: 20, direct: true }), 32);        // 20 × 1.6 (guarda aberta)
    run(b, 5200);
    assert.equal(hitFoe(b, { amount: 20, direct: true }), 9);         // fechou de novo
});

test('César: a Legião invoca legionários que atacam e dão +2 ATK enquanto vivos', () => {
    const { b } = champBattle(by('camp_cesar'), [F('A', 500, 3, 0, 0, [])]);
    const P = b.player('b');
    const atk0 = P.stat('atk');
    let ev = null;
    b.on(e => { if (e.type === 'legion') ev = e; });
    run(b, 10500);
    assert.ok(ev, 'legião invocada aos 10s');
    const summons = P.mods.filter(m => m.tag === 'summon');
    assert.ok(summons.length >= 1, 'legionário em campo');
    assert.equal(summons[0].data.mode, 'assist');
    assert.ok(P.mods.some(m => m.key.startsWith('summonBuff:') && m.stats?.atk === 2), '+2 ATK da legião');
    assert.equal(P.stat('atk'), atk0 + 2);
});

test('Nero: incendeia a frente e, se o alvo já queima, espalha e sobe de nível', () => {
    const team = [F('A1', 300, 2, 0, 0, []), F('A2', 300, 2, 0, 0, []), F('A3', 300, 2, 0, 0, [])];
    const { b } = champBattle(by('camp_nero'), team);
    const A = b.player('a');
    const flames = (i) => A.mods.find(m => m.key === 'flames' && (m.owner == null || m.owner === i));
    let spreads = 0;
    b.on(e => { if (e.type === 'wildfire' && e.spread) spreads++; });
    run(b, 15300);
    assert.ok(flames(0), 'frente em chamas');
    assert.equal(flames(0).data.pct, 10);
    assert.ok(!flames(1) && !flames(2), 'só a frente queima no primeiro disparo');
    run(b, 14700);
    assert.equal(spreads, 1);
    for (let i = 0; i < 3; i++) {
        const m = flames(i);
        assert.ok(m, `alvo ${i} em chamas`);
        assert.equal(m.data.pct, 16, 'nível 2: 10% + 6%');
    }
});

test('Vespasiano: muros de 5 golpes cada dão +2 ATK por barra de pé', () => {
    const { b } = champBattle(by('camp_vespasiano'), [F('A', 400, 1, 0, 0, [])]);
    const P = b.player('b');
    const atk0 = P.stat('atk');
    let ward = null;
    b.on(e => { if (e.type === 'ward' && e.bars.length) ward = e; });
    run(b, 20100);
    assert.ok(ward, 'muros erguidos aos 20s');
    assert.equal(ward.bars.length, 2);
    assert.equal(ward.max, 5);
    assert.equal(P.stat('atk'), atk0 + 4, '+2 ATK por barra viva');
});

test('Tito: avisa, carrega e desfere o aríete; se bloqueado com escudo, fica exposto', () => {
    const { b } = champBattle(by('camp_tito'), [F('A', 500, 1, 0, 0, [])]);
    const A = b.player('a'), B = b.player('b');
    let warned = 0;
    b.on(e => { if (e.type === 'mech' && /ARÍETE/.test(e.title || '')) warned++; });
    run(b, 8300);
    assert.ok(warned >= 1, 'avisou a investida aos 8s');
    EFFECTS.shield.apply({ b, src: A, dst: A, ef: { type: 'shield', target: 'self', duration: 5 } });
    assert.ok(A.mods.some(m => m.key === 'shield'));
    run(b, 2700);
    assert.ok(B.mods.some(m => m.key === 'chargeStun' && m.data?.exposed), 'exposto após o escudo');
});

test('Trajano: só ganha ATK acumulativo depois de 45s de luta', () => {
    const { b } = champBattle(by('camp_trajano'), [F('A', 500, 1, 0, 0, [])]);
    const P = b.player('b');
    const atk0 = P.stat('atk');
    run(b, 44800);
    assert.equal(P.stat('atk'), atk0);
    run(b, 8400);
    assert.equal(P.stat('atk'), atk0 + 1);
});

test('Marco Aurélio: ao levar um crítico, reflete 35% do dano e se cura 6', () => {
    const { b } = champBattle(by('camp_marco_aurelio'), [F('A', 400, 10, 0, 0, [])]);
    const A = b.player('a'), P = b.player('b');
    P.fighter.hp = P.fighter.maxHp - 40;
    let reacted = 0;
    b.on(e => { if (e.type === 'critReact') reacted++; });
    hitFoe(b, { amount: 20, from: 'a', direct: false, crit: true });
    assert.equal(reacted, 1);
    assert.equal(A.fighter.hp, 400 - 7, 'reflete 35% de 20');
    assert.equal(P.fighter.hp, P.fighter.maxHp - 40 - 20 + 6, 'cura 6 depois do golpe');
    hitFoe(b, { amount: 20, from: 'a', direct: true, crit: true });
    assert.equal(reacted, 1, 'dano direto não dispara a reação');
});

test('Cômodo: cada golpe recebido acumula +1 ATK permanente (até 8), dano direto não conta', () => {
    const { b } = champBattle(by('camp_comodo'), [F('A', 500, 5, 0, 0, [])]);
    const P = b.player('b');
    const atk0 = P.stat('atk');
    for (let i = 0; i < 3; i++) hitFoe(b, { amount: 1, from: 'a', direct: false });
    assert.equal(P.stat('atk'), atk0 + 3);
    hitFoe(b, { amount: 1, from: 'a', direct: true });
    assert.equal(P.stat('atk'), atk0 + 3);
    for (let i = 0; i < 8; i++) hitFoe(b, { amount: 1, from: 'a', direct: false });
    assert.equal(P.stat('atk'), atk0 + 8, 'teto de 8 acúmulos');
});

test('Espártaco: ao cair abaixo de 66% e 33% convoca gladiadores e ganha pressa', () => {
    const { b } = champBattle(by('camp_espartaco'), [F('A', 500, 1, 0, 0, [])]);
    const P = b.player('b'), f = P.fighter;
    const ups = [];
    b.on(e => { if (e.type === 'uprising') ups.push(e); });
    run(b, 100);
    assert.equal(ups.length, 0);
    f.hp = Math.floor(f.maxHp * 0.6);
    run(b, 100);
    assert.equal(ups.length, 1);
    assert.ok(P.mods.some(m => m.tag === 'summon'), 'gladiador rebelde em campo');
    assert.ok(P.mods.some(m => m.key === 'haste'), 'pressa');
    f.hp = Math.floor(f.maxHp * 0.3);
    run(b, 100);
    assert.equal(ups.length, 2);
    assert.ok(P.mods.filter(m => m.tag === 'summon').length >= 2, 'segundo levante');
});

test('Aníbal: a carga de elefantes atinge o time inteiro e aplica fraqueza', () => {
    const team = [F('A1', 400, 2, 0, 0, []), F('A2', 400, 2, 0, 0, []), F('A3', 400, 2, 0, 0, [])];
    const { b } = champBattle(by('camp_anibal'), team);
    const A = b.player('a');
    let stampede = null;
    b.on(e => { if (e.type === 'stampede') stampede = e; });
    run(b, 10100);
    assert.ok(stampede, 'carga disparada aos 10s');
    assert.ok(stampede.amount > 0);
    for (const f of A.team) assert.ok(f.hp < f.maxHp, `${f.name} levou dano em área`);
    assert.ok(A.mods.some(m => m.type === 'weak' || (m.data && m.data.mech !== undefined) || m.key === 'weak' || (m.stats && m.stats.atk < 0)), 'fraqueza aplicada');
    assert.equal(A.team.filter(f => f.alive).length, 3);
});

test('Cipião: dispela buffs, aplica fraqueza e converte cada buff removido em +1 ATK', () => {
    const team = [F('A', 400, 5, 0, 0, [S('preparo', 10, 'buff', 0, 0, [
        { type: 'stat', stat: 'atk', value: 5, target: 'self', duration: 60 },
        { type: 'stat', stat: 'crit', value: 15, target: 'self', duration: 60 }
    ])])];
    const { b } = champBattle(by('camp_scipiao'), team);
    const A = b.player('a'), P = b.player('b');
    const atk0 = P.stat('atk');
    fill(b, 'a'); b.useSkill('a', 0);
    assert.equal(A.stat('atk'), 10);
    let tac = null;
    b.on(e => { if (e.type === 'tactician') tac = e; });
    run(b, 8300);
    assert.ok(tac, 'tática disparada aos 8s');
    assert.equal(tac.removed, 2);
    assert.equal(tac.added, 2);
    assert.equal(P.stat('atk'), atk0 + 2);
    assert.equal(A.stat('atk'), 5 - 3, 'buffs removidos e fraqueza −3 ATK');
});

test('Cleópatra: o beijo atordoa só quem está na frente, drena energia e a cura', () => {
    const team = [F('A1', 400, 5, 0, 0, []), F('A2', 400, 5, 0, 0, [])];
    const { b } = champBattle(by('camp_cleopatra'), team);
    const A = b.player('a'), P = b.player('b');
    A.energy = 100;
    P.fighter.hp = P.fighter.maxHp - 30;
    let charm = null;
    b.on(e => { if (e.type === 'charm') charm = e; });
    run(b, 9200);
    assert.ok(charm, 'beijo aos 9s');
    assert.equal(charm.stunned, true);
    assert.equal(charm.drained, 18);
    assert.ok(A.has('stunned'), 'frente atordoada');
    assert.ok(!A.mods.some(m => m.key === 'stun' && m.owner === 1), 'reserva não é atordoada');
    assert.equal(P.fighter.hp, P.fighter.maxHp - 30 + 8, 'cura 8');
});

test('Vercingetórix: emboscada aplica sangramento na frente e ganha pressa', () => {
    const { b } = champBattle(by('camp_vercingetorix'), [F('A', 500, 2, 0, 0, [])]);
    const A = b.player('a'), P = b.player('b');
    let emb = null;
    b.on(e => { if (e.type === 'guerrilla') emb = e; });
    run(b, 8300);
    assert.ok(emb, 'emboscada aos 8s');
    assert.ok(A.mods.some(m => m.key === 'bleed'), 'sangramento na frente');
    assert.ok(P.mods.some(m => m.key === 'haste'), 'pressa');
});

test('Zenóbia: miragem dá +35 de esquiva e postura de contra-ataque', () => {
    const { b } = champBattle(by('camp_zenobia'), [F('A', 500, 2, 0, 0, [])]);
    const P = b.player('b');
    const eva0 = P.stat('eva');
    let mir = null;
    b.on(e => { if (e.type === 'mirage') mir = e; });
    run(b, 8300);
    assert.ok(mir, 'miragem aos 8s');
    assert.equal(P.stat('eva'), eva0 + 35);
    assert.ok(P.has('counterStance'), 'postura de contra-ataque');
});

test('Átila: bloqueia a cura inimiga enquanto vive e seus golpes aplicam sangramento', () => {
    const { b } = champBattle(by('camp_atila'), [F('A', 500, 2, 0, 0, [])]);
    const A = b.player('a'), P = b.player('b');
    assert.ok(A.has('noHeal'), 'cura bloqueada pela aura do Flagelo');
    assert.equal(b.heal(A, A.fighter, 20), 0);
    hitFoe(b, { amount: 10, from: 'b', direct: false });
    assert.ok(A.mods.some(m => m.key === 'bleed'), 'golpe de Átila faz sangrar');
    assert.ok(P.fighter.hp > 0);
});

test('Belisário: testudo reduz o dano, acumula golpes e devolve dano em área ao abrir', () => {
    const { b } = champBattle(by('camp_belisario'), [F('A', 600, 2, 0, 0, [])]);
    const A = b.player('a');
    let start = null, end = null;
    b.on(e => { if (e.type === 'testudo') { if (e.active) start = e; else end = e; } });
    for (let t = 0; t < 10000 && !start; t += 33) b.tick(33);
    assert.ok(start, 'testudo aberto aos 9s');
    assert.equal(hitFoe(b, { amount: 20, from: 'a', direct: true }), 9);   // 20 × 0.45
    assert.equal(hitFoe(b, { amount: 20, from: 'a', direct: true }), 9);
    run(b, 4300);
    assert.ok(end, 'testudo fechou');
    assert.equal(end.hits, 2);
    assert.ok(end.amount >= 10, `devolveu dano em área (${end?.amount})`);
    assert.ok(A.fighter.hp < 600, 'time inimigo levou o revide');
});

test('Alexandre: inimigos a ≤50% ou derrotados dão cura, pressa e +2 ATK permanente (até 3x)', () => {
    const team = [F('A1', 400, 1, 0, 0, []), F('A2', 400, 1, 0, 0, []), F('A3', 400, 1, 0, 0, [])];
    const { b } = champBattle(by('camp_alexandre'), team);
    const A = b.player('a'), P = b.player('b');
    const atk0 = P.stat('atk');
    P.fighter.hp = P.fighter.maxHp - 40;
    A.team[0].hp = 150;
    b.tick(33);
    assert.equal(P.stat('atk'), atk0 + 2, '1º domínio');
    assert.ok(P.mods.some(m => m.key === 'haste'), 'pressa da conquista');
    assert.ok(P.fighter.hp > P.fighter.maxHp - 40, 'curou');
    A.team[1].hp = 0;
    b.tick(33);
    assert.equal(P.stat('atk'), atk0 + 4, '2º domínio');
    A.team[2].hp = 0;
    b.tick(33);
    assert.equal(P.stat('atk'), atk0 + 6, '3º domínio');
    A.team[0].hp = 10;
    b.tick(33);
    assert.equal(P.stat('atk'), atk0 + 6, 'teto de 3 conquistas');
});

test('campeões: partidas terminam sem travar (IA x IA)', () => {
    for (const c of CHAMPS) {
        const team = CHARS.slice(0, 3);
        const m = coliseuMatch({ team, pool: POOL, champions: [c], fight: CHAMPION_EVERY, rng: makeRng(5) });
        const b = new Battle(m.teamA, m.teamB, { seed: 5, arena: m.arena });
        const a1 = new AI(b, 'a', { seed: 1 }), a2 = new AI(b, 'b', { seed: 2 });
        for (let i = 0; i < 30000 && !b.winner; i++) { b.tick(33); a1.update(33); a2.update(33); }
        assert.ok(b.winner, `${c.id}: não terminou`);
    }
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
    assert.deepEqual([50, 55, 60, 65, 70, 75].map(f => championFor(f, CHAMPS).id),
        CHAMPS.slice(9, 15).map(c => c.id));
    assert.deepEqual([5, 25, 45, 55].map(f => championFor(f, CHAMPS, 1).id),
        [CHAMPS[10].id, CHAMPS[14].id, CHAMPS[18].id, CHAMPS[0].id]);
});

test('"Trancados" só sai com 2+ lutadores', () => {
    for (let s = 0; s < 200; s++) assert.notEqual(pickRule(makeRng(s), { teamSize: 1 }), 'lockdown');
    assert.ok(Array.from({ length: 300 }, (_, s) => pickRule(makeRng(s), { teamSize: 3 })).includes('lockdown'));
});

test('recompensas: campeão paga mais; XP/moedas escalam com a luta; poeira garantida; fracos ganham +50% XP', () => {
    const team = [{ id: 'a', level: 8 }, { id: 'b', level: 8 }, { id: 'c', level: 2 }];
    const avg = 6, r = rewardsFor({ fight: 3, champion: false, avgLv: avg, team }), rc = rewardsFor({ fight: 5, champion: true, avgLv: avg, team });
    assert.deepEqual(r.weak, ['c']); assert.deepEqual(r.normal, ['a', 'b']);
    assert.equal(r.weakXp, Math.round(r.xp * 1.5));
    assert.ok(rc.coins >= r.coins * 4, 'campeão paga pelo menos 4× em moedas');
    // O multiplicador de campeão é exatamente 3× XP — comparado na MESMA luta (a XP também escala com o nº da luta).
    const rcNormal = rewardsFor({ fight: 5, champion: false, avgLv: avg, team });
    assert.equal(rc.xp, rcNormal.xp * 3, 'campeão dá 3× o XP da mesma luta');
    assert.ok(rc.xp > r.xp, 'XP sobe com o número da luta');
    // Poeira estelar: só campeões, com extra no fechamento do ciclo (luta 50).
    assert.equal(r.dust, 0, 'luta comum não dá poeira');
    assert.equal(rc.dust, REWARD.championDust, 'campeão dá poeira garantida');
    const team20 = [{ id: 'a', level: 20 }, { id: 'b', level: 20 }, { id: 'c', level: 20 }];
    const f1 = rewardsFor({ fight: 1, champion: false, avgLv: 20, team: team20 });
    const f50 = rewardsFor({ fight: 50, champion: false, avgLv: 20, team: team20 });
    assert.ok(f50.xp > f1.xp && f50.coins > f1.coins, 'lutas mais tarde pagam mais XP e moedas');
    const final = rewardsFor({ fight: 50, champion: true, avgLv: 20, team: team20 });
    assert.equal(final.dust, REWARD.championDust + REWARD.cycleClearDust, 'luta 50: poeira de campeão + bônus de ciclo');
    assert.ok(final.coins > rc.coins, 'luta 50 campeã paga mais que campeão do início');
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
