// Teste estático das regras do Firestore: garante que o catálogo não voltou a ser
// gravável por qualquer pessoa e que as claims da Fortaleza têm as travas essenciais.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const rules = readFileSync(fileURLToPath(new URL('../firestore.rules', import.meta.url)), 'utf8');

const block = (name) => {
    const re = new RegExp(`match /${name}/\\{[^}]+\\}\\s*\\{([\\s\\S]*?)\\n    \\}`);
    const m = rules.match(re);
    assert.ok(m, `bloco match /${name}/ não encontrado`);
    return m[1];
};

for (const col of ['npcs', 'campeoes', 'personagens', 'auxiliares', 'skins', 'transcendencias']) {
    const b = block(col);
    assert.match(b, /allow read:\s*if true;/, `${col}: leitura pública esperada`);
    assert.match(b, /allow write:\s*if isAdmin\(\);/, `${col}: escrita deve exigir isAdmin()`);
}

assert.doesNotMatch(rules, /allow\s+(read\s*,\s*)?write:\s*if true/,
    'nenhuma coleção pode ser gravável por qualquer pessoa');
assert.doesNotMatch(rules, /allow write:\s*if request\.auth != null;/,
    'login sozinho não pode autorizar escrita de catálogo');

// Fortaleza: travas essenciais da claim.
assert.match(rules, /request\.auth\.uid != uid/, 'claim não pode ser escrita na própria base');
assert.match(rules, /claim\(\)\.attackerUid == request\.auth\.uid/, 'autoria da claim');
assert.match(rules, /claim\(\)\.coins <= resource\.data\.get\('vault', 0\)/, 'limite pelo cofre');
assert.match(rules, /in resource\.data\.get\('exposed', \[\]\)/, 'artefato precisa estar exposto');
assert.match(rules, /claim\(\)\.capture != true \|\| claim\(\)\.kind == 'territory'/, 'captura só de território');
assert.match(rules, /claim\(\)\.team\.size\(\) <= 3/, 'time da claim limitado a 3');

console.log('rules-static: OK');
