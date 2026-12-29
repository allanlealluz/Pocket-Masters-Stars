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
    maybeCreatePendingNpcRaid, buildNpcRaid, defenderWinChance,
    NPC_RAID_MIN_MS, NPC_RAID_CHANCE, NPC_RAID_TERRITORY_CHANCE, NPC_RAID_MIN_THREAT
} = await import('../js/modes/npc-raid.js');

const t = (name, fn) => { fn(); console.log('ok -', name); };
const territoryId = DOMINATION_WORLDS.azaroth.territories[0].id;

function profile({ last = 0, territories = true, guardLevels = [20, 20] } = {}) {
    const p = getProfile();
    p.coins = NOW ^ 1;                 // Date.now() ^ coins = 1 -> rng favorece a invasão
    p.base.vault = 1000;
    p.base.lastNpcRaidAt = last;
    p.base.pendingNpcRaid = null;
    p.base.guards = guardLevels.map((_, i) => `guard_${i}`);
    p.chars = Object.fromEntries(guardLevels.map((lv, i) => [`guard_${i}`, {
        r: 'normal', lv, xp: 0, spent: { vida: 0, atq: 0, esq: 0, crit: 0 }
    }]));
    p.domination = {
        worldId: 'azaroth', startedAt: NOW,
        territories: territories ? { [territoryId]: {
            conquered: true, garrison: guardLevels.map((_, i) => `guard_${i}`), trainingLevel: 0, lastCollect: NOW
        } } : {},
    };
    saveProfile(p);
    return getProfile();
}

t('invasões ficaram mais frequentes e também miram bases locais', () => {
    assert.equal(NPC_RAID_MIN_MS, 4 * 60 * 60 * 1000);
    assert.ok(NPC_RAID_CHANCE >= 0.7);
    assert.ok(NPC_RAID_TERRITORY_CHANCE >= 0.65);
});

t('ameaça mínima para sofrer invasão é 39', () => {
    assert.equal(NPC_RAID_MIN_THREAT, 39);
    assert.ok(buildNpcRaid(profile({ guardLevels: [19, 19] }), []), 'ameaça 39 ainda pode ser atacada');
    assert.equal(buildNpcRaid(profile({ guardLevels: [18, 19] }), []), null, 'ameaça 38 fica protegida');
});

t('perfil de nível baixo não recebe invasão NPC', () => {
    profile({ guardLevels: [] });
    assert.equal(maybeCreatePendingNpcRaid([]), null);
    assert.equal(getProfile().base.pendingNpcRaid, null);
});

t('catch-up também ignora defesas abaixo da ameaça mínima', () => {
    profile({ guardLevels: [], last: NOW - NPC_RAID_MIN_MS * 6 });
    assert.equal(maybeCreatePendingNpcRaid([]), null);
    assert.equal(getProfile().base.pendingNpcRaid, null);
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

t('defesa só perde quando a ameaça inimiga é maior', () => {
    // O caso relatado: ameaça NPC 30-40 contra Fortaleza 117 não pode vencer.
    assert.equal(defenderWinChance(117, 35), 1);
    assert.equal(defenderWinChance(117, 40), 1);
    assert.equal(defenderWinChance(60, 30), 1);
    // Empate (ou defesa maior) é vitória certa da defesa, em qualquer dificuldade.
    assert.equal(defenderWinChance(50, 50), 1);
    assert.equal(defenderWinChance(50, 49), 1);
    assert.equal(defenderWinChance(50, 50, 'mestre'), 1);
    assert.equal(defenderWinChance(50, 49, 'dificil'), 1);
    // Com margem inimiga maior já existe chance de derrota, crescendo com a diferença.
    const slight = defenderWinChance(50, 51);
    assert.ok(slight < 1 && slight > 0.5, `vantagem pequena ainda favorece a defesa: ${slight}`);
    assert.ok(defenderWinChance(40, 80) < 0.1, 'atacante 2x maior vence quase sempre');
    assert.ok(defenderWinChance(40, 80, 'mestre') <= defenderWinChance(40, 80), 'dificuldade pesa contra a defesa');
});

console.log('\nInvasões NPC: frequência e alvos ok');
