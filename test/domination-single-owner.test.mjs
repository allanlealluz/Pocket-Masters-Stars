// node test/domination-single-owner.test.mjs
// Uma vila tem um dono público só: desempate por conquista/documento mais recente.
import assert from 'node:assert/strict';

const makeStore = () => {
    const m = new Map();
    return {
        getItem: k => (m.has(k) ? m.get(k) : null),
        setItem: (k, v) => m.set(k, String(v)),
        removeItem: k => m.delete(k),
        clear: () => m.clear(),
    };
};
globalThis.localStorage = makeStore();
globalThis.sessionStorage = makeStore();

const { dedupeRivalHolds } = await import('../js/core/domination.js');

const rival = (uid, id, conqueredAt, updatedAt, garrison = []) => ({
    uid,
    username: uid,
    updatedAt,
    domination: {
        worldId: 'azaroth',
        conquered: [id],
        hasFortress: true,
        holds: [{ id, conqueredAt, garrison, trainingLevel: 1 }]
    }
});

const t = (name, fn) => { fn(); console.log('ok -', name); };

t('a posse mais recente vence e a antiga perde o hold', () => {
    const old = rival('ana', 'vila', 1000, 5000, ['velho']);
    const fresh = rival('bruno', 'vila', 2000, 4000, ['novo']);
    const out = dedupeRivalHolds([old, fresh]);

    assert.equal(out[0].domination.holds.length, 0);
    assert.deepEqual(out[0].domination.conquered, []);
    assert.equal(out[0].domination.hasFortress, false);
    assert.deepEqual(out[1].domination.holds, fresh.domination.holds);
    assert.deepEqual(out[1].domination.holds[0].garrison, ['novo']);
});

t('sem conqueredAt, o documento mais recente decide', () => {
    const old = rival('ana', 'vila', 0, 1000);
    const fresh = rival('bruno', 'vila', 0, 3000);
    const out = dedupeRivalHolds([fresh, old]);
    assert.equal(out[0].domination.holds.length, 1);
    assert.equal(out[0].uid, 'bruno');
    assert.equal(out[1].domination.holds.length, 0);
});

t('empate usa o maior uid para todos os clientes escolherem o mesmo dono', () => {
    const a = rival('ana', 'vila', 2000, 2000);
    const z = rival('zeca', 'vila', 2000, 2000);
    const forward = dedupeRivalHolds([a, z]);
    const backward = dedupeRivalHolds([z, a]);
    for (const out of [forward, backward]) {
        const owner = out.find(r => r.domination.holds.length === 1);
        assert.equal(owner.uid, 'zeca');
        assert.equal(out.filter(r => r.domination.holds.length === 1).length, 1);
    }
});

t('conquered[] legado também é deduplicado', () => {
    const legacy = { uid: 'ana', updatedAt: 1000, domination: { worldId: 'azaroth', conquered: ['vila'], hasFortress: true } };
    const moderno = rival('bruno', 'vila', 2000, 2000);
    const out = dedupeRivalHolds([legacy, moderno]);
    assert.deepEqual(out[0].domination.conquered, []);
    assert.deepEqual(out[1].domination.conquered, ['vila']);
});

t('rival sem posse duplicada não é alterado', () => {
    const only = rival('ana', 'vila', 1000, 1000);
    const out = dedupeRivalHolds([only]);
    assert.equal(out[0], only);
});

console.log('\ndominação (dono único): tudo ok');
