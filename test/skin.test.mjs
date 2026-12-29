// node test/skin.test.mjs — a skin ativa deve sobreviver à remontagem do time no início da luta.
// Antes da correção, os modos História/Raid/Coliseu/Dominação/Boss Hunt/IA reconstruíam o time com
// applyProgress(catalog.find(...)), que voltava com nome/imagem crus e descartava a skin escolhida.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { applyProgress } from '../js/core/progression.js';
import { effectiveChar, effectiveList, skinnedFields } from '../js/ui/skin.js';

const skins = [
    { id: 'skin-heroi', name: 'Herói Estelar', image: 'img/skins/heroi-estelar.png' },
    { id: 'skin-outro', name: 'Outro Sombrio', image: 'img/skins/outro-sombrio.png' }
];
const profile = {
    chars: {
        heroi: { lv: 5, spent: { vida: 2, atq: 3 } },
        outro: { lv: 3, spent: { esq: 1 } }
    },
    activeSkins: { heroi: 'skin-heroi' }   // `outro` não tem skin ativa
};
const raw = (id, name) => ({
    id, name, image: `img/${id}.png`, rarity: 'normal', role: 'Herói', types: ['Luz'],
    hp: 100, maxHp: 100, atk: 10, crit: 5, eva: 5, skills: []
});
const catalog = [raw('heroi', 'Herói Original'), raw('outro', 'Outro Original'), raw('inimigo', 'Inimigo')];

// O seletor já entrega o time com nome/imagem da skin. A luta recebe só os ids e remonta pelo catálogo.
const selected = effectiveList(catalog.slice(0, 2), skins, profile);
assert.equal(selected[0].name, 'Herói Estelar');
assert.equal(selected[0].image, 'img/skins/heroi-estelar.png');

const remount = (team) => team.map(m => applyProgress(catalog.find(x => x.id === m.id) || m, profile.chars[m.id]));
const rebuilt = remount(selected);
assert.equal(rebuilt[0].name, 'Herói Original', 'bug reproduzido: applyProgress sozinho perde a skin');

const battleTeam = effectiveList(rebuilt, skins, profile);
assert.equal(battleTeam[0].name, 'Herói Estelar', 'skin voltou depois da progressão');
assert.equal(battleTeam[0].image, 'img/skins/heroi-estelar.png');
assert.equal(battleTeam[0].id, 'heroi', 'id continua o mesmo');
assert.equal(battleTeam[0].atk, rebuilt[0].atk, 'atributos da progressão não mudam');
assert.equal(battleTeam[0].maxHp, rebuilt[0].maxHp);
assert.equal(battleTeam[1].name, 'Outro Original', 'sem skin ativa continua o padrão');

const foe = raw('inimigo', 'Inimigo');
assert.strictEqual(effectiveChar(foe, skins, profile), foe, 'personagem alheio não recebe skin');
assert.deepEqual(skinnedFields(foe, skins, profile), { name: 'Inimigo', image: 'img/inimigo.png' });

// game.js precisa carregar as skins e aplicá-las ao time A nos dois pontos de entrada da batalha.
const gameSrc = fs.readFileSync(new URL('../js/game/game.js', import.meta.url), 'utf8');
assert.match(gameSrc, /import\s*\{[^}]*\bpreloadSkins\b[^}]*\beffectiveList\b[^}]*\}\s*from\s*['"]\.\.\/ui\/skin\.js['"]/);
const startPvp = gameSrc.slice(gameSrc.indexOf('async function startPvp'), gameSrc.indexOf('// ---------- modo contra a IA'));
assert.match(startPvp, /preloadSkins\(\)/, 'PvP carrega as skins');
assert.ok(startPvp.indexOf('preloadSkins()') < startPvp.indexOf('teamA = effectiveList(teamA)'),
    'PvP espera as skins antes do effectiveList');
assert.match(startPvp, /teamA\s*=\s*effectiveList\(teamA\)/, 'PvP aplica skin no time do jogador');
assert.ok(startPvp.indexOf('teamA = effectiveList(teamA)') < startPvp.indexOf('teamA = attachForms(teamA'),
    'PvP aplica skin antes de attachForms');
const startAI = gameSrc.slice(gameSrc.indexOf('export async function startAIMatch'));
assert.match(startAI, /preloadSkins\(\)/, 'modos IA/História carregam as skins');
assert.ok(startAI.indexOf('preloadSkins()') < startAI.indexOf('teamA = effectiveList(teamA)'),
    'modos IA/História esperam as skins antes do effectiveList');
assert.match(startAI, /teamA\s*=\s*effectiveList\(teamA\)/, 'modos IA/História aplicam skin no time do jogador');
assert.ok(startAI.indexOf('teamA = effectiveList(teamA)') < startAI.indexOf('teamA = attachForms(teamA'),
    'modos IA/História aplicam skin antes de attachForms');

// Perfil real sempre traz `skins`: a ativa precisa estar comprada.
const ownedProfile = {
    chars: { heroi: { lv: 5, spent: {} } },
    skins: ['skin-heroi'],
    activeSkins: { heroi: 'skin-heroi' }
};
assert.equal(effectiveChar(raw('heroi', 'Herói Original'), skins, ownedProfile).name, 'Herói Estelar');

const unownedProfile = {
    chars: { heroi: { lv: 5, spent: {} } },
    skins: [],
    activeSkins: { heroi: 'skin-heroi' }
};
assert.equal(effectiveChar(raw('heroi', 'Herói Original'), skins, unownedProfile).name, 'Herói Original',
    'skin ativa fora da coleção não deve ser aplicada');
assert.equal(effectiveChar(raw('heroi', 'Herói Original'), skins, unownedProfile).image, 'img/heroi.png');

// Skin vinculada a outro personagem não pode ser aplicada mesmo se estiver marcada na conta.
const charSkins = [
    { id: 'skin-outro', name: 'Outro Sombrio', image: 'img/skins/outro-sombrio.png', charId: 'outro' }
];
const wrongOwner = {
    chars: { heroi: { lv: 5, spent: {} }, outro: { lv: 3, spent: {} } },
    skins: ['skin-outro'],
    activeSkins: { heroi: 'skin-outro' }
};
const heroBase = raw('heroi', 'Herói Original');
assert.strictEqual(effectiveChar(heroBase, charSkins, wrongOwner), heroBase,
    'skin de outro personagem é ignorada');
assert.equal(effectiveChar(raw('outro', 'Outro Original'), charSkins, {
    chars: { outro: { lv: 3, spent: {} } },
    skins: ['skin-outro'],
    activeSkins: { outro: 'skin-outro' }
}).name, 'Outro Sombrio', 'skin do dono correto continua aplicando');

console.log('skin ok:', battleTeam.map(c => c.name).join(' / '));
