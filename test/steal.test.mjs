// node test/steal.test.mjs — roubo de habilidade: pool, escolha, troca de slot, retorno e IA.
import assert from 'node:assert/strict';
import { Battle } from '../js/engine/battle.js';
import { stealCfg, battleStealPool, skillCost, materializeSkill } from '../js/engine/steal.js';
import { describeSkill, skillBadges } from '../js/engine/describe.js';
import { AI } from '../js/engine/ai.js';
import { toLegacyState } from '../js/game/view-state.js';

const sk = (name, cost, extra = {}) => ({ name, cost, type: 'dmg', mult: 0.2, hits: 1, critBonus: 0, critMult: 1, effects: [], ...extra });
const steal = (cost, cfg = {}) => ({ name: 'Roubo', cost, type: 'buff', mult: 0, hits: 0, critBonus: 0, critMult: 1, effects: [], steal: { from: 'foes', pick: 'choice', duration: 2, ...cfg } });
const copy = (cost, cfg = {}) => steal(cost, { mode: 'copy', ...cfg });
const fighter = (name, skills) => ({ id: name, name, rarity: 'normal', level: 1, role: 'Neutro', types: [], hp: 9999, maxHp: 9999, atk: 10, crit: 0, eva: 0, skills });
const mk = (a, b, seed = 1) => new Battle([fighter('A', a)], [fighter('B', b)], { seed });
const cast = (b, ref, i = 0) => { b.player('a').energy = 100; return b.useSkill('a', i, ref ? { steal: ref } : {}); };
const watch = (b, type) => { const seen = []; b.on(e => { if (!type || e.type === type) seen.push(e); }); return seen; };

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok -', name); };

t('pool: só o lado configurado e sem coringa/roubo', () => {
    const b = mk([steal(30), sk('Minha', 20)], [sk('Dele 1', 20), { ...sk('Roxa', 15), channel: true }, { ...sk('Carga', 25), chargeRequired: 2 }, steal(30), { ...sk('Caótica', 20), wild: { from: 'all' } }]);
    const pool = battleStealPool(b, b.player('a'), b.player('a').fighter.skills[0]).map(x => x.skill.name);
    assert.deepEqual(pool, ['Dele 1', 'Roxa', 'Carga']);
});

t('configuração: mode, from, pick, duration e cap', () => {
    assert.deepEqual(stealCfg(steal(30)), { mode: 'steal', from: 'foes', pick: 'choice', duration: 2, maxCostMult: 0 });
    assert.equal(stealCfg(steal(30, { mode: 'copy' })).mode, 'copy');
    assert.equal(stealCfg(steal(30, { from: 'allies', pick: 'strongest', duration: 9, maxCostMult: 1 })).pick, 'strongest');
    const b = new Battle([fighter('A', [steal(30, { maxCostMult: 1, from: 'all' })]), fighter('Reserva', [sk('Igual', 30), sk('Cara', 31)])], [fighter('B', [sk('X', 30)])], { seed: 1 });
    assert.deepEqual(battleStealPool(b, b.player('a'), b.player('a').fighter.skills[0]).map(x => x.skill.name), ['Igual', 'X']);
});

t('cópia: a skill COPIADA custa 25% menos; copiar custa o normal', () => {
    assert.equal(skillCost(copy(40)), 40);                       // o ato de copiar não tem desconto
    assert.equal(materializeSkill(copy(40)).cost, 40);
    const b = mk([copy(40)], [sk('Dele', 60)]);
    assert.equal(b.player('a').fighter.skills[0].cost, 40);      // materializado na luta
    assert.equal(cast(b, { side: 'b', char: 0, slot: 0 }), true);
    assert.equal(b.player('a').energy, 60);                      // pagou 40 pelo ato
    assert.equal(b.player('a').fighter.skills[0].name, 'Dele');
    assert.equal(b.player('a').fighter.skills[0].cost, 45);      // a copiada custa 60 × 75%
    b.player('a').energy = 50;
    assert.equal(b.useSkill('a', 0), true);                      // usa a copiada por 45
    assert.equal(b.player('a').energy, 5);
    assert.equal(b.player('b').fighter.skills[0].lockedBy, undefined);
    b.player('b').energy = 100;
    assert.equal(b.useSkill('b', 0), true);                      // o dono usa a dele pelo custo cheio
    assert.equal(b.player('b').energy, 40);
});

t('roubo: a skill roubada mantém o custo original', () => {
    const b = mk([steal(30)], [sk('Alvo', 60)]);
    assert.equal(cast(b, { side: 'b', char: 0, slot: 0 }), true);
    assert.equal(b.player('a').fighter.skills[0].cost, 60);
});

t('roubo bloqueia o dono enquanto durar', () => {
    const b = mk([steal(30)], [sk('Dele', 40)]);
    assert.equal(cast(b, { side: 'b', char: 0, slot: 0 }), true);
    const alvo = b.player('b').fighter.skills[0];
    assert.equal(alvo.lockedBy.length, 1);
    b.player('b').energy = 100;
    assert.equal(b.useSkill('b', 0), false);                     // dono sem usar
    assert.equal(b.player('b').energy, 100);                     // não gasta energia
    b.tick(2100);
    assert.equal(alvo.lockedBy, undefined);                     // desbloqueou
    assert.equal(b.useSkill('b', 0), true);
});

t('pool ignora skill bloqueada e cópia temporária', () => {
    const b = mk([steal(30), sk('Minha', 10)], [sk('Alvo', 40), sk('Outra', 20)]);
    assert.equal(cast(b, { side: 'b', char: 0, slot: 0 }), true);
    const outra = { name: 'OutroRoubo', cost: 30, type: 'buff', mult: 0, hits: 0, critBonus: 0, critMult: 1, effects: [], steal: { from: 'foes', pick: 'choice', duration: 2 } };
    const pool = battleStealPool(b, b.player('a'), outra).map(x => x.skill.name);
    assert.deepEqual(pool, ['Outra']);
});

t('as suas skills nunca entram no pool (mesmo com "todos")', () => {
    const b = new Battle([fighter('A', [steal(30, { from: 'all' }), sk('Minha', 20)]), fighter('Reserva', [sk('Reserva dela', 30)])],
        [fighter('B', [sk('Inimigo', 20)])], { seed: 1 });
    const pool = battleStealPool(b, b.player('a'), b.player('a').fighter.skills[0]).map(x => x.skill.name);
    assert.ok(!pool.includes('Minha'));                       // do próprio usuário: fora
    assert.deepEqual(pool.sort(), ['Inimigo', 'Reserva dela'].sort());   // aliados de reserva: dentro
});

t('as suas skills nunca entram no pool (aliados idem)', () => {
    const b = new Battle([fighter('A', [steal(30, { from: 'allies' }), sk('Minha', 20)]), fighter('Reserva', [sk('Reserva dela', 30)])],
        [fighter('B', [sk('Inimigo', 20)])], { seed: 1 });
    const pool = battleStealPool(b, b.player('a'), b.player('a').fighter.skills[0]).map(x => x.skill.name);
    assert.deepEqual(pool, ['Reserva dela']);                 // só o reserva, não a sua skill, não o inimigo
});

t('o ladrão cair desbloqueia o dono', () => {
    const b = mk([steal(30)], [sk('Alvo', 40)]);
    assert.equal(cast(b, { side: 'b', char: 0, slot: 0 }), true);
    const A = b.player('a');
    b.damageFighter(A, A.fighter, 99999, { source: 'teste' });
    b.checkDeaths(A);
    assert.equal(b.player('b').fighter.skills[0].lockedBy, undefined);
});

t('transformar o ladrão desbloqueia o dono', () => {
    const transform = { name: 'Forma', cost: 20, type: 'buff', mult: 0, hits: 0, critBonus: 0, critMult: 1,
        effects: [{ type: 'transform', duration: 2, form: { name: 'Forma' } }] };
    const b = mk([steal(30), transform], [sk('Alvo', 40)]);
    assert.equal(cast(b, { side: 'b', char: 0, slot: 0 }), true);
    assert.equal(b.useSkill('a', 1), true);
    assert.equal(b.player('b').fighter.skills[0].lockedBy, undefined);
});

t('a IA não usa skill bloqueada', () => {
    const b = mk([steal(30)], [sk('Alvo', 40), sk('Outra', 20)]);
    assert.equal(cast(b, { side: 'b', char: 0, slot: 0 }), true);
    const ai = new AI(b, 'b', { seed: 1 });
    b.player('b').energy = 100;
    assert.equal(ai.cast(0, b.player('b').fighter), false);
    assert.equal(ai.cast(1, b.player('b').fighter), true);
});

t('escolha explícita: paga o custo, troca o slot e volta no fim', () => {
    const b = mk([steal(30), sk('Apoio', 10)], [sk('Roubada', 40)]);
    const back = watch(b, 'skillReturn');
    assert.equal(cast(b, { side: 'b', char: 0, slot: 0 }), true);
    assert.equal(b.player('a').energy, 70);
    assert.equal(b.player('a').fighter.skills[0].name, 'Roubada');
    assert.equal(b.player('a').fighter.skills[0].cost, 40);
    assert.equal(b.player('a').fighter.skills[0].stolen.from, 'B');
    b.tick(1000);
    assert.equal(b.player('a').fighter.skills[0].name, 'Roubada');   // ainda no prazo
    b.tick(1100);
    assert.equal(b.player('a').fighter.skills[0].name, 'Roubo');     // devolveu
    assert.equal(back.length, 1);
    assert.equal(back[0].skill, 'Roubada');
    assert.equal(back[0].back, 'Roubo');
});

t('escolha inválida: não gasta energia nem troca', () => {
    const b = mk([steal(30)], [sk('X', 40)]);
    assert.equal(cast(b, { side: 'a', char: 0, slot: 0 }), false);   // o próprio roubo não pode ser alvo
    assert.equal(cast(b, { side: 'b', char: 0, slot: 9 }), false);
    assert.equal(b.player('a').energy, 100);
    assert.equal(b.player('a').fighter.skills[0].name, 'Roubo');
});

t('pool vazio: não gasta energia', () => {
    const b = mk([steal(10)], [{ ...sk('Caótica', 20), wild: { from: 'all' } }]);
    assert.equal(cast(b, null), false);
    assert.equal(b.player('a').energy, 100);
});

t('pick automático: a mais forte e a mais barata', () => {
    const strong = mk([steal(30, { pick: 'strongest' })], [sk('Barata', 10), sk('Forte', 70)]);
    assert.equal(cast(strong, null), true);
    assert.equal(strong.player('a').fighter.skills[0].name, 'Forte');

    const cheap = mk([steal(30, { pick: 'cheapest' })], [sk('Barata', 10), sk('Forte', 70)]);
    assert.equal(cast(cheap, null), true);
    assert.equal(cheap.player('a').fighter.skills[0].name, 'Barata');
});

t('modo "choice" sem escolha não usa (a UI manda o alvo)', () => {
    const b = mk([steal(30)], [sk('X', 20)]);
    assert.equal(cast(b, null), false);
    assert.equal(b.player('a').energy, 100);
});

t('trocar de lutador mantém o roubo; o tempo continua correndo', () => {
    const b = new Battle([fighter('A', [steal(30)]), fighter('B', [sk('Outra', 20)])], [fighter('C', [sk('Roubada', 40)])], { seed: 1 });
    b.player('a').energy = 100;
    assert.equal(b.useSkill('a', 0, { steal: { side: 'b', char: 0, slot: 0 } }), true);
    assert.equal(b.switchTo('a', 1), true);
    assert.equal(b.player('a').fighter.skills[0].name, 'Outra');
    assert.equal(b.player('a').team[0].skills[0].name, 'Roubada');   // continua no reserva
    b.tick(2100);
    assert.equal(b.player('a').team[0].skills[0].name, 'Roubo');     // expirou no banco
});

t('o lutador cair devolve o slot', () => {
    const b = mk([steal(30)], [sk('Roubada', 40)]);
    assert.equal(cast(b, { side: 'b', char: 0, slot: 0 }), true);
    const A = b.player('a');
    b.damageFighter(A, A.fighter, 99999, { source: 'teste' });
    b.checkDeaths(A);
    assert.equal(A.team[0].skills[0].name, 'Roubo');
});

t('transformar encerra o roubo antes de assumir a forma', () => {
    const transform = { name: 'Forma', cost: 20, type: 'buff', mult: 0, hits: 0, critBonus: 0, critMult: 1,
        effects: [{ type: 'transform', duration: 2, form: { name: 'Forma' } }] };
    const b = mk([steal(30), transform], [sk('Roubada', 40)]);
    assert.equal(cast(b, { side: 'b', char: 0, slot: 0 }), true);
    assert.equal(b.useSkill('a', 1), true);                          // usa a transformação
    assert.equal(b.player('a').fighter.skills[0].name, 'Roubo');
    b.tick(2100);                                                     // forma acaba; roubo já tinha voltado
    assert.equal(b.player('a').fighter.skills[0].name, 'Roubo');
});

t('IA escolhe sozinha a melhor skill do pool', () => {
    const b = new Battle([fighter('Humano', [sk('Fraco', 10, { mult: 0.2 }), sk('Forte', 10, { mult: 0.9 })])],
        [fighter('IA', [steal(20)])], { seed: 3 });
    const ai = new AI(b, 'b', { seed: 3 });
    b.player('b').energy = 100;
    assert.equal(ai.cast(0, b.player('b').fighter), true);
    assert.equal(b.player('b').fighter.skills[0].name, 'Forte');
});

t('descrição e selo', () => {
    assert.ok(skillBadges(steal(30))[0].includes('Roubo'));
    const txt = describeSkill(steal(30), 10).join(' ');
    assert.ok(txt.includes('escolher'));
    assert.ok(txt.includes('2s'));
    assert.ok(txt.includes('NÃO consegue usar'));
    assert.ok(describeSkill(steal(30, { pick: 'strongest', from: 'all' }), 10).join(' ').includes('mais forte'));
    assert.ok(skillBadges(copy(40))[0].includes('Cópia'));
    const txtC = describeSkill(copy(40), 10).join(' ');
    assert.ok(txtC.includes('CÓPIA'));
    assert.ok(txtC.includes('40 de energia'));
    assert.ok(txtC.includes('75% do custo original'));
    assert.ok(txtC.includes('continua com a skill'));
});

t('snapshot pela rede: o slot roubado chega marcado para a UI', () => {
    const b = mk([steal(30)], [sk('Roubada', 40)]);
    assert.equal(cast(b, { side: 'b', char: 0, slot: 0 }), true);
    const snap = JSON.parse(JSON.stringify(b.snapshot()));
    const st = toLegacyState(snap, { a: { team: b.player('a').team }, b: { team: b.player('b').team } });
    assert.equal(st.p1.team[0].skills[0].name, 'Roubada');
    assert.deepEqual(st.p1.team[0].stolen, [{ slot: 0, from: 'B', left: 2000, mode: 'steal' }]);
    assert.equal(st.p2.team[0].skills[0].lockedBy.length, 1);
});

t('roubo durante a forma some quando a forma acaba', () => {
    const transform = { name: 'Forma', cost: 20, type: 'buff', mult: 0, hits: 0, critBonus: 0, critMult: 1,
        effects: [{ type: 'transform', duration: 2, form: { name: 'Forma' } }] };
    const b = mk([transform, steal(30, { duration: 10 })], [sk('Roubada', 40)]);
    b.player('a').energy = 100;
    assert.equal(b.useSkill('a', 0), true);                            // entra na forma
    assert.equal(b.useSkill('a', 1, { steal: { side: 'b', char: 0, slot: 0 } }), true);   // rouba durante a forma
    assert.equal(b.player('a').fighter.skills[1].name, 'Roubada');
    b.tick(1100);
    assert.equal(b.player('a').fighter.skills[1].name, 'Roubada');     // ainda na forma e no prazo
    b.tick(1000);                                                       // a forma termina antes do roubo
    assert.equal(b.player('a').fighter.skills[1].name, 'Roubo');
    assert.equal(b.player('a').mods.some(m => m.tag === 'steal'), false);   // nada de roubo órfão
    b.tick(9000);
    assert.equal(b.player('a').fighter.skills[1].name, 'Roubo');
});

t('roubo e cópia ao mesmo tempo: cada slot guarda a sua skill', () => {
    const roubo = { ...steal(20), name: 'Roubo' }, copia = { ...copy(20), name: 'Cópia' };
    const b = mk([roubo, copia], [sk('Alvo', 30), sk('Outro', 20)]);
    const A = b.player('a');
    A.energy = 100;
    assert.equal(b.useSkill('a', 0, { steal: { side: 'b', char: 0, slot: 0 } }), true);
    A.energy = 100;
    assert.equal(b.useSkill('a', 1, { steal: { side: 'b', char: 0, slot: 1 } }), true);
    assert.equal(A.fighter.skills[0].name, 'Alvo');
    assert.equal(A.fighter.skills[1].name, 'Outro');
    assert.equal(A.mods.filter(m => m.tag === 'steal').length, 2);       // os dois convivem
    assert.equal(b.player('b').fighter.skills[0].lockedBy.length, 1);    // roubo: dono sem usar
    assert.equal(b.player('b').fighter.skills[1].lockedBy, undefined);   // cópia: dono continua
    b.player('b').energy = 100;
    assert.equal(b.useSkill('b', 1), true);                              // o dono usa a copiada
    b.tick(1900);
    assert.equal(A.fighter.skills[0].name, 'Alvo');                      // os dois ainda no prazo
    assert.equal(A.fighter.skills[1].name, 'Outro');
    b.tick(200);
    assert.equal(A.fighter.skills[0].name, 'Roubo');                     // cada slot volta sozinho
    assert.equal(A.fighter.skills[1].name, 'Cópia');
    assert.equal(A.mods.some(m => m.tag === 'steal'), false);
});

t('IA usa roubo e cópia juntos quando precisa', () => {
    const b = new Battle([fighter('Humano', [sk('Alvo', 30), sk('Outro', 20)])],
        [fighter('IA', [{ ...copy(20), name: 'Cópia' }, { ...steal(20), name: 'Roubo' }])], { seed: 3 });
    const ai = new AI(b, 'b', { seed: 3 });
    const IA = b.player('b');
    IA.energy = 100;
    assert.equal(ai.cast(0, IA.fighter), true);
    IA.energy = 100;
    assert.equal(ai.cast(1, IA.fighter), true);
    assert.equal(IA.mods.filter(m => m.tag === 'steal').length, 2);
    assert.ok(IA.fighter.skills[0].stolen && IA.fighter.skills[1].stolen);
});

t('IA respeita a regra "mais forte" configurada na skill', () => {
    const b = new Battle([fighter('Humano', [sk('Barata', 10, { mult: 0.2 }), sk('Forte', 70, { mult: 0.9 })])],
        [fighter('IA', [steal(20, { pick: 'strongest' })])], { seed: 3 });
    const ai = new AI(b, 'b', { seed: 3 });
    b.player('b').energy = 100;
    assert.equal(ai.cast(0, b.player('b').fighter), true);
    assert.equal(b.player('b').fighter.skills[0].name, 'Forte');        // não cai no "melhor valor/energia"
});

t('IA não rouba a skill do próprio aliado (roubo), mas copia sem problema', () => {
    const roubo = new Battle([fighter('IA', [steal(20, { from: 'all' })]), fighter('Aliado', [sk('Aliada', 10, { mult: 2 })])],
        [fighter('Inimigo', [sk('Inimiga', 10, { mult: 0.5 })])], { seed: 2 });
    const aiR = new AI(roubo, 'a', { seed: 2 });
    roubo.player('a').energy = 100;
    assert.equal(aiR.cast(0, roubo.player('a').fighter), true);
    assert.equal(roubo.player('a').fighter.skills[0].name, 'Inimiga');   // prefere o inimigo
    assert.equal(roubo.player('a').team[1].skills[0].lockedBy, undefined);

    const copia = new Battle([fighter('IA', [copy(20, { from: 'allies' })]), fighter('Aliado', [sk('Aliada', 10, { mult: 2 })])],
        [fighter('Inimigo', [sk('Inimiga', 10, { mult: 0.5 })])], { seed: 2 });
    const aiC = new AI(copia, 'a', { seed: 2 });
    copia.player('a').energy = 100;
    assert.equal(aiC.cast(0, copia.player('a').fighter), true);
    assert.equal(copia.player('a').fighter.skills[0].name, 'Aliada');     // copiar do aliado é seguro
    assert.equal(copia.player('a').team[1].skills[0].lockedBy, undefined);
});

t('IA evita skill que não consegue pagar dentro da duração', () => {
    const b = new Battle([fighter('Humano', [sk('Nuke', 60, { mult: 8 }), sk('Fraco', 10, { mult: 1.2 })])],
        [fighter('IA', [steal(20, { duration: 2 })])], { seed: 3 });
    const ai = new AI(b, 'b', { seed: 3 });
    b.player('b').energy = 30;                                          // sobram 10 + 12s de regen = 22
    assert.equal(ai.cast(0, b.player('b').fighter), true);
    assert.equal(b.player('b').fighter.skills[0].name, 'Fraco');        // Nuke custa 60: ficaria inútil
});

t('snapshot marca os dois slots roubados ao mesmo tempo', () => {
    const roubo = { ...steal(20), name: 'Roubo' }, copia = { ...copy(20), name: 'Cópia' };
    const b = mk([roubo, copia], [sk('Alvo', 30), sk('Outro', 20)]);
    const A = b.player('a');
    A.energy = 100;
    b.useSkill('a', 0, { steal: { side: 'b', char: 0, slot: 0 } });
    A.energy = 100;
    b.useSkill('a', 1, { steal: { side: 'b', char: 0, slot: 1 } });
    const snap = JSON.parse(JSON.stringify(b.snapshot()));
    const st = toLegacyState(snap, { a: { team: A.team }, b: { team: b.player('b').team } });
    assert.deepEqual(st.p1.team[0].stolen, [
        { slot: 0, from: 'B', left: 2000, mode: 'steal' },
        { slot: 1, from: 'B', left: 2000, mode: 'copy' }
    ]);
});

console.log(`\n${n} testes do roubo de habilidade passaram`);
