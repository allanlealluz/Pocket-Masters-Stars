// node test/domination-team-min.test.mjs — Dominação aceita time de 1 a 3 no seletor e na luta.
import assert from 'node:assert/strict';
import fs from 'node:fs';

import { flagsFor, pocketModeFor } from '../js/pages/seletor/mode.js';

const read = (rel) => fs.readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

assert.equal(flagsFor('dominacao').minTeam, 1);
assert.equal(flagsFor('dominacao').maxTeam, 3);
assert.equal(pocketModeFor({ kind: 'dominacao', cfg: {} }), 'dominacao');
console.log('ok - seletor permite 1 lutador na dominação');

const state = read('js/game/state.js');
assert.match(state, /_mode === 'dominacao'/, 'a tela de luta precisa aceitar o mesmo mínimo do seletor');
console.log('ok - tela de luta não redireciona time de 1 ou 2 da dominação');
