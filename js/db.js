import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getFirestore, collection, getDocs, doc, getDoc, setDoc, writeBatch }
    from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

import { pickSource } from './data.js';

const firebaseConfig = {
  apiKey: "AIzaSyD0_rQIv_xwfgTXcB4RTTIO08tB7-bNZsU",
  authDomain: "pocket-masters.firebaseapp.com",
  projectId: "pocket-masters",
  storageBucket: "pocket-masters.firebasestorage.app",
  messagingSenderId: "719133220688",
  appId: "1:719133220688:web:ecc705d6aafc13e3add655"
};

const db = getFirestore(initializeApp(firebaseConfig));
const clean = (o) => JSON.parse(JSON.stringify(o));

export const dataSource = { personagens: null, auxiliares: null };   // de onde veio cada coleção: 'database' | 'json'

async function load(col, jsonUrl) {
    const { list, source } = await pickSource({
        label: col,
        fromDb: async () => (await getDocs(collection(db, col))).docs.map(d => ({ ...d.data(), id: d.id })),
        fromJson: async () => {
            const r = await fetch(jsonUrl);
            if (!r.ok) throw new Error(`Falha ao carregar ${jsonUrl} (HTTP ${r.status})`);
            return r.json();
        }
    });
    dataSource[col] = source;
    console.info(`[db] "${col}" carregado de: ${source} (${list.length} itens)`);
    return list;
}

export const loadCharacters = () => load('personagens', 'json/personagens.json');
export const loadAux = () => load('auxiliares', 'json/auxiliares.json');

export const characterExists = async (id) => (await getDoc(doc(db, 'personagens', id))).exists();
export const saveCharacter = (c) => setDoc(doc(db, 'personagens', c.id), clean(c));

// Envia uma lista inteira para uma coleção (em lotes de 400)
export async function uploadAll(col, items) {
    for (let i = 0; i < items.length; i += 400) {
        const batch = writeBatch(db);
        items.slice(i, i + 400).forEach(it => batch.set(doc(db, col, it.id), clean(it)));
        await batch.commit();
    }
    return items.length;
}
