// js/pages/fx-catalog.js — catálogo completo de efeitos compartilhado pelos criadores
// (fichas, Transcendência e auxiliares). Mantém o mesmo formato do criador principal:
//   g: grupo da lista | icon/label: como aparece | target: alvo padrão
//   p: parâmetros. t: num | sel | txt | chk | area | fxlist | group
import { normalize } from '../engine/effects.js';
import { describeEffect } from '../engine/describe.js';

const N = (key, label, def, o = {}) => ({ key, label, t: 'num', def, ...o });
const S = (key, label, options, def) => ({ key, label, t: 'sel', options, def });
const X = (key, label, def, o = {}) => ({ key, label, t: 'txt', def, ...o });
const C = (key, label, o = {}) => ({ key, label, t: 'chk', def: false, ...o });
const DUR = (def) => N('duration', 'Duração (s)', def, { req: true });
const TG = S('target', 'Alvo', [['self', 'Em si'], ['enemy', 'No inimigo']], 'self');
const TGE = S('target', 'Alvo', [['self', 'Em si'], ['enemy', 'No inimigo']], 'enemy');
const A = (key, label, def = '') => ({ key, label, t: 'area', def });
const CURA_BASE = [['atk', 'ATK de quem usa'], ['self', 'Vida máxima de quem usa'], ['target', 'Vida máxima de quem recebe']];

export const FX = {
    heal_scaled:  { g: 'Cura e energia', icon: '💚', label: 'Cura escalada (ATK / vida sua / vida do alvo)', target: 'self',
                    hint: 'Um cartão para os três tipos de cura: escolha a BASE, a porcentagem e, se quiser, um HP fixo extra. "Equipe inteira" usa a base de cada aliado (no ATK, usa o ATK de quem lança).',
                    p: [S('base', 'Base da cura', CURA_BASE, 'atk'),
                        N('percent', '% da base', 25, { req: true, nz: true }),
                        N('value', '+ HP fixo extra', 0),
                        C('team', 'Curar a equipe inteira')] },
    heal:         { g: 'Cura e energia', icon: '💚', label: 'Cura (legado)', target: 'self', legacy: true, any: ['value', 'atkPercent'],
                    p: [N('value', 'HP curados', 10), N('atkPercent', '+ % do ATK', '')] },
    heal_team:    { g: 'Cura e energia', icon: '💞', label: 'Cura da equipe (legado)', target: 'self', legacy: true, p: [N('value', 'HP por aliado vivo', 10, { req: true })] },
    heal_max:     { g: 'Cura e energia', icon: '💚', label: 'Cura em % da vida máxima de quem usa (legado)', target: 'self', legacy: true,
                    p: [N('value', '% da vida máxima', 25, { req: true })] },
    heal_target_max: { g: 'Cura e energia', icon: '💞', label: 'Cura em % da vida máxima de quem recebe (legado)', target: 'self', legacy: true,
                    p: [N('value', '% da vida máxima', 25, { req: true }), C('team', 'Cura a equipe inteira (cada um pela própria máxima)')] },
    regen:        { g: 'Cura e energia', icon: '🌿', label: 'Regeneração (cura contínua da equipe)', target: 'self',
                    p: [N('value', 'HP por pulso', 4, { req: true }), N('every', 'A cada (s)', 2), DUR(10)] },
    energy:       { g: 'Cura e energia', icon: '⚡', label: 'Energia (negativo tira)', target: 'self', p: [TG, N('value', 'Quantidade', 10, { req: true, nz: true })] },

    stat:         { g: 'Atributos e buffs', icon: '📊', label: 'Alterar atributo (buff/nerf)', target: 'self',
                    p: [S('stat', 'Atributo', [['atk', 'Ataque'], ['crit', 'Crítico'], ['eva', 'Esquiva']], 'atk'), N('value', 'Valor (negativo = nerf)', 3, { req: true, nz: true }), DUR(8), TG] },
    stat_pct:     { g: 'Atributos e buffs', icon: '📈', label: 'Alterar atributo em % (multiplica o base)', target: 'self',
                    p: [S('stat', 'Atributo', [['atk', 'Ataque'], ['crit', 'Crítico'], ['eva', 'Esquiva']], 'atk'), N('value', 'Variação % (negativo = nerf)', 20, { req: true, nz: true }), DUR(8), TG] },
    haste:        { g: 'Atributos e buffs', icon: '⚡', label: 'Pressa (energia +75%)', target: 'self', p: [DUR(5)] },
    focus:        { g: 'Atributos e buffs', icon: '🎯', label: 'Foco (acertos garantidos)', target: 'self', p: [DUR(4)] },
    efficiency:   { g: 'Atributos e buffs', icon: '⚡', label: 'Eficiência (custo reduzido da equipe)', target: 'self', p: [DUR(6), N('value', 'Redução (%)', 25, { req: true })] },
    shield:       { g: 'Atributos e buffs', icon: '🔰', label: 'Escudo (bloqueia 1 golpe)', target: 'self', p: [DUR(5)] },
    guard:        { g: 'Atributos e buffs', icon: '🛡️', label: 'Guarda (reduz dano)', target: 'self', p: [DUR(5), N('value', 'Fração recebida (0 a 1; vazio = 0,5)', '')] },
    crit_resist:  { g: 'Atributos e buffs', icon: '🛡️', label: 'Resistência a crítico (só corta dano de crítico)', target: 'self',
                    hint: 'Enquanto durar, um ataque CRÍTICO causa 75% menos dano (padrão). Ataques normais continuam causando dano cheio.',
                    p: [DUR(6), N('value', 'Redução do dano crítico (%)', 75, { req: true })] },
    counter:      { g: 'Atributos e buffs', icon: '⚔️', label: 'Pose de contra-ataque', target: 'self', p: [DUR(2), N('value', 'Energia por golpe', 10), N('reflectAtk', 'Fração do ATK somada à reflexão (0 a 2)', 0.4, { placeholder: 'Ex.: 0.4' })] },
    bulwark:      { g: 'Atributos e buffs', icon: '🧱', label: 'Postura de muralha (acúmulos)',
                    hint: 'Cada golpe recebido acumula 1 carga. As cargas dão resistência e/ou dano extra; o golpe que gera a carga já recebe o bônus. Com "Revida", a muralha devolve parte do dano (já reduzido) ao atacante; "Energia por golpe" recarrega a barra. Dano direto não ativa nenhum dos dois.',
                    target: 'self',
                    p: [DUR(8), N('reducePerHit', '% de resistência por acúmulo', 8), N('maxStacks', 'Máx. acúmulos', 5),
                        N('maxReduce', 'Teto de resistência (%)', 60), N('dmgPerHit', '% de dano extra por acúmulo', 0),
                        N('healPerHit', 'Cura por golpe', 3), N('decayEvery', 'Perde 1 acúmulo a cada X s sem golpe (0 = nunca)', 0),
                        N('energyPerHit', 'Energia por golpe recebido (0 a 50)', 0, { placeholder: 'Ex.: 5' }),
                        C('refreshOnHit', 'Renova a duração a cada golpe'),
                        N('reflect', 'Revida: fração do dano recebido (0 a 2)', 0, { placeholder: 'Ex.: 0.35' }),
                        N('reflectAtk', 'Revida: fração do ATK somada (0 a 2)', 0, { placeholder: 'Ex.: 0.25' })] },
    protector:    { g: 'Atributos e buffs', icon: '🛡️', label: 'Protetor (divide o dano da equipe)', target: 'self',
                    hint: 'Enquanto ativo, parte do dano que qualquer aliado levar é desviada para você. Você também recebe menos dano.',
                    p: [DUR(6), N('share', 'Fração desviada para você (0 a 1)', 0.5, { placeholder: 'Ex.: 0.5' }),
                        N('reduce', 'Redução do dano em você (0 a 1)', 0.3, { placeholder: 'Ex.: 0.3' })] },
    protector_inverse: { g: 'Atributos e buffs', icon: '🪞', label: 'Reflexão (desvia dano ao oponente, reduz seu dano)', target: 'self',
                    hint: 'Enquanto ativo, parte do dano que a sua equipe sofreria é desviada para o oponente. Seu dano causado cai na mesma proporção da reflexão (ex.: 75% refletido = 25% de dano), com mínimo de 10%.',
                    p: [DUR(5), N('share', 'Fração desviada para o oponente (0 a 1)', 1, { placeholder: 'Ex.: 1' }), C('team', 'Vale para o time todo (inclusive a reserva)')] },
    intangible:   { g: 'Atributos e buffs', icon: '👻', label: 'Intangível (não pode ser atingido)', target: 'self',
                    hint: 'O time todo fica imune a TODO dano (inclusive veneno, chamas e dano da arena), efeitos hostis e interrupções. Só o Dispel remove. Em troca, a energia regenera mais devagar.',
                    p: [DUR(5), N('regenMult', 'Regen de energia (0,5 = metade)', 0.5, { placeholder: 'Ex.: 0.5' })] },
    cleanse:      { g: 'Atributos e buffs', icon: '✨', label: 'Purificar (tira os debuffs do time)', target: 'self', p: [] },

    stun:         { g: 'Debuffs e controle', icon: '⛔', label: 'Atordoar', target: 'enemy', p: [DUR(2)] },
    curse:        { g: 'Debuffs e controle', icon: '☠️', label: 'Maldição (energia pela metade)', target: 'enemy', p: [DUR(5)] },
    vulnerable:   { g: 'Debuffs e controle', icon: '💔', label: 'Vulnerável (+50% de dano)', target: 'enemy', p: [DUR(5)] },
    weak:         { g: 'Debuffs e controle', icon: '📉', label: 'Fraqueza (dano dele cai)', target: 'enemy', p: [N('value', 'Dano reduzido', 10, { req: true }), DUR(5)] },
    frostbite:    { g: 'Debuffs e controle', icon: '❄️', label: 'Gelo (−ESQ fixo, permanente)', target: 'enemy', p: [N('value', 'Redução de ESQ por aplicação (acumula, máx. 50% da ESQ base)', 10, { req: true })] },
    incuravel:    { g: 'Debuffs e controle', icon: '🚫', label: 'Incurável (bloqueia cura)', target: 'enemy', p: [DUR(5)] },
    blind:        { g: 'Debuffs e controle', icon: '🙈', label: 'Cegueira (acerto do inimigo −50%)', target: 'enemy', p: [DUR(5)] },
    nobuffs:      { g: 'Debuffs e controle', icon: '🚫', label: 'Bloquear buffs', target: 'enemy', p: [DUR(5)] },
    noswitch:     { g: 'Debuffs e controle', icon: '⛓️', label: 'Bloquear troca', target: 'enemy', p: [DUR(5)] },
    limbo:        { g: 'Debuffs e controle', icon: '🌑', label: 'Limbo (o alvo sai do jogo por um tempo)', target: 'enemy',
                     hint: 'O lutador sai da luta: não pode ser selecionado, atacado, curado nem receber efeitos, e não regenera energia. Enquanto está lá dentro, sofre um dano fixo pequeno a cada X s (padrão 1 a cada 1s; 0 desliga o dano). Outro aliado vivo assume na hora. Não funciona se for o último lutador jogável. Chefes também podem ir para o limbo (ignora imunidade a atordoamento).',
                     p: [DUR(5), N('value', 'Dano por pulso (fixo)', 1, { placeholder: 'Ex.: 1' }), N('every', 'A cada (s)', 1, { placeholder: 'Ex.: 1' })] },
    controle:     { g: 'Debuffs e controle', icon: '😵', label: 'Controle mental (o alvo ataca o próprio time; exige custo ≥ 40E)', target: 'enemy', minCost: 40,
                     hint: 'Fluxo: 2s ARMADO (o inimigo age e pode limpar) → trava: ofensiva dele cai na própria equipe e só lança skill de custo ≤ ao desta. Você paga: nada de habilidades enquanto durar, sua barra regenera metade e controle acaba se você trocar. Buffs/curas dele normais. Chefes imunes. É debuff — limpa com artefato.',
                     p: [DUR(10)] },
    repel:        { g: 'Debuffs e controle', icon: '💨', label: 'Empurrão (o inimigo da frente sai de campo; entra o próximo vivo dele e fica sem trocar por Xs)', target: 'enemy',
                     hint: 'Força a TROCA: o inimigo da frente sai, o próximo vivo da equipe dele assume. A vítima fica sem poder trocar pelo tempo de trava. Não funciona em chefes (sem reserva) nem em times sem ninguém vivo para render.',
                     p: [N('swapLock', 'Trava de troca (s)', 4, { req: true, nz: true })] },
    dispel:       { g: 'Debuffs e controle', icon: '🧹', label: 'Remover buffs do inimigo', target: 'enemy', p: [] },
    invert_buffs: { g: 'Debuffs e controle', icon: '🔄', label: 'Inversão (troca todos os buffs e debuffs entre você e o inimigo)', target: 'enemy', p: [] },
    swap_energy:  { g: 'Debuffs e controle', icon: '🔄', label: 'Trocar energia (cada um fica com a barra do outro)', target: 'enemy', p: [] },
    freeze_half:  { g: 'Debuffs e controle', icon: '❄️', label: 'Congelar (−50 de energia) — exige habilidade de custo ≥ 50E', target: 'enemy', p: [], minCost: 50 },
    freeze_total: { g: 'Debuffs e controle', icon: '🧊', label: 'Congelamento total (energia a 0)', target: 'enemy', p: [] },
    shock:        { g: 'Debuffs e controle', icon: '🔌', label: 'Choque (trava a energia)', target: 'enemy',
                    p: [DUR(5), N('every', 'A cada (s)', 2), N('lock', 'Trava (s)', 1), N('damage', 'Dano por choque', 1)] },

    toxic:        { g: 'Dano em cadeia', icon: '🦠', label: 'Veneno', target: 'enemy', p: [N('value', 'Dano/s fixo (vazio = 20% do dano causado)', ''), DUR(5)] },
    flames:       { g: 'Dano em cadeia', icon: '🔥', label: 'Chamas (dano contínuo, apaga escudos e impede cura)', target: 'enemy',
                    any: ['value', 'atkPercent'],
                    p: [N('value', 'Dano por pulso (fixo)', '', { placeholder: 'Ex.: 4' }),
                        N('atkPercent', '+ % do ATK por pulso', '', { placeholder: 'Ex.: 15' }),
                        N('every', 'A cada (s)', 1, { placeholder: 'Ex.: 1' }),
                        DUR(5)] },
    bleed:        { g: 'Dano em cadeia', icon: '🩸', label: 'Sangramento (atacar piora o próximo pulso)', target: 'enemy',
                    hint: 'Causa um pouco de dano por pulso. Quando quem está sangrando CAUSA DANO com uma habilidade, guarda uma fração do dano causado; vários ataques antes do pulso acumulam. No próximo pulso, esse total volta em dano a si mesmo. Esquiva, erro, buff e cura não arma; Purificar remove.',
                    any: ['value', 'atkPercent'],
                    p: [N('value', 'Dano por pulso (fixo)', '', { placeholder: 'Ex.: 3' }),
                        N('atkPercent', '+ % do ATK por pulso', '', { placeholder: 'Ex.: 10' }),
                        N('every', 'A cada (s)', 1, { placeholder: 'Ex.: 1' }),
                        N('selfPct', '% do dano do ataque que volta em si (0 a 100)', 20, { req: true }),
                        DUR(5)] },
    drain:        { g: 'Dano em cadeia', icon: '🩸', label: 'Drenar (só skill de Dano)', target: 'self', dmgOnly: true, p: [N('percent', '% do dano causado', 50, { req: true })] },
    lifesteal:    { g: 'Dano em cadeia', icon: '🩸', label: 'Roubo de vida', target: 'self', dmgOnly: true, p: [N('percent', '% do dano causado', 50, { req: true }), C('floor1', 'Garantir pelo menos 1 de cura')] },
    wound:        { g: 'Dano em cadeia', icon: '🩸', label: 'Ferida (corta vida máxima)', target: 'enemy',
                    p: [N('percent', '% da vida máxima cortada por aplicação', 5, { req: true, nz: true })] },
    damage:       { g: 'Dano em cadeia', icon: '💢', label: 'Dano direto / dano em si mesmo', target: 'enemy', any: ['atkPercent', 'value'],
                    p: [S('target', 'Alvo', [['self', 'Em si (custo)'], ['enemy', 'No inimigo']], 'self'),
                        N('atkPercent', '% do ATK', ''), N('value', '+ dano fixo', 4), N('min', 'Dano mínimo (padrão 1)', ''),
                        C('aoe', 'Em área (toda a equipe do alvo)'), C('nonlethal', 'Em si: nunca mata (deixa 1 de vida)'), C('pierce', 'No inimigo: ignora escudo')] },

    transform:      { g: 'Transformação', icon: '✨', label: 'Transformação total (vira outro personagem)', target: 'self',
                      hint: 'Modo "fixo" já convive com os outros dois: "inimigo da frente" vira quem está te encarando nesta batalha, e "escolha" abre uma lista com todos os participantes.',
                      p: [DUR(10),
                          S('intoMode', 'Personagem que você vira', [['fixed', 'Fixo (ID do catálogo)'], ['choice', 'Escolher um participante ao usar'], ['front', 'Copiar o inimigo à frente']], 'fixed'),
                          X('into', 'ID do personagem/forma (into)', '', { placeholder: 'Apenas para o modo fixo — ex.: char_08' })] },
    transform_form: { g: 'Transformação', icon: '🔮', label: 'Transformação parcial (ajusta a forma atual)', target: 'self',
                      hint: 'A forma dura o tempo escolhido e volta ao normal sozinha. Preencha só o que muda; campos vazios não alteram nada.',
                      p: [DUR(10),
                          { key: '__group_basic', label: 'Duração e bônus', group: true },
                          X('name', 'Nome na forma', '', { placeholder: 'Ex.: Gusttavo Oni (Desperto)' }),
                          X('image', 'Imagem na forma', '', { placeholder: 'Ex.: img/gusttavo_oni_desperto.png' }),
                          N('atk', 'Bônus de ATK (somado)', '', { placeholder: 'Ex.: 5' }),
                          N('crit', 'Bônus de Crítico (somado)', '', { placeholder: 'Ex.: 20' }),
                          N('eva', 'Bônus de Esquiva (somado)', '', { placeholder: 'Ex.: 10' }),
                          N('mult_dealt', 'Multiplicador de dano causado (mais ou menos)', '', { placeholder: 'Ex.: 1.5 = +50% / 0.5 = metade' }),
                          N('mult_taken', 'Multiplicador de dano recebido (mais ou menos)', '', { placeholder: 'Ex.: 0.5 = metade / 1.5 = mais dano' }),
                          N('mult_regen', 'Multiplicador de regeneração de energia', '', { placeholder: 'Ex.: 1.5 (150% do regen)' }),
                          { key: '__group_tick', label: 'Efeito periódico enquanto estiver na forma', group: true },
                          N('tick_every', 'A cada X segundos (0 ou vazio = nunca)', '', { placeholder: 'Ex.: 2' }),
                          { key: 'tick_effects', label: 'Efeitos aplicados a cada pulso', t: 'fxlist', def: [] },
                          { key: '__group_skill', label: 'Trocar habilidade durante a forma', group: true },
                          S('swap_slot', 'Slot da habilidade a substituir', [['', 'Não trocar nenhuma'], ['0', 'Slot 1'], ['1', 'Slot 2'], ['2', 'Slot 3 (a habilidade que ativa a transformação)']], ''),
                          X('swap_name', 'Nome da nova habilidade', '', { placeholder: 'Ex.: Massacre das Cem Garras' }),
                          N('swap_cost', 'Custo em energia', '', { placeholder: 'Ex.: 45' }),
                          S('swap_type', 'Tipo', [['dmg', 'Dano'], ['heal', 'Cura'], ['buff', 'Buff'], ['debuff', 'Debuff']], 'dmg'),
                          N('swap_mult', 'Multiplicador (dano ou cura)', '', { placeholder: 'Ex.: 0.5' }),
                          N('swap_hits', 'Golpes/hits', '', { placeholder: 'Ex.: 5' }),
                          N('swap_critBonus', 'Bônus de crítico (%)', '', { placeholder: 'Ex.: 10' }),
                          C('swap_bruto', 'Bruto (sem crítico/caixa, com dano extra no ATK)'),
                          N('swap_brutoAtk', 'Bruto: % do ATK extra', 25, { placeholder: 'Ex.: 25' }),
                          C('swap_aoe', 'Em área (atinge toda a equipe inimiga)'),
                          X('swap_desc', 'Descrição', '', { placeholder: 'Ex.: Rajada feroz de múltiplos golpes' }),
                          { key: 'swap_effects', label: 'Efeitos da nova habilidade', t: 'fxlist', def: [] },
                          { key: '__group_advanced', label: 'Avançado (opcional)', group: true },
                          X('role', 'Função/role', '', { placeholder: 'Ex.: Lutador' }),
                          X('types', 'Tipos/elementos', '', { placeholder: 'Ex.: Trevas, Fogo' }),
                          X('flags', 'Flags (separadas por vírgula)', '', { placeholder: 'Ex.: immune:stunned' }),
                          A('skillsJson', 'Substituir skills por slot (JSON)', '', { placeholder: '{"1": { "name": "...", "cost": 40, ... }}' })] },
    revert:         { g: 'Transformação', icon: '↩️', label: 'Reverter transformação (manual, opcional)', target: 'self',
                      hint: 'A forma já termina sozinha quando a duração acaba. Use isto só se quiser uma habilidade para encerrar a forma antes do tempo.', p: [] },

    summon:       { g: 'Especiais', icon: '🪆', label: 'Invocar boneco', target: 'self',
                    hint: 'Existem 5 tipos: Ataca junto (ataca quando você ataca), Revida (revida quando a equipe é atacada), Dispara sozinho (ataque periódico), Concede buff (dá buff à equipe enquanto vive) e Compartilha dano (tem HP e absorve parte do dano da equipe). Vida, intervalo, absorção e buff só valem nos modos correspondentes.',
                    p: [S('mode', 'Modo', [['assist', 'Ataca junto'], ['retaliate', 'Revida'], ['volley', 'Dispara sozinho'], ['buff', 'Concede buff à equipe'], ['shared', 'Compartilha dano da equipe']], 'assist'),
                        X('name', 'Nome', 'Boneco'), X('icon', 'Ícone', '🪆'),
                        N('atkPercent', '% do ATK por ataque (assist/retaliate/volley)', 50, { req: true }), N('value', '+ dano extra fixo', 0), DUR(15), N('attacks', 'Máx. ataques (vazio = sem limite)', ''),
                        N('hp', 'Vida do boneco (compartilha dano)', '', { placeholder: 'Ex.: 20' }), N('every', 'Dispara a cada X s (volley)', 3, { placeholder: 'Ex.: 3' }),
                        N('redirect', 'Fração do golpe absorvido pelo boneco (0 a 1)', 0.5, { placeholder: 'Ex.: 0.5' }), N('share', 'Fração do dano absorvido devolvido ao atacante (0 a 1)', 0.5, { placeholder: 'Ex.: 0.5' }),
                        { key: '__group_buff', label: 'Buff da equipe (só no modo Concede buff)', group: true },
                        S('buff_stat', 'Atributo do buff', [['', '(nenhum)'], ['atk', 'Ataque'], ['crit', 'Crítico'], ['eva', 'Esquiva']], ''),
                        N('buff_value', 'Valor do atributo (negativo = nerf)', '', { nz: true }),
                        N('buff_dealt', 'Multiplicador de dano causado (ex.: 1.1)', '', { placeholder: 'Ex.: 1.1' }),
                        N('buff_taken', 'Multiplicador de dano recebido (ex.: 0.9)', '', { placeholder: 'Ex.: 0.9' }),
                        N('buff_regen', 'Multiplicador de regeneração de energia (ex.: 1.25)', '', { placeholder: 'Ex.: 1.25' })] },
    invoke:       { g: 'Especiais', icon: '✨', label: 'Invocação completa (aliado à parte com HP)', target: 'self',
                    hint: 'Cria um aliado em slot próprio, com HP e energia. Não é alvo de golpe único, mas leva dano em área (uma vez por golpe). Marque um ou mais critérios: ataca junto após a sua habilidade ofensiva, revida quando você leva dano, e/ou age sozinha a cada X segundos. Escolha as habilidades: as mesmas do dono (padrão), habilidades próprias montadas em slots, ou só o golpe básico.',
                    p: [S('skillsMode', 'Habilidades que a invocação usa', [['clone', 'Iguais às habilidades padrão do dono'], ['custom', 'Escolher habilidades próprias (slots)'], ['basic', 'Só golpe básico']], 'clone'),
                        { key: 'skills', label: 'Habilidades próprias da invocação', t: 'skills', def: [], only: { key: 'skillsMode', in: ['custom'] } },
                        X('name', 'Nome da invocação', 'Invocação'), X('icon', 'Ícone', '✨'),
                        X('image', 'Imagem (URL ou caminho, opcional)', ''),
                        N('hp', 'Vida da invocação', 60, { req: true }),
                        N('atkPercent', '% do ATK do dono', 60, { req: true }),
                        DUR(20),
                        N('every', 'Age sozinha/suporte a cada (s)', 4, { only: { key: ['autonomous', 'support'], any: true } }),
                        { key: '__group_criteria', label: 'Critérios de ação (combináveis)', group: true },
                        C('assist', 'Ataca junto após skill ofensiva do dono'),
                        C('retaliate', 'Revida quando o dono leva dano'),
                        C('autonomous', 'Age sozinha a cada X s'),
                        C('support', 'Dá suporte (cura/buff) a cada X s'),
                        { key: '__group_energy', label: 'Energia', group: true },
                        S('energyMode', 'Energia', [['own', 'Própria (máx./regen)'], ['owner', 'Energia do dono'], ['free', 'Sem custo']], 'own'),
                        N('energyMax', 'Energia máxima', 100, { only: { key: 'energyMode', in: ['own'] } }),
                        N('energyRegen', 'Regeneração por s', 6, { only: { key: 'energyMode', in: ['own'] } }),
                        N('energyStart', 'Energia inicial', 0, { only: { key: 'energyMode', in: ['own'] } }),
                        { key: '__group_clone', label: 'Clone (só no modo Iguais às do dono)', group: true, only: { key: 'skillsMode', in: ['clone'] } },
                        N('cloneMult', 'Multiplicador do clone (0,6 = 60%)', 0.6, { only: { key: 'skillsMode', in: ['clone'] } }),
                        N('cloneUses', 'Usos por skill clonada (0 = ilimitado)', 1, { only: { key: 'skillsMode', in: ['clone'] } })] },
    revive:       { g: 'Especiais', icon: '🔥', label: 'Renascimento (volta ao cair)', target: 'self',
                     hint: 'Marca para cada lutador do time: quando ele cair, volta com a vida (uma vez por batalha, por lutador). Vale para a retaguarda e para golpes que zerem o time. É um buff — o Dispel inimigo remove a marca antes da morte. Quem volta entra com a barra zerada e sem a forma.',
                     p: [N('value', 'Vida ao voltar (% da vida máxima)', 30, { req: true, nz: true })] },
    immortal:     { g: 'Especiais', icon: '✨', label: 'Imortalidade (1x por batalha)', target: 'self',
                     hint: 'Uso único por batalha para cada lutador: por alguns segundos, o HP dele não cai abaixo de 1. Ainda toma dano e interrupção normalmente. É um buff — o Dispel inimigo pode remover.',
                     p: [N('duration', 'Duração (s)', 10, { req: true, nz: true })] },
    box:          { g: 'Especiais', icon: '🎁', label: 'Caixa surpresa', target: 'self', p: [N('count', 'Quantidade', 1)] }
};

export const GROUPS = [...new Set(Object.values(FX).map(d => d.g))];
export const FX_OPTIONS = GROUPS.map(g => `<optgroup label="${escAttr(g)}">${Object.entries(FX)
    .filter(([, d]) => d.g === g && !d.legacy)
    .map(([k, d]) => `<option value="${k}">${d.icon} ${escAttr(d.label)}</option>`).join('')}</optgroup>`).join('');

function escAttr(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
const escHtml = escAttr;

// ---------- habilidades próprias da invocação (slots guiados) ----------
export const SKILL_TYPES = [['dmg', '⚔️ Dano'], ['heal', '💚 Cura'], ['buff', '📈 Buff'], ['debuff', '📉 Debuff']];
export const SKILL_WHENS = [
    ['always', 'Sempre que agir'],
    ['assist', 'Só ao atacar junto'],
    ['retaliate', 'Só ao revidar'],
    ['autonomous', 'Só ao agir sozinha'],
    ['support', 'Só no suporte']
];
export const SKILL_PARAMS = [
    X('name', 'Nome da habilidade', '', { placeholder: 'Ex.: Bola de Fogo' }),
    N('cost', 'Custo de energia', 10, { req: true }),
    S('type', 'Tipo', SKILL_TYPES, 'dmg'),
    N('mult', 'Multiplicador (dano ou cura)', 1, { placeholder: 'Ex.: 1 = 100% do ATK', only: { key: 'type', in: ['dmg', 'heal'] } }),
    N('hits', 'Golpes', 1, { only: { key: 'type', in: ['dmg'] } }),
    N('critBonus', 'Bônus de crítico (%)', 0, { only: { key: 'type', in: ['dmg'] } }),
    C('aoe', 'Em área (atinge toda a equipe inimiga)', { only: { key: 'type', in: ['dmg'] } }),
    C('bruto', 'Bruto (sem crítico/caixa)', { only: { key: 'type', in: ['dmg'] } }),
    N('brutoAtk', 'Bruto: % do ATK extra', 25, { only: { key: 'type', in: ['dmg'] } }),
    N('uses', 'Máximo de usos (0 = ilimitado)', 0),
    S('when', 'Quando pode usar', SKILL_WHENS, 'always'),
    X('desc', 'Descrição (opcional)', '', { placeholder: 'Ex.: Cura o aliado mais ferido' }),
    { key: 'effects', label: 'Efeitos da habilidade', t: 'fxlist', def: [] }
];

export function isParamVisible(p, vals = {}) {
    const c = p?.only;
    if (!c) return true;
    const keys = Array.isArray(c.key) ? c.key : [c.key];
    const match = (v) => (c.in ? c.in.includes(v) : !!v);
    return c.any ? keys.some(k => match(vals?.[k])) : keys.every(k => match(vals?.[k]));
}

const skillDefaultVals = () => Object.fromEntries(SKILL_PARAMS.map(p => [p.key, cloneDef(p.def)]));
export function newSkillCard() {
    return { isSkill: true, vals: skillDefaultVals() };
}

export function skillCardFromRaw(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const vals = skillDefaultVals();
    for (const p of SKILL_PARAMS) {
        if (p.key === 'effects') continue;
        if (raw[p.key] === undefined) continue;
        if (p.t === 'chk') vals[p.key] = !!raw[p.key];
        else if (p.key === 'brutoAtk' && raw.brutoAtk != null) vals[p.key] = Math.round(raw.brutoAtk * 100);
        else vals[p.key] = raw[p.key];
    }
    vals.effects = (Array.isArray(raw.effects) ? raw.effects : []).map(fxFromEffectRaw).filter(Boolean);
    return { isSkill: true, vals };
}

export function skillCardToEngine(card, label = 'Habilidade') {
    const v = card?.vals || {};
    const name = String(v.name || '').trim();
    if (!name) throw new Error(`${label}: preencha o nome da habilidade.`);
    const type = SKILL_TYPES.some(([k]) => k === v.type) ? v.type : 'dmg';
    const dmg = type === 'dmg';
    const costRaw = v.cost === '' || v.cost == null ? 10 : Number(v.cost);
    if (!Number.isFinite(costRaw)) throw new Error(`${label}: custo precisa ser um número.`);
    const cost = Math.min(100, Math.max(0, Math.floor(costRaw)));
    const multRaw = v.mult === '' || v.mult == null ? 0 : Number(v.mult);
    if (!Number.isFinite(multRaw) || multRaw < 0) throw new Error(`${label}: multiplicador precisa ser um número maior ou igual a 0.`);
    const mult = (dmg || type === 'heal') ? multRaw : 0;
    const hitsRaw = v.hits === '' || v.hits == null ? 1 : Number(v.hits);
    const hits = dmg ? Math.max(1, Math.floor(Number.isFinite(hitsRaw) ? hitsRaw : 1)) : 0;
    const cbRaw = v.critBonus === '' || v.critBonus == null ? 0 : Number(v.critBonus);
    const critBonus = dmg && Number.isFinite(cbRaw) ? Math.floor(cbRaw) : 0;
    const effects = buildFxList(`${label}: efeitos`, Array.isArray(v.effects) ? v.effects : [], dmg);
    const selfDmg = (e) => e.type === 'damage' && e.target === 'self';
    const ordered = [...effects.filter(e => !selfDmg(e)), ...effects.filter(selfDmg)];
    const sk = { name, cost, type, mult, hits, critBonus, critMult: 1, effects: ordered };
    if (dmg && v.aoe) sk.aoe = true;
    if (dmg && v.bruto) {
        const pct = Math.max(1, Math.min(100, Number(v.brutoAtk) || 25));
        sk.bruto = true;
        sk.brutoAtk = pct / 100;
    }
    const uses = v.uses === '' || v.uses == null ? 0 : Number(v.uses);
    if (Number.isFinite(uses) && uses > 0) sk.uses = Math.floor(uses);
    const when = SKILL_WHENS.some(([k]) => k === v.when) ? v.when : 'always';
    if (when !== 'always') sk.when = when;
    const desc = String(v.desc || '').trim();
    if (desc) sk.desc = desc;
    return sk;
}

const SKILL_TYPE_ICON = { dmg: '⚔️ Dano', heal: '💚 Cura', buff: '📈 Buff', debuff: '📉 Debuff' };

export function ownerSkillSummary(s) {
    if (!s || typeof s !== 'object') return '';
    const name = s.name || 'Habilidade';
    const type = SKILL_TYPE_ICON[s.type] || s.type || '⚔️ Dano';
    const cost = Number.isFinite(Number(s.cost)) ? Number(s.cost) : 0;
    const bits = [type, `${cost}E`];
    if ((s.type === 'dmg' || s.type === 'heal') && Number(s.mult) > 0) {
        bits.push(`${Math.round(Number(s.mult) * 100)}% do ATK`);
    }
    if (Number(s.hits) > 1) bits.push(`${s.hits} golpes`);
    if (s.critBonus) bits.push(`+${s.critBonus}% crítico`);
    if (s.aoe) bits.push('em área');
    if (s.bruto) bits.push('bruto');
    if (Array.isArray(s.effects) && s.effects.length) {
        const fx = s.effects.map(e => {
            try { return describeEffect(normalize(e)); } catch { return e?.type || ''; }
        }).filter(Boolean);
        if (fx.length) bits.push(fx.join(' · '));
    }
    if (s.desc) bits.push(String(s.desc));
    return `${name} — ${bits.join(' · ')}`;
}

export function skillSummary(card) {
    const v = card?.vals || {};
    const name = String(v.name || '').trim() || 'Habilidade sem nome';
    const type = v.type || 'dmg';
    const bits = [SKILL_TYPE_ICON[type] || type, `${Number(v.cost) || 0}E`];
    if ((type === 'dmg' || type === 'heal') && Number(v.mult) > 0) {
        bits.push(`${type === 'heal' ? 'cura' : 'dano'} ${Math.round(Number(v.mult) * 100)}% do ATK`);
    }
    if (type === 'dmg') {
        const hits = Number(v.hits) || 1;
        if (hits > 1) bits.push(`${hits} golpes`);
        if (Number(v.critBonus)) bits.push(`+${Math.floor(Number(v.critBonus))}% crítico`);
        if (v.aoe) bits.push('em área');
        if (v.bruto) bits.push(`bruto (+${Number(v.brutoAtk) || 25}% ATK)`);
    }
    if (Number(v.uses) > 0) bits.push(`${Math.floor(Number(v.uses))} uso(s)`);
    const whenLabel = Object.fromEntries(SKILL_WHENS)[v.when];
    if (v.when && v.when !== 'always') bits.push(whenLabel || v.when);
    const fx = (Array.isArray(v.effects) ? v.effects : []).map(c => {
        try { return descOf(c); } catch { return ''; }
    }).filter(Boolean);
    const desc = String(v.desc || '').trim();
    return `${name}: ${bits.join(' · ')}${fx.length ? ' — ' + fx.join(' · ') : ''}${desc ? ' — ' + desc : ''}`;
}

export function invokePreviewHtml(vals, ownerSkills) {
    const mode = ['clone', 'custom', 'basic'].includes(vals?.skillsMode) ? vals.skillsMode : 'clone';
    if (mode === 'clone') {
        const list = Array.isArray(ownerSkills) ? ownerSkills.filter(s => s && typeof s === 'object') : null;
        const mult = Math.max(0, Number(vals?.cloneMult ?? 0.6));
        const rawUses = vals?.cloneUses;
        const cu = Number(rawUses);
        const usesTxt = rawUses === '' || rawUses == null || !Number.isFinite(cu) ? '1 uso(s) por habilidade'
            : cu > 0 ? `${Math.floor(cu)} uso(s) por habilidade` : 'usos ilimitados';
        const body = list === null
            ? `<p class="fx-owner-note">Usa as habilidades padrão do personagem que estiver com o efeito (sem Despertar/Transcendência).</p>`
            : list.length
                ? `<ul class="fx-owner-list">${list.map(s => `<li>${escHtml(ownerSkillSummary(s))}</li>`).join('')}</ul>`
                : `<p class="fx-owner-note">O dono ainda não tem habilidades visíveis aqui; sem habilidades, a invocação usa o golpe básico.</p>`;
        return `<div class="fx-owner"><div class="fx-owner-head">🔁 Mesmas habilidades do dono <span class="fx-owner-tag">${Math.round(mult * 100)}% do multiplicador · ${escHtml(usesTxt)}</span></div>${body}<p class="fx-owner-note">O clone ignora Despertar/Transcendência e remove efeitos de invocação para não criar invocações em cadeia.</p></div>`;
    }
    if (mode === 'basic') {
        return `<div class="fx-owner"><div class="fx-owner-head">👊 Só golpe básico</div><p class="fx-owner-note">A invocação usa apenas um golpe de 100% do ATK de quem invoca, sem custo de energia. Os critérios escolhidos decidem quando ela age.</p></div>`;
    }
    const count = Array.isArray(vals?.skills) ? vals.skills.length : 0;
    return `<div class="fx-owner"><div class="fx-owner-head">🛠️ Habilidades próprias (${count})</div><p class="fx-owner-note">Monte abaixo os slots de habilidades que a invocação pode usar. Cada habilidade tem custo, tipo e efeitos; o campo "Quando pode usar" escolhe se ela serve para atacar junto, revidar, agir sozinha ou dar suporte.${count ? '' : ' Sem nenhuma habilidade adicionada, ela cai no golpe básico.'}</p></div>`;
}

// ---------- caminhos genéricos de cartões (raiz = lista de cartões) ----------
// Ex.: "0" na raiz; "0/tick_effects/1"; "0/skills/0/effects/1".
export function resolveFxCard(root, path) {
    if (!Array.isArray(root) || path == null || path === '') return null;
    const segs = String(path).split('/');
    let list = root;
    let card = list[Number(segs[0])] || null;
    for (let i = 1; i + 1 < segs.length && card; i += 2) {
        const key = segs[i], idx = Number(segs[i + 1]);
        const arr = card.vals && card.vals[key];
        list = Array.isArray(arr) ? arr : [];
        card = list[idx] || null;
    }
    return card;
}

export function resolveFxList(root, listPath) {
    if (!listPath) return root;
    const segs = String(listPath).split('/');
    const key = segs[segs.length - 1];
    const cardPath = segs.slice(0, -1).join('/');
    const card = resolveFxCard(root, cardPath);
    if (!card) return [];
    if (!card.vals) card.vals = {};
    if (!Array.isArray(card.vals[key])) card.vals[key] = [];
    return card.vals[key];
}

export function resolveFxParent(root, path) {
    const segs = String(path).split('/');
    if (segs.length === 1) return { list: root, index: Number(segs[0]) };
    const idx = Number(segs[segs.length - 1]);
    const key = segs[segs.length - 2];
    const parentCard = resolveFxCard(root, segs.slice(0, -2).join('/'));
    if (!parentCard) return null;
    if (!parentCard.vals) parentCard.vals = {};
    if (!Array.isArray(parentCard.vals[key])) parentCard.vals[key] = [];
    return { list: parentCard.vals[key], index: idx };
}

export function parseJsonField(label, raw) {
    if (raw == null || String(raw).trim() === '') return null;
    try { return JSON.parse(raw); } catch { throw new Error(`"${label}" precisa ser um JSON válido.`); }
}

// Transforma a lista de efeitos aninhada (fxlist) em efeitos já validados/normalizados do motor.
export function buildFxList(label, list, dmgOnlyOk = false) {
    const out = [];
    for (let n = 0; list && n < list.length; n++) {
        const y = list[n];
        if (!y || !y.type) throw new Error(`${label} — efeito ${n + 1}: preencha o tipo.`);
        const dy = FX[y.type];
        if (!dy) throw new Error(`${label} — efeito ${n + 1}: efeito desconhecido "${y.type}".`);
        if (dy.dmgOnly && !dmgOnlyOk) throw new Error(`${label} — efeito ${n + 1} (${dy.label}): só funciona em habilidade de Dano.`);
        const e = toEffect(y.type, y.vals || {});
        try { normalize(e); } catch (err) { throw new Error(`${label} — efeito ${n + 1} (${dy.label}): ${err.message}`); }
        out.push(e);
    }
    return out;
}

export function toInvokeEffect(vals) {
    const num = (key, label, def, req = false) => {
        const raw = vals[key];
        if (raw === '' || raw == null) {
            if (req) throw new Error(`preencha "${label}".`);
            return def;
        }
        const n = Number(raw);
        if (!Number.isFinite(n)) throw new Error(`"${label}" precisa ser um número.`);
        return n;
    };
    const mode = ['clone', 'custom', 'basic'].includes(vals.skillsMode) ? vals.skillsMode : 'clone';
    const e = {
        type: 'invoke', target: 'self', skillsMode: mode,
        name: String(vals.name || 'Invocação').trim() || 'Invocação',
        icon: String(vals.icon || '✨') || '✨',
        image: String(vals.image || '').trim(),
        hp: Math.max(1, Math.floor(num('hp', 'Vida da invocação', 60, true))),
        atkPercent: Math.max(0, num('atkPercent', '% do ATK do dono', 60, true)),
        duration: Math.max(1, num('duration', 'Duração (s)', 20, true)),
        every: Math.max(0.1, num('every', 'Age sozinha/suporte a cada (s)', 4)),
        criteria: {
            assist: !!vals.assist, retaliate: !!vals.retaliate,
            autonomous: !!vals.autonomous, support: !!vals.support
        },
        energyMode: ['own', 'owner', 'free'].includes(vals.energyMode) ? vals.energyMode : 'own',
        energyMax: Math.max(1, Math.floor(num('energyMax', 'Energia máxima', 100))),
        energyRegen: Math.max(0, num('energyRegen', 'Regeneração por s', 6)),
        energyStart: 0,
        cloneMult: Math.max(0, num('cloneMult', 'Multiplicador do clone', 0.6)),
        cloneUses: 0
    };
    e.energyStart = Math.max(0, Math.min(e.energyMax, num('energyStart', 'Energia inicial', 0)));
    const cu = num('cloneUses', 'Usos por skill clonada', 1);
    e.cloneUses = cu > 0 ? Math.floor(cu) : 0;
    if (mode === 'custom') {
        // Slots estruturados do editor (preferidos).
        const cards = Array.isArray(vals.skills) ? vals.skills : [];
        const skills = [];
        for (let i = 0; i < cards.length; i++) {
            const c = cards[i];
            if (!c || typeof c !== 'object') continue;
            if (c.isSkill) skills.push(skillCardToEngine(c, `Habilidade ${i + 1}`));
            else if (c.name && c.type) skills.push(c);   // skill já no formato do motor (compatibilidade)
            else throw new Error(`Habilidade ${i + 1}: cartão inválido.`);
        }
        if (skills.length) e.skills = skills;
        // Fallback legado: JSON de skills (dados antigos salvos antes dos slots).
        else {
            const parsed = parseJsonField('Skills próprias', vals.skillsJson);
            if (parsed != null) {
                if (!Array.isArray(parsed)) throw new Error('"Skills próprias" precisa ser uma lista JSON de habilidades.');
                if (parsed.length) e.skills = parsed;
            }
        }
    }
    return e;
}

// vals (o que está nos campos) -> efeito no formato do motor
export function toEffect(type, vals) {
    const d = FX[type];
    if (!d) throw new Error(`Efeito desconhecido: "${type}".`);
    if (type === 'transform') {
        const mode = String(vals.intoMode || 'fixed').toLowerCase();
        const e = { type: 'transform', target: 'self', duration: Number(vals.duration) || 10, intoMode: mode };
        if (mode === 'fixed') {
            const into = String(vals.into || '').trim();
            if (!into) throw new Error('preencha "ID do personagem/forma (into)".');
            e.into = into;
        } else if (mode !== 'choice' && mode !== 'front') {
            throw new Error(`"${mode}" não é um modo de transformação total válido.`);
        }
        return e;
    }
    if (type === 'transform_form') {
        const e = { type: 'transform', target: 'self', duration: Number(vals.duration) || 10, form: {} };
        const form = e.form;
        if (vals.name) form.name = String(vals.name).trim();
        if (vals.image) form.image = String(vals.image).trim();
        if (vals.role) form.role = String(vals.role).trim();
        if (vals.types) {
            const types = String(vals.types).split(',').map(x => x.trim()).filter(Boolean);
            if (types.length) form.types = types;
        }
        const stats = {};
        if (vals.atk !== '' && vals.atk != null) stats.atk = Number(vals.atk);
        if (vals.crit !== '' && vals.crit != null) stats.crit = Number(vals.crit);
        if (vals.eva !== '' && vals.eva != null) stats.eva = Number(vals.eva);
        if (Object.keys(stats).length) form.stats = stats;
        const mult = {};
        if (vals.mult_dealt !== '' && vals.mult_dealt != null) mult.dealt = Number(vals.mult_dealt);
        if (vals.mult_taken !== '' && vals.mult_taken != null) mult.taken = Number(vals.mult_taken);
        if (vals.mult_regen !== '' && vals.mult_regen != null) mult.regen = Number(vals.mult_regen);
        if (Object.keys(mult).length) form.mult = mult;
        if (vals.flags) {
            const flags = String(vals.flags).split(',').map(x => x.trim()).filter(Boolean);
            if (flags.length) form.flags = flags;
        }
        const tickSecs = vals.tick_every === '' || vals.tick_every == null ? 0 : Number(vals.tick_every);
        if (vals.tick_every !== '' && vals.tick_every != null && !Number.isFinite(tickSecs))
            throw new Error('"A cada X segundos" precisa ser um número.');
        const tickEffects = buildFxList('Efeitos a cada pulso da forma', vals.tick_effects, false);
        if (tickEffects.length && tickSecs > 0) e.tickEveryMs = Math.max(0, tickSecs) * 1000;
        else if (tickEffects.length) throw new Error('preencha "A cada X segundos" para os efeitos periódicos.');
        else if (tickSecs > 0) throw new Error('adicione ao menos 1 efeito em "Efeitos aplicados a cada pulso".');
        if (tickEffects.length) e.tickEffects = tickEffects;

        const skills = {};
        const swapEffects = buildFxList('Efeitos da nova habilidade', vals.swap_effects, vals.swap_type === 'dmg');
        if (swapEffects.length && (vals.swap_slot === '' || vals.swap_slot == null))
            throw new Error('você adicionou efeitos, mas não escolheu o slot da habilidade a substituir.');
        if (vals.swap_slot !== '' && vals.swap_slot != null) {
            const slot = String(vals.swap_slot);
            if (!String(vals.swap_name || '').trim()) throw new Error('preencha o nome da nova habilidade da forma.');
            const st = vals.swap_type || 'dmg';
            const dmg = st === 'dmg';
            const selfDmg = (x) => x.type === 'damage' && x.target === 'self';
            const sk = {
                name: String(vals.swap_name).trim(),
                cost: Math.min(100, Math.max(1, parseInt(vals.swap_cost) || 20)),
                type: st,
                mult: (dmg || st === 'heal') ? (parseFloat(vals.swap_mult) || 0) : 0,
                hits: dmg ? Math.max(1, parseInt(vals.swap_hits) || 1) : 0,
                critBonus: dmg ? (parseInt(vals.swap_critBonus) || 0) : 0,
                critMult: 1,
                effects: [...swapEffects.filter(x => !selfDmg(x)), ...swapEffects.filter(selfDmg)],
                desc: String(vals.swap_desc || '').trim()
            };
            if (dmg && vals.swap_aoe) sk.aoe = true;
            if (dmg && vals.swap_bruto) {
                sk.bruto = true;
                sk.brutoAtk = Math.max(0.01, Math.min(1, (Number(vals.swap_brutoAtk) || 25) / 100));
            }
            skills[slot] = sk;
        }
        const extra = parseJsonField('Avançado: substituir skills por slot em JSON', vals.skillsJson);
        if (extra && typeof extra === 'object') Object.assign(skills, extra);
        if (Object.keys(skills).length) form.skills = skills;
        if (!Object.keys(form).length && !e.tickEveryMs) throw new Error('preencha ao menos um campo da transformação parcial (bônus, aparência, troca de habilidade ou efeito periódico).');
        return e;
    }
    if (type === 'revert') return { type: 'revert', target: 'self' };
    if (type === 'invoke') return toInvokeEffect(vals);

    if (type === 'summon') {
        const num = (key) => { const v = vals[key]; return (v === '' || v == null) ? undefined : Number(v); };
        const needNum = (v, label) => { if (!Number.isFinite(v)) throw new Error(`"${label}" precisa ser um número.`); return v; };
        const fracv = (v, label) => { if (v === undefined) return undefined; if (!Number.isFinite(v) || v < 0 || v > 1) throw new Error(`"${label}" precisa ser entre 0 e 1.`); return v; };
        const mode = String(vals.mode || 'assist');
        const e = { type: 'summon', target: 'self', mode,
            name: String(vals.name || 'Boneco').trim() || 'Boneco', icon: String(vals.icon || '🪆') || '🪆' };
        const atk = num('atkPercent'); if (atk !== undefined) needNum(atk, '% do ATK'); e.atkPercent = atk ?? 50;
        const val = num('value'); if (val !== undefined) e.value = needNum(val, 'dano extra fixo');
        e.duration = Number.isFinite(Number(vals.duration)) && Number(vals.duration) > 0 ? Number(vals.duration) : 15;
        const atks = num('attacks'); if (atks !== undefined && Number.isFinite(atks) && atks > 0) e.attacks = Math.floor(atks);
        const hp = num('hp'); if (hp !== undefined) { needNum(hp, 'Vida do boneco'); e.hp = Math.max(0, Math.floor(hp)); }
        const every = num('every'); if (every !== undefined) { needNum(every, 'Dispara a cada X s'); e.every = Math.max(1, every); }
        const red = fracv(num('redirect'), 'Fração do golpe absorvido'); if (red !== undefined) e.redirect = red;
        const shr = fracv(num('share'), 'Fração devolvida ao atacante'); if (shr !== undefined) e.share = shr;
        if (mode === 'shared' && !(e.hp > 0)) throw new Error('modo "Compartilha dano" precisa de Vida do boneco maior que 0.');
        const buff = {};
        const bstat = String(vals.buff_stat || '');
        const bval = num('buff_value');
        if (bstat) {
            if (!['atk', 'crit', 'eva'].includes(bstat)) throw new Error('Atributo do buff inválido.');
            if (bval === undefined || !Number.isFinite(bval) || bval === 0) throw new Error('preencha o Valor do atributo (diferente de 0) para o buff.');
            buff.stats = { [bstat]: bval };
        }
        const bd = num('buff_dealt'), bt = num('buff_taken'), br = num('buff_regen');
        const mult = {};
        if (bd !== undefined) mult.dealt = needNum(bd, 'Multiplicador de dano causado');
        if (bt !== undefined) mult.taken = needNum(bt, 'Multiplicador de dano recebido');
        if (br !== undefined) mult.regen = needNum(br, 'Multiplicador de regeneração');
        for (const [k, v] of Object.entries(mult)) if (!(v > 0)) throw new Error(`multiplicador "${k}" precisa ser maior que 0.`);
        if (Object.keys(mult).length) buff.mult = mult;
        if (mode === 'buff' && !Object.keys(buff).length) throw new Error('modo "Concede buff": preencha ao menos um campo do buff (atributo ou multiplicador).');
        if (Object.keys(buff).length) e.buff = buff;
        return e;
    }

    const e = { type, target: d.target };
    for (const p of d.p) {
        if (p.group) continue;
        const v = vals[p.key];
        if (p.t === 'fxlist') {
            const list = Array.isArray(v) ? v : [];
            if (list.length) e[p.key] = buildFxList(`${d.label}: ${p.label}`, list, !!d.dmgOnly);
            continue;
        }
        if (p.t === 'chk') { if (v) e[p.key] = true; continue; }
        if (v === '' || v == null) { if (p.req) throw new Error(`preencha "${p.label}".`); continue; }
        if (p.t === 'num') {
            if (!Number.isFinite(Number(v))) throw new Error(`"${p.label}" precisa ser um número.`);
            if (p.nz && Number(v) === 0) throw new Error(`"${p.label}" não pode ser 0.`);
            e[p.key] = Number(v);
        } else e[p.key] = v;
    }
    if (d.any && !d.any.some(k => e[k] !== undefined)) throw new Error('preencha ao menos um valor.');
    return e;
}

const cloneDef = (v) => (Array.isArray(v) || (v && typeof v === 'object'))
    ? JSON.parse(JSON.stringify(v)) : v;

export function defaultVals(type) {
    const d = FX[type];
    if (!d) return {};
    return Object.fromEntries((d.p || []).filter(p => !p.group).map(p => [p.key, cloneDef(p.def)]));
}

export function newFx(type) {
    return { type, vals: defaultVals(type) };
}

export const isSelfDmg = (x) => x.type === 'damage' && String(x.vals?.target) === 'self';

// Efeito "normalizado" (do motor) -> carta da interface { type, vals }.
// Retorna null quando um efeito não tem cartão dedicado.
export function fxFromEffectRaw(raw) {
    const n = normalize(raw);

    // --- TRANSFORMAÇÃO PARCIAL (`form`, `tickEveryMs`, `tickEffects`) → cartão transform_form ---
    if (n.type === 'transform' && (n.form || n.tickEveryMs)) {
        const f = n.form || {};
        const vals = { duration: n.duration ?? 10 };
        if (f.name) vals.name = f.name;
        if (f.image) vals.image = f.image;
        if (f.role) vals.role = f.role;
        if (f.types) vals.types = f.types.join(', ');
        if (f.stats) {
            if (f.stats.atk != null) vals.atk = f.stats.atk;
            if (f.stats.crit != null) vals.crit = f.stats.crit;
            if (f.stats.eva != null) vals.eva = f.stats.eva;
        }
        if (f.mult) {
            if (f.mult.dealt != null) vals.mult_dealt = f.mult.dealt;
            if (f.mult.taken != null) vals.mult_taken = f.mult.taken;
            if (f.mult.regen != null) vals.mult_regen = f.mult.regen;
        }
        if (f.flags) vals.flags = f.flags.join(', ');
        if (n.tickEveryMs) vals.tick_every = n.tickEveryMs / 1000;
        if (n.tickEffects) vals.tick_effects = n.tickEffects.map(fxFromEffectRaw).filter(Boolean);
        const slots = f.skills ? Object.keys(f.skills) : [];
        if (slots.length === 1) {
            const s = f.skills[slots[0]];
            if (s) {
                vals.swap_slot = slots[0];
                vals.swap_name = s.name || '';
                vals.swap_cost = s.cost ?? '';
                vals.swap_type = s.type || 'dmg';
                vals.swap_mult = s.mult ?? '';
                vals.swap_hits = s.hits ?? '';
                vals.swap_critBonus = s.critBonus ?? 0;
                vals.swap_bruto = !!s.bruto;
                vals.swap_brutoAtk = s.brutoAtk != null ? Math.round(s.brutoAtk * 100) : 25;
                vals.swap_aoe = !!s.aoe;
                vals.swap_desc = s.desc || '';
                vals.swap_effects = (s.effects || []).map(fxFromEffectRaw).filter(Boolean);
            }
        } else if (slots.length > 1) {
            vals.swap_slot = '';
            vals.skillsJson = JSON.stringify(f.skills, null, 2);
        }
        return { type: 'transform_form', vals };
    }

    if (!FX[n.type]) return null;
    const d = FX[n.type];
    const vals = {};
    for (const p of d.p) {
        if (p.group) continue;
        if (p.t === 'fxlist') {
            vals[p.key] = (Array.isArray(n[p.key]) ? n[p.key] : []).map(fxFromEffectRaw).filter(Boolean);
            continue;
        }
        if (p.t === 'skills') {
            vals[p.key] = (Array.isArray(n[p.key]) ? n[p.key] : []).map(skillCardFromRaw).filter(Boolean);
            continue;
        }
        if (p.t === 'chk') vals[p.key] = !!n[p.key];
        else if (n[p.key] !== undefined) vals[p.key] = n[p.key];
        else vals[p.key] = cloneDef(p.def) ?? '';
    }
    if (n.type === 'transform') {
        vals.intoMode = n.intoMode || 'fixed';
        vals.into = n.into || '';
        vals.duration = n.duration ?? 10;
    }
    if (n.type === 'invoke') {
        const cr = n.criteria && typeof n.criteria === 'object' ? n.criteria : {};
        for (const k of ['assist', 'retaliate', 'autonomous', 'support'])
            vals[k] = n[k] !== undefined ? !!n[k] : !!cr[k];
        vals.skillsMode = ['clone', 'custom', 'basic'].includes(n.skillsMode)
            ? n.skillsMode
            : (Array.isArray(n.skills) && n.skills.length ? 'custom' : 'clone');
    }
    return { type: n.type, vals };
}

export function descOf(x) {
    try {
        const e = toEffect(x.type, x.vals || {});
        normalize(e);
        return describeEffect(e);
    } catch (err) { return '⚠️ ' + err.message; }
}
