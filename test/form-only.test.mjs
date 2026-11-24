// node test/form-only.test.mjs — fichas "somente forma": não têm drop, não entram em
// times/coleção/pool de mundo, mas continuam disponíveis como alvo de Transformação total.
import assert from 'node:assert/strict';
import fs from 'node:fs';

const store = new Map();
globalThis.localStorage = {
    getItem: (k) => store.has(k) ? store.get(k) : null,
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear()
};
globalThis.sessionStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };

const { isFormOnly, jogaveis, obtencaoDe, podeObter, personagensPor, SOURCES } = await import('../js/core/acquisition.js');
const { worldChars } = await import('../js/data/story-data.js');
const { attachForms } = await import('../js/engine/form.js');

const t = (name, fn) => { fn(); console.log('ok -', name); };
const F = (id, name, extra = {}) => ({
    id, name, rarity: 'normal', role: 'Herói', types: ['Neutro'], image: '',
    hp: 50, maxHp: 50, atk: 10, crit: 0, eva: 0, skills: [], ...extra
});
const normal = F('normal', 'Normal', { world: 'azaroth', obtencao: ['baul'] });
const forma = F('forma_final', 'Forma Final', {
    world: 'azaroth', formOnly: true, obtencao: ['baul', 'evento', 'historia', 'coliseu', 'base'],
    eventId: 'natal'
});
const outraForma = F('outra_forma', 'Outra Forma', { formOnly: true, npc: true, world: 'azaroth' });

t('formOnly ignora até mesmo marcas antigas de obtenção', () => {
    assert.equal(isFormOnly(forma), true);
    assert.equal(isFormOnly(normal), false);
    assert.deepEqual(obtencaoDe(forma), []);
    assert.deepEqual(obtencaoDe(normal), ['baul']);
    for (const s of SOURCES) {
        assert.equal(podeObter(forma, s.key), false, `formOnly caiu por ${s.key}`);
        assert.equal(personagensPor([normal, forma], s.key).some(c => c.id === forma.id), false);
    }
});

t('jogaveis() e worldChars() deixam as formas de fora', () => {
    assert.deepEqual(jogaveis([normal, forma, outraForma]).map(c => c.id), ['normal']);
    assert.deepEqual(worldChars('azaroth', [normal, forma, outraForma]).map(c => c.id), ['normal']);
    assert.deepEqual(jogaveis(null), []);
});

t('attachForms resolve o into mesmo quando a ficha-alvo é formOnly', () => {
    const skill = {
        name: 'Virar forma', cost: 0, type: 'buff', mult: 0, hits: 0,
        effects: [{ type: 'transform', target: 'self', duration: 10, into: 'forma_final' }]
    };
    const base = F('base', 'Base', { skills: [skill] });
    const all = [base, normal, forma, outraForma];
    const [resolved] = attachForms([base], all);
    assert.equal(resolved.intoData, undefined);
    assert.equal(resolved.skills[0].effects[0].intoData.id, 'forma_final');
    assert.equal(resolved.skills[0].effects[0].intoData.name, 'Forma Final');
    assert.equal(resolved.skills[0].effects[0].into, 'forma_final');
    assert.equal(base.skills[0].effects[0].intoData, undefined, 'catálogo original intacto');
    assert.equal(all.find(c => c.id === 'forma_final').formOnly, true);
});

t('Criador oferece a opção e grava a ficha sem drop', () => {
    const html = fs.readFileSync(new URL('../pages/criador.html', import.meta.url), 'utf8');
    const js = fs.readFileSync(new URL('../js/pages/criador.js', import.meta.url), 'utf8');
    assert.match(html, /id="formOnly"/);
    assert.match(html, /Somente forma \(sem drop\)/);
    assert.match(js, /\$\('formOnly'\)\.checked \? \[\] :/);
    assert.match(js, /formOnly \? \{ formOnly: true \}/);
    assert.match(js, /const eventId = formOnly \? '' :/);
    assert.match(js, /\$\('formOnly'\)\.checked = c\.formOnly === true/);
});

t('seletor, coleção e História não oferecem fichas formOnly', () => {
    const roster = fs.readFileSync(new URL('../js/pages/seletor/roster.js', import.meta.url), 'utf8');
    const colecao = fs.readFileSync(new URL('../pages/colecao.html', import.meta.url), 'utf8');
    const story = fs.readFileSync(new URL('../js/data/story-data.js', import.meta.url), 'utf8');
    assert.match(roster, /import \{ jogaveis \} from '\.\.\/\.\.\/core\/acquisition\.js'/);
    assert.match(roster, /const playable = jogaveis\(state\.catalogChars\)/);
    assert.match(colecao, /effectiveList\(jogaveis\(\(await getCharacters\(\)\)\.list\)\)/);
    assert.match(story, /!c\.npc && !c\.formOnly && worldOfChar\(c\)\?\.id === worldId/);
});

console.log('form-only ok');
