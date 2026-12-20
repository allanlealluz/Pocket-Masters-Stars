// node test/transcendence.test.mjs
// Núcleo da Transcendência: custo, desbloqueio linear, buffs, skill/visual e integração com applyProgress.
import assert from 'node:assert/strict';

globalThis.localStorage = {
    _d: {},
    getItem(k) { return this._d[k] ?? null; },
    setItem(k, v) { this._d[k] = String(v); },
    removeItem(k) { delete this._d[k]; }
};

const { TRANSCENDENCE_DEFS } = await import('../js/data/transcendence-data.js');
TRANSCENDENCE_DEFS.push({
    id: 'char_t',
    name: 'Transcendência de Teste',
    upgrades: [
        { id: 'agulhas', label: 'Agulhas Aprimoradas', cost: { stardust: 3, crystals: 2 }, buffs: { atkPct: 5 }, desc: '+5%' },
        { id: 'precisao', label: 'Precisão', cost: { stardust: 5, crystals: 3 }, buffs: { critPct: 10 }, desc: '+10%' },
        {
            id: 'vortice', label: 'Vórtice', cost: { stardust: 7, crystals: 4 },
            skill: { match: { name: 'Vórtice' }, set: { hits: 5, mult: 0.32 }, addEffects: [{ type: 'bleed', target: 'enemy', value: 3, duration: 5 }] }
        },
        {
            id: 'eficiencia', label: 'Eficiência', cost: { stardust: 9, crystals: 5 },
            skill: { match: { name: 'Replicador' }, addEffects: [{ type: 'efficiency', target: 'self', value: 25, duration: 6 }] }
        }
    ],
    awaken: { id: 'despertar', label: 'Despertar Total', cost: { stardust: 20, crystals: 10 }, buffs: { hpPct: 20 }, image: 'img/t1.png', displayName: 'Teste Transcendido' }
});

const save = await import('../js/core/save.js');
const t = await import('../js/core/transcendence.js');
const { applyProgress } = await import('../js/core/progression.js');

const c = {
    id: 'char_t', name: 'Teste', rarity: 'normal', types: ['Fogo'], image: 'img/x.png',
    hp: 100, maxHp: 100, atk: 10, crit: 5, eva: 5,
    skills: [
        { name: 'Agulha', cost: 10 },
        { name: 'Replicador', cost: 30, effects: [] },
        { name: 'Vórtice', cost: 80, hits: 3, mult: 0.4, effects: [] }
    ]
};
const p = save.getProfile();
p.chars.char_t = { r: 'normal', lv: 1, xp: 0, spent: { vida: 0, atq: 0, esq: 0, crit: 0 } };
p.stardust = 100;
p.elementalCrystals = { ...t.emptyElementalCrystals(), Fogo: 100 };
save.saveProfile(p);

const normalized = save.getProfile();
assert.equal(typeof normalized.transcendence, 'object');
assert.equal(normalized.elementalCrystals.Fogo, 100);

// 4 melhorias + despertar, todos comprados em sequência.
for (let i = 0; i < 5; i++) {
    const r = t.unlockNextNode('char_t', c);
    assert.equal(r.ok, true, `evolução ${i + 1}`);
}
assert.equal(t.getCrystalAmount('Fogo'), 76); // 2+3+4+5+10
assert.equal(save.getProfile().stardust, 56); // 3+5+7+9+20
assert.deepEqual(t.unlockedNodes('char_t').map(n => n.id), ['agulhas', 'precisao', 'vortice', 'eficiencia', 'despertar']);

const fighter = applyProgress(c, save.getProfile().chars.char_t);
assert.equal(fighter.maxHp, 120);          // +20% do despertar
assert.equal(fighter.hp, 120);             // a vida cheia acompanha o novo máximo (batalha começa inteira)
assert.equal(fighter.atk, 11);             // +5% das agulhas
assert.equal(fighter.crit, 6);             // 5 + 10% do crítico base = 6 (arredondado)
assert.equal(fighter.image, 'img/t1.png');
assert.equal(fighter.name, 'Teste Transcendido');
assert.equal(fighter.skills[2].hits, 5);
assert.ok(fighter.skills[2].effects.some(e => e.type === 'bleed'));
assert.ok(fighter.skills[1].effects.some(e => e.type === 'efficiency'));

// Sem recursos, não desbloqueia.
const poor = save.getProfile();
poor.stardust = 0;
save.saveProfile(poor);
const check = t.canUnlockNode('char_t', c);
assert.equal(check.ok, false);
assert.equal(check.reason, 'maxed');

// --- 5) renomear habilidade e patch por índice não apagam a habilidade ---
TRANSCENDENCE_DEFS.push({
    id: 'char_r',
    name: 'Transcendência de Rename',
    upgrades: [
        { id: 'r1', label: 'Renomear', cost: {}, skill: { match: { name: 'Agulha' }, set: { name: 'Agulha Paralisante' } } },
        { id: 'r2', label: 'Índice', cost: {}, skillOverrides: { 0: { match: { name: 'Agulha Paralisante' }, set: { hits: 2 } } } }
    ]
});
const prof = { chars: { char_r: {} }, transcendence: { char_r: { unlocked: ['r1', 'r2'] } } };
const base = { id: 'char_r', name: 'R', image: 'img/x.png', hp: 10, maxHp: 10, atk: 5, crit: 5, eva: 5,
    skills: [{ name: 'Agulha', cost: 10, type: 'dmg', hits: 1 }] };
const ren = t.applyTranscendence(JSON.parse(JSON.stringify(base)), 'char_r', prof);
assert.equal(ren.skills[0].name, 'Agulha Paralisante', 'set.name renomeia a habilidade');
assert.equal(ren.skills[0].cost, 10, 'o patch por índice mantém o custo original');
assert.equal(ren.skills[0].type, 'dmg', 'o patch por índice não troca a habilidade inteira');
assert.equal(ren.skills[0].hits, 2, 'o patch por índice aplica o campo alterado');

console.log('transcendence: OK');
