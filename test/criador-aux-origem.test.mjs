// node test/criador-aux-origem.test.mjs
// Criador-aux: abrir exclusivos e criar artefatos para locais/modos específicos.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const html = read('pages/criador-aux.html');
const js = read('js/pages/criador-aux.js');
const coliseu = read('js/modes/coliseu-run.js');
const boss = read('js/modes/boss-hunt-run.js');

const t = (name, fn) => { fn(); console.log('ok -', name); };

t('formulário expõe origem e filiação por local', () => {
    for (const id of ['origem', 'mundo', 'domMundo', 'domRegiao', 'coliseuCiclo', 'bhBoss']) {
        assert.ok(html.includes(`id="${id}"`), `HTML sem campo ${id}`);
    }
    for (const value of ['historia', 'domination', 'coliseu', 'bosshunt']) {
        assert.ok(html.includes(`value="${value}"`), `HTML sem opção ${value}`);
    }
});

t('criador carrega catálogo completo e grava metadados de origem', () => {
    assert.ok(js.includes("import('../data/catalog.js')"), 'não importa getAux');
    assert.ok(js.includes('getAux()'), 'não carrega catálogo mesclado');
    assert.ok(js.includes('a.origin = origem'), 'não grava origin');
    assert.ok(js.includes('a.exclusive = true'), 'não marca exclusivo');
    assert.ok(js.includes('a.dominationWorld'), 'não grava mundo da Dominação');
    assert.ok(js.includes('a.dominationRegion'), 'não grava região da Dominação');
    assert.ok(js.includes('a.coliseuCycle'), 'não grava ciclo do Coliseu');
    assert.ok(js.includes('a.bossHuntBoss'), 'não grava chefe do Boss Hunt');
    assert.ok(js.includes('sincronizarOrigem'), 'não alterna campos por origem');
});

t('concessão usa artefatos criados no catálogo', () => {
    assert.ok(coliseu.includes('now.aux || coliseumArtifactForCycle'), 'Coliseu ignora artefato do catálogo');
    assert.ok(coliseu.includes("a?.origin === 'coliseu'"), 'Coliseu não procura no catálogo');
    assert.ok(boss.includes("now.aux || bossHuntArtifactFor(id)"), 'Boss Hunt ignora artefato do catálogo');
    assert.ok(boss.includes("a?.origin === 'bosshunt'"), 'Boss Hunt não procura no catálogo');
});

console.log('\nCriador-aux com locais específicos ok');
