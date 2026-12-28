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

t('rejeita ids inválidos de skin sem gastar poeira nem alterar a coleção', () => {
    save.addStardust(10);
    const before = save.getProfile();
    assert.equal(save.buySkin('', 0), false);
    assert.equal(save.buySkin(null, 0), false);
    assert.equal(save.buySkin(123, 0), false);
    assert.equal(save.buySkin('  ', 0), false, 'id vazio/espacos não pode entrar na coleção');
    assert.equal(save.grantSkin(''), false);
    assert.equal(save.grantSkin(undefined), false);
    const after = save.getProfile();
    assert.equal(after.stardust, before.stardust, 'poeira intacta');
    assert.deepEqual(after.skins, before.skins, 'coleção intacta');
});

t('buySkin: sem poeira suficiente ou repetida não cobra nem duplica', () => {
    save.addStardust(2);
    const before = save.getProfile();
    assert.equal(save.buySkin('skin_cara', 999), false);
    assert.equal(save.getProfile().stardust, before.stardust);
    assert.equal(save.buySkin('skin_teste', 1), false, 'já possui');
    assert.equal(save.getProfile().stardust, before.stardust);
    assert.equal(save.buySkin('skin_nova', 2), true);
    assert.ok(save.getProfile().skins.includes('skin_nova'));
    assert.equal(save.getProfile().stardust, before.stardust - 2);
});

t('grantSkin: concede uma vez e ignora repetida', () => {
    assert.equal(save.grantSkin('skin_evento'), true);
    assert.equal(save.grantSkin('skin_evento'), false);
    assert.equal(save.getProfile().skins.filter(id => id === 'skin_evento').length, 1);
});

t('activateSkin: recusa skin não comprada, id vazio ou personagem vazio', () => {
    const before = save.getProfile();
    assert.equal(save.activateSkin('c1', 'skin_que_nao_tem'), false);
    assert.equal(save.activateSkin('c1', ''), false, 'string vazia não equivale a desativar');
    assert.equal(save.activateSkin('c1', 42), false);
    assert.equal(save.activateSkin('', 'skin_teste'), false);
    assert.equal(save.activateSkin(null, 'skin_teste'), false);
    assert.equal(save.getProfile().activeSkins['c1'], before.activeSkins['c1']);
    assert.equal(save.activateSkin('c1', null), true, 'desativar com null continua permitido');
    assert.equal(save.getProfile().activeSkins['c1'], undefined);
    assert.equal(save.activateSkin('c1', 'skin_teste'), true);
    assert.equal(save.getProfile().activeSkins['c1'], 'skin_teste');
});

t('add/spend de poeira e cristal dimensional respeitam o saldo', () => {
    const startDust = save.getProfile().stardust;
    assert.equal(save.spendStardust(startDust + 1), false);
    assert.equal(save.getProfile().stardust, startDust);
    assert.equal(save.spendStardust(1), true);
    assert.equal(save.getProfile().stardust, startDust - 1);

    assert.equal(save.spendDimensionalCrystals(1), false);
    assert.equal(save.getProfile().dimensionalCrystals, 0);
    save.addDimensionalCrystals(5);
    assert.equal(save.spendDimensionalCrystals(2), true);
    assert.equal(save.getProfile().dimensionalCrystals, 3);
    assert.equal(save.spendDimensionalCrystals(4), false);
    assert.equal(save.getProfile().dimensionalCrystals, 3);
});

t('normalize: descarta activeSkins sem skin da coleção e arrays inválidos', () => {
    localStorage.setItem(save.PROFILE_KEY, JSON.stringify({
        v: 1, chars: {},
        skins: ['skin_ok', 123, '', 'skin_ok', null],
        activeSkins: { c1: 'skin_ok', c2: 'skin_hackeada', c3: 99 }
    }));
    let p = save.getProfile();
    assert.deepEqual(p.skins, ['skin_ok']);
    assert.deepEqual(p.activeSkins, { c1: 'skin_ok' });

    localStorage.setItem(save.PROFILE_KEY, JSON.stringify({
        v: 1, chars: {}, skins: ['skin_ok'],
        activeSkins: ['skin_ok']
    }));
    p = save.getProfile();
    assert.deepEqual(p.activeSkins, {}, 'activeSkins em formato de lista é descartado');

    localStorage.setItem(save.PROFILE_KEY, JSON.stringify({
        v: 1, chars: {}, skins: ['skin_ok'],
        activeSkins: { c1: 'skin_ok', c2: 'outra' }
    }));
    p = save.getProfile();
    assert.equal(p.activeSkins.c2, undefined, 'skin fora da coleção não fica ativa');
});

function getStardust() { return save.getProfile().stardust; }

console.log('\nPoeira estelar e skins: ok');
