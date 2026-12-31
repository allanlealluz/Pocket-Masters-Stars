import { collection, getDocs, doc, getDoc, setDoc, writeBatch }
    from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

import { pickSource } from './catalog.js';
import { db } from './firebase.js';   // o app/config do Firebase agora mora em js/firebase.js
import {
    readCatalogCache, writeCatalogCache, updateCatalogCacheItem, invalidateCatalogCache
} from './catalog-cache.js';

const clean = (o) => JSON.parse(JSON.stringify(o));

export const dataSource = { personagens: null, auxiliares: null, npcs: null, campeoes: null, skins: null, chefes: null };  // de onde veio cada coleção: 'database' | 'cache' | 'json'

const rememberSaved = (col, item) => {
    try { updateCatalogCacheItem(col, item); } catch (e) { console.warn(`[db] não consegui atualizar o cache local de "${col}"`, e?.message || e); }
};

async function load(col, jsonUrl, { force = false } = {}) {
    const cached = readCatalogCache(col);
    if (!force && cached?.fresh) {
        dataSource[col] = 'cache';
        console.info(`[db] "${col}" carregado do cache local (${cached.list.length} itens)`);
        return cached.list;
    }
    const { list, source } = await pickSource({
        label: col,
        fromDb: async () => (await getDocs(collection(db, col))).docs.map(d => ({ ...d.data(), id: d.id })),
        fromJson: async () => {
            const r = await fetch(jsonUrl);
            if (!r.ok) throw new Error(`Falha ao carregar ${jsonUrl} (HTTP ${r.status})`);
            return r.json();
        }
    });
    if (source === 'database') {
        writeCatalogCache(col, list);
        dataSource[col] = 'database';
        console.info(`[db] "${col}" carregado de: database (${list.length} itens)`);
        return list;
    }
    if (cached?.list) {
        // Banco indisponível: o cache de uma leitura anterior do Firestore é mais confiável
        // que o JSON local. Não renova o TTL; na próxima abertura tenta o banco de novo.
        dataSource[col] = 'cache';
        console.warn(`[db] "${col}": banco indisponível; usando cache local de ${cached.list.length} itens`);
        return cached.list;
    }
    dataSource[col] = source;
    console.info(`[db] "${col}" carregado de: ${source} (${list.length} itens)`);
    return list;
}

export const loadCharacters = (opts) => load('personagens', 'json/personagens.json', opts);
export const loadAux = (opts) => load('auxiliares', 'json/auxiliares.json', opts);
export const loadNpcs = (opts) => load('npcs', 'json/npcs.json', opts);
export const loadChampions = (opts) => load('campeoes', 'json/campeoes.json', opts);
export const loadSkins = (opts) => load('skins', 'json/skins.json', opts);
export const loadChefes = (opts) => load('chefes', 'json/bosses.json', opts);

export const characterExists = async (id) => (await getDoc(doc(db, 'personagens', id))).exists();
export const saveCharacter = async (c) => {
    await setDoc(doc(db, 'personagens', c.id), clean(c));
    rememberSaved('personagens', clean(c));
};

// usados pelo criador-aux.html
export const auxExists = async (id) => (await getDoc(doc(db, 'auxiliares', id))).exists();
export const saveAux = async (a) => {
    await setDoc(doc(db, 'auxiliares', a.id), clean(a));
    rememberSaved('auxiliares', clean(a));
};

// usados pelo criador-skin.html
export const skinExists = async (id) => (await getDoc(doc(db, 'skins', id))).exists();
export const saveSkin = async (s) => {
    await setDoc(doc(db, 'skins', s.id), clean(s));
    rememberSaved('skins', clean(s));
};

// usados pelo criador-boss.html (Boss Hunt + fases da Incursão)
export const chefeExists = async (id) => (await getDoc(doc(db, 'chefes', id))).exists();
export const saveChefe = async (b) => {
    await setDoc(doc(db, 'chefes', b.id), clean(b));
    rememberSaved('chefes', clean(b));
};

// usados pela Transcendência (criador e tela do jogador)
export const loadTranscendences = async ({ force = false } = {}) => {
    const cached = readCatalogCache('transcendencias');
    if (!force && cached?.fresh) return cached.list;
    try {
        const list = (await getDocs(collection(db, 'transcendencias'))).docs.map(d => ({ ...d.data(), id: d.id }));
        if (list.length) {
            writeCatalogCache('transcendencias', list);
            return list;
        }
        return cached?.list || [];
    } catch (e) {
        if (cached?.list) return cached.list;
        throw e;
    }
};
export const transcendenceExists = async (id) => (await getDoc(doc(db, 'transcendencias', id))).exists();
export const saveTranscendence = async (t) => {
    await setDoc(doc(db, 'transcendencias', t.id), clean(t));
    rememberSaved('transcendencias', clean(t));
};

// Envia uma lista inteira para uma coleção (em lotes de 400)
export async function uploadAll(col, items) {
    for (let i = 0; i < items.length; i += 400) {
        const batch = writeBatch(db);
        items.slice(i, i + 400).forEach(it => batch.set(doc(db, col, it.id), clean(it)));
        await batch.commit();
    }
    invalidateCatalogCache(col);
    return items.length;
}