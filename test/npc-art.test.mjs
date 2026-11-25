// node test/npc-art.test.mjs — arte local dos NPCs de Azaroth prevalece sobre o caminho do banco.
// O Firestore ainda guarda .svg inexistentes (e dois caminhos trocados); a correção é só na leitura.
import assert from 'node:assert/strict';
import fs from 'node:fs';

const json = JSON.parse(fs.readFileSync(new URL('../json/npcs.json', import.meta.url), 'utf8'));
globalThis.fetch = async () => ({ ok: true, json: async () => json });

const { getNpcs } = await import('../js/data/catalog.js');
const { list } = await getNpcs();
const az = list.filter(n => n.world === 'azaroth');

assert.equal(az.length, 17, 'deve haver 17 NPCs de Azaroth no catálogo');
for (const n of az) {
    assert.equal(n.image, `img/npcs/${n.id}.png`, `caminho errado para ${n.id}`);
    const file = new URL(`../${n.image}`, import.meta.url);
    assert.ok(fs.existsSync(file), `sprite faltando: ${n.image}`);
    const png = fs.readFileSync(file);
    assert.equal(png.readUInt32BE(16), 1024, `largura errada: ${n.image}`);
    assert.equal(png.readUInt32BE(20), 1024, `altura errada: ${n.image}`);
    assert.equal(png[25], 6, `PNG precisa ter canal alpha: ${n.image}`);
}
const outsiderId = 'npc_tl_vv_velho';
const outsider = list.find(n => n.id === outsiderId);
const raw = json.find(n => n.id === outsiderId);
assert.equal(outsider.image, raw.image, 'outros mundos não devem ser alterados');
assert.match(outsider.image, /\.svg$/, 'o caminho original deve ser preservado');

console.log('ok - sprites de Azaroth resolvidas localmente, sem escrita no banco');
