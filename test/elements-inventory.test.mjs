// node test/elements-inventory.test.mjs
// 9 elementos canônicos (com migração dos nomes antigos), leque de cristais da História
// e inventário da Minha Conta.
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');

const { ELEMENTS, normalizeElement, emptyElementalCrystals, normalizeElementalCrystals } =
    await import('../js/core/elements.js');

// ---------- elementos ----------
assert.equal(ELEMENTS.length, 9);
assert.equal(new Set(ELEMENTS).size, 9, 'sem elemento repetido');
for (const el of ['Fogo', 'Agua', 'Planta', 'Eletrico', 'Vento', 'Terra', 'Trevas', 'Luz', 'Neutro']) {
    assert.ok(ELEMENTS.includes(el), `falta ${el}`);
}

// Nomes antigos/acentuados caem na mesma chave.
assert.equal(normalizeElement('Água'), 'Agua');
assert.equal(normalizeElement('agua'), 'Agua');
assert.equal(normalizeElement('Raio'), 'Eletrico', 'Raio era o nome antigo do Elétrico');
assert.equal(normalizeElement('Elétrico'), 'Eletrico');
assert.equal(normalizeElement('vento'), 'Vento');
assert.equal(normalizeElement('Lutador'), null, 'papel não é elemento');

// Migração sem perder quantidade: chaves antigas somam na canônica.
const ec = normalizeElementalCrystals({ 'Água': 2, Agua: 1, Raio: 3, Eletrico: 1, Vento: 4, Lixo: 99 });
assert.equal(ec.Agua, 3);
assert.equal(ec.Eletrico, 4);
assert.equal(ec.Vento, 4);
assert.equal(ec.Lixo, undefined);
assert.deepEqual(Object.keys(ec).sort(), [...ELEMENTS].sort());
assert.deepEqual(emptyElementalCrystals().Vento, 0);

// ---------- História: 6 mundos cobrindo os 9 elementos, mais de 1 por mundo ----------
const storyData = read('js/data/story-data.js');
const poolBlock = storyData.match(/STORY_CRYSTAL_POOL\s*=\s*\{([\s\S]*?)\};/)?.[1] || '';
const pools = [...poolBlock.matchAll(/(\w+):\s*\[([^\]]+)\]/g)]
    .map(m => ({ world: m[1], els: [...m[2].matchAll(/'([^']+)'/g)].map(x => x[1]) }));
assert.equal(pools.length, 6, 'um leque por mundo');
for (const { world, els } of pools) {
    assert.ok(els.length > 1, `${world} precisa dar mais de um tipo de cristal`);
    for (const el of els) assert.ok(ELEMENTS.includes(el), `${world}: ${el} não é elemento canônico`);
}
const storyEls = new Set(pools.flatMap(p => p.els));
for (const el of ELEMENTS) assert.ok(storyEls.has(el), `nenhum mundo da História dá ${el}`);

// Cristais só no Capítulo 2; chefe paga mais que minichefe; refazer também rende.
const story = read('js/modes/story.js');
assert.match(story, /chapter === 2 && stage\.boss/);
assert.doesNotMatch(story, /STORY_CRYSTAL_POOL/, 'o leque de cristais mora no story-data');
const events = read('js/modes/events.js');
assert.match(events, /STORY_CRYSTAL_GAIN\.miniboss/);
assert.match(events, /addElementalCrystals/);
const historia = read('pages/historia.html');
assert.match(historia, /STORY_CRYSTAL_POOL/);
assert.match(historia, /storyCrystalForStage/);

// ---------- Inventário: página própria, ícone no topbar junto da Transcendência ----------
const inv = read('pages/inventario.html');
assert.match(inv, /id="inv-resources"/);
assert.match(inv, /id="inv-elements"/);
assert.match(inv, /id="inv-collections"/);
assert.match(inv, /js\/pages\/inventario\.js/);
const invJs = read('js/pages/inventario.js');
assert.match(invJs, /getElementalCrystals/);
assert.match(invJs, /ELEMENT_ICON/);
assert.match(invJs, /requireLogin/);
assert.match(invJs, /Cristal Dimensional/);
const topbarJs = read('js/ui/meta-ui.js');
assert.match(topbarJs, /pages\/transcendencia\.html[\s\S]{0,400}pages\/inventario\.html/,
    'o ícone do Inventário fica junto do de Transcendência no topbar');
assert.doesNotMatch(topbarJs, /id="stardust"|id="crystals"/,
    'topbar enxuto: poeira e cristal dimensional ficam no Inventário');
const conta = read('pages/conta.html');
assert.doesNotMatch(conta, /inv-elements|inventory/, 'o Inventário não deve voltar para o hub de Minha Conta');

// ---------- Abismo avisa os cristais ----------
const hook = read('js/modes/abismo-hook.js');
assert.match(hook, /crystalPlus/);
assert.match(hook, /crystalsTotal/);
const abismoPage = read('pages/abismo.html');
assert.match(abismoPage, /totalCrystals/);
assert.match(abismoPage, /crystalText/);

console.log('elements-inventory: OK');
