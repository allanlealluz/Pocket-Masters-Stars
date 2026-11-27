// node test/cloud-sync.test.mjs — decisão de sincronização do perfil entre aparelhos.
import assert from 'node:assert/strict';
import { SYNC_KEYS, remoteTime, readSync, markDirty, markSynced, clearSync, resolveIncoming }
    from '../js/data/cloud-sync.js';

const store = new Map();
const storage = {
    getItem: (k) => store.has(k) ? store.get(k) : null,
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear()
};
const state = (o = {}) => ({
    owner: 'uid1', uid: 'uid1', dirty: true, dirtyAt: 5000, syncedAt: 4000, remoteAt: 4000,
    ...o
});

// --- relógios aceitos (Timestamp do Firestore, Date, número e objeto seconds) ---
assert.equal(remoteTime(1234), 1234);
assert.equal(remoteTime(new Date(1234)), 1234);
assert.equal(remoteTime({ toMillis: () => 1234 }), 1234);
assert.equal(remoteTime({ seconds: 1, nanoseconds: 234000000 }), 1234);
assert.equal(remoteTime('1970-01-01T00:00:01.234Z'), 1234);
assert.equal(remoteTime(null), 0);
console.log('ok - updatedAt convertido para milissegundos');

// --- marcas no localStorage ---
store.clear();
markDirty(storage, 1000);
assert.deepEqual(readSync(storage, 'uid1'), {
    owner: null, uid: 'uid1', dirty: true, dirtyAt: 1000, syncedAt: 0, remoteAt: 0
});
markSynced(storage, { at: 2000, remoteAt: 1800 });
assert.deepEqual(readSync(storage, 'uid1'), {
    owner: null, uid: 'uid1', dirty: false, dirtyAt: 0, syncedAt: 2000, remoteAt: 1800
});
clearSync(storage);
assert.equal(store.size, 0);
console.log('ok - marcas de sujo/sincronizado gravadas e limpas');

// --- cache de outra conta nunca é enviado para a conta atual ---
assert.equal(resolveIncoming(state({ owner: 'outra' }), 9999), 'pull');
// cache limpo: a nuvem manda
assert.equal(resolveIncoming(state({ dirty: false }), 9999), 'pull');
// save antigo sem relógios: mantém o legado (pendente local vence)
assert.equal(resolveIncoming(state({ syncedAt: 0, remoteAt: 0 }), 9999), 'push');
assert.equal(resolveIncoming(state({ dirtyAt: 0 }), 9999), 'push');
assert.equal(resolveIncoming(state(), 0), 'push');
console.log('ok - conta trocada, cache limpo e saves legados');

// --- alteração local depois da última sincronização vence ---
// sincronizado aos 4000 (nuvem marcava 4000); alteração local aos 5000; nuvem ainda em 4000.
assert.equal(resolveIncoming(state(), 4000), 'push');
// nuvem atualizada aos 4500 (outro aparelho), antes da alteração local aos 5000: local vence.
assert.equal(resolveIncoming(state(), 4500), 'push');
// nuvem atualizada aos 6000 (faculdade), depois da alteração antiga de casa aos 5000: nuvem vence.
assert.equal(resolveIncoming(state(), 6000), 'pull');
console.log('ok - conflito resolvido pela marca de tempo, não pela flag pocketDirty');

console.log('\ncloud-sync: tudo ok');
