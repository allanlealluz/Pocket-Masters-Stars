// node test/awaken.test.mjs — DESPERTAR (Treinador): só no nível máximo, pool por tipo,
// preço pelo custo da habilidade (800 → 2000), reset com metade e os novos efeitos llegàndo à luta.
import assert from 'node:assert/strict';
import fs from 'node:fs';

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), clear: () => store.clear() };
globalThis.sessionStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {}, clear: () => {} };

const { Battle } = await import('../js/engine/battle.js');
const { applyProgress } = await import('../js/core/progression.js');
const { startAwaken, resetAwaken, getProfile } = await import('../js/core/save.js');
const { applyAwake, awakePrice, awakeRefundFor, awakePool, isAwakenable, AWAKENINGS } = await import('../js/core/awaken.js');
const { copiedCost } = await import('../js/engine/steal.js');

const S = (name, cost, type, mult, hits, effects = [], extra = {}) => ({ name, cost, type, mult, hits, critBonus: 0, critMult: 1, effects, ...extra });
const F = (name, role, type, hp, atk, crit, eva, skills) => ({ id: name, name, rarity: 'rare', role, types: [type], image: '', hp, maxHp: hp, atk, crit, eva, skills });
const profile = (lv = 15, awake = {}, awakePrice = {}) => ({
    v: 1, coins: 9000, baseDone: true, aux: [], training: [],
    chars: { teste: { r: 'rare', lv, xp: 0, spent: { vida: 0, atq: 0, esq: 0, crit: 0 }, awake, awakePrice } }
});
const base = () => F('Teste', 'Lutador', 'Terra', 100, 10, 0, 0, [
    S('Soco', 10, 'dmg', 1, 1),
    S('Postura', 20, 'buff', 0, 0, []),
    S('Cura', 25, 'heal', 0, 0, [{ type: 'heal', value: 8, target: 'self' }])
]);

// --- 1) só no nível máximo ---
{
    store.set('pocketProfile', JSON.stringify(profile(10)));
    assert.equal(isAwakenable(getProfile().chars.teste), false, 'abaixo do nível máximo não desperta');
    const r = startAwaken('teste', 0, 'sangria', 30);
    assert.deepEqual(r, { ok: false, reason: 'max' });
    console.log('ok - bloqueado fora do nível máximo');
}

// --- 2) pool por tipo: dano/cura/buff/debuff/steal ---
{
    const c = base();
    assert.ok(awakePool(c.skills[0]).every(a => a.kind === 'dmg'));
    assert.ok(awakePool(c.skills[1]).every(a => a.kind === 'buff'));
    assert.ok(awakePool(c.skills[2]).every(a => a.kind === 'heal'));
    const stealSkill = { ...S('Roubo', 30, 'buff', 0, 0, []), steal: { mode: 'steal' } };
    assert.ok(awakePool(stealSkill).every(a => a.kind === 'steal'));
    console.log('ok - pool por tipo');
}

// --- 3) preço pelo custo da habilidade: 10E→800, 30E→1153, 78E+→2000 ---
{
    assert.equal(awakePrice(10), 800);
    assert.equal(awakePrice(15), 888);
    assert.equal(awakePrice(30), 1153);
    assert.equal(awakePrice(45), 1418);
    assert.equal(awakePrice(60), 1682);
    assert.equal(awakePrice(75), 1947);
    assert.equal(awakePrice(200), 2000, 'passa de 78E cai no teto');
    console.log('ok - preço pelo custo da habilidade');
}

// --- 4) applyAwake: Sangria e Mão abençoada entram na ficha e passam pelo normalize ---
{
    const f = applyProgress(base(), { lv: 1, spent: {}, awake: { '0': 'sangria', '2': 'mao_abençoada' } });
    assert.ok(f.skills[0].effects.some(e => e.type === 'lifesteal' && e.percent === 40));
    assert.ok(f.skills[2].effects.some(e => e.type === 'heal_max' && e.value === 25));
    const b = new Battle([f], [F('Alvo', 'Magico', 'Fogo', 50, 5, 0, 0, [S('Golpe', 10, 'dmg', 0.5, 1)])]);
    assert.ok(b.player('a').fighter.skills[0].effects.some(e => e.type === 'lifesteal'));
    console.log('ok - despertares aplicados');
}

// --- 5) startAwaken cobra pela skill e não deixa despertar duas vezes ---
{
    store.set('pocketProfile', JSON.stringify(profile(15, {}, {})));
    assert.equal(awakePrice(10), 800);
    const r = startAwaken('teste', 0, 'sangria', 30);             // custo da habilidade = 30E
    assert.equal(r.ok, true);
    assert.equal(r.price, 1153);
    const e = getProfile().chars.teste;
    assert.equal(e.awake['0'], 'sangria');
    assert.equal(e.awakePrice['0'], 1153, 'o valor pago fica guardado (para o reset)');
    assert.equal(getProfile().coins, 9000 - 1153);
    assert.equal(startAwaken('teste', 0, 'golpe_pesado', 30).reason, 'busy', 'não desperta duas vezes');
    console.log('ok - preço por habilidade e uma vez por skill');
}

// --- 6) reset: devolve a metade e permite despertar de novo ---
{
    store.set('pocketProfile', JSON.stringify(profile(15, { '0': 'sangria' }, { '0': 1153 })));
    assert.equal(awakeRefundFor(getProfile().chars.teste, 0), 576);
    const r = resetAwaken('teste', 0);
    assert.equal(r.ok, true);
    assert.equal(r.refund, 576);
    assert.equal(getProfile().chars.teste.awake['0'], undefined, 'despertar apagado');
    assert.equal(getProfile().chars.teste.awakePrice['0'], undefined, 'o preço pago também sai');
    assert.equal(getProfile().coins, 9000 + 576);
    const r2 = startAwaken('teste', 0, 'sangria', 30);
    assert.equal(r2.ok, true, 'pode despertar de novo depois do reset');
    assert.equal(resetAwaken('teste', 2).reason, 'empty', 'reset em slot vazio falha');
    console.log('ok - reset com metade do preço');
}

// --- 7) Cópia tentadora: desconto de 35% (versus 25% padrão) ---
{
    assert.equal(copiedCost({ baseCost: 100, cost: 100 }), 75);
    assert.equal(copiedCost({ baseCost: 100, cost: 100 }, { awake: 'copia_tentadora' }), 65);
    console.log('ok - cópia tentadora');
}

// --- 8) Roubo prolongado estende a duração da skill roubada (12s -> 17s) ---
{
    const c = F('Ladrao', 'Selvagem', 'Terra', 100, 10, 0, 0, [
        S('Roubo', 30, 'buff', 0, 0, [], { steal: { mode: 'steal', duration: 12, from: 'foes', pick: 'strongest' } })
    ]);
    const f = applyProgress(c, { lv: 1, spent: {}, awake: { '0': 'roubo_estendido' } });
    assert.equal(f.skills[0].steal.duration, 17, 'a skill de roubo ganha +5s');
    console.log('ok - roubo prolongado');
}

// --- 9) todos os despertares passam pelo normalize ---
{
    for (const aw of AWAKENINGS) {
        const e = { awake: { '0': aw.id, '1': aw.id, '2': aw.id } };
        const c = base();
        applyAwake(e, c);
        const b = new Battle([c], [F('Alvo', 'Magico', 'Fogo', 10, 5, 0, 0, [S('Golpe', 10, 'dmg', 0.1, 1)])]);
        assert.ok(b.player('a').fighter.skills.length === 3);
    }
    console.log('ok - nenhum despertar estoura no motor');
}

console.log('\nDespertar: tudo ok');
