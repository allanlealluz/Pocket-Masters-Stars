// node test/aux-catalog.test.mjs
// Catálogo de artefatos: todo item tem identidade ATIVA e usa só mecânicas que o motor conhece.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { normalize } from '../js/engine/effects.js';
import { DOMINATION_ARTIFACTS } from '../js/data/domination-artifacts.js';
import { MODE_ARTIFACTS } from '../js/data/mode-artifacts.js';

const classic = JSON.parse(readFileSync(fileURLToPath(new URL('../json/auxiliares.json', import.meta.url)), 'utf8'));
const all = [...classic, ...DOMINATION_ARTIFACTS, ...MODE_ARTIFACTS];

// Chaves de passivo que o Aux.install realmente aplica em batalha.
const PASSIVE_KEYS = new Set([
    'energyRegenMult', 'atkBonus', 'damageDealtMult', 'damageTakenMult', 'critChanceMult',
    'guaranteedHit', 'reflectPercent', 'counterPercent', 'lifestealPercent',
    'blockEnemyBuffs', 'enemyAtkPenalty', 'ignoreShield',
]);
const activeCount = (a) => (a.onUse || []).length + (a.onEvent || []).length + (a.onTick ? 1 : 0);
const FLAG_KEYS = new Set(['guaranteedHit', 'ignoreShield', 'blockEnemyBuffs']);
const signature = (a) => JSON.stringify({
    passive: a.passive || {}, onUse: a.onUse || [], onEvent: a.onEvent || [], onTick: a.onTick || null
});
const t = (name, fn) => { fn(); console.log('ok -', name); };

t('ids únicos em todo o catálogo', () => {
    const ids = all.map(a => a.id);
    assert.equal(new Set(ids).size, ids.length);
});

t('todo artefato tem um ativo (onUse, onEvent ou onTick)', () => {
    const semAtivo = all.filter(a => activeCount(a) === 0).map(a => a.id);
    assert.deepEqual(semAtivo, [], `sem ativo: ${semAtivo.join(', ')}`);
});

t('todo efeito do catálogo é aceito pelo motor', () => {
    for (const a of all) {
        for (const ef of [...(a.onUse || []), ...(a.onEvent || []), ...(a.onTick?.effects || [])]) {
            assert.doesNotThrow(() => normalize(ef), `${a.id}: ${JSON.stringify(ef)}`);
        }
        if (a.onTick) assert.ok(Number(a.onTick.every) > 0, `${a.id}: onTick sem every`);
    }
});

t('todo passivo é suportado pelo motor e está em faixa sã', () => {
    for (const a of all) {
        for (const [k, v] of Object.entries(a.passive || {})) {
            assert.ok(PASSIVE_KEYS.has(k), `${a.id}: passivo "${k}" não é aplicado pelo motor`);
            if (FLAG_KEYS.has(k)) assert.ok(typeof v === 'number' || typeof v === 'boolean', `${a.id}.${k}: use número ou booleano`);
            else assert.equal(typeof v, 'number', `${a.id}.${k}: use número`);
        }
        const p = a.passive || {};
        if (p.energyRegenMult !== undefined) assert.ok(p.energyRegenMult > 0 && p.energyRegenMult <= 2.5, `${a.id}: energyRegenMult fora de faixa`);
        if (p.damageTakenMult !== undefined) assert.ok(p.damageTakenMult >= 0.5 && p.damageTakenMult <= 1.6, `${a.id}: damageTakenMult fora de faixa`);
        if (p.damageDealtMult !== undefined) assert.ok(p.damageDealtMult >= 0.5 && p.damageDealtMult <= 1.6, `${a.id}: damageDealtMult fora de faixa`);
        if (p.critChanceMult !== undefined) assert.ok(p.critChanceMult > 0 && p.critChanceMult <= 2, `${a.id}: critChanceMult fora de faixa`);
    }
});

t('carga e duração em faixa jogável', () => {
    for (const a of all) {
        assert.ok(Number(a.chargeTime) > 0 && Number(a.chargeTime) <= 120, `${a.id}: carga ${a.chargeTime}`);
        assert.ok((Number(a.duration) || 0) <= 60, `${a.id}: duração ${a.duration}`);
    }
});

t('nenhum artefato repete o kit de outro', () => {
    const vistos = new Map();
    for (const a of all) {
        const s = signature(a);
        assert.ok(!vistos.has(s), `${a.id} repete o kit de ${vistos.get(s)}`);
        vistos.set(s, a.id);
    }
});

t('descrição presente em todos', () => {
    for (const a of all) assert.ok(String(a.desc || '').trim().length > 10, `${a.id}: descrição vazia/curta`);
});

console.log(`\nCatálogo de artefatos ok (${all.length} itens: ${classic.length} clássicos + ${DOMINATION_ARTIFACTS.length} Dominação + ${MODE_ARTIFACTS.length} modos)`);
