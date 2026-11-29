// node test/story-saqueadores.test.mjs
// Saqueadores do Modo História: Mestre limpa a si mesmo, Batedor é dano bruto,
// Emboscador é muralha que ganha barra ao apanhar e Místico não prende o alvo.
import assert from 'node:assert/strict';
import fs from 'node:fs';

const mem = (m) => ({
    getItem: (k) => m.has(k) ? m.get(k) : null,
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    clear: () => m.clear()
});
globalThis.localStorage = mem(new Map());
globalThis.sessionStorage = mem(new Map());
globalThis.window = globalThis;
globalThis.location = { replace: () => {}, href: '' };

const npcs = JSON.parse(fs.readFileSync(new URL('../json/npcs.json', import.meta.url), 'utf8'));
const byId = (id) => npcs.find((n) => n.id === id);
const effectsOf = (f) => f.skills.flatMap((s) => s.effects || []);
const t = (name, fn) => { fn(); console.log('ok -', name); };

const { ARCO_BOSS_FIGHTS } = await import('../js/data/story-bosses.js');
const { Battle } = await import('../js/engine/battle.js');
const { Modifier } = await import('../js/engine/modifiers.js');
const { runEffects } = await import('../js/engine/effects.js');

t('Mestre dos Saqueadores é Luz, dissipa e limpa os próprios debuffs', () => {
    const m = byId('npc_tl_mestre_saqueador');
    assert.deepEqual(m.types, ['Luz']);
    assert.equal(m.hp, 72, 'HP inalterado');
    assert.equal(m.atk, 15, 'ATK inalterado');
    const types = effectsOf(m).map((e) => e.type);
    assert.equal(types.includes('curse'), false, 'sem maldição');
    assert.equal(types.includes('steal_energy'), false, 'sem roubo de energia');
    assert.equal(types.includes('energylock'), false, 'sem trava de energia');
    assert.ok(effectsOf(m).some((e) => e.type === 'dispel' && e.target === 'enemy'), 'dissipa o inimigo');
    assert.ok(effectsOf(m).some((e) => e.type === 'cleanse' && e.target === 'self'), 'purifica a si mesmo');
});

t('Batedor Saqueador é especialista em dano bruto, sem debuffs', () => {
    const b = byId('npc_tl_saq_batedor');
    assert.equal(b.hp, 26, 'HP inalterado');
    assert.equal(b.atk, 10, 'ATK inalterado');
    assert.ok(b.skills.every((s) => s.type === 'dmg'), 'todas as skills causam dano');
    assert.deepEqual(b.skills.map((s) => s.mult), [0.55, 0.7, 0.9], 'multiplicadores do próprio arco');
    assert.deepEqual(effectsOf(b), [], 'sem efeitos de controle');
});

t('Emboscador das Sombras tem muralha que ganha barra ao apanhar', () => {
    const e = byId('npc_tl_saq_emboscador');
    assert.equal(e.hp, 30, 'HP inalterado');
    assert.equal(e.atk, 11, 'ATK inalterado');
    const wall = effectsOf(e).find((fx) => fx.type === 'bulwark');
    assert.ok(wall, 'muralha presente');
    assert.equal(wall.target, 'self');
    assert.equal(wall.energyPerHit, 10, '10 de energia por golpe recebido');
    assert.equal(wall.reducePerHit, 8);
    assert.equal(wall.maxStacks, 5);
    const types = effectsOf(e).map((fx) => fx.type);
    assert.equal(types.includes('intangible'), false, 'sem intangível');
    assert.equal(types.includes('stun'), false, 'sem atordoamento');
});

t('Místico Saqueador não prende o alvo e tem purificação leve', () => {
    const m = byId('npc_tl_saq_mistico');
    assert.equal(m.hp, 24, 'HP inalterado');
    assert.equal(m.atk, 10, 'ATK inalterado');
    const types = effectsOf(m).map((e) => e.type);
    for (const banned of ['curse', 'weak', 'noswitch', 'stun', 'steal_energy']) {
        assert.equal(types.includes(banned), false, `sem ${banned}`);
    }
    assert.ok(effectsOf(m).some((e) => e.type === 'energy' && e.value < 0) === false, 'sem dreno de energia');
    assert.ok(effectsOf(m).some((e) => e.type === 'cleanse' && e.target === 'self'), 'purifica a si mesmo');
});

t('Mestre da História: pulso purifica em vez de roubar energia', () => {
    const pulse = ARCO_BOSS_FIGHTS.tellus[15].mechanics.find((m) => m.type === 'pulse');
    assert.deepEqual(pulse.effects.map((e) => e.type), ['dispel', 'cleanse']);
    assert.equal(pulse.effects[0].target, 'enemy');
    assert.equal(pulse.effects[1].target, 'self');
    assert.match(pulse.desc, /limpa seus próprios debuffs/);
});

t('cleanse do Mestre remove maldição aplicada nele', () => {
    const fighter = (id, name) => ({ id, name, rarity: 'normal', role: 'X', types: ['Luz'],
        hp: 100, maxHp: 100, atk: 10, crit: 0, eva: 0, skills: [] });
    const b = new Battle([fighter('hero', 'Herói')], [fighter('boss', 'Mestre')], { seed: 1 });
    const boss = b.player('b');
    boss.addMod(new Modifier({ key: 'curse', tag: 'debuff', durationMs: 30000 }));
    assert.equal(boss.has('curse'), true);
    runEffects(b, boss, b.player('a'), [{ type: 'cleanse', target: 'self' }]);
    assert.equal(boss.has('curse'), false, 'purificação destrava o chefe');
});
