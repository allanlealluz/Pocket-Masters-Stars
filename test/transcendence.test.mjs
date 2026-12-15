// node test/transcendence.test.mjs
// Núcleo da Transcendência: custo, desbloqueio linear, buffs, skill/visual e integração com applyProgress.
import assert from 'node:assert/strict';

globalThis.localStorage = {
    _d: {},
    getItem(k) { return this._d[k] ?? null; },
    setItem(k, v) { this._d[k] = String(v); },
    removeItem(k) { delete this._d[k]; }
};

// Definição de teste (injeta antes do core ler o módulo de dados).
const { TRANSCENDENCE_DEFS } = await import('../js/data/transcendence-data.js');
TRANSCENDENCE_DEFS.push({
    id: 'char_t',
    name: 'Transcendência de Teste',
    nodes: [
        {
            id: 't1', label: 'Primeiro limite',
            cost: { stardust: 3, crystals: 2 },
            buffs: { hpPct: 10, atkPct: 20, crit: 4, eva: 2 },
            image: 'img/t1.png', displayName: 'Teste Transcendido',
            skillOverrides: { 0: { name: 'Golpe Novo', cost: 10 } }
        },
        {
            id: 't2', label: 'Segundo limite',
            cost: { stardust: 5, crystals: 4 },
            buffs: { hpPct: 5, atkPct: 10 }
        }
    ]
});

const save = await import('../js/core/save.js');
const t = await import('../js/core/transcendence.js');
const { applyProgress } = await import('../js/core/progression.js');

const c = {
    id: 'char_t', name: 'Teste', rarity: 'normal', types: ['Fogo'], image: 'img/x.png',
    hp: 100, maxHp: 100, atk: 10, crit: 5, eva: 5,
    skills: [{ name: 'Golpe Velho', cost: 10 }]
};
const p = save.getProfile();
p.chars.char_t = { r: 'normal', lv: 1, xp: 0, spent: { vida: 0, atq: 0, esq: 0, crit: 0 } };
p.stardust = 10;
p.elementalCrystals = { ...t.emptyElementalCrystals(), Fogo: 10 };
save.saveProfile(p);

// Perfil antigo normaliza os novos campos.
const normalized = save.getProfile();
assert.equal(typeof normalized.transcendence, 'object');
assert.equal(normalized.elementalCrystals.Fogo, 10);

assert.equal(t.canUnlockNode('char_t', c).ok, true);
assert.equal(t.unlockNextNode('char_t', c).ok, true);
assert.equal(t.getCrystalAmount('Fogo'), 8);
assert.equal(save.getProfile().stardust, 7);
assert.deepEqual(t.unlockedNodes('char_t').map(n => n.id), ['t1']);

const fighter = applyProgress(c, save.getProfile().chars.char_t);
assert.equal(fighter.maxHp, 110);          // +10%
assert.equal(fighter.atk, 12);             // +20%
assert.equal(fighter.crit, 9);             // 5 + 4
assert.equal(fighter.eva, 7);              // 5 + 2
assert.equal(fighter.image, 'img/t1.png');
assert.equal(fighter.name, 'Teste Transcendido');
assert.equal(fighter.skills[0].name, 'Golpe Novo');

// Falta de recurso não desbloqueia nada.
const poorProfile = save.getProfile();
poorProfile.stardust = 0;
save.saveProfile(poorProfile);
const poor = t.canUnlockNode('char_t', c, poorProfile);
assert.equal(poor.ok, false);
assert.equal(poor.reason, 'stardust');
assert.equal(t.unlockNextNode('char_t', c).ok, false);
assert.deepEqual(t.unlockedNodes('char_t').map(n => n.id), ['t1']);

console.log('transcendence: OK');
