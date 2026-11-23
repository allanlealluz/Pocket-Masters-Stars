// node test/chronicle.test.mjs — A Crônica: fluxo dos 6 mundos, arautos da distorção
// e a ligação entre o chefe da História (npc_...), o do Boss Hunt (boss_...) e a tela de vitória.
import assert from 'node:assert/strict';
import fs from 'node:fs';

const mem = (m) => ({
    getItem: (k) => m.has(k) ? m.get(k) : null,
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    clear: () => m.clear()
});
const LS = new Map(), SS = new Map();
globalThis.localStorage = mem(LS);
globalThis.sessionStorage = mem(SS);
globalThis.window = globalThis;
globalThis.location = { replace: () => {}, href: '' };

const read = (p) => JSON.parse(fs.readFileSync(new URL(p, import.meta.url), 'utf8'));
const BOSSES = read('../json/bosses.json');
const NPCS = read('../json/npcs.json');

const { CHRONICLE, chronicleOf, heraldsOf, heraldsAtStage, heraldForBoss, heraldNames } =
    await import('../js/data/chronicle.js');
const { WORLDS } = await import('../js/data/story-data.js');
const story = await import('../js/modes/story.js');

const t = (name, fn) => { fn(); console.log('ok -', name); };
const names = (worldId) => heraldsOf(worldId).map(h => h.name);

t('os 6 mundos da História têm fluxo, distorção e restauração', () => {
    assert.deepEqual(Object.keys(CHRONICLE.worlds).sort(), WORLDS.map(w => w.id).sort());
    for (const w of WORLDS) {
        const ch = chronicleOf(w.id);
        assert.equal(typeof ch.flux, 'string', `${w.id}: flux`);
        assert.ok(ch.flux.length > 20, `${w.id}: fluxo muito curto`);
        assert.equal(typeof ch.distortion, 'string', `${w.id}: distortion`);
        assert.ok(ch.distortion.length > 20, `${w.id}: distorção muito curta`);
        assert.equal(typeof ch.restored, 'string', `${w.id}: restored`);
        assert.ok(ch.restored.length > 20, `${w.id}: restauração muito curta`);
        assert.ok(Array.isArray(ch.heralds), `${w.id}: heralds`);
    }
    assert.equal(chronicleOf('mundo_inexistente'), null);
    assert.deepEqual(heraldsOf('mundo_inexistente'), []);
    assert.match(CHRONICLE.premise, /corrompendo tudo/);
});

t('cada mundo tem o arauto combinado: Behemoth em Azaroth, Asmotheus em Silversword', () => {
    assert.deepEqual(names('azaroth'), ['Behemoth']);
    assert.deepEqual(names('silversword'), ['Asmotheus']);
    assert.deepEqual(names('midgard'), ['Mefyst']);
    assert.deepEqual(names('sabath'), ['Cthullu', 'Nidere']);
    assert.deepEqual(names('tellus'), []);
    assert.deepEqual(names('condor'), ['Belzebu']);

    const behemoth = heraldsOf('azaroth')[0];
    assert.match(behemoth.domain, /metade anjo, metade demônio/);
    assert.match(behemoth.domain, /desafia a lógica/);
    assert.equal(heraldNames(heraldsOf('sabath')), 'Cthullu + Nidere');
});

t('Cthullu é do tempo e Nidere é o demônio do Limbo', () => {
    const [cthullu, nidere] = heraldsOf('sabath');
    assert.equal(cthullu.name, 'Cthullu');
    assert.match(cthullu.domain, /tempo/);
    assert.equal(nidere.name, 'Nidere');
    assert.match(nidere.title, /Limbo/);
    assert.match(nidere.domain, /entre-lugar/);
});

t('heraldsAtStage: Nidere no 5º arco de Sabath, Cthullu no 20, nada em Tellus', () => {
    assert.equal(heraldNames(heraldsAtStage('sabath', 5)), 'Nidere');
    assert.equal(heraldNames(heraldsAtStage('sabath', 20)), 'Cthullu');
    assert.deepEqual(heraldsAtStage('sabath', 10), []);
    assert.equal(heraldNames(heraldsAtStage('azaroth', 20)), 'Behemoth');
    assert.deepEqual(heraldsAtStage('azaroth', 5), []);
    assert.deepEqual(heraldsAtStage('tellus', 20), []);
    // aceita número como string (vem de dataset/HTML)
    assert.equal(heraldNames(heraldsAtStage('sabath', '20')), 'Cthullu');
});

t('bossIds ligam o arauto ao chefe real da História e ao do Boss Hunt', () => {
    const npcIds = new Set(NPCS.map(n => n.id));
    const bossIds = new Set(BOSSES.map(b => b.id));
    const storyBossIds = new Set(WORLDS.flatMap(w => w.bosses.map(b => b.id)));
    let linked = 0;
    for (const w of WORLDS) {
        for (const h of heraldsOf(w.id)) {
            assert.ok(h.bossIds?.length, `${h.name}: bossIds vazio`);
            for (const id of h.bossIds) {
                assert.ok(npcIds.has(id) || storyBossIds.has(id) || bossIds.has(id),
                    `${h.name}: id "${id}" não existe em npcs.json, story-data.js nem bosses.json`);
                assert.equal(heraldForBoss(w.id, id)?.name, h.name, `${h.name}: heraldForBoss(${id})`);
                linked++;
            }
        }
    }
    assert.ok(linked >= 7, `esperado pelo menos 7 vínculos, veio ${linked}`);
});

t('heraldForBoss reconhece os 6 chefes do Boss Hunt (Tellus sem arauto)', () => {
    const esperado = {
        boss_cthulhu: 'Cthullu', boss_ganesha: 'Asmotheus', boss_mefyst: 'Mefyst',
        boss_rei_demonio: 'Behemoth', boss_aleph: 'Belzebu', boss_mandragora: null
    };
    assert.deepEqual(BOSSES.map(b => b.id).sort(), Object.keys(esperado).sort());
    for (const b of BOSSES) {
        const h = heraldForBoss(b.world, b.id);
        assert.equal(h?.name ?? null, esperado[b.id], `${b.id}: arauto errado`);
    }
    assert.equal(heraldForBoss('azaroth', 'boss_cthulhu'), null, 'mundo errado não pode casar');
});

t('vitória de chefe mostra o arauto recuando; fim do mundo mostra o fluxo restaurado', () => {
    story.setCurrentStage('azaroth', 20, 1);
    const html = story.storyGameOver(true, [], 'btn');
    assert.match(html, /Behemoth recua/);
    assert.match(html, /Fluxo restaurado/);

    story.setCurrentStage('sabath', 5, 1);
    const mid = story.storyGameOver(true, [], 'btn');
    assert.match(mid, /Nidere recua/);
    assert.doesNotMatch(mid, /Fluxo restaurado/);

    story.setCurrentStage('tellus', 20, 1);
    const tellus = story.storyGameOver(true, [], 'btn');
    assert.doesNotMatch(tellus, /recua/);
    assert.match(tellus, /Fluxo restaurado/);

    story.setCurrentStage('azaroth', 20, 1);
    const loss = story.storyGameOver(false, [], 'btn');
    assert.doesNotMatch(loss, /recua/);
    assert.doesNotMatch(loss, /Fluxo restaurado/);
});
