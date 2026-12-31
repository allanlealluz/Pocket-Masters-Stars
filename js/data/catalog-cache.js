// js/data/catalog-cache.js — cache local (localStorage) das coleções públicas do catálogo.
//
// O Firestore cobra uma leitura por documento em cada getDocs(); como o catálogo é recarregado
// a cada troca de página, guardamos a última cópia vinda do banco por um tempo (TTL) e evitamos
// ler tudo de novo a cada tela. Só entram aqui coleções públicas (sem dados de jogador).
// O cache é gravado/atualizado pelo db.js; as páginas só leem o resultado já normalizado.

export const CATALOG_CACHE_PREFIX = 'pocketCatalogCache:v1:';
export const CATALOG_CACHE_TTL_MS = 6 * 60 * 60 * 1000;

const resolveStorage = (storage) => {
    if (storage !== undefined) return storage;
    try {
        return typeof localStorage !== 'undefined' ? localStorage : null;
    } catch {
        return null;
    }
};

export const catalogCacheKey = (col) => `${CATALOG_CACHE_PREFIX}${col}`;

const isValidEntry = (entry) => !!entry && typeof entry === 'object'
    && Array.isArray(entry.list) && entry.list.length > 0
    && Number.isFinite(Number(entry.at)) && Number(entry.at) > 0;

function readRaw(col, storage) {
    const s = resolveStorage(storage);
    if (!s) return { storage: null, entry: null };
    const key = catalogCacheKey(col);
    let raw = null;
    try { raw = s.getItem(key); } catch { return { storage: s, entry: null }; }
    if (!raw) return { storage: s, entry: null };
    try {
        const entry = JSON.parse(raw);
        if (!isValidEntry(entry)) {
            try { s.removeItem(key); } catch {}
            return { storage: s, entry: null };
        }
        return { storage: s, entry: { list: entry.list, at: Number(entry.at) } };
    } catch {
        try { s.removeItem(key); } catch {}
        return { storage: s, entry: null };
    }
}

// Devolve { list, at, age, fresh } ou null se não houver cache válido.
// `fresh` é true enquanto a idade for menor que o TTL; cache vencido ainda é útil como fallback.
export function readCatalogCache(col, { storage, now = Date.now(), ttlMs = CATALOG_CACHE_TTL_MS } = {}) {
    const { entry } = readRaw(col, storage);
    if (!entry) return null;
    const ttl = Number.isFinite(Number(ttlMs)) ? Math.max(0, Number(ttlMs)) : CATALOG_CACHE_TTL_MS;
    const age = Math.max(0, Number(now) - entry.at);
    return { list: entry.list, at: entry.at, age, fresh: age < ttl };
}

// Grava a lista vinda do banco. Nunca sobrescreve com lista vazia.
export function writeCatalogCache(col, list, { storage, now = Date.now() } = {}) {
    const s = resolveStorage(storage);
    if (!s || !Array.isArray(list) || !list.length) return false;
    const at = Number(now);
    try {
        s.setItem(catalogCacheKey(col), JSON.stringify({
            v: 1,
            at: Number.isFinite(at) && at > 0 ? at : Date.now(),
            list
        }));
        return true;
    } catch {
        return false;   // cota cheia / localStorage indisponível: segue sem cache
    }
}

// Atualiza um documento salvo pelo próprio jogo dentro de um cache já existente.
// Nunca cria um cache parcial (se a coleção ainda não foi cacheada, não faz nada).
// Mantém o `at` original para não prolongar a validade dos outros documentos.
export function updateCatalogCacheItem(col, item, { storage } = {}) {
    if (!item || !item.id) return false;
    const { storage: s, entry } = readRaw(col, storage);
    if (!s || !entry) return false;
    let copy;
    try { copy = JSON.parse(JSON.stringify({ ...item, id: item.id })); } catch { return false; }
    const list = entry.list.slice();
    const idx = list.findIndex(x => x && x.id === item.id);
    if (idx >= 0) list[idx] = copy;
    else list.push(copy);
    try {
        s.setItem(catalogCacheKey(col), JSON.stringify({ v: 1, at: entry.at, list }));
        return true;
    } catch {
        return false;
    }
}

export function invalidateCatalogCache(col, { storage } = {}) {
    const s = resolveStorage(storage);
    if (!s) return false;
    try { s.removeItem(catalogCacheKey(col)); return true; } catch { return false; }
}
