// tools/checar-mundos.mjs — mostra o que falta em cada mundo (personagens e auxiliares).
// Rode na raiz do projeto:  node tools/checar-mundos.mjs
// Lê json/personagens.json e json/auxiliares.json (se o banco tiver mais coisa que o JSON, atualize o JSON antes).
// A filiação vem do campo "world" da ficha; a lista WORLD_CHARS do story-data.js só vale para fichas sem esse campo.
import fs from 'fs';
import { WORLDS, WORLD_CHARS, worldCharIds, worldOfChar, CHARS_PER_WORLD, AUX_PER_WORLD, STARTER_AUX, worldAuxIds } from '../js/data/story-data.js';

const read = (p) => JSON.parse(fs.readFileSync(new URL(p, import.meta.url), 'utf8'));
const chars = read('../json/personagens.json'), auxes = read('../json/auxiliares.json');
const norm = (v) => String(v || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
const rar = (c) => ({ comum: 'normal', raro: 'rare', epico: 'epic', lendario: 'legendary' }[norm(c.rarity)] || norm(c.rarity) || 'normal');
const ROLES = ['heroi', 'magico', 'selvagem', 'fofo', 'lutador', 'mecanico'];
const ELEMS = ['fogo', 'agua', 'planta', 'eletrico', 'vento', 'terra', 'trevas', 'luz', 'neutro'];
const META = { normal: 5, rare: 3, epic: 1, legendary: 1 };   // sugestão para 10 personagens
const byId = Object.fromEntries(chars.map(c => [c.id, c]));
const auxIds = new Set(auxes.map(a => a.id));
let totC = 0, totA = 0;

for (const w of WORLDS) {
    const ids = worldCharIds(w.id, chars), list = ids.map(i => byId[i]).filter(Boolean);
    const doCampo = list.filter(c => c.world === w.id).length, daLista = list.length - doCampo;
    const lost = (WORLD_CHARS[w.id] || []).filter(i => !byId[i]);                 // ids da lista reserva que não existem mais
    const aux = worldAuxIds(w), auxMissing = aux.filter(a => !auxIds.has(a));
    const r = { normal: 0, rare: 0, epic: 0, legendary: 0 };
    list.forEach(c => { r[rar(c)] = (r[rar(c)] || 0) + 1; });
    const roles = new Set(list.map(c => norm(c.role))), elems = new Set(list.flatMap(c => (c.types || []).map(norm)));
    totC += list.length; totA += aux.length;

    console.log(`\n${w.icon} ${w.name}`);
    console.log(`  personagens: ${list.length}/${CHARS_PER_WORLD}  (comum ${r.normal}/${META.normal}, raro ${r.rare}/${META.rare}, épico ${r.epic}/${META.epic}, lendário ${r.legendary}/${META.legendary})`);
    console.log(`     ${list.map(c => c.name).join(', ') || '—'}`);
    if (daLista) console.log(`     ℹ️ ${daLista} pela lista reserva (WORLD_CHARS), ${doCampo} pelo campo "world" da ficha. Use filiacao.html para gravar o campo.`);
    if (lost.length) console.log(`     ⚠️ ids da lista reserva que não existem em personagens.json: ${lost.join(', ')}`);
    console.log(`     funções que faltam: ${ROLES.filter(x => !roles.has(x)).join(', ') || 'nenhuma'}`);
    console.log(`     elementos que faltam: ${ELEMS.filter(x => !elems.has(x)).join(', ') || 'nenhum'}`);
    console.log(`  auxiliares: ${aux.length}/${AUX_PER_WORLD}  ${aux.join(', ') || '—'}  → faltam ${Math.max(0, AUX_PER_WORLD - aux.length)}`);
    if (auxMissing.length) console.log(`     ⚠️ ids que não existem em auxiliares.json: ${auxMissing.join(', ')}`);
}

const semMundo = chars.filter(c => !worldOfChar(c));
const invalidos = chars.filter(c => c.world && !WORLDS.some(w => w.id === c.world));
const used = new Set([...STARTER_AUX, ...WORLDS.flatMap(worldAuxIds)]);
const semAux = auxes.filter(a => !used.has(a.id));
console.log(`\nTOTAL: ${totC}/${CHARS_PER_WORLD * WORLDS.length} personagens, ${totA}/${AUX_PER_WORLD * WORLDS.length} auxiliares de mundo (+ ${STARTER_AUX.length} iniciais)`);
if (semMundo.length) console.log(`Personagens sem mundo: ${semMundo.map(c => `${c.name} (${c.id})`).join(', ')}`);
if (invalidos.length) console.log(`⚠️ Personagens com "world" que não existe em WORLDS: ${invalidos.map(c => `${c.name} ("${c.world}")`).join(', ')}`);
if (semAux.length) console.log(`Auxiliares sem origem (nem inicial nem drop): ${semAux.map(a => a.id).join(', ')}`);
