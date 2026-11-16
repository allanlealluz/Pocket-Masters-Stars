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
  updatedAt:         <serverTimestamp>
}
```

O perfil privado continua em `jogadores/{uid}` (sem alteração de estrutura).


(Sem essas regras, a coleta não existe e a Fortaleza não lista ninguém.)

## Como funciona a raid

1. A vítima **loga na sua conta** e abre a Fortaleza; o doc `bases/{uid}` é publicado no Firestore.
2. O atacante abre a Fortaleza, vê “Recentes” ou busca por nome exato e escolhe o alvo.
2. No seletor, ele monta um time (1 a 3 dos seus).
3. A luta roda no motor com a **IA Mestre** no comando da defesa (sempre a mais inteligente — táticas chegam depois).
4. Na vitória, o atacante fica com **30% do cofre** (mínimo 20 se houver ≥ 80) e **um artefato desprotegido** (aleatório).
   - Se ele ainda não tem aquele artefato, ele o leva normalmente.
   - **Se todos os artefatos desprotegidos dela já são dele**, o artefato dela some e **vira 400 moedas** para ele (sem duplicar a coleção).
5. O atacante escreve uma `claim` no doc da vítima — **na vitória ou na derrota**:
   - vitória: `{ coins: parte do cofre, auxId, win: true, duplicate }` (a vítima debita só o cofre; se `duplicate`, o artefato dela some e o invasor ganhou 400 🪙 em vez dele);
   - derrota: `{ coins: 0, auxId: null, win: false }` (só deixa o rastro de que alguém tentou, sem loot).
   A defesa usa **1 artefato desprotegido** (o escolhido pelo dono ou um aleatório). Mochila (até 4, usáveis nas lutas) e cofre de artefatos (até 4, seguros e inertes) nunca entram no loot nem na defesa.
6. A vítima **vê na hora** um toast com o que aconteceu — as invasões do dia, tanto as vencidas quanto as **rebatidas**:
   "⚔️ Sua base foi invadida: X 🪙 e N artefato(s) levado(s) · M invasão(ões) rebatida(s)."
   e o loot é debitado imediatamente (a Fortaleza assina o doc com `onSnapshot` enquanto estiver aberta).
   Se ela estiver offline, descobre isso no próximo acesso à Fortaleza.
7. As claims são debitadas uma única vez (a Fortaleza limpa o array de claims ao processar). As invasões são registradas no histórico dela (“Invasões”, com o nome do invasor, se venceu ou foi rebatido, o que levou e se a duplicata virou 400 🪙).

Limites conhecidos (cliente confiável): juros, loot, cooldown e "golpe em si mesmo" não são auditáveis.
Não é um jogo de torneio competitivo — é diversão de Pocket Masters.
