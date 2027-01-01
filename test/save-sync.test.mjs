// node test/save-sync.test.mjs — progresso de conta avisa a nuvem sem esperar o debounce.
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), clear: () => store.clear() };
globalThis.sessionStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {}, clear: () => {} };

const { setChangeHook, setBaseSyncHook, startAwaken, resetAwaken, collectTraining, addXp, getProfile, saveProfile, bury, isBuried,
    vaultDeposit, vaultWithdraw, vaultTick, installFortressDefense, repairFortressDefense, removeFortressDefense,
    damageFortressDefense, toggleGuard, guardClear, addDimensionalCrystals, spendDimensionalCrystals, addStardust, spendStardust,
    grantSkin, buySkin, activateSkin, spendPoint, resetPoints, isTraining } = await import('../js/core/save.js');
const { startDomination, abandonDomination, switchDominationWorld }
    = await import('../js/core/domination.js');

let seen = [];
setChangeHook((opts) => seen.push(opts));

const profile = (lv = 15, awake = {}, awakePrice = {}, training = []) => ({
    v: 1, coins: 9000, baseDone: true, aux: [], training,
    chars: { teste: { r: 'rare', lv, xp: 0, spent: { vida: 0, atq: 0, esq: 0, crit: 0 }, awake, awakePrice } }
});

// --- despertar e reset: envio imediato ---
store.set('pocketProfile', JSON.stringify(profile()));
seen = [];
assert.equal(startAwaken('teste', 0, 'sangria', 30).ok, true);
assert.equal(seen.length, 1);
assert.equal(seen[0]?.urgent, true, 'despertar não pode esperar 400ms');

seen = [];
assert.equal(resetAwaken('teste', 0).ok, true);
assert.equal(seen[0]?.urgent, true, 'reset de despertar também envia na hora');
console.log('ok - despertar/reset disparam sincronização urgente');

// --- pontos da coleção: distribuir/resetar grava marca de tempo e trava em treino ---
store.set('pocketProfile', JSON.stringify(profile()));
const hero = { id: 'teste', name: 'Teste', maxHp: 100, atk: 10, eva: 10, crit: 5 };
seen = [];
assert.equal(spendPoint('teste', 'vida', hero), true);
let pts = getProfile().chars.teste;
assert.equal(pts.spent.vida, 1);
assert.ok(pts.pointsAt > 0, 'distribuir ponto grava pointsAt');
assert.equal(seen[0]?.urgent, true, 'distribuir ponto sincroniza na hora');
const firstAt = pts.pointsAt;
seen = [];
assert.equal(resetPoints('teste'), true);
pts = getProfile().chars.teste;
assert.deepEqual(pts.spent, { vida: 0, atq: 0, esq: 0, crit: 0 });
assert.ok(pts.pointsAt > firstAt, 'reset grava pointsAt mais novo que o gasto anterior');
assert.equal(seen[0]?.urgent, true, 'resetar pontos sincroniza na hora');
store.set('pocketProfile', JSON.stringify(profile(15, {}, {}, [
    { id: 'teste', from: 14, levels: 1, winsLeft: 1, cost: 100 }
])));
assert.equal(isTraining('teste'), true);
assert.equal(spendPoint('teste', 'vida', hero), false, 'personagem em treino não recebe pontos');
assert.equal(resetPoints('teste'), false, 'personagem em treino não reseta pontos');
console.log('ok - pontos da coleção gravam marca de tempo e respeitam o treino');

// --- treino: buscar o nível concluído também envia na hora ---
store.set('pocketProfile', JSON.stringify(profile(14, {}, {}, [
    { id: 'teste', from: 13, levels: 1, winsLeft: 0, cost: 100 }
])));
seen = [];
assert.ok(collectTraining('teste'));
assert.equal(seen[0]?.urgent, true, 'buscar o treino concluído envia na hora');
console.log('ok - collectTraining dispara sincronização urgente');

// --- XP e aulas do Treinador ---
seen = [];
addXp(['teste'], 10);
assert.equal(seen[0]?.urgent, true, 'subir de nível por XP envia na hora');
console.log('ok - XP dispara sincronização urgente');

// --- gravações comuns continuam agrupadas no debounce ---
seen = [];
saveProfile(getProfile());
assert.equal(seen.length, 1);
assert.equal(seen[0], undefined, 'gravação comum não é urgente');
console.log('ok - gravações comuns continuam agrupadas');

// --- guardiões: perfil e documento público precisam sincronizar sem esperar o debounce ---
store.set('pocketProfile', JSON.stringify(profile()));
seen = [];
const baseChanges = [];
setBaseSyncHook((opts) => baseChanges.push(opts));
toggleGuard('teste');
assert.deepEqual(getProfile().base.guards, ['teste']);
assert.equal(seen[0]?.urgent, true, 'alterar guardião envia o perfil privado na hora');
assert.equal(baseChanges[0]?.baseUrgent, true, 'alterar guardião envia a base pública na hora');
guardClear();
assert.deepEqual(getProfile().base.guards, []);
assert.equal(baseChanges[1]?.baseUrgent, true, 'limpar guardiões também envia a base pública na hora');
setBaseSyncHook(null);
console.log('ok - alterações de guardiões sincronizam a base pública imediatamente');

// --- dominação: abandonar/trocar grava túmulo para o sync não reviver a run antiga ---
store.set('pocketStory', JSON.stringify({ azaroth: 20, midgard: 20 }));
store.set('pocketProfile', JSON.stringify(profile()));
assert.equal(startDomination('azaroth').ok, true);
assert.equal(getProfile().dominationEndedAt, 0);
assert.equal(abandonDomination(), true);
assert.ok(getProfile().dominationEndedAt > 0, 'abandonar precisa marcar quando a run terminou');
assert.equal(getProfile().domination, null);
assert.equal(startDomination('azaroth').ok, true);
assert.equal(switchDominationWorld('midgard').ok, true);
assert.equal(getProfile().domination.worldId, 'midgard');
assert.equal(getProfile().dominationEndedAt, 0, 'nova run cancela o túmulo');
console.log('ok - abandonar/trocar dominação grava túmulo de sync');

// --- lápides no perfil: lidas, normalizadas e gravadas com envio urgente ---
store.set('pocketProfile', JSON.stringify({ ...profile(), graves: { 'world:terra-2': 123 } }));
assert.equal(getProfile().graves['world:terra-2'], 123, 'lápide existente sobrevive à leitura');
seen = [];
bury('variant', 'x', 500);
assert.equal(isBuried('variant', 'x'), true);
assert.equal(getProfile().graves['variant:x'], 500);
assert.equal(getProfile().graves['world:terra-2'], 123, 'buracos antigos não somem');
assert.equal(seen[0]?.urgent, true, 'gravar lápide envia na hora');
console.log('ok - lápides vivem no perfil e disparam sincronização urgente');

// --- cofre e defesas estruturais gravam marcas de tempo para o sync ---
const realNow = Date.now;
let clock = 1_700_000_000_000;
Date.now = () => clock;
try {
    store.set('pocketProfile', JSON.stringify({ ...profile(), coins: 500, base: { vault: 100 } }));
    assert.equal(vaultDeposit(50), true);
    let base = getProfile().base;
    assert.equal(base.vault, 150);
    assert.equal(base.vaultAt, clock, 'depósito grava vaultAt');
    clock += 1000;
    assert.equal(vaultWithdraw(20), true);
    assert.equal(getProfile().base.vaultAt, clock, 'saque grava vaultAt');
    clock += 1000;
    const raw = getProfile();
    raw.base.lastTick = clock - 2 * 86400000;
    saveProfile(raw);
    const tick = vaultTick();
    assert.ok(tick.gained > 0, 'rendimento do cofre precisa ter ganho para testar');
    assert.equal(getProfile().base.vaultAt, clock, 'rendimento grava vaultAt');

    clock += 1000;
    store.set('pocketProfile', JSON.stringify({ ...profile(), base: { vault: 0 } }));
    installFortressDefense('balista_muralha', 120);
    assert.equal(getProfile().base.defenseAt.balista_muralha, clock, 'instalação grava defenseAt');
    clock += 1000;
    damageFortressDefense('balista_muralha', 30);
    assert.equal(getProfile().base.defenseAt.balista_muralha, clock, 'dano grava defenseAt');
    clock += 1000;
    repairFortressDefense('balista_muralha', 25);
    assert.equal(getProfile().base.defenseAt.balista_muralha, clock, 'reparo grava defenseAt');
    clock += 1000;
    removeFortressDefense('balista_muralha');
    const removed = getProfile().base;
    assert.deepEqual(removed.fortressDefenses, []);
    assert.equal(removed.defenseAt.balista_muralha, clock, 'remoção deixa lápide em defenseAt');
} finally {
    Date.now = realNow;
}
console.log('ok - cofre e defesas estruturais gravam marcas de tempo');

// --- skins e moedas: comprar/ativar/ganhar/perder não pode esperar o debounce ---
store.set('pocketProfile', JSON.stringify({ ...profile(), stardust: 10, dimensionalCrystals: 0, skins: [], activeSkins: {} }));
const urgent = (label, fn) => {
    seen = [];
    const out = fn();
    assert.equal(seen.length, 1, `${label}: uma gravação`);
    assert.equal(seen[0]?.urgent, true, `${label}: envio urgente`);
    return out;
};
assert.equal(urgent('addDimensionalCrystals', () => addDimensionalCrystals(5)), 5);
assert.equal(urgent('spendDimensionalCrystals', () => spendDimensionalCrystals(2)), true);
assert.equal(urgent('addStardust', () => addStardust(3)), 13);
assert.equal(urgent('spendStardust', () => spendStardust(1)), true);
assert.equal(urgent('grantSkin', () => grantSkin('skin_evento')), true);
assert.equal(urgent('buySkin', () => buySkin('skin_poeira', 2)), true);
assert.equal(urgent('activateSkin', () => activateSkin('teste', 'skin_poeira')), true);
assert.equal(urgent('desativar skin', () => activateSkin('teste', null)), true);
assert.equal(getProfile().skins.includes('skin_evento'), true);
assert.equal(getProfile().skins.includes('skin_poeira'), true);
console.log('ok - skins e moedas disparam sincronização urgente');

console.log('\nsave-sync: tudo ok');
