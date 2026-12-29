// node test/synergy.test.mjs
// Reforços de time (sinergias): detecção, aplicação e ganchos de evento de cada bônus.
import assert from 'node:assert/strict';

const store = { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.sessionStorage = store;
globalThis.localStorage = store;
globalThis.window = { location: { href: '' } };

const { Battle } = await import('../js/engine/battle.js');
const { Modifier } = await import('../js/engine/modifiers.js');
const { narrate, cueOf } = await import('../js/engine/narrator.js');
const { SYNERGIES, SYNERGY_BY_ID, detectSynergies, applySynergyToBattle } = await import('../js/modes/synergy.js');

const S = (name, cost, type, mult = 0, effects = [], extra = {}) =>
    ({ name, cost, type, mult, hits: 1, critBonus: 0, critMult: 1, effects, ...extra });
const F = (id, { types = ['Y'], role = 'Zzz', skills = [S('hit', 10, 'dmg', 1)], hp = 100, atk = 10 } = {}) =>
    ({ id, name: id, rarity: 'normal', role, types, image: '', hp, maxHp: hp, atk, crit: 0, eva: 0, skills });
const t = (name, fn) => { fn(); console.log('ok -', name); };

function setup(id, { tier = 'strong', teamA = [F('a')], teamB = [F('b1'), F('b2')] } = {}) {
    const b = new Battle(teamA, teamB);
    const def = SYNERGY_BY_ID[id];
    assert.ok(def, `sinergia existe: ${id}`);
    assert.equal(applySynergyToBattle(b, 'a', { ...def, bonus: def[tier] }), true, `aplicou ${id}`);
    return b;
}

t('detecção: 2 = base, 3 = forte, várias podem qualificar', () => {
    const team = [F('x', { types: ['Fogo'], role: 'Mágico' }), F('y', { types: ['Fogo'], role: 'Mágico' })];
    const found = detectSynergies(team);
    assert.equal(found.find(s => s.id === 'el:fogo')?.tier, 2);
    assert.equal(found.find(s => s.id === 'ro:magico')?.tier, 2);
    const strong = detectSynergies([...team, F('z', { types: ['Fogo'], role: 'Mágico' })]);
    assert.equal(strong.find(s => s.id === 'el:fogo')?.tier, 3);
    assert.ok(strong.find(s => s.id === 'el:fogo')?.bonus.label.includes('chamas'));
});

t('todas as sinergias aplicam nos dois tiers sem estourar', () => {
    for (const def of SYNERGIES) for (const tier of ['weak', 'strong']) setup(def.id, { tier });
});

t('fogo: +15% dano e chamas por 4s no forte (2s no base)', () => {
    const b = setup('el:fogo');
    const P = b.player('a');
    assert.equal(P.mods.find(m => m.key === 'synergy:el:fogo').mult.dealt, 1.15);
    P.energy = 100; b.useSkill('a', 0);
    assert.equal(b.player('b').mods.find(m => m.key === 'flames').total, 4000);
    const c = setup('el:fogo', { tier: 'weak' });
    c.player('a').energy = 100; c.useSkill('a', 0);
    assert.equal(c.player('b').mods.find(m => m.key === 'flames').total, 2000);
});

t('água: hab de buff drena energia do inimigo (e limpa debuffs no forte)', () => {
    const b = setup('el:agua', { teamA: [F('a', { skills: [S('buff', 0, 'buff')] })] });
    const P = b.player('a');
    const events = [];
    b.on(e => events.push(e));
    P.addMod(new Modifier({ key: 'weak', tag: 'debuff', durationMs: 5000 }));
    P.energy = 100; b.player('b').energy = 50;
    b.useSkill('a', 0);
    assert.equal(b.player('b').energy, 40);
    assert.equal(P.mods.some(m => m.key === 'weak'), false, 'o forte limpa os debuffs do time');
    assert.ok(!events.some(e => e.type === 'freeze'), 'dreno de energia não é congelamento (sem gelo visual)');
    assert.ok(events.some(e => e.type === 'energyDrain' && e.amount === 10), 'emite dreno de energia próprio');

    const c = setup('el:agua', { tier: 'weak', teamA: [F('a', { skills: [S('buff', 0, 'buff')] })] });
    c.player('a').addMod(new Modifier({ key: 'weak', tag: 'debuff', durationMs: 5000 }));
    c.player('a').energy = 100; c.player('b').energy = 50;
    c.useSkill('a', 0);
    assert.equal(c.player('b').energy, 40);
    assert.equal(c.player('a').mods.some(m => m.key === 'weak'), true, 'o base só drena');
});

t('dreno de energia aparece no log como dreno (não como Congelamento)', () => {
    const line = narrate({ type: 'energyDrain', name: 'Inimigo', amount: 10 });
    assert.ok(line && /energia/i.test(line.m) && !/Congelamento/i.test(line.m));
    const cues = cueOf({ type: 'energyDrain', side: 'b', name: 'Inimigo', amount: 10 });
    assert.ok(cues.length === 1 && !/❄️|CONGELADA/.test(cues[0].text));
});

t('terra/vento/elétrico: atributos de equipe', () => {
    assert.equal(setup('el:terra').player('a').team[0].maxHp, 130);
    assert.equal(setup('el:vento').player('a').team[0].crit, 30);
    assert.equal(setup('el:eletrico').player('a').energy, 30);
});

t('planta: +20% cura e ataque envenena', () => {
    const b = setup('el:planta');
    const P = b.player('a');
    assert.equal(P.mods.find(m => m.key === 'synergy:el:planta').mult.heal, 1.2);
    P.energy = 100; b.useSkill('a', 0);
    assert.equal(b.player('b').team[0].toxic?.dmg, 2);
});

t('neutro: +30% crítico e ataque limpa buffs do alvo', () => {
    const b = setup('el:neutro');
    const P = b.player('a'), Q = b.player('b');
    assert.equal(P.team[0].crit, 30);
    Q.addMod(new Modifier({ key: 'mark', tag: 'buff', durationMs: 5000 }));
    P.energy = 100; b.useSkill('a', 0);
    assert.equal(Q.mods.some(m => m.key === 'mark'), false);
});

t('luz: buff/cura limpa debuffs e cura 5% no base', () => {
    const b = setup('el:luz', { tier: 'weak', teamA: [F('a', { skills: [S('buff', 0, 'buff')] })] });
    const P = b.player('a');
    P.addMod(new Modifier({ key: 'weak', tag: 'debuff', durationMs: 5000 }));
    P.team[0].hp = 50; P.energy = 100;
    b.useSkill('a', 0);
    assert.equal(P.mods.some(m => m.key === 'weak'), false);
    assert.equal(P.team[0].hp, 55);
});

t('trevas: esquiva base e buffs ao matar', () => {
    const b = setup('el:trevas');
    const P = b.player('a');
    assert.equal(P.team[0].eva, 15);
    b.damageFighter(b.player('b'), b.player('b').team[0], 1000, {});
    assert.ok(P.mods.some(m => String(m.key).startsWith('synergy:el:trevas:kill')), 'o buff de abate entrou');
    assert.equal(P.energy, 30);
});

t('mecânico: habilidade de buff invoca o drone', () => {
    const b = setup('ro:mecanico', { teamA: [F('a', { role: 'Mecânico', skills: [S('buff', 0, 'buff')] })] });
    b.player('a').energy = 100;
    b.useSkill('a', 0);
    assert.ok(b.player('a').mods.some(m => m.tag === 'summon'));
});

t('fofo: +30% ataque e +20% cura no forte', () => {
    const P = setup('ro:fofo').player('a');
    assert.equal(P.team[0].atk, 13);
    assert.equal(P.mods.find(m => m.key === 'synergy:ro:fofo').mult.heal, 1.2);
});

t('selvagem/lutador: atributos', () => {
    const s = setup('ro:selvagem').player('a').team[0];
    assert.deepEqual([s.eva, s.crit], [15, 15]);
    const l = setup('ro:lutador').player('a').team[0];
    assert.deepEqual([l.atk, l.crit], [12, 15]);
});

t('herói: texto corrigido e protetor + muralha no início', () => {
    const def = SYNERGY_BY_ID['ro:heroi'];
    assert.equal(def.name, 'Herói');
    for (const txt of [def.icon, def.weak.label, def.strong.label]) assert.ok(!txt.includes('?'), `texto limpo: ${txt}`);
    const P = setup('ro:heroi').player('a');
    assert.ok(P.mods.some(m => m.key === 'protector'));
    assert.ok(P.mods.some(m => m.key === 'bulwark'));
});

t('mágico: +10% ataque e +15% de duração dos buffs no base', () => {
    const P = setup('ro:magico', { tier: 'weak' }).player('a');
    assert.equal(P.team[0].atk, 11);
    P.addMod(new Modifier({ key: 'x', tag: 'buff', durationMs: 1000 }));
    const m = P.mods.find(x => x.key === 'x');
    assert.equal(m.total, 1150);
    assert.equal(m.remaining, 1150);
    P.addMod(m);
    assert.equal(m.total, 1150, 'não escala duas vezes o mesmo mod');
});

console.log('\nReforços de time: tudo ok');
