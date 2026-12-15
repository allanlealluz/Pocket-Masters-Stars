// node test/transcendence-creator.test.mjs
// O criador salva a ficha em `transcendencias` (Firestore), recarrega, gera código
// localmente e não escreve nas coleções de jogador/catálogo. A constelação vive na
// tela do jogador, não no criador.
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');

const html = read('pages/criador-transcendencia.html');
assert.match(html, /id="charId"/);
assert.match(html, /id="charSprite"/);
assert.match(html, /id="upgrades"/);
assert.match(html, /id="starList"/);
assert.match(html, /id="awImage"/);
assert.match(html, /id="btnSave"/);
assert.match(html, /id="btnReload"/);
assert.match(html, /js\/pages\/criador-transcendencia\.js/);
assert.doesNotMatch(html, /id="constellation"/, 'a constelação saiu do criador');
assert.doesNotMatch(html, /id="stars"/, 'a constelação saiu do criador');

const js = read('js/pages/criador-transcendencia.js');
assert.match(js, /MAX_UPS\s*=\s*10/);
assert.match(js, /uploadToImgbb/);
assert.match(js, /JSON\.stringify\(def, null, 2\)/);
assert.match(js, /import \{ imgSrc \} from '\.\.\/ui\/img\.js'/);
assert.match(js, /populateSkillSelects/);
assert.match(js, /class="s-name"/, 'a melhoria de habilidade pode renomear a habilidade');
assert.match(js, /STAR_BUFFS/);
assert.match(js, /FX_TYPES/);
assert.match(js, /saveTranscendence/);
assert.match(js, /loadTranscendenceDefsFromDb/);
assert.match(js, /applyDefToForm/);
assert.doesNotMatch(js, /constLine|buildConstellation/, 'a constelação saiu do criador');
assert.doesNotMatch(js, /saveProfile|saveCharacter|saveSkin|uploadAll|addDoc|writeBatch/,
    'o criador só pode gravar em transcendencias');

const trans = read('pages/transcendencia.html');
assert.match(trans, /href="pages\/criador-transcendencia\.html"/);
assert.match(trans, /\.constellation/, 'a tela do jogador precisa do CSS da constelação');
assert.match(trans, /\.t-list-collapsed/, 'sem personagem escolhido, a lista ocupa a largura toda');

const transJs = read('js/pages/transcendencia.js');
assert.match(transJs, /selectedId = selectedId === id \? null : id/,
    'tocar de novo no personagem fecha a rota de Transcendência');

// O criador não fica mais no hub de Minha Conta: entra pela tela da Transcendência.
const conta = read('pages/conta.html');
assert.doesNotMatch(conta, /hub-criador-transcendencia/);
assert.match(js, /requireAdmin/);

const cloud = read('js/data/cloud.js');
assert.match(cloud, /export async function isAdmin/);

console.log('transcendence-creator: OK');
