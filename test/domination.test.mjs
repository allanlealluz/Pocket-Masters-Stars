// node test/domination.test.mjs — Dominação: 48 bases/mundo, regiões, artefatos e emboscadas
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

// História "zerada" em todos os mundos para liberar a Dominação nos testes.
localStorage.setItem('pocketStory', JSON.stringify(Object.fromEntries(
    ['azaroth', 'silversword', 'midgard', 'sabath', 'tellus', 'condor'].map(id => [id, 20])
)));

const { DOMINATION_WORLDS, DOMINATION_WORLD_ORDER, MIN_TERRITORIES_PER_WORLD, getTerritory, territoryArtifact } =
    await import('../js/data/domination-data.js');
const { DOMINATION_ARTIFACTS, findDominationArtifact } = await import('../js/data/domination-artifacts.js');
const { getProfile, ownsAux, saveProfile } = await import('../js/core/save.js');
const {
    startDomination, conquerTerritory, collectTerritory, getPendingAmbush, startAmbush, resolveAmbush, fleeAmbush,
    requirementsMet, canConquer, rivalHeldTerritories, markTerritoryLost
} = await import('../js/core/domination.js');

const t = (name, fn) => { fn(); console.log('ok -', name); };

t('todo mundo tem pelo menos 40 bases, 4 regiões e ids únicos', () => {
    for (const id of DOMINATION_WORLD_ORDER) {
        const w = DOMINATION_WORLDS[id];
        assert.ok(w.territories.length >= MIN_TERRITORIES_PER_WORLD, `${id}: ${w.territories.length} bases`);
        assert.equal(w.regions.length, 4, `${id}: regiões`);
        const ids = w.territories.map(x => x.id);
        assert.equal(new Set(ids).size, ids.length, `${id}: ids repetidos`);
    }
});

t('bases antigas mantiveram o id (compatibilidade de save)', () => {
    for (const id of ['az_vila_colinas', 'az_castelo_valmont', 'sw_1_1', 'mg_2_3', 'sb_3_2', 'tl_4_1', 'cd_1_3']) {
        assert.ok(DOMINATION_WORLD_ORDER.some(w => !!getTerritory(w, id)), `id antigo sumiu: ${id}`);
    }
});

t('hierarquia e dificuldade preenchidas em todas as bases', () => {
    for (const id of DOMINATION_WORLD_ORDER) {
        const w = DOMINATION_WORLDS[id];
        for (const b of w.territories) {
            assert.ok(b.regionId && b.region, `${b.id}: região`);
            assert.ok(b.locale, `${b.id}: local`);
            assert.ok(b.area, `${b.id}: área`);
            assert.ok(b.difficulty >= 1 && b.difficulty <= 5, `${b.id}: dificuldade`);
            assert.ok(b.difficultyLabel, `${b.id}: rótulo de dificuldade`);
            assert.ok(b.ambushChance > 0, `${b.id}: chance de emboscada`);
            for (const req of b.requires || []) assert.ok(getTerritory(id, req), `${b.id}: requisito ${req} inexistente`);
        }
        assert.ok(w.territories.some(b => !(b.requires || []).length), `${id}: nenhuma base inicial`);
    }
});

t('mapa espalhado: distribuição orgânica por pontos específicos, sem pontos sobrepostos', () => {
    const origins = [[0, 0], [50, 0], [50, 50], [0, 50]];
    for (const id of DOMINATION_WORLD_ORDER) {
        const world = DOMINATION_WORLDS[id];
        const list = world.territories;
        assert.deepEqual(world.regions.map(r => r.baseCount), [12, 12, 12, 12], `${id}: regiões desbalanceadas`);
        assert.equal(new Set(list.map(b => `${b.mapCol}:${b.mapRow}:${b.regionId}`)).size, list.length, `${id}: células repetidas`);
        let min = Infinity;
        for (let i = 0; i < list.length; i++) {
            const b = list[i];
            assert.ok(b.x >= 2 && b.x <= 98, `${b.id}: x fora do mapa`);
            assert.ok(b.y >= 2 && b.y <= 98, `${b.id}: y fora do mapa`);
            for (let j = i + 1; j < list.length; j++) {
                min = Math.min(min, Math.hypot(b.x - list[j].x, b.y - list[j].y));
            }
        }
        // Distância euclidiana mínima; a checagem visual real garante ausência de sobreposição.
        assert.ok(min >= 9.5, `${id}: pontos muito próximos (${min.toFixed(2)}%)`);
    }
});

t('artefatos são exclusivos de Dominação e cada região tem o seu', () => {
    assert.equal(DOMINATION_ARTIFACTS.length, 30);
    for (const a of DOMINATION_ARTIFACTS) {
        assert.equal(a.origin, 'domination', a.id);
        assert.equal(a.exclusive, true, a.id);
        assert.equal(a.world, undefined, `${a.id}: não pode virar drop da História`);
        assert.ok(findDominationArtifact(a.id), a.id);
    }
    for (const id of DOMINATION_WORLD_ORDER) {
        const w = DOMINATION_WORLDS[id];
        assert.equal(w.regions.filter(r => r.artifact).length, 4, `${id}: artefatos por região`);
        for (const b of w.territories) {
            const art = territoryArtifact(b);
            assert.ok(art, `${b.id}: sem artefato`);
            assert.equal(art.dominationWorld, id, b.id);
            if (!b.bossFight) assert.equal(art.dominationRegion, b.regionId, b.id);
        }
    }
});

t('conquista concede o artefato exclusivo apenas uma vez', () => {
    localStorage.clear();
    localStorage.setItem('pocketStory', JSON.stringify(Object.fromEntries(
        DOMINATION_WORLD_ORDER.map(id => [id, 20])
    )));
    assert.equal(startDomination('azaroth').ok, true);
    const first = DOMINATION_WORLDS.azaroth.territories.find(b => b.regionId === 'r1' && !b.requires.length);
    const second = DOMINATION_WORLDS.azaroth.territories.find(b => b.regionId === 'r1' && !b.requires.length && b.id !== first.id);
    assert.ok(first && second);

    const r1 = conquerTerritory(first.id, Date.now(), () => 0.99);
    assert.equal(r1.ok, true);
    assert.equal(r1.artifactGained, true);
    assert.equal(r1.artifact.id, first.artifactId);
    assert.equal(getPendingAmbush(), null);
    const p = getProfile();
    assert.ok(p.aux.includes(first.artifactId));
    assert.equal(ownsAux(first.artifactId), true);

    const r2 = conquerTerritory(second.id, Date.now(), () => 0.99);
    assert.equal(r2.ok, true);
    assert.equal(r2.artifactGained, false);
});

t('emboscada pendente pode ser vencida, perdida ou recusada', () => {
    localStorage.clear();
    localStorage.setItem('pocketStory', JSON.stringify(Object.fromEntries(
        DOMINATION_WORLD_ORDER.map(id => [id, 20])
    )));
    assert.equal(startDomination('azaroth').ok, true);
    const spots = DOMINATION_WORLDS.azaroth.territories.filter(b => !b.requires.length).slice(0, 3);
    assert.equal(spots.length, 3);

    // vitória: ganha a recompensa e libera a base
    const a = conquerTerritory(spots[0].id, Date.now(), () => 0);
    assert.ok(a.ambush);
    const before = getProfile().coins;
    assert.equal(startAmbush(spots[0].id).ok, true);
    const win = resolveAmbush(true);
    assert.equal(win.ok, true);
    assert.equal(win.coins, a.ambush.rewardCoins);
    assert.equal(getProfile().coins, before + a.ambush.rewardCoins);
    assert.equal(getPendingAmbush(), null);
    assert.equal(resolveAmbush(true).ok, false);

    // derrota: perde no máximo o valor configurado, nunca abaixo de zero
    const b = conquerTerritory(spots[1].id, Date.now(), () => 0);
    const beforeLoss = getProfile().coins;
    const loss = resolveAmbush(false);
    assert.equal(loss.ok, true);
    assert.equal(getProfile().coins, Math.max(0, beforeLoss - b.ambush.penaltyCoins));
    assert.equal(getPendingAmbush(), null);

    // recuar: limpa a emboscada sem custar moedas
    conquerTerritory(spots[2].id, Date.now(), () => 0);
    const beforeFlee = getProfile().coins;
    assert.equal(fleeAmbush().ok, true);
    assert.equal(getPendingAmbush(), null);
    assert.equal(getProfile().coins, beforeFlee);
});

t('mapa permanece intacto: 48 bases por mundo e raízes sem alteração', () => {
    for (const id of DOMINATION_WORLD_ORDER) {
        assert.equal(DOMINATION_WORLDS[id].territories.length, 48, `${id}: total de bases`);
        const roots = DOMINATION_WORLDS[id].territories.filter(b => !(b.requires || []).length);
        assert.equal(roots.length, id === 'azaroth' ? 4 : 1, `${id}: bases iniciais`);
    }
});

t('rival não bloqueia requisito: a próxima vila neutra abre sem atacá-lo', () => {
    localStorage.clear();
    localStorage.setItem('pocketStory', JSON.stringify(Object.fromEntries(
        DOMINATION_WORLD_ORDER.map(id => [id, 20])
    )));
    assert.equal(startDomination('silversword').ok, true);
    // Silversword tem só uma base inicial: se um rival a ocupa, era obrigatório atacá-lo.
    const root = DOMINATION_WORLDS.silversword.territories.find(b => !(b.requires || []).length);
    const next = DOMINATION_WORLDS.silversword.territories.find(b => (b.requires || []).includes(root.id));
    assert.ok(root && next, 'a raiz precisa ter uma vila seguinte');

    assert.equal(requirementsMet('silversword', next.id), false);
    assert.equal(canConquer(next.id).reason, 'requires');

    const rivals = [
        { domination: { holds: [{ id: root.id }, { id: root.id }] } },
        { domination: { conquered: ['base_antiga', root.id] } }
    ];
    const held = rivalHeldTerritories(rivals);
    assert.equal(held.filter(id => id === root.id).length, 1, 'id do rival sem duplicata');
    assert.ok(held.includes('base_antiga'), 'formato legado conquered[] também é lido');
    assert.equal(requirementsMet('silversword', next.id, { rivalTerritories: held }), true);
    assert.equal(canConquer(next.id, { rivalTerritories: held }).ok, true);

    // O território na mão do rival continua sendo ataque, nunca conquista neutra.
    assert.equal(canConquer(root.id, { heldBy: ['rival-uid'], rivalTerritories: held }).reason, 'rival');

    // A vitória na vila liberada é registrada normalmente na resolução da conquista.
    const r = conquerTerritory(next.id, Date.now(), () => 0.99, { rivalTerritories: held });
    assert.equal(r.ok, true);
    assert.equal(getProfile().domination.territories[next.id].conquered, true);
});

t('perda grava lápide maior que o estado e reconquista com relógio atrasado supera a lápide', () => {
    localStorage.clear();
    localStorage.setItem('pocketStory', JSON.stringify(Object.fromEntries(
        DOMINATION_WORLD_ORDER.map(id => [id, 20])
    )));
    assert.equal(startDomination('azaroth').ok, true);
    const root = DOMINATION_WORLDS.azaroth.territories.find(b => !(b.requires || []).length);
    const first = conquerTerritory(root.id, 1000, () => 0.99);
    assert.equal(first.ok, true);
    let p = getProfile();
    assert.equal(p.domination.territories[root.id].stateAt, 1000, 'conquista grava stateAt');

    // Coleta/guarda avançam o estado do território.
    collectTerritory(root.id, 4000);
    p = getProfile();
    assert.equal(p.domination.territories[root.id].stateAt, 4000, 'coleta atualiza stateAt');

    // Perda com relógio atrasado em relação ao último estado: a lápide não pode ficar mais velha.
    const lostAt = markTerritoryLost(p, root.id, 3000);
    assert.ok(lostAt >= 4000, 'lápide cobre o último estado conhecido');
    assert.equal(p.domination.territories[root.id], undefined);
    assert.equal(p.domination.lostTerritories[root.id], lostAt);
    saveProfile(p);

    // Reconquista com relógio ainda atrasado: o novo estado precisa superar a lápide.
    const second = conquerTerritory(root.id, 2000, () => 0.99);
    assert.equal(second.ok, true);
    const after = getProfile().domination;
    assert.equal(after.lostTerritories[root.id], undefined, 'reconquista limpa o túmulo');
    assert.ok(after.territories[root.id].conqueredAt > lostAt, 'posse nova é mais nova que a lápide');
    assert.ok(after.territories[root.id].stateAt > lostAt, 'stateAt novo é mais novo que a lápide');
});

console.log('\nDominação: bases, regiões, artefatos e emboscadas ok');
