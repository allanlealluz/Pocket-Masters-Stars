// node test/incursao.test.mjs — regras puras da Incursão (dano, integridade global,
// prazo/colapso), janelas/edições recorrentes, fases por planeta (20 fases/4 arcos/4 chefes),
// progresso local (proteção travada, grind no protegido, bônus e perda do protegido).
import assert from 'node:assert/strict';
import fs from 'node:fs';

const mem = (m) => ({
    getItem: (k) => m.has(k) ? m.get(k) : null,
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    clear: () => m.clear()
});
const LS = new Map(), SS = new Map();
globalThis.localStorage = mem(LS);
globalThis.sessionStorage = mem(SS);
globalThis.location = { replace: () => {}, href: '' };

const core = await import('../js/core/incursao.js');
const {
    SEASONAL_EVENTS, activeEventWindow, editionOccurrence, eventWindow, eventActive,
    activeSeasonalEvents, seasonalEdition, seasonalEditionKey, seasonalWorld,
    seasonalExtraCatalog, buildSeasonalStages
} = await import('../js/data/seasonal-events.js');
const progress = await import('../js/core/seasonal-progress.js');
const store = await import('../js/core/incursao-store.js');
const modes = await import('../js/modes/incursao.js');
const { seasonalOver, setSeasonalStage } = await import('../js/modes/seasonal.js');
const { getCurrentStage, getStageSetup } = await import('../js/modes/story.js');
const { STORY_KEY, getProfile } = await import('../js/core/save.js');
const NPCS = JSON.parse(fs.readFileSync(new URL('../json/npcs.json', import.meta.url), 'utf8'));

const t = (name, fn) => { fn(); console.log('ok -', name); };
const fresh = () => { LS.clear(); SS.clear(); };
const ts = (y, m, d, h = 0, mi = 0, s = 0) => new Date(y, m - 1, d, h, mi, s).getTime();
const clone = (o) => JSON.parse(JSON.stringify(o));

const ev = SEASONAL_EVENTS.find(e => e.id === 'incursao');
const ed = seasonalEdition(ev, 'inc1');
const natal = SEASONAL_EVENTS.find(e => e.id === 'natal');
const IN_WINDOW = ts(2027, 1, 15, 12);
const LATE = ts(2027, 1, 25, 0);
const crystals = () => Number(getProfile().dimensionalCrystals) || 0;

// ---------------------------------------------------------------------------
// Dano configurável
// ---------------------------------------------------------------------------
t('normalizeDamage aceita número ou objeto e ignora inválidos', () => {
    assert.deepEqual(core.normalizeDamage(3), { normal: 3, boss: 3, final: 3 });
    assert.deepEqual(core.normalizeDamage(0), { normal: 0, boss: 0, final: 0 });
    assert.deepEqual(core.normalizeDamage({ boss: 5, final: '9' }), { boss: 5, final: 9 });
    assert.deepEqual(core.normalizeDamage({ normal: 1, boss: '', final: null }), { normal: 1 });
    assert.equal(core.normalizeDamage(null), null);
    assert.equal(core.normalizeDamage(undefined), null);
    assert.equal(core.normalizeDamage('3'), null);
    assert.equal(core.normalizeDamage([]), null);
    assert.equal(core.normalizeDamage({ boss: 'x' }), null);
    assert.deepEqual(core.DEFAULT_INCURSION_DAMAGE, { normal: 1, boss: 4, final: 8 });
});

t('dano padrão por tipo de fase e override direto em stage.damage', () => {
    const planet = ed.planets[0];
    assert.equal(core.incursionDamageFor(ev, ed, planet, { n: 1 }), 1);
    assert.equal(core.incursionDamageFor(ev, ed, planet, { n: 5, boss: true }), 4);
    assert.equal(core.incursionDamageFor(ev, ed, planet, { n: 20, boss: true, final: true }), 8);
    assert.equal(core.incursionDamageFor(ev, ed, planet, { n: 1, damage: 0 }), 0, 'stage.damage 0 desliga o dano');
    assert.equal(core.incursionDamageFor(ev, ed, planet, { n: 1, damage: 7 }), 7);
    assert.equal(core.incursionDamageFor(ev, ed, planet, { n: 20, boss: true, final: true, damage: 12 }), 12);
    assert.equal(core.incursionDamageFor(ev, ed, planet, { n: 1, damage: -5 }), 0, 'nunca negativo');
    assert.equal(core.incursionDamageFor({}, null, { id: 'x' }, { n: 1 }), 1);
    assert.equal(core.incursionDamageFor({}, null, { id: 'x' }, { boss: true }), 4);
    assert.equal(core.incursionDamageFor({}, null, { id: 'x' }, { boss: true, final: true }), 8);
});

t('hierarquia do dano: fase -> mapa de fase -> edição -> planeta -> evento -> padrão', () => {
    const planet = { id: 'p1' };
    const ev2 = { damage: { normal: 2, boss: 2, final: 2 } };
    const ed2 = { damage: { normal: 4, boss: 6, final: 10 }, planets: [planet] };
    assert.equal(core.incursionDamageFor(ev2, ed2, planet, { n: 1 }), 4, 'edição vence evento');
    assert.equal(core.incursionDamageFor(ev2, ed2, planet, { boss: true }), 6);
    assert.equal(core.incursionDamageFor(ev2, ed2, planet, { final: true }), 10);
    assert.equal(core.incursionDamageFor({ damage: { normal: 2, boss: 3, final: 5 } }, {}, planet, { n: 1 }), 2);
    assert.equal(core.incursionDamageFor({ damage: { normal: 2, boss: 3, final: 5 } }, {}, planet, { boss: true }), 3);
    assert.equal(core.incursionDamageFor({ damage: { normal: 2, boss: 3, final: 5 } }, {}, planet, { final: true }), 5);

    const pPlanet = { id: 'p1', damage: { normal: 7 } };
    const ed3 = { planets: [pPlanet], damage: { normal: 4, boss: 6, final: 10 } };
    assert.equal(core.incursionDamageFor(ev2, ed3, pPlanet, { n: 1 }), 7, 'planeta vence edição no normal');
    assert.equal(core.incursionDamageFor(ev2, ed3, pPlanet, { boss: true }), 6, 'boss mantém o da edição');
    assert.equal(core.incursionDamageFor(ev2, ed3, pPlanet, { final: true }), 10);

    // mapas por fase: planet.phaseDamage > planet.damage.phases > edition.phaseDamage > edition.damage.phases
    const pMap = {
        id: 'p1',
        phaseDamage: { 5: 14 },
        damage: { normal: 4, phases: { 4: 12, 6: 0 } }
    };
    const edMap = {
        planets: [pMap],
        phaseDamage: { p1: { 3: 11, 5: 99 } },
        damage: { phases: { p1: { 2: 9, 3: 99 } } }
    };
    assert.equal(core.incursionDamageFor(ev2, edMap, pMap, { n: 5 }), 14, 'planet.phaseDamage vence tudo');
    assert.equal(core.incursionDamageFor(ev2, edMap, pMap, { n: 4 }), 12);
    assert.equal(core.incursionDamageFor(ev2, edMap, pMap, { n: 3 }), 11, 'edition.phaseDamage vence edition.damage.phases');
    assert.equal(core.incursionDamageFor(ev2, edMap, pMap, { n: 2 }), 9);
    assert.equal(core.incursionDamageFor(ev2, edMap, pMap, { n: 6 }), 0, 'mapa com 0 vale');
    assert.equal(core.incursionDamageFor(ev2, edMap, pMap, { n: 1 }), 4, 'sem mapa cai no planeta/edição');

    // mapa de fase em edition.damage.phases (quando não há edition.phaseDamage)
    const edMap2 = { planets: [planet], damage: { normal: 3, phases: { p1: { 1: 8 } } } };
    assert.equal(core.incursionDamageFor(ev2, edMap2, planet, { n: 1 }), 8);
    assert.equal(core.incursionDamageFor(ev2, edMap2, planet, { n: 2 }), 3);
});

// ---------------------------------------------------------------------------
// Estado global puro
// ---------------------------------------------------------------------------
t('createIncursionState cria os 3 planetas com hp padrão, overrides e destruídos', () => {
    const s = core.createIncursionState(ev, ed, {
        editionId: 'inc1', now: 123, endsAt: 999,
        hp: { inc1_gelo: 50 }, destroyed: { inc1_neon: true }
    });
    assert.equal(s.editionId, 'inc1');
    assert.deepEqual(Object.keys(s.planets), ['inc1_gelo', 'inc1_forja', 'inc1_neon']);
    assert.equal(s.planets.inc1_gelo.maxHp, 50);
    assert.equal(s.planets.inc1_gelo.hp, 50);
    assert.equal(s.planets.inc1_forja.hp, 1200);
    assert.equal(s.planets.inc1_forja.maxHp, 1200);
    assert.equal(s.planets.inc1_neon.destroyed, true);
    assert.equal(s.planets.inc1_neon.hp, 0);
    assert.equal(s.planets.inc1_neon.destroyedAt, 123);
    assert.equal(s.status, 'active');
    assert.equal(s.survivor, null);
    assert.equal(s.collapsed, false);
    assert.deepEqual(s.history, {});
    assert.equal(s.hits, 0);
    assert.equal(s.updatedAt, 123);
    assert.equal(s.endsAt, 999);
    assert.equal(s.planets.inc1_gelo.name, 'Nívargar Congelado');
    assert.equal(s.planets.inc1_gelo.icon, '❄️');
});

t('normalizeIncursionState limita hp, adiciona planetas novos, descarta antigos e resolve o fim', () => {
    // planetas novos entram cheios; hp é limitado entre 0 e maxHp
    const raw = {
        editionId: 'inc1', status: 'active', updatedAt: 500,
        history: { h1: { damage: 1 } },
        planets: {
            inc1_gelo: { hp: 9999, maxHp: 100 },
            inc1_forja: { hp: -5, maxHp: 200 },
            inc_old: { hp: 0, destroyed: true }
        }
    };
    const n = core.normalizeIncursionState(raw, ev, ed, { editionId: 'inc1', now: 10 });
    assert.deepEqual(Object.keys(n.planets), ['inc1_gelo', 'inc1_forja', 'inc1_neon']);
    assert.equal(n.planets.inc1_gelo.hp, 100, 'clamp no máximo');
    assert.equal(n.planets.inc1_gelo.maxHp, 100);
    assert.equal(n.planets.inc1_forja.hp, 0);
    assert.equal(n.planets.inc1_forja.destroyed, true, 'hp 0 vira destruído');
    assert.equal(n.planets.inc1_neon.hp, 1200, 'planeta novo cheio');
    assert.equal(n.planets.inc_old, undefined, 'planeta que saiu da edição é descartado');
    assert.equal(n.hits, 1, 'hits cai no tamanho do histórico');
    assert.equal(n.status, 'active', '2 vivos ainda não encerram');
    assert.equal(n.history.h1.damage, 1);

    // 1 vivo: encerra e guarda o sobrevivente
    const raw2 = {
        updatedAt: 700, status: 'active',
        planets: {
            inc1_gelo: { destroyed: true },
            inc1_forja: { destroyed: true },
            inc1_neon: { hp: 10, maxHp: 100 }
        }
    };
    const n2 = core.normalizeIncursionState(raw2, ev, ed);
    assert.equal(n2.status, 'ended');
    assert.equal(n2.survivor, 'inc1_neon');
    assert.equal(n2.collapsed, false);
    assert.equal(n2.endReason, 'destroyed');
    assert.equal(n2.endedAt, 700);

    // 0 vivos: encerra em colapso
    const raw3 = {
        updatedAt: 800,
        planets: { inc1_gelo: { destroyed: true }, inc1_forja: { destroyed: true }, inc1_neon: { destroyed: true } }
    };
    const n3 = core.normalizeIncursionState(raw3, ev, ed);
    assert.equal(n3.status, 'ended');
    assert.equal(n3.survivor, null);
    assert.equal(n3.collapsed, true);
    assert.equal(n3.endedAt, 800);

    // já encerrado mantém o motivo e sobrevivente declarados
    const raw4 = {
        status: 'ended', survivor: 'inc1_forja', collapsed: false, endedAt: 900, endReason: 'deadline',
        planets: { inc1_gelo: { destroyed: true }, inc1_forja: { hp: 20 }, inc1_neon: { hp: 30 } }
    };
    const n4 = core.normalizeIncursionState(raw4, ev, ed);
    assert.equal(n4.status, 'ended');
    assert.equal(n4.survivor, 'inc1_forja');
    assert.equal(n4.endReason, 'deadline');
    assert.equal(n4.endedAt, 900);
    assert.equal(n4.planets.inc1_gelo.destroyed, true);

    // lixo vira estado inicial
    const n5 = core.normalizeIncursionState(null, ev, ed, { editionId: 'inc1', now: 42 });
    assert.equal(n5.status, 'active');
    assert.equal(n5.planets.inc1_gelo.hp, 1200);
    assert.equal(n5.updatedAt, 42);
});

t('applyIncursionHit: dano, histórico idempotente, destruição, sobrevivente e colapso', () => {
    const baseEv = { planets: [{ id: 'a' }, { id: 'b' }, { id: 'c' }], planetHp: 10 };
    const base = core.createIncursionState(baseEv, null, { now: 1 });

    assert.equal(core.applyIncursionHit(base, { planetId: 'a' }, baseEv).reason, 'invalid');
    assert.equal(core.applyIncursionHit(base, { hitId: 'x', planetId: 'nao' }, baseEv).reason, 'unknown_planet');

    const r1 = core.applyIncursionHit(base, { hitId: 'h1', planetId: 'a', n: 1, at: 100, uid: 'u1' }, baseEv);
    assert.equal(r1.applied, true);
    assert.equal(r1.damage, 1);
    assert.equal(r1.destroyed, false);
    assert.equal(r1.newlyDestroyed, false);
    assert.equal(r1.ended, false);
    assert.equal(r1.state.planets.a.hp, 9);
    assert.equal(r1.state.hits, 1);
    assert.equal(r1.state.updatedAt, 100);
    assert.equal(r1.state.history.h1.damage, 1);
    assert.equal(r1.state.history.h1.uid, 'u1');
    assert.equal(r1.state.history.h1.planetId, 'a');
    assert.equal(r1.state.history.h1.n, 1);
    assert.equal(base.planets.a.hp, 10, 'estado original não muda');
    assert.equal(base.history.h1, undefined);

    const dup = core.applyIncursionHit(r1.state, { hitId: 'h1', planetId: 'a', n: 1 }, baseEv);
    assert.equal(dup.applied, false);
    assert.equal(dup.reason, 'duplicate');
    assert.equal(dup.state.planets.a.hp, 9);

    const r2 = core.applyIncursionHit(r1.state, { hitId: 'h2', planetId: 'a', boss: true, at: 110 }, baseEv);
    assert.equal(r2.damage, 4);
    assert.equal(r2.state.planets.a.hp, 5);

    const r3 = core.applyIncursionHit(r2.state, { hitId: 'h3', planetId: 'a', boss: true, final: true, at: 120 }, baseEv);
    assert.equal(r3.damage, 8);
    assert.equal(r3.state.planets.a.hp, 0);
    assert.equal(r3.state.planets.a.destroyed, true);
    assert.equal(r3.destroyed, true);
    assert.equal(r3.newlyDestroyed, true);
    assert.equal(r3.ended, false, 'ainda há 2 planetas vivos');
    assert.equal(r3.state.planets.a.destroyedAt, 120);

    const dead = core.applyIncursionHit(r3.state, { hitId: 'h4', planetId: 'a' }, baseEv);
    assert.equal(dead.applied, false);
    assert.equal(dead.reason, 'destroyed');
    assert.equal(dead.state.planets.a.hp, 0);

    // dano explícito e stage como objeto
    const rExp = core.applyIncursionHit(base, { hitId: 'e1', planetId: 'b', damage: 3 }, baseEv);
    assert.equal(rExp.damage, 3);
    assert.equal(rExp.state.planets.b.hp, 7);
    const rObj = core.applyIncursionHit(base, { hitId: 'e2', planetId: 'b', stage: { n: 5, boss: true } }, baseEv);
    assert.equal(rObj.damage, 4);
    assert.equal(rObj.state.history.e2.n, 5);

    // dano configurável pela edição
    const edCfg = { id: 'e', damage: { boss: 7 }, planets: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] };
    const rCfg = core.applyIncursionHit(base, { hitId: 'c1', planetId: 'c', boss: true }, baseEv, edCfg);
    assert.equal(rCfg.damage, 7);
    assert.equal(rCfg.state.planets.c.hp, 3);

    // destruir b e depois c: sobra a -> sobrevivente a
    const db = core.applyIncursionHit(base, { hitId: 'b1', planetId: 'b', damage: 100, at: 130 }, baseEv);
    assert.equal(db.destroyed, true);
    assert.equal(db.newlyDestroyed, true);
    assert.equal(db.ended, false, 'ainda sobram a e c');
    const dc = core.applyIncursionHit(db.state, { hitId: 'c1', planetId: 'c', damage: 100, at: 140 }, baseEv);
    assert.equal(dc.ended, true);
    assert.equal(dc.survivor, 'a');
    assert.equal(dc.collapsed, false);
    assert.equal(dc.state.status, 'ended');
    assert.equal(dc.state.survivor, 'a');
    assert.equal(dc.state.endReason, 'destroyed');
    assert.equal(dc.state.endedAt, 140);
    const after = core.applyIncursionHit(dc.state, { hitId: 'z1', planetId: 'a' }, baseEv);
    assert.equal(after.applied, false);
    assert.equal(after.reason, 'ended');

    // a já tinha caído em r3: derrubar b deixa c como sobrevivente
    const rb = core.applyIncursionHit(r3.state, { hitId: 'b2', planetId: 'b', damage: 100, at: 150 }, baseEv);
    assert.equal(rb.ended, true);
    assert.equal(rb.survivor, 'c');
    assert.equal(rb.state.planets.c.destroyed, false);
    const rc = core.applyIncursionHit(rb.state, { hitId: 'c2', planetId: 'c', damage: 100, at: 160 }, baseEv);
    assert.equal(rc.applied, false);
    assert.equal(rc.reason, 'ended');

    // com 2 planetas, destruir um deixa o outro sobrevivente
    const twoEv = { planets: [{ id: 'a' }, { id: 'b' }], planetHp: 1 };
    const two = core.createIncursionState(twoEv, null, { now: 1 });
    const t1 = core.applyIncursionHit(two, { hitId: 'x1', planetId: 'a', damage: 5, at: 10 }, twoEv);
    assert.equal(t1.ended, true);
    assert.equal(t1.survivor, 'b');
    assert.equal(t1.collapsed, false);
    assert.equal(t1.state.survivor, 'b');

    // destruir o último planeta leva a colapso (0 vivos)
    const oneEv = { planets: [{ id: 'only' }], planetHp: 1 };
    const one = core.createIncursionState(oneEv, null, { now: 1 });
    const t2 = core.applyIncursionHit(one, { hitId: 'x2', planetId: 'only', damage: 5, at: 20 }, oneEv);
    assert.equal(t2.ended, true);
    assert.equal(t2.collapsed, true);
    assert.equal(t2.survivor, null);
    assert.equal(t2.state.survivor, null);
    assert.equal(t2.state.collapsed, true);
});

t('resolveIncursionDeadline: 2-3 vivos colidem, 1 vivo sobrevive e é idempotente', () => {
    const ev3 = { planets: [{ id: 'a' }, { id: 'b' }, { id: 'c' }], planetHp: 10 };
    const s3 = core.createIncursionState(ev3, null, { now: 1 });
    const c3 = core.resolveIncursionDeadline(s3, 500, ev3);
    assert.equal(c3.status, 'ended');
    assert.equal(c3.collapsed, true);
    assert.equal(c3.survivor, null);
    assert.equal(c3.endReason, 'deadline');
    assert.equal(c3.endedAt, 500);
    assert.equal(c3.updatedAt, 500);
    assert.equal(s3.status, 'active', 'original não muda');
    for (const p of Object.values(c3.planets)) {
        assert.equal(p.hp, 0);
        assert.equal(p.destroyed, true);
        assert.equal(p.destroyedAt, 500);
    }
    const again = core.resolveIncursionDeadline(c3, 900, ev3);
    assert.deepEqual(again, c3, 'depois de encerrado não muda');

    // 2 vivos (1 já destruído)
    const s2 = clone(s3);
    s2.planets.a.destroyed = true; s2.planets.a.hp = 0; s2.planets.a.destroyedAt = 50;
    const c2 = core.resolveIncursionDeadline(s2, 600, ev3);
    assert.equal(c2.collapsed, true);
    assert.equal(c2.survivor, null);
    for (const p of Object.values(c2.planets)) assert.equal(p.destroyed, true);

    // 1 vivo: sobrevive, sem dano
    const s1 = clone(s3);
    s1.planets.a.destroyed = true; s1.planets.a.hp = 0;
    s1.planets.b.destroyed = true; s1.planets.b.hp = 0;
    const c1 = core.resolveIncursionDeadline(s1, 700, ev3);
    assert.equal(c1.status, 'ended');
    assert.equal(c1.collapsed, false);
    assert.equal(c1.survivor, 'c');
    assert.equal(c1.endReason, 'deadline');
    assert.equal(c1.planets.c.hp, 10, 'sobrevivente não perde vida no prazo');
    assert.equal(c1.planets.c.destroyed, false);
});

t('helpers de integridade e resolução de planeta', () => {
    const p = { hp: 600, maxHp: 1200, destroyed: false };
    assert.equal(core.planetIntegrityPct(p), 50);
    assert.equal(core.planetIntegrityPct({ hp: 0, maxHp: 1200 }), 0);
    assert.equal(core.planetIntegrityPct({ hp: 1300, maxHp: 1200 }), 100);
    assert.equal(core.planetIntegrityPct({ hp: 1, maxHp: 3 }), 33);
    assert.equal(core.planetIntegrityPct(null), 0);
    assert.equal(core.planetIntegrityPct({ hp: 5, maxHp: 0 }), 100);

    const st = { status: 'active', planets: { a: { id: 'a', destroyed: false }, b: { id: 'b', destroyed: true } } };
    assert.equal(core.isPlanetDestroyed(st, 'b'), true);
    assert.equal(core.isPlanetDestroyed(st, 'a'), false);
    assert.equal(core.isPlanetDestroyed(st, 'x'), false);
    assert.equal(core.incursionOver(st), false);
    assert.equal(core.isPlanetResolved(st, 'a'), false);
    assert.equal(core.isPlanetResolved(st, 'b'), true);
    const ended = { ...st, status: 'ended' };
    assert.equal(core.incursionOver(ended), true);
    assert.equal(core.isPlanetResolved(ended, 'a'), true, 'evento encerrado bloqueia todas as fases');
    assert.deepEqual(core.alivePlanetIds(st), ['a']);
    assert.deepEqual(core.alivePlanetIds(null), []);
});

// ---------------------------------------------------------------------------
// Janelas e edições
// ---------------------------------------------------------------------------
t('1ª edição da Incursão: janela fixa de 10 a 24 de janeiro de 2027', () => {
    assert.equal(eventActive(ev, new Date(ts(2026, 12, 1, 12))), false);
    assert.equal(eventActive(ev, new Date(ts(2027, 1, 9, 23, 59, 59))), false);
    assert.equal(eventActive(ev, new Date(ts(2027, 1, 10, 0, 0, 0))), true);
    assert.equal(eventActive(ev, new Date(ts(2027, 1, 15, 12))), true);
    assert.equal(eventActive(ev, new Date(ts(2027, 1, 24, 23, 59, 59))), true);
    assert.equal(eventActive(ev, new Date(ts(2027, 1, 25, 0, 0, 0))), false);

    const before = activeEventWindow(ev, new Date(ts(2026, 12, 1, 12)));
    assert.equal(before.active, false);
    assert.equal(before.editionId, 'inc1');
    assert.equal(before.editionKey, 'inc1');
    assert.equal(before.year, 2027);
    assert.equal(before.start, ts(2027, 1, 10, 0, 0, 0));
    assert.equal(before.end, ts(2027, 1, 24, 23, 59, 59));

    const active = activeEventWindow(ev, new Date(IN_WINDOW));
    assert.equal(active.active, true);
    assert.equal(active.editionId, 'inc1');

    assert.equal(activeEventWindow(ev, new Date(LATE)), null, 'janela fixa não repete em 2028');
    assert.deepEqual(activeSeasonalEvents(new Date(IN_WINDOW)).map(e => e.id), ['incursao']);
    assert.deepEqual(activeSeasonalEvents(new Date(ts(2026, 12, 25, 12))).map(e => e.id), ['natal']);
    const ew = eventWindow(ev, new Date(IN_WINDOW));
    assert.equal(ew.active, true);
    assert.equal(ew.editionId, 'inc1');
});

t('janela recorrente sem year gera editionId único por ano e resolve a chave base', () => {
    const recEv = {
        id: 'rec',
        windows: [{ id: 'jan', editionId: 'rec', start: '01-10', end: '01-24' }],
        editions: { rec: { id: 'rec', planets: [{ id: 'p', name: 'P' }], planetHp: 100, bonuses: {} } }
    };
    const at = (y, m, d) => new Date(ts(y, m, d, 12));
    assert.equal(eventActive(recEv, at(2026, 1, 15)), true);
    assert.equal(eventActive(recEv, at(2026, 2, 1)), false);
    const w26 = activeEventWindow(recEv, at(2026, 1, 15));
    assert.equal(w26.editionId, 'rec_2026');
    assert.equal(w26.editionKey, 'rec');
    assert.equal(w26.year, 2026);
    assert.equal(w26.active, true);
    assert.equal(w26.window.id, 'jan');
    assert.equal(w26.winId, 'jan');

    const next = activeEventWindow(recEv, at(2026, 12, 1));
    assert.equal(next.active, false);
    assert.equal(next.editionId, 'rec_2027');
    assert.equal(next.editionKey, 'rec');

    // chave base escolhe a ocorrência ativa, depois a próxima, depois a mais recente
    assert.equal(editionOccurrence(recEv, 'rec', at(2026, 1, 15)).editionId, 'rec_2026');
    assert.equal(editionOccurrence(recEv, 'rec', at(2026, 12, 1)).editionId, 'rec_2027');
    assert.equal(editionOccurrence(recEv, 'rec', at(2026, 6, 1)).editionId, 'rec_2027', 'não pega a mais antiga');
    assert.equal(editionOccurrence(recEv, 'rec', at(2027, 2, 1)).editionId, 'rec_2028');
    assert.equal(editionOccurrence(recEv, 'rec_2026', at(2027, 2, 1)).editionId, 'rec_2026');
    assert.equal(editionOccurrence(recEv, 'nao_existe', at(2027, 2, 1)), null);
    assert.equal(editionOccurrence(null, 'rec', at(2027, 2, 1)), null);

    assert.equal(seasonalEdition(recEv, 'rec_2026').id, 'rec');
    assert.equal(seasonalEdition(recEv, 'rec'), recEv.editions.rec);
    assert.equal(seasonalEdition(recEv, 'nada'), null);
    assert.equal(seasonalEditionKey(recEv, 'rec_2027'), 'rec');
    assert.equal(seasonalEditionKey(recEv, 'rec'), 'rec');
});

t('janela que atravessa o Ano Novo (fim < início) usa o ano de início', () => {
    const wrapEv = {
        id: 'wrap',
        windows: [{ id: 'virada', editionId: 'virada', start: '12-28', end: '01-05' }],
        editions: { virada: { id: 'virada', planets: [{ id: 'p' }] } }
    };
    const at = (y, m, d) => new Date(ts(y, m, d, 12));
    const w0 = activeEventWindow(wrapEv, at(2026, 12, 30));
    assert.equal(w0.active, true);
    assert.equal(w0.editionId, 'virada_2026');
    assert.equal(w0.start, ts(2026, 12, 28, 0, 0, 0));
    assert.equal(w0.end, ts(2027, 1, 5, 23, 59, 59));
    const w1 = activeEventWindow(wrapEv, at(2027, 1, 3));
    assert.equal(w1.active, true);
    assert.equal(w1.editionId, 'virada_2026');
    const w2 = activeEventWindow(wrapEv, at(2027, 1, 6));
    assert.equal(w2.active, false);
    assert.equal(w2.editionId, 'virada_2027');
    assert.equal(w2.start, ts(2027, 12, 28, 0, 0, 0));
});

t('resolveIncursionEdition: ativa, prévia (próxima), depois do prazo, inválida e recorrente', () => {
    const active = modes.resolveIncursionEdition(ev, null, IN_WINDOW);
    assert.equal(active.editionId, 'inc1');
    assert.equal(active.editionKey, 'inc1');
    assert.equal(active.edition, ed);
    assert.equal(active.active, true);
    assert.equal(active.start, ts(2027, 1, 10, 0, 0, 0));
    assert.equal(active.endsAt, ts(2027, 1, 24, 23, 59, 59));
    assert.ok(active.occurrence);

    const prev = modes.resolveIncursionEdition(ev, null, ts(2026, 12, 1, 12));
    assert.equal(prev.editionId, 'inc1');
    assert.equal(prev.edition, ed);
    assert.equal(prev.active, false, 'janela futura não está ativa');
    assert.equal(prev.start, ts(2027, 1, 10, 0, 0, 0));
    assert.equal(prev.endsAt, ts(2027, 1, 24, 23, 59, 59));

    const after = modes.resolveIncursionEdition(ev, null, LATE);
    assert.equal(after.edition, null);
    assert.equal(after.occurrence, null);
    assert.equal(after.active, false);
    assert.equal(after.editionId, '');
    assert.equal(modes.getIncursionState(ev, null, LATE), null);

    const explicitAfter = modes.resolveIncursionEdition(ev, 'inc1', LATE);
    assert.equal(explicitAfter.editionId, 'inc1');
    assert.equal(explicitAfter.edition, ed);
    assert.equal(explicitAfter.active, false);
    assert.equal(explicitAfter.endsAt, ts(2027, 1, 24, 23, 59, 59));

    const bad = modes.resolveIncursionEdition(ev, 'nao_existe', IN_WINDOW);
    assert.equal(bad.edition, null);
    assert.equal(bad.occurrence, null);
    assert.equal(bad.active, false);

    // recorrente: chave base 'rec' vira o editionId único da ocorrência
    const recEv = {
        id: 'rec',
        windows: [{ id: 'jan', editionId: 'rec', start: '01-10', end: '01-24' }],
        editions: { rec: { id: 'rec', planets: [{ id: 'p', name: 'P' }], planetHp: 100 } }
    };
    const rActive = modes.resolveIncursionEdition(recEv, 'rec', ts(2027, 1, 15, 12));
    assert.equal(rActive.editionId, 'rec_2027');
    assert.equal(rActive.editionKey, 'rec');
    assert.equal(rActive.edition, recEv.editions.rec);
    assert.equal(rActive.active, true);
    assert.equal(rActive.endsAt, ts(2027, 1, 24, 23, 59, 59));
    const rNext = modes.resolveIncursionEdition(recEv, 'rec', ts(2026, 6, 1, 12));
    assert.equal(rNext.editionId, 'rec_2027');
    assert.equal(rNext.active, false);
    const rExact = modes.resolveIncursionEdition(recEv, 'rec_2026', ts(2027, 6, 1, 12));
    assert.equal(rExact.editionId, 'rec_2026');
    assert.equal(rExact.edition, recEv.editions.rec);
    assert.equal(rExact.active, false);
    const rAuto = modes.resolveIncursionEdition(recEv, null, ts(2026, 1, 15, 12));
    assert.equal(rAuto.editionId, 'rec_2026');
    assert.equal(rAuto.active, true);
});

// ---------------------------------------------------------------------------
// Fases por planeta
// ---------------------------------------------------------------------------
t('cada planeta tem 20 fases, 4 arcos de 5 e chefes nas fases 5/10/15/20 com dano padrão', () => {
    const stages = buildSeasonalStages(ev, [], { editionId: 'inc1', planetId: 'inc1_gelo' });
    assert.equal(stages.length, 20);
    assert.deepEqual(stages.map(s => s.n), Array.from({ length: 20 }, (_, i) => i + 1));
    assert.deepEqual([...new Set(stages.map(s => s.arc))], ['Fiorde Selado', 'Vila dos Escudos', 'Templo Sombrio', 'Coração do Gelo']);
    assert.deepEqual(stages.filter(s => s.boss).map(s => s.n), [5, 10, 15, 20]);
    assert.deepEqual(stages.filter(s => s.final).map(s => s.n), [20]);
    assert.equal(stages[0].id, 'incursao-inc1-inc1_gelo-1');
    assert.equal(stages[19].id, 'incursao-inc1-inc1_gelo-20');
    for (const s of stages) {
        assert.equal(s.seasonalId, 'incursao');
        assert.equal(s.editionId, 'inc1');
        assert.equal(s.editionKey, 'inc1');
        assert.equal(s.planetId, 'inc1_gelo');
        assert.equal(s.planetName, 'Nívargar Congelado');
        assert.equal(s.bg, 'evento-incursao');
        assert.equal(s.enemies.length, 3);
        assert.equal(new Set(s.enemies).size, 3, `fase ${s.n} sem inimigos repetidos`);
        assert.ok(s.enemyG >= 1);
    }
    assert.equal(stages[4].name, 'Jotun de Gelo');
    assert.equal(stages[4].enemies[0], 'npc_mg_jotun_frost');
    assert.equal(stages[19].name, 'Mefyst, o Inverno');
    assert.equal(stages[19].enemies[0], 'boss_mefyst');
    assert.deepEqual([...new Set(stages.slice(0, 5).map(s => s.tier))], ['facil']);
    assert.deepEqual([...new Set(stages.slice(5, 10).map(s => s.tier))], ['medio']);
    assert.deepEqual([...new Set(stages.slice(10, 15).map(s => s.tier))], ['dificil']);
    assert.deepEqual([...new Set(stages.slice(15, 20).map(s => s.tier))], ['endgame']);
    assert.deepEqual(stages.map(s => s.level), [...Array(5).fill(1), ...Array(5).fill(2), ...Array(5).fill(3), ...Array(5).fill(4)]);
    assert.equal(stages[0].crystalReward, 30);
    assert.equal(stages[4].crystalReward, 60);
    assert.equal(stages[9].crystalReward, 90);
    assert.equal(stages[14].crystalReward, 120);
    assert.equal(stages[19].crystalReward, 200);

    // dano padrão: normal 1, chefe 4, chefe final 8
    for (const s of stages) {
        const expected = s.final ? 8 : (s.boss ? 4 : 1);
        assert.equal(s.damage, expected, `fase ${s.n} dano`);
    }

    // outros planetas e fallback para o primeiro planeta
    const forja = buildSeasonalStages(ev, [], { editionId: 'inc1', planetId: 'inc1_forja' });
    assert.equal(forja[4].enemies[0], 'npc_az_ork_berserker');
    assert.equal(forja[19].enemies[0], 'boss_rei_demonio');
    const neon = buildSeasonalStages(ev, [], { editionId: 'inc1', planetId: 'inc1_neon' });
    assert.equal(neon[4].enemies[0], 'npc_cd_lider_quadrilha');
    assert.equal(neon[19].enemies[0], 'boss_aleph');
    const fallback = buildSeasonalStages(ev, [], { editionId: 'inc1' });
    assert.equal(fallback[0].id, stages[0].id);
});

t('dano configurável por edição e por planeta/fase muda o stage.damage', () => {
    const ev2 = clone(ev);
    const e2 = ev2.editions.inc1;
    e2.damage = { normal: 2, boss: 5, final: 9, phases: { inc1_forja: { 2: 20 } } };
    e2.phaseDamage = { inc1_gelo: { 4: 15 } };
    const gelo = e2.planets.find(p => p.id === 'inc1_gelo');
    gelo.phaseDamage = { 2: 10 };
    gelo.damage = { normal: 3, boss: 6, final: 11, phases: { 3: 12 } };

    const g = buildSeasonalStages(ev2, [], { editionId: 'inc1', planetId: 'inc1_gelo' });
    assert.equal(g[0].damage, 3, 'dano do planeta');
    assert.equal(g[1].damage, 10, 'mapa de fase do planeta');
    assert.equal(g[2].damage, 12, 'planeta.damage.phases');
    assert.equal(g[3].damage, 15, 'edition.phaseDamage');
    assert.equal(g[4].damage, 6, 'chefe usa o dano de chefe do planeta');
    assert.equal(g[19].damage, 11, 'final usa o dano final do planeta');

    const f = buildSeasonalStages(ev2, [], { editionId: 'inc1', planetId: 'inc1_forja' });
    assert.equal(f[0].damage, 2, 'normal da edição');
    assert.equal(f[1].damage, 20, 'edition.damage.phases');
    assert.equal(f[4].damage, 5);
    assert.equal(f[19].damage, 9);
});

t('mundo, extras e edição sazonais resolvem pelo planeta', () => {
    const w = seasonalWorld(ev, 'inc1', 'inc1_neon');
    assert.equal(w.id, 'inc1_neon');
    assert.equal(w.name, 'Neon do Condor');
    assert.equal(w.icon, '🌃');
    assert.equal(w.arcs.length, 4);
    assert.equal(w.bosses.length, 4);
    assert.equal(w.bg, 'evento-incursao');
    assert.equal(seasonalWorld(ev, 'inc1').id, 'inc1_gelo');
    assert.equal(seasonalWorld(ev, 'inc1_2027', 'inc1_forja').id, 'inc1_forja', 'editionId único resolve a edição base');
    assert.equal(seasonalWorld(natal), natal.world);

    const exEv = {
        extraChars: [{ id: 'global' }],
        editions: {
            e1: {
                extraChars: [{ id: 'edicao' }, { id: 'global' }],
                planets: [{ id: 'p1', extraChars: [{ id: 'planeta' }, { id: 'edicao' }] }]
            }
        }
    };
    assert.deepEqual(seasonalExtraCatalog(exEv, 'e1', 'p1').map(c => c.id), ['global', 'edicao', 'planeta']);
    // sem planetId cai no primeiro planeta da edição
    assert.deepEqual(seasonalExtraCatalog(exEv, 'e1').map(c => c.id), ['global', 'edicao', 'planeta']);
    assert.equal(seasonalExtraCatalog(exEv, 'e1', 'p1')[0] !== exEv.extraChars[0], true, 'devolve cópia');
});

t('motor do story usa a edição/planeta e o fundo da Incursão', () => {
    fresh();
    setSeasonalStage(ev, 5, { editionId: 'inc1', planetId: 'inc1_forja' });
    const cur = getCurrentStage();
    assert.equal(cur.seasonal.id, 'incursao');
    assert.equal(cur.editionId, 'inc1');
    assert.equal(cur.planetId, 'inc1_forja');
    assert.equal(cur.world.name, 'Forja de Azaroth');
    assert.equal(cur.world.arcs.length, 4);
    assert.equal(cur.stage.id, 'incursao-inc1-inc1_forja-5');
    assert.equal(cur.stage.boss, true);
    const setup = getStageSetup([], NPCS);
    assert.match(setup.title, /Incursão/);
    assert.match(setup.title, /Forja de Azaroth/);
    assert.equal(setup.bg, 'evento-incursao');
    assert.equal(setup.enemyIds[0], 'npc_az_ork_berserker');
});

// ---------------------------------------------------------------------------
// Progresso local + regras de jogo
// ---------------------------------------------------------------------------
t('proteção é escolhida uma vez e trava; gates de planeta exigem escolha e edição válida', () => {
    fresh();
    assert.equal(modes.setProtectedPlanet(natal, 'inc1', 'inc1_gelo', IN_WINDOW).reason, 'event');
    assert.equal(modes.setProtectedPlanet(ev, 'nao_existe', 'inc1_gelo', IN_WINDOW).reason, 'edition');
    assert.equal(modes.setProtectedPlanet(ev, 'inc1', 'nao_existe', IN_WINDOW).reason, 'planet');

    const s0 = modes.getIncursionState(ev, 'inc1', IN_WINDOW);
    assert.equal(s0.editionId, 'inc1');
    assert.equal(s0.planets.inc1_gelo.hp, 1200);
    const g0 = modes.canFightIncursionPlanet(ev, 'inc1', 'inc1_gelo', IN_WINDOW);
    assert.equal(g0.ok, false);
    assert.equal(g0.reason, 'no_protection');

    const p1 = modes.setProtectedPlanet(ev, 'inc1', 'inc1_gelo', IN_WINDOW);
    assert.equal(p1.ok, true);
    assert.equal(p1.already, false);
    assert.equal(p1.protectedPlanet, 'inc1_gelo');
    assert.equal(p1.editionId, 'inc1');
    assert.equal(progress.incursionProtected('incursao', 'inc1'), 'inc1_gelo');

    const p2 = modes.setProtectedPlanet(ev, 'inc1', 'inc1_forja', IN_WINDOW);
    assert.equal(p2.ok, false);
    assert.equal(p2.reason, 'locked');
    assert.equal(p2.protectedPlanet, 'inc1_gelo');
    assert.equal(progress.incursionProtected('incursao', 'inc1'), 'inc1_gelo', 'não troca');

    const p3 = modes.setProtectedPlanet(ev, 'inc1', 'inc1_gelo', IN_WINDOW);
    assert.equal(p3.ok, true);
    assert.equal(p3.already, true);

    const gp = modes.canFightIncursionPlanet(ev, 'inc1', 'inc1_gelo', IN_WINDOW);
    assert.equal(gp.ok, true);
    assert.equal(gp.protected, true);
    const ga = modes.canFightIncursionPlanet(ev, 'inc1', 'inc1_forja', IN_WINDOW);
    assert.equal(ga.ok, true);
    assert.equal(ga.protected, false);
    assert.equal(ga.editionId, 'inc1');
    assert.equal(modes.canFightIncursionPlanet(ev, 'inc1', 'xxx', IN_WINDOW).reason, 'planet');
    assert.equal(modes.canFightIncursionPlanet(ev, 'nao_existe', 'inc1_gelo', IN_WINDOW).reason, 'edition');
    assert.equal(modes.recordIncursionVictory(ev, 'inc1', 'xxx', { n: 1 }, { now: IN_WINDOW, sync: false }).reason, 'planet');
    assert.equal(modes.recordIncursionVictory(ev, 'nao_existe', 'inc1_gelo', { n: 1 }, { now: IN_WINDOW, sync: false }).reason, 'edition');

    // progresso fica isolado da história normal
    const saved = JSON.parse(localStorage.getItem(STORY_KEY));
    saved.azaroth = 7;
    localStorage.setItem(STORY_KEY, JSON.stringify(saved));
    const raw = JSON.parse(localStorage.getItem(STORY_KEY));
    assert.equal(raw.azaroth, 7);
    assert.equal(raw.eventos.incursao.editions.inc1.protectedPlanet, 'inc1_gelo');
});

t('protegido é jogável para grind: sem hit/dano global, marca chefe e paga 150 ao concluir as 20 fases', () => {
    fresh();
    modes.setProtectedPlanet(ev, 'inc1', 'inc1_gelo', IN_WINDOW);
    const before = crystals();

    const r1 = modes.recordIncursionVictory(ev, 'inc1', 'inc1_gelo', { n: 1 }, { now: IN_WINDOW, sync: false });
    assert.equal(r1.ok, true);
    assert.equal(r1.protectedPlanet, true);
    assert.equal(r1.hit, null);
    assert.equal(r1.hitId, null);
    assert.equal(r1.damage, 0);
    assert.equal(store.readIncursionQueue('inc1').length, 0, 'protegido não gera hit global');
    assert.equal(progress.incursionPlanetCleared('incursao', 'inc1', 'inc1_gelo'), 1);
    assert.equal(r1.state.planets.inc1_gelo.hp, 1200, 'protegido não sofre dano');

    const rb = modes.recordIncursionVictory(ev, 'inc1', 'inc1_gelo', { n: 5, boss: true }, { now: IN_WINDOW, sync: false });
    assert.equal(rb.bossFirst, true);
    assert.equal(rb.hit, null);
    const rb2 = modes.recordIncursionVictory(ev, 'inc1', 'inc1_gelo', { n: 5, boss: true }, { now: IN_WINDOW, sync: false });
    assert.equal(rb2.bossFirst, false, 'chefe só paga uma vez');
    assert.equal(progress.incursionBonusPaid('incursao', 'inc1', 'protectedClear'), false);
    assert.equal(crystals(), before);

    let last = null;
    for (let n = 6; n <= 20; n++) last = modes.recordIncursionVictory(ev, 'inc1', 'inc1_gelo', { n }, { now: IN_WINDOW, sync: false });
    assert.equal(last.ok, true);
    assert.equal(progress.incursionPlanetCleared('incursao', 'inc1', 'inc1_gelo'), 20);
    assert.equal(progress.incursionBonusPaid('incursao', 'inc1', 'protectedClear'), true);
    assert.deepEqual(last.bonus.paid.map(p => p.key), ['protectedClear']);
    assert.equal(last.bonus.crystals, 150);
    assert.equal(crystals(), before + 150);
    assert.equal(store.readIncursionQueue('inc1').length, 0);

    // não paga de novo
    const again = modes.settleIncursionBonuses(ev, 'inc1', last.state, { now: IN_WINDOW });
    assert.equal(again.crystals, 0);
    assert.equal(again.paid.length, 0);
    assert.equal(crystals(), before + 150);
});

t('atacar outro planeta causa dano normal/chefe/final, paga cristais (30% repetido) e deduplica hitId', () => {
    fresh();
    modes.setProtectedPlanet(ev, 'inc1', 'inc1_gelo', IN_WINDOW);
    const stages = buildSeasonalStages(ev, [], { editionId: 'inc1', planetId: 'inc1_forja' });
    const before = crystals();

    const html1 = seasonalOver({ win: true, event: ev, stage: stages[0], editionId: 'inc1', planetId: 'inc1_forja', now: IN_WINDOW });
    assert.match(html1, /-1 de integridade/);
    assert.equal(crystals(), before + 30);
    let state = modes.getIncursionState(ev, 'inc1', IN_WINDOW);
    assert.equal(state.planets.inc1_forja.hp, 1199);
    assert.equal(state.planets.inc1_gelo.hp, 1200, 'protegido intacto');
    assert.equal(store.readIncursionQueue('inc1').length, 1);
    assert.equal(progress.incursionPlanetCleared('incursao', 'inc1', 'inc1_forja'), 1);

    const html2 = seasonalOver({ win: true, event: ev, stage: stages[0], editionId: 'inc1', planetId: 'inc1_forja', now: IN_WINDOW });
    assert.match(html2, /fase repetida/);
    assert.equal(crystals(), before + 30 + 9, 'repetição paga 30%');
    state = modes.getIncursionState(ev, 'inc1', IN_WINDOW);
    assert.equal(state.planets.inc1_forja.hp, 1198);
    assert.equal(store.readIncursionQueue('inc1').length, 2);

    const rb = modes.recordIncursionVictory(ev, 'inc1', 'inc1_forja', { n: 5, boss: true }, { now: IN_WINDOW, hitId: 'hit_boss', sync: false });
    assert.equal(rb.ok, true);
    assert.equal(rb.protectedPlanet, false);
    assert.equal(rb.damage, 4);
    assert.equal(rb.hitId, 'hit_boss');
    assert.equal(rb.hit.planetId, 'inc1_forja');
    assert.equal(rb.hit.damage, 4);
    assert.equal(rb.bossFirst, true);
    assert.equal(rb.planetHp, 1194);
    assert.equal(store.readIncursionQueue('inc1').length, 3);

    const rf = modes.recordIncursionVictory(ev, 'inc1', 'inc1_forja', { n: 20, boss: true, final: true }, { now: IN_WINDOW, hitId: 'hit_final', sync: false });
    assert.equal(rf.damage, 8);
    assert.equal(rf.planetHp, 1186);
    assert.equal(store.readIncursionQueue('inc1').length, 4);
    assert.equal(rf.state.history.hit_boss.damage, 4);
    assert.equal(rf.state.history.hit_final.n, 20);

    // mesmo hitId de novo: fila não cresce e a vida não muda
    const dup = modes.recordIncursionVictory(ev, 'inc1', 'inc1_forja', { n: 5, boss: true }, { now: IN_WINDOW, hitId: 'hit_boss', sync: false });
    assert.equal(dup.ok, true);
    assert.equal(store.readIncursionQueue('inc1').length, 4);
    assert.equal(modes.getIncursionState(ev, 'inc1', IN_WINDOW).planets.inc1_forja.hp, 1186);
    assert.equal(rf.ended, false);
    assert.equal(rf.newlyDestroyed, false);
});

t('planeta atacado destruído sai do evento; derrubar os 2 atacados deixa o protegido sobrevivente e paga 250', () => {
    fresh();
    const evLow = clone(ev);
    evLow.editions.inc1.planetHp = 2;
    modes.setProtectedPlanet(evLow, 'inc1', 'inc1_gelo', IN_WINDOW);
    const before = crystals();

    const r1 = modes.recordIncursionVictory(evLow, 'inc1', 'inc1_forja', { n: 1 }, { now: IN_WINDOW, hitId: 'k1', sync: false });
    assert.equal(r1.damage, 1);
    assert.equal(r1.planetHp, 1);
    assert.equal(r1.planetDestroyed, false);
    assert.equal(r1.newlyDestroyed, false);

    const r2 = modes.recordIncursionVictory(evLow, 'inc1', 'inc1_forja', { n: 2 }, { now: IN_WINDOW, hitId: 'k2', sync: false });
    assert.equal(r2.planetHp, 0);
    assert.equal(r2.planetDestroyed, true);
    assert.equal(r2.newlyDestroyed, true);
    assert.equal(r2.ended, false);
    assert.deepEqual(r2.alive, ['inc1_gelo', 'inc1_neon']);

    const gate = modes.canFightIncursionPlanet(evLow, 'inc1', 'inc1_forja', IN_WINDOW);
    assert.equal(gate.ok, false);
    assert.equal(gate.reason, 'destroyed');
    const blocked = modes.recordIncursionVictory(evLow, 'inc1', 'inc1_forja', { n: 3 }, { now: IN_WINDOW, sync: false });
    assert.equal(blocked.ok, false);
    assert.equal(blocked.reason, 'destroyed');
    assert.equal(store.readIncursionQueue('inc1').length, 2, 'fase bloqueada não gera hit');

    const r3 = modes.recordIncursionVictory(evLow, 'inc1', 'inc1_neon', { n: 1 }, { now: IN_WINDOW, hitId: 'k3', sync: false });
    assert.equal(r3.planetDestroyed, false);
    assert.equal(r3.ended, false);

    const r4 = modes.recordIncursionVictory(evLow, 'inc1', 'inc1_neon', { n: 2 }, { now: IN_WINDOW, hitId: 'k4', sync: false });
    assert.equal(r4.ended, true);
    assert.equal(r4.survivor, 'inc1_gelo');
    assert.equal(r4.collapsed, false);
    assert.deepEqual(r4.bonus.paid.map(p => p.key), ['protectedSurvive']);
    assert.equal(r4.bonus.crystals, 250);
    assert.equal(crystals(), before + 250);
    assert.equal(progress.incursionBonusPaid('incursao', 'inc1', 'protectedSurvive'), true);
    assert.equal(modes.settleIncursionBonuses(evLow, 'inc1', r4.state, { now: IN_WINDOW }).crystals, 0, 'bônus só uma vez');

    // evento encerrado bloqueia tudo, inclusive o protegido e a escolha de proteção
    const endedGate = modes.canFightIncursionPlanet(evLow, 'inc1', 'inc1_gelo', IN_WINDOW);
    assert.equal(endedGate.ok, false);
    assert.equal(endedGate.reason, 'ended');
    const endedSet = modes.setProtectedPlanet(evLow, 'inc1', 'inc1_neon', IN_WINDOW);
    assert.equal(endedSet.ok, false);
    assert.equal(endedSet.reason, 'ended');
    const afterEnd = modes.recordIncursionVictory(evLow, 'inc1', 'inc1_gelo', { n: 1 }, { now: IN_WINDOW, sync: false });
    assert.equal(afterEnd.ok, false);
    assert.equal(afterEnd.reason, 'ended');
});

t('protegido destruído perde progresso, trava em lost e bloqueia os bônus restantes', () => {
    fresh();
    modes.setProtectedPlanet(ev, 'inc1', 'inc1_gelo', IN_WINDOW);
    for (let n = 1; n <= 5; n++) {
        modes.recordIncursionVictory(ev, 'inc1', 'inc1_gelo', { n, boss: n === 5 }, { now: IN_WINDOW, sync: false });
    }
    assert.equal(progress.incursionPlanetCleared('incursao', 'inc1', 'inc1_gelo'), 5);
    assert.equal(progress.incursionPlanetBossPaid('incursao', 'inc1', 'inc1_gelo', 5), true);
    assert.equal(progress.incursionLost('incursao', 'inc1', 'inc1_gelo'), false);

    // golpe global vindo dos outros jogadores destrói o protegido
    store.enqueueIncursionHit('inc1', { hitId: 'kill_gelo', planetId: 'inc1_gelo', n: 1, damage: 5000, at: IN_WINDOW });
    const state = modes.getIncursionState(ev, 'inc1', IN_WINDOW);
    assert.equal(state.planets.inc1_gelo.destroyed, true);
    assert.equal(state.status, 'active', 'ainda há os outros 2 planetas');

    const rec = modes.reconcileIncursionProgress(ev, 'inc1', state, { now: IN_WINDOW });
    assert.deepEqual(rec, { lost: true, planetId: 'inc1_gelo' });
    assert.equal(progress.incursionLost('incursao', 'inc1', 'inc1_gelo'), true);
    assert.equal(progress.incursionPlanetCleared('incursao', 'inc1', 'inc1_gelo'), 0, 'progresso limpo');
    assert.equal(progress.incursionPlanetBossPaid('incursao', 'inc1', 'inc1_gelo', 5), false);
    assert.equal(progress.markIncursionPlanetCleared('incursao', 'inc1', 'inc1_gelo', 10), 0, 'não recupera depois de perdido');
    assert.equal(progress.markIncursionPlanetBoss('incursao', 'inc1', 'inc1_gelo', 5), false);

    const gate = modes.canFightIncursionPlanet(ev, 'inc1', 'inc1_gelo', IN_WINDOW);
    assert.equal(gate.ok, false);
    assert.equal(gate.reason, 'lost');
    const before = crystals();
    const settle = modes.settleIncursionBonuses(ev, 'inc1', state, { now: IN_WINDOW });
    assert.equal(settle.crystals, 0);
    assert.equal(settle.paid.length, 0);
    assert.equal(crystals(), before);
    assert.equal(progress.incursionBonusPaid('incursao', 'inc1', 'protectedClear'), false);
    assert.equal(progress.incursionBonusPaid('incursao', 'inc1', 'protectedSurvive'), false);
    assert.deepEqual(modes.reconcileIncursionProgress(ev, 'inc1', state, { now: IN_WINDOW }), { lost: false }, 'lost é monotônico');

    // o atacado continua jogável
    const other = modes.canFightIncursionPlanet(ev, 'inc1', 'inc1_neon', IN_WINDOW);
    assert.equal(other.ok, true);
    assert.equal(other.protected, false);
});

t('prazo local com 3 planetas vivos colapsa tudo e bloqueia prêmios', () => {
    fresh();
    modes.setProtectedPlanet(ev, 'inc1', 'inc1_gelo', IN_WINDOW);
    modes.recordIncursionVictory(ev, 'inc1', 'inc1_forja', { n: 1 }, { now: IN_WINDOW, hitId: 'd1', sync: false });

    const st = modes.getIncursionState(ev, 'inc1', LATE);
    assert.equal(st.status, 'ended');
    assert.equal(st.collapsed, true);
    assert.equal(st.survivor, null);
    assert.equal(st.endReason, 'deadline');
    for (const p of Object.values(st.planets)) {
        assert.equal(p.hp, 0);
        assert.equal(p.destroyed, true);
    }
    const gate = modes.canFightIncursionPlanet(ev, 'inc1', 'inc1_neon', LATE);
    assert.equal(gate.ok, false);
    assert.equal(gate.reason, 'ended');
    const before = crystals();
    const settle = modes.settleIncursionBonuses(ev, 'inc1', st, { now: LATE });
    assert.equal(settle.crystals, 0);
    assert.equal(settle.paid.length, 0);
    assert.equal(crystals(), before);
    assert.equal(progress.incursionLost('incursao', 'inc1', 'inc1_gelo'), true, 'protegido perdido no prazo');
});

t('eventos.html tem a UI da Incursão (edição, planetas, proteção e sync)', () => {
    const html = fs.readFileSync(new URL('../pages/eventos.html', import.meta.url), 'utf8');
    assert.match(html, /resolveIncursionEdition\(ev, editionParam, now\)/);
    assert.match(html, /canPlayEdition = !!incInfo\?\.edition && !!incInfo\.active/);
    assert.match(html, /incursionEditionHtml/);
    assert.match(html, /incursionPlanetHtml/);
    assert.match(html, /data-protect="/);
    assert.match(html, /setProtectedPlanet\(ev, incInfo\.editionId, pid, Date\.now\(\)\)/);
    assert.match(html, /setSeasonalStage\(ev, n, \{ editionId: incInfo\.editionId, planetId: pid \}\)/);
    assert.match(html, /syncIncursion\(ev, incInfo\.editionId/);
    assert.match(html, /buySeasonalChest\(ev, catalog, Math\.random, isInc \? \{ editionId: incInfo\.editionId \} : \{\}\)/);
    assert.match(html, /settleIncursionBonuses\(ev, incInfo\.editionId, incState/);
    assert.match(html, /reset-ev/);
    const css = fs.readFileSync(new URL('../CSS/eventos.css', import.meta.url), 'utf8');
    assert.match(css, /\.inc-/);
});

console.log('incursão ok');
process.exit(0);
