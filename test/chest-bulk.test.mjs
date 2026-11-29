// node test/chest-bulk.test.mjs — compra de 10 baús e tela de resultados.
import assert from 'node:assert/strict';
import fs from 'node:fs';

const store = new Map();
globalThis.localStorage = {
    getItem: (k) => store.has(k) ? store.get(k) : null,
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear()
};
globalThis.sessionStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };

const save = await import('../js/core/save.js');
const t = (name, fn) => { fn(); console.log('ok -', name); };

const catalog = [
    { id: 'c1', name: 'Aither', rarity: 'normal', role: 'Fofo', types: ['Eletrico'], skills: [] }
];
const chest = { id: 'bau_test', price: 100, odds: { normal: 100 } };
const rollFirst = () => 0;   // sempre a única ficha do pool

t('10 baús abertos de uma vez: um novo, nove repetidos', () => {
    const before = save.getProfile().coins;
    save.addCoins(2000);
    const start = save.getProfile().coins;
    const r = save.buyChests(chest, catalog, 10, 0.4, rollFirst);
    assert.equal(r.ok, true);
    assert.equal(r.results.length, 10);
    assert.equal(r.newCount, 1);
    assert.equal(r.dupCount, 9);
    assert.equal(r.refund, 9 * 40);
    assert.equal(r.stardust, 9);
    assert.equal(r.spent, 1000);
    assert.equal(save.getProfile().coins, start - r.spent + r.refund);
    assert.equal(save.getProfile().coins > before, true);
});

t('falta de moeda no meio: devolve só o que foi aberto', () => {
    save.spendCoins(save.getProfile().coins - 210);   // deixa 210 🪙: 2 baús e o reembolso não alcança o 3º
    const r = save.buyChests(chest, catalog, 10, 0.4, rollFirst);
    assert.equal(r.ok, false);
    assert.equal(r.reason, 'coins');
    assert.equal(r.results.length, 2);
    assert.equal(r.spent, 200);
    assert.equal(save.getProfile().coins, 210 - r.spent + r.refund);
});

t('quantidade inválida não cobra nada', () => {
    const before = save.getProfile().coins;
    for (const n of [0, -3, NaN, undefined]) {
        const r = save.buyChests(chest, catalog, n, 0.4, rollFirst);
        assert.equal(r.ok, false);
        assert.equal(r.results.length, 0);
        assert.equal(r.spent, 0);
    }
    assert.equal(save.getProfile().coins, before);
});

t('loja mostra o botão de 10 e a tela com todos os resultados', () => {
    const html = fs.readFileSync(new URL('../pages/loja.html', import.meta.url), 'utf8');
    assert.match(html, /buyChests\(chest, catalog, 10, cfg\.dupRefund\)/);
    assert.match(html, /data-bulk-id/);
    assert.match(html, /Abrir 10 baús/);
    assert.match(html, /result-grid/);
    assert.match(html, /r\.newCount/);
    assert.match(html, /r\.dupCount/);
    assert.match(html, /r\.refund/);
    assert.match(html, /r\.stardust/);
});

console.log('compra de 10 baús ok');
