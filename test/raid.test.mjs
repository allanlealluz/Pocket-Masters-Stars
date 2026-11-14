// node test/raid.test.mjs — Fortaleza: cálculo de loot crítico do raid
import assert from 'node:assert/strict';

globalThis.localStorage = { getItem: () => null, setItem: () => {} };
globalThis.sessionStorage = { getItem: () => null, setItem: () => {} };
const { lootCoins, lootAuxId } = await import('../js/modes/raid-run.js');

const t = (name, fn) => { fn(); console.log('ok -', name); };

t('lootCoins: 0 moedas devolve 0', () => assert.equal(lootCoins(0), 0));
t('lootCoins: 50 devolve 15 (30%, sem piso)', () => assert.equal(lootCoins(50), 15));
t('lootCoins: 79 devolve 23 (30%, sem piso)', () => assert.equal(lootCoins(79), 23));
t('lootCoins: 80 devolve 24 (com piso)', () => assert.equal(lootCoins(80), 24));
t('lootCoins: 100 devolve 30', () => assert.equal(lootCoins(100), 30));
t('lootCoins: 999 devolve 299', () => assert.equal(lootCoins(999), 299));
t('lootCoins: negativos são tratados como zero', () => assert.equal(lootCoins(-100), 0));
t('lootCoins: valor inválido vira 0', () => assert.equal(lootCoins(NaN), 0));

t('lootAuxId: lista vazia devolve null', () => assert.equal(lootAuxId([]), null));
t('lootAuxId: escolhe o primeiro com rand = 0', () => assert.equal(lootAuxId(['a', 'b'], () => 0), 'a'));
t('lootAuxId: escolhe o último com rand ≈ 1', () => assert.equal(lootAuxId(['a', 'b'], () => 0.99), 'b'));

console.log('\nFortaleza: loot crítico ok');