import { collection, getDocs, doc, getDoc, setDoc, writeBatch }
    from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

import { pickSource } from './catalog.js';
import { db } from './firebase.js';   // o app/config do Firebase agora mora em js/firebase.js

const clean = (o) => JSON.parse(JSON.stringify(o));

export const dataSource = { personagens: null, auxiliares: null, npcs: null, campeoes: null, skins: null, chefes: null };  // de onde veio cada coleção: 'database' | 'json'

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
export const loadNpcs = () => load('npcs', 'json/npcs.json');
export const loadChampions = () => load('campeoes', 'json/campeoes.json');
export const loadSkins = () => load('skins', 'json/skins.json');
export const loadChefes = () => load('chefes', 'json/bosses.json');

export const characterExists = async (id) => (await getDoc(doc(db, 'personagens', id))).exists();
export const saveCharacter = (c) => setDoc(doc(db, 'personagens', c.id), clean(c));

// usados pelo criador-aux.html
export const auxExists = async (id) => (await getDoc(doc(db, 'auxiliares', id))).exists();
export const saveAux = (a) => setDoc(doc(db, 'auxiliares', a.id), clean(a));

// usados pelo criador-skin.html
export const skinExists = async (id) => (await getDoc(doc(db, 'skins', id))).exists();
export const saveSkin = (s) => setDoc(doc(db, 'skins', s.id), clean(s));

// usados pelo criador-boss.html (Boss Hunt + fases da Incursão)
export const chefeExists = async (id) => (await getDoc(doc(db, 'chefes', id))).exists();
export const saveChefe = (b) => setDoc(doc(db, 'chefes', b.id), clean(b));

// usados pela Transcendência (criador e tela do jogador)
export const loadTranscendences = async () =>
    (await getDocs(collection(db, 'transcendencias'))).docs.map(d => ({ ...d.data(), id: d.id }));
export const transcendenceExists = async (id) => (await getDoc(doc(db, 'transcendencias', id))).exists();
export const saveTranscendence = (t) => setDoc(doc(db, 'transcendencias', t.id), clean(t));

// Envia uma lista inteira para uma coleção (em lotes de 400)
export async function uploadAll(col, items) {
    for (let i = 0; i < items.length; i += 400) {
        const batch = writeBatch(db);
        items.slice(i, i + 400).forEach(it => batch.set(doc(db, col, it.id), clean(it)));
        await batch.commit();
    }
    return items.length;
}