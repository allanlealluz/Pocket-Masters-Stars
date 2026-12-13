// tools/set-admin-claim.mjs
// Define a custom claim `admin` numa conta, para liberar as páginas de criação
// (criador, criador-aux, criador-skin, sincronizar-dados, rebalancear).
//
// Pré-requisitos:
//   1) serviceAccount.json na raiz do projeto (Firebase → Configurações do projeto →
//      Contas de serviço → Gerar nova chave privada). É gitignored: NUNCA commite.
//   2) npm.cmd i --no-save firebase-admin
//
// Uso:
//   node tools/set-admin-claim.mjs a@gmail.com
//   node tools/set-admin-claim.mjs <UID>
//   node tools/set-admin-claim.mjs a@gmail.com ./caminho/serviceAccount.json
//
// Depois de rodar, saia e entre de novo no jogo (ou recarregue o token) para valer.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const target = process.argv[2];
if (!target) {
    console.error('uso: node tools/set-admin-claim.mjs <email-ou-uid> [serviceAccount.json]');
    process.exit(1);
}
const saPath = path.resolve(process.argv[3] || './serviceAccount.json');
if (!existsSync(saPath)) {
    console.error(`não encontrei ${saPath}. Baixe a chave da conta de serviço no console do Firebase.`);
    process.exit(1);
}

const { initializeApp, cert } = await import('firebase-admin/app').catch(() => {
    console.error('firebase-admin não instalado. Rode: npm.cmd i --no-save firebase-admin');
    process.exit(1);
});
const { getAuth } = await import('firebase-admin/auth');

initializeApp({ credential: cert(JSON.parse(readFileSync(saPath, 'utf8'))) });

const auth = getAuth();
const user = target.includes('@')
    ? await auth.getUserByEmail(target)
    : await auth.getUser(target);

await auth.setCustomUserClaims(user.uid, { admin: true });
console.log(`claim admin aplicada em ${user.email || user.uid} (uid ${user.uid})`);
console.log('Saia e entre de novo no jogo para o token atualizar.');
