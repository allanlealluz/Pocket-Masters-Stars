# Fortaleza pública (`bases/{uid}`) — o que é e o que você precisa fazer

## O quê

Cada jogador **com conta** tem um documento público na coleção `bases/` com aquilo que a própria
Fortaleza mostra para os outros (nunca o perfil privado):

```js
{
  v: 2,                                     // BASE_SCHEMA (js/data/cloud-sync.js); nunca regride
  uid:               '<uid do dono>',
  username:          'João',
  usernameLower:     'joão',
  guards:            [{ id: 'npc_az_x', lv: 12, spent: { vida: 2, atq: 3, esq: 1, crit: 1 } }],  // máx. 3
  exposed:           ['reator_turbo'],      // artefatos DESPROTEGIDOS (podem defender e ser roubados); derivado de quem não está na mochila/cofre
  defenseAux:        'reator_turbo' | null, // desprotegido escolhido para a defesa; null = a IA sorteia um
  vault:             250,                   // moedas no cofre
  trophies:          { won: 3, lost: 1, coinsLoot: 410 },
  domination:        { worldId: 'azaroth', startedAt: 0, conquered: ['az_vila_ponte'],
                       holds: [{ id: 'az_vila_ponte', regionId: 'r2', garrison: [{ id, lv, spent, awake }], facility: 'academy' | null, trainingLevel: 0..3, campDestroyed: false }],
                       hasFortress: true } | null,
  updatedAt:         <serverTimestamp>
}
```

O perfil privado continua em `jogadores/{uid}`; a base do perfil ganhou marcas de tempo
(`vaultAt`, `defenseAt`, `stateAt` nos territórios) e lápides (`graves`) para o sync entre
aparelhos não voltar progresso — veja a seção de sync em [`LEIA-ME.md`](../LEIA-ME.md).

## Regras do Firestore

As regras completas e endurecidas ficam em [`firestore.rules`](../firestore.rules) (raiz do
repositório). Publique no console do Firebase ou com `firebase deploy --only firestore:rules`.

Para `bases/{uid}`, o que importa:

- leitura exige conta (`request.auth != null`) — a base não é indexável por visitantes;
- o dono lê/escreve o próprio documento; create/update exigem `v` inteiro e o update recusa
  `v` menor que o já gravado (`BASE_SCHEMA = 2`), para um cliente antigo não sobrescrever a
  base publicada por um cliente novo (documentos legados sem `v` valem 0 até a próxima
  gravação); o dono ainda pode apagar o próprio doc;
- outra conta só pode **acrescentar uma claim**, sem tocar em mais nada;
- a claim precisa ser do próprio atacante (`attackerUid == request.auth.uid`);
- `coins` é inteiro, não negativo e limitado ao cofre real (`vault`) — o mesmo saque que o atacante recebe;
- `auxId` só pode apontar um artefato que esteja em `exposed`;
- `capture` só é aceito com `kind == 'territory'`;
- `attempted`/derrota exigem `coins == 0`;
- `raidId` é opcional (string de até 64) e amarra a tentativa ao resultado do mesmo ataque;
- `team` tem no máximo 3 membros com campos conhecidos (`id`, `name`, `level`, `rarity`, `image`, `role` e, opcionalmente, `spent`/`awake` para a vítima ver a build de quem atacou).

### Limitação conhecida (modelo “cliente confiável”)

A claim é escrita pelo cliente do atacante e processada pelo cliente da vítima. As regras
impedem valores absurdos e artefatos protegidos, mas **não provam que a batalha aconteceu**.
Para eliminar esse risco, mova a validação da claim para uma Cloud Function (backend) e faça
o `settle` no servidor. Enquanto isso, o limite de moedas/artefatos expostos reduz o impacto.

O dono da base ainda pode apagar as próprias claims antes de abrir a Fortaleza — isso é
equivalente a não abrir a página e não pode ser impedido apenas com regras.

(Sem essas regras, a coleta não existe e a Fortaleza não lista ninguém.)

## Como funciona a raid

1. A vítima **loga na sua conta** e abre a Fortaleza; o doc `bases/{uid}` é publicado no Firestore.
2. O atacante abre a Fortaleza, vê “Recentes” ou busca por nome exato e escolhe o alvo.
2. No seletor, ele monta um time (1 a 3 dos seus).
3. A luta roda no motor com a **IA Mestre** no comando da defesa (sempre a mais inteligente — táticas chegam depois).
4. Na vitória, o atacante fica com **30% do cofre** (mínimo 20 se houver ≥ 80) e **um artefato desprotegido** (aleatório).
   - Se ele ainda não tem aquele artefato, ele o leva normalmente.
   - **Se todos os artefatos desprotegidos dela já são dele**, o artefato dela some e **vira 400 moedas** para ele (sem duplicar a coleção).
5. Ao confirmar o time no seletor, o atacante **escreve uma `claim` imediatamente antes da luta começar** — é a marcação da tentativa e já inclui o time escolhido. Se a pessoa ganhar, escreve no fim outra claim de vitória; a vítima colapsa as duas em uma única entrada “venceu…” pelo **`raidId`** do ataque. Se não ganhar (perdeu, travou, desistiu), fica o rastro da tentativa = “rebatido”, com o time registrado.
   - início da luta: `{ coins: 0, auxId: null, win: false, attempted: true, team, raidId }`
   - vitória: `{ coins: parte do cofre, auxId, win: true, duplicate: false|true, raidId }`
   - consolidação numa entrada só por ataque (`raidId`; claims antigas sem ele ainda agrupam por invasor + 5 min).
   A defesa usa **1 artefato desprotegido** (o escolhido pelo dono ou um aleatório). Mochila (até 4, usáveis nas lutas) e cofre de artefatos (até 4, seguros e inertes) nunca entram no loot nem na defesa.
6. A vítima **vê na hora** um toast com o que aconteceu — as invasões do dia, tanto as vencidas quanto as **rebatidas**:
   "⚔️ Sua base foi invadida: X 🪙 e N artefato(s) levado(s) · M invasão(ões) rebatida(s)."
   e o loot é debitado imediatamente (a Fortaleza assina o doc com `onSnapshot` enquanto estiver aberta).
   Se ela estiver offline, descobre isso no próximo acesso à Fortaleza.
7. As claims são debitadas **uma única vez**: a vítima as reserva numa **transação** do Firestore (duas abas, o `onSnapshot` e o boot da página não aplicam a mesma invasão duas vezes; uma claim escrita no meio do processo não é perdida). O mesmo saque vale para os dois lados: o atacante aplica a conta no perfil dele e a claim leva os mesmos números para a vítima. O artefato só sai se ainda estiver **desprotegido** na hora da liquidação (mochila/cofre são protegidos), e as defesas estruturais só perdem durabilidade quando o **invasor vence** a batalha.

## Ataque a vilas e castelos da Dominação

Além da Fortaleza, um rival pode atacar **qualquer território** que apareça marcado no mapa da Dominação:

1. O dono publica em `domination.holds` o id do território, a `regionId` e seus **protetores** (a guarnição). Cada academia (`facility: 'academy'`) é um acampamento que defende a **região inteira**: o nível (`trainingLevel`) dela reforça os NPCs de qualquer território da área. Se o acampamento estiver destruído (`campDestroyed: true`) ou não houver academia ativa, a região fica sem esse reforço. Sem protetores/academia, o atacante enfrenta monstros do próprio mundo.
2. O atacante clica na vila/castelo no mapa → vê os protetores publicados e inicia o raid. A tentativa e o resultado viram claims com `kind: 'territory'`, `territoryId` e `capture: true`.
3. Se o atacante **vencer**, o cliente da vítima remove o território do próprio perfil (`profile.domination.territories`) quando abrir a Fortaleza (ou receber o `onSnapshot`). Se o alvo for a academia, o acampamento é marcado como `campDestroyed: true` em vez de apagado: o dono mantém a base, mas a região perde a defesa reforçada. Os protetores voltam a ficar livres. O loot de moedas continua saindo do cofre (`vault`), limitado ao valor disponível nele.
4. Se o atacante **perder**, fica só o rastro da tentativa (sem perda de território).
5. A vítima vê tudo em **Invasões** (com o nome da vila/castelo) e no toast.

O atacante não herda a posse: o território simplesmente deixa de pertencer ao derrotado, que pode reconquistá-lo pelo modo PvE da Dominação.

A perda grava a lápide `lostTerritories[id]` com horário nunca menor que o último `stateAt` do
território; a reconquista gera marcas (`conqueredAt`/`lastCollect`/`stateAt`) maiores que a
lápide, mesmo se o relógio do aparelho estiver atrasado. No sync do perfil, o estado do
território é escolhido pelo maior `stateAt` e uma perda posterior não é desfeita por cache
antigo.

Limites conhecidos (cliente confiável): juros, loot, cooldown e "golpe em si mesmo" não são auditáveis.
Não é um jogo de torneio competitivo — é diversão de Pocket Masters.
