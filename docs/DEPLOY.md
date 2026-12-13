# Deploy e administração

> **Ordem recomendada:** defina primeiro a claim `admin` (seção 2) e só depois publique as
> regras. Jogadores continuam funcionando de qualquer forma; só as páginas de criação
> ficam bloqueadas até a claim existir. Publicar regras **não apaga documentos**.

## 1. Publicar as regras do Firestore

### Sem instalar nada (console)

1. Abra <https://console.firebase.google.com/project/pocket-masters/firestore/rules>.
2. Cole o conteúdo de `firestore.rules`.
3. Clique em **Publicar**.

No Windows, para copiar o arquivo:

```powershell
Get-Content firestore.rules -Raw | Set-Clipboard
```

### Com o CLI (sem instalação global)

```powershell
npx --yes firebase-tools login
npx --yes firebase-tools deploy --only firestore:rules
```

O `firebase.json` e o `.firebaserc` já apontam para o projeto `pocket-masters`.

> Publicar regras **não apaga documentos**. As coleções, jogadores, bases e catálogo
> continuam intactos. O que muda é quem pode escrever.

## 2. Definir a claim `admin`

As páginas de criação e a escrita no catálogo exigem `request.auth.token.admin == true`.
O console do Firebase não tem tela para isso; use um script local **fora do repositório**:

1. Baixe a chave da conta de serviço em
   **Configurações do projeto → Contas de serviço → Gerar nova chave privada**.
2. Salve como `serviceAccount.json` (já está no `.gitignore`) e **nunca** commite.
3. Em uma pasta separada:

```powershell
npm init -y
npm i firebase-admin
```

```js
// setup-admin.mjs
import { initializeApp, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { readFileSync } from 'node:fs';

const sa = JSON.parse(readFileSync('./serviceAccount.json', 'utf8'));
initializeApp({ credential: cert(sa) });

const uid = process.argv[2];
if (!uid) throw new Error('uso: node setup-admin.mjs <uid>');
await getAuth().setCustomUserClaims(uid, { admin: true });
console.log('claim admin aplicada em', uid);
```

```powershell
node setup-admin.mjs SEU_UID
```

O UID aparece em **Authentication → Users**. Depois de aplicar, saia e entre de novo no
jogo (ou force `user.getIdToken(true)`) para o token atualizar.

## 3. Restringir a API key e ativar App Check

- **API key:** Google Cloud → APIs e serviços → Credenciais → sua chave web → restringir
  por referenciador HTTP aos domínios do jogo e pelas APIs usadas (Identity Toolkit,
  Firestore, Token Service).
- **App Check:** Firebase → App Check → registrar o app web com reCAPTCHA v3 e definir
  `window.POCKET_APPCHECK_KEY = 'SUA_SITE_KEY'` antes de carregar o jogo. O código só
  inicializa quando a chave existe.

## 4. Chave do imgbb no deploy (hospedagem sem secrets)

O upload de imagens usa uma chave do imgbb. **Chave usada no navegador é pública** (dá para
ver no DevTools), então não existe "segredo" real em site estático. O código aceita a chave
em: `window.POCKET_IMGBB_KEY`, `localStorage.pocketImgbKey`, `js/data/imgbb-config.js`
(deploy) ou `js/data/imgbb-config.local.js` (local; ambos gitignored).

Escolha conforme o jeito que o site é publicado:

- **Deploy envia a pasta direto** (drag-and-drop no painel, `wrangler pages deploy .`, etc.):
  copie `js/data/imgbb-config.example.js` para `js/data/imgbb-config.js` e cole a chave.
  Como o envio é da pasta inteira, o arquivo vai junto mesmo estando no `.gitignore`.
- **Deploy vem do GitHub**: um arquivo gitignored **não** chega no deploy. Aí é preciso
  um arquivo versionado com a chave (ela será pública de qualquer forma) ou um
  Worker/Function que guarde a chave no servidor e faça o upload por proxy.
- **Build com variável de ambiente**: rode `node tools/inject-imgbb-key.mjs` com
  `IMGBB_KEY` definida; ele gera `js/data/imgbb-config.js` antes do deploy.

Teste depois de publicar: abra o Criador de Skins e envie uma imagem. Se der erro de chave
não configurada, o arquivo não chegou ao deploy.

## 5. Histórico do Git (chave imgbb)

O histórico local foi reescrito para trocar a chave por `REDACTED_IMGBB_KEY`.
O backup está em:

```
C:\Users\maria\AppData\Local\Temp\opencode\pocket-masters-pre-rewrite-20261213.bundle
```

O remote **ainda tem o histórico antigo**. Para publicar o histórico limpo é preciso
force-push (troca os hashes de todos os commits):

```powershell
git push --force-with-lease origin Master
```

Antes disso:

- **Não rode `git pull`/`git merge`** com o remoto antigo: isso reintroduz a chave.
- Revogue/rotacione a chave no imgbb de qualquer forma. Reescrever histórico não invalida
  uma chave que já vazou.
- Se outra pessoa clonou o repositório, ela precisa re-clonar depois do force-push.
