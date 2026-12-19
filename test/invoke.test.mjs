// node test/invoke.test.mjs
// Invocação completa (`invoke`): slot à parte com HP, critérios combináveis, energia configurável,
// clone das habilidades padrão do dono, dano em área sem duplicar, e fim ao dono cair.
import assert from 'node:assert/strict';
import { Battle } from '../js/engine/battle.js';
import { toLegacyState } from '../js/game/view-state.js';
import { normalize } from '../js/engine/effects.js';

const S = (name, cost, type, mult, hits, effects = [], extra = {}) =>
    ({ name, cost, type, mult, hits, critBonus: 0, critMult: 1, effects, ...extra });
const F = (name, hp, atk, skills, extra = {}) => ({
    name, role: 'X', types: [], hp, maxHp: hp, atk, crit: 0, eva: 0, image: '', skills, ...extra
});
const INV = (extra = {}) => ({ type: 'invoke', name: 'Clone', icon: '👤', hp: 80, atkPercent: 50, duration: 12, ...extra });
const setup = (teamA, teamB) => {
    const b = new Battle(teamA, teamB, { seed: 7 });
    b.player('a').energy = 100; b.player('b').energy = 100;
    return b;
};
const invMods = (P) => P.mods.filter(m => m.tag === 'invoke');

// 1) Invocação criada: slot à parte no estado (não entra em team), HP e skills espelhados.
{
    const A = [F('Dono', 100, 20, [
        S('Invocar', 0, 'buff', 0, 0, [INV({ assist: true, energyMode: 'free', skillsMode: 'clone', cloneMult: 0.5, cloneUses: 1 })]),
        S('Golpe', 0, 'dmg', 2, 1)
    ])];
    const B = [F('Alvo', 500, 10, [S('Espera', 0, 'buff', 0, 0, [])])];
    const b = setup(A, B);
    assert.equal(b.useSkill('a', 0), true);
    const P = b.player('a');
    assert.equal(invMods(P).length, 1);
    const evs = [];
    b.on(e => evs.push(e.type));
    const st = toLegacyState(b.snapshot(), { a: { team: A }, b: { team: B } });
    assert.ok(st.p1.invocation, 'view-state expõe a invocação');
    assert.equal(st.p1.invocation.name, 'Clone');
    assert.equal(st.p1.invocation.maxHp, 80);
    assert.equal(st.p1.invocation.energyMode, 'free');
    assert.ok(!st.p1.team.some(c => c.name === 'Clone'), 'não entra no time');
    // assist: usa skill ofensiva do dono -> clone ataca junto e gasta 1 uso
    assert.equal(b.useSkill('a', 1), true);
    assert.ok(evs.includes('invokeAct'), 'invocação agiu junto');
    assert.ok(b.player('b').fighter.hp < 500, 'clone causou dano');
    assert.ok(b.logs.some(l => /Clone usou Golpe/.test(l.m)), 'log registra a ação');
    assert.equal(st.p1.invocation.skills[0].name, 'Golpe');
    // cloneUses 1: na próxima vez não ataca mais
    const actsBefore = evs.filter(t => t === 'invokeAct').length;
    b.tick(100);
    b.player('a').energy = 100;
    b.useSkill('a', 1);
    assert.equal(evs.filter(t => t === 'invokeAct').length, actsBefore, 'cloneUses 1 esgota a skill clonada');
    assert.deepEqual(invMods(P)[0].data.usesLeft, [0]);
}

// 2) Default sem critérios = assist; clone usa as habilidades PADRÃO (_baseSkills), sem Despertar/Transcendência.
{
    const base = [S('Clonada', 0, 'dmg', 2, 1)];
    const awake = [S('Clonada', 0, 'dmg', 2, 1, [{ type: 'stun', duration: 2 }]), S('Extra', 0, 'dmg', 1, 1)];
    const A = [F('Dono', 100, 30, [
        S('Invocar', 0, 'buff', 0, 0, [INV({ energyMode: 'free', skillsMode: 'clone', cloneMult: 0.5 })]),
        ...awake
    ], { _baseSkills: base })];
    const B = [F('Alvo', 500, 10, [S('Espera', 0, 'buff', 0, 0, [])])];
    const b = setup(A, B);
    assert.equal(b.useSkill('a', 0), true);
    const P = b.player('a');
    const inv = invMods(P)[0];
    assert.equal(inv.data.criteria.assist, true, 'sem critério marcado usa assist');
    assert.equal(inv.data.skills.length, 1, 'clone só tem a habilidade padrão');
    assert.equal(inv.data.skills[0].name, 'Clonada');
    assert.equal(inv.data.skills[0].mult, 1, 'cloneMult 0.5 sobre mult 2');
    assert.deepEqual(inv.data.usesLeft, [1]);
    const evs = [];
    b.on(e => evs.push(e));
    assert.equal(b.useSkill('a', 1), true);
    assert.ok(evs.some(e => e.type === 'invokeAct' && e.skill === 'Clonada'));
    assert.ok(!evs.some(e => e.type === 'skill' && e.skill === 'Extra'), 'não clona habilidade extra');
}

// 3) Energia própria: regenera e só age quando tem custo; owner e free também funcionam.
{
    const custom = (extra = {}) => [
        S('Invocar', 0, 'buff', 0, 0, [INV({
            assist: false, autonomous: true, every: 1, energyMode: 'own', energyMax: 100, energyRegen: 10, energyStart: 0,
            duration: 12, skillsMode: 'custom', cloneUses: 1,
            skills: [{ name: 'Tiro', cost: 30, type: 'dmg', mult: 1, hits: 1, effects: [], uses: 1 }], ...extra
        })])
    ];
    const B = [F('Alvo', 500, 10, [S('Espera', 0, 'buff', 0, 0, [])])];
    const b = setup([F('Dono', 100, 20, custom())], B);
    b.useSkill('a', 0);
    const P = b.player('a');
    let acts = 0; b.on(e => { if (e.type === 'invokeAct') acts++; });
    b.tick(1000); b.tick(1000);
    assert.equal(acts, 0, 'energia 20 < custo 30');
    assert.equal(invMods(P)[0].data.energy, 20);
    b.tick(1000);
    assert.equal(acts, 1, 'com 30 de energia age');
    assert.equal(invMods(P)[0].data.energy, 0);
    b.tick(3000);
    assert.equal(acts, 1, 'usa única (cloneUses 1)');
}
{
    const A = [F('Dono', 100, 20, [
        S('Invocar', 0, 'buff', 0, 0, [INV({
            assist: false, autonomous: true, every: 1, energyMode: 'owner',
            skillsMode: 'custom', cloneUses: 1,
            skills: [{ name: 'Tiro', cost: 20, type: 'dmg', mult: 1, hits: 1, effects: [] }]
        })])
    ])];
    const b = setup(A, [F('Alvo', 500, 10, [S('Espera', 0, 'buff', 0, 0, [])])]);
    b.useSkill('a', 0);
    b.player('a').energy = 10;
    b.tick(500);
    assert.equal(b.player('a').energy, 13, 'sem energia do dono não gasta');
    b.player('a').energy = 50;
    b.tick(1000);
    assert.equal(b.player('a').energy, 36, 'gastou 20 da energia do dono');
}
{
    const A = [F('Dono', 100, 20, [
        S('Invocar', 0, 'buff', 0, 0, [INV({
            assist: false, autonomous: true, every: 1, energyMode: 'free',
            skillsMode: 'custom', cloneUses: 1,
            skills: [{ name: 'Tiro', cost: 99, type: 'dmg', mult: 1, hits: 1, effects: [] }]
        })])
    ])];
    const b = setup(A, [F('Alvo', 500, 10, [S('Espera', 0, 'buff', 0, 0, [])])]);
    b.useSkill('a', 0);
    b.tick(1000);
    assert.ok(b.player('b').fighter.hp < 500, 'free ignora custo');
}

// 4) Retaliate: dono leva dano -> next tick revida; alvo único não acerta a invocação.
{
    const A = [F('Dono', 120, 20, [
        S('Invocar', 0, 'buff', 0, 0, [INV({
            assist: false, retaliate: true, energyMode: 'free',
            skillsMode: 'custom', cloneUses: 1,
            skills: [{ name: 'Revide', cost: 0, type: 'dmg', mult: 1, hits: 1, effects: [] }]
        })])
    ])];
    const B = [F('Alvo', 500, 10, [
        S('Bater', 0, 'dmg', 1, 1),
        S('Area', 0, 'dmg', 1, 1, [], { aoe: true })
    ])];
    const b = setup(A, B);
    b.useSkill('a', 0);
    const P = b.player('a'), inv = invMods(P)[0];
    const hp0 = inv.data.hp;
    let acts = 0; b.on(e => { if (e.type === 'invokeAct') acts++; });
    // alvo único no dono: invocação não leva o golpe
    b.useSkill('b', 0);
    assert.equal(inv.data.hp, hp0, 'não é alvo de habilidade de alvo único');
    assert.equal(acts, 0, 'retaliate processa na fila do tick');
    b.tick(16);
    assert.equal(acts, 1, 'revidou após o tick');
    assert.ok(b.player('b').fighter.hp < 500);
    // área: leva dano uma vez (mesmo em time com 3)
}

// 5) Ataque em área: invocação leva o golpe inteiro UMA vez e o dono não é poupado.
{
    const dono = F('Dono', 200, 20, [
        S('Invocar', 0, 'buff', 0, 0, [INV({ assist: true, energyMode: 'free', duration: 20 })])
    ]);
    const aliado1 = F('Aliado1', 100, 10, [S('E', 0, 'buff', 0, 0, [])]);
    const aliado2 = F('Aliado2', 100, 10, [S('E', 0, 'buff', 0, 0, [])]);
    const B = [F('Alvo', 500, 10, [S('Espera', 0, 'buff', 0, 0, [])])];
    const b = new Battle([dono, aliado1, aliado2], B, { seed: 3 });
    b.player('a').energy = 100;
    b.useSkill('a', 0);
    const P = b.player('a'), inv = invMods(P)[0];
    assert.equal(inv.data.hp, 80);
    const donoHp = P.team[0].hp;
    const hits = [];
    b.on(e => { if (e.type === 'invokeHit') hits.push(e); });
    b.direct(b.player('b'), P, 25, { aoe: true, source: '🌪️ teste' });
    assert.equal(P.team[0].hp, donoHp - 25, 'dono leva dano normal');
    assert.equal(inv.data.hp, 55, 'invocação leva 25 uma vez, não 25 por alvo');
    assert.equal(hits.length, 1);
    assert.equal(hits[0].area, true);
}

// 6) Dono morre: invocação some; 1 por lado (substitui a anterior); expira e encerra limpo.
{
    const A = [
        F('Dono', 50, 20, [S('Invocar', 0, 'buff', 0, 0, [INV({ energyMode: 'free', duration: 20 })])]),
        F('Reserva', 100, 10, [S('Espera', 0, 'buff', 0, 0, [])])
    ];
    const B = [F('Alvo', 300, 10, [S('Espera', 0, 'buff', 0, 0, [])])];
    const b = setup(A, B);
    b.useSkill('a', 0);
    const P = b.player('a');
    assert.equal(invMods(P).length, 1);
    // segunda invocação substitui a primeira
    const evs = [];
    b.on(e => evs.push(e));
    b.player('a').energy = 100;
    const P2 = b.player('a');
    P2.energy = 100;
    assert.equal(b.useSkill('a', 0), true);
    assert.equal(invMods(P2).length, 1, 'apenas uma invocação por lado');
    assert.ok(evs.some(e => e.type === 'invokeEnd' && e.reason === 'replaced'));
    // matar o dono remove a invocação e emite invokeEnd
    const owner = P2.team[0];
    b.damageFighter(P2, owner, 999, { source: 'teste' });
    b.checkDeaths(P2);
    assert.equal(invMods(P2).length, 0, 'some quando o dono cai');
    assert.ok(evs.some(e => e.type === 'invokeEnd' && e.reason === 'ownerDown'));
    // expiração
    const C = [F('Dono2', 100, 20, [S('Invocar', 0, 'buff', 0, 0, [INV({ energyMode: 'free', duration: 2 })])])];
    const b2 = setup(C, [F('Alvo', 300, 10, [S('Espera', 0, 'buff', 0, 0, [])])]);
    b2.useSkill('a', 0);
    b2.tick(2100);
    assert.equal(invMods(b2.player('a')).length, 0, 'expira no tempo');
}

// 7) Support: cura sai pelo Player do dono (cura o lutador ativo do time do dono).
{
    const A = [F('Dono', 100, 20, [
        S('Invocar', 0, 'buff', 0, 0, [INV({
            assist: false, support: true, every: 1, energyMode: 'free',
            skillsMode: 'custom', cloneUses: 1,
            skills: [{ name: 'Cura', cost: 0, type: 'heal', mult: 1, hits: 1, effects: [] }]
        })])
    ])];
    const B = [F('Alvo', 500, 10, [S('Espera', 0, 'buff', 0, 0, [])])];
    const b = setup(A, B);
    b.useSkill('a', 0);
    const P = b.player('a'), owner = P.team[0];
    owner.hp = 40;
    b.tick(1000);
    assert.ok(owner.hp > 40, 'cura saiu pelo Player do dono');
    assert.equal(P.mods.filter(m => m.tag === 'invoke').length, 1);
}

// 8) Clone filtra efeitos `invoke` para não gerar recursão.
{
    const base = [S('Chama', 0, 'dmg', 1, 1, [INV({})])];
    const A = [F('Dono', 100, 20, [
        S('Invocar', 0, 'buff', 0, 0, [INV({ energyMode: 'free', skillsMode: 'clone' })]),
        S('Chama', 0, 'dmg', 1, 1, [INV({})])
    ], { _baseSkills: base })];
    const B = [F('Alvo', 500, 10, [S('Espera', 0, 'buff', 0, 0, [])])];
    const b = setup(A, B);
    b.useSkill('a', 0);
    b.useSkill('a', 1);
    assert.equal(invMods(b.player('a')).length, 1, 'clone não invoca outra invocação');
    assert.equal(invMods(b.player('b')).length, 0);
}

// 9) `when` por skill: skill marcada para retaliate não sai no assist.
{
    const A = [F('Dono', 100, 20, [
        S('Invocar', 0, 'buff', 0, 0, [INV({
            assist: true, retaliate: true, energyMode: 'free', skillsMode: 'custom',
            skills: [
                { name: 'Assistente', cost: 0, type: 'dmg', mult: 1, hits: 1, effects: [], when: 'assist' },
                { name: 'Revidante', cost: 0, type: 'dmg', mult: 1, hits: 1, effects: [], when: 'retaliate' }
            ]
        })]),
        S('Golpe', 0, 'dmg', 1, 1)
    ])];
    const B = [F('Alvo', 500, 10, [S('Bater', 0, 'dmg', 1, 1)])];
    const b = setup(A, B);
    b.useSkill('a', 0);
    const evs = [];
    b.on(e => { if (e.type === 'invokeAct') evs.push(e.skill); });
    b.useSkill('a', 1);
    assert.deepEqual(evs, ['Assistente']);
    b.useSkill('b', 0);
    b.tick(16);
    assert.deepEqual(evs, ['Assistente', 'Revidante']);
}

// 10) Habilidade em área de verdade (resolveSkill): leva dano UMA vez por golpe,
// mesmo com 3 lutadores no time do dono, e o dano do dono não muda.
{
    const A = [
        F('Dono', 200, 20, [S('Invocar', 0, 'buff', 0, 0, [INV({ energyMode: 'free', duration: 20 })])]),
        F('Aliado1', 200, 10, [S('E', 0, 'buff', 0, 0, [])]),
        F('Aliado2', 200, 10, [S('E', 0, 'buff', 0, 0, [])])
    ];
    const B = [F('Alvo', 500, 20, [S('Explosão', 0, 'dmg', 1, 1, [], { aoe: true })])];
    const b = new Battle(A, B, { seed: 11 });
    b.player('a').energy = 100; b.player('b').energy = 100;
    assert.equal(b.useSkill('a', 0), true);
    const P = b.player('a'), inv = invMods(P)[0];
    assert.equal(inv.data.hp, 80);
    const dono = P.team[0];
    const donoHp0 = dono.hp;
    const aliadoHp0 = P.team[1].hp;
    const hits = [];
    b.on(e => { if (e.type === 'invokeHit') hits.push(e); });
    assert.equal(b.useSkill('b', 0), true);
    assert.ok(dono.hp < donoHp0, 'dono levou dano em área');
    assert.ok(P.team[1].hp < aliadoHp0, 'aliado levou dano em área');
    assert.equal(hits.length, 1, 'invocação leva dano em área uma única vez por golpe');
    assert.equal(hits[0].area, true);
    assert.ok(inv.data.hp < 80, 'HP da invocação caiu');
    assert.equal(inv.data.hp, 80 - hits[0].amount, 'dano da invocação é o mesmo do golpe em área');
}

// 11) Duração longa: acima de 100s continua em segundos (antes virava fração de segundo),
// mas dado antigo em milissegundos (>= 1000) continua convertendo.
{
    const long = normalize({ type: 'invoke', target: 'self', hp: 80, duration: 120, skillsMode: 'basic' });
    assert.equal(long.duration, 120, '120s de invocação não podem virar 0,12s');
    assert.equal(normalize({ type: 'shield', target: 'self', duration: 5000 }).duration, 5, '5000 ms legado continua virando 5s');
    assert.equal(normalize({ type: 'shield', target: 'self', duration: 1000 }).duration, 1, '1000 ms legado continua virando 1s');
}

// 12) Escolha da skill: não é mais a primeira da lista — pontua as elegíveis.
{
    const A = [F('Dono', 100, 20, [
        S('Invocar', 0, 'buff', 0, 0, [INV({
            assist: true, energyMode: 'free', skillsMode: 'custom',
            skills: [
                { name: 'Fraco', cost: 0, type: 'dmg', mult: 1, hits: 1, effects: [] },
                { name: 'Forte', cost: 0, type: 'dmg', mult: 3, hits: 1, effects: [] }
            ]
        })]),
        S('Golpe', 0, 'dmg', 1, 1)
    ])];
    const b = setup(A, [F('Alvo', 500, 10, [S('Espera', 0, 'buff', 0, 0, [])])]);
    b.useSkill('a', 0);
    const acts = [];
    b.on(e => { if (e.type === 'invokeAct') acts.push(e.skill); });
    b.useSkill('a', 1);
    assert.deepEqual(acts, ['Forte'], 'com duas ofensivas, escolhe a de maior dano');
}
{
    const A = [F('Dono', 100, 20, [
        S('Invocar', 0, 'buff', 0, 0, [INV({
            support: true, every: 1, energyMode: 'free', skillsMode: 'custom',
            skills: [
                { name: 'Cura', cost: 0, type: 'heal', mult: 1, hits: 1, effects: [] },
                { name: 'Buff', cost: 0, type: 'buff', mult: 0, hits: 1, effects: [] }
            ]
        })])
    ])];
    const b = setup(A, [F('Alvo', 500, 10, [S('Espera', 0, 'buff', 0, 0, [])])]);
    b.useSkill('a', 0);
    const acts = [];
    b.on(e => { if (e.type === 'invokeAct') acts.push(e.skill); });
    b.player('a').team[0].hp = 40;      // ferido: cura vale mais
    b.tick(1000);
    assert.equal(acts[0], 'Cura', 'ferido, prioriza a cura');
    b.player('a').team[0].hp = 100;     // vida cheia: não desperdiça a cura
    b.tick(1000);
    assert.equal(acts[1], 'Buff', 'com vida cheia, prefere o buff');
}

// 13) Clone com o dono na reserva: ATK e tipo continuam os do dono (nao os de quem entrou na frente).
{
    const A = [
        F('Dono', 200, 100, [
            S('Invocar', 0, 'buff', 0, 0, [INV({
                assist: false, autonomous: true, every: 1, energyMode: 'free',
                skillsMode: 'clone', cloneMult: 1, cloneUses: 0, atkPercent: 100
            })]),
            S('Golpe', 0, 'dmg', 1, 1)
        ], { types: ['Fogo'] }),
        F('Aliado', 200, 10, [S('E', 0, 'buff', 0, 0, [])], { types: ['Agua'] })
    ];
    const B = [F('Alvo', 5000, 10, [S('Espera', 0, 'buff', 0, 0, [])], { types: ['Planta'] })];
    const b = setup(A, B);
    assert.equal(b.useSkill('a', 0), true);
    b.tick(1000);
    assert.equal(b.player('b').team[0].hp, 5000 - 150, 'clone usa ATK e tipo de Fogo do dono');
    assert.equal(b.switchTo('a', 1), true);
    b.tick(1000);
    assert.equal(b.player('b').team[0].hp, 5000 - 300, 'dono na reserva: clone mantem ATK/tipo do dono');
}

// 14) Assist nao dispara pela skill de outro aliado quando o dono esta na reserva.
{
    const A = [
        F('Dono', 200, 100, [
            S('Invocar', 0, 'buff', 0, 0, [INV({ assist: true, energyMode: 'free', skillsMode: 'clone', cloneMult: 1, cloneUses: 0 })]),
            S('GolpeDono', 0, 'dmg', 1, 1)
        ]),
        F('Aliado', 200, 10, [S('GolpeAliado', 0, 'dmg', 1, 1)])
    ];
    const b = setup(A, [F('Alvo', 5000, 10, [S('Espera', 0, 'buff', 0, 0, [])])]);
    assert.equal(b.useSkill('a', 0), true);
    assert.equal(b.switchTo('a', 1), true);
    const acts = [];
    b.on(e => { if (e.type === 'invokeAct') acts.push(e.skill); });
    assert.equal(b.useSkill('a', 0), true);
    assert.deepEqual(acts, [], 'skill do aliado nao aciona o clone do dono');
    assert.equal(b.player('b').team[0].hp, 5000 - 10, 'so o dano do aliado');
}

// 15) cloneUses '0' (string) ou negativo tambem significa usos ilimitados.
{
    for (const cu of ['0', -2]) {
        const A = [F('Dono', 100, 20, [
            S('Invocar', 0, 'buff', 0, 0, [INV({ energyMode: 'free', skillsMode: 'clone', cloneUses: cu })]),
            S('Golpe', 0, 'dmg', 1, 1)
        ])];
        const b = setup(A, [F('Alvo', 5000, 10, [S('Espera', 0, 'buff', 0, 0, [])])]);
        b.useSkill('a', 0);
        const inv = invMods(b.player('a'))[0];
        assert.deepEqual(inv.data.usesLeft, [null], `cloneUses ${cu} = ilimitado`);
        const acts = [];
        b.on(e => { if (e.type === 'invokeAct') acts.push(e.skill); });
        b.useSkill('a', 1);
        b.useSkill('a', 1);
        assert.equal(acts.length, 2, 'cloneUses ilimitado age sempre');
    }
}

// 16) Skill de dano via efeito (mult 0) nao vira suporte e o cloneMult tambem a escala.
{
    const base = [S('Explosao', 0, 'dmg', 0, 1, [{ type: 'damage', target: 'enemy', atkPercent: 100 }])];
    const A = [F('Dono', 200, 100, [
        S('Invocar', 0, 'buff', 0, 0, [INV({
            assist: false, autonomous: true, every: 1, energyMode: 'free',
            skillsMode: 'clone', cloneMult: 0.5, cloneUses: 1, atkPercent: 100
        })])
    ], { _baseSkills: base })];
    const b = setup(A, [F('Alvo', 5000, 10, [S('Espera', 0, 'buff', 0, 0, [])])]);
    assert.equal(b.useSkill('a', 0), true);
    const inv = invMods(b.player('a'))[0];
    assert.equal(inv.data.skills[0].support, false, 'skill de dano por efeito nao e suporte');
    b.tick(1000);
    assert.equal(b.player('b').team[0].hp, 5000 - 50, 'cloneMult vale para o efeito de dano');
}

// 17) Contra-ataque/reflexao do inimigo machuca o clone, nunca o dono.
{
    const A = [F('Dono', 200, 100, [
        S('Invocar', 0, 'buff', 0, 0, [INV({
            assist: false, autonomous: true, every: 1, energyMode: 'free',
            skillsMode: 'clone', cloneMult: 1, cloneUses: 1, atkPercent: 100
        })]),
        S('Golpe', 0, 'dmg', 1, 1)
    ])];
    const B = [F('Alvo', 5000, 10, [
        S('Postura', 0, 'buff', 0, 0, [{ type: 'counter', target: 'self', value: 10, duration: 20, reflectAtk: 0.4 }]),
        S('Espera', 0, 'buff', 0, 0, [])
    ])];
    const b = setup(A, B);
    assert.equal(b.useSkill('b', 0), true);
    assert.equal(b.useSkill('a', 0), true);
    const inv = invMods(b.player('a'))[0];
    assert.equal(inv.data.hp, 80);
    b.tick(1000);
    assert.ok(inv.data.hp < 80, 'contra-ataque do inimigo atinge o clone');
    assert.equal(b.player('a').team[0].hp, 200, 'dono nao leva o contra-ataque do clone');
}

// 18) Cura clonada tambem escala por cloneMult.
{
    const A = [F('Dono', 200, 50, [
        S('Invocar', 0, 'buff', 0, 0, [INV({
            assist: false, support: true, every: 1, energyMode: 'free',
            skillsMode: 'clone', cloneMult: 0.5, cloneUses: 1
        })]),
        S('Cura', 0, 'heal', 1, 1)
    ])];
    const b = setup(A, [F('Alvo', 5000, 10, [S('Espera', 0, 'buff', 0, 0, [])])]);
    assert.equal(b.useSkill('a', 0), true);
    const P = b.player('a');
    P.team[0].hp = 100;
    const acts = [];
    b.on(e => { if (e.type === 'invokeAct') acts.push(e.skill); });
    b.tick(1000);
    assert.deepEqual(acts, ['Cura']);
    assert.equal(P.team[0].hp, 125, 'cura clonada = ATK do dono x cloneMult');
}

console.log('Invoke: tudo ok');
