// node test/npc-art.test.mjs — arte local dos NPCs de Azaroth/Silversword/Midgard/Sabath/Tellus/Sombra do Condor prevalece sobre o banco.
// O Firestore ainda guarda .svg inexistentes (alguns apontam para outro NPC); a correção é só na leitura.
import assert from 'node:assert/strict';
import fs from 'node:fs';

const json = JSON.parse(fs.readFileSync(new URL('../json/npcs.json', import.meta.url), 'utf8'));
globalThis.fetch = async () => ({ ok: true, json: async () => json });

const { getNpcs } = await import('../js/data/catalog.js');
const { list } = await getNpcs();

// Os NPCs novos devem ter `types` só com elementos (nunca repetindo o papel) e uma ficha
// coerente com o nome/habilidades. A correção também vale para o banco antigo, via catalog.js.
const NEW_NPC_IDS = [
    'npc_az_cavalheiro_sombras', 'npc_az_arqueiro_sombras', 'npc_az_cerberus',
    'npc_az_cupido_trevas', 'npc_az_arvore_corrompida',
    'npc_sv_slime', 'npc_sv_automato', 'npc_sv_dirigivel',
    'npc_sv_conde_ferro', 'npc_sv_baronesa', 'npc_sv_alquimista',
];
const ROLES = new Set(['heroi', 'magico', 'selvagem', 'fofo', 'lutador', 'mecanico', 'mistico']);
const ELEMENTS = new Set(['agua', 'fogo', 'eletrico', 'planta', 'vento', 'terra', 'trevas', 'luz', 'neutro']);
const fold = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
for (const id of NEW_NPC_IDS) {
    const n = list.find(x => x.id === id);
    assert.ok(n, `NPC novo ausente: ${id}`);
    assert.ok(ROLES.has(fold(n.role)), `${id}: papel inválido "${n.role}"`);
    assert.ok(Array.isArray(n.types) && n.types.length, `${id}: sem tipos`);
    assert.equal(new Set(n.types.map(fold)).size, n.types.length, `${id}: tipos repetidos`);
    for (const t of n.types) {
        assert.ok(ELEMENTS.has(fold(t)), `${id}: "${t}" não é elemento (papel não entra em types)`);
    }
}
assert.deepEqual(list.find(n => n.id === 'npc_az_arvore_corrompida').types, ['Planta']);
assert.equal(list.find(n => n.id === 'npc_az_arvore_corrompida').role, 'Magico');
assert.deepEqual(list.find(n => n.id === 'npc_sv_slime').types, ['Planta']);
assert.deepEqual(list.find(n => n.id === 'npc_sv_alquimista').types, ['Trevas']);

// Ids de NPC que são espelhos de personagens do banco: usam a arte existente, sem PNG novo.
const DB_ART_IDS = new Set([
    'npc_tl2_satoru',
    'npc_tl2_elsa',
    'npc_tl2_cap_capivara',
    'npc_tl_lalatina_dustford',
]);
const dbArt = {
    npc_tl2_satoru: 'img/satoru_pixelart.png',
    npc_tl2_elsa: 'img/elsa_letter_rin_pixelart.png',
    npc_tl2_cap_capivara: 'img/cap_pixelart.png',
    npc_tl_lalatina_dustford: 'img/lalatina_pixelart.png',
};
// O Rei Demônio usa sempre a sprite do Boss Hunt, em qualquer aparição do NPC.
const REI_DEMONIO_ART = 'img/bosses/boss_rei_demonio.png';
const REI_DEMONIO_ID = 'npc_az_rei_demonio';

// Midgard aparece como "mitgard" no banco/JSON; o prefixo do id é a chave estável.
const expected = [
    ['npc_az_', 'azaroth', 22],
    ['npc_sv_', 'silversword', 24],
    ['npc_mg_', 'mitgard', 18],
    ['npc_sb_', 'sabath', 19],
    ['npc_tl2_', 'tellus', 15],
    ['npc_cd_', 'condor', 18],
];
let total = 0;
for (const [prefix, world, count] of expected) {
    const group = list.filter(n => n.id.startsWith(prefix));
    assert.equal(group.length, count, `deve haver ${count} NPCs com id ${prefix}*`);
    for (const n of group) {
        if (DB_ART_IDS.has(n.id)) continue;                // validado separadamente abaixo
        const bossArt = n.id === REI_DEMONIO_ID;
        const size = bossArt ? 256 : 1024;
        assert.equal(n.world, world, `mundo errado para ${n.id}`);
        assert.equal(n.image, bossArt ? REI_DEMONIO_ART : `img/npcs/${n.id}.png`, `caminho errado para ${n.id}`);
        const file = new URL(`../${n.image}`, import.meta.url);
        assert.ok(fs.existsSync(file), `sprite faltando: ${n.image}`);
        const png = fs.readFileSync(file);
        assert.equal(png.readUInt32BE(16), size, `largura errada: ${n.image}`);
        assert.equal(png.readUInt32BE(20), size, `altura errada: ${n.image}`);
        assert.equal(png[25], 6, `PNG precisa ter canal alpha: ${n.image}`);
        total++;
    }
}
// Cap. 1 de Tellus: lista explícita (os demais npc_tl_* não têm sprite própria).
const cap1Ids = [
    'npc_tl_vv_velho', 'npc_tl_vv_crianca', 'npc_tl_vv_mulher',
    'npc_tl_des_tigre', 'npc_tl_des_cervo', 'npc_tl_des_urso', 'npc_tl_urso_rei',
    'npc_tl_saq_batedor', 'npc_tl_saq_emboscador', 'npc_tl_saq_mistico',
    'npc_tl_mestre_saqueador',
    'npc_tl_claw_jovem', 'npc_tl_claw_cavaleiro', 'npc_tl_claw_arcanista',
];
for (const id of cap1Ids) {
    const n = list.find(x => x.id === id);
    assert.ok(n, `NPC faltando: ${id}`);
    assert.equal(n.world, 'tellus', `mundo errado para ${id}`);
    assert.equal(n.image, `img/npcs/${id}.png`, `caminho errado para ${id}`);
    const file = new URL(`../${n.image}`, import.meta.url);
    assert.ok(fs.existsSync(file), `sprite faltando: ${n.image}`);
    const png = fs.readFileSync(file);
    assert.equal(png.readUInt32BE(16), 1024, `largura errada: ${n.image}`);
    assert.equal(png.readUInt32BE(20), 1024, `altura errada: ${n.image}`);
    assert.equal(png[25], 6, `PNG precisa ter canal alpha: ${n.image}`);
    total++;
}
assert.equal(total, 127, 'devem existir 127 sprites locais');

// A sprite antiga continua no projeto, disponível para outro inimigo.
assert.ok(fs.existsSync(new URL('../img/npcs/npc_az_rei_demonio.png', import.meta.url)),
    'sprite antiga do Rei Demônio preservada');

// O arauto da Crônica e o chefe do Abismo montam a carta a partir deste catálogo.
const { storyBossCard } = await import('../js/data/story-bosses.js');
const herald = storyBossCard({ worldId: 'azaroth', n: 20, chapter: 1, catalog: list });
assert.equal(herald.image, REI_DEMONIO_ART, 'chefe da História/Abismo deve usar a sprite do Boss Hunt');

for (const [id, image] of Object.entries(dbArt)) {
    const n = list.find(x => x.id === id);
    assert.ok(n, `NPC do banco faltando: ${id}`);
    assert.equal(n.image, image, `arte do banco errada para ${id}`);
    assert.ok(fs.existsSync(new URL(`../${image}`, import.meta.url)), `arte do banco faltando: ${image}`);
}

const outsiderId = 'npc_tl_bandido_sem_mana';
const outsider = list.find(n => n.id === outsiderId);
const raw = json.find(n => n.id === outsiderId);
assert.equal(outsider.image, raw.image, 'outros mundos não devem ser alterados');
assert.match(outsider.image, /\.svg$/, 'o caminho original deve ser preservado');

console.log('ok - 127 sprites resolvidas (Rei Demônio usa a do Boss Hunt), sem escrita no banco');
