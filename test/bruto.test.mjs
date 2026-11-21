// node test/bruto.test.mjs — golpe BRUTO (por habilidade) e efeito de resistência a crítico.
// Bruto: não crita, não gera caixa, soma % do ATK ao dano e essa parte acerta mesmo na esquiva.
// crit_resist: corta 75% do dano SÓ quando o golpe é crítico; dano normal não muda.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Battle } from '../js/engine/battle.js';
import { AI } from '../js/engine/ai.js';
import { Modifier } from '../js/engine/modifiers.js';
import { describeEffect, describeSkill, skillBadges } from '../js/engine/describe.js';

const t = (name, fn) => { fn(); console.log('ok -', name); };

const S = (name, cost, type, mult, hits, effects = [], extra = {}) =>
    ({ name, cost, type, mult, hits, critBonus: 0, critMult: 1, effects, ...extra });
const F = (id, name, o = {}) => ({
    id, name, rarity: 'normal', role: 'Neutro', types: ['Neutro'], image: '',
    hp: o.hp ?? 100, maxHp: o.hp ?? 100, atk: o.atk ?? 10, crit: o.crit ?? 0, eva: o.eva ?? 0,
    skills: o.skills || [S('Golpe', 20, 'dmg', 1, 1)], ...o
});
// rng determinístico: tudo com chance > 0 acontece (força crítico e esquiva quando o alvo tem eva)
const forceYes = (b) => {
    b.rng = { chance: (p) => p > 0, next: () => 0.5, pick: (a) => a[0] };
    return b;
};
const fill = (b, side) => { b.player(side).energy = 100; };
const fight = (skillsA, defender = {}, skillsB = []) => {
    const b = forceYes(new Battle(
        [F('a', 'Brutamontes', { atk: 10, crit: 100, skills: skillsA })],
        [F('b', 'Alvo', { hp: 200, skills: skillsB, ...defender })]
    ));
    fill(b, 'a'); fill(b, 'b');
    return b;
};

t('bruto não crita e não gera caixa, mesmo com crítico garantido', () => {
    const bruto = S('Pancada', 20, 'dmg', 1, 1, [], { bruto: true, brutoAtk: 0.25 });
    const normal = S('Pancada', 20, 'dmg', 1, 1);
    const b = fight([bruto]);
    const evs = []; b.on(e => evs.push(e));
    assert.equal(b.useSkill('a', 0), true);
    // 10 de ATK × 1 de mult + 25% do ATK = 12 (sem multiplicador de crítico)
    assert.equal(b.player('b').fighter.hp, 188);
    assert.equal(evs.some(e => e.type === 'damage' && e.crit), false, 'nenhum evento de crítico');
    assert.equal(b.drops.length, 0, 'sem caixa: nem a garantida por crítico, nem a de 20%');
    assert.equal(b.player('a').fighter.crit, 100, 'o atacante tem crítico garantido');

    const ctrl = fight([normal]);
    forceYes(ctrl);
    ctrl.useSkill('a', 0);
    assert.equal(ctrl.player('b').fighter.hp, 185, 'sem bruto, o crítico 1.5x causaria 15');
    assert.equal(ctrl.drops.length, 1, 'o ataque normal gera caixa por crítico');
});

t('golpe bruto soma o bônus de ATK a cada golpe que acerta', () => {
    const b = fight([S('Pancada', 20, 'dmg', 1, 1, [], { bruto: true, brutoAtk: 0.4 })]);
    b.useSkill('a', 0);
    assert.equal(b.player('b').fighter.hp, 186);       // 10 + 40% do ATK = 14
});

t('se o alvo esquiva, só a parte do ATK do golpe bruto ainda acerta', () => {
    const eva = { eva: 76 };                            // teto EVA_CAP: rng forçado sempre esquiva
    const b = fight([S('Pancada', 20, 'dmg', 1, 1, [], { bruto: true, brutoAtk: 0.4 })], eva);
    const evs = []; b.on(e => evs.push(e));
    b.useSkill('a', 0);
    assert.equal(b.player('b').fighter.hp, 196, '40% do ATK = 4 de dano residual');
    assert.equal(evs.some(e => e.type === 'dodge'), true, 'a esquiva aconteceu');
    const graze = evs.find(e => e.type === 'graze');
    assert.equal(graze?.amount, 4);
    assert.equal(graze?.side, 'b', 'o aviso aparece sobre quem esquivou');

    const ctrl = fight([S('Pancada', 20, 'dmg', 1, 1)], eva);
    ctrl.useSkill('a', 0);
    assert.equal(ctrl.player('b').fighter.hp, 200, 'sem bruto, esquiva não causa dano');
    assert.equal(evs.filter(e => e.type === 'graze').length, 1, 'só o bruto gera aviso de dano residual');
});

t('resistência a crítico corta 75% só do dano crítico', () => {
    const defesa = S('Pele Grossa', 20, 'buff', 0, 0,
        [{ type: 'crit_resist', target: 'self', value: 75, duration: 6 }]);
    const b = fight([S('Crítico', 20, 'dmg', 1, 1)], {}, [defesa]);
    b.useSkill('b', 0);
    assert.equal(b.player('b').mods.some(m => m.key === 'crit_resist' && m.data?.cut === 75), true);
    b.useSkill('a', 0);
    assert.equal(b.player('b').fighter.hp, 197, 'crítico 15 vira 3 (leva 25%)');
});

t('resistência a crítico não afeta ataque normal', () => {
    const defesa = S('Pele Grossa', 20, 'buff', 0, 0,
        [{ type: 'crit_resist', target: 'self', value: 75, duration: 6 }]);
    const b = fight([S('Normal', 20, 'dmg', 1, 1)], {}, [defesa]);
    b.player('a').fighter.crit = 0;
    b.useSkill('b', 0);
    b.useSkill('a', 0);
    assert.equal(b.player('b').fighter.hp, 190, 'dano normal continua 10');
});

t('a IA entende bruto e resistência a crítico', () => {
    const ai = new AI(2);
    const atk = F('a', 'Bruto', { atk: 10, crit: 100, skills: [S('Pancada', 20, 'dmg', 1, 1, [], { bruto: true, brutoAtk: 0.4 })] });
    const def = F('b', 'Alvo', { eva: 76, hp: 200 });
    const b = new Battle([atk], [def]);
    const A = b.player('a'), D = b.player('b');

    const brutoDmg = ai.dmgOf(A, D, atk.skills[0]);
    assert.ok(brutoDmg.exp > 0 && brutoDmg.exp < 14, `dano esperado com esquiva: ${brutoDmg.exp}`);
    const semBruto = ai.dmgOf(A, D, S('Pancada', 20, 'dmg', 1, 1));
    assert.ok(semBruto.exp < brutoDmg.exp, 'sem bruto a esquiva anula bem mais dano');

    const crt = S('Crítico', 20, 'dmg', 1, 1);
    const antes = ai.dmgOf(A, D, crt).exp;
    D.addMod(new Modifier({ key: 'crit_resist', tag: 'buff', durationMs: 6000, data: { cut: 75 } }));
    assert.ok(ai.dmgOf(A, D, crt).exp < antes, 'a IA desconta a resistência ao avaliar crítico');
});

t('descrição e Criador expõem as duas opções', () => {
    const sk = describeSkill(S('Pancada', 20, 'dmg', 1, 1, [], { bruto: true, brutoAtk: 0.25 }), 10);
    assert.ok(sk.some(x => /BRUTO: \+25% do ATK, não critica e acerta mesmo se o alvo esquivar/.test(x)));
    assert.ok(skillBadges(S('Pancada', 20, 'dmg', 1, 1, [], { bruto: true, brutoAtk: 0.25 })).includes('💪 Bruto'));
    assert.match(describeEffect({ type: 'crit_resist', value: 75, duration: 6 }), /75% menos dano.*Ataques normais não mudam/);

    const js = fs.readFileSync(new URL('../js/pages/criador.js', import.meta.url), 'utf8');
    assert.match(js, /s\$\{i\}_bruto/);
    assert.match(js, /s\$\{i\}_brutoAtk/);
    assert.match(js, /crit_resist:/);
});
