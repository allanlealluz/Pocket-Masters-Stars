// tools/aplicar-coliseu.mjs — aplica as pequenas edições do Modo Coliseu nos arquivos que já existem.
//   node tools/aplicar-coliseu.mjs            (rode na raiz do projeto)
//   node tools/aplicar-coliseu.mjs --dir caminho/da/pasta
//
// Seguro de rodar mais de uma vez: edição já aplicada é pulada. Cada arquivo é tudo-ou-nada
// (se uma âncora não for encontrada, o arquivo NÃO é alterado e o script mostra o que colar à mão).
// Antes de gravar, guarda uma cópia em <arquivo>.bak-coliseu (só na primeira vez).
import fs from 'node:fs';
import path from 'node:path';

const root = process.argv.includes('--dir') ? process.argv[process.argv.indexOf('--dir') + 1] : process.cwd();
const T = '`';   // crase, para escrever os trechos de template string sem escapar

// find  = trecho EXATO que existe hoje (tem que aparecer 1 vez)
// repl  = como fica depois
const PATCHES = [
    { file: 'js/engine/battle.js', edits: [
        { find: `import { spawnDrop, rollDrops, claimDrop, tickDrops } from './drops.js';`,
          repl: `import { spawnDrop, rollDrops, claimDrop, tickDrops } from './drops.js';\nimport { Arena } from './arena.js';` },
        { find: `constructor(teamA, teamB, { seed = 1, auxA = null, auxB = null } = {}) {`,
          repl: `constructor(teamA, teamB, { seed = 1, auxA = null, auxB = null, arena = null } = {}) {` },
        { find: `this.emit('start');`,
          repl: `this.arena = arena ? new Arena(this, arena) : null;     // Modo Coliseu: dinâmica da arena + campeão\n        this.emit('start');` },
        { find: `const add = Math.max(0, Math.min(f.maxHp - f.hp, v));`,
          repl: `const add = Math.max(0, Math.min(f.maxHp - f.hp, Math.floor(v * (this.arena?.healMult ?? 1))));` },
        { find: `tickDrops(this, dt);`,
          repl: `this.arena?.tick(dt);\n        tickDrops(this, dt);` },
        { find: `logs: this.logs, cues: this.cues`,
          repl: `logs: this.logs, cues: this.cues, arena: this.arena ? this.arena.snapshot() : null` }
    ] },
    { file: 'js/engine/skill.js', edits: [
        { find: `(crit ? CRIT_MULT : 1)`, repl: `(crit ? (b.arena?.critMult ?? CRIT_MULT) : 1)` }
    ] },
    { file: 'js/engine/drops.js', edits: [
        { find: `if (crit || b.rng.chance(BOX_CHANCE)) spawnDrop(b, side, 'box');`,
          repl: `if (crit || b.rng.chance(b.arena?.boxChance ?? BOX_CHANCE)) spawnDrop(b, side, 'box');` }
    ] },
    { file: 'js/engine/narrator.js', edits: [
        { find: `const T = {`, repl: `const T = {\n    arena:       (e) => (e.text ? [e.text, C.buff] : null),` },
        { find: `switch (e.type) {`, repl: `switch (e.type) {\n        case 'arena':       return e.tag ? [tag(e.side, e.tag, e.tone || 'info')] : [];` }
    ] },
    { file: 'js/view-state.js', edits: [
        { find: `running: !snap.winner,`, repl: `running: !snap.winner,\n        arena: snap.arena || null,` }
    ] },
    { file: 'js/ui.js', edits: [
        { find: `import { renderCues } from './ui-cues.js';`, repl: `import { renderCues } from './ui-cues.js';\nimport { renderArena } from './ui-arena.js';` },
        { find: `renderCues(me);`, repl: `renderCues(me);\n    renderArena();` }
    ] },
    { file: 'js/state.js', edits: [
        { find: `if (!myLocalTeam || myLocalTeam.length !== 3) {`,
          repl: `const _minTeam = sessionStorage.getItem('pocketMode') === 'coliseu' ? 1 : 3;   // Coliseu aceita de 1 a 3 lutadores\nif (!myLocalTeam || myLocalTeam.length < _minTeam || myLocalTeam.length > 3) {` }
    ] },
    { file: 'js/game.js', edits: [
        { find: `import { AI_LEVELS, clampLevel, getAILevel, rarityAllowed } from './ai-levels.js';`,
          repl: `import { AI_LEVELS, clampLevel, getAILevel, rarityAllowed } from './ai-levels.js';\nimport { isColiseu, buildColiseuMatch } from './coliseu-run.js';` },
        { find: `let teamA, auxA, teamB, auxB, lvl;`, repl: `let teamA, auxA, teamB, auxB, lvl, arena = null;` },
        { find: `if (story) {`,
          repl: `if (isColiseu() && !story) {
            // MODO COLISEU: rival de nível/raridade parecidos + dinâmica de arena (ou campeão a cada 5 lutas)
            const m = await buildColiseuMatch({ team: myLocalTeam, catalog: c.list, seed });
            teamA = m.teamA; teamB = m.teamB; arena = m.arena;
            auxA = myLocalAux && ownsAux(myLocalAux.id) ? resolveAux(myLocalAux, a.list) : null;   // só auxiliares que você ganhou
            auxB = null;
            lvl = AI_LEVELS[m.aiLevel];
            document.title = m.title;
        } else if (story) {` },
        { find: `battle = new Battle(teamA, teamB, { seed, auxA, auxB });`, repl: `battle = new Battle(teamA, teamB, { seed, auxA, auxB, arena });` },
        { find: `location.href = story ? 'historia.html' : 'index.html';`,
          repl: `location.href = isColiseu() ? 'coliseu.html' : story ? 'historia.html' : 'index.html';` }
    ] },
    { file: 'luta.html', edits: [
        { find: `<link rel="stylesheet" href="CSS/info.css">`, repl: `<link rel="stylesheet" href="CSS/info.css">\n    <link rel="stylesheet" href="CSS/coliseu.css">` },
        { find: `import './js/story-hook.js';`, repl: `import './js/story-hook.js';\n        import './js/coliseu-hook.js';   // Modo Coliseu: recompensas e botões do fim da luta` },
        { find: `if (sessionStorage.getItem('pocketMode') === 'ia') startAIMatch();`,
          repl: `if (['ia', 'coliseu'].includes(sessionStorage.getItem('pocketMode'))) startAIMatch();` }
    ] },
    { file: 'seletor.html', edits: [
        { find: `const VS_IA = MODO === 'ia' || !!STORY;`,
          repl: `const VS_IA = MODO === 'ia' || !!STORY;\n        const COLISEU = MODO === 'coliseu';          // Modo Coliseu: 1 a 3 lutadores, só os que você tem\n        const OWNED = !!STORY || COLISEU;` },
        { find: `if (MODO === 'historia') await (await import('./js/cloud.js')).requireLogin();`,
          repl: `if (MODO === 'historia' || MODO === 'coliseu') await (await import('./js/cloud.js')).requireLogin();` },
        { find: `if (MODO === 'historia' && (!STORY || !getProfile().baseDone)) location.replace('historia.html');`,
          repl: `if (MODO === 'historia' && (!STORY || !getProfile().baseDone)) location.replace('historia.html');\n        if (MODO === 'coliseu' && !getProfile().baseDone) location.replace('historia.html');` },
        { find: `allCharacters = STORY ? doJogador(r.list) : r.list;`, repl: `allCharacters = OWNED ? doJogador(r.list) : r.list;` },
        { find: `\${STORY ? ${T}<div class="role"`, repl: `\${OWNED ? ${T}<div class="role"` },
        { find: `const meus = STORY ? new Set(ownedAuxIds()) : null;`, repl: `const meus = OWNED ? new Set(ownedAuxIds()) : null;` },
        { find: `const bloqueado = STORY && !meus.has(aux.id);`, repl: `const bloqueado = OWNED && !meus.has(aux.id);` },
        { find: `document.getElementById('btn-enviar').style.display = (myTeam.length === 3) ? 'block' : 'none';`,
          repl: `document.getElementById('btn-enviar').style.display = (COLISEU ? myTeam.length >= 1 : myTeam.length === 3) ? 'block' : 'none';` },
        { find: `if (myTeam.length !== 3) return;`, repl: `if (COLISEU ? myTeam.length < 1 : myTeam.length !== 3) return;` },
        { find: `sessionStorage.setItem('pocketMode', VS_IA ? 'ia' : 'pvp');`,
          repl: `sessionStorage.setItem('pocketMode', COLISEU ? 'coliseu' : VS_IA ? 'ia' : 'pvp');` },
        { find: `carregarPersonagens();`,
          repl: `if (COLISEU) {
            const { getRun } = await import('./js/coliseu-run.js');
            const { isChampionFight } = await import('./js/coliseu.js');
            const run = getRun(), box = document.getElementById('ai-level');
            document.getElementById('titulo').textContent = '🏟️ Coliseu — monte seu time';
            box.style.cssText = 'display:flex; flex-direction:column; align-items:center; margin-bottom:18px;';
            box.innerHTML = ${T}<span style="color:#ccc;font-weight:bold">Luta \${run.fight}\${isChampionFight(run.fight) ? ' · 👑 CAMPEÃO DA ARENA' : ''} · de 1 a 3 lutadores (menos lutadores = rival menor)</span>
                <a href="coliseu.html" style="color:#8b8b99;font-size:.85rem">← Voltar ao Coliseu</a>${T};
        }
        carregarPersonagens();` }
    ] },
    { file: 'js/meta-ui.js', edits: [
        { find: `<a class="tab" href="#" data-logout`, repl: `\${tab('coliseu.html', '🏟️ Coliseu', 'coliseu')}\n        <a class="tab" href="#" data-logout` }
    ] },
    { file: 'index.html', edits: [
        { find: `<button class="menu-btn btn-play" onclick="window.location.href='seletor.html'">`,
          repl: `<button class="menu-btn" style="background:#c0392b;color:#fff;box-shadow:0 0 15px rgba(192,57,43,.4)" onclick="window.location.href='coliseu.html'">\n            🏟️ Coliseu\n        </button>\n\n        <button class="menu-btn btn-play" onclick="window.location.href='seletor.html'">` }
    ] },
    { file: 'package.json', edits: [
        { find: `"test": "node test/engine.test.mjs && node test/view-state.test.mjs"`,
          repl: `"test": "node test/engine.test.mjs && node test/view-state.test.mjs && node test/coliseu.test.mjs"` }
    ] }
];

// ---- execução ----
let falhas = 0, alterados = 0;
for (const { file, edits } of PATCHES) {
    const p = path.join(root, file);
    if (!fs.existsSync(p)) { console.error(`✗ ${file}: arquivo não encontrado em ${root}`); falhas++; continue; }
    const original = fs.readFileSync(p, 'utf8');
    const crlf = original.includes('\r\n');
    const nl = (s) => (crlf ? s.replace(/\n/g, '\r\n') : s);
    let txt = original, feitas = 0, puladas = 0, erros = [];
    for (const { find, repl } of edits) {
        const f = nl(find), r = nl(repl);
        if (txt.includes(r)) { puladas++; continue; }                          // já aplicada
        const n = txt.split(f).length - 1;
        if (n !== 1) { erros.push({ find, n, repl }); continue; }
        txt = txt.replace(f, () => r);
        feitas++;
    }
    if (erros.length) {
        falhas++;
        console.error(`✗ ${file}: NÃO alterado. ${erros.length} trecho(s) com problema:`);
        for (const e of erros) console.error(`    ${e.n === 0 ? 'não achei' : `achei ${e.n} vezes`}:  ${e.find.split('\n')[0].slice(0, 110)}\n    deveria virar:\n${e.repl.split('\n').map(l => '      | ' + l).join('\n')}`);
        continue;
    }
    if (!feitas) { console.log(`= ${file}: já estava aplicado`); continue; }
    if (!fs.existsSync(p + '.bak-coliseu')) fs.writeFileSync(p + '.bak-coliseu', original);
    fs.writeFileSync(p, txt);
    alterados++;
    console.log(`✓ ${file}: ${feitas} edição(ões)${puladas ? `, ${puladas} já existiam` : ''}`);
}
console.log(`\n${alterados} arquivo(s) alterado(s), ${falhas} com problema.`);
process.exit(falhas ? 1 : 0);
