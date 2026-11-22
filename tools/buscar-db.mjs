#!/usr/bin/env node
// Busca personagens/NPCs/auxiliares no Firestore (REST, leitura pública).
// Uso:
//   node tools/buscar-db.mjs lalatina
//   node tools/buscar-db.mjs --col npcs lalatina
//   node tools/buscar-db.mjs --col personagens cap satoru elsa
const args = process.argv.slice(2);
let col = 'personagens';
const terms = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--col' && args[i + 1]) { col = args[++i]; continue; }
  terms.push(args[i]);
}
if (!terms.length) {
  console.error('Uso: node tools/buscar-db.mjs [--col personagens|npcs|auxiliares|campeoes] <termo...>');
  process.exit(1);
}

const PROJECT = 'pocket-masters';
const BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;

function decodeValue(v) {
  if (!v || typeof v !== 'object') return v;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('booleanValue' in v) return v.booleanValue;
  if ('nullValue' in v) return null;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(decodeValue);
  if ('mapValue' in v) {
    const out = {};
    for (const [k, val] of Object.entries(v.mapValue.fields || {})) out[k] = decodeValue(val);
    return out;
  }
  return v;
}

async function fetchAll(collection) {
  const out = [];
  let pageToken = '';
  while (true) {
    const url = new URL(`${BASE}/${collection}`);
    url.searchParams.set('pageSize', '300');
    if (pageToken) url.searchParams.set('pageToken', pageToken);
    const res = await fetch(url);
    const json = await res.json();
    if (json.error) throw new Error(json.error.message || JSON.stringify(json.error));
    for (const doc of (json.documents || [])) {
      const id = doc.name.split('/').pop();
      const fields = {};
      for (const [k, v] of Object.entries(doc.fields || {})) fields[k] = decodeValue(v);
      out.push({ id, ...fields });
    }
    if (!json.nextPageToken) break;
    pageToken = json.nextPageToken;
  }
  return out;
}

const norm = (s) => String(s || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
const items = await fetchAll(col);
const needles = terms.map(norm);

const hits = items.filter(it => {
  const hay = norm([it.id, it.name, it.title, it.charName, it.arc, it.world].filter(Boolean).join(' '));
  return needles.some(n => hay.includes(n));
});

console.log(`[${col}] ${items.length} itens carregados do DB`);
if (!hits.length) {
  console.log('Nenhum resultado para:', terms.join(', '));
  process.exit(0);
}
for (const it of hits) {
  const extra = [it.rarity, it.world ? `world=${it.world}` : null, it.role, it.npc ? 'npc' : null].filter(Boolean).join(' | ');
  console.log(`${it.id} | ${it.name || it.title || ''}${extra ? ' | ' + extra : ''}`);
}
