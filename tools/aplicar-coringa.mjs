// node tools/aplicar-coringa.mjs   (rode na RAIZ do projeto)
// Aplica a skill CORINGA nos arquivos que já existem: battle.js, ai.js, describe.js, narrator.js,
// ui-skills.js, ui-info.js, ui-energy.js, colecao.html e package.json.
// (O criador.html NÃO entra aqui: copie o criador.html inteiro, ele já vem pronto.)
//   - Se algum trecho não for encontrado (ou aparecer mais de uma vez), NADA é gravado.
//   - Antes de gravar, cada arquivo ganha uma cópia "<arquivo>.bak-coringa".
//   - Pode rodar de novo: o que já foi aplicado é ignorado.
// Os arquivos NOVOS (js/engine/wild.js, js/wild-style.js, test/wild.test.mjs) você copia à mão.
import { readFileSync, writeFileSync, copyFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const self = readFileSync(fileURLToPath(import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const data = self.slice(self.indexOf('/*DATA\n') + 7, self.lastIndexOf('\nDATA*/'));

// ---- lê os trechos (formato no fim deste arquivo) ----
const patches = [];
let file = null, cur = null, mode = null;
for (const line of data.split('\n')) {
    if (line.startsWith('@@FILE ')) file = line.slice(7).trim();
    else if (line === '@@FIND') { cur = { file, find: [], rep: [] }; mode = 'find'; }
    else if (line === '@@REPLACE') mode = 'rep';
    else if (line === '@@END') { patches.push({ file: cur.file, find: cur.find.join('\n'), rep: cur.rep.join('\n') }); mode = null; }
    else if (mode) cur[mode].push(line);
}

// ---- confere tudo antes de gravar ----
const erros = [], pronto = new Map();
for (const f of [...new Set(patches.map(p => p.file))]) {
    if (!existsSync(f)) { erros.push(`${f}: arquivo não encontrado (rode na raiz do projeto)`); continue; }
    const raw = readFileSync(f, 'utf8');
    const crlf = raw.includes('\r\n');
    let t = raw.replace(/\r\n/g, '\n'), mudou = 0, jaTinha = 0;
    for (const p of patches.filter(x => x.file === f)) {
        const resumo = p.find.split('\n')[0].trim().slice(0, 70);
        if (t.includes(p.rep)) { jaTinha++; continue; }                       // já aplicado
        const n = t.split(p.find).length - 1;
        if (n !== 1) { erros.push(`${f}: ${n === 0 ? 'trecho não encontrado' : `trecho repetido ${n}x`}: "${resumo}"`); continue; }
        t = t.replace(p.find, () => p.rep);
        mudou++;
    }
    pronto.set(f, { texto: crlf ? t.replace(/\n/g, '\r\n') : t, mudou, jaTinha });
}
for (const f of ['js/engine/wild.js', 'js/wild-style.js']) if (!existsSync(f)) erros.push(`${f}: copie este arquivo novo para o projeto antes`);

if (erros.length) {
    console.error('NADA foi alterado. Problemas:\n' + erros.map(e => '  - ' + e).join('\n'));
    process.exit(1);
}

// ---- grava ----
for (const [f, r] of pronto) {
    if (!r.mudou) { console.log(`= ${f}: já estava aplicado`); continue; }
    copyFileSync(f, f + '.bak-coringa');
    writeFileSync(f, r.texto);
    console.log(`✓ ${f}: ${r.mudou} alteração(ões)${r.jaTinha ? ` (+${r.jaTinha} já existiam)` : ''}`);
}
console.log('\nPronto. Rode:  npm test');

/*DATA
@@FILE js/engine/battle.js
@@FIND
import { syncMechanics } from './mechanics.js';
@@REPLACE
import { syncMechanics } from './mechanics.js';
import { drawWild } from './wild.js';
@@END
@@FIND
const P = this.player(side), f = P.fighter, skill = f.skills[idx];
        if (this.winner || !skill || !f.alive || P.has('stunned') || P.has('counterStance') || P.cast || P.energy < skill.cost) return false;
        P.energy -= skill.cost;
@@REPLACE
const P = this.player(side), f = P.fighter, own = f.skills[idx];
        if (this.winner || !own || !f.alive || P.has('stunned') || P.has('counterStance') || P.cast || P.energy < own.cost) return false;
        // Skill CORINGA: paga o custo dela e usa uma skill sorteada (engine/wild.js). Sem nada para sortear = não gasta nada.
        let skill = own, via = {};
        if (own.wild) {
            const d = drawWild(this, P, own);
            if (!d) return false;
            skill = d.skill;
            via = { wild: own.name, from: d.from };
        }
        P.energy -= own.cost;
@@END
@@FIND
stype: skill.type });
@@REPLACE
stype: skill.type, ...via });
@@END
@@FILE js/engine/narrator.js
@@FIND
(e) => [e.aoe ?
@@REPLACE
(e) => e.wild ? [`🎲 ${e.name} usou ${e.wild} e saiu ${e.skill} (de ${e.from})!`, C.buff] : [e.aoe ?
@@END
@@FIND
].filter(Boolean).join(
@@REPLACE
, e.wild ? '🎲 MAGIA CAÓTICA · de ' + e.from : ''].filter(Boolean).join(
@@END
@@FILE js/engine/describe.js
@@FIND
import { TYPE_ADVANTAGE } from './types.js';
@@REPLACE
import { TYPE_ADVANTAGE } from './types.js';
import { wildCap } from './wild.js';
@@END
@@FIND
const lines = [];
@@REPLACE
const lines = [];
    if (s.wild) {
        const de = s.wild.from === 'allies' ? 'dos seus aliados' : s.wild.from === 'foes' ? 'dos inimigos' : 'de qualquer lutador da batalha (seus e dos inimigos)';
        lines.push(`🎲 MAGIA CAÓTICA: gasta ${s.cost} de energia e usa uma skill ${s.wild.order === 'cycle' ? 'em sequência fixa' : 'sorteada'} ${de}, de custo até ${wildCap(s)} (pode sair uma mais barata)`);
        lines.push('A skill usada aproveita o SEU ATK, crítico e buffs. Skills roxas, de cargas e outras coringas não entram no sorteio');
    }
@@END
@@FIND
const b = [];
@@REPLACE
if (s.wild) return ['🎲 Coringa'];
    const b = [];
@@END
@@FILE js/engine/ai.js
@@FIND
import { evaChance, critChance } from '../balance.js';
@@REPLACE
import { evaChance, critChance } from '../balance.js';
import { wildPool } from './wild.js';
@@END
@@FIND
skillValue(s, S) {
@@REPLACE
skillValue(s, S) {
        if (s.wild) return this.wildValue(s, S);
@@END
@@FIND
// Quantos ataques meus cabem
@@REPLACE
// Skill coringa: vale a média do que ela pode sortear (ou a próxima da fila, se a ordem for fixa).
    wildValue(s, S) {
        const pool = wildPool(this.b, S.P, s);
        if (!pool.length) return 0;
        const vals = pool.map(x => this.skillValue(x.skill, S));
        return s.wild.order === 'cycle' ? vals[(s.wildIdx || 0) % vals.length] : vals.reduce((a, x) => a + x, 0) / vals.length;
    }

    // Quantos ataques meus cabem
@@END
@@FILE js/ui-skills.js
@@FIND
export function skillsGrid(p, c, key) {
@@REPLACE
import { ph } from './ui-util.js';
import { wildCap } from './engine/wild.js';
import './wild-style.js';

export function skillsGrid(p, c, key) {
@@END
@@FIND
s.channel && 'chan',
@@REPLACE
s.channel && 'chan', s.wild && 'wild',
@@END
@@FIND
} else if (s.channel) {
@@REPLACE
} else if (s.wild) {
            extra += `<div class="s-note">🎲 MAGIA CAÓTICA</div>`;
        } else if (s.channel) {
@@END
@@FIND
style="--fill:${fill}%"
@@REPLACE
${s.wild ? `title="Coringa: usa uma skill sorteada de custo até ${wildCap(s)}"` : ''} style="--fill:${fill}%;${s.wild ? ph(2200) : ''}"
@@END
@@FILE js/ui-info.js
@@FIND
import { imgSrc } from './img.js';
@@REPLACE
import { imgSrc } from './img.js';
import './wild-style.js';
@@END
@@FIND
<div class="inf-skill" data-type=
@@REPLACE
<div class="inf-skill${s.wild ? ' wild' : ''}" data-type=
@@END
@@FILE js/ui-energy.js
@@FIND
import { ph } from './ui-util.js';
@@REPLACE
import { ph } from './ui-util.js';
import './wild-style.js';
@@END
@@FIND
${s.channel ? 'chan' : ''}" style="left:${cost(s)}%">
@@REPLACE
${s.channel ? 'chan' : ''} ${s.wild ? 'wild' : ''}" style="left:${cost(s)}%">
@@END
@@FILE colecao.html
@@FIND
import { showCharInfo } from './js/ui-info.js';
@@REPLACE
import { showCharInfo } from './js/ui-info.js';
    import { wildCap } from './js/engine/wild.js';
@@END
@@FIND
· ${s.cost} de energia</div>
@@REPLACE
· ${s.cost} de energia${s.wild ? ` · 🎲 coringa (sorteia até ${wildCap(s)})` : ''}</div>
@@END
@@FILE package.json
@@FIND
node test/engine.test.mjs && node test/view-state.test.mjs
@@REPLACE
node test/engine.test.mjs && node test/view-state.test.mjs && node test/wild.test.mjs
@@END
DATA*/
