# Skins (`skins/{id}`) — o que é e o que você precisa fazer

## O quê

Cada skin é um documento na coleção `skins/` com o visual de um personagem específico:

```js
{
  id:     'gusttavo_oni_desperto',
  name:   'Gusttavo Oni Desperto',
  charId: 'char_gusttavo_oni',   // id do personagem no catálogo
  price:  3,                      // poeira estelar (repetido vindo de baú dá 1)
  image:  'img/skins/gusttavo_oni_desperto.png',   // caminho no projeto… OU data URL (limite 200 KB)
  desc:   'A versão desperta de Gusttavo Oni.'       // opcional
}
```

O jogador compra com **poeira estelar** na página Skins e ativa por personagem (troca a **imagem** e o **nome** exibidos na exibição — ficha, seletor, coleção etc.).

## Regras do Firestore

As regras completas ficam em [`firestore.rules`](../firestore.rules). Para `skins/{id}`:

```
match /skins/{id} {
  allow read: if true;            // catálogo público
  allow write: if isAdmin();      // só a claim admin altera
}
```

Sem `isAdmin()`, qualquer conta logada podia sobrescrever o catálogo (defacement e XSS).
A claim é definida fora do cliente, com o Admin SDK:

```js
admin.auth().setCustomUserClaims(uid, { admin: true });
```

Depois de definir a claim, a pessoa precisa sair e entrar de novo (ou chamar
`user.getIdToken(true)`) para o token atualizar.

## Hospedagem das imagens (imgbb ou link direto)

O criador de skins **padrão** é "Enviar arquivo (imgbb)" — a imagem vai para o **imgbb** (serviço gratuito, aceita hotlink) e o Firestore guarda a URL direta (`https://i.ibb.co/...`). Não usa Firebase Storage e não exige configuração de bucket.

**Para ativar o envio automático (uma vez):**

1. Crie uma conta grátis em [imgbb.com](https://imgbb.com/).
2. Acesse [api.imgbb.com](https://api.imgbb.com/) e faça login.
3. Copie a sua **API key**.
4. Configure a chave **fora do repositório**, em uma destas opções:
   - copie `js/data/imgbb-config.example.js` para `js/data/imgbb-config.local.js` (gitignored) e cole a chave;
   - ou defina `window.POCKET_IMGBB_KEY = 'SUA_CHAVE'` antes de carregar o jogo;
   - ou rode `localStorage.setItem('pocketImgbKey', 'SUA_CHAVE')` no console.
5. Pronto: no Criador de Skins, escolha o arquivo e a imagem já vai para a conta do imgbb; o link fica salvo na skin.

O repositório **não guarda a chave**. Sem ela, o envio automático falha com uma mensagem
clara e o modo "Link direto" continua funcionando.

**Alternativa manual (zero configuração, 100% grátis):** use o modo **"Link direto"** e cole um link **https://** de imagem hospedada — copie o link direto (`https://i.ibb.co/...` ou `https://...freeimage.host/...`) — ou use o caminho de uma imagem já publicada no projeto (`img/skins/nome.png`). O campo aceita `https://` e caminhos `img/...`; links `http://` são recusados porque a exibição do jogo usa a mesma allowlist de `js/ui/img.js`.

**Limites e notas:**
- O imgbb acomoda arquivos grandes (muito acima dos 1–2 MB de que você precisa) e permite hotlink público.
- A imagem é pública por design — não suba nada privado/sensível.
- Para excluir as imagens, faça pelo painel do imgbb (ou desative a conta) — o jogo não tem botão de remover.

## Como usar (fluxo)

1. **Quem cadastra** abre `pages/criador-skin.html`, escolhe **"Enviar arquivo (imgbb)"** (padrão) ou **"Link direto"**, define nome, personagem, preço em poeira estelar, descrição (opcional) e a imagem, e salva no Firestore. No modo “Enviar arquivo”, a imagem é enviada **no momento em que você escolhe o arquivo** (com sua chave do imgbb) e a URL vira a imagem da skin automaticamente. No “Link direto”, basta colar o caminho.
2. **O jogador** abre Minha Conta → Skins. Vê todas as skins cadastradas, agrupadas por personagem.
3. Skins de personagens que ele **não tem** aparecem bloqueadas.
4. Ele compra com poeira estelar (`buySkin` debita `profile.stardust`) e ativa/desativa por personagem (`profile.activeSkins[charId] = skinId`).
5. A poeira estelar vem de **personagens repetidos** (baús; cada um dá +1) — ver `buyChest` em `js/core/save.js`.
6. A skin ativa é aplicada só de exibição (`js/ui/skin.js`); atributos/nível/skills não mudam.

## Observações

- A coleção `skins` é lida pela página Skins e pelo Criador de Skins; a página Skins também usa o catálogo de personagens (`personagens`) para mostrar os donos e as travas.
- `json/skins.json` é o fallback local (vazio por padrão) usado se o banco ou a internet falharem — nesse caso a página mostra o estado "não há skins".
- As imagens ficam no imgbb (ou link externo que você colar) — públicas por design. Só contas logadas enviam para o bucket de imagem (sempre conta do imgbb — veja o passo a passo acima) e só imagens com até 32 MB (o limite do imgbb).

