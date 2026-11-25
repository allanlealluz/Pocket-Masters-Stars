// node test/npc-art.test.mjs — arte local dos NPCs de Azaroth/Silversword/Midgard/Sabath prevalece sobre o banco.
// O Firestore ainda guarda .svg inexistentes (alguns apontam para outro NPC); a correção é só na leitura.
import assert from 'node:assert/strict';
import fs from 'node:fs';

const json = JSON.parse(fs.readFileSync(new URL('../json/npcs.json', import.meta.url), 'utf8'));
globalThis.fetch = async () => ({ ok: true, json: async () => json });

const { getNpcs } = await import('../js/data/catalog.js');
const { list } = await getNpcs();

// Midgard aparece como "mitgard" no banco/JSON; o prefixo do id é a chave estável.
const expected = [
    ['npc_az_', 'azaroth', 17],
    ['npc_sv_', 'silversword', 18],
    ['npc_mg_', 'mitgard', 18],
    ['npc_sb_', 'sabath', 18],
];
let total = 0;
for (const [prefix, world, count] of expected) {
    const group = list.filter(n => n.id.startsWith(prefix));
    assert.equal(group.length, count, `deve haver ${count} NPCs com id ${prefix}*`);
    for (const n of group) {
        assert.equal(n.world, world, `mundo errado para ${n.id}`);
        assert.equal(n.image, `img/npcs/${n.id}.png`, `caminho errado para ${n.id}`);
        const file = new URL(`../${n.image}`, import.meta.url);
        assert.ok(fs.existsSync(file), `sprite faltando: ${n.image}`);
        const png = fs.readFileSync(file);
        assert.equal(png.readUInt32BE(16), 1024, `largura errada: ${n.image}`);
        assert.equal(png.readUInt32BE(20), 1024, `altura errada: ${n.image}`);
        assert.equal(png[25], 6, `PNG precisa ter canal alpha: ${n.image}`);
        total++;
    }
}
assert.equal(total, 71, 'devem existir 71 sprites locais');

const outsiderId = 'npc_tl_vv_velho';
const outsider = list.find(n => n.id === outsiderId);
const raw = json.find(n => n.id === outsiderId);
assert.equal(outsider.image, raw.image, 'outros mundos não devem ser alterados');
assert.match(outsider.image, /\.svg$/, 'o caminho original deve ser preservado');

console.log('ok - 71 sprites resolvidas localmente, sem escrita no banco');
