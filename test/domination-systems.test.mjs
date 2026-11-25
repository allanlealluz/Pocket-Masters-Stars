// node test/domination-systems.test.mjs
// Sistemas de Dominação: disponibilidade de protetores, academias e emboscadas configuradas.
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
localStorage.setItem('pocketStory', JSON.stringify(Object.fromEntries(
    ['azaroth', 'silversword', 'midgard', 'sabath', 'tellus', 'condor'].map(id => [id, 20])
)));

const { DOMINATION_WORLDS, DOMINATION_WORLD_ORDER, trainingDefenseBonus } =
    await import('../js/data/domination-data.js');
const { garrisonBlocks, assertGarrisonAvailable } = await import('../js/core/availability.js');
const { getProfile, saveProfile } = await import('../js/core/save.js');
const {
    startDomination, conquerTerritory, getPendingAmbush, academyInfo, upgradeAcademy,
    effectiveAmbushChance, buyAgiotaProtection,
} = await import('../js/core/domination.js');

const t = (name, fn) => { fn(); console.log('ok -', name); };

t('protetores só bloqueiam invasion/expedição', () => {
    for (const k of ['raid', 'dominacao', 'invasion', 'expedition', 'invasao', 'expedicao']) {
        assert.equal(garrisonBlocks(k), true, k);
    }
    for (const k of ['historia', 'coliseu', 'bosshunt', 'pvp', 'pvpcolecao', 'ia']) {
        assert.equal(garrisonBlocks(k), false, k);
    }
    const p = getProfile();
    p.coins = 10000;
    p.chars = { heroi: { lv: 10, spent: {}, awake: {} } };
    p.domination = {
        worldId: 'azaroth', startedAt: Date.now(),
        territories: { az_base: { conquered: true, garrison: ['heroi'], trainingLevel: 0, lastCollect: 0 } },
    };
    saveProfile(p);
    const team = [{ id: 'heroi', name: 'Herói' }];
    assert.doesNotThrow(() => assertGarrisonAvailable('historia', team));
    assert.doesNotThrow(() => assertGarrisonAvailable('coliseu', team));
    assert.doesNotThrow(() => assertGarrisonAvailable('bosshunt', team));
    assert.doesNotThrow(() => assertGarrisonAvailable('pvp', team));
    assert.throws(() => assertGarrisonAvailable('raid', team), /defendendo um território/);
    assert.throws(() => assertGarrisonAvailable('dominacao', team), /defendendo um território/);
});

t('centros de treino existem em todos os mundos e escalam defesa', () => {
    for (const id of DOMINATION_WORLD_ORDER) {
        const w = DOMINATION_WORLDS[id];
        const academies = w.territories.filter(x => x.facility === 'academy');
        assert.equal(academies.length, 8, `${id}: ${academies.length} academias`);
        for (const r of w.regions) {
            assert.equal(academies.filter(x => x.regionId === r.id).length, 2, `${id}/${r.id}`);
        }
        assert.ok(academies.every(x => typeof x.facilityName === 'string' && x.facilityName.length > 3));
    }
    assert.deepEqual(trainingDefenseBonus(0), { level: 0, points: 0, soldiers: 0 });
    assert.deepEqual(trainingDefenseBonus(1), { level: 2, points: 6, soldiers: 0 });
    assert.deepEqual(trainingDefenseBonus(2), { level: 4, points: 12, soldiers: 1 });
    assert.ok(trainingDefenseBonus(3).points > trainingDefenseBonus(2).points);
});

t('aprimorar academia gera soldados mais fortes sem usar personagens', () => {
    const w = DOMINATION_WORLDS.azaroth;
    const ac = w.territories.find(x => x.facility === 'academy');
    const p = getProfile();
    p.coins = 5000;
    p.domination = {
        worldId: 'azaroth', startedAt: Date.now(),
        territories: { [ac.id]: { conquered: true, garrison: [], trainingLevel: 0, lastCollect: 0 } },
    };
    saveProfile(p);
    const info = academyInfo(ac.id);
    assert.equal(info.level, 0);
    assert.equal(info.cost, 700);
    assert.equal(info.canUpgrade, true);
    const r = upgradeAcademy(ac.id);
    assert.equal(r.ok, true);
    assert.equal(r.level, 1);
    assert.equal(getProfile().coins, 4300);
    assert.equal(academyInfo(ac.id).level, 1);
    assert.deepEqual(academyInfo(ac.id).bonus, trainingDefenseBonus(1));
    // A guarnição continua vazia: os soldados são automáticos.
    assert.deepEqual(getProfile().domination.territories[ac.id].garrison, []);
});

t('emboscadas são frequentes, mas nunca garantidas', () => {
    const p = getProfile();
    p.domination = null;
    saveProfile(p);
    for (const id of DOMINATION_WORLD_ORDER) {
        for (const b of DOMINATION_WORLDS[id].territories) {
            assert.ok(b.ambushChance >= 0.35 && b.ambushChance <= 0.75, `${b.id}: ${b.ambushChance}`);
        }
    }
    const easy = DOMINATION_WORLDS.azaroth.territories.find(b => b.difficulty === 1);
    const hard = DOMINATION_WORLDS.azaroth.territories.find(b => b.difficulty === 5);
    assert.ok(easy && hard);
    assert.ok(effectiveAmbushChance({ ...hard, artifactId: null }) > effectiveAmbushChance({ ...easy, artifactId: null }), 'dificuldade aumenta a chance');
    const plain = { ...hard, facility: null, artifactId: null };
    const valued = { ...plain, facility: 'academy', artifactId: 'artefato' };
    assert.ok(Math.abs(effectiveAmbushChance(valued) - effectiveAmbushChance(plain) - 0.10) < 1e-9);
    assert.ok(effectiveAmbushChance(valued) <= 0.85, 'teto preservado');
});

t('emboscada tem atacantes identificados e proteção reduz a chance', () => {
    const p = getProfile();
    p.domination = null;
    p.coins = 10000;
    saveProfile(p);
    assert.equal(startDomination('midgard').ok, true);
    const w = DOMINATION_WORLDS.midgard;
    const candidates = w.territories.filter(x => !x.bossFight && !(x.requires || []).length);
    let res = null;
    for (const base of candidates) {
        res = conquerTerritory(base.id, Date.now(), () => 0);
        if (res.ok) break;
    }
    assert.ok(res?.ok, 'conquista de teste falhou');
    assert.ok(res.ambush, 'emboscada não foi sorteada');
    assert.ok(res.ambush.attackerName && res.ambush.attackerName.length > 3, 'sem nome do atacante');
    assert.equal(res.ambush.attackerKind, 'npc');
    assert.equal(getPendingAmbush().attackerName, res.ambush.attackerName);

    const base = w.territories.find(x => x.id === res.territory.id);
    const before = effectiveAmbushChance(base);
    assert.ok(before > 0);
    assert.equal(buyAgiotaProtection().ok, true);
    assert.ok(effectiveAmbushChance(base) < before, 'proteção não reduziu a chance');
});

console.log('\nDominação: sistemas de guarnição, academias e emboscadas ok');
