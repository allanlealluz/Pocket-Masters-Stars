// node test/hud-tags.test.mjs — selos do HUD toleram fichas com metadados incompletos.
import assert from 'node:assert/strict';
import { hudTags } from '../js/ui/hud-tags.js';

const tag = (s) => `<span class="tag">${s}</span>`;

// Ficha normal: saída idêntica à do HUD antigo.
assert.equal(hudTags({ role: 'Magico', types: ['Trevas', 'Luz'] }),
    tag('MAGICO') + tag('TREVAS') + tag('LUZ'));

// Ficha de arauto mal montada (o bug da onda 20 do Abismo): sem role e sem types.
assert.equal(hudTags({ name: 'Arauto' }), '');
assert.equal(hudTags({ role: undefined, types: undefined }), '');

// Metadados parciais de catálogo remoto: o que existe aparece, o que falta é ignorado.
assert.equal(hudTags({ role: 'Lutador', types: [undefined, 'Fogo', null, '  Agua  '] }),
    tag('LUTADOR') + tag('FOGO') + tag('AGUA'));
assert.equal(hudTags({ role: 42, types: 'Luz' }), tag('42') + tag('LUZ'));

console.log('\nhud-tags: tudo ok');
