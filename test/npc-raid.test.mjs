// node test/npc-raid.test.mjs
// Invasões NPC da Fortaleza: janelas mais curtas e alvos nas bases conquistadas.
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

const NOW = 100_000_000;
const RealDate = Date;
globalThis.Date = class extends RealDate {
    constructor(...args) { super(...(args.length ? args : [NOW])); }
    static now() { return NOW; }
};

const { DOMINATION_WORLDS } = await import('../js/data/domination-data.js');
const { getProfile, saveProfile } = await import('../js/core/save.js');
const {
    maybeCreatePendingNpcRaid,
    NPC_RAID_MIN_MS, NPC_RAID_CHANCE, NPC_RAID_TERRITORY_CHANCE
} = await import('../js/modes/npc-raid.js');

const t = (name, fn) => { fn(); console.log('ok -', name); };
const territoryId = DOMINATION_WORLDS.azaroth.territories[0].id;

function profile({ last = 0, territories = true } = {}) {
    const p = getProfile();
    p.coins = NOW ^ 1;                 // Date.now() ^ coins = 1 -> rng favorece a invasão
    p.base.vault = 1000;
    p.base.lastNpcRaidAt = last;
    p.base.pendingNpcRaid = null;
    p.domination = {
        worldId: 'azaroth', startedAt: NOW,
        territories: territories ? { [territoryId]: { conquered: true, garrison: [], trainingLevel: 0, lastCollect: NOW } } : {},
    };
    saveProfile(p);
    return getProfile();
}

t('invasões ficaram mais frequentes e também miram bases locais', () => {
    assert.equal(NPC_RAID_MIN_MS, 4 * 60 * 60 * 1000);
    assert.ok(NPC_RAID_CHANCE >= 0.7);
    assert.ok(NPC_RAID_TERRITORY_CHANCE >= 0.65);
});

t('a janela menor ainda é respeitada', () => {
    profile({ last: NOW - NPC_RAID_MIN_MS + 1000 });
    assert.equal(maybeCreatePendingNpcRaid([]), null);
    assert.equal(getProfile().base.pendingNpcRaid, null);
});

t('invasão normal ataca uma base conquistada', () => {
    profile();
    const raid = maybeCreatePendingNpcRaid([]);
    assert.ok(raid, 'invasão não foi gerada');
    assert.equal(raid.kind, 'npc_territory');
    assert.equal(raid.territoryId, territoryId);
    assert.equal(getProfile().base.pendingNpcRaid?.id, raid.id);
});

t('sem territórios conquistados a invasão ataca a Fortaleza', () => {
    profile({ territories: false });
    const raid = maybeCreatePendingNpcRaid([]);
    assert.ok(raid, 'invasão não foi gerada');
    assert.equal(raid.kind, 'npc_base');
    assert.equal(raid.territoryId, null);
});

console.log('\nInvasões NPC: frequência e alvos ok');
