// node test/criador-efeitos.test.mjs
// Os dois efeitos do Criador que ganharam campos novos:
//   • Postura de muralha (bulwark): revida, acumula defesa e recarrega a barra ao ser atacada.
//   • Ceifador (reaperHeal / reaperBuff): cura e/ou dá buff ao time ao derrubar um alvo.
import assert from 'node:assert/strict';
import fs from 'node:fs';

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), clear: () => store.clear() };
globalThis.sessionStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {}, clear: () => {} };

const { Battle } = await import('../js/engine/battle.js');
const { Modifier } = await import('../js/engine/modifiers.js');
const { describeSkill, skillBadges } = await import('../js/engine/describe.js');

const S = (name, cost, type, mult, effects = [], extra = {}) => ({ name, cost, type, mult, hits: 1, critBonus: 0, critMult: 1, effects, ...extra });
const F = (name, hp, atk, skills) => ({ id: name, name, rarity: 'rare', role: 'lutador', types: ['Terra'], image: '', hp, maxHp: hp, atk, crit: 0, eva: 0, skills });
const HIT = S('Golpe', 10, 'dmg', 1);
const WALL = (over = {}) => S('Muralha', 10, 'buff', 0, [{ type: 'bulwark', target: 'self', duration: 30,
    reducePerHit: 10, maxStacks: 5, maxReduce: 50, reflect: 0.5, reflectAtk: 0, healPerHit: 0, energyPerHit: 5, ...over }]);

const test = (name, fn) => { fn(); console.log('ok - ' + name); };

test('muralha: cada golpe revida e aumenta a defesa (a carga já vale no golpe)', () => {
    const b = new Battle([F('A', 100, 10, [WALL(), HIT])], [F('B', 100, 10, [HIT])], { seed: 1 });
    b.player('a').energy = 100;
    assert.equal(b.useSkill('a', 0), true, 'muralha ativada');

    const events = [];
    b.on(e => { if (e.type === 'countered') events.push(e); });
    const A = b.player('a').fighter, B = b.player('b').fighter;
    b.player('b').energy = 100; b.useSkill('b', 0);
    assert.equal(A.hp, 91, '10 - 10% da 1ª carga');
    assert.equal(B.hp, 96, 'revida 50% de 9 = 4');
    b.player('b').energy = 100; b.useSkill('b', 0);
    assert.equal(A.hp, 83, '10 - 20% da 2ª carga');
    assert.equal(B.hp, 92, 'revida 50% de 8 = 4');
    b.player('b').energy = 100; b.useSkill('b', 0);
    assert.equal(A.hp, 76, '10 - 30% da 3ª carga');
    assert.equal(B.hp, 89, 'revida 50% de 7 = 3');

    const bw = b.player('a').mods.find(m => m.key === 'bulwark').data;
    assert.deepEqual([bw.stacks, bw.reduce], [3, 30]);
    assert.equal(events.length, 3, 'um aviso de revide por golpe');
    assert.equal(events[0].reflected, 4);
});

test('muralha: revida somente golpes com atacante (veneno/dano direto não devolve)', () => {
    const b = new Battle([F('A', 100, 10, [WALL()])], [F('B', 100, 10, [HIT])], { seed: 2 });
    b.player('a').energy = 100; b.useSkill('a', 0);
    const A = b.player('a').fighter, B = b.player('b').fighter;
    b.direct(b.player('b'), b.player('a'), 10, { source: '🦠 veneno' });
    assert.equal(A.hp, 91, 'dano direto ainda sofre a redução da muralha');
    assert.equal(B.hp, 100, 'mas não leva revide');
});

test('muralha: cada golpe do atacante recarrega a barra de energia', () => {
    const b = new Battle([F('A', 100, 10, [WALL({ reflect: 0 })])], [F('B', 100, 10, [HIT])], { seed: 21 });
    b.player('a').energy = 100;
    assert.equal(b.useSkill('a', 0), true, 'muralha ativada');
    b.player('a').energy = 0;                       // zera depois de ativar (o custo já foi pago)

    b.player('b').energy = 100; b.useSkill('b', 0);
    assert.equal(b.player('a').energy, 5, 'primeiro golpe: +5 de energia');
    b.player('b').energy = 100; b.useSkill('b', 0);
    assert.equal(b.player('a').energy, 10, 'segundo golpe: +5 de energia');
    b.player('b').energy = 100; b.useSkill('b', 0);
    assert.equal(b.player('a').energy, 15, 'terceiro golpe: +5 de energia');
});

test('muralha: dano direto (veneno/dreno) não dá energia', () => {
    const b = new Battle([F('A', 100, 10, [WALL({ reflect: 0 })])], [F('B', 100, 10, [HIT])], { seed: 22 });
    b.player('a').energy = 100; b.useSkill('a', 0);
    b.player('a').energy = 0;
    b.direct(b.player('b'), b.player('a'), 10, { source: '🦠 veneno' });
    assert.equal(b.player('a').energy, 0, 'golpe direto não recarrega a barra');
});

test('muralha: energia por golpe é limitada a 50 e a barra a 100', () => {
    const b = new Battle([F('A', 100, 10, [WALL({ reflect: 0, energyPerHit: 999 })])], [F('B', 100, 10, [HIT])], { seed: 23 });
    b.player('a').energy = 100; b.useSkill('a', 0);
    b.player('a').energy = 0;
    b.player('b').energy = 100; b.useSkill('b', 0);
    assert.equal(b.player('a').energy, 50, 'motor limita energyPerHit a 50');
    b.player('b').energy = 100; b.useSkill('b', 0);
    assert.equal(b.player('a').energy, 100, 'a barra não passa de 100');
});

test('ceifador: cura TODOS os aliados vivos ao derrubar o alvo', () => {
    const sk = S('Ceifar', 20, 'dmg', 20, [], { reaperHeal: 8 });
    const b = new Battle(
        [F('A', 100, 10, [sk]), F('A2', 50, 5, [HIT])],
        [F('B', 5, 5, [HIT])], { seed: 3 });
    b.player('a').fighter.hp = 60;
    b.player('a').team[1].hp = 30;
    b.player('a').energy = 100;
    const events = [];
    b.on(e => { if (e.type === 'reaper') events.push(e); });
    assert.equal(b.useSkill('a', 0), true);
    assert.equal(b.player('b').fighter.alive, false);
    assert.equal(b.player('a').fighter.hp, 68, 'quem ceifou curou 8');
    assert.equal(b.player('a').team[1].hp, 38, 'o reserva também curou 8');
    assert.equal(events[0].heal, 16, 'evento informa o total curado');
});

test('ceifador: concede buff de time com duração configurável; nobuffs bloqueia', () => {
    const sk = S('Ceifar', 20, 'dmg', 20, [], { reaperBuff: 'haste', reaperBuffDur: 5 });
    const b = new Battle([F('A', 100, 10, [sk]), F('A2', 100, 5, [HIT])], [F('B', 5, 5, [HIT])], { seed: 4 });
    b.player('a').energy = 100;
    b.useSkill('a', 0);
    const mod = b.player('a').mods.find(m => m.key === 'haste');
    assert.ok(mod, 'buff de time entrou');
    assert.equal(mod.left, 5000, 'duração configurada');
    assert.equal(mod.team, true, 'vale para a equipe inteira');

    const b2 = new Battle([F('A', 100, 10, [sk])], [F('B', 5, 5, [HIT])], { seed: 5 });
    b2.player('a').addMod(new Modifier({ key: 'selo', tag: 'debuff', flags: ['noBuffs'], durationMs: 10000 }));
    b2.player('a').energy = 100;
    b2.useSkill('a', 0);
    assert.equal(b2.player('a').mods.some(m => m.key === 'haste'), false, 'selado: não recebe o buff');
});

test('ceifador: cura respeita a arena Sem Cura', () => {
    const sk = S('Ceifar', 20, 'dmg', 20, [], { reaperHeal: 8 });
    const b = new Battle([F('A', 100, 10, [sk])], [F('B', 5, 5, [HIT])], { seed: 6, arena: { rule: 'nohealing' } });
    b.player('a').fighter.hp = 60;
    b.player('a').energy = 100;
    b.useSkill('a', 0);
    assert.equal(b.player('a').fighter.hp, 60, 'Sem Cura: a cura do ceifador vale 0');
});

test('descrições e badges mostram as mecânicas novas', () => {
    const wall = WALL();
    assert.ok(describeSkill(wall).some(l => /Revida 50% do dano recebido/.test(l)));
    assert.ok(describeSkill(wall).some(l => /ganha 5 de energia por golpe de atacante/.test(l)));
    assert.ok(skillBadges(wall).includes('⚔️ Muralha que revida'));
    assert.ok(skillBadges(wall).includes('⚡ Muralha que carrega'));

    const sk = S('Ceifar', 20, 'dmg', 20, [], { reaperHeal: 8, reaperBuff: 'haste' });
    assert.ok(describeSkill(sk).some(l => /CEIFADOR: ao derrotar.*cura 8 HP em cada aliado vivo.*concede Pressa/.test(l)));
    assert.ok(skillBadges(sk).includes('💀 Ceifador'));
});

test('os dois Criadores expõem energyPerHit na Postura de muralha', () => {
    for (const path of ['../js/pages/criador.js', '../js/pages/criador-aux.js']) {
        const src = fs.readFileSync(new URL(path, import.meta.url), 'utf8');
        const at = src.indexOf("bulwark:      {");
        assert.ok(at >= 0, `${path}: definição de bulwark não encontrada`);
        const rest = src.slice(at);
        const next = rest.search(/\n\s{4}[a-z_]+:\s*\{/);   // próxima definição de efeito
        const bloco = next >= 0 ? rest.slice(0, next) : rest;
        assert.match(bloco, /energyPerHit/, `${path}: falta energyPerHit no bulwark`);
        assert.match(bloco, /0 a 50/, `${path}: falta o limite documentado (0 a 50)`);
    }
});

console.log('\nEfeitos do Criador (muralha que revida/carrega + ceifador de time): tudo ok');
