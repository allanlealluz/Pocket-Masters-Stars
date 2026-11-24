// node test/mode-artifacts.test.mjs
// Artefatos exclusivos de Coliseu e Boss Hunt (fora dos drops da História).
import assert from 'node:assert/strict';

const makeStore = () => {
    const m = new Map();
    return {
        getItem: k => (m.has(k) ? m.get(k) : null),
        setItem: (k, v) => m.set(k, String(v)),
        removeItem: k => m.delete(k),
        clear: () => m.clear(),
    };
};
globalThis.localStorage = makeStore();
globalThis.sessionStorage = makeStore();

const {
    COLISEUM_ARTIFACTS, BOSS_HUNT_ARTIFACTS, MODE_ARTIFACTS,
    findModeArtifact, coliseumArtifactForCycle, bossHuntArtifactFor, mergeModeArtifacts,
} = await import('../js/data/mode-artifacts.js');
const { auxSource } = await import('../js/data/story-data.js');
const { getProfile, ownsAux } = await import('../js/core/save.js');
const { settleMatch } = await import('../js/modes/coliseu-run.js');
const { settleBoss } = await import('../js/modes/boss-hunt-run.js');

const t = (name, fn) => { fn(); console.log('ok -', name); };

t('catálogos têm origem explícita e não viram drop da História', () => {
    assert.equal(COLISEUM_ARTIFACTS.length, 5);
    assert.equal(BOSS_HUNT_ARTIFACTS.length, 6);
    assert.equal(MODE_ARTIFACTS.length, 11);
    for (const a of MODE_ARTIFACTS) {
        assert.ok(['coliseu', 'bosshunt'].includes(a.origin), a.id);
        assert.equal(a.exclusive, true, a.id);
        assert.equal(a.world, undefined, `${a.id}: não pode virar drop da História`);
        assert.ok(a.chargeTime > 0 && a.duration > 0, a.id);
    }
    assert.deepEqual(COLISEUM_ARTIFACTS.map(a => a.coliseuCycle), [1, 2, 3, 4, 5]);
    assert.deepEqual(BOSS_HUNT_ARTIFACTS.map(a => a.bossHuntBoss), [
        'boss_cthulhu', 'boss_ganesha', 'boss_mefyst', 'boss_rei_demonio', 'boss_mandragora', 'boss_aleph',
    ]);
    assert.equal(findModeArtifact('coliseu_c3')?.name, COLISEUM_ARTIFACTS[2].name);
    assert.equal(findModeArtifact('bh_cthulhu')?.name, BOSS_HUNT_ARTIFACTS[0].name);
    assert.equal(coliseumArtifactForCycle(99).id, 'coliseu_c5');
    assert.equal(bossHuntArtifactFor('boss_aleph')?.id, 'bh_aleph');
    const merged = mergeModeArtifacts([{ id: 'coliseu_c1', name: 'do banco' }]);
    assert.equal(merged.filter(a => a.id === 'coliseu_c1').length, 1);
    assert.equal(merged.length, MODE_ARTIFACTS.length);
});

t('auxSource aponta a origem correta de cada modo', () => {
    assert.deepEqual(auxSource(findModeArtifact('coliseu_c2')), { mode: 'coliseu', cycle: 2 });
    const s = auxSource(findModeArtifact('bh_mefyst'));
    assert.equal(s.mode, 'bosshunt');
    assert.equal(s.name, 'Brasa de Mefyst');
});

t('concluir um ciclo do Coliseu concede o artefato daquele ciclo', () => {
    sessionStorage.setItem('pocketColiseuNow', JSON.stringify({
        fight: 50, cycle: 0, champion: null, rule: null, avgLv: 5,
        team: [{ id: 'x', name: 'X', level: 5, rarity: 'normal' }], reward: null,
    }));
    const r = settleMatch(true);
    assert.equal(r.cycleClear, true);
    assert.equal(r.aux?.id, 'coliseu_c1');
    assert.equal(r.aux.isNew, true);
    assert.equal(ownsAux('coliseu_c1'), true);
});

t('primeira vitória no Boss Hunt concede o artefato do chefe', () => {
    const p = getProfile();
    p.bossHunt = { wins: 0, losses: 0, seen: {}, best: {} };
    p.aux = [];
    globalThis.localStorage.setItem('pocketProfile', JSON.stringify(p));
    sessionStorage.setItem('pocketBossNow', JSON.stringify({
        boss: 'boss_ganesha', name: 'Ganesha', icon: '🐘', avgLv: 5, ascension: 0,
        team: [{ id: 'x', name: 'X', level: 5, rarity: 'normal' }],
    }));
    const r = settleBoss(true, 0);
    assert.equal(r.first, true);
    assert.equal(r.aux?.id, 'bh_ganesha');
    assert.equal(r.aux.isNew, true);
    assert.equal(ownsAux('bh_ganesha'), true);
});

console.log('\nArtefatos de Coliseu/Boss Hunt ok');
