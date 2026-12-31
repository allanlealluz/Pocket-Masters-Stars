// js/data/story-boss-overrides.js — versões editadas dos chefes do Modo História.
//
// O Criador de Chefes salva a ficha editada na coleção `chefes` com `storyKey`.
// Carregamos essa coleção uma vez por página e deixamos um resolvedor síncrono para
// o story.js usar no preview, na montagem da luta, na batalha e na tela de prêmios.
import { getBosses } from './catalog.js';
import { buildStoryBossOverrides, storyBossKey } from './story-bosses.js';

let overrides = new Map();
let loaded = false;
let pending = null;

export async function preloadStoryBossOverrides({ force = false } = {}) {
    if (loaded && !force) return overrides;
    if (pending && !force) return pending;
    pending = (async () => {
        try {
            const r = await getBosses();
            overrides = buildStoryBossOverrides(r?.list || []);
        } catch (err) {
            console.warn('[story-boss] não consegui carregar as versões editadas dos chefes', err);
            if (!loaded) overrides = new Map();
        } finally {
            loaded = true;
            pending = null;
        }
        return overrides;
    })();
    return pending;
}

export function getStoryBossOverride(worldId, n, chapter = 1) {
    const key = storyBossKey(worldId, n, chapter);
    return key ? (overrides.get(key) || null) : null;
}

// Usado nos testes (e por quem já tem a lista de chefes em mãos).
export function setStoryBossOverrides(list = []) {
    overrides = buildStoryBossOverrides(list);
    loaded = true;
    pending = null;
    return overrides;
}

export function clearStoryBossOverrides() {
    overrides = new Map();
    loaded = false;
    pending = null;
}
