// node test/domination-attack-rule.test.mjs — limite de "alvo muito fraco" na Dominação.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { isTooWeak, isRaidTooWeak } from '../js/core/threat.js';

const read = (rel) => fs.readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

// A regra antiga continua valendo para a Fortaleza.
assert.equal(isTooWeak(10, 30), true);
assert.equal(isRaidTooWeak({}, 10, 30), true, 'alvo sem kind é fortaleza');
assert.equal(isRaidTooWeak({ kind: 'base' }, 10, 30), true, 'base pública também é fortaleza');
assert.equal(isRaidTooWeak({ kind: 'fortress' }, 10, 30), true);
console.log('ok - fortaleza muito fraca continua bloqueada');

// territorial/bases do mapa de Dominação: ataque permitido mesmo com defesa menor da metade.
assert.equal(isRaidTooWeak({ kind: 'territory', territoryId: 'aldeia' }, 10, 30), false);
assert.equal(isRaidTooWeak({ kind: 'territory' }, 1, 100), false);
console.log('ok - bases podem ser atacadas mesmo sendo mais fracas');

// A tela precisa usar a nova regra no início do raid, não a verificação genérica.
const page = read('js/pages/dominacao.js');
assert.match(page, /isRaidTooWeak\(target, defenseThreatFor\(target\)\.total, myThreat\(\)\.total\)/);
assert.doesNotMatch(page, /if \(isTooWeak\(defenseThreatFor\(target\)/);
assert.match(page, /Bases podem ser atacadas mesmo que a defesa seja menor que a sua/);
console.log('ok - dominação aplica o bloqueio só à fortaleza');
