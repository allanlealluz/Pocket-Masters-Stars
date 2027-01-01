<div align="center">

<img src="img/logo_pocket_masters_sem_fundo.png" alt="Pocket Masters Stars" width="380">

# Pocket Masters Stars

**RPG tático por turnos no navegador — motor próprio em JavaScript, 100% no cliente.**

[![CI](https://github.com/allanlealluz/Pocket-Masters-Stars/actions/workflows/ci.yml/badge.svg)](https://github.com/allanlealluz/Pocket-Masters-Stars/actions/workflows/ci.yml)
![JavaScript](https://img.shields.io/badge/JavaScript-ES%20Modules-f7df1e?logo=javascript&logoColor=black)
![Sem build](https://img.shields.io/badge/build-nenhum-success)
![Cloudflare Workers](https://img.shields.io/badge/deploy-Cloudflare%20Workers-f38020?logo=cloudflare&logoColor=white)

</div>

---

## O projeto

Pocket Masters Stars é um jogo de batalhas em equipe por turnos, jogável direto no navegador.
Monte um time, escolha habilidades e enfrente desde inimigos comuns até chefes com fases,
auras e mecânicas próprias.

O diferencial não é o gênero — é a engenharia por trás: **não há framework, não há etapa de
build e não há servidor de jogo**. Todo o combate, o balanceamento e a interface rodam no
cliente, em módulos ES nativos. O Firestore entra apenas como catálogo e sincronização de
progresso; se ele estiver fora do ar, o jogo continua funcionando com os dados locais.

Foi um projeto construído de ponta a ponta por mim: motor, regras, conteúdo, interface,
testes, CI e deploy.

## Números

| | |
|---|---|
| **155** arquivos JavaScript | ~37 mil linhas de código de jogo |
| **98** arquivos de teste | ~17 mil linhas de testes automatizados |
| **22** personagens jogáveis | **149** NPCs distintos |
| **6** chefes + 5 formas verdadeiras | **26** telas |
| **7** modos de jogo | 0 dependências em runtime |

## Modos de jogo

- **História** — dois capítulos com narrativa, ondas e chefes de encerramento.
- **Abismo** — progressão infinita com dificuldade crescente.
- **Boss Hunt** — caçadas a chefes específicos por recompensas.
- **Coliseu** — arena com campeões e dinâmicas próprias.
- **Dominação** — disputa por regiões, com lista por região no celular.
- **Fortaleza** — PvP assíncrono contra defesas de outros jogadores.
- **Eventos sazonais** — conteúdo rotativo com progressão separada.

Fora das batalhas: treinador, coleção, loja, baús, sinergias, despertares e ferramentas de
criação de conteúdo (protegidas por login e claim de administrador).

## Destaques de engenharia

**Motor puro e testável.** `js/engine/` não conhece DOM, rede nem armazenamento. Batalha,
efeitos, habilidades, IA e RNG são funções e classes puras, o que permite simular milhares de
partidas em Node para medir balanceamento — sem abrir um navegador.

**Combate orientado a dados.** Habilidades, efeitos, artefatos e mecânicas de chefe são
descritos em dados. Criar uma mecânica nova é adicionar uma entrada, não espalhar `if`s pelo
código. Os textos que o jogador lê são gerados a partir dessas mesmas descrições, então a
documentação do efeito nunca diverge do efeito real.

**Determinismo controlado.** O RNG é injetável: a mesma semente reproduz a mesma batalha. Isso
torna bugs de combate reproduzíveis e dá base para os testes de regressão.

**Offline-first de verdade.** O progresso é salvo localmente e sincronizado com o Firestore
quando disponível. Catálogo e conteúdo têm fallback em `json/`; o jogo não depende da nuvem
para iniciar.

**Interface responsiva.** Layout pensado de 360 px a monitores grandes, com navegação,
filtros e listas reorganizados no celular em vez de apenas encolhidos.

**Segurança no lugar certo.** Como o cliente não é confiável, a autorização real vive nas
[regras do Firestore](firestore.rules) — cobertas por testes estáticos no CI. As ferramentas
de criação exigem login **e** claim de administrador.

## Stack

| Camada | Escolha |
|---|---|
| Linguagem | JavaScript (ES Modules), sem transpilação |
| Interface | HTML + CSS escritos à mão |
| Áudio | Web Audio API para SFX + trilhas MP3 em `audio/music/` |
| Dados | JSON local + Firestore (catálogo e progresso) |
| Testes | Node.js puro, arquivos `.mjs` sem framework |
| CI | GitHub Actions |
| Deploy | Cloudflare Workers (assets estáticos) |

## Arquitetura

```
index.html        menu inicial
pages/            22 telas (batalha, história, coliseu, loja, criadores...)
js/engine/        motor puro: batalha, efeitos, skills, IA, RNG, drops
js/core/          regras e progressão: balance, save, baús, treino, dominação
js/data/          catálogo, Firestore, nuvem e dados de história
js/modes/         modos de jogo e hooks de resultado
js/pages/         controladores de página
js/ui/            componentes de interface (HUD, palco, skills, topbar)
js/audio/         efeitos sintetizados + seleção de trilhas
audio/music/      trilhas MP3 (Pixabay Content License)
CSS/  img/  json/ estilos, artes e catálogo local
test/             testes do motor e de segurança
tools/            manutenção, auditoria e leitura do banco
```

A regra de dependência é simples: `engine` não importa nada de fora; `core` e `modes` usam o
engine; `pages` e `ui` conversam com os modos. Isso mantém o motor reutilizável e os testes
rápidos.

## Rodar localmente

Módulos ES e `fetch` de JSON exigem HTTP — abrir o arquivo direto no disco não funciona.

```bash
python -m http.server 8000
# ou
npx serve .
```

Depois acesse `http://localhost:8000`.

## Testes

```bash
npm test              # suíte principal do motor
npm run test:security # regras do Firestore + allowlist de imagens
npm run audit:secrets # varredura de segredos nos arquivos versionados
```

Os testes rodam direto no Node, sem dependências de framework. O CI executa a suíte
determinística e os testes de segurança a cada push e pull request.

## Deploy

O jogo é publicado como Worker de assets estáticos na Cloudflare:

```bash
npx wrangler deploy
```

A configuração está em [`wrangler.jsonc`](wrangler.jsonc), e o [`.assetsignore`](.assetsignore)
mantém fora do upload o que não é jogo: testes, ferramentas, documentação, configurações e
arquivos locais.

## Documentação

- [`LEIA-ME.md`](LEIA-ME.md) — manual técnico completo, estrutura interna e convenções.
- [`SECURITY.md`](SECURITY.md) — modelo de ameaças e checklist de deploy.

## Autor

**Allan Leal** · [@allanlealluz](https://github.com/allanlealluz)

## Licença

Projeto pessoal de portfólio, sem fins comerciais. Personagens e artes pertencem aos
respectivos autores.
