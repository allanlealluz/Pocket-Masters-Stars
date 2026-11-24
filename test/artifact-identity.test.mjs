// node test/artifact-identity.test.mjs
// Nenhum artefato exclusivo pode ser "o mesmo efeito com outro nome".
import assert from 'node:assert/strict';
import { COLISEUM_ARTIFACTS, BOSS_HUNT_ARTIFACTS } from '../js/data/mode-artifacts.js';
import { DOMINATION_ARTIFACTS } from '../js/data/domination-artifacts.js';
import { normalize } from '../js/engine/effects.js';

const t = (name, fn) => { fn(); console.log('ok -', name); };
const assinatura = (a) => JSON.stringify({
    passive: a.passive || {}, onUse: a.onUse || [], onEvent: a.onEvent || [], onTick: a.onTick || null
});
const todos = [...COLISEUM_ARTIFACTS, ...BOSS_HUNT_ARTIFACTS, ...DOMINATION_ARTIFACTS];

t('todos os artefatos exclusivos têm identidade mecânica diferente', () => {
    const vistos = new Map();
    for (const a of todos) {
        const s = assinatura(a);
        assert.ok(!vistos.has(s), `${a.id} repete o kit de ${vistos.get(s)}`);
        vistos.set(s, a.id);
    }
    assert.equal(vistos.size, todos.length);
});

t('todo efeito novo usado nos artefatos é aceito pelo motor', () => {
    for (const a of todos) {
        assert.equal(a.world, undefined, `${a.id}: não pode ter "world"`);
        assert.ok(a.origin && a.origin !== 'historia', `${a.id}: falta origem`);
        for (const ef of [...(a.onUse || []), ...(a.onEvent || []), ...(a.onTick?.effects || [])]) {
            assert.doesNotThrow(() => normalize(ef), `${a.id}: ${JSON.stringify(ef)}`);
        }
    }
});

t('cada mundo da Dominação tem 5 identidades distintas (4 regiões + castelo)', () => {
    const mundos = [...new Set(DOMINATION_ARTIFACTS.map(a => a.dominationWorld))];
    for (const w of mundos) {
        const kits = DOMINATION_ARTIFACTS.filter(a => a.dominationWorld === w);
        assert.equal(kits.length, 5, w);
        assert.equal(new Set(kits.map(assinatura)).size, 5, `${w}: kits repetidos`);
    }
});

console.log('\nIdentidade dos artefatos ok');
