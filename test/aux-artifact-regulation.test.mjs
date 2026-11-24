// node test/aux-artifact-regulation.test.mjs
// Efeitos de artefato não podem vazar para fora da duração dele.
import assert from 'node:assert/strict';
import { Battle } from '../js/engine/battle.js';
import { runEffects } from '../js/engine/effects.js';

const S = (name, cost, type, mult, hits, effects = []) =>
    ({ name, cost, type, mult, hits, critBonus: 0, critMult: 1, effects });
const F = (id, name, hp, atk, skills = [], o = {}) => ({
    id, name, rarity: 'normal', role: 'Lutador', types: ['Neutro'], image: '', hp, maxHp: hp, atk, crit: 0, eva: 0, skills, ...o
});
const FILL = [S('Golpe', 30, 'dmg', 1, 1)];
const t = (name, fn) => { fn(); console.log('ok -', name); };

t('buff de habilidade longo é cortado ao tempo restante do artefato', () => {
    const aux = { id: 'curto', name: 'Curto', duration: 2, chargeTime: 1,
        onUse: [{ type: 'haste', target: 'self', duration: 10 }] };
    const b = new Battle([F('a', 'A', 100, 10, FILL)], [F('e', 'E', 100, 10, FILL)], { auxA: aux });
    b.player('a').aux.charge = 100;
    b.useAux('a');
    const mod = b.player('a').mods.find(m => m.key === 'haste');
    assert.ok(mod, 'haste aplicado');
    assert.equal(mod.left, 2000, 'duração foi limitada ao artefato');
    b.tick(2500);
    assert.equal(b.player('a').has('haste'), false, 'some junto com o artefato');
});

t('veneno sem valor usa 20% do ATK e é limpo quando o artefato expira', () => {
    const aux = { id: 'peConha', name: 'Veneno', duration: 2, chargeTime: 1,
        onUse: [{ type: 'toxic', target: 'enemy', duration: 6 }] };
    const b = new Battle([F('a', 'A', 100, 10, FILL)], [F('e', 'E', 100, 10, FILL)], { auxA: aux });
    b.player('a').aux.charge = 100;
    b.useAux('a');
    assert.equal(b.player('b').fighter.toxic.dmg, 2, '20% de 10 de ATK');
    b.tick(2500);
    assert.equal(b.player('b').fighter.toxic, null, 'veneno do artefato foi removido');
});

t('reverter de artefato só encerra a forma criada por ele', () => {
    const aux = { id: 'formador', name: 'Forma', duration: 10, chargeTime: 1,
        onUse: [{ type: 'transform', target: 'self', duration: 10, form: { name: 'Oni', stats: { atk: 5 } } }] };
    const b = new Battle([F('a', 'A', 100, 10, FILL)], [F('e', 'E', 100, 10, FILL)], { auxA: aux });
    const P = b.player('a');
    P.aux.charge = 100;
    b.useAux('a');
    assert.equal(P.fighter.form?.auxId, 'formador');
    const outro = { id: 'outro', def: { durationMs: 5000 }, track() {}, trackToxic() {} };
    runEffects(b, P, b.player('b'), [{ type: 'revert', target: 'self' }], { aux: outro });
    assert.ok(P.fighter.form, 'artefato alheio não rasga a forma');
    runEffects(b, P, b.player('b'), [{ type: 'revert', target: 'self' }], { aux: P.aux });
    assert.equal(P.fighter.form, null, 'o mesmo artefato encerra a forma');
});

t('marca de renascimento expira com o artefato', () => {
    const aux = { id: 'volta', name: 'Volta', duration: 2, chargeTime: 1,
        onUse: [{ type: 'revive', target: 'self', value: 30 }] };
    const b = new Battle([F('a', 'A', 100, 10, FILL)], [F('e', 'E', 100, 10, FILL)], { auxA: aux });
    b.player('a').aux.charge = 100;
    b.useAux('a');
    const mod = b.player('a').mods.find(m => m.key === 'revive');
    assert.ok(mod);
    assert.equal(mod.left, 2000);
    b.tick(2500);
    assert.equal(b.player('a').mods.some(m => m.key === 'revive'), false);
});

console.log('\nRegulação dos efeitos de artefato ok');
