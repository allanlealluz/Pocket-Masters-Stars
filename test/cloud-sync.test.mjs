// node test/cloud-sync.test.mjs — decisão de sincronização do perfil entre aparelhos.
import assert from 'node:assert/strict';
import { SYNC_KEYS, SAVE_SCHEMA, BASE_SCHEMA, schemaOf, isNewerSchema, remoteTime, readSync, markDirty, markSynced,
    clearSync, resolveIncoming, mergeProfileCounters, mergeProfileForPush, mergeStory, mergeForPush, mergeBase }
    from '../js/data/cloud-sync.js';
import { bury, buriedAt, isBuried, mergeGraves } from '../js/core/graves.js';

const store = new Map();
const storage = {
    getItem: (k) => store.has(k) ? store.get(k) : null,
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear()
};
const state = (o = {}) => ({
    owner: 'uid1', uid: 'uid1', dirty: true, dirtyAt: 5000, syncedAt: 4000, remoteAt: 4000,
    ...o
});

// --- relógios aceitos (Timestamp do Firestore, Date, número e objeto seconds) ---
assert.equal(remoteTime(1234), 1234);
assert.equal(remoteTime(new Date(1234)), 1234);
assert.equal(remoteTime({ toMillis: () => 1234 }), 1234);
assert.equal(remoteTime({ seconds: 1, nanoseconds: 234000000 }), 1234);
assert.equal(remoteTime('1970-01-01T00:00:01.234Z'), 1234);
assert.equal(remoteTime(null), 0);
console.log('ok - updatedAt convertido para milissegundos');

// --- marcas no localStorage ---
store.clear();
markDirty(storage, 1000);
assert.deepEqual(readSync(storage, 'uid1'), {
    owner: null, uid: 'uid1', dirty: true, dirtyAt: 1000, syncedAt: 0, remoteAt: 0
});
markSynced(storage, { at: 2000, remoteAt: 1800 });
assert.deepEqual(readSync(storage, 'uid1'), {
    owner: null, uid: 'uid1', dirty: false, dirtyAt: 0, syncedAt: 2000, remoteAt: 1800
});
clearSync(storage);
assert.equal(store.size, 0);
console.log('ok - marcas de sujo/sincronizado gravadas e limpas');

// --- cache de outra conta nunca é enviado para a conta atual ---
assert.equal(resolveIncoming(state({ owner: 'outra' }), 9999), 'pull');
// cache limpo: a nuvem manda
assert.equal(resolveIncoming(state({ dirty: false }), 9999), 'pull');
// save antigo sem relógios: mantém o legado (pendente local vence)
assert.equal(resolveIncoming(state({ syncedAt: 0, remoteAt: 0 }), 9999), 'push');
assert.equal(resolveIncoming(state({ dirtyAt: 0 }), 9999), 'push');
assert.equal(resolveIncoming(state(), 0), 'push');
console.log('ok - conta trocada, cache limpo e saves legados');

// --- alteração local depois da última sincronização vence ---
// sincronizado aos 4000 (nuvem marcava 4000); alteração local aos 5000; nuvem ainda em 4000.
assert.equal(resolveIncoming(state(), 4000), 'push');
// nuvem atualizada aos 4500 (outro aparelho), antes da alteração local aos 5000: local vence.
assert.equal(resolveIncoming(state(), 4500), 'push');
// nuvem atualizada aos 6000 (faculdade), depois da alteração antiga de casa aos 5000: nuvem vence.
assert.equal(resolveIncoming(state(), 6000), 'pull');
console.log('ok - conflito resolvido pela marca de tempo, não pela flag pocketDirty');

// --- merge protege vitórias/recordes e a run ativa contra cache antigo ---
const hunt = (wins, seen = wins, best = 40000) => ({ wins, losses: 2, seen: { boss_ganesha: seen }, best: { boss_ganesha: best } });
let m = mergeProfileCounters({ bossHunt: hunt(40, 40, 65000) }, { bossHunt: hunt(65) });
assert.equal(m.changed, false, 'nuvem já tem o maior progresso: nada a recuperar');
assert.equal(m.profile.bossHunt.wins, 65);
assert.equal(m.profile.bossHunt.seen.boss_ganesha, 65);
assert.equal(m.profile.bossHunt.best.boss_ganesha, 40000);

m = mergeProfileCounters({ bossHunt: hunt(70, 70, 30000) }, { bossHunt: hunt(65) });
assert.equal(m.changed, true);
assert.equal(m.profile.bossHunt.wins, 70);
assert.equal(m.profile.bossHunt.seen.boss_ganesha, 70);
assert.equal(m.profile.bossHunt.best.boss_ganesha, 30000, 'melhor tempo é o menor');

m = mergeProfileCounters({ bossHunt: { best: { boss_ganesha: 0 } } }, { bossHunt: hunt(65) });
assert.equal(m.profile.bossHunt.best.boss_ganesha, 40000, 'tempo zerado não é recorde');
console.log('ok - vitórias e recordes nunca voltam');

const run = (startedAt, worldId = 'azaroth') => ({ worldId, startedAt, territories: {} });
m = mergeProfileCounters({ domination: null, dominationEndedAt: 100 }, { domination: run(200) });
assert.equal(m.profile.domination.worldId, 'azaroth', 'run nova da nuvem vence cache antigo');
m = mergeProfileCounters({ domination: null, dominationEndedAt: 300 }, { domination: run(200) });
assert.equal(m.profile.domination, null, 'abandonar explícito não é revivido');
assert.equal(m.profile.dominationEndedAt, 300);
m = mergeProfileCounters({ domination: run(300, 'midgard') }, { domination: run(200, 'azaroth') });
assert.equal(m.profile.domination.worldId, 'midgard');
console.log('ok - dominação respeita a run mais nova e o túmulo do abandonar');

// --- mesma run nos dois aparelhos: o progresso de bases nunca volta ---
const sameRun = (territories, lostTerritories = {}) => ({ worldId: 'azaroth', startedAt: 700, territories, lostTerritories });
const held = (at) => ({ conquered: true, conqueredAt: at, garrison: [], lastCollect: at });
m = mergeProfileCounters(
    { domination: sameRun({ vila: held(900) }) },
    { domination: sameRun({}) }
);
assert.ok(m.profile.domination.territories.vila, 'base conquistada localmente não é apagada por cache remoto da mesma run');
assert.equal(m.changed, true, 'recuperação precisa ser reenviada');

m = mergeProfileCounters(
    { domination: sameRun({ vila: held(700) }, { vila: 1000 }) },
    { domination: sameRun({ vila: held(900) }) }
);
assert.equal(m.profile.domination.territories.vila, undefined, 'perda legítima não ressuscita');

m = mergeProfileCounters(
    { domination: sameRun({ vila: held(900) }, { vila: 800 }) },
    { domination: sameRun({ vila: held(1000) }) }
);
assert.equal(m.profile.domination.territories.vila.conqueredAt, 1000, 'reconquista legítima é mais nova que o túmulo');
console.log('ok - bases da mesma run não voltam, mas perdas e reconquistas respeitam o tempo');

// --- coleção: união por id, sem apagar personagens de nenhum dos lados ---
const entry = (lv, xp = 0, spent = 0, awake = 0) => ({
    r: 'normal', lv, xp, spent: { vida: spent, atq: 0, esq: 0, crit: 0 },
    ...(awake ? { awake: { '0': 'despertar' } } : {})
});
const localChars = { gal_sal: entry(4, 10, 3), jury_matsuda: entry(2), comum: entry(1) };
const remoteChars = { comum: entry(3, 5, 2) };
m = mergeProfileCounters({ chars: localChars, coins: 50 }, { chars: remoteChars, coins: 10 });
assert.equal(m.changed, true, 'personagens recuperados precisam ser reenviados à nuvem');
assert.equal(m.profile.coins, 10, 'campos comuns continuam sendo decididos pela nuvem');
assert.equal(Object.keys(m.profile.chars).length, 3);
assert.equal(m.profile.chars.gal_sal.lv, 4, 'personagem que só o cache tinha volta');
assert.equal(m.profile.chars.jury_matsuda.lv, 2);
assert.equal(m.profile.chars.comum.lv, 3, 'em id repetido, o maior progresso vence');

m = mergeProfileCounters({ chars: { heroi: entry(5, 0, 0, 1) } }, { chars: { heroi: entry(5, 9, 4) } });
assert.equal(Object.keys(m.profile.chars.heroi.awake).length, 1, 'despertar conta como progresso');
m = mergeProfileCounters({ chars: { heroi: entry(5, 1, 1) } }, { chars: { heroi: entry(5, 1, 1) } });
assert.equal(m.changed, false, 'empate não gera push desnecessário');

// --- pontos: resetar/distribuir de novo (pointsAt mais novo) vence pontos antigos da nuvem ---
const ptsEntry = (lv, spent, pointsAt, xp = 0) => ({
    r: 'normal', lv, xp, spent, ...(pointsAt ? { pointsAt } : {})
});
const zeroSpent = { vida: 0, atq: 0, esq: 0, crit: 0 };
m = mergeProfileCounters(
    { chars: { heroi: ptsEntry(5, zeroSpent, 2000) } },
    { chars: { heroi: ptsEntry(5, { vida: 4, atq: 0, esq: 0, crit: 0 }) } }
);
assert.equal(m.profile.chars.heroi.spent.vida, 0, 'reset mais novo não é desfeito pelo spent antigo da nuvem');
assert.equal(m.profile.chars.heroi.pointsAt, 2000);
m = mergeProfileForPush(
    { chars: { heroi: ptsEntry(5, zeroSpent, 2000) } },
    { chars: { heroi: ptsEntry(5, { vida: 4, atq: 0, esq: 0, crit: 0 }) } }
);
assert.equal(m.profile.chars.heroi.spent.vida, 0, 'push também mantém o reset local');
assert.equal(m.changed, false, 'reset já é o estado local: não precisa reescrever por conflito');

m = mergeProfileCounters(
    { chars: { heroi: ptsEntry(5, { vida: 1, atq: 0, esq: 0, crit: 0 }, 2000) } },
    { chars: { heroi: ptsEntry(5, { vida: 0, atq: 1, esq: 0, crit: 0 }, 1000) } }
);
assert.equal(m.profile.chars.heroi.spent.vida, 1, 'redistribuir com o mesmo total mantém a alocação mais nova');
assert.equal(m.profile.chars.heroi.spent.atq, 0);

m = mergeProfileCounters(
    { chars: { heroi: ptsEntry(5, zeroSpent, 2000) } },
    { chars: { heroi: ptsEntry(6, { vida: 2, atq: 0, esq: 0, crit: 0 }, 1000) } }
);
assert.equal(m.profile.chars.heroi.lv, 6, 'nível maior da nuvem é preservado');
assert.equal(m.profile.chars.heroi.spent.vida, 0, 'mas os pontos continuam vindo do reset mais novo');
assert.ok(!m.profile.chars.heroi.pointsAt || m.profile.chars.heroi.pointsAt === 2000);
console.log('ok - pull não apaga personagens e preserva o maior progresso por id (incluindo resets de pontos)');

// --- push: o cache local é a base, a nuvem só recupera contadores ---
m = mergeProfileForPush({ coins: 999, bossHunt: hunt(40, 40, 65000) }, { coins: 1, bossHunt: hunt(65) });
assert.equal(m.changed, true);
assert.equal(m.profile.coins, 999, 'push não pode apagar moedas/personagens locais');
assert.equal(m.profile.bossHunt.wins, 65);
assert.equal(m.profile.bossHunt.seen.boss_ganesha, 65);
assert.equal(m.profile.bossHunt.best.boss_ganesha, 40000);

m = mergeProfileForPush({ bossHunt: hunt(70, 70, 30000) }, { bossHunt: hunt(65) });
assert.equal(m.changed, false);
assert.equal(m.profile.bossHunt.wins, 70);
assert.equal(m.profile.bossHunt.best.boss_ganesha, 30000);

m = mergeProfileForPush({ domination: run(100) }, { domination: null, dominationEndedAt: 200 });
assert.equal(m.profile.domination, null, 'túmulo remoto mais novo limpa run antiga no push');
assert.equal(m.changed, true);
console.log('ok - push preserva o cache local e recupera só o progresso protegido');

m = mergeProfileForPush(
    { coins: 999, chars: { gal_sal: entry(2) } },
    { coins: 1, chars: { gal_sal: entry(6), jury_matsuda: entry(1) } }
);
assert.equal(m.changed, true);
assert.equal(m.profile.coins, 999, 'moedas locais continuam intactas');
assert.equal(m.profile.chars.gal_sal.lv, 6, 'nuvem não pode rebaixar progresso local');
assert.equal(m.profile.chars.jury_matsuda.lv, 1, 'personagem que só a nuvem tinha entra no push');
console.log('ok - push também unia a coleção por id');

// --- pocketStory: progresso é monótono, o lado mais novo manda nos campos comuns ---
const storyLocal = { azaroth: 12, ch2Bosses: { 'azaroth-20': true } };
const storyRemote = { azaroth: 15, midgard: 3, ch2Bosses: { 'midgard-20': true } };
assert.deepEqual(mergeStory(storyLocal, storyRemote), {
    azaroth: 15, midgard: 3, ch2Bosses: { 'azaroth-20': true, 'midgard-20': true }
});
console.log('ok - fases e eventos do História sobem, nunca voltam');

// --- reconciliação antes do push quando outro aparelho gravou ---
const syncState = state();
let p = mergeForPush(
    { profile: { coins: 9, bossHunt: hunt(40, 40) }, story: { azaroth: 3 } },
    { profile: { coins: 1, bossHunt: hunt(65) }, story: { azaroth: 5 }, updatedAt: 4500 },
    syncState
);
assert.equal(p.external, true);
assert.equal(p.decision, 'push', 'alteração local (5000) é mais nova que a nuvem (4500)');
assert.equal(p.profile.coins, 9);
assert.equal(p.profile.bossHunt.wins, 65);
assert.equal(p.story.azaroth, 5);

p = mergeForPush(
    { profile: { coins: 9, bossHunt: hunt(70, 70), chars: { gal_sal: entry(3) } }, story: { azaroth: 3 } },
    { profile: { coins: 1, bossHunt: hunt(65), chars: { jury_matsuda: entry(2) } }, story: { azaroth: 5 }, updatedAt: 6000 },
    syncState
);
assert.equal(p.decision, 'pull', 'nuvem (6000) é mais nova que a alteração local (5000)');
assert.equal(p.profile.coins, 1, 'lado mais novo decide campos comuns');
assert.equal(p.profile.bossHunt.wins, 70, 'recorde nunca volta');
assert.equal(p.profile.chars.gal_sal.lv, 3, 'mesmo no pull, personagem do cache sobrevive');
assert.equal(p.profile.chars.jury_matsuda.lv, 2);
assert.equal(p.story.azaroth, 5);

p = mergeForPush({ profile: { coins: 9 } }, { profile: { coins: 1 }, updatedAt: 4000 }, syncState);
assert.equal(p.external, false, 'nuvem igual à última equalização: nada a reconciliar');
assert.equal(p.profile.coins, 9);
console.log('ok - push reconcilia com a nuvem antes de gravar');

// --- Coliseu: a run mais avançada não pode voltar por cache antigo ---
const coliseuLocal = { coliseu: { fight: 16, cycle: 0, wins: 15, losses: 0, bestFight: 16, champions: ['camp_x'], lastRule: null } };
const coliseuRemote = { coliseu: { fight: 15, cycle: 0, wins: 14, losses: 0, bestFight: 15, champions: [], lastRule: null } };
m = mergeProfileCounters({ coliseu: coliseuLocal.coliseu }, coliseuRemote);
assert.equal(m.profile.coliseu.fight, 16, 'run local mais avançada sobrevive no pull');
assert.equal(m.profile.coliseu.wins, 15);
assert.deepEqual(m.profile.coliseu.champions, ['camp_x']);
assert.ok(m.changed, 'recuperação do Coliseu precisa ser reenviada');

m = mergeProfileCounters(coliseuRemote, coliseuLocal);
assert.equal(m.profile.coliseu.fight, 16, 'run da nuvem mais avançada também é usada no pull');
assert.equal(m.profile.coliseu.wins, 15);

m = mergeProfileForPush({ coins: 1, coliseu: coliseuRemote.coliseu }, { coins: 2, coliseu: coliseuLocal.coliseu });
assert.equal(m.profile.coliseu.fight, 16, 'push também pega a run mais avançada do remoto');
assert.ok(m.changed, 'recuperação do Coliseu no push precisa sinalizar mudança');

// --- Abismo: o registro de runs é unido sem voltar perdas ---
const abismoLocal = { abismo: { best: 30, runs: 2, paidRuns: ['run_1'], lastLevel: 5, lastReason: 'ok', lastAt: 900 } };
const abismoRemote = { abismo: { best: 25, runs: 1, paidRuns: ['run_0'], lastLevel: 4, lastReason: 'ok', lastAt: 500 } };
m = mergeProfileCounters({ abismo: abismoLocal.abismo }, abismoRemote);
assert.equal(m.profile.abismo.best, 30, 'best do local vence');
assert.equal(m.profile.abismo.runs, 2, 'runs do local vence');
assert.deepEqual(m.profile.abismo.paidRuns.sort(), ['run_0', 'run_1'], 'paidRuns são unidos');

m = mergeProfileForPush({ coins: 1, abismo: abismoRemote.abismo }, { coins: 2, abismo: abismoLocal.abismo });
assert.equal(m.profile.abismo.best, 30, 'push do Abismo também pega o melhor registro');
assert.equal(m.profile.abismo.runs, 2);
assert.ok(m.changed, 'recuperação do Abismo no push precisa sinalizar mudança');

// --- esquema: cliente antigo não envia por cima de save de esquema mais novo ---
assert.equal(SAVE_SCHEMA, 2);
assert.equal(schemaOf({ schema: 3 }), 3);
assert.equal(schemaOf({}), 0);
assert.equal(isNewerSchema({ schema: 3 }), true);
assert.equal(isNewerSchema({ schema: SAVE_SCHEMA }), false);
p = mergeForPush(
    { profile: { coins: 9 }, story: { azaroth: 3 } },
    { profile: { coins: 1 }, story: { azaroth: 8 }, updatedAt: 9000, schema: SAVE_SCHEMA + 1 },
    syncState
);
assert.equal(p.blocked, true, 'esquema mais novo bloqueia o push');
assert.equal(p.external, false);
assert.equal(p.profile.coins, 9, 'perfil local fica intocado');
assert.equal(p.story.azaroth, 3);
console.log('ok - save de esquema mais novo bloqueia cliente desatualizado');

// --- campos desconhecidos (versão mais nova) não somem no merge ---
const futuro = {
    coins: 1, skins: ['skin_remota'], incursions: { world: 'terra-2', refugees: ['r1'] },
    base: { vault: 70, guards: ['a'], marcadorNovo: { x: 1 } }
};
m = mergeProfileForPush({ coins: 999, skins: ['skin_local'], base: { vault: 5 } }, futuro);
assert.equal(m.profile.coins, 999, 'moedas locais continuam mandando no push');
assert.equal(m.profile.base.vault, 5);
assert.deepEqual(m.profile.base.guards, ['a'], 'campo só da nuvem preservado');
assert.deepEqual(m.profile.base.marcadorNovo, { x: 1 }, 'campo aninhado só da nuvem preservado');
assert.deepEqual(m.profile.incursions, { world: 'terra-2', refugees: ['r1'] }, 'seção nova da nuvem preservada');
assert.deepEqual([...m.profile.skins].sort(), ['skin_local', 'skin_remota'], 'skins são unidas');
assert.equal(m.changed, true);

m = mergeProfileCounters(
    { coins: 50, skins: ['skin_local'], incursions: { world: 'terra-1' } },
    { coins: 10, skins: ['skin_remota'], incursions: { world: 'terra-2' } }
);
assert.equal(m.profile.coins, 10, 'nuvem decide campos comuns no pull');
assert.deepEqual([...m.profile.skins].sort(), ['skin_local', 'skin_remota'], 'skins são unidas');
assert.deepEqual(m.profile.incursions, { world: 'terra-2' }, 'seção nova da nuvem fica com o valor dela');
console.log('ok - pull/push preservam campos que só um dos lados conhece');

// --- personagem: campos extras (marcas novas, refugiado, mundo) sobrevivem ao vencedor ---
m = mergeProfileCounters(
    { chars: { heroi: { ...entry(5, 1, 1), refugiadoDe: 'terra-2', mundoOrigem: 'terra-2' } } },
    { chars: { heroi: entry(7, 0, 0) } }
);
assert.equal(m.profile.chars.heroi.lv, 7, 'maior nível vence');
assert.equal(m.profile.chars.heroi.refugiadoDe, 'terra-2', 'campo extra do lado antigo não some');
assert.equal(m.profile.chars.heroi.mundoOrigem, 'terra-2');

m = mergeProfileForPush(
    { chars: { heroi: { ...entry(4), refugiadoDe: 'terra-1' } } },
    { chars: { heroi: { ...entry(7), refugiadoDe: 'terra-2' } } }
);
assert.equal(m.profile.chars.heroi.refugiadoDe, 'terra-2', 'nuvem com mais progresso traz o campo novo');
console.log('ok - campos extras do personagem não são apagados');

// --- lápides (graves): união por maior horário, nunca somem ---
assert.equal(mergeGraves({ 'world:terra-2': 100 }, { 'world:terra-2': 50, 'variant:x': 70 }).graves['world:terra-2'], 100);
m = mergeProfileForPush(
    { coins: 1, graves: { 'world:terra-2': 100 } },
    { coins: 2, graves: { 'world:terra-2': 300, 'variant:y': 250 } }
);
assert.equal(m.profile.graves['world:terra-2'], 300, 'maior horário vence');
assert.equal(m.profile.graves['variant:y'], 250, 'lápide só da nuvem entra no cache');
assert.equal(m.changed, true);

m = mergeProfileCounters(
    { coins: 1, graves: { 'world:terra-2': 500 } },
    { coins: 2, graves: { 'world:terra-2': 100 } }
);
assert.equal(m.profile.graves['world:terra-2'], 500, 'lápide local mais nova é recuperada no pull');
assert.equal(m.changed, true);

m = mergeProfileCounters(
    { chars: { heroi: entry(5) }, graves: { 'char:sumido': 400 } },
    { chars: { heroi: entry(6) } }
);
assert.equal(m.profile.graves['char:sumido'], 400, 'lápide não some quando o outro lado não a tem');

const g = { chars: {} };
bury(g, 'world', 'terra-2', 100);
assert.equal(isBuried(g, 'world', 'terra-2'), true);
assert.equal(isBuried(g, 'world', 'terra-2', 100), true);
assert.equal(isBuried(g, 'world', 'terra-2', 101), false, 'reconquista posterior à lápide é respeitada');
bury(g, 'world', 'terra-2', 50);
assert.equal(buriedAt(g, 'world', 'terra-2'), 100, 'lápide nunca volta no tempo');
assert.equal(isBuried(g, 'world', 'terra-1'), false);
console.log('ok - lápides são monotônicas e não ressuscitam no merge');

// --- story: booleanos e listas também só crescem ---
assert.deepEqual(mergeStory(
    { eventos: { incursao: { bosses: { 1: true }, cleared: 2 } } },
    { eventos: { incursao: { bosses: { 2: true }, cleared: 1, extra: ['a'] } } }
), { eventos: { incursao: { bosses: { 1: true, 2: true }, cleared: 2, extra: ['a'] } } });
console.log('ok - story/eventos também preservam booleanos e listas');

// --- Fortaleza/Dominação: versão pública, cofre/defesas por marca, invasões e artefatos ---
assert.equal(BASE_SCHEMA, 2);
let mb = mergeBase({ vault: 70, vaultAt: 100 }, { vault: 5, vaultAt: 500 });
assert.equal(mb.base.vault, 5, 'maior vaultAt vence, mesmo contra o lado vencedor do perfil');
assert.equal(mb.base.vaultAt, 500);
assert.equal(mb.changed, true);
mb = mergeBase({ vault: 70, vaultAt: 100 }, { vault: 5, vaultAt: 100 });
assert.equal(mb.base.vault, 70, 'empate no vaultAt fica com o lado vencedor');
assert.equal(mergeBase({ vault: 70 }, { vault: 5 }).base.vault, 70, 'sem marca vale o lado vencedor (legado)');
assert.equal(mergeBase({ vault: 5 }, { vault: 70 }).base.vault, 5);

mb = mergeBase(
    { fortressDefenses: [{ id: 'balista', durability: 100, maxDurability: 120 }], defenseAt: { balista: 100 } },
    { fortressDefenses: [{ id: 'balista', durability: 10, maxDurability: 120 }, { id: 'torre', durability: 50, maxDurability: 60 }],
      defenseAt: { balista: 300, torre: 200 } }
);
assert.deepEqual(mb.base.fortressDefenses.map(d => [d.id, d.durability]), [['balista', 10], ['torre', 50]],
    'defesas são unidas por id e a maior defenseAt decide');
assert.deepEqual(mb.base.defenseAt, { balista: 300, torre: 200 });
mb = mergeBase(
    { fortressDefenses: [], defenseAt: { balista: 400 } },
    { fortressDefenses: [{ id: 'balista', durability: 80, maxDurability: 120 }], defenseAt: { balista: 100 } }
);
assert.deepEqual(mb.base.fortressDefenses, [], 'remoção (lápide em defenseAt) vence instalação antiga');
assert.equal(mb.base.defenseAt.balista, 400);

mb = mergeBase(
    { raids: { won: 2, lost: 5, coinsLoot: 100 },
      raidLog: [{ at: 100, who: 'A', outcome: 'win', win: true }, { at: 300, who: 'C', outcome: 'win', win: true }],
      lastNpcRaidAt: 200, lastCatchup: { at: 50, raids: 1, coins: 10, damage: 4 }, pendingNpcRaid: { id: 'r1' } },
    { raids: { won: 4, lost: 1, coinsLoot: 250 },
      raidLog: [{ at: 200, who: 'B', outcome: 'loss', win: false }, { at: 300, who: 'C', outcome: 'win', win: true }],
      lastNpcRaidAt: 400, lastCatchup: { at: 70, raids: 2, coins: 20, damage: 8 }, pendingNpcRaid: { id: 'antiga' } }
);
assert.deepEqual(mb.base.raids, { won: 4, lost: 5, coinsLoot: 250 }, 'troféus/invasões só sobem');
assert.deepEqual(mb.base.raidLog.map(e => e.at), [300, 200, 100], 'histórico é unido, sem duplicar, mais novo primeiro');
assert.equal(mb.base.lastNpcRaidAt, 400);
assert.deepEqual(mb.base.lastCatchup, { at: 70, raids: 2, coins: 20, damage: 8 }, 'catch-up mais novo vence');
assert.deepEqual(mb.base.pendingNpcRaid, { id: 'r1' }, 'invasão pendente é decidida pelo lado vencedor');

const manyLog = Array.from({ length: 12 }, (_, i) => ({ at: i + 1, who: `P${i}`, outcome: 'win', win: true }));
mb = mergeBase({ raidLog: manyLog }, {});
assert.equal(mb.base.raidLog.length, 10, 'histórico de invasões fica limitado a 10');
assert.equal(mb.base.raidLog[0].at, 12);

mb = mergeBase(
    { lastCatchup: null, pendingNpcRaid: null },
    { lastCatchup: { at: 100, raids: 1 }, pendingNpcRaid: { id: 'velha' } }
);
assert.equal(mb.base.lastCatchup, null, 'catch-up já consumido no lado vencedor não ressuscita');
assert.equal(mb.base.pendingNpcRaid, null, 'invasão já resolvida no lado vencedor não ressuscita');

mb = mergeBase(
    { auxLost: ['x'], carry: ['x', 'y'], vaultAux: ['x', 'z'], exposed: ['x', 'w'], defenseAux: 'x' },
    {},
    { 'auxLost:x': 100, 'auxRecovered:x': 50 }
);
assert.deepEqual(mb.base.auxLost, ['x']);
assert.deepEqual(mb.base.carry, ['y'], 'artefato perdido sai da mochila');
assert.deepEqual(mb.base.vaultAux, ['z'], 'artefato perdido sai do cofre de artefatos');
assert.deepEqual(mb.base.exposed, ['w'], 'artefato perdido sai dos desprotegidos');
assert.equal(mb.base.defenseAux, null, 'artefato perdido sai da defesa');

mb = mergeBase(
    { auxLost: ['x'], carry: ['x'], defenseAux: 'x' },
    {},
    { 'auxLost:x': 100, 'auxRecovered:x': 200 }
);
assert.deepEqual(mb.base.auxLost, [], 'recuperação mais nova limpa auxLost');
assert.deepEqual(mb.base.carry, ['x']);
assert.equal(mb.base.defenseAux, 'x');

mb = mergeBase({ auxLost: ['x'] }, { auxLost: ['y'] }, {});
assert.deepEqual(mb.base.auxLost, ['x', 'y'], 'sem lápides, perda de qualquer lado continua valendo');

// Integração no perfil: aux, base e territórios (stateAt) no pull e no push.
m = mergeProfileCounters({ aux: ['a'], base: {} }, { aux: ['b'], base: {} });
assert.deepEqual([...m.profile.aux].sort(), ['a', 'b'], 'artefatos ganhos são unidos');
assert.equal(m.changed, true);

m = mergeProfileCounters(
    { aux: ['a'], base: { vault: 5, vaultAt: 500 }, graves: { 'auxLost:a': 100 } },
    { aux: ['b'], base: { vault: 70, vaultAt: 100, auxLost: ['a'], carry: ['a', 'b'], defenseAux: 'a' },
      graves: { 'auxLost:a': 100, 'auxRecovered:a': 500 } }
);
assert.equal(m.profile.base.vault, 5, 'pull também respeita o vaultAt mais novo do cache');
assert.deepEqual(m.profile.base.auxLost, [], 'lápide de recuperação unida ao merge da base limpa a perda');
assert.deepEqual(m.profile.base.carry, ['a', 'b']);
assert.deepEqual([...m.profile.aux].sort(), ['a', 'b']);

const runLocal = { domination: { worldId: 'azaroth', startedAt: 1000, territories: {
    t1: { conquered: true, conqueredAt: 1000, lastCollect: 1000, stateAt: 5000, campDestroyed: true }
}, lostTerritories: {} } };
const runRemote = { domination: { worldId: 'azaroth', startedAt: 1000, territories: {
    t1: { conquered: true, conqueredAt: 1000, lastCollect: 1000, stateAt: 2000, campDestroyed: false }
}, lostTerritories: {} } };
m = mergeProfileCounters(runLocal, runRemote);
assert.equal(m.profile.domination.territories.t1.campDestroyed, true, 'stateAt mais novo decide o estado do território');
assert.equal(m.profile.domination.territories.t1.stateAt, 5000);

m = mergeProfileCounters(
    { domination: { worldId: 'azaroth', startedAt: 1000, territories: { t1: { conquered: true, conqueredAt: 1000, stateAt: 5000 } }, lostTerritories: {} } },
    { domination: { worldId: 'azaroth', startedAt: 1000, territories: {}, lostTerritories: { t1: 6000 } } }
);
assert.equal(m.profile.domination.territories.t1, undefined, 'perda posterior ao estado vence no merge');

m = mergeProfileCounters(
    { domination: { worldId: 'azaroth', startedAt: 1000, territories: { t1: { conquered: true, conqueredAt: 1000, stateAt: 9001 } }, lostTerritories: {} } },
    { domination: { worldId: 'azaroth', startedAt: 1000, territories: {}, lostTerritories: { t1: 9000 } } }
);
assert.ok(m.profile.domination.territories.t1, 'reconquista com stateAt maior que a lápide sobrevive');
console.log('ok - Fortaleza/Dominação: versão, cofre, defesas, invasões, artefatos e territórios');

console.log('\ncloud-sync: tudo ok');
