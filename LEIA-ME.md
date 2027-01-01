# Pocket Masters OBJ

Versão com o motor orientado a objetos (`js/engine/`). Mesmo jogo, mesma UI, regras num lugar só.

## Rodar

Sirva a **raiz da pasta** por HTTP (módulos ES não abrem em `file://`):

    python -m http.server 8000      # ou a extensão Live Server do VS Code

Abra `http://localhost:8000` (o `index.html` é o menu) → "Batalha" ou "Logar".
Para o teste mais rápido, use "Batalha → Contra a IA"; depois teste a sala online com 2 abas.

## Estrutura

    index.html              menu inicial (Logar, Batalha, Criadores)
    pages/                  TODAS as outras telas (conta, batalha, historia, coliseu, boss-hunt,
                            loja, colecao, treinador, seletor, luta, criadores...)
    js/game/                game.js (rede + loop), state.js, view-state.js
    js/engine/              MOTOR puro (sem DOM nem rede)
        battle.js           Battle: comandos, tick, dano/cura, morte
        player.js           Player + Fighter
        modifiers.js        Modifier: buff, debuff, escudo, boneco, passivo de auxiliar...
        effects.js          registro de efeitos (mecânica nova = 1 entrada)
        mechanics.js        mecânicas de chefe (fase, pulso, aura, warmup, enrage...)
        skill.js            resolução de uma skill
        auxiliares.js       auxiliares
        drops.js            caixas e baterias
        ai.js               IA
        narrator.js         evento -> texto do log
        describe.js         textos automáticos do que cada skill/efeito faz
        arena.js            dinâmicas de arena e campeões do Coliseu
        rng.js types.js wild.js form.js
    js/core/                regras e progressão (balance, progression, save, chests, acquisition, trainer, ai-levels)
    js/data/                catálogo e infraestrutura (catalog, db, firebase, cloud, npcs, story-data, arena-bg)
    js/modes/               modos de jogo com persistência (story, events, seasonal, coliseu*, boss-hunt*)
    js/ui/                  desenho da tela (ui, stage, hud, skills, info, topbar...)
    js/audio/               efeitos Web Audio + seleção das trilhas (volume/mute)
    audio/music/            trilhas MP3 das batalhas, chefes, menus e vitória
    CSS/  img/  json/       estilos, imagens e dados
                            img/bosses/ tem 11 PNGs 256x256 RGBA (6 chefes + 5 formas verdadeiras)
    test/                   testes sem navegador (node test/<nome>.test.mjs)
    tools/                  scripts de manutenção (preparar-imagem-chefe.ps1 normaliza as artes dos chefes)
    docs/                   MIGRACAO.md
    archive/                backups .bak e arquivos antigos que não são usados pelo jogo

### Obtenção de personagens

A ficha pode ter `obtencao: ['baul', 'evento', 'historia', 'coliseu', 'base']`.
Sem o campo, o personagem mantém o comportamento antigo (baú, evento e time inicial);
`historia` e `coliseu` só entram quando marcados. O criador mostra essa opção em
"Como pode ser obtido".

Na Loja, o botão **👀 Ver personagens possíveis** abre a vitrine de cada baú: mostra os
personagens separados por raridade com a respectiva chance, quem você já tem e a observação
de que repetidos continuam caindo. A lista vem de `chestPool()` em `js/core/chests.js`, a
mesma elegibilidade usada por `buyChest()`/`rollChest()` — a vitrine nunca altera o drop.

#### Fichas "somente forma"

No Criador, a opção **Somente forma (sem drop)** grava `formOnly: true` e `obtencao: []`:
a ficha nunca cai em baú, evento, time inicial, História nem Coliseu e fica de fora do
seletor, da coleção e dos pools de mundo. Ela continua no catálogo completo só para ser
o alvo (`into`) de uma **Transformação total** de outro personagem — `attachForms()`
resolve a ficha normalmente. Se `obtencao` antiga existir, `obtencaoDe()` ignora tudo e
devolve `[]`. `node test/form-only.test.mjs` cobre o filtro e a transformação.

### Despertares por natureza da habilidade

Os despertares de **papel** e de **elemento** agora respeitam a natureza da habilidade. Cada um
declara `natures: [...]` com `dmg`, `heal`, `buff` e/ou `debuff` e só entra no pool quando a
natureza bate. `skillNature()` em `js/core/awaken.js` lê o `type` do JSON/Criador e, se ele
faltar, infere pelo multiplicador e pelos efeitos.

Isso corrige a incoerência antiga de textos como "Ao acertar..." em habilidade de cura, buff ou
debuff — casos em que o motor (`resolveSkill`) aplica os efeitos direto, sem golpe, esquiva ou
crítico. Todos os despertares de papel/elemento passaram a dizer "Ao usar", e os efeitos que só
fazem sentido com golpe ficaram restritos a `natures: ['dmg']`.

Todos os 6 papéis e todos os 9 elementos cobrem as quatro naturezas. Exemplos novos:

- papéis: `heroi_escudo_impacto`, `heroi_gravame`, `magico_raio`, `magico_ampulo`,
  `magico_bencao`, `selvagem_fervura`, `fofo_beijo`, `fofo_tristeza`, `lutador_respiro`,
  `mecanico_reparo`;
- elementos: `agua_onda`, `fogo_calor`, `eletrico_pulso`, `planta_casca`, `vento_brisa`,
  `terra_seiva`, `trevas_sombra`, `trevas_veu`, `luz_julgamento`, `luz_anatema`, `neutro_eco`.

A regra vale em três pontos:

- `awakePool()` / `awakeCandidates()` — filtro usado pelo seletor do Personalizar e pelo
  `maxbuild` (montagem automática).
- `applyAwake()` — revalida o pool ao carregar o save; a Vingança de saves antigos continua
  valendo e é avisada como "Vingança inativa" na ficha quando a habilidade não causa dano.
- `startAwaken(id, slot, awakeningId, cost, skill, char)` — validação opcional no salvamento.
  Sem `skill`/`char`, mantém o comportamento antigo (só valida o id e o custo).

No seletor, cada opção mostra a natureza entre colchetes, por exemplo `🌊 Onda Impactante [Dano]`.

#### Classes detalhadas e pools próprios

`skillClasses()` em `js/core/awaken.js` classifica a habilidade pelos efeitos, indo além das
quatro naturezas. Uma mesma habilidade pode cair em mais de uma classe (ex.: dreno + controle).
Cada classe nova tem pool, rótulo e vitrine próprios no Treinador e no picker do Personalizar:

- **Dano** e **Dreno** (dreno de vida/energia e roubo de dano em vida);
- **Cura**, **Regeneração**, **Purificação** e **Proteção** (escudo, guarda, muralha, intangibilidade, renascimento);
- **Buff**, **Debuff** e **Controle** (atordoar, prender, empurrar, travar energia);
- **Invocação** (bonecos, drones e caixas) e **Roubo**;
- **Transformação Parcial** (`ef.form`: muda atributos/skills do próprio lutador) e
  **Transformação Total** (`ef.into`/`intoData`: vira outra criatura) — pools separados.

As transformações parciais antigas mantiveram os IDs (mudou só o `kind` para `transform_partial`),
então saves antigos continuam valendo. `total_garras` e `total_sede` gravam `formSkillBonus` no
efeito; `attachForms()` aplica o bônus no `into` fixo e `transform.js` aplica nos modos `front` e
`choice`, quando a ficha só é resolvida durante a luta.

Os pools também cresceram: **+4 despertares por papel** (46 → 70) e **+4 por elemento**
(59 → 95), todos com `natures` válidas. No total são **273 despertares**. Os despertares novos
declaram `fit`, usado pela montagem automática (`bestAwake`); os antigos continuam usando a tabela
`AWAKEN_FIT` de `js/core/maxbuild.js`.

Bônus da ficha e do despertar **somam**, não substituem: Vingança (`vengeance`), Juízo (`missingHp`),
Golpe Bruto (`brutoAtk`) e crítico/cura contínua de efeitos múltiplos. Novos despertares de dano:
`golpe_juizo` (+12% de Juízo) e `golpe_bruto` (liga Bruto e soma +20% do ATK, teto 100%).

### Habilidade roxa e Ceifador

A opção **🟣 Skill roxa (canaliza)** do Criador agora vale para as quatro naturezas — dano, cura,
buff e debuff. A energia é gasta na hora, não volta ao terminar nem se interrompida, e a barra
enquanto carrega não regenera energia. O campo `channelMult` controla a velocidade (padrão 3).

Junto dela ficaram os campos do **💀 Ceifador**, também válidos para qualquer natureza:

- `reaperEnergy` — energia ganha na hora em que a habilidade derrota um alvo;
- `reaperDuration` — segundos extras em **todos os buffs ativos de quem atacou** (pessoais e de equipe),
  até 10s no Criador.
  Debuffs do próprio lutador e efeitos do inimigo não são estendidos.
- `reaperHeal` — cura fixa por aliado **vivo** no momento da queda (até 100 no Criador). Passa por
  `Battle.heal()`: respeita a arena Sem Cura e o bloqueio de cura de quem está queimando.
- `reaperBuff` — buff de **equipe** concedido ao derrubar: `haste` (Pressa, 4s), `focus` (Foco, 4s),
  `efficiency` (−25% de custo, 6s) ou `regen` (3 HP/2s, 6s). `reaperBuffDur` (1 a 30s) substitui
  a duração padrão. Como o modificador é `team: true`, vale também para quem entrar depois.
  Buff bloqueado por `nobuffs` não entra e avisa a interface.

Os quatro campos **somam**: a mesma queda pode dar energia, estender buffs, curar o time e conceder
um buff novo. O gatilho fica em `Battle.damageFighter()` / `Battle.reap()`: toda queda causada pela
habilidade conta — golpe normal, bruto, dreno e dano de efeito. Custo em vida, recuo e dano de veneno
não ativam o Ceifador. Há também o despertar universal `universal_ceifador` (**Ceifador**, +20E e +3s),
que soma aos campos da ficha e aparece no pool das quatro naturezas; ele não foi alterado.

### Muralha que revida e carrega

A **Postura de muralha** (`bulwark`) ganhou campos no Criador (e no Criador de Artefatos), ao lado
de resistência e dano por acúmulo:

- `reflect` — fração (0 a 2) do dano **já reduzido pela muralha** devolvida a quem atacou;
- `reflectAtk` — fração (0 a 2) do ATK de quem está na muralha somada ao revide;
- `energyPerHit` — energia (0 a 50) recolocada na barra a cada golpe de atacante recebido.

Cada golpe recebido continua gerando 1 carga (até `maxStacks`), e essa carga **já vale no golpe que a
gerou**: a defesa sobe golpe a golpe enquanto o revide devolve parte do dano e a barra recarrega. O
revide usa o mesmo canal do contra-ataque (`hit.reflect`), corta o roubo de vida do atacante e emite
o aviso `⚔️ CONTRA-ATACOU!`. Dano direto (veneno, dreno, arena, boneco) não devolve nem dá energia,
para não loopar. Quem usa a muralha **continua usando skills** — a diferença é a da *Pose de
Contra-Ataque*, que trava as habilidades e deixa a regeneração em 1/4. Os despertars que já usam
`bulwark` (`muralha_viva`, `lutador_ferro`, `planta_bosque`, `terra_muros`) seguem com `reflect` e
`energyPerHit` em 0, ou seja, exatamente como antes. A IA também pontua a energia ganha ao decidir
usar a postura.

### Sangramento

O efeito `bleed` é um debuff de dano pequeno por pulso, separado de `wound` (**Ferida**, que corta
a vida máxima e não causa dano). No Criador e no Criador-aux ele tem:

- `value` e/ou `atkPercent` — dano base de cada pulso (mínimo 1);
- `every` — intervalo entre pulsos (padrão 1s, mínimo 0,5s);
- `duration` — duração do sangramento (padrão 5s);
- `selfPct` — porcentagem do **dano causado pelo ataque** que volta em dano a si (padrão 20, de 0 a 100).

A peculiaridade fica no gancho `onAttack` do modificador: quando quem está sangrando **causa dano**
com uma habilidade, ele guarda `selfPct` daquele dano causado. Vários ataques antes do próximo pulso
**somam**. No pulso seguinte, além do dano base do sangramento, o total acumulado é aplicado como
dano a si mesmo (`selfDamage: true`: não sofre esquiva, escudo ou revide) e a marca zera — o próximo
ataque arma de novo. Esquiva, erro, buff, cura e dano de veneno/etc. não armazenam nada, porque o
gancho só dispara com `ctx.dealt > 0`. Reaplicar o sangramento renova a duração e **mantém** o
acumulado. `Purificar` remove o efeito e a dívida; `Dispel` não (ele só tira buffs).

O evento `bleedStrike` aparece no log com o total do revés e no aviso rápido como
`🩸 SANGRAMENTO -<dano>`. No artefato, o efeito normal obrigatório se aplica: sangramento e dívida
desaparecem quando o artefato expira.

### Golpe bruto e resistência a crítico

No Criador, a habilidade de dano tem a opção **💪 Bruto (sem crítico/caixa)** com um campo
`% do ATK extra` (padrão 25). A ficha sai com `bruto: true` e `brutoAtk: 0.25`. Esse golpe:

- não rola crítico e, por isso, não gera a caixa garantida por crítico — nem a caixa normal
  de 20% (a bateria do auxiliar continua);
- soma a fração do ATK a **cada golpe que acerta**;
- se o alvo esquivar, ainda causa **só essa fração** (massas como Gladus/Jack-x não ligam
  para acertar o "ponto fraco"). O aviso visual é `💥 <dano>`.

A **Resistência a crítico** é o efeito `crit_resist` (padrão: corta **75%** do dano **só se o
golpe for crítico**; ataques normais não mudam). Fica em `js/engine/effects/stats.js`, aparece
no catálogo de efeitos do Criador e combina com posturas defensivas — a *Pose de Contra-Ataque*
do Gladus é o lugar natural. Ela altera o dano, nunca a chance de crítico, então o RNG e o
`critChance()` continuam intactos. A IA (`ai.js`) já desconta a resistência e já sabe que um
golpe bruto ainda causa dano na esquiva.

As fichas já existentes (`json/personagens.json`) **não** foram marcadas com essas opções:
elas continuam como estão. Para usar as mecânicas, edite/crie o personagem no Criador.

### Habilidades escaladas por atributo

Além do ATK, uma habilidade pode ganhar **dano extra** da **vida máxima** ou da **esquiva**
de quem a lança. No Criador, os campos ficam ao lado de Vingança, na ficha da skill:

- `hpScale` — "Dano extra: % da SUA vida máxima" (0 a 20%). `5` vira `0.05`: cada golpe
  soma 5% da vida máxima de quem ataca. É a vida de **quem bate**, não a do alvo; para
  dano baseado na vida perdida do alvo existe o Juízo (`missingHp`).
- `evaScale` — "Dano extra: % da SUA esquiva" (0 a 20%). Usa a **esquiva final** (inclui
  buffs): 5% de 60 esquiva = 3 de dano. Não é "2 por ponto", para não explodir o dano
  de quem investiu muito em esquiva.

A base do golpe é `ATK × mult + vidaMáx × hpScale + esquiva × evaScale`, mais os extras
explícitos (Bruto, Juízo e Vingança). O teto de 20% em cada escala mantém o ATK como eixo:
com 10 de ATK, `mult: 0.2` e `hpScale: 0.05` numa ficha de 30 de vida, o dano é
`2 + 1,5 = 3,5` — um reforço, não um multiplicador solto. Valores antigos de save
acima de 20% são automaticamente limitados a 20%. A IA (`dmgOf`) usa a mesma regra, e as
descrições automáticas mostram os selos `🩸 Vida máx.` e `🌀 Esquiva`.

Para cura, o Criador (e o Criador de Artefatos) tem um **cartão único**, `heal_scaled`,
com a base escolhida num campo:

- `base: 'atk'` — % do ATK de quem usa (respeita buffs percentuais de ATK);
- `base: 'self'` — % da vida máxima de quem usa;
- `base: 'target'` — % da vida máxima de quem recebe.

O cartão também aceita `+ HP fixo extra` e `team: true` (cada aliado vivo é curado pela
própria base; no modo ATK, continua valendo o ATK de quem lança). Os efeitos antigos
`heal`, `heal_team`, `heal_max` e `heal_target_max` continuam sendo lidos de fichas
salvas, mas não aparecem mais no menu "Adicionar efeito" — use o cartão único.

Para buffs em porcentagem, o efeito `stat_pct` (`atk`, `crit` ou `eva`) multiplica o
atributo base por `1 + valor/100` durante a duração, usando os mesmos `mult` que a
Resistência a crítico e os outros modifiers já usam. O `stat` continua existindo para
buff/nerf em valor fixo. A IA avalia o ganho percentual como o ganho fixo equivalente no
atributo, e a descrição deixa claro que o multiplicador é sobre o base. O snapshot da luta
agora carrega esses multiplicadores (`mult`), então a HUD mostra o selo do atributo com o
percentual (por exemplo `⚔️+20%`) e já exibe o atributo efetivo — antes só o bônus fixo
aparecia e o buff percentual passava despercebido na tela.

Nenhuma ficha de `json/personagens.json` foi alterada: as escalas e os efeitos novos só
entram quando você os configura no Criador. `node test/stat-scaling.test.mjs` cobre o
motor, a IA, a normalização, as descrições e a presença dos campos no Criador.

### Reação a crítico

O motor tem um hook `onCrit` que avisa **todos** os modificadores das duas equipes quando
um crítico acontece em qualquer lugar da luta (`damageFighter` → `notifyCrit`). Ele não mexe
em RNG nem em chance: só observa o fato. Duas coisas usam esse gancho:

- **Mecânica de chefe `crit_react`** — declarada em `mechanics` no JSON do chefe, ao lado de
  `phase`/`pulse`/`enrage`. `when` escolhe o gatilho: `taken` (padrão, reage quando o chefe
  **leva** o crítico), `dealt` (quando ele crita) ou `any` (**qualquer** crítico da luta,
  independente de quem levou dano). Aceita `reflect` (fração do dano devolvida, só em `taken`),
  `effects` (qualquer efeito do `effects.js`), `banner`, `hpBelow`, `max`, `cooldown`,
  `onlyUnresisted` e `effectsTarget`:

      { "type": "crit_react", "banner": "💢 SANGUE FERVENDO",
        "reflect": 0.3, "hpBelow": 0.5, "max": 2, "effectsTarget": "self",
        "effects": [{ "type": "heal", "value": 10 }] }

  Roda com `order: 20`, depois de guarda (10) e `crit_resist` (15): reflexo e cura usam o dano
  **já reduzido**, então quem investiu em resistência não é punido por isso. Golpes brutos nunca
  critam e, portanto, **não disparam** a reação. Com `when: 'any'`, use `effectsTarget: 'critter'`
  para mirar sempre **quem criticou**, mesmo que o dano tenha ido para outro lutador.

- **Evento de artefato `any_crit`** — no Criador de Artefatos, em *Quando acontecer algo*,
  escolha *Quando ALGUÉM crita*. Dois campos independentes:
  - **Gatilho (`when`)**: `any` (padrão, qualquer crítico da luta), `dealt` (só quando o
    **dono crita**) ou `taken` (só quando o **dono leva** um crítico).
  - **Mirar (`critTarget`)**: `critter` (padrão, quem criticou), `victim` (quem levou o crítico)
    ou `owner` (o dono do artefato).

  São coisas diferentes: o gatilho decide *se* a reação acontece; o Mirar decide *quem* recebe o
  efeito. Com `dealt` + `critter`, se o dono criticar, o efeito volta para ele. O dano gerado é
  direto (sem crítico), então não há recursão.

**Quem manda no alvo é o gatilho, não o efeito.** `runEffects()` recebe `forceTarget: 'foe'` e
usa o alvo escolhido por `effectsTarget` / `critTarget`, ignorando o `target` salvo em cada
efeito (inclusive `damage` com alvo "inimigo" ou `heal` com alvo "você"). Por isso o Criador
oculta o campo *Alvo* do efeito quando o evento é `any_crit`.

Os avisos na arena são `💢 REAÇÃO!` (pop), `💢 REAGIU AO CRÍTICO!` (tag) e a linha de log.
Nenhum artefato pronto foi adicionado em `json/auxiliares.json`: monte o seu no Criador.

### Ajustes nos chefes da Caçada

- **Nerf de dano e agressividade** — os 6 chefes do Boss Hunt e as 5 formas verdadeiras do
  Capítulo 2 tiveram ATK base, bônus de fase, multiplicadores, cargas, drenos e reflexos
  reduzidos; pulsos/fúrias foram espaçados. A Ascensão agora dá `+1%` de ATK por vitória
  (teto `+15%`, antes `+30%`) e `+3%` de ATK por nível médio (antes `+5%`). Chefões usam
  `bossAiLevel()` (`js/core/ai-levels.js`): reagem mais devagar, pensam menos e erram mais —
  a IA dos combates normais continua intacta. Aleph perdeu a reação relâmpago (220–520ms),
  mas segue usando dispel/invocação com inteligência.
- **Atordoamento** — todo lutador marcado como `boss: true` entra imune a `stunned` desde o
  primeiro segundo, sem depender de fase. Vale para a Caçada, os chefes da Crônica e os guardiões
  de Dominação (`js/engine/mechanics.js`). Lutadores normais continuam atordoáveis; as imunidades
  por fase dos chefes seguem valendo para os outros efeitos.
- **Piso de dificuldade** — a vida do chefe não começa mais em 40% quando você vai sozinho:
  `BOSS.hpTeam` agora é `0.80 / 1.00 / 1.20` para 1/2/3 lutadores (antes `0.40 / 0.70 / 1.00`).
  As fichas de `json/bosses.json` mantêm a vida base (180 a 260) e tiveram o ataque reduzido
  no nerf acima. O time ainda escala com o número de caçadores, mas a diferença entre ir
  sozinho e ir em trio deixou de transformar a luta em Formalidade.
- **Ganesha** — a Prece deixou de ser o espelho dele: cura caiu de 12 para 3 e ganhou recarga de
  14s; os golpes (Solar, Investida, Julgamento) foram rebalanceados para baixo no nerf de dano.
  O pulso de cura também espaçou (26s) e a fase da metade da vida cura só 5. O aquecimento termina
  aos 60% de vida em vez de 65%. A causa esquisita da IA também foi corrigida: skills de custo
  0 (a Tromba) não viram mais "dano por energia infinito" e não inflam o valor de
  Pressa/Eficiência. A Tromba Purificadora deixou de ser área grátis: custa 18, tem recarga de
  12s e só limpa um alvo. A Investida (10s) e o Julgamento (18s) também ganharam recarga própria,
  então os golpes em área não chegam em sequência.
- **Recarga de habilidade** — qualquer skill aceita `cooldown` (em segundos) na ficha. O motor
  bloqueia o uso até a recarga terminar e a IA nem chega a considerar a skill enquanto ela está
  esquentando. A energia gasta continua voltando normalmente; só o slot fica indisponível.
- **Cthulhu** — Dilatação Temporal aparece aos 24s e repete a cada 42s (rouba 14 de energia, trava
  por 2s); Destruição Temporal aos 34s e a cada 52s. As três skills têm recarga própria
  (9s / 12s / 20s) e efeitos de trava curtos. Com a Ascensão no teto, `pulseMult: 0.75` encurta
  os pulsos em ~25% (42s → 32s): ele só aperta de verdade no fim da progressão.
- **Mefyst** — `rift` com dreno passivo (3 HP + 0,6% da vida máxima e 5 energia a cada 3s,
  inclusive durante o aquecimento), skills com **Juízo** (`missingHp`) e **Vingança**
  (`vengeance`), e uma fase de Último Suspiro abaixo de 15% que concede **imortalidade por 5s**,
  pressa e energia. Um pulso com `stopAbove: 0.15` continua batendo enquanto ele está nessa fase,
  mas a cada 5s (antes 3s). A fase genérica agora aceita `effects`, normalizados como os de `pulse`.
- **Rei Demônio** — o ataque base caiu para 6 e a pressão ofensiva foi suavizada: a Coroa em
  Carga avisa por 3s e bate 120% do ATK + 2 (a cada 24s), a Ceia drena 20% em vez de 40%, a
  postura púrpura devolve 15% em vez de 30%, e o enrage começa aos 90s. O `crit_react` continua
  (Coroa Sanguínea: reflexo de 15%, área, dreno e vulnerabilidade), mas responde no máximo a cada
  8s. É dano direto, sem reação em cascata.
- **Mandragora** — mecânica `armor` com `reduction: 30` e `suspendedBy: 'engulf'`. A pele de
  cascalho reduz 30% de todo o dano recebido, mas some enquanto a goela está aberta. Somado ao
  `takenMult: 2` da engolhida, ela passa a levar o dano **cheio dobrado** durante os 7s e volta
  aos 30% de redução quando a arena respira. A mecânica `armor` é genérica: `suspendedBy` aceita
  qualquer tipo de mecânica que exponha `data.active === true`.

### Ajustes nos campeões do Coliseu

- **Colosso Glacial** — o problema era a soma de Silêncio Arcano (sem buffs), aura de −20% de
  regeneração e dois congelamentos de 50 energia (pulso a cada 22s + Era Glacial spamável).
  Agora a aura é de −10%, a Tempestade de Gelo vem aos 16s e se repete a cada 28s, e tanto o pulso
  quanto a Era Glacial tiram **20** de energia (era 50). A Era Glacial custa 70 e tem recarga de
  18s; a ficha caiu para 42 HP e 12 ATK. O chefe continua sendo o campeão do controle de energia,
  mas deixa de travar o time o jogo inteiro.
- **Congelar configurável** — o efeito `freeze_half` aceita `value` (padrão 50, sem mudança para
  quem já usa). O motor, a IA e a descrição leem o valor da ficha, então campeões podem congelar
  menos sem criar um efeito novo.
- **Conde Carmesim** — o dreno da Sede de Sangue caiu de 30% do ATK a cada 16s para 20% a cada
  20s, o Banquete Sombrio rouba 40% do dano (antes 60%) e o frenesi dá +10 de crítico (antes +15).
- **Banshee Uivante** — o Lamento drena 20 de energia (antes 25) e passou para cada 18s (antes 14s).

### A Crônica (enredo do Modo História)

Cada mundo tem um **fluxo**, a história que deveria acontecer. Algo está interferindo nisso e
corrompendo tudo: os mesmos nomes voltam fora de ordem, o passado se repete antes de acontecer.
Os **arautos** são a boca dessa distorção (às vezes são a própria fonte). Vencer o chefe de um
arco não é só passar de fase — é recolocar aquele trecho da Crônica no lugar certo. O texto
fica em `js/data/chronicle.js` (`CHRONICLE` + helpers `heraldsOf`, `heraldsAtStage`,
`heraldForBoss`, `trueFormOf`, `worldsWithTrueForm`); não altera regra de batalha nem progressão.

| Mundo | Arauto(s) | Natureza da distorção | Rosto visível na luta |
|---|---|---|---|
| Azaroth | **Behemoth** | meio anjo, meio demônio — a mistura dos dois lados, uma força que desafia a lógica | Rei Demônio |
| Silversword | **Asmotheus** | o rei virou monstro por amor e matou os sete maridos da esposa; maldição, fraqueza e chamas | Conselho Oligarca (escravo dele) |
| Midgard | **Mefyst** | ser interdimensional que devora a energia vital de planetas; adorado como símbolo da energia sombria, abre rupturas que corrompem quem cruza para Trevas | Senhor da Energia Sombria (adorador) |
| Tales of Sabath | **Cthullu** (tempo) e **Nidere** (Limbo) | o tempo recua um segundo e o Limbo respira na fresta das redomas | Mestre de Umbra / Guardião da Redoma |
| Sombra do Condor | **Belzebu** | a corrupção que já sabe o desfecho e reescreve as pistas | O Condor |
| Tellus | — (sem arauto por enquanto) | fluxo intacto; nenhum arauto identificado | — |

A lore aparece em: cartões de mundo e painel "A DISTORÇÃO" em `pages/historia.html`
(inclusive "FLUXO RESTAURADO" ao zerar o mundo), aviso no preview da fase e no seletor
(`js/pages/seletor/intro.js`), linha de "arauto recua / fluxo restaurado" na tela de vitória
(`js/modes/story.js`) e tag + `lore` no cartão do Boss Hunt (`pages/boss-hunt.html`).
As fichas dos chefes continuam com seus nomes de sempre — o arauto é a camada narrativa por
trás deles (`bossIds` liga o arauto ao chefe da História e ao do Boss Hunt). O campo `lore`
de `json/bosses.json`, que antes não era lido, agora aparece no cartão.

#### Boss fights da Crônica

Os chefes da História deixaram de ser "3 inimigos comuns com um nome diferente": as fases de
chefe agora usam o **mesmo motor do Boss Hunt** (`bossMatch`), com um lutador só, cartão de chefe,
fases e mecânicas próprias. As recompensas e a progressão continuam sendo do Modo História
(`storyGameOver`), não do Boss Hunt — não há ascensão nem poeira estelar por aqui.

- **Capítulo 1** — fases **5, 10, 15 e 20** viram boss fight. O inimigo é o **arauto usando a
  máscara visível do arco** (Zarg, Gladus, Cavaleiro de Valmont, Rei Demônio em Azaroth; e os
  equivalentes dos outros mundos). IA 2–3, HP e ATK escalados a partir da ficha do NPC. As
  mecânicas seguem a diretriz de cada mundo: aura/contra-ataque e imps em Azaroth, maldição/
  fraqueza/chamas e imaterialidade em Silversword, dreno e rupturas em Midgard.
- **Capítulo 2** — só a **fase 20**. A máscara cai e entra a **criatura verdadeira**:
  `true_behemoth`, `true_asmotheus`, `true_mefyst`, `true_cthullu` e `true_belzebu`.
  IA Mestre (4) e ficha nova. Behemoth é tank com carga evitável e fases Luz/Trevas; Asmodeus
  é um debuffer imaterial que exige Dispel recorrente; Mefyst drena e invoca corrompidos de
  outros mundos para Trevas. **Tellus não tem Capítulo 2** — sem arauto, não há forma verdadeira.

As fichas ficam em código em `js/data/story-bosses.js` (`ARCO_BOSS_FIGHTS`, `TRUE_FORMS` e
`storyBossCard()`), e não em `json/bosses.json`: assim não aparecem na seleção do Boss Hunt
(que continua com seus 6 chefes) e não dependem de `fetch`. Os metadados narrativos da criatura
real (`trueForm` por mundo, com `reveal`) ficam em `js/data/chronicle.js`, aparecem no painel
do mundo, no preview da fase e na tela de vitória, além do aviso "⚔️ BOSS FIGHT" no seletor.

### Eventos sazonais

`pages/eventos.html` (ícone na topbar e botão 🎄 no menu inicial) lista os eventos ativos
pela data do aparelho e abre o detalhe com mapa, 60 fases, chefes, loja e baú próprios. O Natal
vive em `js/data/seasonal-events.js` e ocupa a janela `20/12` a `06/01`, atravessando o
Ano Novo. Fora da janela, `?preview=natal` abre apenas a vitrine (mapa, chefes e prêmios);
as fases, a loja e o baú ficam bloqueados até a data de abertura.

O progresso fica em `pocketStory.eventos.<id>` (sincroniza junto com a conta, sem nova
regra Firestore) e nunca toca os mundos do Capítulo 1/2. As fases reaproveitam o motor
do Modo História via `seasonalId`, com fundo, HP de chefe e recompensas próprios.

O mapa tem **60 fases em 12 arcos de 5**, divididas em três tiers: **1–20 Fácil** (IA 1),
**21–40 Médio** (IA 2) e **41–60 Endgame** (IA 4/Mestre). Há chefes reforçados nas fases
10, 20, 30, 40 e 50; a **fase 60 é a batalha final contra o Papai Noel**, com ficha própria
(`papai_noel`), vida reforçada e habilidades de saco de presentes, chicote das renas e
queima/sangramento em área. Essa ficha vive só no código do evento e é injetada no catálogo
da luta por `seasonalExtraCatalog()` — nada é escrito no Firestore. Cada arco tem **5 NPCs
distintos** para que as 5 fases usem trios diferentes (antes eram 4 mobs e a 5ª fase repetia a
1ª); os NPCs natalinos próprios aparecem em vários arcos e os NPCs de Midgard completam tipos e
funções. Os inimigos comuns vêm de NPCs existentes misturados com os personagens natalinos do
Criador, então dá para enfrentar (e, primeiro, depois comprar) quem é exclusivo do evento. O
Papai Noel colecionável (baú) tem stats de lendário equilibradas (120 HP/15 ATK); como chefe
da fase 60 recebe `hpMult: 4.0`, chegando a ~1040 de HP. A força usa `enemyG = 24 + n * 8`
(no fim, 504), separada das recompensas.

Os personagens exclusivos são cadastrados no próprio Criador: marque **Evento** e escolha
o evento em **Evento específico**. A ficha sai com `obtencao: ['evento']` e `eventId`,
então não aparece em baú normal, time inicial, História nem Coliseu. A emboscada e o
minichefe da História usam `personagensDeEventoGenerico()` (`js/core/acquisition.js`),
que descarta qualquer ficha com `eventId`: o personagem só pode cair no baú do
próprio evento. O baú lê esse pool dinamicamente — não existe lista fixa no evento, e o banco
continua sendo a fonte principal do catálogo (o JSON local só entra se o banco falhar por
completo). Fichas com `shopOnly: true` ficam fora do baú: só a loja entrega. Hoje a Loja de
Natal vende SÓ skins — os personagens (inclusive o Papai Noel) saem do Baú de Presentes.

Toda a economia do evento usa **Cristal Dimensional** (`💎`, `dimensionalCrystals` no
perfil): fases, chefes, repetidos, Baú de Presentes e a nova **Loja de Natal**. Cada
vitória primeira vez paga 20 💎 (fácil), 40 💎 (médio), 80 💎 (endgame) ou 200 💎 na fase
final; vitórias repetidas pagam 30%. No total, as 60 fases rendem **2.920 💎** na primeira
passada (400 + 800 + 1.520 + 200) e **876 💎** numa repetição completa (30%). O Baú de
Presentes custa 200 💎 e sorteia: **comum 20%, raro 30%, épico 15%, lendário 5%, moedas 20%
(500 moedas) e carvão 10%** — quando falta alguma raridade no catálogo, os pesos são
renormalizados entre o que existe. A loja (`seasonalShopItems()` e `buySeasonalSkin()` em
`js/modes/seasonal.js`) vende SÓ skins natalinas pelo mesmo Cristal (a compra chama
`grantSkin()` e a skin já é ativada se o dono estiver na coleção); personagens vêm do baú.
Moedas e poeira estelar não são gastas no evento; a única exceção é o prêmio de 500 moedas
que pode sair do baú. O saldo sincroniza junto com a conta, sem nova regra Firestore.

No **Criador de Skins**, o campo **Evento específico** grava `eventId` na skin. Com ele,
ela sai da página Skins (onde só aparece depois de comprada, para ativar/desativar) e passa
a ser vendida apenas na loja daquele evento, pelo mesmo preço agora em 💎. `getSkins()`
carrega essas skins em `pages/eventos.html`, e `seasonalShopItems(ev, catalog, skinCatalog)`
monta a vitrine só com as skins do banco marcadas para o evento (nada embutido no código);
`buySeasonalSkin(ev, id, skinCatalog)` compra com Cristal Dimensional.

A capa do Natal fica em `img/eventos/natal.jpg` (640×260) e o fundo da arena em
`img/eventos/natal-bg.png` (960×540), registrado como `evento-natal` em `js/data/arena-bg.js`.

### Convenção das páginas

As páginas em `pages/` usam `<base href="../">`, então dentro delas caminhos como
`CSS/meta.css`, `img/...`, `json/...` e `js/...` são relativos à **raiz**.
Links entre telas usam `pages/nome.html`. A navegação feita por JS
(`location.href`) também aponta para `pages/nome.html`; apenas o menu inicial é `index.html`.

### Controles: teclado e controle de videogame

A batalha aceita teclado (configurável em `pages/controles.html`, salvo em `localStorage`
`pocketKeybinds`) e **controle de videogame** pela Gamepad API (`navigator.getGamepads()`).
O mapeamento e a leitura pura ficam em `js/core/gamepad.js` (configuração em `localStorage`
`pocketGamepad`); o polling e a integração com a interface ficam em `js/ui/ui-gamepad.js`,
carregado em todas as páginas.

- **Padrão (controles com mapeamento padrão Xbox/PlayStation):** A/✕, B/○, X/□ e Y/△ acionam
  Habilidade 1, Habilidade 2, Habilidade 3 e Artefato; LB/RB (L1/R1) trocam para o aliado
  anterior/próximo, pulando mortos e aliados no Limbo. Os botões entram pela mesma porta dos
  cliques do HUD (`triggerBattleAction` em `js/ui/ui-keyboard.js`), inclusive roubo, cópia e
  transformação com escolha.
- **Menus e janelas de escolha:** o D-pad ou o analógico esquerdo move o foco, A/✕ confirma e
  B/○ volta/fecha. Nas janelas de escolha da batalha (roubo, transformação, ficha e fim de jogo)
  o foco fica preso à janela. A leitura usa borda de pressionamento (segurar não repete a ação)
  e zona morta de 0,55 no analógico.
- **Configuração:** a página ⚙️ Controles mostra o status do controle conectado, permite
  remapear cada ação (clicar no botão e apertar o botão do controle), ativar/desativar o controle
  e restaurar o padrão. Em controles sem `mapping: 'standard'`, o rótulo exibe o número do botão.
- **Sem Gamepad API (Node/testes ou navegador antigo):** o módulo é no-op e não quebra o jogo.
  `node test/gamepad.test.mjs` cobre mapeamento, armazenamento, leitura por borda, D-pad/analógico,
  a porta da batalha e a presença do módulo nas páginas.

### Áudio da batalha e trilhas

`js/audio/audio.js` gera os **efeitos** com a Web Audio API. Impactos, críticos, fogo, vento,
gelo, cura, buffs, invocação/corrupção, Dispel, troca de fase e vitória/derrota saem dos eventos
do `Battle` no host; no PvP online o convidado reconstrói os mesmos sons a partir dos `cues` e
dos deltas de HP do snapshot (sem duplicar).

As **músicas** são arquivos MP3 em `audio/music/` (Pixabay Content License — uso comercial, sem
atribuição), reproduzidos em loop e integrados ao volume/mute globais:
- **Boss Hunt**: `boss-multi.mp3`, `boss-dark-fight.mp3` e `boss-to-the-death.mp3` (um por chefe).
- **Batalha (História, IA, Coliseu e PvP)**: `battle-heroic-orchestra.mp3`, `battle-apalon.mp3`,
  `battle-epic.mp3` e `battle-heroic.mp3`, escolhidos pelo tema do mundo/modo.
- **Tela inicial** (`index.html`): `menu-pixel-art.mp3`.
- **Coleção, Treinador e menus**: `menu-8bit-warriors.mp3`.
- **Vitória em batalha**: `victory-pixel.mp3`.

Os temas procedurais de `THEMES` continuam no módulo como fallback (quando não há
`HTMLAudioElement` ou o arquivo falha), e os testes em Node seguem sem tocar arquivos.

Os golpes passam por um compressor no barramento de efeitos e usam transiente curto com saturação
(WaveShaper) para soar como pancada. Regeneração, dreno, roubo de vida e fontes parecidas tocam um
fio discreto e espaçado, não o acorde cheio a cada tick. Na Boss Hunt cada chefe tem uma voz
sintetizada própria: o rugido toca ao entrar na luta (ou no primeiro gesto, se o navegador ainda
estava travado) e um grunido curto marca banners de fase/transformação.

O navegador só permite áudio depois de um gesto: o `AudioContext` e as trilhas em MP3 são
iniciados no primeiro clique ou tecla. Na arena, os controles `🔊/🔇` e a barra de volume ficam
ao lado de `✨` (efeitos visuais) e `⌨️` (teclas); nas páginas de menu eles são injetados
automaticamente no canto inferior direito. Volume e mute são salvos no `localStorage`.
Sem `window`/`AudioContext` (Node), o módulo é no-op e os testes continuam passando.

### Sync seguro entre versões (schema + lápides)

O documento `jogadores/{uid}` agora carrega `schema` (`SAVE_SCHEMA = 2` em
`js/data/cloud-sync.js`). As regras do Firestore (`firestore.rules`) recusam um update cujo
`schema` seja menor que o da nuvem: depois que um cliente novo grava o save, um cliente antigo
(que não manda `schema`, ou manda um número menor) recebe `permission-denied` em vez de
sobrescrever o documento inteiro. Documentos legados (sem `schema`) continuam aceitando
escritas antigas até a primeira gravação nova — a migração não tranca ninguém para fora.
No sentido inverso, `loadFor()` mostra a tela **"Atualize o jogo"** e não carrega nem envia
quando a nuvem tem um `schema` maior do que o cliente conhece; `doPush()` também bloqueia e
avisa. **Toda mudança estrutural do save deve subir `SAVE_SCHEMA`.**

`profile.graves` é o cemitério de lápides: `{ "tipo:id": horário }` (ex.: `world:terra-2`,
`variant:algo`). Os helpers vivem em `js/core/graves.js` e `save.js` exporta `bury(tipo, id, at)`
e `isBuried(tipo, id, at)`. A união no merge é sempre pelo maior horário e nunca remove uma
lápide; as regras do Firestore também exigem que lápides já existentes não sejam removidas nem
alteradas. Isso impede um cache/aparelho antigo de ressuscitar algo perdido, consumido ou
destruído (mundos/variantes de Incursões, por exemplo).

Os merges (`mergeProfileCounters` / `mergeProfileForPush`) preservam campos que só um dos lados
conhece (`fillMissingKeys`), mantêm campos extras do personagem do lado vencedor, unem `skins`,
`transcendence` e `aux` e fazem `mergeStory` crescer também em booleanos e listas — um cache
antigo não apaga seções novas do perfil. Limitação conhecida: moedas/cristais entre dois
aparelhos com o mesmo `schema` continuam decididos pelo lado mais novo (não há ledger de
carteira).

**Dominação e Fortaleza** têm sincronização própria além do schema do perfil:

- O documento público `bases/{uid}` grava `v: BASE_SCHEMA` (`BASE_SCHEMA = 2` em
  `js/data/cloud-sync.js`). As regras recusam create/update do dono com `v` menor que o da
  nuvem (documentos legados sem `v` valem 0 até a primeira gravação nova); a claim de terceiros
  continua restrita a `claims` e não é afetada.
- No perfil, o cofre é decidido por `base.vaultAt` (maior horário vence; empate fica com o lado
  vencedor e sem marca vale o comportamento antigo). Cada defesa estrutural usa
  `base.defenseAt[id]`, inclusive remoções como lápide. Em territórios, `stateAt` entra no
  horário do estado e `lostTerritories` é a lápide de perda: reconquista posterior supera a
  lápide mesmo com o relógio atrasado.
- Invasões: `raids` só sobe, `raidLog` é unido sem duplicar (máx. 10, mais novo primeiro),
  `lastNpcRaidAt` é o máximo, `lastCatchup` mais novo vence e `pendingNpcRaid`/`lastCatchup:
  null` do lado vencedor não ressuscitam um aviso antigo.
- Artefatos perdidos gravam a lápide `auxLost:<id>` e recuperados `auxRecovered:<id>`; o merge
  da base tira artefatos perdidos de `carry`, `vaultAux`, `exposed` e `defenseAux` (a
  recuperação mais nova limpa a perda). A coleção `profile.aux` é unida.

Testes: `node test/cloud-sync.test.mjs`, `node test/save-sync.test.mjs`,
`node test/domination.test.mjs`, `node test/fortaleza-aux.test.mjs` e
`node test/rules-static.test.mjs` (publicar as regras com `npm run deploy:rules`).

## Testes (sem navegador)

    npm test           # motor: 20 testes + simulação de 300 partidas IA x IA (usa seu json/ se existir)
    npm run test:ui    # liga game.js + UI num DOM simulado e joga contra a IA (baixa o jsdom)

Se o PowerShell bloquear o `npm`, rode direto:

    node test/engine.test.mjs
    node test/boss-hunt.test.mjs
    node test/coliseu.test.mjs
    node test/wild.test.mjs
    node test/view-state.test.mjs
    node test/arena-bg.test.mjs
    node test/audio.test.mjs
    node test/gamepad.test.mjs
    node test/bruto.test.mjs
    node test/crit-react.test.mjs
    node test/awaken.test.mjs
    node test/stat-scaling.test.mjs
    node test/acquisition.test.mjs
    node test/chest-pool.test.mjs
    node test/seasonal-events.test.mjs

## Dados

`js/data/catalog.js` é a fonte única. O BANCO manda (2 tentativas, 8s cada); o JSON só entra se o
banco falhar por completo (ou vier vazio), e o seletor avisa na tela quando isso acontece.

## Não existem mais (não copie)

combat.js combat-status.js combat-drops.js combat-summon.js auxiliares.js network.js ai-brain.js ai-mode.js
