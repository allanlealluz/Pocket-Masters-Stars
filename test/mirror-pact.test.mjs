// node test/mirror-pact.test.mjs — Pacto da Máscara do Asmodeus: cópia sorteada do catálogo.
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

const { mirrorPool, storyBossCard } = await import('../js/data/story-bosses.js');
const { Battle } = await import('../js/engine/battle.js');
const { runEffects } = await import('../js/engine/effects.js');
const { getProfile, saveProfile } = await import('../js/core/save.js');
const { awakePool } = await import('../js/core/awaken.js');

const skill = () => ({
    name: 'Golpe', cost: 10, type: 'dmg', mult: 1, hits: 1, critBonus: 0, critMult: 1,
    effects: [{ type: 'damage', target: 'enemy', atkPercent: 100 }]
});
const fighter = (id, name, hp = 200) => ({
    id, name, role: 'Lutador', types: ['Neutro'], rarity: 'rare',
    hp, maxHp: hp, atk: 10, crit: 5, eva: 5, skills: [skill()]
});

const target = fighter('mirror_target', 'Espelho', 100);
const awakeId = awakePool(target.skills[0], target)[0].id;
const profile = getProfile();
profile.chars = { mirror_target: { lv: 5, spent: {}, awake: { '0': awakeId } } };
saveProfile(profile);

const catalog = [
    target,
    { ...fighter('npc_x', 'NPC', 10), npc: true },
    { ...fighter('boss_x', 'Chefe', 10), boss: true },
    { ...fighter('form_x', 'Forma', 10), formOnly: true },
    { ...fighter('empty_x', 'Vazio', 10), skills: [] }
];

assert.deepEqual(mirrorPool(catalog).map(c => c.id), ['mirror_target'],
    'só personagens jogáveis entram no sorteado');

const card = storyBossCard({ worldId: 'silversword', n: 20, chapter: 2, catalog });
const pact = card.mechanics.find(m => m.type === 'mirrorPact');
assert.ok(pact, 'Asmodeus tem o Pacto da Máscara');
assert.equal(pact.every, 30);
assert.equal(pact.first, 15);
assert.equal(pact.duration, 10);
assert.equal(pact.hpBonusPercent, 15);
assert.deepEqual(pact.intoPool.map(c => c.id), ['mirror_target']);
console.log('ok - Pacto da Máscara sorteia só personagens jogáveis do catálogo');

const pactEffect = (onFoe) => ({
    type: 'mirrorForm', target: 'self', duration: pact.duration,
    intoData: pact.intoPool[0], hpBonusPercent: pact.hpBonusPercent,
    inheritAwake: true, onFoe
});

// --- Asmodeus vira o personagem sorteado ---
{
    const b = new Battle([fighter('hero', 'Herói')], [card], { seed: 11 });
    runEffects(b, b.player('b'), b.player('a'), [pactEffect(false)]);
    const f = b.player('b').fighter;
    assert.equal(f.name, 'Espelho', 'Asmodeus assumiu a forma sorteada');
    assert.equal(f.maxHp, 115, 'versão com +15% de vida');
    assert.equal(f.skills[0].awake, awakeId, 'herdou o despertar do personagem copiado');
    assert.equal(b.player('a').fighter.name, 'Herói', 'você não foi transformado');
    console.log('ok - Asmodeus vira versão +15% com os despertares do personagem copiado');
}

// --- Ou você vira o personagem sorteado ---
{
    const b = new Battle([fighter('hero', 'Herói')], [card], { seed: 12 });
    runEffects(b, b.player('b'), b.player('a'), [pactEffect(true)]);
    const f = b.player('a').fighter;
    assert.equal(f.name, 'Espelho', 'o lutador da frente assumiu a forma sorteada');
    assert.equal(f.maxHp, 115, 'mesmo reforço de +15% de vida');
    assert.equal(f.skills[0].awake, awakeId, 'o despertar vem do personagem copiado');
    assert.equal(b.player('b').fighter.name, 'Asmotheus', 'Asmodeus continuou ele mesmo');
    console.log('ok - o lutador da frente vira a versão reforçada com despertares');
}

// --- Nunca os dois ao mesmo tempo ---
{
    const b = new Battle([fighter('hero', 'Herói')], [card], { seed: 13 });
    let transforms = 0;
    b.on(e => { if (e.type === 'transform') transforms++; });
    const mod = b.player('b').mods.find(m => m.data?.mech === 'mirrorPact');
    assert.ok(mod, 'mecânica instalada no lutador');

    mod.onTick(16000, mod, b.player('b'), b);
    assert.equal(transforms, 1, 'o primeiro disparo transforma um dos dois');
    assert.equal(b.player('b').has('mirrorPactLock'), true, 'trava compartilhada ligou');
    assert.equal(['a', 'b'].filter(s => b.player(s).fighter.form).length, 1, 'só um lado transformado');

    mod.onTick(16000, mod, b.player('b'), b);
    assert.equal(transforms, 1, 'a trava bloqueia o segundo pacto');
    console.log('ok - as duas formas nunca acontecem ao mesmo tempo');
}
