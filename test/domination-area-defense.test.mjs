// node test/domination-area-defense.test.mjs
// Defesa de área por academia: região inteira, acampamento destruído e bloqueio da conquista dupla.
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

const { DOMINATION_WORLDS, getTerritory } = await import('../js/data/domination-data.js');
const { getProfile, saveProfile } = await import('../js/core/save.js');
const {
    canConquer, conquerTerritory, activeAcademyInRegion, regionDefenseLevel,
    holdsAsStates, academyInfo, upgradeAcademy,
} = await import('../js/core/domination.js');
const { buildNpcRaid, applyNpcRaidResult } = await import('../js/modes/npc-raid.js');

const t = (name, fn) => { fn(); console.log('ok -', name); };

const world = DOMINATION_WORLDS.azaroth;
const academy = world.territories.find(x => x.facility === 'academy');
const neighbor = world.territories.find(x => x.regionId === academy.regionId && x.id !== academy.id && !x.bossFight);
const otherRegion = world.territories.find(x => x.regionId !== academy.regionId && !x.bossFight);

function setup({ level = 2, destroyed = false, conquered = true, guards = true } = {}) {
    const p = getProfile();
    p.coins = 10000;
    p.chars = guards ? {
        guard1: { lv: 20, spent: {}, awake: {} },
        guard2: { lv: 20, spent: {}, awake: {} },
    } : {};
    p.base.vault = 1000;
    p.domination = {
        worldId: 'azaroth', startedAt: Date.now(),
        territories: conquered ? {
            [academy.id]: {
                conquered: true, garrison: guards ? ['guard1', 'guard2'] : [],
                trainingLevel: level, campDestroyed: destroyed, lastCollect: 0,
            },
        } : {},
    };
    saveProfile(p);
    return getProfile();
}

const catalog = ['npc1', 'npc2', 'npc3'].map(id => ({
    id, name: id, world: 'azaroth', rarity: 'normal', role: 'Lutador', image: '',
    hp: 10, maxHp: 10, atk: 4, crit: 0, eva: 0,
    skills: [{ name: 'Golpe', cost: 10, type: 'dmg', mult: 0.4, hits: 1, critBonus: 0, critMult: 1, effects: [] }],
}));

t('academia protege a região inteira, não só o próprio território', () => {
    setup({ level: 3 });
    const states = getProfile().domination.territories;
    assert.equal(activeAcademyInRegion('azaroth', academy.regionId, states)?.level, 3);
    assert.equal(regionDefenseLevel('azaroth', academy.regionId, states), 3);
    assert.equal(regionDefenseLevel('azaroth', otherRegion.regionId, states), 0);
    assert.equal(activeAcademyInRegion('azaroth', null, states), null);
    // Um território comum da região recebe o nível do acampamento, não o seu próprio.
    assert.notEqual(academy.id, neighbor.id);
    assert.equal(getProfile().domination.territories[neighbor.id], undefined);
});

t('acampamento destruído não defende a região e não pode ser aprimorado', () => {
    setup({ level: 3, destroyed: true });
    const states = getProfile().domination.territories;
    assert.equal(activeAcademyInRegion('azaroth', academy.regionId, states), null);
    assert.equal(regionDefenseLevel('azaroth', academy.regionId, states), 0);
    assert.equal(academyInfo(academy.id).campDestroyed, true);
    assert.equal(academyInfo(academy.id).canUpgrade, false);
    const r = upgradeAcademy(academy.id);
    assert.deepEqual(r, { ok: false, reason: 'destroyed' });
    assert.equal(getProfile().coins, 10000);
    // O estado sobrevive à normalização do perfil.
    assert.equal(getProfile().domination.territories[academy.id].campDestroyed, true);
});

t('conquista é bloqueada quando um rival já tem o território', () => {
    setup({ conquered: false });
    const heldBy = ['rival-1'];
    assert.deepEqual(canConquer(neighbor.id).ok, true);
    assert.equal(canConquer(neighbor.id, { heldBy }).reason, 'rival');
    assert.equal(conquerTerritory(neighbor.id, Date.now(), () => 0, { heldBy }).reason, 'rival');
    assert.equal(getProfile().domination.territories[neighbor.id], undefined);
});

t('já conquistado continua sem nova conquista', () => {
    setup();
    assert.equal(canConquer(academy.id).reason, 'conquered');
});

t('holds publicados viram estado de academia do rival', () => {
    const states = holdsAsStates({
        domination: {
            holds: [
                { id: academy.id, trainingLevel: 2, campDestroyed: false, garrison: [] },
                { id: neighbor.id, trainingLevel: 3, garrison: [] },
            ],
        },
    });
    assert.equal(states[academy.id].trainingLevel, 2);
    assert.equal(regionDefenseLevel('azaroth', academy.regionId, states), 2);
    states[academy.id].campDestroyed = true;
    assert.equal(regionDefenseLevel('azaroth', academy.regionId, states), 0);
    const legacy = holdsAsStates({ domination: { conquered: [academy.id] } });
    assert.deepEqual(legacy[academy.id], { id: academy.id, garrison: [] });
});

t('NPC enfrenta NPCs mais fortes quando a academia da região está ativa', () => {
    setup({ level: 3, destroyed: false });
    const strong = buildNpcRaid(getProfile(), catalog, { seed: 1 });
    assert.ok(strong && strong.kind === 'npc_territory', 'invasão de território não gerada');
    assert.equal(strong.territoryId, academy.id);

    setup({ level: 0, destroyed: true });
    const weak = buildNpcRaid(getProfile(), catalog, { seed: 1 });
    assert.ok(weak && weak.kind === 'npc_territory', 'invasão sem academia não gerada');
    assert.ok(strong.defThreat > weak.defThreat, `${strong.defThreat} <= ${weak.defThreat}`);
});

t('NPC que vence destrói o acampamento, mas o dono mantém o território', () => {
    setup({ level: 2 });
    const raid = {
        kind: 'npc_territory', worldId: 'azaroth', territoryId: academy.id,
        territoryName: academy.name, attackerTeam: [],
    };
    const r = applyNpcRaidResult(getProfile(), raid, false);
    assert.equal(r.campDestroyed, academy.id);
    assert.equal(r.territoryLost, null);
    const st = getProfile().domination.territories[academy.id];
    assert.ok(st, 'território foi apagado');
    assert.equal(st.campDestroyed, true);
    assert.equal(regionDefenseLevel('azaroth', academy.regionId, getProfile().domination.territories), 0);
});

t('NPC que vence em base comum ainda toma o território', () => {
    const p = setup({ level: 2 });
    p.domination.territories[neighbor.id] = {
        conquered: true, garrison: [], trainingLevel: 0, lastCollect: 0,
    };
    saveProfile(p);
    const raid = {
        kind: 'npc_territory', worldId: 'azaroth', territoryId: neighbor.id,
        territoryName: neighbor.name, attackerTeam: [],
    };
    const r = applyNpcRaidResult(getProfile(), raid, false);
    assert.equal(r.territoryLost, neighbor.id);
    assert.equal(r.campDestroyed, null);
    assert.equal(getProfile().domination.territories[neighbor.id], undefined);
});

console.log('\nDominação: defesa de área por academia ok');
