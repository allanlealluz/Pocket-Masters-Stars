// node test/reaper.test.mjs — Ceifador (energia + duração de buffs ao derrotar um alvo)
// e habilidade roxa disponível para todas as naturezas (dano, cura, buff, debuff).
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), clear: () => store.clear() };
globalThis.sessionStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {}, clear: () => {} };

const { Battle } = await import('../js/engine/battle.js');
const { Modifier } = await import('../js/engine/modifiers.js');
const { applyAwake, awakePool } = await import('../js/core/awaken.js');

const S = (name, cost, type, mult, effects = [], extra = {}) => ({ name, cost, type, mult, hits: 1, critBonus: 0, critMult: 1, effects, ...extra });
const F = (name, hp, atk, skills) => ({ id: name, name, rarity: 'rare', role: 'lutador', types: ['Terra'], image: '', hp, maxHp: hp, atk, crit: 0, eva: 0, skills });

// --- 1) matou com golpe normal: energia e TODOS os buffs do autor somam ---
{
    const sk = S('Ceifar', 20, 'dmg', 20, [], { reaperEnergy: 20, reaperDuration: 3 });
    const b = new Battle([F('A', 100, 10, [sk])], [F('B', 5, 5, [S('X', 10, 'dmg', 1)])], { seed: 1 });
    const A = b.player('a');
    A.energy = 30;                                    // 30 - 20 de custo + 20 do ceifador = 30
    A.addMod(new Modifier({ key: 'buffA', tag: 'buff', durationMs: 5000, stats: { atk: 2 } }));
    A.addMod(new Modifier({ key: 'teamA', tag: 'buff', team: true, durationMs: 4000, mult: { atk: 1.1 } }));
    A.addMod(new Modifier({ key: 'debuff', tag: 'debuff', durationMs: 5000 }));

    const events = [];
    b.on(e => { if (e.type === 'reaper') events.push(e); });
    assert.equal(b.useSkill('a', 0), true);
    assert.equal(b.player('b').fighter.alive, false, 'o alvo caiu');
    assert.equal(A.energy, 30, '10E + 20E do ceifador');
    assert.equal(A.mods.find(m => m.key === 'buffA').left, 8000, 'buff pessoal ganhou 3s');
    assert.equal(A.mods.find(m => m.key === 'teamA').left, 7000, 'buff de equipe também ganhou 3s');
    assert.equal(A.mods.find(m => m.key === 'debuff').left, 5000, 'debuff do próprio lutador não é estendido');
    assert.equal(events.length, 1, 'um evento de ceifador por queda');
    assert.equal(events[0].target, 'B');
    console.log('ok - ceifador: energia e buffs somam ao derrotar');
}

// --- 2) o despertar soma com os campos da ficha e aparece nas quatro naturezas ---
{
    assert.ok(awakePool(S('D', 20, 'dmg', 1), null).some(a => a.id === 'universal_ceifador'));
    assert.ok(awakePool(S('C', 20, 'heal', 0), null).some(a => a.id === 'universal_ceifador'));
    assert.ok(awakePool(S('B', 20, 'buff', 0), null).some(a => a.id === 'universal_ceifador'));
    assert.ok(awakePool(S('E', 20, 'debuff', 0), null).some(a => a.id === 'universal_ceifador'));

    const skill = S('Misto', 20, 'dmg', 1, [], { reaperEnergy: 5, reaperDuration: 1 });
    const f = F('A', 100, 10, [skill]);
    applyAwake({ awake: { '0': 'universal_ceifador' } }, f);
    assert.equal(f.skills[0].reaperEnergy, 25, '5 da ficha + 20 do despertar');
    assert.equal(f.skills[0].reaperDuration, 4, '1s da ficha + 3s do despertar');
    console.log('ok - despertar Ceifador soma e cobre todas as naturezas');
}

// --- 3) habilidade ROXA de cura/buff/debuff: canaliza e dispara normalmente ---
{
    for (const [type, effects] of [
        ['heal', [{ type: 'heal', target: 'self', value: 5 }]],
        ['buff', [{ type: 'stat', stat: 'atk', value: 3, target: 'self', duration: 5 }]],
        ['debuff', [{ type: 'stat', stat: 'atk', value: -3, target: 'enemy', duration: 5 }]]
    ]) {
        const sk = S('Roxa ' + type, 30, type, 0, effects, { channel: true, channelMult: 10 });
        const b = new Battle([F('A', 100, 10, [sk])], [F('B', 100, 5, [S('X', 10, 'dmg', 1)])], { seed: 2 });
        b.player('a').energy = 30;
        assert.equal(b.useSkill('a', 0), true, `${type} entrou em canalização`);
        assert.ok(b.player('a').cast, `${type} está conjurando`);
        b.tick(1000);
        assert.equal(b.player('a').cast, null, `${type} disparou ao fim da canalização`);
    }
    console.log('ok - roxa funciona em cura, buff e debuff');
}

// --- 4) ceifador também dispara em dano causado por efeito (sem golpe) ---
{
    const sk = S('Ruína', 30, 'debuff', 0, [{ type: 'damage', target: 'enemy', value: 40, source: 'teste' }], { reaperEnergy: 15 });
    const b = new Battle([F('A', 100, 10, [sk])], [F('B', 20, 5, [S('X', 10, 'dmg', 1)])], { seed: 3 });
    b.player('a').energy = 40;                        // 40 - 30 de custo + 15 do ceifador = 25
    b.useSkill('a', 0);
    assert.equal(b.player('b').fighter.alive, false, 'o dano do efeitu derrubou o alvo');
    assert.equal(b.player('a').energy, 25, 'o dano de efeito também ativa o ceifador');
    console.log('ok - ceifador vale para dano de efeito em skill não-ofensiva');
}

console.log('\nCeifador: tudo ok');
