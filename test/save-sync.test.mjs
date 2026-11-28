// node test/save-sync.test.mjs — progresso de conta avisa a nuvem sem esperar o debounce.
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), clear: () => store.clear() };
globalThis.sessionStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {}, clear: () => {} };

const { setChangeHook, startAwaken, resetAwaken, collectTraining, addXp, getProfile, saveProfile }
    = await import('../js/core/save.js');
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

console.log('\nsave-sync: tudo ok');
