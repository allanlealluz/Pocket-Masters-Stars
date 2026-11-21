// node test/chest-pool.test.mjs — a vitrine dos baús mostra exatamente o pool sorteado.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { availableOdds, chestPool, rollChest } from '../js/core/chests.js';

const char = (id, rarity = 'normal', extra = {}) => ({ id, name: id, rarity, role: 'Lutador', ...extra });
const t = (name, fn) => { fn(); console.log('ok -', name); };

const CATALOG = [
    char('comum'),
    char('raro', 'raro'),
    char('epico', 'epico'),
    char('so_evento', 'raro', { obtencao: ['evento'] })
];
const withLegendary = () => [...CATALOG, char('lendario', 'legendary')];

t('chestPool traz só quem tem a marcação do baú', () => {
    const chest = { id: 'todos', odds: { normal: 40, rare: 30, epic: 20, legendary: 10 } };
    assert.deepEqual(chestPool(chest, withLegendary()).map(c => c.id), ['comum', 'raro', 'epico', 'lendario']);
    assert.equal(chestPool(chest, withLegendary()).some(c => c.id === 'so_evento'), false);
});

t('raridades sem chance não aparecem na vitrine nem no sorteio', () => {
    const chest = { id: 'sem_lendario', odds: { normal: 70, rare: 30, epic: 0, legendary: 20 } };
    // Não há lendário no catálogo: a chance é redistribuída e o épico tem peso zero.
    assert.deepEqual(availableOdds(chest, CATALOG).map(o => o.rarity), ['normal', 'rare']);
    assert.deepEqual(chestPool(chest, CATALOG).map(c => c.id), ['comum', 'raro']);
    for (let i = 0; i < 20; i++) assert.ok(['comum', 'raro'].includes(rollChest(chest, CATALOG).id));

    assert.deepEqual(chestPool(chest, withLegendary()).map(c => c.id), ['comum', 'raro', 'lendario']);
});

t('vitrine também serve ao baú sazonal (origem evento)', () => {
    const chest = { id: 'natal', odds: { rare: 60, epic: 40 } };
    const eventChars = [char('n1', 'rare', { obtencao: ['evento'], eventId: 'natal' }),
        char('n2', 'epic', { obtencao: ['evento'], eventId: 'natal' })];
    // buySeasonalChest passa só o seasonalPool: genéricos de "evento" não entram na vitrine.
    assert.deepEqual(chestPool(chest, eventChars, 'evento').map(c => c.id), ['n1', 'n2']);
    assert.deepEqual(chestPool(chest, eventChars, 'baul'), []);
});

t('loja oferece o botão de ver a pool de cada baú', () => {
    const html = fs.readFileSync(new URL('../pages/loja.html', import.meta.url), 'utf8');
    assert.match(html, /chestPool\(chest, catalog\)/);
    assert.match(html, /data-pool/);
    assert.match(html, /Ver personagens possíveis/);
});

console.log('chest pool ok');
process.exit(0);
