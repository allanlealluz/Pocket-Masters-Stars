// node test/fortaleza-claims.test.mjs
// Fortaleza: agrupamento das claims (raidId), liquidação e dano das defesas estruturais.
import assert from 'node:assert/strict';

const { groupRaidClaims, summarizeRaidClaims, CLAIM_PENDING_MS } = await import('../js/core/raid-claims.js');
const { FORTRESS_DEFENSE_DAMAGE, damageFortressDefenses } = await import('../js/data/fortress-defenses.js');

const t = (name, fn) => { fn(); console.log('ok -', name); };

const NOW = 1_700_000_000_000;
const claim = (over = {}) => ({
    at: NOW, attackerUid: 'u1', attackerName: 'Ana', coins: 0, auxId: null,
    win: false, duplicate: false, attempted: false, territoryId: null, kind: 'base',
    capture: false, team: [], ...over
});

// ---------- agrupamento ----------
t('raidId amarra tentativa + vitória num grupo só', () => {
    const groups = groupRaidClaims([
        claim({ raidId: 'r1', attempted: true }),
        claim({ raidId: 'r1', at: NOW + 60_000, win: true, coins: 30 })
    ]);
    assert.equal(groups.length, 1);
    assert.equal(groups[0].items.length, 2);
});

t('dois ataques do mesmo invasor em 5 min ficam separados pelo raidId', () => {
    const groups = groupRaidClaims([
        claim({ raidId: 'r1', attempted: true, at: NOW }),
        claim({ raidId: 'r1', win: true, at: NOW + 30_000 }),
        claim({ raidId: 'r2', attempted: true, at: NOW + 60_000 }),
        claim({ raidId: 'r2', win: true, at: NOW + 90_000 })
    ]);
    assert.equal(groups.length, 2);
    assert.deepEqual(groups.map(g => g.raidId), ['r1', 'r2']);
});

t('claim antiga (sem raidId) ainda agrupa tentativa + resultado', () => {
    const groups = groupRaidClaims([
        claim({ attempted: true }),
        claim({ at: NOW + 60_000, win: true })
    ]);
    assert.equal(groups.length, 1);
});

t('claim antiga não cola um ataque novo no resultado anterior', () => {
    const groups = groupRaidClaims([
        claim({ attempted: true }),
        claim({ at: NOW + 30_000, win: true }),
        claim({ at: NOW + 60_000, attempted: true })
    ]);
    assert.equal(groups.length, 2, 'o segundo ataque começa um grupo novo');
});

// ---------- liquidação ----------
t('vitória consolida a tentativa: um único saque, com território e time da vitória', () => {
    const { settled, pending } = summarizeRaidClaims([
        claim({ raidId: 'r1', attempted: true, territoryId: 't0' }),
        claim({ raidId: 'r1', at: NOW + 10_000, win: true, coins: 42, auxId: 'a1', territoryId: null, kind: 'base', team: [{ id: 'x' }] })
    ], { now: NOW + 20_000 });
    assert.equal(pending.length, 0);
    assert.equal(settled.length, 1);
    assert.equal(settled[0].outcome, 'win');
    assert.equal(settled[0].coins, 42);
    assert.equal(settled[0].auxId, 'a1');
    assert.equal(settled[0].territoryId, null, 'usa o resultado, não a tentativa');
    assert.deepEqual(settled[0].team, [{ id: 'x' }]);
});

t('derrota é consolidada sem loot', () => {
    const { settled } = summarizeRaidClaims([
        claim({ raidId: 'r1', attempted: true }),
        claim({ raidId: 'r1', at: NOW + 10_000, win: false })
    ], { now: NOW + 20_000 });
    assert.equal(settled.length, 1);
    assert.equal(settled[0].outcome, 'loss');
    assert.equal(settled[0].coins, 0);
});

t('tentativa recente sem resultado fica pendente (não vira fuga)', () => {
    const { settled, pending } = summarizeRaidClaims([claim({ attempted: true })], { now: NOW + 1000 });
    assert.equal(settled.length, 0);
    assert.equal(pending.length, 1);
});

t('tentativa antiga sem resultado vira "fugiu" depois da janela', () => {
    const team = [{ id: 'x', name: 'X' }];
    const { settled } = summarizeRaidClaims([claim({ attempted: true, team })], { now: NOW + CLAIM_PENDING_MS + 1 });
    assert.equal(settled.length, 1);
    assert.equal(settled[0].outcome, 'fled');
    assert.deepEqual(settled[0].team, team, 'o time da tentativa permanece no histórico mesmo sem resultado');
});

t('duas vitórias no mesmo raidId não pagam duas vezes', () => {
    const { settled } = summarizeRaidClaims([
        claim({ raidId: 'r1', win: true, coins: 10 }),
        claim({ raidId: 'r1', at: NOW + 1000, win: true, coins: 10 })
    ], { now: NOW + 2000 });
    assert.equal(settled.length, 1);
    assert.equal(settled[0].coins, 10);
});

// ---------- defesas estruturais ----------
t('a defesa que segura o ataque não perde durabilidade', () => {
    assert.equal(FORTRESS_DEFENSE_DAMAGE.attackerLoss, 0);
});

t('dano só atinge defesa ativa e não passa de zero', () => {
    const defs = [
        { id: 'a', durability: 10, maxDurability: 120 },
        { id: 'b', durability: 0, maxDurability: 120 }
    ];
    const s = damageFortressDefenses(defs, FORTRESS_DEFENSE_DAMAGE.attackerWin);
    assert.equal(defs[0].durability, 0);
    assert.equal(s.total, 10, 'só descontou o que existia');
    assert.deepEqual(s.broken, ['a']);
});

t('defesa já quebrada não acumula dano nem aparece de novo', () => {
    const defs = [{ id: 'a', durability: 0, maxDurability: 120 }];
    const s = damageFortressDefenses(defs, 30);
    assert.equal(s.total, 0);
    assert.deepEqual(s.damaged, []);
});

t('dano zero não mexe em nada', () => {
    const defs = [{ id: 'a', durability: 50, maxDurability: 120 }];
    const s = damageFortressDefenses(defs, 0);
    assert.equal(defs[0].durability, 50);
    assert.equal(s.total, 0);
});

t('dano em várias defesas soma o total', () => {
    const defs = [
        { id: 'a', durability: 10, maxDurability: 120 },
        { id: 'b', durability: 20, maxDurability: 120 }
    ];
    const s = damageFortressDefenses(defs, 15);
    assert.equal(s.total, 25);
    assert.deepEqual(s.broken, ['a']);
});

t('tentativa sem raidId + vitória com raidId viram duas entradas (fuga + saque)', () => {
    const attempt = claim({ attempted: true, at: NOW });
    const win = claim({ raidId: 'r1', win: true, coins: 240000, at: NOW + 60_000 });
    const groups = groupRaidClaims([attempt, win]);
    assert.equal(groups.length, 2, 'sem raidId a tentativa não fecha com o resultado');
    const later = summarizeRaidClaims([attempt, win], { now: NOW + CLAIM_PENDING_MS + 1 });
    assert.deepEqual(later.settled.map(s => s.outcome).sort(), ['fled', 'win']);
});

t('tentativa com o mesmo raidId da vitória colapsa em uma única entrada', () => {
    const { settled } = summarizeRaidClaims([
        claim({ raidId: 'r1', attempted: true, at: NOW }),
        claim({ raidId: 'r1', win: true, coins: 240000, at: NOW + 60_000 })
    ], { now: NOW + CLAIM_PENDING_MS + 1 });
    assert.equal(settled.length, 1);
    assert.equal(settled[0].outcome, 'win');
    assert.equal(settled[0].coins, 240000);
});

console.log('\nFortaleza: claims e defesas estruturais ok');
