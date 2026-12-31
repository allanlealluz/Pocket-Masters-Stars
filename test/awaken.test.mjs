// node test/awaken.test.mjs — DESPERTAR (Treinador): só no nível máximo, pool por tipo + papel + elemento,
// preço pelo custo da habilidade (800 → 2000), reset com metade e os efeitos chegando à luta.
import assert from 'node:assert/strict';
import fs from 'node:fs';

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), clear: () => store.clear() };
globalThis.sessionStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {}, clear: () => {} };

const { Battle } = await import('../js/engine/battle.js');
const { applyProgress } = await import('../js/core/progression.js');
const { startAwaken, resetAwaken, getProfile } = await import('../js/core/save.js');
const { applyAwake, awakePrice, awakeRefundFor, awakePool, isAwakenable, AWAKENINGS, AWAKENING,
    skillNature, SKILL_NATURES, skillClasses, SKILL_CLASSES, AWAKEN_SECTIONS, AWAKEN_LABEL } = await import('../js/core/awaken.js');
const { bestAwake } = await import('../js/core/maxbuild.js');
const { attachForms } = await import('../js/engine/form.js');
const { copiedCost } = await import('../js/engine/steal.js');

const S = (name, cost, type, mult, hits, effects = [], extra = {}) => ({ name, cost, type, mult, hits, critBonus: 0, critMult: 1, effects, ...extra });
const F = (name, role, types, hp, atk, crit, eva, skills) => ({ id: name, name, rarity: 'rare', role, types, image: '', hp, maxHp: hp, atk, crit, eva, skills });
const fighter = () => F('Teste', 'Lutador', ['Terra'], 100, 10, 0, 0, [
    S('Soco', 10, 'dmg', 1, 1),                                   // tipo ataque, papel lutador, solo terra
    S('Postura', 20, 'buff', 0, 0, []),                           // tipo buff
    S('Cura', 25, 'heal', 0, 0, [{ type: 'heal', value: 8, target: 'self' }])
]);
const profile = (lv = 15, awake = {}, awakePrice = {}) => ({
    v: 1, coins: 9000, baseDone: true, aux: [], training: [],
    chars: { teste: { r: 'rare', lv, xp: 0, spent: { vida: 0, atq: 0, esq: 0, crit: 0 }, awake, awakePrice } }
});

// --- 1) só no nível máximo ---
{
    store.set('pocketProfile', JSON.stringify(profile(10)));
    assert.equal(isAwakenable(getProfile().chars.teste), false, 'abaixo do nível máximo não desperta');
    assert.deepEqual(startAwaken('teste', 0, 'sangria', 30), { ok: false, reason: 'max' });
    console.log('ok - bloqueado fora do nível máximo');
}

// --- 2) pool: tipo + papel + elemento, com trava de custo ---
{
    const c = fighter();
    const atk = awakePool(c.skills[0], c).map(a => a.id);
    assert.ok(atk.includes('golpe_pesado'), 'ataque low cost: golpe pesado está disponível');
    assert.ok(atk.includes('lutador_punho'), 'papel lutador aparece na pool de ataque');
    assert.ok(atk.includes('terra_impacto'), 'elemento terra de ataque aparece na pool de dano');
    assert.ok(!atk.includes('terra_pedra'), 'Pele de Pedra é defesa: não aparece em ataque');

    const def = awakePool(c.skills[1], c).map(a => a.id);
    assert.ok(def.includes('solidez'), 'ataque vi os despertares de buff');
    assert.ok(def.includes('lutador_punho'), 'papel lutador aparece na pool de buff');
    assert.ok(def.includes('terra_pedra'), 'Pele de Pedra aparece na pool de buff');

    const chg = c.skills[0]; chg.cost = 60;
    const hi = awakePool(chg, c).map(a => a.id);
    console.log('amigos de custo >= 40 em dano:', hi.filter(id => AWAKENINGS.find(a => a.id === id)?.minCost === 40));

    // custo baixo: nada com trava está na lista
    const lo = awakePool(c.skills[0], c).map(a => a.id);
    assert.ok(!lo.includes('heroi_vingador'), 'sem custo 40, vingador não aparece');
    assert.ok(!lo.includes('magico_alquimia'), 'sem custo 40, alquimia não aparece');
    assert.ok(!lo.includes('fogo_chamas'), 'sem custo 40, chamas não aparece');

    // pool do tipo debuff (baixo custo)
    const dec = { ...c, skills: [S('Mofo', 20, 'debuff', 0, 0, [{ type: 'toxic', value: 2, duration: 3, target: 'enemy' }])] };
    const dset = awakePool(dec.skills[0], dec).map(a => a.id);
    assert.ok(dset.includes('maldicao_profunda'), 'debuff mostra maldição profunda');
    assert.equal(dset.filter(id => AWAKENINGS.find(a => a.id === id)?.kind === 'dmg').length, 0, 'debuff não vê despertares de ataque');

    console.log('ok - pool por tipo + papel + elemento + trava de custo');
}

// --- 3) preço pelo custo da habilidade ---
{
    assert.equal(awakePrice(10), 800);
    assert.equal(awakePrice(60), 1682);
    assert.equal(awakePrice(200), 2000, 'passa de 78E cai no teto');
    console.log('ok - preço pelo custo da habilidade');
}

// --- 4) applyAwake: Sangria e Mão abençoada entram e passam pelo normalize ---
{
    const f = applyProgress(fighter(), { lv: 1, spent: {}, awake: { '0': 'sangria', '2': 'mao_abençoada' } });
    assert.ok(f.skills[0].effects.some(e => e.type === 'lifesteal' && e.percent === 40));
    assert.ok(f.skills[2].effects.some(e => e.type === 'heal_max' && e.value === 25));
    const b = new Battle([f], [F('Alvo', 'Magico', 'Fogo', 50, 5, 0, 0, [S('Golpe', 10, 'dmg', 0.5, 1)])]);
    assert.ok(b.player('a').fighter.skills[0].effects.some(e => e.type === 'lifesteal'));
    console.log('ok - despertares aplicados');
}

// --- 5) startAwaken cobra pela skill e não deixa despertar duas vezes ---
{
    store.set('pocketProfile', JSON.stringify(profile(15, {}, {})));
    assert.equal(awakePrice(10), 800);
    const r = startAwaken('teste', 0, 'sangria', 30);             // custo da habilidade = 30E
    assert.equal(r.ok, true);
    assert.equal(r.price, 1153);
    const e = getProfile().chars.teste;
    assert.equal(e.awake['0'], 'sangria');
    assert.equal(e.awakePrice['0'], 1153);
    assert.equal(getProfile().coins, 9000 - 1153);
    assert.equal(startAwaken('teste', 0, 'golpe_pesado', 30).reason, 'busy', 'não desperta duas vezes');
    console.log('ok - preço por habilidade e uma vez por skill');
}

// --- 6) reset: devolve a metade e permite despertar de novo ---
{
    store.set('pocketProfile', JSON.stringify(profile(15, { '0': 'sangria' }, { '0': 1153 })));
    assert.equal(awakeRefundFor(getProfile().chars.teste, 0), 576);
    const r = resetAwaken('teste', 0);
    assert.equal(r.ok, true);
    assert.equal(r.refund, 576);
    assert.equal(getProfile().chars.teste.awake['0'], undefined, 'despertar apagado');
    assert.equal(getProfile().chars.teste.awakePrice['0'], undefined, 'o preço pago também sai');
    assert.equal(getProfile().coins, 9000 + 576);
    const r2 = startAwaken('teste', 0, 'golpe_pesado', 30);
    assert.equal(r2.ok, true, 'pode despertar de novo depois do reset');
    assert.equal(resetAwaken('teste', 2).reason, 'empty', 'reset em slot vazio falha');
    console.log('ok - reset com metade do preço');
}

// --- 7) Cópia tentadora: desconto de 35% (versus 25% padrão) ---
{
    assert.equal(copiedCost({ baseCost: 100, cost: 100 }), 75);
    assert.equal(copiedCost({ baseCost: 100, cost: 100 }, { awake: 'copia_tentadora' }), 65);
    console.log('ok - cópia tentadora');
}

// --- 8) Roubo prolongado estende a duração da skill roubada (12s -> 17s) ---
{
    const c = F('Ladrao', 'Selvagem', ['Terra'], 100, 10, 0, 0, [
        S('Roubo', 30, 'buff', 0, 0, [], { steal: { mode: 'steal', duration: 12, from: 'foes', pick: 'strongest' } })
    ]);
    const f = applyProgress(c, { lv: 1, spent: {}, awake: { '0': 'roubo_estendido' } });
    assert.equal(f.skills[0].steal.duration, 17, 'a skill de roubo ganha +5s');
    console.log('ok - roubo prolongado');
}

// --- 9) todos os despertares passam pelo normalize ---
{
    for (const aw of AWAKENINGS) {
        const e = { awake: { '0': aw.id, '1': aw.id, '2': aw.id } };
        const c = fighter();
        applyAwake(e, c);
        const b = new Battle([c], [F('Alvo', 'Magico', 'Fogo', 10, 5, 0, 0, [S('Golpe', 10, 'dmg', 0.1, 1)])]);
        assert.ok(b.player('a').fighter.skills.length === 3);
    }
    console.log('ok - nenhum despertar estoura no motor');
}

// --- 10) natureza da habilidade: o tipo manda, com inferência se o tipo estiver ausente ---
{
    assert.equal(skillNature(S('Ataque', 10, 'dmg', 1, 1)), 'dmg');
    assert.equal(skillNature(S('Cura', 10, 'heal', 0, 0, [{ type: 'heal', value: 8 }])), 'heal');
    assert.equal(skillNature(S('Buff', 10, 'buff', 0, 0, [{ type: 'stat', stat: 'atk', value: 3 }])), 'buff');
    assert.equal(skillNature(S('Debuff', 10, 'debuff', 0, 0, [{ type: 'toxic', value: 2 }])), 'debuff');
    assert.equal(skillNature({ effects: [{ type: 'heal', value: 5 }] }), 'heal', 'sem type: infere pela cura');
    assert.equal(skillNature({ mult: 1 }), 'dmg', 'sem type: infere pelo multiplicador');
    assert.equal(skillNature({}), 'buff', 'sem type e sem efeito: cai em buff');
    console.log('ok - natureza da habilidade');
}

// --- 11) todo despertar de papel/elemento declara natureza e cobre as 4 ---
{
    const groups = new Map();
    for (const a of AWAKENINGS) {
        if (a.kind !== 'role' && a.kind !== 'element') continue;
        assert.ok(Array.isArray(a.natures) && a.natures.length, `${a.id} precisa declarar natures`);
        for (const n of a.natures) assert.ok(SKILL_NATURES.includes(n), `${a.id}: natureza inválida ${n}`);
        const key = a.kind === 'role' ? `role:${a.role}` : `element:${a.element}`;
        if (!groups.has(key)) groups.set(key, new Set());
        for (const n of a.natures) groups.get(key).add(n);
    }
    for (const [key, nats] of groups) {
        for (const n of SKILL_NATURES) assert.ok(nats.has(n), `${key} não tem despertar de ${n}`);
    }
    console.log('ok - papel/elemento declaram natureza e cobrem cura, buff, debuff e ataque');
}

// --- 12) o pool separa cura/buff/debuff/ataque também dentro do papel e do elemento ---
{
    const c = fighter();                                     // Lutador / Terra
    const heal = awakePool(c.skills[2], c).map(a => a.id);    // slot 2 é cura
    assert.ok(heal.includes('lutador_respiro'), 'cura do lutador vê Fôlego de Guerra');
    assert.ok(heal.includes('terra_seiva'), 'cura do elemento terra vê Seiva Mineral');
    assert.ok(!heal.includes('lutador_crit'), 'cura não vê Golpe Decisivo (só dano)');
    assert.ok(!heal.includes('terra_impacto'), 'cura não vê Terremoto (só dano)');

    const debuff = awakePool(S('Mofo', 20, 'debuff', 0, 0, [{ type: 'toxic', value: 2 }]), c).map(a => a.id);
    assert.ok(debuff.includes('lutador_desarme'), 'debuff do lutador vê Clinch Implacável');
    assert.ok(debuff.includes('terra_fraqueza'), 'debuff da terra vê Fissura');
    assert.ok(!debuff.includes('terra_seiva'), 'debuff não vê cura');

    const buff = awakePool(c.skills[1], c).map(a => a.id);
    assert.ok(buff.includes('terra_pedra') && !buff.includes('terra_impacto'));
    console.log('ok - pool por natureza dentro de papel e elemento');
}

// --- 13) applyAwake respeita a natureza; Vingança de save antigo continua valendo ---
{
    const atk = S('Soco', 10, 'dmg', 1, 1);
    const cur = S('Cura', 25, 'heal', 0, 0, [{ type: 'heal', value: 8, target: 'self' }]);
    const c = () => F('Teste', 'Lutador', ['Terra'], 100, 10, 0, 0, [atk, cur]);

    const incoerente = applyAwake({ awake: { '0': 'terra_pedra', '1': 'lutador_crit' } }, c());
    assert.ok(!incoerente.skills[0].awake, 'Pele de Pedra não entra em ataque');
    assert.ok(!incoerente.skills[1].awake, 'Golpe Decisivo não entra em cura');

    const coerente = applyAwake({ awake: { '0': 'terra_impacto', '1': 'terra_seiva' } }, c());
    assert.equal(coerente.skills[0].awake, 'terra_impacto');
    assert.equal(coerente.skills[1].awake, 'terra_seiva');

    const legado = applyAwake({ awake: { '1': 'lutador_vingador' } }, c());
    assert.equal(legado.skills[1].vengeance, 0.15, 'Vingança de save antigo permanece (avisada na ficha)');
    console.log('ok - aplicação coerente e exceção de save antigo');
}

// --- 14) startAwaken também barra despertar incoerente quando recebe a skill ---
{
    const c = fighter();
    const cur = c.skills[2];                                      // cura
    const prepare = (awake = {}) => store.set('pocketProfile', JSON.stringify(profile(15, awake, {})));

    prepare();
    assert.equal(startAwaken('teste', 0, 'terra_seiva', 25, cur, c).ok, true, 'cura aceita despertar de cura');

    prepare();
    assert.equal(startAwaken('teste', 0, 'terra_impacto', 25, cur, c).reason, 'nature', 'cura barra despertar de ataque');

    prepare();
    assert.equal(startAwaken('teste', 0, 'terra_impacto', 25).ok, true, 'sem skill, mantém o comportamento antigo');
    console.log('ok - startAwaken valida a natureza quando recebe a skill');
}

// --- 15) Imortalidade Sombria: trevas, 3..6s pelo custo da habilidade ---
{
    const dark = (cost, type = 'buff') => F('Sombrio', 'Magico', ['Trevas'], 100, 10, 0, 0, [S('Ritual', cost, type, 0, 0, [])]);

    const pool = awakePool(dark(20).skills[0], dark(20)).map(a => a.id);
    assert.ok(pool.includes('trevas_imortal'), 'imortalidade aparece em buff de trevas');
    const heal = awakePool(dark(20, 'heal').skills[0], dark(20, 'heal')).map(a => a.id);
    assert.ok(heal.includes('trevas_imortal'), 'e também em cura de trevas');
    const atk = awakePool(dark(20, 'dmg').skills[0], dark(20, 'dmg')).map(a => a.id);
    assert.ok(!atk.includes('trevas_imortal'), 'não aparece em ataque de trevas');

    const effectFor = (cost) => {
        const f = applyAwake({ awake: { '0': 'trevas_imortal' } }, dark(cost));
        return f.skills[0].effects.find(e => e.type === 'immortal');
    };
    assert.deepEqual(effectFor(10), { type: 'immortal', target: 'self', duration: 3 }, 'custo mínimo: 3s');
    assert.equal(effectFor(35).duration, 6, '35E já atinge o teto de 6s');
    assert.equal(effectFor(60).duration, 6, 'teto de 6s');
    assert.equal(effectFor(110).duration, 6, 'teto de 6s');
    assert.equal(effectFor(200).duration, 6, 'custo altíssimo não passa de 6s');

    const f = applyAwake({ awake: { '0': 'trevas_imortal' } }, dark(60));
    const b = new Battle([f], [F('Alvo', 'Magico', 'Fogo', 50, 5, 0, 0, [S('Golpe', 10, 'dmg', 0.5, 1)])]);
    b.player('a').energy = 999;
    assert.equal(b.useSkill('a', 0), true);
    const mod = b.player('a').mods.find(m => m.key === 'immortal');
    assert.ok(mod, 'buff de imortalidade aplicado na luta');
    assert.equal(mod.total, 6000, '6s viraram 6000ms no modificador');
    console.log('ok - imortalidade sombria (3..6s pelo custo)');
}

// --- 15b) duração dos despertares: base 8s +4s/25E; atordoamento base 3s +2s/30E, teto 8s ---
{
    const mk = (id, cost, type = 'dmg') => {
        const f = F('Teste', 'Lutador', ['Terra'], 100, 10, 0, 0, [S('Golpe', cost, type, 1, 1, [])]);
        return applyAwake({ awake: { '0': id } }, f).skills[0].effects;
    };
    const normal = (cost) => mk('solidez', cost, 'buff').find(e => e.type === 'stat').duration;
    assert.equal(normal(10), 8, 'base 8s');
    assert.equal(normal(35), 12, '35E = 8 + 4');
    assert.equal(normal(60), 16, '60E = 8 + 8');
    assert.equal(normal(9), 8, 'custo baixo não dá bônus');

    const stun = (cost) => mk('golpe_atonal', cost).find(e => e.type === 'stun').duration;
    assert.equal(stun(10), 3, 'atordoamento: base 3s');
    assert.equal(stun(39), 3, 'atordoamento: precisa de 30E acima da base');
    assert.equal(stun(40), 5, 'atordoamento: 40E = 3 + 2');
    assert.equal(stun(70), 7, 'atordoamento: 70E = 3 + 4');
    assert.equal(stun(100), 8, 'atordoamento: teto de 8s');
    assert.equal(stun(200), 8, 'atordoamento: custo altíssimo também limita a 8s');
    console.log('ok - tempo de efeito dos despertares (8+4/25, stun 3+2/30 teto 8)');
}

// --- 15b2) Iceberg: aplica Gelo (frostbite) em qualquer custo; atordoamento só a partir de 50E ---
{
    const iceberg = (cost) => {
        const f = F('Teste', 'Magico', ['Agua'], 100, 10, 0, 0, [S('Golpe', cost, 'dmg', 1, 1, [])]);
        const s = applyAwake({ awake: { '0': 'agua_iceberg' } }, f).skills[0];
        return {
            cost: s.cost,
            frost: s.effects.find(e => e.type === 'frostbite')?.value ?? null,
            stun: s.effects.find(e => e.type === 'stun')?.duration ?? null
        };
    };
    assert.deepEqual(iceberg(20), { cost: 20, frost: 10, stun: null }, '20E: Gelo de 10 sem stun (não trava o alvo)');
    assert.deepEqual(iceberg(40), { cost: 40, frost: 10, stun: null }, '40E: Gelo de 10 sem stun');
    assert.deepEqual(iceberg(50), { cost: 50, frost: 10, stun: 5 }, '50E: Gelo de 10 e stun de 5s');
    assert.deepEqual(iceberg(70), { cost: 70, frost: 10, stun: 7 }, '70E: Gelo de 10 e stun de 7s');
    assert.deepEqual(iceberg(100), { cost: 100, frost: 10, stun: 8 }, '100E: stun limitado a 8s');

    // caso do Allone: Agulha de Mercúrio (20E) com Iceberg aplica Gelo, mas não atordoa
    const allone = JSON.parse(fs.readFileSync('json/personagens.json', 'utf8')).find(c => c.id === 'char_04');
    assert.ok(allone, 'Allone existe no catálogo');
    const agulha = applyAwake({ awake: { '0': 'agua_iceberg' } }, { ...allone, skills: allone.skills.map(s => ({ ...s })) }).skills[0];
    assert.equal(agulha.cost, 20);
    assert.ok(agulha.effects.some(e => e.type === 'frostbite'), 'Agulha com Iceberg aplica Gelo');
    assert.ok(!agulha.effects.some(e => e.type === 'stun'), 'Agulha de 20E com Iceberg não atordoa');
    console.log('ok - Iceberg: aplica Gelo (-10 ESQ); atordoamento só a partir de 50E');
}

// --- 15c) rebalanceamento: travas baratas, Gelo/dreno pela metade do custo, Golpe Pesado e regeneração 1s ---
{
    const skill = (id, cost, role, element, type = 'dmg', mult = 1, extra = []) => {
        const c = F('Teste', role, [element], 100, 10, 0, 0, [S('Skill', cost, type, mult, 1, extra)]);
        return applyAwake({ awake: { '0': id } }, c).skills[0];
    };

    // travas de custo: o que era 40/50 agora cabe em 20E, sem mexer no preço
    assert.equal(AWAKENING('golpe_recuo').minCost, 20);
    assert.equal(AWAKENING('fogo_catastrofe').minCost, 20);
    assert.equal(AWAKENING('maldicao_exilio').minCost, 30);
    assert.equal(AWAKENING('luz_final').minCost, 40);
    const cheap = F('Teste', 'Lutador', ['Fogo'], 100, 10, 0, 0, [S('Golpe', 20, 'dmg', 1, 1)]);
    const cheapPool = awakePool(cheap.skills[0], cheap).map(a => a.id);
    assert.ok(cheapPool.includes('golpe_recuo'), 'Golpe Aprisionante cabe em 20E');
    assert.ok(cheapPool.includes('fogo_catastrofe'), 'Erupção cabe em 20E');
    cheap.skills[0].cost = 10;
    const cheaper = awakePool(cheap.skills[0], cheap).map(a => a.id);
    assert.ok(!cheaper.includes('golpe_recuo'), 'não entra abaixo de 20E');
    assert.ok(!cheaper.includes('fogo_catastrofe'), 'Erupção também exige 20E');

    // barra inimiga — grupo Gelo: troca o dreno por frostbite (-10 de ESQ permanente), sem mexer na barra
    const frostIds = new Set(['agua_presenca', 'agua_iceberg', 'agua_bruto', 'maldicao_hibernacao', 'magico_congelar']);
    for (const [id, role, element, type] of [
        ['agua_presenca', 'Magico', 'Agua', 'debuff'],
        ['agua_iceberg', 'Magico', 'Agua', 'dmg'],
        ['agua_bruto', 'Magico', 'Agua', 'dmg'],
        ['maldicao_hibernacao', 'Magico', 'Trevas', 'debuff'],
        ['magico_congelar', 'Magico', 'Trevas', 'dmg']
    ]) {
        const s = skill(id, 40, role, element, type);
        assert.equal(s.awake, id, `${id}: despertar aplicado`);
        const ef = s.effects.find(e => e.type === 'frostbite');
        assert.ok(ef, `${id}: frostbite presente`);
        assert.equal(ef.value, 10, `${id}: Gelo de 10`);
        assert.equal(ef.target, 'enemy', `${id}: Gelo no alvo`);
        assert.ok(!s.effects.some(e => ['freeze_half', 'freeze_total', 'steal_energy', 'swap_energy'].includes(e.type)),
            `${id}: não drena a barra inimiga`);
        assert.ok(!s.effects.some(e => e.type === 'damage' && e.target === 'self'), `${id}: não morde a própria barra`);
    }

    // barra inimiga — grupo dreno: metade do custo da habilidade (mín. 1, máx. 50), sem morder a própria barra
    const halfDrainIds = new Set([
        'eletrico_curto', 'eletrico_colapso', 'eletrico_fade',
        'maldicao_anatema', 'magico_alquimia', 'magico_bencao',
        'selvagem_vivo', 'fofo_tristeza', 'mecanico_relê', 'mecanico_clareza',
        'neutro_sombra', 'trevas_abyssal', 'debuff_controle', 'steal_razao'
    ]);
    const drainTable = [
        ['eletrico_curto', 'Magico', 'Eletrico', 'dmg', 'freeze_half'],
        ['eletrico_colapso', 'Magico', 'Eletrico', 'dmg', 'freeze_half'],
        ['eletrico_fade', 'Magico', 'Eletrico', 'dmg', 'steal_energy'],
        ['maldicao_anatema', 'Magico', 'Trevas', 'debuff', 'steal_energy'],
        ['magico_alquimia', 'Magico', 'Trevas', 'dmg', 'steal_energy'],
        ['magico_bencao', 'Magico', 'Trevas', 'debuff', 'steal_energy'],
        ['selvagem_vivo', 'Selvagem', 'Terra', 'dmg', 'steal_energy'],
        ['fofo_tristeza', 'Fofo', 'Terra', 'debuff', 'steal_energy'],
        ['mecanico_relê', 'Mecanico', 'Terra', 'dmg', 'freeze_half'],
        ['mecanico_clareza', 'Mecanico', 'Terra', 'dmg', 'steal_energy'],
        ['neutro_sombra', 'Lutador', 'Neutro', 'dmg', 'steal_energy'],
        ['trevas_abyssal', 'Lutador', 'Trevas', 'dmg', 'steal_energy'],
        ['debuff_controle', 'Magico', 'Neutro', 'debuff', 'freeze_half']
    ];
    for (const [id, role, element, type, fx] of drainTable) {
        const minCost = AWAKENING(id).minCost || 0;
        for (const [cost, expected] of [[20, 10], [40, 20], [50, 25], [100, 50], [200, 50]]) {
            if (cost < minCost) continue;
            const s = skill(id, cost, role, element, type);
            assert.equal(s.awake, id, `${id} @${cost}E: despertar aplicado`);
            const ef = s.effects.find(e => e.type === fx);
            assert.ok(ef, `${id}: ${fx} presente`);
            assert.equal(ef.value, expected, `${id} @${cost}E: metade do custo (teto 50)`);
            assert.ok(!s.effects.some(e => e.type === 'frostbite'), `${id}: não é do grupo Gelo`);
            assert.ok(!s.effects.some(e => e.type === 'damage' && e.target === 'self'), `${id}: não morde a própria barra`);
        }
    }
    assert.equal(skill('eletrico_fade', 1, 'Magico', 'Eletrico', 'dmg').effects.find(e => e.type === 'steal_energy').value, 1,
        'custo muito baixo ainda drena pelo menos 1');

    // Roubo: steal_razao também drena metade do custo (skill precisa ter .steal para entrar no pool)
    const roubo = S('Roubar', 40, 'dmg', 1, 1);
    roubo.steal = { duration: 12 };
    const ladrao = applyAwake({ awake: { '0': 'steal_razao' } }, F('Ladrao', 'Magico', ['Neutro'], 100, 10, 0, 0, [roubo]));
    assert.equal(ladrao.skills[0].effects.find(e => e.type === 'steal_energy').value, 20,
        'steal_razao: 40E drena 20');

    // todo despertar que mexe na barra inimiga está em um dos dois grupos (exceto casamento_mental, que troca as barras)
    for (const aw of AWAKENINGS) {
        if (aw.id === 'casamento_mental' || typeof aw.apply !== 'function') continue;
        const probe = S('Probe', 100, 'dmg', 1, 1);
        aw.apply(probe);
        const touchesBar = (probe.effects || []).some(e => ['freeze_half', 'freeze_total', 'steal_energy'].includes(e?.type));
        if (!touchesBar) continue;
        assert.ok(frostIds.has(aw.id) || halfDrainIds.has(aw.id),
            `${aw.id}: mexe na barra inimiga mas não está nos grupos Gelo/dreno`);
    }

    // Golpe Pesado é dano moderado, não o multiplicador que domina o auto
    assert.ok(Math.abs(skill('golpe_pesado', 10, 'Lutador', 'Terra').mult - 1.20) < 1e-9, '+0,20 de multiplicador');
    assert.equal(bestAwake([AWAKENING('golpe_pesado'), { id: 'controle', fit: 80 }]).id, 'controle',
        'Golpe Pesado não domina mais o encaixe automático');

    // regeneração conta HP por segundo de verdade
    const regen = skill('regen_primavera', 20, 'Fofo', 'Planta', 'heal', 0, [{ type: 'regen', value: 2, every: 2, duration: 4 }]);
    assert.ok(regen.effects.some(e => e.type === 'regen' && e.value === 3 && e.every === 1), 'regen a cada 1s');

    // cada habilidade de percentual tem uma identidade diferente
    const asteroide = skill('magico_asteroide', 20, 'Magico', 'Terra');
    assert.ok(asteroide.effects.some(e => e.type === 'damage' && e.atkPercent === 60 && e.aoe === true));
    assert.ok(asteroide.effects.some(e => e.type === 'wound' && e.percent === 12));
    const colhe = skill('fofo_colhe', 20, 'Fofo', 'Planta');
    assert.ok(colhe.effects.some(e => e.type === 'damage' && e.atkPercent === 40));
    assert.ok(colhe.effects.some(e => e.type === 'stun'));
    const virus = skill('mecanico_virus', 20, 'Mecanico', 'Terra');
    assert.ok(virus.effects.some(e => e.type === 'toxic' && e.value === 4));
    assert.ok(virus.effects.some(e => e.type === 'energylock'));
    assert.ok(virus.effects.some(e => e.type === 'damage' && e.atkPercent === 40));
    const redemoinho = skill('agua_redemoinho', 20, 'Magico', 'Agua');
    assert.ok(redemoinho.effects.some(e => e.type === 'stat' && e.stat === 'eva' && e.value === -15));
    const meteoro = skill('fogo_meteoro', 20, 'Magico', 'Fogo');
    assert.ok(meteoro.effects.some(e => e.type === 'damage' && e.atkPercent === 60 && e.aoe === true));
    assert.ok(meteoro.effects.some(e => e.type === 'flames'));
    const catastrofe = skill('fogo_catastrofe', 20, 'Magico', 'Fogo');
    assert.ok(catastrofe.effects.some(e => e.type === 'vulnerable'));
    const lamina = skill('vento_lamina', 20, 'Magico', 'Vento');
    assert.ok(lamina.effects.some(e => e.type === 'stat' && e.stat === 'eva' && e.value === 15));
    const julgamento = skill('luz_julgamento', 20, 'Magico', 'Luz');
    assert.ok(julgamento.effects.some(e => e.type === 'damage' && e.atkPercent === 40 && e.pierce === true));
    assert.ok(julgamento.effects.some(e => e.type === 'focus'));
    const crit = skill('lutador_crit', 20, 'Lutador', 'Terra');
    assert.ok(crit.effects.some(e => e.type === 'damage' && e.atkPercent === 40 && e.pierce === true));
    const raio = skill('magico_raio', 20, 'Magico', 'Terra');
    assert.ok(raio.effects.some(e => e.type === 'damage' && e.atkPercent === 40));
    assert.ok(raio.effects.some(e => e.type === 'energy' && e.value === 14));
    console.log('ok - travas de 20E, Gelo/dreno pela metade do custo, Golpe Pesado 0,20, regen 1s e riders de dano percentual');
}

// --- 16) bônus da ficha + despertar SOMAM (vingança, juízo, bruto, crítico e cura) ---
{
    const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

    // vingança: 0,60 da ficha + 0,25 do despertar
    const furia = S('Fúria', 30, 'dmg', 1, 1);
    furia.vengeance = 0.60;
    const vingador = F('Herói', 'Herói', ['Fogo'], 100, 10, 0, 0, [furia]);
    near(applyAwake({ awake: { '0': 'heroi_vingador' } }, vingador).skills[0].vengeance, 0.85);

    // juízo: soma com o que a skill já tinha
    const golpe = S('Golpe', 20, 'dmg', 1, 1);
    golpe.missingHp = 0.20;
    const juizo = F('Lutador', 'Lutador', ['Terra'], 100, 10, 0, 0, [golpe]);
    const comJuizo = applyAwake({ awake: { '0': 'golpe_juizo' } }, juizo);
    near(comJuizo.skills[0].missingHp, 0.32);
    assert.equal(comJuizo.skills[0].awake, 'golpe_juizo');

    // bruto: liga o modo e soma o bônus de ATK (com teto de 100%)
    const bruto = S('Pancada', 20, 'dmg', 1, 1);
    bruto.bruto = true; bruto.brutoAtk = 0.25;
    const comBruto = applyAwake({ awake: { '0': 'golpe_bruto' } }, F('Lutador', 'Lutador', ['Terra'], 100, 10, 0, 0, [bruto]));
    assert.equal(comBruto.skills[0].bruto, true);
    near(comBruto.skills[0].brutoAtk, 0.55);
    const novoBruto = applyAwake({ awake: { '0': 'golpe_bruto' } }, F('Lutador', 'Lutador', ['Terra'], 100, 10, 0, 0, [S('Pancada', 20, 'dmg', 1, 1)]));
    near(novoBruto.skills[0].brutoAtk, 0.30);

    // crítico e cura contínua: duas fontes somam, a mais forte não substitui a outra
    const ritual = S('Ritual', 20, 'buff', 0, 0, [
        { type: 'stat', stat: 'crit', value: 8, target: 'self', duration: 10 },
        { type: 'stat', stat: 'crit', value: 6, target: 'self', duration: 10 },
        { type: 'regen', value: 2, every: 2, duration: 10, target: 'self' },
        { type: 'regen', value: 3, every: 2, duration: 10, target: 'self' }
    ]);
    const b = new Battle([F('Curador', 'Fofo', ['Luz'], 100, 10, 0, 0, [ritual])],
        [F('Alvo', 'Magico', 'Fogo', 100, 5, 0, 0, [S('Golpe', 10, 'dmg', 0.5, 1)])]);
    b.player('a').fighter.hp = 80;
    b.player('a').energy = 999;
    assert.equal(b.useSkill('a', 0), true);
    assert.equal(b.player('a').stat('crit'), 14, 'os dois buffs de crítico somam');
    b.tick(2000);
    assert.equal(b.player('a').fighter.hp, 85, 'as duas regenerações curam 2 + 3 HP juntas');
    console.log('ok - vingança/juízo/bruto/crítico/cura somam em vez de substituir');
}

// --- 17) transformação parcial e total são classes e pools separados ---
{
    const partial = S('Metamorfose', 40, 'buff', 0, 0, [{ type: 'transform', form: { name: 'Lobo' }, duration: 10 }]);
    const total = S('Transmutar', 40, 'buff', 0, 0, [{ type: 'transform', into: 'Criatura', duration: 10 }]);
    assert.ok(skillClasses(partial).has('transform_partial'), 'ef.form é parcial');
    assert.ok(!skillClasses(partial).has('transform_total'), 'parcial não é total');
    assert.ok(skillClasses(total).has('transform_total'), 'ef.into é total');
    assert.ok(!skillClasses(total).has('transform_partial'), 'total não é parcial');

    const c = fighter();
    const p = awakePool(partial, c).map(a => a.id);
    const t = awakePool(total, c).map(a => a.id);
    assert.ok(p.includes('desperta_vigor') && p.includes('partial_pulso'), 'pool parcial tem os dois grupos');
    assert.ok(!p.includes('total_duracao'), 'pool parcial não vê total');
    assert.ok(t.includes('total_duracao') && t.includes('total_garras'), 'pool total tem os dele');
    assert.ok(!t.includes('desperta_vigor') && !t.includes('partial_pulso'), 'pool total não vê parcial');
    assert.deepEqual(AWAKENINGS.filter(a => a.kind === 'transform_partial').length, 11);
    assert.deepEqual(AWAKENINGS.filter(a => a.kind === 'transform_total').length, 8);
    console.log('ok - transformação parcial vs total');
}

// --- 18) classes detalhadas têm pools próprios ---
{
    const c = fighter();
    const cases = [
        ['drain', S('Suco', 20, 'dmg', 1, 1, [{ type: 'lifesteal', percent: 20 }]), 'dreno_vampirico'],
        ['regen', S('Cura contínua', 20, 'heal', 0, 0, [{ type: 'regen', value: 2, every: 2 }]), 'regen_primavera'],
        ['cleanse', S('Purificar', 20, 'heal', 0, 0, [{ type: 'cleanse' }]), 'cleanse_total'],
        ['protect', S('Escudo', 20, 'buff', 0, 0, [{ type: 'shield' }]), 'protect_egide'],
        ['control', S('Atordoar', 20, 'debuff', 0, 0, [{ type: 'stun', duration: 2 }]), 'control_gelo'],
        ['summon', S('Invocar', 20, 'buff', 0, 0, [{ type: 'summon', name: 'Eco', mode: 'assist' }]), 'summon_ecos']
    ];
    for (const [cls, skill, expected] of cases) {
        assert.ok(skillClasses(skill).has(cls), `${skill.name} é da classe ${cls}`);
        const pool = awakePool(skill, c).map(a => a.id);
        assert.ok(pool.includes(expected), `${cls} vê ${expected}`);
        for (const [otherCls, , otherId] of cases) {
            if (otherCls === cls) continue;
            assert.ok(!pool.includes(otherId), `${cls} não vê ${otherId} (classe ${otherCls})`);
        }
    }
    for (const cls of SKILL_CLASSES) assert.ok(AWAKEN_LABEL(cls), `${cls} precisa de rótulo`);
    assert.equal(AWAKEN_SECTIONS.length, 16, 'todas as classes + universal + papel/elemento na UI');
    console.log('ok - pools de dreno/regen/purificação/proteção/controle/invocação');
}

// --- 19) expansão de papel e elemento cobre todos os grupos ---
{
    const roles = ['heroi', 'magico', 'selvagem', 'fofo', 'lutador', 'mecanico'];
    const elements = ['agua', 'fogo', 'eletrico', 'planta', 'vento', 'terra', 'trevas', 'luz', 'neutro'];
    assert.equal(AWAKENINGS.filter(a => a.kind === 'role').length, 70, '46 + 4 por papel');
    assert.equal(AWAKENINGS.filter(a => a.kind === 'element').length, 95, '59 + 4 por elemento');
    for (const r of roles) assert.ok(AWAKENINGS.filter(a => a.kind === 'role' && a.role === r).length >= 10, `papel ${r}`);
    for (const e of elements) assert.ok(AWAKENINGS.filter(a => a.kind === 'element' && a.element === e).length >= 10, `elemento ${e}`);
    assert.equal(AWAKENINGS.length, 273);
    const ids = AWAKENINGS.map(a => a.id);
    assert.equal(new Set(ids).size, ids.length, 'nenhum ID repetido');
    console.log('ok - papel 70, elemento 95, 273 despertares sem duplicata');
}

// --- 20) formSkillBonus altera as skills da criatura depois do attachForms ---
{
    const alt = F('Criatura', 'Selvagem', ['Terra'], 120, 12, 0, 0, [S('Garra', 10, 'dmg', 1, 1)]);
    const src = () => F('Druida', 'Magico', ['Planta'], 100, 10, 0, 0, [
        S('Metamorfose', 50, 'buff', 0, 0, [{ type: 'transform', into: 'Criatura', duration: 10, target: 'self' }])
    ]);
    const intoData = (id) => {
        const f = applyAwake({ awake: { '0': id } }, src());
        const [ready] = attachForms([f], [f, alt]);
        return ready.skills[0].effects.find(e => e.type === 'transform').intoData;
    };
    assert.equal(intoData('total_garras').skills[0].mult, 1.2, '+0,20 de multiplicador na forma');
    assert.ok(intoData('total_sede').skills[0].effects.some(e => e.type === 'lifesteal' && e.percent === 35),
        'roubo de 35% do dano na forma');
    assert.equal(intoData('total_duracao').skills[0].mult, 1, 'sem bônus nas skills');

    // "front" resolve a ficha dentro da luta — o bônus precisa valer também aí
    const front = applyAwake({ awake: { '0': 'total_garras' } }, F('Druida', 'Magico', ['Planta'], 100, 10, 0, 0, [
        S('Metamorfose', 50, 'buff', 0, 0, [{ type: 'transform', intoMode: 'front', duration: 10, target: 'self' }])
    ]));
    const b = new Battle([front], [alt]);
    b.player('a').energy = 999;
    assert.equal(b.useSkill('a', 0), true);
    assert.equal(b.player('a').fighter.skills[0].mult, 1.2, '+0,20 também em into front');
    console.log('ok - bônus de habilidade da forma total via attachForms (fixo e front)');
}

// --- 21) "Auto" usa o fit declarado nos despertares novos ---
{
    assert.equal(bestAwake([AWAKENING('total_duracao'), AWAKENING('universal_eficiencia')]).id, 'total_duracao');
    assert.equal(bestAwake([{ id: 'teste', fit: 99 }, AWAKENING('golpe_pesado')]).id, 'teste');
    for (const a of AWAKENINGS) if (a.kind !== 'universal') assert.ok(Number.isFinite(a.fit) || Object.hasOwn(a, 'fit') === false,
        `${a.id}: fit inválido`);
    console.log('ok - fit no melhor encaixe automático');
}

console.log('\nDespertar: tudo ok');
