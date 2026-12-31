// node test/planets.test.mjs
// Mundos alternativos (6 versões alternativas dos mundos da história), catálogo de
// criadores, base de 12 planetas possíveis da Incursão, fundos de arena e isolamento
// do Modo História.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { WORLDS, worldOfChar } from '../js/data/story-data.js';
import {
    ALTERNATE_WORLDS, CREATOR_WORLDS, POSSIBLE_PLANETS,
    creatorWorldById, possiblePlanetById, isAlternateWorld
} from '../js/data/planets.js';
import { ARENA_BGS, resolveArenaBg } from '../js/data/arena-bg.js';

const mem = (m) => ({
    getItem: (k) => m.has(k) ? m.get(k) : null,
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    clear: () => m.clear()
});
globalThis.localStorage = mem(new Map());
globalThis.sessionStorage = mem(new Map());
globalThis.location = { replace: () => {}, href: '' };
const { SEASONAL_EVENTS, seasonalEdition, seasonalWorld } = await import('../js/data/seasonal-events.js');

const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const t = (name, fn) => { fn(); console.log('ok -', name); };

t('existem 6 mundos alternativos, um para cada mundo da história', () => {
    assert.equal(ALTERNATE_WORLDS.length, 6);
    assert.equal(new Set(ALTERNATE_WORLDS.map(w => w.id)).size, 6, 'ids únicos');
    const storyIds = new Set(WORLDS.map(w => w.id));
    assert.equal(storyIds.size, 6);
    const altOfs = ALTERNATE_WORLDS.map(w => w.altOf);
    assert.equal(new Set(altOfs).size, 6, 'um alternativo por mundo');
    for (const w of ALTERNATE_WORLDS) {
        assert.equal(storyIds.has(w.id), false, `${w.id} não pode entrar em WORLDS`);
        assert.ok(storyIds.has(w.altOf), `${w.id}: altOf inválido (${w.altOf})`);
        assert.equal(w.alternate, true);
        assert.match(w.id, /_alt$/);
        for (const key of ['name', 'icon', 'color', 'tagline', 'desc']) {
            assert.equal(typeof w[key], 'string', `${w.id}.${key}`);
            assert.ok(w[key].trim().length > 0, `${w.id}.${key} vazio`);
        }
    }
    assert.deepEqual(new Set(altOfs), storyIds);
});

t('catálogo dos criadores reúne os 12 mundos sem alterar WORLDS', () => {
    assert.equal(WORLDS.length, 6);
    assert.equal(CREATOR_WORLDS.length, 12);
    assert.deepEqual(CREATOR_WORLDS, [...WORLDS, ...ALTERNATE_WORLDS]);
    for (const w of WORLDS) {
        assert.equal(creatorWorldById(w.id), w);
        assert.equal(isAlternateWorld(w.id), false);
    }
    for (const w of ALTERNATE_WORLDS) {
        assert.equal(creatorWorldById(w.id), w);
        assert.equal(isAlternateWorld(w.id), true);
    }
    assert.equal(creatorWorldById('nao_existe'), null);
    assert.equal(worldOfChar({ world: ALTERNATE_WORLDS[0].id }), null, 'story-data segue só com os 6 mundos');
});

t('base da Incursão tem 12 planetas possíveis (6 da história + 6 alternativos)', () => {
    assert.equal(POSSIBLE_PLANETS.length, 12);
    const story = POSSIBLE_PLANETS.filter(p => p.source === 'story');
    const alt = POSSIBLE_PLANETS.filter(p => p.source === 'alternate');
    assert.equal(story.length, 6);
    assert.equal(alt.length, 6);
    assert.equal(new Set(POSSIBLE_PLANETS.map(p => p.id)).size, 12);
    assert.equal(new Set(POSSIBLE_PLANETS.map(p => p.world)).size, 12);
    for (const w of WORLDS) {
        const p = possiblePlanetById(w.id);
        assert.ok(p, `planeta possível faltando para ${w.id}`);
        assert.equal(p.id, w.id);
        assert.equal(p.world, w.id);
        assert.equal(p.name, w.name);
        assert.equal(p.alternate, false);
        assert.equal(p.source, 'story');
        assert.equal(p.altOf, undefined);
    }
    for (const w of ALTERNATE_WORLDS) {
        const p = possiblePlanetById(w.id);
        assert.ok(p, `planeta alternativo faltando para ${w.id}`);
        assert.equal(p.id, w.id);
        assert.equal(p.world, w.id);
        assert.equal(p.name, w.name);
        assert.equal(p.alternate, true);
        assert.equal(p.source, 'alternate');
        assert.equal(p.altOf, w.altOf);
    }
    assert.equal(possiblePlanetById('nao_existe'), null);
});

t('cada mundo alternativo tem fundo de arena próprio com imagem existente', () => {
    for (const w of WORLDS) {
        assert.ok(ARENA_BGS[`world-${w.id}`], `fundo faltando para ${w.id}`);
    }
    for (const w of ALTERNATE_WORLDS) {
        const id = `world-${w.id}`;
        const def = ARENA_BGS[id];
        assert.ok(def, `fundo faltando para ${w.id}`);
        assert.equal(def.name, w.name);
        const resolved = resolveArenaBg(id);
        assert.equal(resolved.name, w.name);
        assert.ok(resolved.img, `${w.id} sem imagem`);
        const img = Array.isArray(resolved.img) ? resolved.img[0] : String(resolved.img);
        assert.ok(!img.includes('default'), `${w.id} não deve cair no fundo padrão`);
        assert.equal(fs.existsSync(new URL('../' + img, import.meta.url)), true, `imagem inexistente: ${img}`);
        assert.notEqual(resolved.sky, ARENA_BGS[`world-${w.altOf}`].sky, `${w.id} deve ter paleta própria`);
    }
});

t('planetas da edição inc1 referenciam os mundos da história pelo campo world', () => {
    const ev = SEASONAL_EVENTS.find(e => e.id === 'incursao');
    const ed = seasonalEdition(ev, 'inc1');
    const expected = { inc1_gelo: 'midgard', inc1_forja: 'azaroth', inc1_neon: 'condor' };
    assert.deepEqual(ed.planets.map(p => p.id), Object.keys(expected));
    for (const p of ed.planets) {
        assert.equal(p.world, expected[p.id]);
        assert.ok(WORLDS.some(w => w.id === p.world), `${p.id}.world deve ser um mundo da história`);
        assert.ok(possiblePlanetById(p.world), `${p.id}.world deve existir na base de planetas`);
        assert.equal(seasonalWorld(ev, 'inc1', p.id).world, p.world, 'seasonalWorld preserva o campo world');
    }
});

t('Modo História continua usando só os 6 mundos originais', () => {
    const storyMode = read('js/modes/story.js');
    const storyData = read('js/data/story-data.js');
    assert.equal(/ALTERNATE_WORLDS|planets\.js|_alt/.test(storyMode), false, 'story.js não deve citar mundos alternativos');
    assert.equal(/ALTERNATE_WORLDS|planets\.js|_alt/.test(storyData), false, 'story-data.js não deve citar mundos alternativos');
    for (const w of WORLDS) assert.equal(w.alternate, undefined);
});

t('criadores listam história + versões alternativas em optgroups (e Dominação só história)', () => {
    const criador = read('js/pages/criador.js');
    assert.match(criador, /from '\.\.\/data\/planets\.js'/);
    assert.match(criador, /ALTERNATE_WORLDS/);
    assert.match(criador, /CREATOR_WORLDS/);
    assert.match(criador, /optgroup label="Mundos da história"/);
    assert.match(criador, /optgroup label="Versões alternativas"/);
    assert.match(criador, /CREATOR_WORLDS\.find\(w => w\.id === c\.world\)/);

    const boss = read('js/pages/criador-boss.js');
    assert.match(boss, /from '\.\.\/data\/planets\.js'/);
    assert.match(boss, /ALTERNATE_WORLDS/);
    assert.match(boss, /CREATOR_WORLDS/);
    assert.match(boss, /optgroup label="Mundos da história"/);
    assert.match(boss, /optgroup label="Versões alternativas"/);
    assert.equal(/\bWORLDS\.(find|some)\(/.test(boss), false, 'Criador de Chefes deve consultar CREATOR_WORLDS');

    const aux = read('js/pages/criador-aux.js');
    assert.match(aux, /from '\.\.\/data\/planets\.js'/);
    assert.match(aux, /ALTERNATE_WORLDS/);
    assert.match(aux, /optgroup label="Mundos da história"/);
    assert.match(aux, /optgroup label="Versões alternativas"/);
    // Dominação não usa os alternativos.
    assert.match(aux, /\$\('domMundo'\)\.innerHTML = WORLDS\.map\(/);
});

t('telas de ficha reconhecem o mundo alternativo pelo campo world', () => {
    for (const file of ['js/ui/meta-ui.js', 'js/ui/ui-info.js']) {
        const src = read(file);
        assert.match(src, /from '\.\.\/data\/planets\.js'/);
        assert.match(src, /creatorWorldById\(c\?\.world\)/);
    }
});

console.log('planets: tudo ok');
