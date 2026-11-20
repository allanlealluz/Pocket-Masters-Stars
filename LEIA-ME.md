# Pocket Masters OBJ

Versão com o motor orientado a objetos (`js/engine/`). Mesmo jogo, mesma UI, regras num lugar só.

## Rodar

Sirva a **raiz da pasta** por HTTP (módulos ES não abrem em `file://`):

    python -m http.server 8000      # ou a extensão Live Server do VS Code

Abra `http://localhost:8000` (o `index.html` é o menu) → "Batalha" ou "Logar".
Para o teste mais rápido, use "Batalha → Contra a IA"; depois teste a sala online com 2 abas.

## Estrutura

    index.html              menu inicial (Logar, Batalha, Criadores)
    pages/                  TODAS as outras telas (conta, batalha, historia, coliseu, boss-hunt,
                            loja, colecao, treinador, seletor, luta, criadores...)
    js/game/                game.js (rede + loop), state.js, view-state.js
    js/engine/              MOTOR puro (sem DOM nem rede)
        battle.js           Battle: comandos, tick, dano/cura, morte
        player.js           Player + Fighter
        modifiers.js        Modifier: buff, debuff, escudo, boneco, passivo de auxiliar...
        effects.js          registro de efeitos (mecânica nova = 1 entrada)
        mechanics.js        mecânicas de chefe (fase, pulso, aura, warmup, enrage...)
        skill.js            resolução de uma skill
        auxiliares.js       auxiliares
        drops.js            caixas e baterias
        ai.js               IA
        narrator.js         evento -> texto do log
        describe.js         textos automáticos do que cada skill/efeito faz
        arena.js            dinâmicas de arena e campeões do Coliseu
        rng.js types.js wild.js form.js
    js/core/                regras e progressão (balance, progression, save, chests, acquisition, trainer, ai-levels)
    js/data/                catálogo e infraestrutura (catalog, db, firebase, cloud, npcs, story-data, arena-bg)
    js/modes/               modos de jogo com persistência (story, events, seasonal, coliseu*, boss-hunt*)
    js/ui/                  desenho da tela (ui, stage, hud, skills, info, topbar...)
    CSS/  img/  json/       estilos, imagens e dados
    test/                   testes sem navegador (node test/<nome>.test.mjs)
    tools/                  scripts de manutenção (gerar NPCs, aplicar patches antigos)
    docs/                   MIGRACAO.md
    archive/                backups .bak e arquivos antigos que não são usados pelo jogo

### Obtenção de personagens

A ficha pode ter `obtencao: ['baul', 'evento', 'historia', 'coliseu', 'base']`.
Sem o campo, o personagem mantém o comportamento antigo (baú, evento e time inicial);
`historia` e `coliseu` só entram quando marcados. O criador mostra essa opção em
"Como pode ser obtido".

### Eventos sazonais

`pages/eventos.html` (ícone na topbar e botão 🎄 no menu inicial) lista os eventos ativos
pela data do aparelho e abre o detalhe com mapa, fases, chefes e baú próprios. O Natal
vive em `js/data/seasonal-events.js` e ocupa a janela `20/12` a `06/01`, atravessando o
Ano Novo. Fora da janela, `?preview=natal` abre apenas a vitrine (mapa, chefes e prêmios);
as fases e o baú ficam bloqueados até a data de abertura.

O progresso fica em `pocketStory.eventos.<id>` (sincroniza junto com a conta, sem nova
regra Firestore) e nunca toca os mundos do Capítulo 1/2. As fases reaproveitam o motor
do Modo História via `seasonalId`, com fundo, HP de chefe e recompensas próprios.

A dificuldade é média e progressiva: fases 1–2 tranquilas (IA fácil), 3–7 normais e 8–10
difíceis, com os dois chefes reforçados. Início acessível para quem está começando,
1º chefe já exige atenção e chefe final dá trabalho mesmo para um time forte. A força dos
inimigos usa uma escala própria (`enemyG`), separada das recompensas, que continuam em `1..10`.
Os personagens exclusivos são cadastrados no próprio Criador: marque **Evento** e escolha
o evento em **Evento específico**. A ficha sai com `obtencao: ['evento']` e `eventId`,
então não aparece em baú normal, time inicial, História nem Coliseu. O baú e os prêmios
de chefe leem esse pool dinamicamente — não existe lista de personagens embutida no
evento, e o banco continua sendo a fonte principal do catálogo (o JSON local só entra
se o banco falhar por completo).

Toda a economia do evento usa **Cristal Dimensional** (`💎`, `dimensionalCrystals` no
perfil): fases, chefes, repetidos e o Baú de Presentes. Moedas e poeira estelar não são
gastas nem ganhas no evento; o saldo sincroniza junto com a conta, sem nova regra Firestore.

O fundo do Natal fica em `img/eventos/natal-bg.svg` (`960x540`,
`preserveAspectRatio="xMidYMax slice"`), registrado como `evento-natal` em
`js/data/arena-bg.js`.

### Convenção das páginas

As páginas em `pages/` usam `<base href="../">`, então dentro delas caminhos como
`CSS/meta.css`, `img/...`, `json/...` e `js/...` são relativos à **raiz**.
Links entre telas usam `pages/nome.html`. A navegação feita por JS
(`location.href`) também aponta para `pages/nome.html`; apenas o menu inicial é `index.html`.

## Testes (sem navegador)

    npm test           # motor: 20 testes + simulação de 300 partidas IA x IA (usa seu json/ se existir)
    npm run test:ui    # liga game.js + UI num DOM simulado e joga contra a IA (baixa o jsdom)

Se o PowerShell bloquear o `npm`, rode direto:

    node test/engine.test.mjs
    node test/boss-hunt.test.mjs
    node test/coliseu.test.mjs
    node test/wild.test.mjs
    node test/view-state.test.mjs
    node test/arena-bg.test.mjs

## Dados

`js/data/catalog.js` é a fonte única. O BANCO manda (2 tentativas, 8s cada); o JSON só entra se o
banco falhar por completo (ou vier vazio), e o seletor avisa na tela quando isso acontece.

## Não existem mais (não copie)

combat.js combat-status.js combat-drops.js combat-summon.js auxiliares.js network.js ai-brain.js ai-mode.js
