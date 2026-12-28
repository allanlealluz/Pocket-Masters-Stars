// node test/fortaleza-aux.test.mjs — Fortaleza: mochila (4), cofre de artefatos (4) e desprotegidos
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = {
    getItem: (k) => store.has(k) ? store.get(k) : null,
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear()
};
globalThis.sessionStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };

const STARTERS = ['reator_turbo', 'escudo_reserva', 'dancarino_pedras', 'pulso_sombrio'];
const EXTRA = ['m1', 'm2', 'm3', 'm4', 'm5', 'm6'];

// perfil antes do primeiro getProfile: sem auxSeeded, para a migração rodar como num jogador antigo
store.set('pocketProfile', JSON.stringify({
    v: 1, coins: 0, baseDone: true, chars: {}, training: [],
    aux: [...EXTRA], base: {}
}));

const save = await import('../js/core/save.js');
const { pickDefenseAux } = await import('../js/modes/raid-run.js');

const t = (name, fn) => { fn(); console.log('ok -', name); };

t('migração: 4 primeiros vão para a mochila', () => {
    assert.deepEqual(save.getAuxLocations().carry, STARTERS);
});
t('migração: os 4 seguintes vão para o cofre de artefatos', () => {
    assert.deepEqual(save.getAuxLocations().vaultAux, ['m1', 'm2', 'm3', 'm4']);
});
t('migração: o que sobra fica desprotegido', () => {
    assert.deepEqual(save.getAuxLocations().loose, ['m5', 'm6']);
});
t('migração: marca auxSeeded para não repetir', () => {
    assert.equal(save.getProfile().base.auxSeeded, true);
});

t('moveAux: desprotegido entra na mochila quando há espaço', () => {
    save.loseAuxFromProfile(['reator_turbo']);
    assert.equal(save.moveAux('m5', 'carry'), true);
    assert.ok(save.getAuxLocations().carry.includes('m5'));
});
t('moveAux: mochila cheia não aceita outro artefato', () => {
    assert.equal(save.moveAux('m6', 'carry'), false);
    assert.ok(!save.getAuxLocations().carry.includes('m6'));
});
t('moveAux: cofre cheio não aceita outro artefato', () => {
    assert.equal(save.moveAux('m6', 'vault'), false);
    assert.ok(!save.getAuxLocations().vaultAux.includes('m6'));
});
t('moveAux: soltar tira da mochila/cofre', () => {
    assert.equal(save.moveAux('m5', 'loose'), true);
    const loc = save.getAuxLocations();
    assert.ok(!loc.carry.includes('m5') && !loc.vaultAux.includes('m5'));
    assert.ok(loc.loose.includes('m5'));
});
t('moveAux: artefato que não é seu é recusado', () => {
    assert.equal(save.moveAux('nao_existe', 'carry'), false);
});

t('setDefenseAux: aceita um desprotegido', () => {
    assert.equal(save.setDefenseAux('m6'), true);
    assert.equal(save.getAuxLocations().defenseAux, 'm6');
});
t('setDefenseAux: recusa artefato da mochila', () => {
    assert.equal(save.setDefenseAux('escudo_reserva'), false);
    assert.equal(save.getAuxLocations().defenseAux, 'm6');
});
t('setDefenseAux: null volta ao sorteio', () => {
    assert.equal(save.setDefenseAux(null), true);
    assert.equal(save.getAuxLocations().defenseAux, null);
});

t('loseAuxFromProfile: some da conta e não volta sozinho', () => {
    assert.deepEqual(save.loseAuxFromProfile(['m6'], save.getProfile(), { at: 7000 }), ['m6']);
    assert.ok(!save.ownedAuxIds().includes('m6'));
    assert.ok(!save.getAuxLocations().loose.includes('m6'));
    assert.equal(save.getProfile().graves['auxLost:m6'], 7000, 'perda grava lápide auxLost');
});
t('loseAuxFromProfile: perder de novo devolve vazio', () => {
    assert.deepEqual(save.loseAuxFromProfile(['m6']), []);
});
t('loseAuxFromProfile: um inicial roubado não reaparece', () => {
    assert.deepEqual(save.loseAuxFromProfile(['escudo_reserva']), ['escudo_reserva']);
    assert.ok(!save.ownedAuxIds().includes('escudo_reserva'));
});
t('grantAux: vencer o chefe de novo recupera um artefato perdido', () => {
    assert.equal(save.grantAux('escudo_reserva'), true);
    assert.ok(save.ownedAuxIds().includes('escudo_reserva'));
    assert.ok((save.getProfile().graves['auxRecovered:escudo_reserva'] || 0) > 0,
        'recuperação grava lápide auxRecovered');
});

t('drop antigo de chefe não ressuscita artefato roubado', () => {
    store.set('pocketStory', JSON.stringify({ azaroth: 10 }));
    assert.ok(save.ownedAuxIds().includes('calcinha_ork'));
    assert.deepEqual(save.loseAuxFromProfile(['calcinha_ork']), ['calcinha_ork']);
    assert.ok(!save.ownedAuxIds().includes('calcinha_ork'));   // mesmo com a fase 10 concluída
});

t('loseAuxFromProfile: onlyLoose protege mochila e cofre', () => {
    // m1 está no cofre de artefatos; m5 está desprotegido.
    assert.deepEqual(save.loseAuxFromProfile(['m1', 'm5'], save.getProfile(), { onlyLoose: true }), ['m5']);
    assert.ok(save.ownedAuxIds().includes('m1'));
    assert.ok(save.getAuxLocations().vaultAux.includes('m1'));
    assert.ok(!save.ownedAuxIds().includes('m5'));
});

t('adoptAux: recuperação posterior à perda grava lápide auxRecovered', () => {
    const p = save.getProfile();
    assert.equal(save.adoptAux(p, 'm5', 9_999_999_999_999), true);
    save.saveProfile(p);
    const g = save.getProfile().graves;
    assert.equal(g['auxRecovered:m5'], 9_999_999_999_999);
    assert.ok((g['auxLost:m5'] || 0) < 9_999_999_999_999, 'recuperação é mais nova que a perda');
    assert.ok(save.ownedAuxIds().includes('m5'));
});

t('pickDefenseAux: usa o escolhido pelo dono quando ainda está desprotegido', () => {
    assert.equal(pickDefenseAux({ exposed: ['a', 'b'], defenseAux: 'b' }), 'b');
});
t('pickDefenseAux: escolhido que já não está desprotegido é sorteado', () => {
    assert.equal(pickDefenseAux({ exposed: ['a', 'b'], defenseAux: 'x' }, () => 0), 'a');
});
t('pickDefenseAux: sem desprotegidos devolve null', () => {
    assert.equal(pickDefenseAux({ exposed: [] }), null);
    assert.equal(pickDefenseAux(null), null);
});

console.log('\nFortaleza: mochila, cofre e desprotegidos ok');
