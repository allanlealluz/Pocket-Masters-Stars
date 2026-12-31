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

for (const col of ['npcs', 'campeoes', 'personagens', 'auxiliares', 'skins', 'chefes', 'transcendencias']) {
    const b = block(col);
    assert.match(b, /allow read:\s*if true;/, `${col}: leitura pública esperada`);
    assert.match(b, /allow write:\s*if isAdmin\(\);/, `${col}: escrita deve exigir isAdmin()`);
}

// Eventos globais da Incursão: leitura pública, escrita autenticada mas restrita ao formato
// do doc de incursão (sem escrita livre por estar logado e sem delete).
const globais = block('eventos_globais');
assert.match(globais, /allow read:\s*if true;/, 'eventos_globais: leitura pública');
assert.match(globais, /allow create:\s*if request\.auth != null/, 'eventos_globais: create exige login');
assert.match(globais, /allow update:\s*if request\.auth != null/, 'eventos_globais: update exige login');
assert.match(globais, /allow delete:\s*if false;/, 'eventos_globais: não pode apagar');
assert.match(globais, /id\.matches\('incursao_\.\*'\)/, 'eventos_globais: só docs de incursão');
assert.match(globais, /request\.resource\.data\.planets is map/, 'eventos_globais: planets precisa ser map');
assert.match(globais, /request\.resource\.data\.history is map/, 'eventos_globais: history precisa ser map');
assert.match(globais, /request\.resource\.data\.editionId == resource\.data\.editionId/, 'eventos_globais: edição não muda');

assert.doesNotMatch(rules, /allow\s+(read\s*,\s*)?write:\s*if true/,
    'nenhuma coleção pode ser gravável por qualquer pessoa');
assert.doesNotMatch(rules, /allow write:\s*if request\.auth != null;/,
    'login sozinho não pode autorizar escrita de catálogo');

// Fortaleza: travas essenciais da claim.
assert.match(rules, /request\.auth\.uid != uid/, 'claim não pode ser escrita na própria base');
assert.match(rules, /claim\(\)\.attackerUid == request\.auth\.uid/, 'autoria da claim');
assert.match(rules, /claim\(\)\.coins <= resource\.data\.get\('vault', 0\)/, 'limite pelo cofre');
assert.doesNotMatch(rules, /claim\(\)\.coins <= 5000/, 'a claim não pode limitar o saque a 5000 (o atacante leva o valor cheio)');
assert.match(rules, /in resource\.data\.get\('exposed', \[\]\)/, 'artefato precisa estar exposto');
assert.match(rules, /claim\(\)\.capture != true \|\| claim\(\)\.kind == 'territory'/, 'captura só de território');
assert.match(rules, /claim\(\)\.team\.size\(\) <= 3/, 'time da claim limitado a 3');
assert.match(rules, /m\.keys\(\)\.hasOnly\(\['id', 'name', 'level', 'rarity', 'image', 'role', 'spent', 'awake'\]\)/, 'time guarda o build (spent/awake)');
assert.match(rules, /function teamSpentOk/, 'build spent validada');
assert.match(rules, /function teamAwakeOk/, 'build awake validada');

// Fortaleza pública: o dono não pode regredir a versão `v` (BASE_SCHEMA), e a claim de terceiros segue isolada.
const base = block('bases');
assert.match(base, /allow create:\s*if request\.auth != null && request\.auth\.uid == uid[\s\S]*?request\.resource\.data\.get\('v', 0\) is int/,
    'create da base exige v inteiro');
assert.match(base, /allow update:\s*if request\.auth != null && request\.auth\.uid == uid[\s\S]*?request\.resource\.data\.get\('v', 0\) >= resource\.data\.get\('v', 0\)/,
    'base pública não pode voltar para uma versão mais antiga');
assert.match(base, /allow delete:\s*if request\.auth != null && request\.auth\.uid == uid;/, 'dono ainda pode apagar a própria base');
const cloudSync = readFileSync(fileURLToPath(new URL('../js/data/cloud-sync.js', import.meta.url)), 'utf8');
const basePublic = readFileSync(fileURLToPath(new URL('../js/data/base-public.js', import.meta.url)), 'utf8');
assert.match(cloudSync, /export const BASE_SCHEMA = 2;/, 'cloud-sync.js deve exportar BASE_SCHEMA');
assert.match(basePublic, /v:\s*BASE_SCHEMA/, 'base-public.js deve publicar a versão BASE_SCHEMA');
assert.doesNotMatch(basePublic, /, vault, 5000\)/, 'base-public.js não pode limitar o saque a 5000');

// Jogador: trava de esquema (cliente antigo não sobrescreve save novo) e lápides monotônicas.
const jogador = block('jogadores');
assert.match(jogador, /request\.resource\.data\.get\('schema', 0\) >= resource\.data\.get\('schema', 0\)/,
    'save não pode voltar para um esquema mais antigo');
assert.match(jogador, /resource\.data\.graves\.diff\(request\.resource\.data\.graves\)\.removedKeys\(\)\.size\(\) == 0/,
    'lápides não podem ser removidas');
assert.match(jogador, /changedKeys\(\)\.size\(\) == 0/, 'lápides não podem ser alteradas');
const cloud = readFileSync(fileURLToPath(new URL('../js/data/cloud.js', import.meta.url)), 'utf8');
assert.match(cloud, /schema:\s*SAVE_SCHEMA/, 'cloud.js deve gravar o schema no documento');

console.log('rules-static: OK');
