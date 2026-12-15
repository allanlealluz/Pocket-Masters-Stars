// node test/transcendence-remote.test.mjs
// Fichas de Transcendência no Firestore: merge local+remoto, hidratação pelo catálogo
// e constelação na tela do jogador.
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');

const { mergeTranscendenceDefs, TRANSCENDENCE_DEFS } = await import('../js/data/transcendence-data.js');

// Remoto sobrescreve o local de mesmo id; os locais sem par continuam; ordem estável.
const local = [
    { id: 'a', name: 'Local A' },
    { id: 'b', name: 'Local B' }
];
const remote = [
    { id: 'b', name: 'Remoto B' },
    { id: 'c', name: 'Remoto C' }
];
const merged = mergeTranscendenceDefs(remote, local);
assert.deepEqual(merged.map(d => d.id), ['a', 'b', 'c']);
assert.equal(merged.find(d => d.id === 'b').name, 'Remoto B');
assert.equal(merged.find(d => d.id === 'a').name, 'Local A');

// Entradas inválidas são ignoradas e listas vazias não quebram.
assert.deepEqual(mergeTranscendenceDefs(null, null), []);
assert.deepEqual(mergeTranscendenceDefs([null, { name: 'sem id' }, []], []), []);
assert.equal(mergeTranscendenceDefs([], TRANSCENDENCE_DEFS).length, TRANSCENDENCE_DEFS.length);

// db.js: leitura/escrita só na coleção transcendencias.
const db = read('js/data/db.js');
assert.match(db, /export const loadTranscendences\b/);
assert.match(db, /collection\(db, 'transcendencias'\)/);
assert.match(db, /export const saveTranscendence\b/);
assert.match(db, /setDoc\(doc\(db, 'transcendencias', t\.id\)/);

// catalog.js hidrata as defs remotas antes de resolver getCharacters().
const catalog = read('js/data/catalog.js');
assert.match(catalog, /import \{ loadTranscendenceDefsFromDb \} from '\.\/transcendence-data\.js'/);
assert.match(catalog, /loadTranscendenceDefsFromDb\(\)/);
assert.match(catalog, /await defsReady/);

// Tela do jogador: constelação por personagem, contagem dos 10 + Despertar e demonstração.
const page = read('js/pages/transcendencia.js');
assert.match(page, /function defNodes\(/);
assert.match(page, /function constellationHtml\(/);
assert.match(page, /data-node=/);
assert.match(page, /constellationHtml\(def, done, next\)/);
assert.doesNotMatch(page, /const total = \(d\.nodes \|\| \[\]\)\.length/,
    'a contagem precisa somar melhorias + Despertar + nós legados');
assert.match(page, /listTranscendenceDefs\(\)\.filter\(d => byId\.has\(d\.id\)\)/,
    'fichas de personagens não possuídos devem aparecer em demonstração');

console.log('transcendence-remote: OK');
