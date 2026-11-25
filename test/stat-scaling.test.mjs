// node test/stat-scaling.test.mjs — habilidades que escalam com atributos (vida máxima, esquiva)
// e efeitos de cura por vida máxima / buffs percentuais.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Battle } from '../js/engine/battle.js';
import { AI } from '../js/engine/ai.js';
import { Modifier } from '../js/engine/modifiers.js';
import { normalize } from '../js/engine/effects.js';
import { describeEffect, describeSkill, skillBadges } from '../js/engine/describe.js';

const t = (name, fn) => { fn(); console.log('ok -', name); };
const S = (name, type, effects = [], extra = {}) =>
    ({ name, cost: 20, type, mult: extra.mult ?? 0, hits: extra.mult ? 1 : 0, critBonus: 0, critMult: 1, effects, ...extra });
const F = (id, o = {}) => ({
    id, name: id, rarity: 'normal', role: 'Neutro', types: ['Neutro'], image: '',
    hp: o.hp ?? 100, maxHp: o.hp ?? 100, atk: o.atk ?? 10, crit: o.crit ?? 0, eva: o.eva ?? 0,
    skills: o.skills || [S('Golpe', 'dmg', [], { mult: 1 })], ...o
});
const fight = (skill, attacker = {}, defender = {}, rng = (p) => p > 0) => {
    const b = new Battle([F('a', { atk: 10, hp: 100, ...attacker, skills: [skill] })],
        [F('b', { hp: 300, ...defender })]);
    b.rng = { chance: rng, next: () => 0.5, pick: (a) => a[0] };
    b.player('a').energy = 100;
    return b;
};
const hit = (b) => { b.useSkill('a', 0); return b.player('b').fighter.hp; };

t('% da vida máxima soma ao ATK, com teto de 20%', () => {
    const normal = hit(fight(S('Golpe', 'dmg', [], { mult: 1 })));
    const escalado = hit(fight(S('Golpe', 'dmg', [], { mult: 1, hpScale: 0.05 })));
    const clampado = hit(fight(S('Golpe', 'dmg', [], { mult: 1, hpScale: 0.5 })));
    assert.equal(normal, 290);                  // 10 de ATK
    assert.equal(escalado, 285);                // 10 + 5% de 100 = 15
    assert.equal(clampado, 270);                // save antigo 50% cai no teto de 20%: 10 + 20
});

t('% da esquiva soma ao ATK e usa a esquiva final', () => {
    const b = fight(S('Golpe', 'dmg', [], { mult: 1, evaScale: 0.1 }), { eva: 30 });
    assert.equal(hit(b), 287);                  // 10 + 10% de 30 = 13
    const withBuff = fight(S('Golpe', 'dmg', [], { mult: 1, evaScale: 0.1 }), { eva: 30 });
    withBuff.player('a').addMod(new Modifier({ key: 'buff', tag: 'buff', durationMs: 5000, stats: { eva: 10 } }));
    assert.equal(hit(withBuff), 286);           // 10 + 10% de 40 = 14
    assert.equal(hit(fight(S('Golpe', 'dmg', [], { mult: 1, evaScale: 0.5 }), { eva: 30 })), 284);
    // 50% cai no teto de 20%: 10 + 6
});

t('as escalas somam e entram antes de tipo e crítico', () => {
    const b = fight(S('Golpe', 'dmg', [], { mult: 1, hpScale: 0.05, evaScale: 0.1 }),
        { eva: 20, crit: 10 });
    b.useSkill('a', 0);
    // 10 de ATK + 5 de vida + 2 de esquiva = 17; crítico 1.5x = 25
    assert.equal(b.player('b').fighter.hp, 275);
});

t('cura por vida máxima: de quem usa e de quem recebe', () => {
    const b = fight(S('Cura', 'heal', [
        { type: 'heal_max', target: 'self', value: 25 },
        { type: 'heal_target_max', target: 'self', value: 30 }
    ]), { hp: 40, maxHp: 100 });
    b.useSkill('a', 0);
    // 25% de 100 (quem usa) + 30% de 100 (quem recebe = o próprio usuário)
    assert.equal(b.player('a').fighter.hp, 95);
});

t('cura por vida máxima em equipe usa a máxima de cada aliado', () => {
    const heal = S('Cura', 'buff', [{ type: 'heal_target_max', target: 'self', value: 25, team: true }]);
    const b = new Battle(
        [F('a1', { hp: 10, maxHp: 100, skills: [heal] }), F('a2', { hp: 60, maxHp: 200, skills: [heal] })],
        [F('b', { hp: 300 })]
    );
    b.rng = { chance: () => false, next: () => 0.5, pick: (a) => a[0] };
    b.player('a').energy = 100;
    b.useSkill('a', 0);
    const [f1, f2] = b.player('a').team;
    assert.equal(f1.hp, 35);                    // 25% de 100
    assert.equal(f2.hp, 110);                   // 25% de 200
});

t('curas legadas continuam funcionando (heal, heal_team, heal_max, heal_target_max)', () => {
    const b1 = fight(S('Cura', 'heal', [{ type: 'heal', target: 'self', value: 7, atkPercent: 50 }]),
        { atk: 20, hp: 40, maxHp: 100 });
    b1.useSkill('a', 0);
    assert.equal(b1.player('a').fighter.hp, 57);                 // 7 fixos + 50% de 20 de ATK

    const b2 = fight(S('Cura', 'heal', [{ type: 'heal_max', target: 'self', value: 25 }]),
        { atk: 20, hp: 40, maxHp: 100 });
    b2.useSkill('a', 0);
    assert.equal(b2.player('a').fighter.hp, 65);                 // 25% da máxima de quem usa

    const b3 = fight(S('Cura', 'heal', [{ type: 'heal_target_max', target: 'self', value: 30 }]),
        { hp: 40, maxHp: 100 });
    b3.useSkill('a', 0);
    assert.equal(b3.player('a').fighter.hp, 70);                 // 30% da máxima de quem recebe

    const heal = S('Cura', 'heal', [{ type: 'heal_team', target: 'self', value: 12 }]);
    const bt = new Battle(
        [F('a1', { hp: 10, maxHp: 100, skills: [heal] }), F('a2', { hp: 60, maxHp: 200, skills: [heal] })],
        [F('b', { hp: 300 })]
    );
    bt.rng = { chance: () => false, next: () => 0.5, pick: (a) => a[0] };
    bt.player('a').energy = 100;
    bt.useSkill('a', 0);
    assert.equal(bt.player('a').team[0].hp, 22);
    assert.equal(bt.player('a').team[1].hp, 72);

    for (const type of ['heal', 'heal_team', 'heal_max', 'heal_target_max']) {
        assert.equal(normalize({ type, target: 'self', value: 10 }).type, type);
        assert.doesNotMatch(describeEffect({ type, target: 'self', value: 10 }), /desconhecido/i);
    }
});

t('heal_scaled: ATK, vida máxima sua e vida máxima do alvo no mesmo efeito', () => {
    const heal = (base, attacker = {}, target = {}) => {
        const b = fight(S('Cura', 'heal', [{ type: 'heal_scaled', target: 'self', base, percent: 25, value: 2 }]),
            attacker, target);
        b.useSkill('a', 0);
        return b.player('a').fighter.hp;
    };
    assert.equal(heal('atk', { atk: 20, hp: 40, maxHp: 100 }), 47);      // 25% de 20 + 2
    assert.equal(heal('self', { atk: 20, hp: 40, maxHp: 100 }), 67);      // 25% de 100 + 2
    assert.equal(heal('target', { atk: 20, hp: 40, maxHp: 100 }), 67);    // self-target: 25% de 100 + 2
});

t('heal_scaled em equipe usa a base de cada aliado', () => {
    const heal = S('Cura', 'heal', [{ type: 'heal_scaled', target: 'self', base: 'target', percent: 25, team: true }]);
    const b = new Battle(
        [F('a1', { hp: 10, maxHp: 100, skills: [heal] }), F('a2', { hp: 60, maxHp: 200, skills: [heal] })],
        [F('b', { hp: 300 })]
    );
    b.rng = { chance: () => false, next: () => 0.5, pick: (a) => a[0] };
    b.player('a').energy = 100;
    b.useSkill('a', 0);
    const [f1, f2] = b.player('a').team;
    assert.equal(f1.hp, 35);
    assert.equal(f2.hp, 110);
});

t('heal_scaled normaliza, descreve e avisa a IA', () => {
    const n = normalize({ type: 'heal_scaled', base: 'vida', percent: 30, team: true });
    assert.equal(n.base, 'atk', 'base inválida cai em ATK em vez de estourar o save');
    assert.equal(n.target, 'self');
    assert.equal(n.team, true);
    assert.match(describeEffect({ type: 'heal_scaled', base: 'target', percent: 30, value: 5, team: true }),
        /30% da vida máxima de quem recebe \+ 5 HP fixos em cada aliado vivo/);

    const ai = new AI(2);
    const c = F('a', { atk: 20, hp: 40, maxHp: 100 });
    const foe = F('b', { hp: 300 });
    const wrap = (fighter) => ({ fighter, energy: 50, mods: [], has: () => false, sum: () => 0,
        mult: () => 1, team: [fighter] });
    const Sctx = { P: wrap(c), F: wrap(c), c, t: foe,
        foeDpe: 10, foeRate: 1, myDpe: 10, myRate: 1, foeMinCost: 20, foeHit: 1 };
    const atk = ai.effectValue({ type: 'heal_scaled', base: 'atk', percent: 25, target: 'self' }, null, Sctx);
    const self = ai.effectValue({ type: 'heal_scaled', base: 'self', percent: 25, target: 'self' }, null, Sctx);
    assert.ok(self > atk, `cura por vida própria (${self}) deve valer mais que por ATK (${atk})`);
});

t('buff percentual de ATK multiplica o dano e a cura', () => {
    const b = fight(S('Golpe', 'dmg', [], { mult: 1 }));
    b.player('a').addMod(new Modifier({ key: 'stat_pct', tag: 'buff', durationMs: 5000, mult: { atk: 1.5 } }));
    assert.equal(hit(b), 285);                  // 10 × 1,5

    const heal = fight(S('Cura', 'heal', [], { mult: 1 }), { hp: 30, maxHp: 100 });
    heal.player('a').addMod(new Modifier({ key: 'stat_pct', tag: 'buff', durationMs: 5000, mult: { atk: 1.5 } }));
    heal.useSkill('a', 0);
    assert.equal(heal.player('a').fighter.hp, 45);  // cura 15 em vez de 10
});

t('buff percentual de crítico e esquiva altera a rolagem', () => {
    const crit = fight(S('Golpe', 'dmg', [], { mult: 1 }), {}, {}, (p) => p > 0.15);
    crit.player('a').fighter.crit = 10;
    assert.equal(hit(crit), 290, 'sem buff, 10% de crítico não passa de 0.15');
    const critBuff = fight(S('Golpe', 'dmg', [], { mult: 1 }), { crit: 10 }, {}, (p) => p > 0.15);
    critBuff.player('a').addMod(new Modifier({ key: 'stat_pct', tag: 'buff', durationMs: 5000, mult: { crit: 2 } }));
    assert.equal(hit(critBuff), 285, 'com +100%, 20% de crítico vira 15 de dano');

    const dodge = (eva) => {
        const b = fight(S('Golpe', 'dmg', [], { mult: 1 }), {}, { eva }, (p) => p > 0.25);
        hit(b);
        return b.player('b').fighter.hp;
    };
    assert.equal(dodge(20), 290, '20% de esquiva não passa de 0.25');
    const b = fight(S('Golpe', 'dmg', [], { mult: 1 }), {}, { eva: 20 }, (p) => p > 0.25);
    b.player('b').addMod(new Modifier({ key: 'stat_pct', tag: 'buff', durationMs: 5000, mult: { eva: 1.5 } }));
    hit(b);
    assert.equal(b.player('b').fighter.hp, 300, '30% de esquiva desvia o golpe');
});

t('efeitos novos normalizam e são descritos', () => {
    assert.deepEqual(normalize({ type: 'stat_pct', stat: 'ataque', value: 20 }).stat, 'atk');
    assert.throws(() => normalize({ type: 'stat_pct', stat: 'vida', value: 20 }), /Atributo inválido/);
    assert.match(describeEffect({ type: 'heal_target_max', value: 30 }), /vida máxima de quem recebe/);
    assert.match(describeEffect({ type: 'heal_target_max', value: 30, team: true }), /cada aliado vivo/);
    assert.match(describeEffect({ type: 'stat_pct', stat: 'atk', value: 20, duration: 5 }), /\+20% de ATK.*multiplica/);

    const sk = S('Golpe', 'dmg', [], { mult: 1, hpScale: 0.05, evaScale: 0.1 });
    assert.ok(describeSkill(sk).some(x => /VIDA MÁXIMA: \+5% da sua vida máxima/.test(x)));
    assert.ok(describeSkill(sk).some(x => /ESQUIVA: \+10% da sua esquiva final/.test(x)));
    assert.ok(skillBadges(sk).includes('🩸 Vida máx.'));
    assert.ok(skillBadges(sk).includes('🌀 Esquiva'));
});

t('info do personagem detalha ATK + bônus + bruto em números reais', () => {
    const sk = S('Pancada', 'dmg', [], { mult: 0.5, hpScale: 0.05, evaScale: 0.05, bruto: true, brutoAtk: 0.25 });
    const f = F('Herói', { atk: 10, hp: 30, maxHp: 30, eva: 20 });
    const txt = describeSkill(sk, f).join('\n');
    assert.match(txt, /Dano por golpe: 5 \(ATK\) \+ 1,5 \(vida\) \+ 1 \(esquiva\) \+ 2,5 \(bruto\) → 10/);
    assert.doesNotMatch(txt, /arredond/i);
    assert.match(txt, /VIDA MÁXIMA: \+5% da sua vida máxima/);
    assert.match(txt, /ESQUIVA: \+5% da sua esquiva final/);
    assert.match(txt, /BRUTO: \+25% do ATK, não critica e acerta mesmo se o alvo esquivar/);

    // valores fracionários aparecem com até 2 casas (o sistema arredonda só o dano final, não os termos)
    const frac = describeSkill(S('Golpe', 'dmg', [], { mult: 0.9, evaScale: 0.05 }),
        F('Herói', { atk: 10, hp: 30, maxHp: 30, eva: 7 })).join('\n');
    assert.match(frac, /0,35 \(esquiva\) → 9\b/);

    // sem bônus, mostra só o dano puro; chamada antiga com só o ATK não mostra a linha
    const puro = describeSkill(S('Golpe', 'dmg', [], { mult: 0.2 }), F('Herói', { atk: 10, hp: 30, maxHp: 30, eva: 7 })).join('\n');
    assert.match(puro, /Dano por golpe: 2\b/);
    assert.doesNotMatch(puro, /\(ATK\)/);
    assert.doesNotMatch(describeSkill(sk, 10).join('\n'), /Dano por golpe/);
    // descrição mostra o teto de 20%, não o valor bruto de um save antigo
    assert.match(describeSkill(S('Golpe', 'dmg', [], { mult: 1, hpScale: 0.5 }), 10).join('\n'),
        /VIDA MÁXIMA: \+20% da sua vida máxima/);
    assert.match(describeSkill(S('Golpe', 'dmg', [], { mult: 1, evaScale: 0.5 }), 10).join('\n'),
        /ESQUIVA: \+20% da sua esquiva final/);
});

t('IA contabiliza as escalas ao avaliar a skill', () => {
    const ai = new AI(2);
    const A = { fighter: F('a', { atk: 10, hp: 100, eva: 10 }), mods: [], sum: () => 0, mult: () => 1,
        stat: (k) => k === 'eva' ? 10 : 0, has: () => false, side: 'a', team: [] };
    const D = { fighter: F('b', { hp: 300 }), mods: [], sum: () => 0, mult: () => 1, has: () => false,
        side: 'b', team: [F('b', { hp: 300 })] };
    const base = ai.dmgOf(A, D, S('Golpe', 'dmg', [], { mult: 1 })).exp;
    const scaled = ai.dmgOf(A, D, S('Golpe', 'dmg', [], { mult: 1, hpScale: 0.1, evaScale: 0.1 })).exp;
    // 10 de ATK + 10 de vida + 1 de esquiva = 21; nada de 50% solto
    assert.ok(scaled > base + 5 && scaled < base + 15, `dano esperado ${base} -> ${scaled}`);
    const capado = ai.dmgOf(A, D, S('Golpe', 'dmg', [], { mult: 1, hpScale: 0.5, evaScale: 0.5 })).exp;
    const limite = ai.dmgOf(A, D, S('Golpe', 'dmg', [], { mult: 1, hpScale: 0.2, evaScale: 0.2 })).exp;
    assert.equal(capado, limite, 'a IA usa o mesmo teto de 20% do motor');
});

t('Criador expõe os novos campos e efeitos', () => {
    const skillJs = fs.readFileSync(new URL('../js/pages/criador.js', import.meta.url), 'utf8');
    const auxJs = fs.readFileSync(new URL('../js/pages/criador-aux.js', import.meta.url), 'utf8');
    for (const src of [skillJs, auxJs]) {
        assert.match(src, /heal_scaled:/);
        assert.match(src, /heal_max:/);
        assert.match(src, /heal_target_max:/);
        assert.match(src, /stat_pct:/);
        assert.match(src, /!d\.legacy/, 'efeitos legados continuam carregando, mas saem do menu de adicionar');
    }
    assert.match(skillJs, /s\$\{i\}_hpscale/);
    assert.match(skillJs, /s\$\{i\}_evascale/);
    assert.match(skillJs, /s\.hpScale = Math\.min\(0\.2, hs \/ 100\)/);
    assert.match(skillJs, /s\.evaScale = Math\.min\(0\.2, es \/ 100\)/);
    assert.match(skillJs, /max="20"/);
    assert.match(skillJs, /data-healadd/);
    // carregar ficha antiga usa o catálogo cheio (sem filtro de legacy) — só o menu filtra
    assert.match(skillJs, /if \(!FX\[n\.type\]\) return null/);
    for (const type of ['heal', 'heal_team', 'heal_max', 'heal_target_max']) {
        assert.match(skillJs, new RegExp(`\\b${type}:`));
    }
});

t('chefe envolvido reduz Juízo, Vingança e escala de vida a 30%', () => {
    const strike = (opts = {}) => {
        const { atkHp = 100, attackerBoss = false, defenderBoss = false, ...skill } = opts;
        const b = new Battle(
            [F('a', { atk: 10, hp: atkHp, maxHp: 100, boss: attackerBoss,
                skills: [S('Golpe', 'dmg', [], { mult: 1, ...skill })] })],
            [F('b', { hp: 300, maxHp: 400, tier: defenderBoss ? 'boss' : 'mob' })]
        );
        b.rng = { chance: () => false, next: () => 0.5, pick: (a) => a[0] };
        b.player('a').energy = 100;
        b.useSkill('a', 0);
        return 300 - b.player('b').fighter.hp;
    };
    // alvo perdeu 100 de 400: Juízo 20% vale 20 (ou 6 quando um chefe está envolvido)
    assert.equal(strike({ missingHp: 0.2 }), 30);
    assert.equal(strike({ missingHp: 0.2, attackerBoss: true }), 16);
    assert.equal(strike({ missingHp: 0.2, defenderBoss: true }), 16);
    // atacante perdeu 50 de 100: Vingança 20% vale 10 (ou 3)
    assert.equal(strike({ vengeance: 0.2, atkHp: 50 }), 20);
    assert.equal(strike({ vengeance: 0.2, atkHp: 50, attackerBoss: true }), 13);
    // 10% da vida máxima do atacante vale 10 (ou 3)
    assert.equal(strike({ hpScale: 0.1 }), 20);
    assert.equal(strike({ hpScale: 0.1, defenderBoss: true }), 13);
});

t('IA usa o mesmo fator 30% no dano por vida com chefe', () => {
    const ai = new AI(2);
    const wrap = (fighter) => ({ fighter, mods: [], sum: () => 0, mult: () => 1, stat: () => 0, has: () => false,
        side: fighter.id, team: [fighter] });
    const dmg = (attackerBoss, defenderBoss) => {
        const A = wrap(F('a', { atk: 10, hp: 50, maxHp: 100, boss: attackerBoss }));
        const D = wrap(F('b', { hp: 300, maxHp: 400, tier: defenderBoss ? 'boss' : 'mob' }));
        return ai.dmgOf(A, D, S('Golpe', 'dmg', [], { mult: 1, missingHp: 0.2, vengeance: 0.2, hpScale: 0.1 })).exp;
    };
    assert.equal(dmg(false, false), 50);            // 10 + 20 (Juízo) + 10 (Vingança) + 10 (vida)
    assert.equal(dmg(true, false), 22);             // 10 + 6 + 3 + 3
    assert.equal(dmg(false, true), 22);
});

console.log('stat scaling ok');
process.exit(0);
