# Pocket Masters OBJ

Versão com o motor orientado a objetos (`js/engine/`). Mesmo jogo, mesma UI, regras num lugar só.

## 1. Completar a pasta
Esta pasta traz **todo o JavaScript** e o `luta.html`. Faltam os arquivos que não mudaram.
Copie da pasta antiga para esta (mesmos nomes):

    CSS/   img/   json/   index.html   criador.html

(O `seletor.html` e o `CSS/info.css` são NOVOS nesta versão: não sobrescreva. Ao copiar a pasta CSS antiga, mantenha o `info.css`.)

Ou rode (precisa do Node): `node setup.mjs ../caminho-da-pasta-antiga`

## 2. Rodar
Sirva a pasta por HTTP (módulos ES não abrem em `file://`):

    python -m http.server 8000      # ou a extensão Live Server do VS Code

Abra `http://localhost:8000` -> "Contra a IA" para o teste mais rápido; depois teste a sala online com 2 abas.

## 3. Testes (sem navegador)
    npm test           # motor: 20 testes + simulação de 300 partidas IA x IA (usa seu json/ se existir)
    npm run test:ui    # liga game.js + UI num DOM simulado e joga contra a IA (baixa o jsdom)

## Novidades desta versão
- **ℹ️ Informações do personagem**: no seletor (botão em cada carta) e na batalha (botão ao lado do nome; toque nos reservas do inimigo; clique direito nos seus reservas). Mostra stats, tipos (forte/fraco contra) e o que cada habilidade faz, escrito automaticamente a partir da ficha.
- **Avisos de combate**: banner com o nome da skill e "🌪️ GOLPE EM ÁREA", etiquetas sobre o lutador ("⚔️ POSE DE CONTRA-ATAQUE", "⚔️ CONTRA-ATACOU!", "💥 CRÍTICO!", "🔥 EFETIVO", "💨 ESQUIVOU!"...), selos fixos de status embaixo do nome e aura laranja na pose de contra-ataque.
- **Dados**: `js/data.js` é a fonte única. O BANCO manda (2 tentativas, 8s cada); o JSON só entra se o banco falhar por completo (ou vier vazio), e o seletor avisa na tela quando isso acontece. O modo IA agora usa o mesmo catálogo, e no online o host troca os dois times pelos dados do catálogo (pelo id), para os dois lados lutarem com os mesmos números.

## Estrutura
    luta.html                 usa js/game.js
    js/game.js                rede (PeerJS), loop do host, comandos
    js/data.js                fonte única de dados (banco primeiro, JSON só se falhar)
    js/ui-info.js ui-cues.js  tela de informações / avisos de combate
    js/view-state.js          snapshot do motor -> formato que a UI lê
    js/engine/                MOTOR (sem DOM nem rede)
        battle.js             Battle: comandos, tick, dano/cura, morte
        player.js             Player + Fighter
        modifiers.js          Modifier: buff, debuff, escudo, boneco, passivo de auxiliar...
        effects.js            registro de efeitos (mecânica nova = 1 entrada)
        skill.js              resolução de uma skill
        aux.js                auxiliares
        drops.js              caixas e baterias
        ai.js                 IA
        narrator.js           evento -> texto do log
        describe.js           textos automáticos do que cada skill/efeito faz
        rng.js types.js
    js/ui*.js  state.js       UI (praticamente iguais; ver MIGRACAO.md)
    js/db.js balance.js       iguais aos antigos

## Não existem mais (não copie)
combat.js combat-status.js combat-drops.js combat-summon.js auxiliares.js network.js ai-brain.js ai-mode.js
