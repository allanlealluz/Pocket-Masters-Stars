// node test/behemoth-pace.test.mjs — o Behemoth é um titã LENTO: não fica batendo a cada poucos segundos.
import assert from 'node:assert/strict';

const mem = (m) => ({
    getItem: (k) => m.has(k) ? m.get(k) : null,
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    clear: () => m.clear()
});
globalThis.localStorage = mem(new Map());
globalThis.sessionStorage = mem(new Map());
globalThis.window = globalThis;
globalThis.location = { replace: () => {}, href: '' };

const { TRUE_FORMS } = await import('../js/data/story-bosses.js');
const { Battle } = await import('../js/engine/battle.js');
const { AI } = await import('../js/engine/ai.js');
const { bossAiLevel } = await import('../js/core/ai-levels.js');

const hero = {
    id: 'hero', name: 'Herói', rarity: 'normal', level: 1, role: 'X', types: ['Y'],
    hp: 100000, maxHp: 100000, atk: 1, crit: 0, eva: 0, skills: []
};
const battle = new Battle([hero], [{ ...TRUE_FORMS.azaroth }], { seed: 11 });
const ai = new AI(battle, 'b', { seed: 11, level: bossAiLevel(4) });

const casts = [];
let damage = 0;
battle.on((e) => {
    if (e.type === 'skill' && e.side === 'b') casts.push(e.t);
    if (e.type === 'damage' && e.side === 'a') damage += e.amount;
});
for (let t = 0; t < 60000 && !battle.winner; t += 100) {
    ai.update(100);
    battle.tick(100);
}

assert.ok(casts.length <= 6, `Behemoth não pode spamar golpes: ${casts.length} em 60s`);
assert.ok(casts.length >= 2, 'mesmo lento, o chefe precisa atacar algumas vezes');
assert.ok(casts[0] >= 8000, `primeiro golpe deve demorar a chegar (${casts[0]}ms)`);
assert.ok(damage <= 350, `dano em 60s deve ser moderado: ${damage}`);

console.log(`behemoth-pace ok: ${casts.length} golpes em 60s, ${damage} dano, primeiro em ${(casts[0] / 1000).toFixed(1)}s`);
