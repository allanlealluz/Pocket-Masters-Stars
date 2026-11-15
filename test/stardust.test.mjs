// node test/stardust.test.mjs — duplicados dão poeira estelar e devolvem moedas
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), clear: () => store.clear() };
globalThis.sessionStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };

const save = await import('../js/core/save.js');

const t = (name, fn) => { fn(); console.log('ok -', name); };

const catalog = [
    { id: 'c1', name: 'Aither', rarity: 'normal', role: 'Fofo', types: ['Eletrico'], skills: [] }
];
const chest = { id: 'bau_test', price: 100, odds: { normal: 100 } };

// começa com moedas para poder abrir baús
save.addCoins(500);

const openChest = () => save.buyChest(chest, catalog, 0.4, () => 0);   // rand = 0 sempre puxa a única ficha

t('1º aberto: desbloqueia e não ganha poeira', () => {
    const r = openChest();
    assert.equal(r.isNew, true);
    assert.equal(getStardust(), 0);
    assert.equal(r.stardust, 0);
});
t('2º igual: devolve moedas e dá +1 poeira estelar', () => {
    const r = openChest();
    assert.equal(r.isNew, false);
    assert.equal(r.refund, 40);
    assert.equal(getStardust(), 1);
    assert.equal(r.stardust, 1);
});
t('3º igual: soma mais 1 poeira estelar', () => {
    openChest();
    assert.equal(getStardust(), 2);
});
t('moedas: 500 - 100 + 0 - 100 + 40 - 100 + 40 = 280', () => {
    assert.equal(save.getProfile().coins, 280);
});
t('skins: perfil normaliza sem skins/poeira (compatibilidade com save antigo)', () => {
    const d = save.getProfile();
    assert.ok(Array.isArray(d.skins));
    assert.equal(typeof d.stardust, 'number');
    assert.equal(typeof d.activeSkins, 'object');
});
t('buySkin: compra, desativa e volta a ativar', () => {
    const ok = save.buySkin('skin_teste', 1);
    assert.equal(ok, true);
    assert.deepEqual(save.getProfile().skins, ['skin_teste']);
    assert.equal(save.activateSkin('c1', 'skin_teste'), true);
    assert.equal(save.getProfile().activeSkins['c1'], 'skin_teste');
    assert.equal(save.activateSkin('c1', null), true);
    assert.equal(save.getProfile().activeSkins['c1'], undefined);
});

function getStardust() { return save.getProfile().stardust; }

console.log('\nPoeira estelar e skins: ok');
