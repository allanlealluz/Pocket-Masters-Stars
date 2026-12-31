// node test/maxbuild.test.mjs — montagem do Personalizar: cada personagem gasta os pontos
// no atributo que o kit dele realmente usa (tanque, evasivo, crítico, dano), sem desperdiçar no teto.
import assert from 'node:assert/strict';
import fs from 'node:fs';

const { maxBuild, maxBuildSpent, bestAwake } = await import('../js/core/maxbuild.js');
const { maxLevel, rarityKey, enemySpent, freePoints, buildEnemyTeam, enemyPoints, levelForEffective } = await import('../js/core/progression.js');
const { scaleBoss } = await import('../js/modes/boss-hunt.js');
const { EVA_CAP, CRIT_CAP } = await import('../js/core/balance.js');

const S = (name, cost, type, mult, hits, effects = [], extra = {}) =>
    ({ name, cost, type, mult, hits, critBonus: 0, critMult: 1, effects, ...extra });
const F = (name, rarity, role, types, hp, atk, crit, eva, skills) =>
    ({ id: name, name, rarity, role, types, image: '', hp, maxHp: hp, atk, crit, eva, skills });

const totalSpent = (s) => (s?.vida || 0) + (s?.atq || 0) + (s?.esq || 0) + (s?.crit || 0);

// 1) Tanque: vida na frente, nada de esquiva/crítico.
{
    const tank = F('Tanque', 'epic', 'Heroi', ['Terra'], 85, 12, 1, 1, [
        S('Golpe', 20, 'dmg', 0.8, 1, [{ type: 'stun', target: 'enemy', duration: 2 }]),
        S('Postura', 20, 'buff', 0, 0, [
            { type: 'bulwark', target: 'self', duration: 8 },
            { type: 'counter', target: 'self', value: 15, duration: 8 }
        ]),
        S('Cura', 25, 'heal', 0, 0, [{ type: 'heal', value: 15, target: 'self' }])
    ]);
    const f = maxBuild(tank);
    const sp = f._progressBase.spent;
    assert.equal(totalSpent(sp), 9, 'gasta todos os pontos do épico (nível 10)');
    assert.equal(sp.esq, 0, 'tanque não desperdiça em esquiva');
    assert.equal(sp.crit, 0, 'tanque não desperdiça em crítico');
    assert.ok(sp.vida >= 5 && sp.vida > sp.atq, 'vida é o atributo principal do tanque');
    assert.ok(f.maxHp > tank.maxHp && f.atk > tank.atk);
    assert.notDeepEqual(sp, enemySpent(9), 'não usa mais o padrão único de todo mundo');
    console.log('ok - tanque prioriza vida e ignora esquiva/crítico');
}

// 2) Evasivo: bate no teto de esquiva sem jogar pontos além do teto; resto vai para dano/vida.
{
    const evasive = F('Evasivo', 'epic', 'Magico', ['Planta'], 50, 15, 1, 61, [
        S('Cura', 25, 'heal', 0, 0, [{ type: 'regen', target: 'self', value: 4, duration: 5 }]),
        S('Golpe', 20, 'dmg', 0.4, 1),
        S('Drenagem', 30, 'dmg', 0.5, 2, [{ type: 'drain', target: 'enemy', percent: 50 }])
    ]);
    const f = maxBuild(evasive);
    const sp = f._progressBase.spent;
    assert.equal(sp.esq, 3, '61 + 3×5 = 76: exatamente os pontos úteis até o teto');
    assert.equal(f.eva, EVA_CAP, 'esquiva chega no teto');
    assert.equal(sp.crit, 0, 'ficha de esquiva não sobe crítico à toa');
    assert.equal(totalSpent(sp), 9);
    assert.ok(sp.atq + sp.vida === 6, 'pontos restantes vão para ataque/vida');
    console.log('ok - evasivo sobe esquiva até o teto e o resto vai para dano/vida');
}

// 3) Crítico: multi-golpe + bônus de crítico enchem o crítico até o teto, sem desperdiçar depois.
{
    const critChar = F('Crit', 'normal', 'Selvagem', ['Eletrico'], 35, 10, 40, 5, [
        S('Rajada', 30, 'dmg', 0.3, 5, [], { critBonus: 30 }),
        S('Corte', 20, 'dmg', 0.7, 1)
    ]);
    const f = maxBuild(critChar);
    const sp = f._progressBase.spent;
    const useful = Math.ceil((CRIT_CAP - 40) / 5);   // 8 pontos
    assert.equal(sp.crit, useful, 'crítico para exatamente no teto');
    assert.equal(f.crit, CRIT_CAP, 'crítico final no teto');
    assert.ok(sp.atq + sp.vida >= totalSpent(sp) - useful - 1, 'o resto vai para ataque/vida');
    assert.ok(sp.esq <= 1, 'não vira build de esquiva');
    assert.equal(totalSpent(sp), maxLevel('normal') - 1);
    assert.equal(freePoints(f._progressBase), 0);
    console.log('ok - crítico enche o teto e o resto vai para ataque/vida');
}

// 4) Base acima do teto: não gasta nenhum ponto em atributo que já está no teto.
{
    const over = F('Sobreteto', 'normal', 'Selvagem', ['Fogo'], 30, 10, 90, 90, [
        S('Rajada', 30, 'dmg', 0.3, 5, [], { critBonus: 30 }),
        S('Esquiva', 20, 'buff', 0, 0, [{ type: 'eva_boost', target: 'self', value: 20 }])
    ]);
    const sp = maxBuild(over)._progressBase.spent;
    assert.equal(sp.esq, 0, 'esquiva já acima do teto não recebe pontos');
    assert.equal(sp.crit, 0, 'crítico já acima do teto não recebe pontos');
    assert.equal(totalSpent(sp), 19, 'todos os pontos vão para vida/ataque');
    console.log('ok - não desperdiça pontos em atributo já no teto');
}

// 5) O kit pesa, não só os atributos-base: bônus de esquiva/escala de esquiva puxam esquiva.
{
    const base = F('Base', 'normal', 'Selvagem', ['Vento'], 30, 10, 3, 9, [
        S('Golpe', 20, 'dmg', 0.5, 1)
    ]);
    const agile = F('Ágil', 'normal', 'Selvagem', ['Vento'], 30, 10, 3, 9, [
        S('Golpe', 20, 'dmg', 0.5, 1, [], { evaScale: 0.2 }),
        S('Vento', 20, 'buff', 0, 0, [{ type: 'eva_boost', target: 'self', value: 20 }])
    ]);
    const spBase = maxBuild(base)._progressBase.spent;
    const spAgile = maxBuild(agile)._progressBase.spent;
    assert.ok(spAgile.esq > spBase.esq, 'kit ágil investe mais em esquiva que o mesmo lutador sem esquiva');
    const fBase = maxBuild(base), fAgile = maxBuild(agile);
    assert.ok(fAgile.eva > fBase.eva);
    console.log('ok - bônus/escala de esquiva do kit puxam pontos para esquiva');
}

// 6) Nível 1, nível máximo por raridade, picks de despertar e determinismo.
{
    const char = F('Teste', 'rare', 'Lutador', ['Terra'], 35, 10, 5, 5, [
        S('Soco', 30, 'dmg', 1, 1),
        S('Cura', 25, 'heal', 0, 0, [{ type: 'heal', value: 8, target: 'self' }])
    ]);
    const lv1 = maxBuild(char, { level: '1', awake: true, picks: { '0': 'sangria' } });
    assert.equal(lv1.level, 1);
    assert.equal(totalSpent(lv1._progressBase.spent), 0);
    assert.equal(lv1.maxHp, char.maxHp);
    assert.equal(lv1.atk, char.atk);
    assert.ok(!lv1.skills[0].effects.some(e => e.type === 'lifesteal'), 'nível 1 não aplica despertar');

    for (const rarity of ['normal', 'rare', 'epic', 'legendary']) {
        const c = F('Raridade', rarity, 'Magico', ['Fogo'], 30, 10, 5, 5, [S('Golpe', 20, 'dmg', 0.5, 1)]);
        const lv = maxLevel(rarityKey(rarity));
        const f = maxBuild(c);
        assert.equal(f.level, lv);
        assert.equal(totalSpent(f._progressBase.spent), lv - 1);
        assert.equal(freePoints(f._progressBase), 0);
    }

    const picked = maxBuild(char, { awake: true, picks: { '0': 'sangria' } });
    assert.ok(picked.skills[0].effects.some(e => e.type === 'lifesteal'), 'pick válido é aplicado');
    const noAwake = maxBuild(char, { awake: false });
    assert.ok(!noAwake.skills[0].effects.some(e => e.type === 'lifesteal'), 'awake:false não aplica despertar');

    const before = JSON.stringify(char);
    const a = maxBuild(char, { awake: true, picks: { '0': 'sangria' } });
    const b = maxBuild(char, { awake: true, picks: { '0': 'sangria' } });
    assert.deepEqual(a._progressBase.spent, b._progressBase.spent, 'montagem é determinística');
    assert.deepEqual(a.skills, b.skills);
    assert.equal(JSON.stringify(char), before, 'ficha original não é alterada');
    assert.equal(maxBuildSpent(char, 0).vida + maxBuildSpent(char, 0).atq, 0);
    console.log('ok - nível 1/máximo, raridades, picks e determinismo');
}

// 7) Catálogo real: todas as fichas geram montagem válida e com distribuições diferentes.
{
    const chars = JSON.parse(fs.readFileSync(new URL('../json/personagens.json', import.meta.url), 'utf8'));
    const signatures = new Set();
    for (const c of chars) {
        const lv = maxLevel(rarityKey(c.rarity));
        const f = maxBuild(c);
        const sp = f._progressBase.spent;
        assert.equal(totalSpent(sp), lv - 1, `${c.name}: gasta todos os pontos`);
        assert.equal(freePoints(f._progressBase), 0, `${c.name}: sem pontos sobrando`);
        for (const k of ['vida', 'atq', 'esq', 'crit']) {
            assert.ok(Number.isInteger(sp[k]) && sp[k] >= 0, `${c.name}: ${k} inteiro e não negativo`);
        }
        const evaBase = Number(c.eva) || 0, critBase = Number(c.crit) || 0;
        const maxEvaPts = evaBase >= EVA_CAP ? 0 : Math.ceil((EVA_CAP - evaBase) / 5);
        const maxCritPts = critBase >= CRIT_CAP ? 0 : Math.ceil((CRIT_CAP - critBase) / 5);
        assert.ok(sp.esq <= maxEvaPts, `${c.name}: não passa do teto de esquiva`);
        assert.ok(sp.crit <= maxCritPts, `${c.name}: não passa do teto de crítico`);
        assert.ok(Number.isFinite(f.maxHp) && Number.isFinite(f.atk) && Number.isFinite(f.eva) && Number.isFinite(f.crit));
        signatures.add(`${sp.vida}/${sp.atq}/${sp.esq}/${sp.crit}`);
    }
    assert.ok(signatures.size > 5, 'fichas diferentes recebem distribuições diferentes');
    console.log(`ok - ${chars.length} fichas do catálogo com montagens válidas e ${signatures.size} distribuições distintas`);
}

// 8) Inimigos do Modo História e da Dominação: nível PROPORCIONAL à raridade + arquétipo.
//    buildEnemyTeam alimenta as duas telas (fases/levas da História e defesas/conquistas da
//    Dominação). Os pontos da fase são um nível efetivo na escala do comum (lendário 5 ≡
//    comum 20): cada raridade recebe o nível correspondente, não o número cru da fase.
{
    const chars = JSON.parse(fs.readFileSync(new URL('../json/personagens.json', import.meta.url), 'utf8'));
    const byId = new Map(chars.map(c => [c.id, c]));
    const ids = chars.slice(0, 6).map(c => c.id);
    const g = 40, bonusPts = 5;
    const pts = enemyPoints(g, false) + bonusPts;   // nível efetivo da fase = pts + 1
    const team = buildEnemyTeam(chars, ids, g, false, {}, bonusPts);
    assert.equal(team.length, ids.length);
    for (let i = 0; i < team.length; i++) {
        const c = byId.get(ids[i]);
        const f = team[i];
        const lv = levelForEffective(pts + 1, rarityKey(c.rarity));
        assert.equal(f.level, lv, `${c.name}: nível proporcional à raridade`);
        assert.ok(f.level <= pts + 1, `${c.name}: raridade alta não sobe acima do nível da fase`);
        assert.deepEqual(f._progressBase.spent, maxBuildSpent(c, lv - 1), `${c.name}: inimigo segue o arquétipo`);
        assert.equal(totalSpent(f._progressBase.spent), lv - 1, `${c.name}: gasta todos os pontos do nível`);
    }
    assert.ok(team.some(f => JSON.stringify(f._progressBase.spent) !== JSON.stringify(enemySpent(f.level - 1))),
        'inimigos não usam mais o padrão equilibrado único');

    // As quatro raridades na MESMA fase: comum mantém a rampa cheia e as outras descem
    // na proporção dos tetos (20/15/10/5).
    const fake = (id, rarity) => F(id, rarity, 'Heroi', ['Terra'], 40, 10, 1, 1, []);
    const rarities = ['comum', 'raro', 'epico', 'lendario'];
    const catalog4 = rarities.map(r => fake(`x_${r}`, r));
    const team4 = buildEnemyTeam(catalog4, catalog4.map(c => c.id), g, false, {}, bonusPts);
    const byRk = Object.fromEntries(team4.map(f => [rarityKey(f.rarity), f.level]));
    assert.equal(byRk.normal, pts + 1, 'comum: continua no nível cheio da fase');
    assert.equal(byRk.rare, levelForEffective(pts + 1, 'rare'), 'raro: proporcional');
    assert.equal(byRk.epic, levelForEffective(pts + 1, 'epic'), 'épico: proporcional');
    assert.equal(byRk.legendary, levelForEffective(pts + 1, 'legendary'), 'lendário: proporcional');
    assert.ok(byRk.normal > byRk.rare && byRk.rare > byRk.epic && byRk.epic > byRk.legendary,
        'nível cai conforme a raridade sobe');

    // Fim do Capítulo 2 (chefe da última fase, g=240): o caso que motivou a correção.
    // Antes todo mundo era 40; agora lendário ≈ 9, épico ≈ 19, raro ≈ 30 e comum 40.
    const teamEnd = buildEnemyTeam(catalog4, catalog4.map(c => c.id), 240, true, {}, 0);
    const endRk = Object.fromEntries(teamEnd.map(f => [rarityKey(f.rarity), f.level]));
    assert.equal(endRk.normal, 40, 'comum no fim do cap. 2: nível 40');
    assert.equal(endRk.legendary, 9, 'lendário no fim do cap. 2: ~9, não 40');
    assert.equal(endRk.epic, 19, 'épico no fim do cap. 2: ~19');
    assert.equal(endRk.rare, 30, 'raro no fim do cap. 2: ~30');
    console.log('ok - inimigos da História/Dominação: nível proporcional à raridade + arquétipo');
}

// 9) Chefes escalados (História/Dominação via bossMatch) também seguem o arquétipo da ficha.
{
    const bosses = JSON.parse(fs.readFileSync(new URL('../json/bosses.json', import.meta.url), 'utf8'));
    const boss = bosses[0];
    const f = scaleBoss(boss, [{ level: 8 }], 0);
    assert.deepEqual(f._progressBase.spent, maxBuildSpent(boss, 7), 'chefe escalado segue o arquétipo');
    assert.equal(totalSpent(f._progressBase.spent), 7);
    console.log('ok - chefe escalado segue o arquétipo da ficha');
}

// bestAwake continua igual (regressão do encaixe automático).
assert.equal(bestAwake([{ id: 'x', fit: 30 }, { id: 'y', fit: 80 }]).id, 'y');
assert.equal(bestAwake([]), null);

console.log('maxbuild: tudo ok');
