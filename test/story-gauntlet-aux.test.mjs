// node test/story-gauntlet-aux.test.mjs — fases com várias equipes inimigas:
// cada leva usa o PRÓPRIO artefato e o efeito do artefato anterior deixa de valer.
import assert from 'node:assert/strict';

const mem = (m) => ({
    getItem: (k) => m.has(k) ? m.get(k) : null,
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    clear: () => m.clear()
});
globalThis.localStorage = mem(new Map());
globalThis.sessionStorage = mem(new Map());
globalThis.location = { replace: () => {}, href: '' };

const { Battle } = await import('../js/engine/battle.js');
const { WORLDS } = await import('../js/data/story-data.js');
const story = await import('../js/modes/story.js');

const S = (name, cost, type, mult, hits, effects = []) =>
    ({ name, cost, type, mult, hits, critBonus: 0, critMult: 1, effects });
const F = (id, name, hp, atk, skills = []) => ({
    id, name, rarity: 'normal', role: 'Lutador', types: ['Neutro'], image: '',
    hp, maxHp: hp, atk, crit: 0, eva: 0, skills
});

// Artefato antigo: bloqueia buffs do jogador e derruba o ATK dele.
const OLD_AUX = {
    id: 'aux_antigo', name: 'Artefato Antigo', icon: '🗡', duration: 30, chargeTime: 500,
    passive: { blockEnemyBuffs: 1, enemyAtkPenalty: 5 }
};
// Artefato novo da leva: passivo próprio, sem mexer no jogador.
const NEW_AUX = {
    id: 'aux_novo', name: 'Artefato Novo', icon: '🛡', duration: 30, chargeTime: 500,
    passive: { atkBonus: 4 }
};

// --- 1) trocar a equipe inimiga remove o efeito do artefato antigo no jogador ---
{
    const b = new Battle(
        [F('a', 'Herói', 100, 10, [S('Golpe', 30, 'dmg', 1, 1)])],
        [F('e', 'Inimigo Antigo', 80, 20, [])],
        { auxB: OLD_AUX }
    );
    const P = b.player('b');
    P.aux.charge = 100;
    const atkBase = b.player('a').stat('atk');
    assert.equal(b.useAux('b'), true, 'o artefato antigo ativou');

    assert.equal(b.player('a').has('noBuffs'), true, 'o bloqueio de buffs entrou no jogador');
    assert.ok(b.player('a').stat('atk') < atkBase, 'a penalidade de ATK entrou no jogador');

    // veneno do artefato no lutador do jogador (vive no Fighter, não em Modifier)
    const vict = b.player('a').team[0];
    vict.toxic = { dmg: 4, ticks: 3 };
    P.aux.trackToxic(vict);

    b.replaceEnemy([F('e2', 'Inimigo Novo', 80, 20, [])], { auxB: NEW_AUX });

    assert.equal(b.player('a').has('noBuffs'), false, 'o bloqueio de buffs do artefato antigo sumiu');
    assert.equal(b.player('a').stat('atk'), 10, 'a penalidade de ATK do artefato antigo sumiu');
    assert.equal(vict.toxic, null, 'o veneno do artefato antigo sumiu');
    console.log('ok - efeito do artefato antigo não continua na leva seguinte');
}

// --- 2) a leva nova usa o próprio artefato, com carga inicial normal ---
{
    const b = new Battle(
        [F('a', 'Herói', 100, 10, [])],
        [F('e', 'Inimigo Antigo', 80, 20, [])],
        { auxB: OLD_AUX }
    );
    b.player('b').aux.charge = 100;
    b.useAux('b');

    b.replaceEnemy([F('e2', 'Inimigo Novo', 80, 20, [])], { auxB: NEW_AUX });
    const novo = b.player('b').aux;
    assert.ok(novo, 'a leva nova recebeu um artefato');
    assert.equal(novo.id, 'aux_novo');
    assert.equal(novo.active, false, 'entra inativo');
    assert.equal(novo.charge, 0, 'entra com carga inicial normal');
    console.log('ok - nova leva entra com o próprio artefato');
}

// --- 3) integração: buildStoryGauntletWaveTeam devolve auxId e o motor o anexa ---
{
    const world = 'azaroth';
    const char = (id, i) => ({
        id, name: `Herói ${i}`, world, rarity: 'normal', role: 'Heroi', types: ['Luz'],
        hp: 100, maxHp: 100, atk: 12, crit: 5, eva: 5, skills: []
    });
    const chars = [1, 2, 3, 4].map(i => char(`char_${world}_${i}`, i));
    const auxes = [
        { id: 'aux_az_a', name: 'A', icon: '1', world, duration: 20, chargeTime: 500, passive: { atkBonus: 1 } },
        { id: 'aux_az_b', name: 'B', icon: '2', world, duration: 20, chargeTime: 500, passive: { atkBonus: 2 } },
    ];
    assert.ok(WORLDS.some(w => w.id === world));
    story.previewStage(world, 12, 2, chars, auxes);

    const wave = story.buildStoryGauntletWaveTeam(auxes, chars, 2);
    assert.ok(wave && wave.team.length, 'a leva 2 foi montada');
    assert.ok(wave.auxId, 'a leva 2 tem artefato (fase > 10)');
    const auxData = auxes.find(a => a.id === wave.auxId);
    assert.ok(auxData, 'o auxId da leva existe no catálogo');

    const b = new Battle([F('a', 'Herói', 100, 10, [])], wave.team, { auxB: auxData });
    const teamNova = wave.team.map(c => ({ ...c }));
    b.replaceEnemy(teamNova, { auxB: auxData });
    assert.equal(b.player('b').aux?.id, wave.auxId, 'o motor anexou o artefato da leva');

    const earlier = story.buildStoryGauntletWaveTeam(auxes, chars, 1);
    assert.ok(earlier.auxId, 'a leva 1 também tem artefato');
    assert.notEqual(earlier.auxId, wave.auxId, 'as levas usam artefatos próprios (giram pelo pool)');
    console.log('ok - buildStoryGauntletWaveTeam + replaceEnemy usam o artefato da onda');
}
