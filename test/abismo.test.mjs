// node test/abismo.test.mjs — Modo Abismo: ritmo, rampa, tesouros, saque idempotente e fundo.
import assert from 'node:assert/strict';
import fs from 'node:fs';

const makeStore = () => {
    const m = new Map();
    return {
        getItem: k => (m.has(k) ? m.get(k) : null),
        setItem: (k, v) => m.set(k, String(v)),
        removeItem: k => m.delete(k),
        clear: () => m.clear()
    };
};
globalThis.localStorage = makeStore();
globalThis.sessionStorage = makeStore();
sessionStorage.setItem('pocketMode', 'abismo');

// buildAbismoWave() usa o catálogo de NPCs; em Node o db.js remoto não carrega, então o JSON local
// responde pelo fetch. Nenhum dado é escrito em rede.
const NPCS = JSON.parse(fs.readFileSync(new URL('../json/npcs.json', import.meta.url), 'utf8'));
globalThis.fetch = async (url) => String(url).includes('npcs.json')
    ? { ok: true, json: async () => NPCS }
    : { ok: false, status: 404 };

const {
    waveKind, difficulty, rampFighter, coinsForWave, xpForWave, dustForWave, treasureOptions, boostCounts,
    applyPassiveBoosts, applyTreasureBoost, applyImmediateBoost, buildOpponents, aliveTeamSize, CYCLE_LEN
} = await import('../js/modes/abismo.js');
const {
    startRun, writeRun, getRun, getNow, markAbismoWave, recordAbismoWin, chooseAbismoTreasure,
    settleAbismoRun, buildAbismoWave, closeAbismoRun, loadAbismoBosses
} = await import('../js/modes/abismo-run.js');
const { getProfile } = await import('../js/core/save.js');
const { makeRng } = await import('../js/engine/rng.js');
const { ARENA_BGS, resolveArenaBg } = await import('../js/data/arena-bg.js');

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok -', name); };
const ta = async (name, fn) => { await fn(); n++; console.log('ok -', name); };
const fighter = (id, hp = 100, extra = {}) => ({
    id, name: id, rarity: 'normal', level: 1, role: 'X', types: ['Y'], image: '',
    hp, maxHp: hp, alive: hp > 0, atk: 10, crit: 0, eva: 0, skills: [], ...extra
});
const pool = ['normal', 'normal', 'rare', 'rare', 'epic', 'epic', 'legendary', 'legendary']
    .map((r, i) => ({ ...fighter(`pool${i}`), rarity: r }));

t('ritmo: 1-4 normais, 5 elite, 6-9 normais, 10 chefe + tesouro', () => {
    const kinds = Array.from({ length: 21 }, (_, i) => waveKind(i + 1));
    assert.deepEqual(kinds.slice(0, 10), ['normal', 'normal', 'normal', 'normal', 'elite', 'normal', 'normal', 'normal', 'normal', 'boss']);
    assert.equal(kinds[10], 'normal');
    assert.equal(kinds[19], 'boss');      // nível 20
    assert.equal(kinds[20], 'normal');    // nível 21: ciclo recomeçou
    assert.equal(CYCLE_LEN, 10);
});

t('aquecimento e dificuldade própria: nível base sobe por onda, não pelo time', () => {
    assert.deepEqual([1, 2, 3, 4, 5, 6, 10, 11, 16, 20].map(n => difficulty(n).baseLevel), [1, 1, 2, 2, 3, 3, 5, 6, 8, 10]);
    assert.deepEqual([1, 2, 3, 4].map(n => difficulty(n).warmupCount), [1, 2, 3, null]);
    assert.equal(difficulty(1).aiLevel, 1);
    assert.equal(difficulty(2).aiLevel, 1);
    assert.equal(difficulty(3).aiLevel, 2);
    assert.equal(difficulty(5).aiLevel, 3);
    assert.deepEqual([1, 4, 5, 10, 18, 30].map(n => difficulty(n).rarity),
        ['normal', 'normal', 'rare', 'epic', 'legendary', 'legendary']);
    assert.equal(difficulty(200).baseLevel, 30, 'teto de nível base');
    assert.ok(difficulty(20).mult > difficulty(10).mult);
    assert.ok(difficulty(20).mult > difficulty(1).mult);
    assert.ok(difficulty(200).mult <= 2.2);
    const scaled = rampFighter(fighter('x', 100, { atk: 100, crit: 50, eva: 50 }), 2.2);
    assert.equal(scaled.maxHp, 220);
    assert.equal(scaled.atk, 220);
    assert.ok(scaled.crit <= 60 && scaled.eva <= 60, `crítico/esquiva precisam ter teto: ${scaled.crit}/${scaled.eva}`);
});

t('número de inimigos não muda com o nível do time; nível/raridade vêm da onda', () => {
    const low = [fighter('a'), fighter('b')];
    const high = [fighter('a', 100, { level: 30, rarity: 'legendary' }), fighter('b', 100, { level: 30, rarity: 'legendary' })];
    for (const level of [1, 4, 5, 10]) {
        const a = buildOpponents({ pool, team: low, rng: makeRng(7), level });
        const b = buildOpponents({ pool, team: high, rng: makeRng(7), level });
        assert.equal(a.length, b.length, `quantidade na onda ${level}`);
        assert.deepEqual(a.map(f => f.level), b.map(f => f.level), `nível na onda ${level}`);
        assert.deepEqual(a.map(f => f.rarity), b.map(f => f.rarity), `raridade na onda ${level}`);
    }
});

t('recompensa: chefe > elite > normal; cofre do tesouro dá +20%; XP e poeira nos marcos', () => {
    const base = coinsForWave({ level: 7, kind: 'normal', teamSize: 3 });
    assert.ok(coinsForWave({ level: 7, kind: 'elite', teamSize: 3 }) > base);
    assert.ok(coinsForWave({ level: 7, kind: 'boss', teamSize: 3 }) > coinsForWave({ level: 7, kind: 'elite', teamSize: 3 }));
    assert.ok(coinsForWave({ level: 1, kind: 'normal', teamSize: 3 }) < base);
    assert.equal(coinsForWave({ level: 7, kind: 'normal', teamSize: 3, boosts: ['tesouro'] }), Math.round(base * 1.2));
    // XP por personagem segue a mesma hierarquia e cresce com a onda.
    const xpBase = xpForWave({ level: 7, kind: 'normal', teamSize: 3 });
    assert.ok(xpForWave({ level: 7, kind: 'elite', teamSize: 3 }) > xpBase);
    assert.ok(xpForWave({ level: 10, kind: 'boss', teamSize: 3 }) > xpForWave({ level: 7, kind: 'elite', teamSize: 3 }));
    assert.ok(xpForWave({ level: 20, kind: 'boss', teamSize: 3 }) > xpForWave({ level: 10, kind: 'boss', teamSize: 3 }));
    // Poeira: ondas normais não dão; elite 1; chefe 2.
    assert.equal(dustForWave({ kind: 'normal' }), 0);
    assert.equal(dustForWave({ kind: 'elite' }), 1);
    assert.equal(dustForWave({ kind: 'boss' }), 2);
});

t('tesouro: 3 opções sem repetir, Renascimento só com aliado caído, tetos respeitados', () => {
    const opts = treasureOptions([], [fighter('a')]);
    assert.equal(opts.length, 3);
    assert.equal(new Set(opts.map(o => o.id)).size, 3);
    assert.ok(opts.every(o => o.id && o.name && o.desc));
    assert.ok(!opts.some(o => o.id === 'ressurreicao'), 'sem caído não deve oferecer Renascimento');
    const withFallen = treasureOptions([], [fighter('a'), fighter('b', 0)], makeRng(2));
    assert.ok(withFallen.some(o => o.id === 'ressurreicao'), 'com caído deve poder oferecer Renascimento');
    const capped = ['vitalidade', 'vitalidade', 'vitalidade', 'vitalidade', 'furia', 'furia', 'furia', 'furia',
        'precisao', 'precisao', 'precisao', 'precisao', 'agilidade', 'agilidade', 'agilidade', 'agilidade',
        'energia', 'energia', 'energia', 'recarga', 'recarga', 'recarga', 'tesouro', 'tesouro', 'tesouro'];
    assert.equal(boostCounts(capped).vitalidade, 4);
    assert.ok(!treasureOptions(capped, [fighter('a')]).some(o => o.id === 'vitalidade'));
    assert.ok(treasureOptions(capped, [fighter('a')]).length >= 1);
});

t('reforços passivos entram uma vez por stack (não reaproveitam o mesmo lutador)', () => {
    const f = fighter('a', 100, { atk: 10, skills: [{ name: 'x', cooldown: 10 }] });
    const team = [f];
    applyPassiveBoosts(team, ['furia', 'furia']);
    const atk2 = f.atk;
    assert.equal(atk2, Math.round(10 * 1.12 * 1.12));
    applyPassiveBoosts(team, ['furia', 'furia']);
    assert.equal(f.atk, atk2, 'reaplicar os mesmos stacks não pode subir o atk de novo');
    applyPassiveBoosts(team, ['furia', 'furia', 'furia']);
    assert.equal(f.atk, Math.round(atk2 * 1.12));
    assert.ok(f._abismoApplied.furia === 3);
});

t('tesouro de status: Fúria/Vitalidade/Precisão/Agilidade/Recarga aplicam na escolha', () => {
    const f = fighter('a', 100, { atk: 10, crit: 0, eva: 0, skills: [{ name: 'x', cooldown: 10 }] });
    const team = [f];

    const atk = applyTreasureBoost(team, 'furia');
    assert.equal(atk.applied, true);
    assert.equal(atk.before[0].value, 10);
    assert.equal(atk.after[0].value, 11);
    assert.equal(f.atk, 11);
    applyPassiveBoosts(team, ['furia']);
    assert.equal(f.atk, 11, 'a próxima onda não reaplica o stack');

    const hp = applyTreasureBoost(team, 'vitalidade', ['furia']);
    assert.equal(hp.label, 'Vida máxima');
    assert.equal(f.maxHp, 115);
    assert.equal(f.hp, 115, 'Vitalidade também cura da mesma quantia');

    const crit = applyTreasureBoost(team, 'precisao', ['furia', 'vitalidade']);
    assert.equal(crit.stat, 'crit');
    assert.equal(f.crit, 8);
    const eva = applyTreasureBoost(team, 'agilidade', ['furia', 'vitalidade', 'precisao']);
    assert.equal(f.eva, 8);
    const cd = applyTreasureBoost(team, 'recarga', ['furia', 'vitalidade', 'precisao', 'agilidade']);
    assert.equal(cd.stat, 'cooldown');
    assert.equal(f.skills[0].cooldown, 9);

    applyPassiveBoosts(team, ['furia', 'vitalidade', 'precisao', 'agilidade', 'recarga']);
    assert.deepEqual([f.atk, f.maxHp, f.crit, f.eva, f.skills[0].cooldown], [11, 115, 8, 8, 9]);
});

t('tesouros do Abismo: aplicam também em wrappers Player->Fighter', () => {
    const f = fighter('a', 80, { maxHp: 100, atk: 10, crit: 0, eva: 0, skills: [{ name: 'x', cooldown: 10 }] });
    const team = [{ fighter: f }];
    const cd = applyTreasureBoost(team, 'recarga');
    assert.equal(cd.applied, true);
    assert.equal(cd.before[0].value, 10);
    assert.equal(cd.after[0].value, 9);
    assert.equal(f.skills[0].cooldown, 9);
    const heal = applyImmediateBoost([{ fighter: fighter('b', 40, { maxHp: 100 }) }], 'remediar');
    assert.equal(heal.healed, 35);
    const dead = fighter('c', 0, { maxHp: 100 });
    const rev = applyImmediateBoost([{ fighter: dead }], 'ressurreicao');
    assert.equal(rev.revived, dead);
    assert.equal(dead.hp, 50);
});

t('saque: lutadores caídos não contam como time cheio', () => {
    assert.equal(aliveTeamSize([fighter('a'), fighter('b', 0), fighter('c')]), 2);
    assert.equal(aliveTeamSize([fighter('a', 0)]), 1, 'time todo caído ainda paga o mínimo');
    assert.equal(aliveTeamSize([]), 1);
});

t('tesouro imediato: Remédio cura vivos e Renascimento levanta caído', () => {
    const alive = fighter('a', 40, { maxHp: 100 });
    const dead = fighter('b', 0, { maxHp: 100 });
    const heal = applyImmediateBoost([alive, dead], 'remediar');
    assert.equal(heal.healed, 35);
    assert.equal(alive.hp, 75);
    assert.equal(dead.hp, 0, 'Remédio não ressuscita');
    const revive = applyImmediateBoost([alive, dead], 'ressurreicao');
    assert.equal(revive.revived, dead);
    assert.equal(dead.hp, 50);
    assert.ok(dead.hp > 0, 'renascido precisa voltar a ter vida (alive é derivado de hp)');
});

t('montagem: só lutadores vivos chamam inimigos; elite traz +1 adversário', () => {
    const team = [fighter('a'), fighter('b', 0), fighter('c')];
    const rng = makeRng(1);
    assert.equal(buildOpponents({ pool, team, rng, level: 1 }).length, 1, 'onda 1: um adversário');
    assert.equal(buildOpponents({ pool, team, rng, level: 2 }).length, 2, 'onda 2: dois adversários');
    assert.equal(buildOpponents({ pool, team, rng, level: 4 }).length, 2, 'onda 4: time inteiro');
    assert.equal(buildOpponents({ pool, team, rng, level: 5 }).length, 3, 'elite: +1 adversário');
    const allDead = buildOpponents({ pool, team: [fighter('x', 0)], rng, level: 1 });
    assert.equal(allDead.length, 1, 'time todo caído ainda monta um adversário para encerrar a run');
});

await ta('fundo: imagem enviada cadastrada no catálogo e forçada em ondas normais e de chefe', async () => {
    const def = resolveArenaBg('abismo');
    assert.equal(def.img, 'img/fundos/abismo-generic.png');
    assert.ok(fs.existsSync(new URL('../img/fundos/abismo-generic.png', import.meta.url)), 'arquivo do fundo não existe');
    assert.equal(ARENA_BGS.abismo.name, 'Abismo');
    const run = { ...startRun(), level: 1 };
    const normal = await buildAbismoWave({ run, team: [fighter('a')], catalog: [], seed: 3 });
    assert.equal(normal.bg, 'abismo');
    assert.equal(normal.kind, 'normal');
    const boss = { ...fighter('fake_boss', 500), rarity: 'legendary', name: 'Chefe de teste', source: 'bosshunt' };
    const bossWave = await buildAbismoWave({ run: { ...run, level: 10 }, team: [fighter('a')], catalog: [], bossPool: [boss], seed: 3 });
    assert.equal(bossWave.bg, 'abismo', 'chefe não pode trocar o fundo da arena');
    assert.equal(bossWave.kind, 'boss');
    assert.equal(bossWave.teamB.length, 1);
});

await ta('chefe: escala pelo nível base do Abismo, não pelo nível da coleção', async () => {
    const boss = { ...fighter('fake_boss', 500), rarity: 'legendary', name: 'Chefe de teste', source: 'bosshunt' };
    const base = { ...startRun(), level: 10 };
    const low = await buildAbismoWave({ run: base, team: [fighter('a', 100, { level: 1 })], catalog: [], bossPool: [boss], seed: 3 });
    const high = await buildAbismoWave({ run: base, team: [fighter('a', 100, { level: 30, rarity: 'legendary' })], catalog: [], bossPool: [boss], seed: 3 });
    assert.equal(low.avgLv, difficulty(10).baseLevel);
    assert.equal(high.avgLv, low.avgLv);
    assert.equal(high.teamB[0].maxHp, low.teamB[0].maxHp);
    assert.equal(high.teamB[0].atk, low.teamB[0].atk);
    assert.match(high.title, /inimigos nível 5/);
});

await ta('chefe da História: arauto traz papel/elemento do catálogo de NPCs (HUD não quebra)', async () => {
    // O catálogo passado pelo seletor tem só personagens; os arautos do Cap. 1 são NPCs.
    const chars = JSON.parse(fs.readFileSync(new URL('../json/personagens.json', import.meta.url), 'utf8'));
    const bossPool = await loadAbismoBosses(chars);
    const history = bossPool.filter(b => b.source === 'historia');
    assert.ok(history.length > 0, 'pool da História não pode ficar vazio');
    for (const b of history) {
        assert.equal(typeof b.role, 'string', `${b.name} sem papel no HUD`);
        assert.ok(Array.isArray(b.types) && b.types.length && b.types.every(t => typeof t === 'string'),
            `${b.name} sem elementos no HUD`);
    }
    const wave = await buildAbismoWave({
        run: { ...startRun(), level: 20 }, team: [fighter('a')], catalog: chars, bossPool, seed: 3
    });
    assert.equal(wave.kind, 'boss');
    const foe = wave.teamB[0];
    assert.equal(typeof foe.role, 'string');
    assert.ok(Array.isArray(foe.types) && foe.types.every(t => typeof t === 'string'));
    assert.doesNotThrow(() => [foe.role, ...foe.types].map(t => t.toUpperCase()),
        'o HUD deve conseguir desenhar as tags do chefe da onda 20');
});

await ta('run: vitória acumula moedas, avança de nível e só pontua a onda registrada', async () => {
    localStorage.setItem('pocketProfile', JSON.stringify({ ...getProfile(), coins: 0 }));
    const run = startRun();
    markAbismoWave({ run, seed: 11, kind: 'normal', team: [fighter('a')] });
    const first = recordAbismoWin({ level: 1, kind: 'normal', teamSize: 1 });
    assert.ok(first && first.win && first.coins > 0);
    assert.equal(first.total, first.coins);
    assert.equal(getRun().level, 2);
    assert.equal(recordAbismoWin({ level: 1, kind: 'normal', teamSize: 1 }), null, 'mesma onda não pode render duas vezes');
    markAbismoWave({ run: getRun(), seed: 11, kind: 'normal', team: [fighter('a')] });
    const second = recordAbismoWin({ level: 2, kind: 'normal', teamSize: 1 });
    assert.ok(second && second.win);
    assert.equal(getNow().result.nextLevel, 3);
    assert.equal(getRun().coins, first.coins + second.coins);
});

await ta('tesouro do 10: 3 opções, escolha validada e saque guardado para o fim', async () => {
    localStorage.setItem('pocketProfile', JSON.stringify({ ...getProfile(), coins: 0 }));
    let run = startRun();
    run = writeRun({ ...run, level: 10, coins: 100 });
    markAbismoWave({ run, seed: 5, kind: 'boss', team: [fighter('a')] });
    const win = recordAbismoWin({ level: 10, kind: 'boss', teamSize: 1, team: [fighter('a', 40)] });
    assert.ok(win.options && win.options.length === 3);
    assert.equal(getRun().pendingTreasure, true);
    assert.equal(chooseAbismoTreasure('nao-oferecido'), null);
    const id = win.options[0].id;
    const picked = chooseAbismoTreasure(id, [fighter('a', 40)]);
    assert.equal(picked.id, id);
    assert.equal(getRun().pendingTreasure, false);
    assert.ok(getRun().boosts.includes(id));
    assert.equal(getNow().result.treasure.id, id);
});

await ta('tesouro do 10: o status escolhido sobe na hora e não dobra na onda seguinte', async () => {
    localStorage.setItem('pocketProfile', JSON.stringify({ ...getProfile(), coins: 0 }));
    const team = [fighter('a', 100, { atk: 10 }), fighter('b', 0, { atk: 10 })];
    applyPassiveBoosts(team, ['furia']);                       // stack de uma run que já vinha com Fúria
    const before = team[0].atk;
    const run = writeRun({ ...startRun(), level: 10, boosts: ['furia'] });
    markAbismoWave({ run, seed: 9, kind: 'boss', team });
    recordAbismoWin({ level: 10, kind: 'boss', teamSize: 1, team });
    const now = getNow();
    now.result.options = [{ id: 'furia', icon: '⚔️', name: 'Fúria', desc: '+12% de ataque', kind: 'passive' }];
    sessionStorage.setItem('pocketAbismoNow', JSON.stringify(now));

    const picked = chooseAbismoTreasure('furia', team);
    assert.equal(picked.before[0].value, before);
    assert.equal(team[0].atk, Math.round(before * 1.12), 'o 2º stack entra no instante da escolha');
    assert.equal(picked.after[0].value, team[0].atk);
    assert.deepEqual(getRun().boosts, ['furia', 'furia']);

    applyPassiveBoosts(team, getRun().boosts);                  // montagem da onda 11
    assert.equal(team[0].atk, Math.round(before * 1.12), 'sem duplo stack na próxima onda');
    assert.equal(team[0]._abismoApplied.furia, 2);
    assert.equal(team[1]._abismoApplied.furia, 2, 'até o caído guarda os stacks certos');
});

await ta('saque: moedas pagas uma vez, recorde mantido, derrota/saída zeram a run', async () => {
    localStorage.setItem('pocketProfile', JSON.stringify({ ...getProfile(), coins: 0 }));
    const run = writeRun({ ...startRun(), level: 7, bestLevel: 7, coins: 321 });
    sessionStorage.setItem('pocketMode', 'abismo');
    const out = closeAbismoRun();
    assert.equal(out.coins, 321);
    assert.equal(getProfile().coins, 321);
    assert.equal(getProfile().abismo.best, 7);
    assert.equal(getProfile().abismo.runs, 1);
    assert.equal(getRun(), null, 'run encerrada some da sessão');
    writeRun(run);
    const again = settleAbismoRun('derrota');
    assert.equal(again.already, true);
    assert.equal(again.coins, 0);
    assert.equal(getProfile().coins, 321, 'id empilhado não pode pagar duas vezes');
    assert.equal(getRun(), null);
});

await ta('saque: XP acumulado vai para cada lutador e poeira do chefe é creditada', async () => {
    const profile = getProfile();
    profile.chars = { ...(profile.chars || {}), ab_x: { r: 'normal', lv: 1, xp: 0, spent: { vida: 0, atq: 0, esq: 0, crit: 0 } } };
    localStorage.setItem('pocketProfile', JSON.stringify(profile));
    const dustBefore = getProfile().stardust || 0;

    // Onda 10 (chefe): XP e 2 poeiras ficam acumulados na run.
    const run = writeRun({ ...startRun(), level: 10, teamIds: ['ab_x'] });
    markAbismoWave({ run, seed: 7, kind: 'boss', team: [fighter('ab_x')] });
    const win = recordAbismoWin({ level: 10, kind: 'boss', teamSize: 1, team: [fighter('ab_x', 40)] });
    assert.ok(win.xp > 0, 'chefe dá XP');
    assert.equal(win.dust, 2, 'chefe dá 2 poeiras');
    assert.equal(getRun().xp, win.xp);
    assert.equal(getRun().dust, 2);

    const out = closeAbismoRun();
    assert.equal(out.xp, win.xp, 'saque devolve o XP acumulado');
    assert.equal(out.dust, 2);
    const after = getProfile();
    assert.equal(after.stardust, dustBefore + 2, 'poeira creditada no perfil');
    const ch = after.chars.ab_x;
    assert.ok(ch.lv > 1 || ch.xp > 0, 'XP aplicado ao personagem do time');
    assert.ok(out.ups.some(u => u.id === 'ab_x' && u.to > u.from), 'subida de nível reportada');
    assert.equal(after.abismo.lastXp, win.xp);
    assert.equal(after.abismo.lastDust, 2);
});

console.log(`abismo ok: ${n} verificações`);
