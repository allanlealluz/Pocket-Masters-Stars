// node test/arena-bg.test.mjs — fundos de arena: registro, precedência (área > mundo > padrão) e transporte no snapshot.
import assert from 'node:assert/strict';
import { Battle } from '../js/engine/battle.js';
import { toLegacyState } from '../js/game/view-state.js';
import { ARENA_BGS, resolveArenaBg, stageBgId, bgCssVars } from '../js/data/arena-bg.js';
import { WORLDS, buildStages } from '../js/data/story-data.js';

// 1) todo mundo do Modo História tem um fundo definido (hoje: 1 por mundo)
for (const w of WORLDS) assert.ok(ARENA_BGS[`world-${w.id}`], `mundo sem fundo: ${w.id}`);

// 2) fases resolvem para a ÁREA automática (img da área -> fallback genérico do mundo)
const az = WORLDS.find(w => w.id === 'azaroth');
const stages = buildStages(az);
assert.equal(stages[0].bg, null);
const id0 = stageBgId(az, stages[0]);
assert.ok(id0.startsWith('area-azaroth-'), `esperava área automática, veio: ${id0}`);
assert.equal(stageBgId(az, null), 'world-azaroth'); // sem fase = fundo do mundo

// 3) área explícita vence o mundo (para quando cada arco tiver o seu fundo)
stages[5].bg = 'area-azaroth-acampamentos';
assert.equal(stageBgId(az, stages[5]), 'area-azaroth-acampamentos');
stages[5].bg = null;
assert.equal(stageBgId({ id: 'x', bg: 'custom' }, stages[5]), 'custom');

// 4) convenção de arquivos: busca a imagem da área e cai no genérico do mundo
const vars = bgCssVars('area-azaroth-estradas-de-azaroth');
assert.ok(vars['--arena-img'].includes('img/fundos/azaroth-estradas-de-azaroth.jpg'), 'deveria tentar a imagem da área');
assert.ok(vars['--arena-img'].includes('img/fundos/azaroth-generic.jpg'), 'deveria ter fallback para o genérico');
assert.ok(vars['--arena-img'].indexOf('estradas-de-azaroth') < vars['--arena-img'].indexOf('generic'), 'área deve vir antes do genérico');
// cada camada precisa levar o PRÓPRIO tamanho/posição; senão a 1ª imagem aparece no tamanho
// natural ancorada no topo (era o "zoom no topo" que aparecia no palco)
const imgVar = vars['--arena-img'];
assert.equal((imgVar.match(/center 72% \/ cover no-repeat/g) || []).length, 4, 'cena: cada candidata com size/pos próprios');
assert.equal(vars['--arena-img-fill'], undefined, 'sem letreiro desfocado no enquadramento escolhido');
assert.equal(bgCssVars('default')['--arena-img'], 'url("img/fundos/arena_bg.png") center bottom / cover no-repeat');
// com base (document.baseURI), as urls viram absolutas — dentro de variável CSS o url() seria
// resolvido contra CSS/arena.css (dava 404 em CSS/img/...)
const absVars = bgCssVars('area-azaroth-estradas-de-azaroth', 'https://exemplo.com/jogo/luta.html');
assert.ok(absVars['--arena-img'].includes('https://exemplo.com/jogo/img/fundos/azaroth-generic.jpg'), 'imagem deveria virar URL absoluta pela base');
assert.ok(!absVars['--arena-img'].includes('url("img/'), 'não deveria sobrar caminho relativo');
assert.equal(bgCssVars('coliseu')['--arena-img'], 'none');
const defArea = resolveArenaBg('area-azaroth-estradas-de-azaroth');
const defWorld = resolveArenaBg('world-azaroth');
assert.equal(defArea.sky, defWorld.sky, 'área sem cadastro herda a paleta do mundo');

// 5) id desconhecido ou ausente cai no fundo padrão
assert.equal(resolveArenaBg('nao-existe').name, ARENA_BGS.default.name);
assert.equal(resolveArenaBg(null).name, ARENA_BGS.default.name);
assert.equal(stageBgId(null, null), null);

// 6) o id viaja no snapshot e chega na UI (state.bg)
const S = (name) => ({ name, cost: 10, type: 'dmg', mult: 1, hits: 1, critBonus: 0, critMult: 1, effects: [] });
const F = (name) => ({ id: name, name, rarity: 'normal', level: 1, role: 'X', types: ['Y'], image: '', hp: 50, maxHp: 50, atk: 10, crit: 0, eva: 0, skills: [S('hit')] });
const b = new Battle([F('A')], [F('B')], { bg: 'world-midgard' });
assert.equal(b.snapshot().bg, 'world-midgard');
const st = toLegacyState(JSON.parse(JSON.stringify(b.snapshot())), { a: { team: [F('A')] }, b: { team: [F('B')] } });
assert.equal(st.bg, 'world-midgard');

// 7) sem bg informado, o snapshot mantém null (a UI usa o padrão)
assert.equal(new Battle([F('A')], [F('B')]).snapshot().bg, null);

console.log(`arena-bg ok: ${Object.keys(ARENA_BGS).length} fundos base, ${WORLDS.length} mundos cobertos, convenção img/fundos/<mundo>-<area> -> <mundo>-generic`);
