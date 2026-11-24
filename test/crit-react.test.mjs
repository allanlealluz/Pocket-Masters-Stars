// node test/crit-react.test.mjs — reação a crítico.
// Mecânica de chefe "crit_react" (reage ao crítico) e evento de artefato "any_crit"
// (crítico de QUALQUER lutador dispara um efeito). Ambos usam o hook onCrit do motor.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Battle } from '../js/engine/battle.js';
import { describeMechanic } from '../js/engine/mechanics.js';
import { Modifier } from '../js/engine/modifiers.js';

const t = (name, fn) => { fn(); console.log('ok -', name); };

const S = (name, cost, type, mult, hits, effects = [], extra = {}) =>
    ({ name, cost, type, mult, hits, critBonus: 0, critMult: 1, effects, ...extra });
const F = (id, name, o = {}) => ({
    id, name, rarity: 'normal', role: 'Neutro', types: ['Neutro'], image: '',
    hp: o.hp ?? 100, maxHp: o.hp ?? 100, atk: o.atk ?? 10, crit: o.crit ?? 0, eva: o.eva ?? 0,
    skills: o.skills || [S('Golpe', 20, 'dmg', 1, 1)], ...o
});
const BOSSES = JSON.parse(readFileSync(new URL('../json/bosses.json', import.meta.url), 'utf8'));
const bossData = (id) => BOSSES.find(x => x.id === id);
const yes = (b) => { b.rng = { chance: p => p > 0, next: () => 0.5, pick: a => a[0] }; return b; };
const no = (b) => { b.rng = { chance: () => false, next: () => 0.5, pick: a => a[0] }; return b; };
const fill = (b) => { b.player('a').energy = 100; b.player('b').energy = 100; };
const EVENTS = (b) => { const a = []; b.on(e => a.push(e)); return a; };

const bossOf = (mech) => F('boss', 'Boss', { hp: 200, atk: 5,
    mechanics: [{ type: 'crit_react', ...mech }] });
const critter = () => F('heroi', 'Herói', { atk: 10, crit: 100, skills: [S('Crítico', 20, 'dmg', 1, 1)] });

t('crit_react devolve parte do dano do crítico e avisa a UI', () => {
    const b = yes(new Battle([critter()], [bossOf({ reflect: 0.5, banner: '💢 REAÇÃO' })]));
    const evs = EVENTS(b); fill(b);
    b.useSkill('a', 0);
    assert.equal(b.player('b').fighter.hp, 185, 'crítico causou 15');
    assert.equal(b.player('a').fighter.hp, 93, 'reflexo de 50% = 7');
    assert.equal(evs.filter(e => e.type === 'critReact').length, 1);
    assert.equal(evs.some(e => e.type === 'mech' && e.title === '💢 REAÇÃO'), true);
    assert.equal(evs.some(e => e.source === '⚔️ contra-ataque'), true);
});

t('golpe normal e golpe bruto não disparam a reação', () => {
    const nb = no(new Battle([F('a', 'Normal', { atk: 10, skills: [S('Golpe', 20, 'dmg', 1, 1)] })], [bossOf({ reflect: 0.5 })]));
    const nEv = EVENTS(nb); fill(nb); nb.useSkill('a', 0);
    assert.equal(nb.player('b').fighter.hp, 190);
    assert.equal(nb.player('a').fighter.hp, 100);
    assert.equal(nEv.some(e => e.type === 'critReact'), false);

    const bb = yes(new Battle([F('a', 'Bruto', { atk: 10, crit: 100,
        skills: [S('Pancada', 20, 'dmg', 1, 1, [], { bruto: true, brutoAtk: 0.25 })] })], [bossOf({ reflect: 0.5 })]));
    const bEv = EVENTS(bb); fill(bb); bb.useSkill('a', 0);
    assert.equal(bb.player('b').fighter.hp, 188, 'bruto causou 10 + 25% do ATK');
    assert.equal(bb.player('a').fighter.hp, 100, 'bruto não crita: chefe não reage');
    assert.equal(bEv.some(e => e.type === 'critReact'), false);
});

t('crit_resist roda antes: o reflexo usa o dano já reduzido', () => {
    const boss = bossOf({ reflect: 0.5 });
    boss.skills = [S('Pele', 20, 'buff', 0, 0,
        [{ type: 'crit_resist', target: 'self', value: 75, duration: 6 }])];
    const b = yes(new Battle([critter()], [boss]));
    fill(b); b.useSkill('b', 0); b.useSkill('a', 0);
    assert.equal(b.player('b').fighter.hp, 197, 'crítico 15 virou 3');
    assert.equal(b.player('a').fighter.hp, 99, 'reflexo de 50% de 3 = 1 (não 7)');
});

t('max limita quantas vezes a reação dispara', () => {
    const b = yes(new Battle([critter()], [bossOf({ reflect: 0.5, max: 1 })]));
    const evs = EVENTS(b); fill(b);
    b.useSkill('a', 0); b.useSkill('a', 0);
    assert.equal(b.player('b').fighter.hp, 170, 'dois críticos de 15');
    assert.equal(b.player('a').fighter.hp, 93, 'só o primeiro devolveu 7');
    assert.equal(evs.filter(e => e.type === 'critReact').length, 1);
});

t('efeitos da reação usam o effects.js (effectsTarget vence o target gravado)', () => {
    // os efeitos foram salvos com target "enemy", mas effectsTarget: 'self' manda no destino
    const boss = bossOf({ banner: '💢 FÚRIA', effectsTarget: 'self', effects: [
        { type: 'heal', target: 'enemy', value: 6 },
        { type: 'stat', target: 'enemy', stat: 'atk', value: -3, duration: 4 }
    ] });
    const b = yes(new Battle([critter()], [boss]));
    fill(b); b.useSkill('a', 0);
    assert.equal(b.player('b').fighter.hp, 191, 'levou 15, curou 6 no chefe');
    assert.equal(b.player('b').stat('atk'), 2, '5 - 3 no próprio chefe');
    assert.equal(b.player('a').stat('atk'), 10, 'o target "enemy" gravado não vazou para o herói');
});

t('onlyUnresisted impede a reação quando a resistência já cortou o crítico', () => {
    const boss = bossOf({ reflect: 0.5, onlyUnresisted: true });
    boss.skills = [S('Pele', 20, 'buff', 0, 0,
        [{ type: 'crit_resist', target: 'self', value: 75, duration: 6 }])];
    const b = yes(new Battle([critter()], [boss]));
    const evs = EVENTS(b); fill(b); b.useSkill('b', 0); b.useSkill('a', 0);
    assert.equal(b.player('b').fighter.hp, 197);
    assert.equal(b.player('a').fighter.hp, 100, 'resistiu: não houve reação');
    assert.equal(evs.some(e => e.type === 'critReact'), false);
});

t('artefato any_crit pune QUEM criticou, mesmo sendo o dono', () => {
    const aux = { id: 'eco_critico', name: 'Eco do Crítico', icon: '💥', duration: 20, chargeTime: 60,
        onEvent: [{ event: 'any_crit', type: 'damage', target: 'enemy', atkPercent: 50 }] };
    const b = yes(new Battle([critter()], [F('b', 'Inimigo', { atk: 10 })], { auxA: aux }));
    fill(b); b.player('a').aux.charge = 100;
    assert.equal(b.useAux('a'), true);
    b.useSkill('a', 0);
    assert.equal(b.player('b').fighter.hp, 85, 'inimigo levou 15 do crítico');
    assert.equal(b.player('a').fighter.hp, 95, 'dono levou 5 do próprio crítico (critTarget padrão)');
});

t('artefato any_crit com critTarget=victim mira quem levou o crítico', () => {
    const aux = { id: 'eco_vitima', name: 'Eco', icon: '💥', duration: 20, chargeTime: 60,
        onEvent: [{ event: 'any_crit', type: 'damage', target: 'enemy', atkPercent: 50, critTarget: 'victim' }] };
    const b = yes(new Battle([critter()], [F('b', 'Inimigo', { atk: 10 })], { auxA: aux }));
    fill(b); b.player('a').aux.charge = 100; b.useAux('a'); b.useSkill('a', 0);
    assert.equal(b.player('b').fighter.hp, 80, '15 do crítico + 5 do artefato');
    assert.equal(b.player('a').fighter.hp, 100, 'dono não se machucou');
});

t('artefato any_crit reage a crítico do INIMIGO e não recurse', () => {
    const aux = { id: 'eco_inimigo', name: 'Eco', icon: '💥', duration: 20, chargeTime: 60,
        onEvent: [{ event: 'any_crit', type: 'damage', target: 'enemy', atkPercent: 50 }] };
    const inimigo = F('b', 'Inimigo', { atk: 10, crit: 100, skills: [S('Crítico', 20, 'dmg', 1, 1)] });
    const b = yes(new Battle([F('a', 'Dono', { atk: 10 })], [inimigo], { auxA: aux }));
    const evs = EVENTS(b); fill(b); b.player('a').aux.charge = 100; b.useAux('a'); b.useSkill('b', 0);
    assert.equal(b.player('a').fighter.hp, 85, 'dono levou o crítico');
    assert.equal(b.player('b').fighter.hp, 95, 'quem criticou levou 5 de dano direto');
    const dmgEvs = evs.filter(e => e.type === 'damage' && !e.source);
    assert.equal(dmgEvs.length, 2, 'um crítico + um dano direto: sem recursão');
});

t('o alvo do gatilho vence o "target" gravado no efeito (self -> critter)', () => {
    const aux = { id: 'alvo_forcado', name: 'Alvo', icon: '🎯', duration: 20, chargeTime: 60,
        onEvent: [{ event: 'any_crit', type: 'damage', target: 'self', atkPercent: 50, critTarget: 'critter' }] };
    const inimigo = F('b', 'Inimigo', { atk: 10, crit: 100, skills: [S('Crítico', 20, 'dmg', 1, 1)] });
    const b = yes(new Battle([F('a', 'Dono', { atk: 10 })], [inimigo], { auxA: aux }));
    fill(b); b.player('a').aux.charge = 100; b.useAux('a'); b.useSkill('b', 0);
    assert.equal(b.player('a').fighter.hp, 85, 'dono levou só o crítico: o efeito self não bateu nele');
    assert.equal(b.player('b').fighter.hp, 95, 'quem criticou levou 5 do efeito');
});

t('critTarget=owner leva o efeito ao dono mesmo com target enemy', () => {
    const aux = { id: 'cura_dono', name: 'Cura', icon: '💚', duration: 20, chargeTime: 60,
        onEvent: [{ event: 'any_crit', type: 'heal', target: 'enemy', value: 4, critTarget: 'owner' }] };
    const inimigo = F('b', 'Inimigo', { atk: 10, crit: 100, skills: [S('Crítico', 20, 'dmg', 1, 1)] });
    const b = yes(new Battle([F('a', 'Dono', { atk: 10 })], [inimigo], { auxA: aux }));
    fill(b); b.player('a').aux.charge = 100; b.useAux('a'); b.useSkill('b', 0);
    assert.equal(b.player('a').fighter.hp, 89, '85 do crítico + 4 de cura no dono');
    assert.equal(b.player('b').fighter.hp, 100, 'o inimigo não foi curado');
});

t('crit_react effectsTarget manda no alvo dos efeitos do chefe', () => {
    const boss = F('boss', 'Boss', { hp: 200, atk: 5, mechanics: [{ type: 'crit_react',
        effectsTarget: 'critter',
        effects: [{ type: 'stat', target: 'self', stat: 'atk', value: -3, duration: 4 }] }] });
    const b = yes(new Battle([critter()], [boss]));
    fill(b); b.useSkill('a', 0);
    assert.equal(b.player('a').stat('atk'), 7, 'o efeito self foi para quem criticou');
    assert.equal(b.player('b').stat('atk'), 5, 'o chefe não recebeu o próprio efeito');
});

t("crit_react when:'any' reage mesmo quando o crítico NÃO foi levado pelo chefe", () => {
    const make = (when) => F('boss', 'Boss', { hp: 180, maxHp: 200, atk: 10, crit: 100,
        skills: [S('Crítico', 20, 'dmg', 1, 1)],
        mechanics: [{ type: 'crit_react', when, effectsTarget: 'self',
            effects: [{ type: 'heal', value: 4 }] }] });
    const heroi = () => F('a', 'Herói', { atk: 10 });

    const any = yes(new Battle([heroi()], [make('any')]));
    fill(any); any.useSkill('b', 0);
    assert.equal(any.player('a').fighter.hp, 85, 'o herói levou o crítico');
    assert.equal(any.player('b').fighter.hp, 184, 'o chefe curou 4 ao criticar (qualquer crítico)');

    const taken = yes(new Battle([heroi()], [make('taken')]));
    fill(taken); taken.useSkill('b', 0);
    assert.equal(taken.player('b').fighter.hp, 180, "'taken' não reage quando o chefe é quem crita");
});

t("artefato when:'dealt' dispara só quando o DONO crita", () => {
    const aux = { id: 'so_quando_crito', name: 'Só quando crito', icon: '🎯', duration: 20, chargeTime: 60,
        onEvent: [{ event: 'any_crit', when: 'dealt', type: 'damage', target: 'enemy', atkPercent: 50, critTarget: 'critter' }] };
    const prepare = (owner, foe) => {
        const b = yes(new Battle([owner], [foe], { auxA: aux }));
        fill(b); b.player('a').aux.charge = 100; b.useAux('a');
        return b;
    };
    const donoCrita = prepare(critter(), F('b', 'Inimigo', { atk: 10 }));
    donoCrita.useSkill('a', 0);
    assert.equal(donoCrita.player('b').fighter.hp, 85, 'inimigo levou 15 do crítico');
    assert.equal(donoCrita.player('a').fighter.hp, 95, 'artefato disparou: critTarget=critter mirrou o próprio dono com 5');

    const inimigoCrita = prepare(F('a', 'Dono', { atk: 10 }),
        F('b', 'Inimigo', { atk: 10, crit: 100, skills: [S('Crítico', 20, 'dmg', 1, 1)] }));
    inimigoCrita.useSkill('b', 0);
    assert.equal(inimigoCrita.player('a').fighter.hp, 85, 'dono levou só o crítico');
    assert.equal(inimigoCrita.player('b').fighter.hp, 100, 'artefato não disparou: o dono não criticou');
});

t("artefato when:'taken' dispara só quando o DONO leva um crítico", () => {
    const aux = { id: 'so_quando_levo', name: 'Só quando levo', icon: '🛡️', duration: 20, chargeTime: 60,
        onEvent: [{ event: 'any_crit', when: 'taken', type: 'damage', target: 'enemy', atkPercent: 50, critTarget: 'critter' }] };
    const prepare = (owner, foe) => {
        const b = yes(new Battle([owner], [foe], { auxA: aux }));
        fill(b); b.player('a').aux.charge = 100; b.useAux('a');
        return b;
    };
    const inimigoCrita = prepare(F('a', 'Dono', { atk: 10 }),
        F('b', 'Inimigo', { atk: 10, crit: 100, skills: [S('Crítico', 20, 'dmg', 1, 1)] }));
    inimigoCrita.useSkill('b', 0);
    assert.equal(inimigoCrita.player('a').fighter.hp, 85, 'dono levou o crítico');
    assert.equal(inimigoCrita.player('b').fighter.hp, 95, 'quem criticou levou 5 do artefato');

    const donoCrita = prepare(critter(), F('b', 'Inimigo', { atk: 10 }));
    donoCrita.useSkill('a', 0);
    assert.equal(donoCrita.player('b').fighter.hp, 85, 'inimigo levou só o crítico: o dono não levou nada');
});

t('Mandragora: armadura de 30% some enquanto a engolhida está ativa', () => {
    const data = bossData('boss_mandragora');
    const armor = data.mechanics.find(m => m.type === 'armor');
    assert.equal(armor.reduction, 30);
    assert.equal(armor.suspendedBy, 'engulf');
    assert.equal(data.mechanics.some(m => m.type === 'engulf'), true);

    const b = no(new Battle([F('a', 'Herói', { atk: 10 })],
        [F('boss', 'Mandragora', { hp: 200, mechanics: [armor] })]));
    fill(b); b.useSkill('a', 0);
    assert.equal(b.player('b').fighter.hp, 193, '10 de dano virou 7 com a pele');

    b.player('b').addMod(new Modifier({ key: 'teste:engulf', data: { mech: 'engulf', active: true } }));
    b.useSkill('a', 0);
    assert.equal(b.player('b').fighter.hp, 183, 'goela aberta: 10 cheio, sem redução');
});

t('Mandragora: a engolhida real desliga a armadura e ela volta ao terminar', () => {
    const data = bossData('boss_mandragora');
    const b = no(new Battle([F('a', 'Herói', { atk: 10 })],
        [F('boss', 'Mandragora', { hp: 300, maxHp: 500, mechanics: data.mechanics })]));
    fill(b);
    const engulf = () => b.player('b').mods.some(m => m.data?.mech === 'engulf' && m.data.active);

    b.tick(12000);                                  // first: 12s
    assert.equal(engulf(), true);
    let hp = b.player('b').fighter.hp; b.useSkill('a', 0);
    assert.equal(hp - b.player('b').fighter.hp, 20, '2x do engolhida, sem armadura');

    b.tick(9500);                                   // duration: 9s
    assert.equal(engulf(), false);
    hp = b.player('b').fighter.hp; b.useSkill('a', 0);
    assert.equal(hp - b.player('b').fighter.hp, 7, 'armadura de 30% voltou');
});

t('Rei Demônio: crítico nele causa dano em área e drena vida', () => {
    const data = bossData('boss_rei_demonio');
    const react = data.mechanics.find(m => m.type === 'crit_react');
    assert.ok(react, 'o chefe tem a reação a crítico');
    assert.equal(react.effectsTarget, 'critter');
    assert.equal(react.effects.some(e => e.type === 'damage' && e.aoe), true);
    assert.equal(react.effects.some(e => e.type === 'drain'), true);

    const boss = F('boss', 'Rei Demônio', { hp: 180, maxHp: 200, atk: 10, mechanics: [react] });
    const b = yes(new Battle([critter()], [boss]));
    const evs = EVENTS(b); fill(b); b.useSkill('a', 0);
    assert.equal(b.player('b').fighter.hp, 166, 'levou 15 do crítico, curou 1 do dreno reduzido');
    assert.equal(b.player('a').fighter.hp, 94, 'levou 3 de reflexo + 2 de área + 1 de dreno');
    assert.equal(evs.filter(e => e.type === 'critReact').length, 1);
});

t('descrição automática da mecânica', () => {
    const txt = describeMechanic({ type: 'crit_react', banner: '💢 SANGUE', reflect: 0.3,
        effects: [{ type: 'heal', target: 'self', value: 10 }], hpBelow: 0.5, max: 2 });
    assert.match(txt, /💢 SANGUE/);
    assert.match(txt, /quando leva um crítico/);
    assert.match(txt, /devolve 30%/);
    assert.match(txt, /até 2x/);
    assert.match(txt, /abaixo de 50%/);
    assert.match(describeMechanic({ type: 'crit_react', when: 'any' }), /QUALQUER lutador crita/);
});
