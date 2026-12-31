// node test/catalog-cache.test.mjs — cache local das coleções do catálogo (reduz leituras no Firestore).
import assert from 'node:assert/strict';
import fs from 'node:fs';

const {
    CATALOG_CACHE_PREFIX, CATALOG_CACHE_TTL_MS,
    catalogCacheKey, readCatalogCache, writeCatalogCache,
    updateCatalogCacheItem, invalidateCatalogCache
} = await import('../js/data/catalog-cache.js');

const memStorage = () => {
    const m = new Map();
    return {
        map: m,
        getItem: (k) => (m.has(k) ? m.get(k) : null),
        setItem: (k, v) => { m.set(k, String(v)); },
        removeItem: (k) => { m.delete(k); }
    };
};
const t = (name, fn) => { fn(); console.log('ok -', name); };

t('cache grava e lê a lista; dentro do TTL é considerado fresco', () => {
    const storage = memStorage();
    const now = 10_000_000;
    const list = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }];
    assert.equal(writeCatalogCache('personagens', list, { storage, now }), true);
    assert.ok(storage.map.has(catalogCacheKey('personagens')));
    assert.ok(catalogCacheKey('personagens').startsWith(CATALOG_CACHE_PREFIX));
    const got = readCatalogCache('personagens', { storage, now: now + 1000 });
    assert.deepEqual(got.list, list);
    assert.equal(got.fresh, true);
    assert.equal(got.age, 1000);

    const almostExpired = readCatalogCache('personagens', { storage, now: now + CATALOG_CACHE_TTL_MS - 1 });
    assert.equal(almostExpired.fresh, true);
    const expired = readCatalogCache('personagens', { storage, now: now + CATALOG_CACHE_TTL_MS });
    assert.equal(expired.fresh, false);
    assert.deepEqual(expired.list, list, 'cache vencido continua disponível como fallback');
    assert.equal(readCatalogCache('personagens', { storage, now: now + CATALOG_CACHE_TTL_MS, ttlMs: 0 }).fresh, false);
});

t('não grava lista vazia e ignora/limpa cache inválido ou corrompido', () => {
    const storage = memStorage();
    assert.equal(writeCatalogCache('npcs', [], { storage, now: 1000 }), false);
    assert.equal(storage.map.size, 0);
    storage.setItem(catalogCacheKey('npcs'), '{quebrado');
    assert.equal(readCatalogCache('npcs', { storage }), null);
    assert.equal(storage.map.has(catalogCacheKey('npcs')), false, 'entrada corrompida é removida');
    storage.setItem(catalogCacheKey('npcs'), JSON.stringify({ at: 1000, list: [] }));
    assert.equal(readCatalogCache('npcs', { storage }), null);
    storage.setItem(catalogCacheKey('npcs'), JSON.stringify({ at: 'x', list: [{ id: 1 }] }));
    assert.equal(readCatalogCache('npcs', { storage }), null);
});

t('sem localStorage funciona sem erro (fallback para rede)', () => {
    assert.equal(readCatalogCache('personagens', { storage: null }), null);
    assert.equal(writeCatalogCache('personagens', [{ id: 'a' }], { storage: null }), false);
    assert.equal(updateCatalogCacheItem('personagens', { id: 'a' }, { storage: null }), false);
    assert.equal(invalidateCatalogCache('personagens', { storage: null }), false);
});

t('cota cheia / storage que falha não derruba o jogo', () => {
    const broken = {
        getItem: () => null,
        setItem: () => { const e = new Error('QuotaExceededError'); e.name = 'QuotaExceededError'; throw e; },
        removeItem: () => { throw new Error('sem storage'); }
    };
    assert.equal(writeCatalogCache('npcs', [{ id: 'n' }], { storage: broken }), false);
    assert.equal(readCatalogCache('npcs', { storage: broken }), null);
    assert.equal(invalidateCatalogCache('npcs', { storage: broken }), false);
});

t('updateCatalogCacheItem atualiza ou adiciona item sem criar cache parcial nem renovar o TTL', () => {
    const storage = memStorage();
    const now = 5_000_000;
    // Sem cache prévio: não cria cache com um item só.
    assert.equal(updateCatalogCacheItem('personagens', { id: 'novo', name: 'Novo' }, { storage }), false);
    assert.equal(storage.map.size, 0);

    writeCatalogCache('personagens', [{ id: 'a', name: 'A' }], { storage, now });
    // Atualiza existente.
    assert.equal(updateCatalogCacheItem('personagens', { id: 'a', name: 'A2' }, { storage }), true);
    // Adiciona novo.
    assert.equal(updateCatalogCacheItem('personagens', { id: 'b', name: 'B' }, { storage }), true);
    const got = readCatalogCache('personagens', { storage, now: now + 100 });
    assert.deepEqual(got.list, [{ id: 'a', name: 'A2' }, { id: 'b', name: 'B' }]);
    assert.equal(got.at, now, 'at original preservado');
    assert.equal(got.fresh, true);

    assert.equal(updateCatalogCacheItem('personagens', { name: 'sem id' }, { storage }), false);
});

t('invalidateCatalogCache remove apenas a coleção pedida', () => {
    const storage = memStorage();
    writeCatalogCache('personagens', [{ id: 'p' }], { storage, now: 1000 });
    writeCatalogCache('auxiliares', [{ id: 'a' }], { storage, now: 1000 });
    assert.equal(invalidateCatalogCache('personagens', { storage }), true);
    assert.equal(readCatalogCache('personagens', { storage }), null);
    assert.deepEqual(readCatalogCache('auxiliares', { storage }).list, [{ id: 'a' }]);
});

// Integração: o catálogo consulta o cache antes de importar o Firebase; o db.js grava/atualiza
// o cache ao ler do banco, ao salvar e invalida em uploadAll; a Transcendência também cacheia.
const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const catalog = read('js/data/catalog.js');
const db = read('js/data/db.js');
const trans = read('js/data/transcendence-data.js');

t('catalog.js usa cache fresco sem carregar o db.js e cai no cache vencido se o Firebase falhar', () => {
    assert.match(catalog, /import \{ readCatalogCache \} from '\.\/catalog-cache\.js'/);
    assert.match(catalog, /const cached = readCatalogCache\(col\)/);
    assert.ok(catalog.indexOf('if (cached?.fresh)') < catalog.indexOf("import('./db.js')"),
        'cache fresco retorna antes do import do Firebase');
    assert.match(catalog, /source: 'cache'/);
    assert.match(catalog, /if \(cached\?\.list\)/);
});

t('db.js grava o cache só quando vem do banco, atualiza nos saves e invalida no uploadAll', () => {
    assert.match(db, /import \{[\s\S]*readCatalogCache[\s\S]*\} from '\.\/catalog-cache\.js'/);
    assert.match(db, /if \(!force && cached\?\.fresh\)/);
    assert.match(db, /if \(source === 'database'\) \{[\s\S]*writeCatalogCache\(col, list\)/);
    assert.match(db, /if \(cached\?\.list\) \{[\s\S]*return cached\.list/);
    assert.match(db, /rememberSaved\('personagens', clean\(c\)\)/);
    assert.match(db, /rememberSaved\('auxiliares', clean\(a\)\)/);
    assert.match(db, /rememberSaved\('skins', clean\(s\)\)/);
    assert.match(db, /rememberSaved\('chefes', clean\(b\)\)/);
    assert.match(db, /rememberSaved\('transcendencias', clean\(t\)\)/);
    assert.match(db, /invalidateCatalogCache\(col\)/);
    assert.match(db, /loadTranscendences = async \(\{ force = false \} = \{\}\) => \{[\s\S]*readCatalogCache\('transcendencias'\)/);
});

t('transcendência usa cache local antes de importar o Firebase e respeita force', () => {
    assert.match(trans, /import \{ readCatalogCache \} from '\.\/catalog-cache\.js'/);
    assert.match(trans, /if \(!force\) \{[\s\S]*readCatalogCache\('transcendencias'\)/);
    assert.match(trans, /db\.loadTranscendences\(\{ force \}\)/);
});

t('criadores têm recarga forçada do banco sem perder o cache nas demais telas', () => {
    const cb = read('js/pages/criador-boss.js');
    const c = read('js/pages/criador.js');
    const cs = read('js/pages/criador-skin.js');
    assert.match(cb, /fresh \? await d\.loadChefes\(\{ force: true \}\) : await d\.loadChefes\(\)/);
    assert.match(c, /force \? await d\.loadCharacters\(\{ force: true \}\) : await d\.loadCharacters\(\)/);
    assert.match(c, /\$\('btnCarregar'\)\.onclick = \(\) => carregarLista\(\{ force: true \}\)/);
    assert.match(cs, /force \? await d\.loadSkins\(\{ force: true \}\) : await d\.loadSkins\(\)/);
    assert.match(cs, /\$\('btnReload'\)\.onclick = \(\) => carregarLista\(\{ force: true \}\)/);
});

// Integração real do catálogo: cache fresco evita qualquer rede; cache vencido é usado se o banco falhar.
const now = Date.now();
const store = memStorage();
const originalFetch = globalThis.fetch;
let fetchCalls = 0;
globalThis.fetch = async () => { fetchCalls++; throw new Error('não deveria buscar na rede com cache válido'); };
globalThis.localStorage = store;

writeCatalogCache('personagens', [{ id: 'char_cache', name: 'Personagem do Cache' }], { storage: store, now });
writeCatalogCache('transcendencias', [{ id: 'char_cache', upgrades: [] }], { storage: store, now });
writeCatalogCache('npcs', [{ id: 'npc_cache', name: 'NPC do Cache' }], {
    storage: store, now: now - CATALOG_CACHE_TTL_MS - 1000
});

const { getCharacters, getNpcs } = await import('../js/data/catalog.js');
const ta = async (name, fn) => { await fn(); console.log('ok -', name); };

await ta('getCharacters com cache fresco não chama rede/Firebase e mantém a fonte cache', async () => {
    const r = await getCharacters();
    assert.equal(r.source, 'cache');
    assert.deepEqual(r.list.map(c => c.id), ['char_cache']);
    assert.equal(fetchCalls, 0, 'nenhuma requisição de rede');
});

await ta('getNpcs com cache vencido e banco indisponível usa o cache antes do JSON local', async () => {
    const r = await getNpcs();
    assert.equal(r.source, 'cache');
    assert.deepEqual(r.list.map(n => n.id), ['npc_cache']);
    assert.equal(fetchCalls, 0, 'não caiu no fetch do JSON local');
});

globalThis.fetch = originalFetch;
console.log('catalog-cache: tudo ok');
