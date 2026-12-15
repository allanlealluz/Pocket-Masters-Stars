// node test/transcendence-creator.test.mjs
// A tela de cadastro deve existir, gerar código localmente e não escrever no Firestore.
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');

const html = read('pages/criador-transcendencia.html');
assert.match(html, /id="charId"/);
assert.match(html, /id="charSprite"/);
assert.match(html, /id="upgrades"/);
assert.match(html, /id="constellation"/);
assert.match(html, /id="constLine"/);
assert.match(html, /id="starList"/);
assert.match(html, /id="awImage"/);
assert.match(html, /js\/pages\/criador-transcendencia\.js/);

const js = read('js/pages/criador-transcendencia.js');
assert.match(js, /MAX_UPS\s*=\s*10/);
assert.match(js, /uploadToImgbb/);
assert.match(js, /JSON\.stringify\(def, null, 2\)/);
assert.match(js, /import \{ imgSrc \} from '\.\.\/ui\/img\.js'/);
assert.match(js, /populateSkillSelects/);
assert.match(js, /STAR_BUFFS/);
assert.match(js, /FX_TYPES/);
assert.match(js, /constLine/);
assert.doesNotMatch(js, /saveProfile|setDoc|addDoc|writeBatch|from '\.\.\/data\/db\.js'/);

const trans = read('pages/transcendencia.html');
assert.match(trans, /href="pages\/criador-transcendencia\.html"/);

const conta = read('pages/conta.html');
assert.match(conta, /id="hub-criador-transcendencia"/);
assert.match(conta, /isAdmin/);

const cloud = read('js/data/cloud.js');
assert.match(cloud, /export async function isAdmin/);

console.log('transcendence-creator: OK');
