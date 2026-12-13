# Pocket Masters Stars

RPG de batalhas por turnos em equipe, jogável no navegador. O projeto é 100% estático
(HTML/CSS/JS com módulos ES) e usa o Firestore apenas como catálogo e armazenamento de
progresso — o motor de combate, o balanceamento e a interface rodam no cliente.

## Destaques

- **Modos de jogo:** História (Capítulos 1 e 2), Abismo, Boss Hunt, Coliseu, Dominação,
  Fortaleza (PvP assíncrono) e eventos sazonais.
- **Motor próprio:** tipos, efeitos, artefatos, sinergias, despertares e IA por níveis.
- **Conteúdo orientado a dados:** personagens, NPCs, artefatos e mundos em `json/` com
  fallback local quando o Firestore está indisponível.
- **Progresso em nuvem:** login Google/e-mail, sincronização de perfil e save local como cache.

## Rodar localmente

O projeto usa importações ES e `fetch` de JSON, então precisa ser servido por HTTP
(abrir `index.html` direto no disco não funciona):

```bash
# na raiz do projeto
python -m http.server 8000
# ou
npx serve .
```

Depois abra `http://localhost:8000`.

## Estrutura

```
CSS/            estilos
img/            sprites e imagens
js/core/        regras, progressão, save, baús, treino
js/data/        catálogo, Firestore, nuvem, dados de história
js/engine/      motor de combate (tipos, efeitos, skills, IA)
js/modes/       modos de jogo e hooks de resultado
js/pages/       controladores das páginas
js/ui/          componentes de interface
json/           catálogo local (fallback)
pages/          páginas HTML
test/           testes do motor (Node, sem dependências)
tools/          scripts de manutenção e leitura do banco
```

## Testes

Os testes são arquivos `.mjs` executados diretamente pelo Node (18+):

```bash
node test/engine.test.mjs
node test/status-timer.test.mjs
node test/story-gauntlet-aux.test.mjs
```

Ou rode a suíte principal:

```bash
npm test
```

## Segurança e dados

- **Nenhum segredo é versionado.** A chave do imgbb é resolvida em runtime; veja
  `js/data/imgbb-config.example.js`.
- **As regras do Firestore são a fronteira de segurança.** Elas vivem em
  [`firestore.rules`](firestore.rules) e devem ser publicadas no console do Firebase.
- **Ferramentas de criação** (`pages/criador*.html`, `sincronizar-dados.html`,
  `rebalancear.html`) exigem login **e** a claim de administrador.
- Consulte [`SECURITY.md`](SECURITY.md) para o modelo de ameaças e o checklist de deploy.

## Licença

Uso pessoal/portfólio. Personagens e artes pertencem aos respectivos autores.
