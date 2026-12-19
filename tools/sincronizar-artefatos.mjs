// tools/sincronizar-artefatos.mjs — publica o catálogo de artefatos no Firestore.
//
//   node tools/sincronizar-artefatos.mjs          (grava)
//   node tools/sincronizar-artefatos.mjs --dry    (só mostra o que faria)
//
// Fontes:
//   • json/auxiliares.json        → todos os artefatos clássicos;
//   • js/data/domination-artifacts.js (DOMINATION_ARTIFACTS) → só os ids que JÁ existem no banco;
//   • js/data/mode-artifacts.js   (MODE_ARTIFACTS)          → só os ids que JÁ existem no banco.
//
// Os artefatos exclusivos de Dominação/Coliseu/Boss Hunt são definidos em código e mesclados
// por catalog.getAux(); este script só mantém cópias antigas do banco em sincronia.
// Requer serviceAccount.json na raiz (nunca commite).
import { readFileSync } from 'node:fs';
import { createSign } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dry = process.argv.includes('--dry');
const PROJECT = 'pocket-masters';
const COL = 'auxiliares';
const BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents/${COL}`;

const sa = JSON.parse(readFileSync(path.join(root, 'serviceAccount.json'), 'utf8'));

// ---------- token (JWT da conta de serviço) ----------
const b64url = (v) => Buffer.from(v).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const now = Math.floor(Date.now() / 1000);
const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
const claims = b64url(JSON.stringify({
    iss: sa.client_email,
    scope: 'https://www.googleapis.com/auth/datastore',
    aud: sa.token_uri || 'https://oauth2.googleapis.com/token',
    iat: now, exp: now + 3600
}));
const signer = createSign('RSA-SHA256');
signer.update(`${header}.${claims}`);
const jwt = `${header}.${claims}.${b64url(signer.sign(sa.private_key))}`;
const tokRes = await fetch(sa.token_uri || 'https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt })
});
const tok = await tokRes.json();
if (!tok.access_token) throw new Error(`token falhou: ${JSON.stringify(tok)}`);
const auth = { Authorization: `Bearer ${tok.access_token}`, 'Content-Type': 'application/json' };

// ---------- Firestore Value <-> JS ----------
const enc = (v) => {
    if (v === null || v === undefined) return { nullValue: null };
    if (typeof v === 'string') return { stringValue: v };
    if (typeof v === 'boolean') return { booleanValue: v };
    if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
    if (Array.isArray(v)) return { arrayValue: { values: v.map(enc) } };
    if (typeof v === 'object') return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) } };
    throw new Error(`tipo não suportado: ${typeof v}`);
};

// ---------- ids que já existem no banco ----------
async function existingIds() {
    const ids = new Set();
    let pageToken = '';
    do {
        const url = new URL(BASE);
        url.searchParams.set('pageSize', '300');
        if (pageToken) url.searchParams.set('pageToken', pageToken);
        const json = await (await fetch(url)).json();
        if (json.error) throw new Error(json.error.message);
        for (const d of json.documents || []) ids.add(d.name.split('/').pop());
        pageToken = json.nextPageToken || '';
    } while (pageToken);
    return ids;
}

// ---------- catálogo final ----------
const classic = JSON.parse(readFileSync(path.join(root, 'json/auxiliares.json'), 'utf8'));
const { DOMINATION_ARTIFACTS } = await import(pathToFileURL(path.join(root, 'js/data/domination-artifacts.js')).href);
const { MODE_ARTIFACTS } = await import(pathToFileURL(path.join(root, 'js/data/mode-artifacts.js')).href);

const ids = await existingIds();
const classicIds = new Set(classic.map(a => a.id));
const toSync = [
    ...classic,
    ...[...DOMINATION_ARTIFACTS, ...MODE_ARTIFACTS].filter(a => ids.has(a.id) && !classicIds.has(a.id))
];
console.log(`${toSync.length} artefato(s) para sincronizar (${ids.size} no banco).`);

for (const item of toSync) {
    const { id, ...data } = item;
    if (dry) { console.log(`  ~ ${id}`); continue; }
    const res = await fetch(`${BASE}/${id}`, { method: 'PATCH', headers: auth, body: JSON.stringify({ fields: enc(data).mapValue.fields }) });
    const json = await res.json();
    if (json.error) throw new Error(`${id}: ${json.error.message}`);
    console.log(`  ✓ ${id}`);
}
console.log(dry ? 'Dry run: nada foi gravado.' : 'Catálogo publicado no Firestore.');
