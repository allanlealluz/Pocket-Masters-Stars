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

## Regras do Firestore (você aplica no console do Firebase)

```
match /skins/{id} {
  allow read: if true;                                 // catálogo de skins é público por design
  allow create, update, delete: if request.auth != null; // só quem está logado altera o catálogo
}
```

Sem essas regras, a página Skins e o Criador de Skins **não listam nada** e o Criador de Skins **não salva** (erro de permissão). Como outros criadores do projeto, qualquer conta logada pode escrever — é suficiente para um jogo pequeno; para restringir a admins, troque por uma verificação do `request.auth.uid` de quem "cria".

## Firebase Storage (para não publicar imagens no projeto)

O criador de skins **padrão** é "Enviar arquivo" — a imagem vai direto para o Firebase Storage (`skins/<id>.<ext>`) e o Firestore guarda a URL pública. O bucket do projeto já está configurado no código (`js/data/firebase.js` → `storageBucket: pocket-masters.firebasestorage.app`).

**Passos no console do Firebase (uma vez):**

1. Abra [console.firebase.google.com](https://console.firebase.google.com) → projeto `pocket-masters` → **Storage**.
2. Se pedir para configurar, clique em **Começar / Get started** e escolha onde o bucket vai ficar (ex.: `europe-west` — perto de você, quando possível). Se o Storage já estiver ativado, pule para o passo 3.
3. Vá em **Regras** (tab "Rules") e cole:
   ```
   rules_version = '2';
   service firebase.storage {
     match /b/{bucket}/o {
       match /skins/{file} {
         allow read: if true;                                  // qualquer um vê a imagem da skin
         allow write: if request.auth != null                  // só contas logadas enviam
           && request.resource.size < 1024 * 1024              // máx. 1 MB
           && request.resource.contentType.matches('image/.*');
       }
     }
   }
   ```
4. **Publicar** as regras. O HTML do criador/ja envia para a pasta `skins/` automaticamente.

Sem essas regras (ou sem o bucket ativo), o upload no Criador de Skins falha com a mensagem
"❌ Não consegui enviar a imagem para o Storage: …" e nada é salvo no Firestore.

**Alternativa sem Storage (só GitHub Pages):** no Criador de Skins, troque para "Caminho no projeto" e publique as imagens em `img/skins/…` no repositório — o campo `image` fica com o caminho relativo. Não usa o Storage, mas exige subir cada imagem manualmente.

## Como usar (fluxo)

1. **Quem cadastra** abre `pages/criador-skin.html`, escolhe **"Enviar arquivo (Storage)"** (padrão), define nome, personagem, preço em poeira estelar, descrição (opcional) e a imagem (caminho no projeto em `img/skins/…` ou arquivo enviado para o Storage), e salva no Firestore. A imagem é enviada **no momento em que você escolhe o arquivo** e a URL vai parar no Firebase automaticamente.
2. **O jogador** abre Minha Conta → Skins. Vê todas as skins cadastradas, agrupadas por personagem.
3. Skins de personagens que ele **não tem** aparecem bloqueadas.
4. Ele compra com poeira estelar (`buySkin` debita `profile.stardust`) e ativa/desativa por personagem (`profile.activeSkins[charId] = skinId`).
5. A poeira estelar vem de **personagens repetidos** (baús; cada um dá +1) — ver `buyChest` em `js/core/save.js`.
6. A skin ativa é aplicada só de exibição (`js/ui/skin.js`); atributos/nível/skills não mudam.

## Observações

- A coleção `skins` é lida pela página Skins e pelo Criador de Skins; a página Skins também usa o catálogo de personagens (`personagens`) para mostrar os donos e as travas.
- `json/skins.json` é o fallback local (vazio por padrão) usado se o banco ou a internet falharem — nesse caso a página mostra o estado "não há skins".
- As imagens no Storage ficam disponíveis para qualquer pessoa (read público). Os uploads são restringidos a contas logadas e arquivos de imagem de até 1 MB.

