# Fortaleza pública (`bases/{uid}`) — o que é e o que você precisa fazer

## O quê

Cada jogador **com conta** tem um documento público na coleção `bases/` com aquilo que a própria
Fortaleza mostra para os outros (nunca o perfil privado):

```js
{
  v: 1,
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

O perfil privado continua em `jogadores/{uid}` (sem alteração de estrutura).

## Regras do Firestore (você aplica no console do Firebase)

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /bases/{uid} {
      allow read: if true;                                 // tudo público por design
      allow create, update, delete: if request.auth != null && request.auth.uid == uid;
      // outra pessoa pode acrescentar UMA claim (arrayUnion), sem tocar em nada mais
      allow update: if request.auth != null
        && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['claims'])
        && request.resource.data.claims.size() >= 1
        && (
          !('claims' in resource.data)
          || request.resource.data.claims.size() == resource.data.claims.size() + 1
        )
        && request.resource.data.claims[request.resource.data.claims.size() - 1].keys().hasOnly(['at','attackerUid','attackerName','coins','auxId','win','duplicate','attempted','territoryId','kind','capture'])
        && request.resource.data.claims[request.resource.data.claims.size() - 1].win is bool
        && request.resource.data.claims[request.resource.data.claims.size() - 1].duplicate is bool
        && request.resource.data.claims[request.resource.data.claims.size() - 1].attempted is bool
        && (request.resource.data.claims[request.resource.data.claims.size() - 1].territoryId == null
            || request.resource.data.claims[request.resource.data.claims.size() - 1].territoryId is string)
        && (request.resource.data.claims[request.resource.data.claims.size() - 1].kind == null
            || request.resource.data.claims[request.resource.data.claims.size() - 1].kind is string)
        && (request.resource.data.claims[request.resource.data.claims.size() - 1].capture == null
            || request.resource.data.claims[request.resource.data.claims.size() - 1].capture is bool)
        && (request.resource.data.claims[request.resource.data.claims.size() - 1].attempted == false
             || request.resource.data.claims[request.resource.data.claims.size() - 1].coins == 0)
        && request.resource.data.claims[request.resource.data.claims.size() - 1].coins is int
        && request.resource.data.claims[request.resource.data.claims.size() - 1].coins >= 0
        && request.resource.data.claims[request.resource.data.claims.size() - 1].coins <= 5000
        && (request.resource.data.claims[request.resource.data.claims.size() - 1].win == true
             || request.resource.data.claims[request.resource.data.claims.size() - 1].coins == 0)
        && request.resource.data.claims[request.resource.data.claims.size() - 1].attackerName is string
        && request.resource.data.claims[request.resource.data.claims.size() - 1].attackerName.size() <= 20
        && request.resource.data.claims[request.resource.data.claims.size() - 1].at is int;
    }
    match /jogadores/{uid} {
      allow read, write: if request.auth != null && request.auth.uid == uid;
    }
  }
}
```

(Sem essas regras, a coleta não existe e a Fortaleza não lista ninguém.)

## Como funciona a raid

1. A vítima **loga na sua conta** e abre a Fortaleza; o doc `bases/{uid}` é publicado no Firestore.
2. O atacante abre a Fortaleza, vê “Recentes” ou busca por nome exato e escolhe o alvo.
2. No seletor, ele monta um time (1 a 3 dos seus).
3. A luta roda no motor com a **IA Mestre** no comando da defesa (sempre a mais inteligente — táticas chegam depois).
4. Na vitória, o atacante fica com **30% do cofre** (mínimo 20 se houver ≥ 80) e **um artefato desprotegido** (aleatório).
   - Se ele ainda não tem aquele artefato, ele o leva normalmente.
   - **Se todos os artefatos desprotegidos dela já são dele**, o artefato dela some e **vira 400 moedas** para ele (sem duplicar a coleção).
5. O atacante **escreve uma `claim` IMEDIATAMENTE ao clicar em Atacar** (antes da luta começar) — é a marcação de tentativa. Se a pessoa ganhar, escreve no fim outra claim de vitória; a vítima colapsa as duas em uma única entrada “venceu…”. Se não ganhar (perdeu, travou, desistiu), só fica o rastro da tentativa = “rebatido”.
   - clique em Atacar: `{ coins: 0, auxId: null, win: false, attempted: true }`
   - vitória: `{ coins: parte do cofre, auxId, win: true, duplicate: false|true }`
   - consolidação numa entrada só por ataque.
   A defesa usa **1 artefato desprotegido** (o escolhido pelo dono ou um aleatório). Mochila (até 4, usáveis nas lutas) e cofre de artefatos (até 4, seguros e inertes) nunca entram no loot nem na defesa.
6. A vítima **vê na hora** um toast com o que aconteceu — as invasões do dia, tanto as vencidas quanto as **rebatidas**:
   "⚔️ Sua base foi invadida: X 🪙 e N artefato(s) levado(s) · M invasão(ões) rebatida(s)."
   e o loot é debitado imediatamente (a Fortaleza assina o doc com `onSnapshot` enquanto estiver aberta).
   Se ela estiver offline, descobre isso no próximo acesso à Fortaleza.
7. As claims são debitadas **uma única vez** e consolidadas (a Fortaleza limpa o array de claims ao processar). As invasões são registradas no histórico dela (“Invasões”, com o nome do invasor, se venceu ou foi rebatido, o que levou e se a duplicata virou 400 🪙).

## Ataque a vilas e castelos da Dominação

Além da Fortaleza, um rival pode atacar **qualquer território** que apareça marcado no mapa da Dominação:

1. O dono publica em `domination.holds` o id do território, a `regionId` e seus **protetores** (a guarnição). Cada academia (`facility: 'academy'`) é um acampamento que defende a **região inteira**: o nível (`trainingLevel`) dela reforça os NPCs de qualquer território da área. Se o acampamento estiver destruído (`campDestroyed: true`) ou não houver academia ativa, a região fica sem esse reforço. Sem protetores/academia, o atacante enfrenta monstros do próprio mundo.
2. O atacante clica na vila/castelo no mapa → vê os protetores publicados e inicia o raid. A tentativa e o resultado viram claims com `kind: 'territory'`, `territoryId` e `capture: true`.
3. Se o atacante **vencer**, o cliente da vítima remove o território do próprio perfil (`profile.domination.territories`) quando abrir a Fortaleza (ou receber o `onSnapshot`). Se o alvo for a academia, o acampamento é marcado como `campDestroyed: true` em vez de apagado: o dono mantém a base, mas a região perde a defesa reforçada. Os protetores voltam a ficar livres. O loot de moedas continua saindo do cofre (`vault`), com o mesmo teto das regras.
4. Se o atacante **perder**, fica só o rastro da tentativa (sem perda de território).
5. A vítima vê tudo em **Invasões** (com o nome da vila/castelo) e no toast.

O atacante não herda a posse: o território simplesmente deixa de pertencer ao derrotado, que pode reconquistá-lo pelo modo PvE da Dominação.

Limites conhecidos (cliente confiável): juros, loot, cooldown e "golpe em si mesmo" não são auditáveis.
Não é um jogo de torneio competitivo — é diversão de Pocket Masters.
