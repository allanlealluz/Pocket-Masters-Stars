// node test/abismo-crystals.test.mjs
// Cristais elementais do Abismo: 1 por personagem do time a cada 10 ondas,
// guardados na run e pagos uma única vez no saque.
import assert from 'node:assert/strict';

const makeStore = () => {
    const m = new Map();
    return {
        getItem: k => (m.has(k) ? m.get(k) : null),
        setItem: (k, v) => m.set(k, String(v)),
        removeItem: k => m.delete(k),
        clear: () => m.clear()
    };
};
globalThis.localStorage = makeStore();
globalThis.sessionStorage = makeStore();
sessionStorage.setItem('pocketMode', 'abismo');

const { startRun, writeRun, markAbismoWave, recordAbismoWin, closeAbismoRun } =
    await import('../js/modes/abismo-run.js');
const { getProfile } = await import('../js/core/save.js');

const fighter = (id, type) => ({
    id, name: id, rarity: 'normal', level: 1, role: 'X', types: [type], image: '',
    hp: 10, maxHp: 10, alive: true, atk: 10, crit: 0, eva: 0, skills: []
});

// Onda 10 (chefe): conta o elemento de CADA personagem do time, inclusive repetidos.
const team = [fighter('a', 'Fogo'), fighter('b', 'Agua'), fighter('c', 'Fogo'), fighter('d', 'Vento')];
const run = writeRun({ ...startRun(), level: 10 });
markAbismoWave({ run, seed: 3, kind: 'boss', team });
const win = recordAbismoWin({ level: 10, kind: 'boss', teamSize: team.length, team });
assert.equal(win.crystals.Fogo, 2);
assert.equal(win.crystals.Agua, 1);
assert.equal(win.crystals.Vento, 1);
assert.equal(win.crystalsTotal, 4);
assert.equal(win.crystals.Eletrico, undefined);

// Saque: paga os cristais no perfil e devolve o que foi pago.
const before = { ...getProfile().elementalCrystals };
const out = closeAbismoRun();
assert.equal(out.crystalsTotal, 4);
assert.equal(out.crystals.Fogo, 2);
const after = getProfile().elementalCrystals;
assert.equal(after.Fogo, (before.Fogo || 0) + 2);
assert.equal(after.Agua, (before.Agua || 0) + 1);
assert.equal(after.Vento, (before.Vento || 0) + 1);

console.log('abismo-crystals: OK');
