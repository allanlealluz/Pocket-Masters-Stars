# Segurança — Pocket Masters Stars

Este documento descreve o modelo de segurança, as fronteiras de confiança e o checklist
de publicação. O jogo é um cliente estático; **as regras do Firestore são a autoridade**.

## Modelo de ameaças (resumo)

| Ativo | Onde vive | Quem pode ler | Quem pode escrever |
|---|---|---|---|
| Catálogo (`personagens`, `npcs`, `auxiliares`, `campeoes`, `skins`) | Firestore + `json/` | todos | apenas `admin` |
| Progresso (`jogadores/{uid}`) | Firestore | só o dono | só o dono |
| Fortaleza (`bases/{uid}`) | Firestore | contas logadas | dono + claims de terceiros com regras estritas |
| Chave do imgbb | runtime / local | — | — (não versionada) |

O cliente **não é confiável**: qualquer pessoa pode abrir o console e chamar as APIs.
Por isso, toda validação de integridade precisa estar nas regras ou em um backend.

## O que já está protegido

- **Sem segredos versionados.** A chave do imgbb é resolvida em runtime
  (`window.POCKET_IMGBB_KEY`, `localStorage.pocketImgbKey` ou `imgbb-config.local.js`).
- **Catálogo somente leitura para o público.** Escrita exige a custom claim `admin`.
- **Ferramentas de criação bloqueadas** por login + `requireAdmin()` e pelas regras.
- **XSS de imagem mitigado:** `imgSrc` aceita apenas `img/…`, `https://…` e
  `data:image/…;base64`, e todos os pontos de HTML escapam o valor.
- **Claims da Fortaleza validadas:** autoria, moedas limitadas ao cofre real,
  artefato apenas entre os expostos e captura apenas de território.
- **Sem `eval`, `new Function` ou scripts inline dinâmicos no código de jogo.**

## Limitações conhecidas (cliente confiável)

1. **A Fortaleza não prova que a batalha aconteceu.** As regras limitam o dano, mas a
   solução definitiva é validar a claim em uma Cloud Function e fazer o `settle` no servidor.
2. **O dono da base pode apagar as próprias claims** antes de abrir a Fortaleza. Isso é
   equivalente a não abrir a página e não pode ser impedido só com regras.
3. **O progresso local pode ser editado** antes de sincronizar. Para um jogo casual isso é
   aceitável; para ranking competitivo, mova a economia para o backend.
4. **A API key web do Firebase é pública por design.** Restrinja-a por domínio/API no
   Google Cloud e ative o App Check para reduzir abuso.

## Deploy checklist

- [ ] Publicar `firestore.rules` (`firebase deploy --only firestore:rules`).
- [ ] Definir a claim `admin` apenas nas contas de criação:
      `admin.auth().setCustomUserClaims(uid, { admin: true })`.
- [ ] Restringir a API key no Google Cloud (HTTP referrers do domínio + APIs usadas).
- [ ] Ativar App Check (reCAPTCHA v3) no Firebase e definir `window.POCKET_APPCHECK_KEY`
      (o código só inicializa quando a chave existe).
- [ ] Rodar `npm run test:security` e `npm run audit:secrets` antes de publicar.
- [ ] Confirmar que `imgbb-config.local.js`, `.env` e service accounts **não** estão no Git.
- [ ] Revisar o histórico (`git log -p -S 'AIza'`) e, se necessário, reescrever com
      `git filter-repo` antes de tornar o repositório público.

## Reportar uma vulnerabilidade

Abra uma issue privada ou envie um e-mail ao mantenedor. Não publique detalhes de
exploração enquanto a correção não estiver disponível.
