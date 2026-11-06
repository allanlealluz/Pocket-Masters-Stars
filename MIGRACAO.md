# Migração para o motor novo (Fase 2 + 3)

## O que entra
```
js/engine/   modifiers.js effects.js player.js aux.js skill.js drops.js battle.js ai.js narrator.js rng.js types.js
js/game.js         (rede + loop do host + comandos)  -> substitui network.js
js/view-state.js   (snapshot -> state que a UI já lê)
test/              engine.test.mjs  view-state.test.mjs   (rode: node test/engine.test.mjs)
```

## O que sai (depois de testar)
`combat.js combat-status.js combat-drops.js combat-summon.js auxiliares.js network.js ai-brain.js ai-mode.js`

## Edições nos arquivos que ficam

**luta.html** — troque o bloco `<script type="module">` por:
```js
import { myLocalTeam } from './js/state.js';
import { initNet, startAIMatch } from './js/game.js';
window.initNet = initNet;
if (sessionStorage.getItem('pocketMode') === 'ia') startAIMatch();
document.getElementById('team-preview').innerHTML = myLocalTeam.map(c =>
    `<img src="${c.image || 'https://via.placeholder.com/45'}" style="width:45px; height:45px; border-radius:50%; border:2px solid #aaa;">`
).join('');
```

**js/state.js** — pode apagar `TYPE_ADVANTAGE`, `freshStatus`, `guardDmg`, `resetPlayerEffects`, `newPlayer`. Fica:
```js
export let myLocalTeam = [];  // (mantenha os dois try/catch do sessionStorage e o redirect como estão)
export let myLocalAux = null;
export let state = { running: false, logs: [], boxes: [], p1: null, p2: null };
export let ctx = { myRole: null, peer: null, conn: null };
```

**js/ui.js** — em `showGameOver`: apague `import { sendSync }`, a linha `state.winner = winnerKey;` e a chamada `sendSync();`.

**js/ui-hud.js** — apague o `import { auxAtkDelta }` e troque `const d = auxAtkDelta(p, foe);` por `const d = 0;` (os passivos de auxiliar já entram em `p.buffs`).

**js/ui-skills.js** — na skill roxa, troque a linha do `prog` por `const prog = ch.prog;`

**js/ui-energy.js** — troque `const chFx = ch` por `const chFx = ch && ch.target > ch.from`

## Decisões que mudam o jogo (confira se concorda)
1. **Maldição**: o código antigo fazia `duração × 10000` (3 → 30s); o motor novo usa `× 1000` (3 → 3s), como todo o resto. Parece bug antigo. Se for intencional, mude `curse` em `effects.js`.
2. **Buff sem `duration`**: antes durava "até o próximo ataque"; agora dura 5s. Nenhum dado seu usa isso hoje.
3. **Skill roxa**: a conjuração tem barra própria; a energia segue regenerando normal enquanto conjura (antes a própria barra enchia mais rápido). Tempo de conjuração igual: `custo / (6 × channelMult)`.
4. **Crítico**: segue 1,5× (como o combate antigo). O `balance.js` diz 2,0 mas nunca foi usado; troque `CRIT_MULT` em `skill.js` se quiser.
5. **Efeito contra o inimigo numa skill que o derrota** (ex.: stun) não passa para quem entra no lugar. Antes passava ou era apagado, dependendo da ordem.
6. **`atkBonus` de auxiliar** só vale se os buffs não estavam bloqueados *na hora de ativar* (antes era recalculado ao vivo).
7. Reflexo/contra-ataque/recuo são aplicados juntos no fim da skill; se a skill já matou o último inimigo, o atacante não leva o retorno.
