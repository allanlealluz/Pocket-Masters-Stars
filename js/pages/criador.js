// js/pages/criador.js — script da página pages/criador.html (extraído do HTML).
import { RULES, BASE, PER_PT } from '../core/balance.js';
import { saveCharacter, characterExists } from '../data/db.js';
import { normalize } from '../engine/effects.js';
import { describeEffect } from '../engine/describe.js';
import { WILD_MULT } from '../engine/wild.js';
import { STEAL_DURATION, COPY_COST_MULT, skillCost } from '../engine/steal.js';
import { WORLDS } from '../data/story-data.js';
import { ALTERNATE_WORLDS, CREATOR_WORLDS } from '../data/planets.js';
import { SOURCES, obtencaoDe } from '../core/acquisition.js';
import { SEASONAL_EVENTS, getSeasonalEvent } from '../data/seasonal-events.js';
import { uploadToImgbb } from '../data/imgbb.js';
import { requireAdmin } from '../data/cloud.js';
import {
    defaultVals, toInvokeEffect, newSkillCard, skillCardFromRaw, SKILL_PARAMS,
    skillSummary, invokePreviewHtml, isParamVisible,
    resolveFxCard, resolveFxList, resolveFxParent
} from './fx-catalog.js';

await requireAdmin();   // escrita no catálogo exige login + claim admin

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const FUNCOES = [['Selvagem','Selvagem'],['Lutador','Lutador'],['Magico','Mágico'],['Heroi','Herói'],['Mecanico','Mecânico'],['Fofo','Fofo']];
const ELEMENTOS = ['Eletrico','Fogo','Agua','Planta','Vento','Terra','Trevas','Luz','Neutro'];
const STATS = [['vida','❤️ Vida','hp'],['atq','⚔️ Ataque','atk'],['esq','💨 Esquiva','esq'],['crit','💥 Crítico','crit']];
const SK_TITLES = ['Habilidade 1 (Defesa/Utilidade)','Habilidade 2 (Dano Principal)','Habilidade 3 (Ultimate)'];
const opts = (arr) => arr.map(o => Array.isArray(o) ? `<option value="${o[0]}">${o[1]}</option>` : `<option>${o}</option>`).join('');

// ================= CATÁLOGO DE EFEITOS =================
// Para criar um efeito novo no motor (effects.js), basta acrescentar uma entrada aqui.
//   g: grupo da lista | icon/label: como aparece | target: alvo padrão
//   p: parâmetros. t: num | sel | txt | chk. req = obrigatório. nz = não pode ser 0. def = valor inicial ('' = vazio/opcional)
const N = (key, label, def, o = {}) => ({ key, label, t: 'num', def, ...o });
const S = (key, label, options, def) => ({ key, label, t: 'sel', options, def });
const X = (key, label, def, o = {}) => ({ key, label, t: 'txt', def, ...o });
const C = (key, label) => ({ key, label, t: 'chk', def: false });
const DUR = (def) => N('duration', 'Duração (s)', def, { req: true });
const TG = S('target', 'Alvo', [['self', 'Em si'], ['enemy', 'No inimigo']], 'self');
const TGE = S('target', 'Alvo', [['self', 'Em si'], ['enemy', 'No inimigo']], 'enemy');

const A = (key, label, def = '') => ({ key, label, t: 'area', def });

const CURA_BASE = [['atk', 'ATK de quem usa'], ['self', 'Vida máxima de quem usa'], ['target', 'Vida máxima de quem recebe']];
const FX = {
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
    revert:         { g: 'Transforma??o', icon: '??', label: 'Reverter transforma??o (manual, opcional)', target: 'self', hint: 'A forma j? termina sozinha quando a dura??o acaba. Use isto s? se quiser uma habilidade para encerrar a forma antes do tempo.', p: [] },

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
const GROUPS = [...new Set(Object.values(FX).map(d => d.g))];
const FX_OPTIONS = GROUPS.map(g => `<optgroup label="${g}">${Object.entries(FX).filter(([, d]) => d.g === g && !d.legacy).map(([k, d]) => `<option value="${k}">${d.icon} ${d.label}</option>`).join('')}</optgroup>`).join('');

function parseJsonField(label, raw) {
    if (raw == null || String(raw).trim() === '') return null;
    try { return JSON.parse(raw); } catch { throw new Error(`"${label}" precisa ser um JSON v?lido.`); }
}

// Transforma a lista de efeitos aninhada (fxlist) em efeitos já validados/normalizados do motor.
// dmgOnlyOk: se a habilidade trocada for de Dano, efeitos marcados como dmgOnly são aceitos.
function buildFxList(label, list, dmgOnlyOk = false) {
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

// vals (o que est? nos campos) -> efeito no formato do motor
function toEffect(type, vals) {
    const d = FX[type];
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

        // efeitos periódicos enquanto a forma durar (ex.: dano/maldição a cada X s)
        const tickSecs = vals.tick_every === '' || vals.tick_every == null ? 0 : Number(vals.tick_every);
        if (vals.tick_every !== '' && vals.tick_every != null && !Number.isFinite(tickSecs))
            throw new Error('"A cada X segundos" precisa ser um número.');
        const tickEffects = buildFxList('Efeitos a cada pulso da forma', vals.tick_effects, false);
        if (tickEffects.length && tickSecs > 0) e.tickEveryMs = Math.max(0, tickSecs) * 1000;
        else if (tickEffects.length) throw new Error('preencha "A cada X segundos" para os efeitos periódicos.');
        else if (tickSecs > 0) throw new Error('adicione ao menos 1 efeito em "Efeitos aplicados a cada pulso".');
        if (tickEffects.length) e.tickEffects = tickEffects;

        // troca de habilidade: tipo, dano e EFEITOS da nova skill
        const skills = {};
        const swapEffects = buildFxList('Efeitos da nova habilidade', vals.swap_effects, vals.swap_type === 'dmg');
        if (swapEffects.length && (vals.swap_slot === '' || vals.swap_slot == null))
            throw new Error('você adicionou efeitos, mas não escolheu o slot da habilidade a substituir.');
        if (vals.swap_slot !== '' && vals.swap_slot != null) {
            const slot = String(vals.swap_slot);
            if (!String(vals.swap_name || '').trim()) throw new Error('preencha o nome da nova habilidade da forma.');
            const st = vals.swap_type || 'dmg';
            const dmg = st === 'dmg';
            // dano em si mesmo por último: se derrubar o lutador, os outros efeitos já foram aplicados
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
        // buff da equipe (só usado no modo Concede buff)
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
        if (p.t === 'chk') { if (v) e[p.key] = true; continue; }
        if (v === '' || v == null) { if (p.req) throw new Error(`preencha "${p.label}".`); continue; }
        if (p.t === 'num') {
            if (!Number.isFinite(Number(v))) throw new Error(`"${p.label}" precisa ser um n?mero.`);
            if (p.nz && Number(v) === 0) throw new Error(`"${p.label}" n?o pode ser 0.`);
            e[p.key] = Number(v);
        } else e[p.key] = v;
    }
    if (d.any && !d.any.some(k => e[k] !== undefined)) throw new Error('preencha ao menos um valor.');
    return e;
}
const newFx = (type) => ({ type, vals: defaultVals(type) });
const isSelfDmg = (x) => x.type === 'damage' && x.vals.target === 'self';
function descOf(x) {
    try { return describeEffect(toEffect(x.type, x.vals)); } catch (err) { return '⚠️ ' + err.message; }
}

// ================= EFEITOS POR HABILIDADE (estado) =================
const fx = [[], [], []];

// Caminhos genéricos: "0" na raiz, "0/tick_effects/1" ou "0/skills/0/effects/1".
// Os resolvedores (resolveFxCard/List/Parent) e os cartões de habilidade vêm do catálogo.

function ownerSkillsFromForm() {
    const skills = [];
    for (let i = 0; i < 3; i++) {
        const name = ($(`s${i}_nome`)?.value || '').trim();
        if (!name) continue;
        const type = $(`s${i}_tipo`)?.value || 'dmg';
        const sk = { name, cost: Number($(`s${i}_custo`)?.value) || 0, type };
        if (type === 'dmg' || type === 'heal') sk.mult = parseFloat($(`s${i}_mult`)?.value) || 0;
        if (type === 'dmg') {
            sk.hits = parseInt($(`s${i}_hits`)?.value) || 1;
            sk.critBonus = parseInt($(`s${i}_cb`)?.value) || 0;
            if ($(`s${i}_aoe`)?.checked) sk.aoe = true;
            if ($(`s${i}_bruto`)?.checked) {
                sk.bruto = true;
                sk.brutoAtk = (parseInt($(`s${i}_brutoAtk`)?.value) || 25) / 100;
            }
        }
        const desc = ($(`s${i}_desc`)?.value || '').trim();
        if (desc) sk.desc = desc;
        const effects = [];
        for (const y of fx[i] || []) {
            try { effects.push(toEffect(y.type, y.vals)); } catch { /* efeito incompleto ainda */ }
        }
        if (effects.length) sk.effects = effects;
        skills.push(sk);
    }
    return skills;
}

function skillCardHtml(i, card, cardPath, depth = 0) {
    const inner = SKILL_PARAMS
        .filter(p => isParamVisible(p, card.vals || {}))
        .map(p => paramHtml(i, p, card.vals?.[p.key], cardPath, depth)).join('');
    return `<div class="fx-card fx-skill-card ${depth ? 'fx-sub ' : ''}" data-fxrow="${esc(cardPath)}">
        <div class="fx-head"><b>🧩 ${esc(card.vals?.name || 'Habilidade própria')}</b>
            <span><button type="button" class="ghost" data-fxmv="${esc(cardPath)}:-1" title="Subir">↑</button><button type="button" class="ghost" data-fxmv="${esc(cardPath)}:1" title="Descer">↓</button><button type="button" class="del" data-fxrm="${esc(cardPath)}" title="Remover">✕</button></span></div>
        <div class="fx-skill-summary" data-fxsummary="${esc(cardPath)}">${esc(skillSummary(card))}</div>
        ${inner ? `<div class="fx-params">${inner}</div>` : ''}
    </div>`;
}

function fxCardHtml(i, card, cardPath, depth = 0) {
    if (!card || typeof card !== 'object') return '';
    if (card.isSkill) return skillCardHtml(i, card, cardPath, depth);
    const d = FX[card.type] || { icon: '❓', label: card.type || 'desconhecido', p: [] };
    const inner = (d.p || [])
        .filter(p => isParamVisible(p, card.vals || {}))
        .map(p => paramHtml(i, p, card.vals?.[p.key], cardPath, depth)).join('');
    const preview = card.type === 'invoke'
        ? `<div class="fx-preview" data-fxpreview="${esc(cardPath)}">${invokePreviewHtml(card.vals || {}, ownerSkillsFromForm())}</div>`
        : '';
    return `<div class="fx-card ${depth ? 'fx-sub ' : ''}${isSelfDmg(card) ? 'self-dmg' : ''}" data-fxrow="${esc(cardPath)}">
        <div class="fx-head"><b>${d.icon} ${esc(d.label)}</b>
            <span><button type="button" class="ghost" data-fxmv="${esc(cardPath)}:-1" title="Subir">↑</button><button type="button" class="ghost" data-fxmv="${esc(cardPath)}:1" title="Descer">↓</button><button type="button" class="del" data-fxrm="${esc(cardPath)}" title="Remover">✕</button></span></div>
        ${d.hint ? `<div class="fx-form-banner">${esc(d.hint)}</div>` : ''}
        ${inner ? `<div class="fx-params">${inner}</div>` : ''}
        ${preview}
        <div class="fx-desc" data-fxdesc="${esc(cardPath)}">${esc(descOf(card))}</div>
    </div>`;
}

const paramHtml = (i, p, v, cardPath, depth = 0) => {
    const at = `data-fxpath="${esc(cardPath)}" data-fxkey="${esc(p.key)}"`;
    if (p.group) return `<div class="fx-group"><span class="fx-group-title">${esc(p.label)}</span></div>`;
    const hint = p.placeholder ? `<small class="pm-hint">${esc(p.placeholder)}</small>` : '';
    if (p.t === 'fxlist' || p.t === 'skills') {
        const listPath = `${cardPath}/${p.key}`;
        const list = resolveFxList(fx[i], listPath);
        const cards = list.length
            ? list.map((card, n) => fxCardHtml(i, card, `${listPath}/${n}`, depth + 1)).join('')
            : `<p class="fx-empty">${p.t === 'skills'
                ? 'Nenhuma habilidade própria ainda. Sem nenhuma, a invocação cai no golpe básico.'
                : 'Nenhum efeito ainda.'}</p>`;
        if (p.t === 'skills') {
            return `<div class="fx-list-wrap fx-skills-wrap" style="flex:1 1 100%">
                <span class="fx-sub-title">${esc(p.label)}</span>
                <p class="fx-owner-note">Cada cartão abaixo é uma habilidade própria da invocação. Abra o cartão para definir custo, tipo, dano/cura, efeitos e quando ela pode ser usada.</p>
                <div class="fxlist" data-fxlist="${esc(listPath)}">${cards}</div>
                <div class="fx-addbar"><button type="button" class="add" data-fxaddskill="${esc(listPath)}">+ Adicionar habilidade própria</button></div>
            </div>`;
        }
        return `<div class="fx-list-wrap" style="flex:1 1 100%">
            <span class="fx-sub-title">${esc(p.label)}</span>
            <div class="fxlist" data-fxlist="${esc(listPath)}">${cards}</div>
            <div class="fx-addbar"><select class="fx-add-sel" aria-label="Tipo de efeito">${FX_OPTIONS}</select><button type="button" class="add" data-fxadd="${esc(listPath)}">+ Adicionar efeito</button></div>
        </div>`;
    }
    if (p.t === 'chk') return `<label class="pm chk"><input type="checkbox" ${at} ${v ? 'checked' : ''}> ${esc(p.label)}</label>`;
    if (p.t === 'sel') return `<label class="pm">${esc(p.label)}<select ${at}>${p.options.map(([k, l]) => `<option value="${esc(k)}" ${String(k) === String(v ?? '') ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>${hint}</label>`;
    if (p.t === 'area') return `<label class="pm" style="flex:1 1 100%">${esc(p.label)}<textarea ${at} rows="4" placeholder='${esc(p.placeholder || '')}'>${esc(v ?? '')}</textarea>${hint}</label>`;
    if (p.t === 'txt') return `<label class="pm">${esc(p.label)}<input ${at} value="${esc(v ?? '')}" placeholder="${esc(p.placeholder || '')}">${hint}</label>`;
    return `<label class="pm">${esc(p.label)}<input type="number" step="any" ${at} value="${esc(v ?? '')}" placeholder="${esc(p.placeholder || '')}">${hint}</label>`;
};
function drawFx(i) {
    const box = $('s' + i + '_fxlist');
    if (!box) return;
    box.innerHTML = fx[i].length
        ? fx[i].map((x, j) => fxCardHtml(i, x, String(j), 0)).join('')
        : `<p class="fx-empty">Nenhum efeito ainda. Escolha um na lista e clique em "+ Adicionar efeito".</p>`;
}

function refreshAllOwnerPreviews() {
    const owner = ownerSkillsFromForm();
    for (let i = 0; i < 3; i++) {
        const box = $(`s${i}_fxlist`);
        if (!box) continue;
        box.querySelectorAll('[data-fxpreview]').forEach(el => {
            const card = resolveFxCard(fx[i], el.dataset.fxpreview);
            if (card && card.type === 'invoke') el.innerHTML = invokePreviewHtml(card.vals || {}, owner);
        });
    }
}

function refreshFxUi(i) {
    const box = $('s' + i + '_fxlist');
    if (!box) return;
    box.querySelectorAll('[data-fxsummary]').forEach(el => {
        const card = resolveFxCard(fx[i], el.dataset.fxsummary);
        if (card?.isSkill) el.textContent = skillSummary(card);
    });
    box.querySelectorAll('[data-fxdesc]').forEach(el => {
        const card = resolveFxCard(fx[i], el.dataset.fxdesc);
        if (!card || card.isSkill) return;
        el.textContent = descOf(card);
        const cardEl = el.closest('.fx-card');
        if (cardEl) cardEl.classList.toggle('self-dmg', isSelfDmg(card));
    });
    const owner = ownerSkillsFromForm();
    box.querySelectorAll('[data-fxpreview]').forEach(el => {
        const card = resolveFxCard(fx[i], el.dataset.fxpreview);
        if (card && card.type === 'invoke') el.innerHTML = invokePreviewHtml(card.vals || {}, owner);
    });
}

// Custo da habilidade que recebe o efeito: dentro de um cartão de habilidade da invocação
// vale o custo dessa habilidade própria; nos demais casos, o custo da habilidade da ficha.
function fxListCost(i, listPath) {
    const segs = String(listPath || '').split('/');
    if (segs.length >= 2) {
        const key = segs[segs.length - 1];
        const parent = resolveFxCard(fx[i], segs.slice(0, -1).join('/'));
        if (parent?.isSkill && key === 'effects') return Number(parent.vals?.cost) || 0;
    }
    return parseInt($(`s${i}_custo`).value) || 0;
}

// ================= MONTAGEM DA TELA =================
$('raridade').innerHTML = Object.entries(RULES).map(([k, r]) => `<option value="${k}">${k} (${r.pts} pts | Max Lv ${r.maxLv})</option>`).join('');
$('funcao1').innerHTML = $('selectFuncao2').innerHTML = opts(FUNCOES);
$('selectElemento').innerHTML = opts(ELEMENTOS);
const worldOptions = (list) => list.map(w => `<option value="${w.id}">${w.icon} ${w.name}</option>`).join('');
$('mundo').innerHTML = '<option value="">- Sem mundo -</option>'
    + `<optgroup label="Mundos da história">${worldOptions(WORLDS)}</optgroup>`
    + `<optgroup label="Versões alternativas">${worldOptions(ALTERNATE_WORLDS)}</optgroup>`;
// Marcas de obtenção: o padrão mantém o comportamento antigo (baú/evento/time inicial).
const OBT_BOX = (key) => $(`obtencao`).querySelector(`[data-obt="${key}"]`);
const obtencaoSelecionada = () => $('formOnly').checked ? [] : SOURCES.filter(s => OBT_BOX(s.key)?.checked).map(s => s.key);
const setObtencao = (keys) => SOURCES.forEach(s => { const el = OBT_BOX(s.key); if (el) el.checked = keys.includes(s.key); });
$('obtencao').innerHTML = SOURCES.map(s => `<label class="chk"><input type="checkbox" data-obt="${s.key}" ${obtencaoDe(null).includes(s.key) ? 'checked' : ''}> ${s.label}</label>`).join('');
// Somente forma: nenhuma origem de drop. Desliga as marcas e o evento para não gravar lixo na ficha.
function syncFormOnly() {
    const only = $('formOnly').checked;
    SOURCES.forEach(s => { const el = OBT_BOX(s.key); if (el) { el.disabled = only; if (only) el.checked = false; } });
    $('eventoId').disabled = only;
    if (only) $('eventoId').value = '';
}
$('formOnly').addEventListener('change', syncFormOnly);
// Evento específico: só aparece no baú/prêmios daquele evento quando a marca "Evento" está ligada.
$('eventoId').innerHTML = '<option value="">— Nenhum —</option>'
    + SEASONAL_EVENTS.map(e => `<option value="${e.id}">${e.icon} ${e.name}</option>`).join('');
$('eventoId').onchange = () => {
    if ($('eventoId').value && !OBT_BOX('evento')?.checked) OBT_BOX('evento').checked = true;
};
$('stats').innerHTML = STATS.map(([k, lbl, cls]) => `
    <div class="col stat-box ${cls}">
        <div class="stat-header"><label>${lbl} (Pts x${PER_PT[k]})</label><span id="r_${k}" class="stat-val" style="color:var(--${cls})"></span></div>
        <input type="number" id="p_${k}" value="0" min="0">
    </div>`).join('');
// Um campo por linha, com rótulo e dica curta. Antes eram só placeholders lado a lado.
const skField = (i, f, label, input, hint = '') => `
    <div class="fld" id="s${i}_${f}fld">
        <label for="s${i}_${f}">${label}</label>
        ${input}
        ${hint ? `<small class="fld-hint">${hint}</small>` : ''}
    </div>`;
// Painéis opcionais ficam fechados: quem só quer o básico não vê 15 campos de uma vez.
const skAdv = (title, sub, body) => `
    <details class="sk-adv">
        <summary><b>${title}</b><small>${sub}</small></summary>
        <div class="sk-fields">${body}</div>
    </details>`;

$('skills').innerHTML = SK_TITLES.map((t, i) => `
    <section class="sk" id="s${i}_box">
        <header class="sk-head">
            <span class="sk-index">${String(i + 1).padStart(2, '0')}</span>
            <h3>${t}</h3>
            <small>Básico primeiro — o resto é opcional</small>
        </header>

        <div class="sk-fields">
            ${skField(i, 'nome', 'Nome da habilidade', `<input id="s${i}_nome" placeholder="Ex.: Bola de Fogo">`)}
            ${skField(i, 'custo', 'Custo de energia', `<input type="number" id="s${i}_custo" placeholder="20" min="1" max="100">`, 'De 1 a 100')}
            <div class="fld" id="s${i}_tipofld">
                <label for="s${i}_tipo">Natureza</label>
                <select id="s${i}_tipo"><option value="dmg">⚔️ Dano</option><option value="heal">💚 Cura</option><option value="buff">📈 Buff</option><option value="debuff">📉 Debuff</option></select>
            </div>
        </div>
        <p class="fx-form-banner" id="s${i}_typehint" style="display:none"></p>

        <div class="sk-modes">
            <label class="chk mode-toggle"><input type="checkbox" id="s${i}_wild"> 🎲 Coringa</label>
            <label class="chk mode-toggle"><input type="checkbox" id="s${i}_steal"> 🌀 Roubo / 📋 Cópia</label>
            <small>Escolha no máximo um. Nesses modos o resto da ficha é ignorado.</small>
        </div>
        <div class="sk-mode-panel" id="s${i}_wildcfg" style="display:none">
            <div class="sk-fields">
                ${skField(i, 'wfrom', 'Sorteia de', `<select id="s${i}_wfrom"><option value="all">Todos</option><option value="allies">Aliados</option><option value="foes">Inimigos</option></select>`)}
                ${skField(i, 'word', 'Ordem do sorteio', `<select id="s${i}_word"><option value="random">Aleatória</option><option value="cycle">Sequência fixa</option></select>`)}
            </div>
            <p class="fx-empty" id="s${i}_whint" style="display:none"></p>
        </div>
        <div class="sk-mode-panel" id="s${i}_stealcfg" style="display:none">
            <div class="sk-fields">
                ${skField(i, 'stmode', 'Modo', `<select id="s${i}_stmode"><option value="steal">🌀 Roubo: bloqueia o dono</option><option value="copy">📋 Cópia: 25% mais barata</option></select>`)}
                ${skField(i, 'stfrom', 'Pega de', `<select id="s${i}_stfrom"><option value="foes">Inimigos</option><option value="allies">Aliados</option><option value="all">Todos</option></select>`)}
                ${skField(i, 'stpick', 'Qual skill', `<select id="s${i}_stpick"><option value="choice">Quem usa escolhe</option><option value="strongest">Automático: a mais forte</option><option value="cheapest">Automático: a mais barata</option></select>`)}
                ${skField(i, 'stdur', 'Duração (s)', `<input type="number" id="s${i}_stdur" value="${STEAL_DURATION}" min="1" max="60">`)}
            </div>
            <p class="fx-empty" id="s${i}_sthint" style="display:none"></p>
        </div>

        <div class="sk-geral" id="s${i}_geral">
            ${skAdv('🟣 Roxa e 💀 Ceifador', 'Opcional · vale para qualquer natureza', `
                <div class="fld fld-wide">
                    <label class="chk"><input type="checkbox" id="s${i}_roxa" title="Vale para dano, cura, buff e debuff"> 🟣 Canalizar (skill roxa)</label>
                    <small class="fld-hint">Gasta a energia na hora e conjura sozinha; não devolve energia se for interrompida.</small>
                </div>
                ${skField(i, 'cmult', 'Velocidade da roxa', `<input type="number" id="s${i}_cmult" placeholder="3" step="0.5" min="0.5">`, 'Padrão 3')}
                ${skField(i, 'reaperE', 'Ceifador: +energia', `<input type="number" id="s${i}_reaperE" placeholder="0" min="0" max="100">`, 'Ao derrotar um alvo')}
                ${skField(i, 'reaperD', 'Ceifador: +segundos de buff', `<input type="number" id="s${i}_reaperD" placeholder="0" min="0" max="10" step="0.5">`, 'Estende todos os seus buffs ativos')}
                ${skField(i, 'reaperHeal', 'Ceifador: curar por aliado', `<input type="number" id="s${i}_reaperHeal" placeholder="0" min="0" max="100">`, 'Ao derrubar, cura HP em cada aliado vivo')}
                ${skField(i, 'reaperBuff', 'Ceifador: buff para o time', `<select id="s${i}_reaperBuff"><option value="">Nenhum</option><option value="haste">⚡ Pressa (energia +75%, 4s)</option><option value="focus">🎯 Foco (acertos garantidos, 4s)</option><option value="efficiency">⚡ Eficiência (-25% de custo, 6s)</option><option value="regen">🌿 Regeneração (3 HP/2s, 6s)</option></select>`, 'Ao derrubar, concede o buff a toda a equipe')}
                ${skField(i, 'reaperBuffDur', 'Duração do buff do Ceifador (s)', `<input type="number" id="s${i}_reaperBuffDur" placeholder="Padrão" min="1" max="30" step="0.5">`, 'Em branco = duração padrão do efeito escolhido')}
            `)}
        </div>

        <div id="s${i}_dmg">
            ${skAdv('⚔️ Golpe', 'O que define o dano base', `
                ${skField(i, 'mult', 'Multiplicador do ATK', `<input type="number" id="s${i}_mult" placeholder="0.4" step="0.1" min="0">`)}
                ${skField(i, 'hits', 'Golpes', `<input type="number" id="s${i}_hits" placeholder="1" min="1">`)}
                ${skField(i, 'cb', 'Bônus de crítico (%)', `<input type="number" id="s${i}_cb" placeholder="0">`)}
                <div class="fld fld-wide"><label class="chk"><input type="checkbox" id="s${i}_aoe"> 🌪️ Em área</label><small class="fld-hint">Atinge toda a equipe inimiga; cada alvo leva metade do dano.</small></div>
                <div class="fld fld-wide"><label class="chk"><input type="checkbox" id="s${i}_inev"> 🎯 Inesquivável</label><small class="fld-hint">O golpe nunca é esquivado.</small></div>
            `)}
            ${skAdv('🔥 Bônus de dano', 'Somam entre si · em branco = não usar', `
                ${skField(i, 'carga', 'Cargas para disparar', `<input type="number" id="s${i}_carga" placeholder="2+" min="2">`, 'As primeiras só carregam')}
                ${skField(i, 'drain', 'Drena energia por golpe', `<input type="number" id="s${i}_drain" placeholder="0" min="1">`)}
                ${skField(i, 'missing', 'Juízo: % da vida perdida do alvo', `<input type="number" id="s${i}_missing" placeholder="40" min="1">`)}
                ${skField(i, 'vengeance', 'Vingança: % da SUA vida perdida', `<input type="number" id="s${i}_vengeance" placeholder="60" min="1">`)}
                ${skField(i, 'hpscale', '% da SUA vida máxima', `<input type="number" id="s${i}_hpscale" placeholder="5" min="0" max="20" step="0.5">`, 'Teto 20%')}
                ${skField(i, 'evascale', '% da SUA esquiva', `<input type="number" id="s${i}_evascale" placeholder="5" min="0" max="20" step="0.5">`, 'Teto 20%')}
            `)}
            ${skAdv('💪 Estilo e risco', 'Bruto não critica nem gera caixas', `
                <div class="fld fld-wide">
                    <label class="chk"><input type="checkbox" id="s${i}_bruto" title="Não critica, não gera caixas e acrescenta dano fixo baseado no ATK"> 💪 Golpe bruto (sem crítico/caixa)</label>
                    <small class="fld-hint">Acerta mesmo na esquiva; o bônus abaixo soma ao ATK.</small>
                </div>
                ${skField(i, 'brutoAtk', '% extra de ATK no golpe bruto', `<input type="number" id="s${i}_brutoAtk" value="25" min="1" max="100" step="1">`, 'Padrão 25%')}
                ${skField(i, 'recoil', 'Recuo: % do dano sofrido', `<input type="number" id="s${i}_recoil" placeholder="0" min="1">`)}
            `)}
        </div>

        <div id="s${i}_heal" style="display:none">
            <p class="fx-form-banner">
                💚 <b>Cura escalada</b>: escolha a base no efeito abaixo — <b>ATK</b> (de quem usa),
                <b>vida máxima de quem usa</b> ou <b>vida máxima de quem recebe</b>.
                <button type="button" class="fx-inline" data-healadd="${i}">+ Adicionar cura escalada</button>
            </p>
        </div>

        <div class="fld fld-desc">
            <label for="s${i}_desc">Descrição livre da habilidade</label>
            <textarea id="s${i}_desc" placeholder="Texto que aparece na ficha do personagem"></textarea>
        </div>

        <div class="fx-box" data-skill="${i}">
            <div class="fx-bar">
                <select id="s${i}_fxsel">${FX_OPTIONS}</select>
                <button type="button" data-add="${i}">+ Adicionar efeito</button>
            </div>
            <p class="fx-empty" style="margin:4px 0 8px">Os efeitos são aplicados na ordem da lista — use ↑/↓ para reorganizar.</p>
            <div id="s${i}_fxlist"></div>
        </div>
    </section>`).join('');

// custo da coringa -> teto do sorteio (WILD_MULT vem de js/engine/wild.js, a mesma regra do motor)
const wildCost = (i) => Math.min(100, Math.max(1, parseInt($(`s${i}_custo`).value) || 20));
SK_TITLES.forEach((_, i) => {
    const dica = () => {
        const el = $(`s${i}_whint`), wild = $(`s${i}_wild`).checked;
        el.style.display = wild ? '' : 'none';
        if (!wild) return;
        const c = wildCost(i);
        el.textContent = `🎲 Gasta ${c} de energia e usa uma skill sorteada de custo até ${Math.floor(c * WILD_MULT)} (pode sair uma mais barata). O dano e os efeitos vêm da skill sorteada.`
            + (c > 45 ? ' ⚠️ Custo alto: o teto já alcança quase qualquer ultimate.' : '');
        el.style.color = c > 45 ? '#ffb347' : '';
    };
    const dicaRoubo = () => {
        const el = $(`s${i}_sthint`), on = $(`s${i}_steal`).checked;
        el.style.display = on ? '' : 'none';
        if (!on) return;
        const c = wildCost(i), dur = Math.min(60, Math.max(1, parseInt($(`s${i}_stdur`).value) || STEAL_DURATION));
        const copy = $(`s${i}_stmode`).value === 'copy';
        const de = { foes: 'dos inimigos', allies: 'dos seus aliados', all: 'de qualquer lutador' }[$(`s${i}_stfrom`).value] || 'dos inimigos';
        const quem = { choice: 'a skill que você escolher', strongest: 'a skill mais forte', cheapest: 'a skill mais barata' }[$(`s${i}_stpick`).value] || 'a skill que você escolher';
        el.textContent = `${copy ? '📋' : '🌀'} Gasta ${c} de energia, pega ${quem} ${de} e coloca no lugar desta habilidade por ${dur}s. `
            + (copy ? `O dono continua usando a skill dele; a skill copiada custa ${Math.round(COPY_COST_MULT * 100)}% do custo original. ` : 'O dono fica sem usar essa skill enquanto você a tiver. ')
            + 'A skill alvo usa o seu ATK/buffs; ao fim, esta habilidade volta.';
        el.style.color = '';
    };
    const sync = () => {
        const wild = $(`s${i}_wild`).checked, steal = $(`s${i}_steal`).checked;
        const special = wild || steal;
        $(`s${i}_box`).classList.toggle('is-wild', wild);
        $(`s${i}_box`).classList.toggle('is-steal', steal);
        $(`s${i}_geral`).style.display = special ? 'none' : '';
        const tipo = $(`s${i}_tipo`).value;
        $(`s${i}_dmg`).style.display = !special && tipo === 'dmg' ? '' : 'none';
        $(`s${i}_heal`).style.display = !special && tipo === 'heal' ? '' : 'none';
        const hint = $(`s${i}_typehint`);
        hint.style.display = special ? 'none' : '';
        hint.textContent = ({
            dmg: '⚔️ Dano: a base é ATK × multiplicador. Vida máxima/esquiva são BÔNUS PEQUENOS que somam (até 10% cada). Efeitos de cura/dreno continuam abaixo.',
            heal: '💚 Cura: adicione o efeito "Cura escalada" e escolha a base — ATK, vida máxima sua ou vida máxima de quem recebe. HP fixo é opcional.',
            buff: '📈 Buff: use os efeitos de atributo/buff abaixo. Nenhum golpe será rolado.',
            debuff: '📉 Debuff: use os efeitos de controle/nerf abaixo. Nenhum golpe será rolado.'
        })[tipo] || '';
        $(`s${i}_tipofld`).style.display = special ? 'none' : '';
        $(`s${i}_wildcfg`).style.display = wild ? '' : 'none';
        $(`s${i}_stealcfg`).style.display = steal ? '' : 'none';
        $(`s${i}_fxlist`).closest('.fx-box').style.display = special ? 'none' : '';
        dica(); dicaRoubo();
    };
    // coringa e roubo/cópia são excludentes: marcar um desmarca o outro
    $(`s${i}_wild`).onchange = () => { if ($(`s${i}_wild`).checked) $(`s${i}_steal`).checked = false; sync(); };
    $(`s${i}_steal`).onchange = () => { if ($(`s${i}_steal`).checked) $(`s${i}_wild`).checked = false; sync(); };
    [`s${i}_custo`, `s${i}_stdur`, `s${i}_stmode`, `s${i}_stfrom`, `s${i}_stpick`].forEach(id => $(id).addEventListener('input', sync));
    $(`s${i}_tipo`).onchange = sync;
    sync();
    drawFx(i);
});

$('skills').addEventListener('click', (ev) => {
    // ---- atalho da habilidade de cura ----
    const healBtn = ev.target.closest('button[data-healadd]');
    if (healBtn) {
        const i = +healBtn.dataset.healadd;
        fx[i].push(newFx('heal_scaled'));
        drawFx(i);
        return;
    }
    const skillBox = ev.target.closest('.fx-box');
    const i = Number(skillBox?.dataset.skill);
    if (!Number.isInteger(i)) return;

    // ---- adicionar efeito na lista raiz da habilidade (barra própria de cada cartão) ----
    const rootAdd = ev.target.closest('button[data-add]');
    if (rootAdd) {
        const type = $(`s${i}_fxsel`)?.value || 'vulnerable';
        const minCost = FX[type]?.minCost;
        if (minCost && fxListCost(i, '') < minCost) {
            alert(`Efeito "${FX[type].label}" exige habilidade de custo ≥ ${minCost}E. Ajuste o custo da habilidade para 50+ primeiro.`);
            return;
        }
        fx[i].push(newFx(type));
        drawFx(i);
        return;
    }
    // ---- adicionar habilidade própria em um cartão invoke ----
    const addSkillBtn = ev.target.closest('[data-fxaddskill]');
    if (addSkillBtn) {
        const list = resolveFxList(fx[i], addSkillBtn.dataset.fxaddskill || '');
        list.push(newSkillCard());
        drawFx(i);
        return;
    }
    // ---- adicionar efeito em qualquer lista (raiz ou aninhada) ----
    const addBtn = ev.target.closest('[data-fxadd]');
    if (addBtn) {
        const listPath = addBtn.dataset.fxadd || '';
        const sel = addBtn.closest('.fx-addbar')?.querySelector('.fx-add-sel');
        const type = sel?.value || 'vulnerable';
        const minCost = FX[type]?.minCost;
        // respeita o custo mínimo: Congelar só cabe em skills de 50+E
        if (minCost && fxListCost(i, listPath) < minCost) {
            alert(`Efeito "${FX[type].label}" exige habilidade de custo ≥ ${minCost}E. Ajuste o custo da habilidade para 50+ primeiro.`);
            return;
        }
        const list = resolveFxList(fx[i], listPath);
        list.push(newFx(type));
        drawFx(i);
        return;
    }
    // ---- remover ou reordenar cartões (efeitos ou habilidades próprias) ----
    const rmBtn = ev.target.closest('[data-fxrm]');
    if (rmBtn) {
        const target = resolveFxParent(fx[i], rmBtn.dataset.fxrm);
        if (target) target.list.splice(target.index, 1);
        drawFx(i);
        return;
    }
    const mvBtn = ev.target.closest('[data-fxmv]');
    if (mvBtn) {
        const [path, dir] = mvBtn.dataset.fxmv.split(':');
        const target = resolveFxParent(fx[i], path);
        if (!target) return;
        const k = target.index + Number(dir);
        if (k < 0 || k >= target.list.length) return;
        [target.list[target.index], target.list[k]] = [target.list[k], target.list[target.index]];
        drawFx(i);
    }
});

function onFxParamEdit(ev) {
    const el = ev.target.closest?.('[data-fxpath][data-fxkey]');
    if (el) {
        const i = Number(el.closest('.fx-box')?.dataset.skill);
        if (!Number.isInteger(i)) return;
        const card = resolveFxCard(fx[i], el.dataset.fxpath);
        if (!card) return;
        if (!card.vals) card.vals = {};
        card.vals[el.dataset.fxkey] = el.type === 'checkbox' ? el.checked : el.value;
        // Selects e checkboxes mudam a visibilidade dos campos e o resumo; texto/número só
        // atualizam descrições e prévias (sem perder o foco do campo).
        if (el.tagName === 'SELECT' || el.type === 'checkbox') drawFx(i);
        else refreshFxUi(i);
        return;
    }
    // Campos da habilidade do dono alimentam a prévia de "Iguais às habilidades do dono".
    if (ev.target.closest?.('#skills')) refreshAllOwnerPreviews();
}
$('skills').addEventListener('input', onFxParamEdit);
$('skills').addEventListener('change', onFxParamEdit);

// ---------- cálculo ----------
const num = (id) => parseInt($(id).value) || 0;
const pts = () => Object.fromEntries(STATS.map(([k]) => [k, num('p_' + k)]));
const ov = (k) => { const v = $('o_' + k).value; return v === '' ? null : parseInt(v); };
const statsFinal = () => { const p = pts(); return Object.fromEntries(STATS.map(([k]) => [k, ov(k) ?? (BASE[k] + p[k] * PER_PT[k])])); };
const totalPts = () => RULES[$('raridade').value].pts + (num('nivel') || 1) - 1;
const restantes = () => totalPts() - Object.values(pts()).reduce((a, b) => a + b, 0);

function calcular() {
    const r = restantes();
    $('ptsDisplay').textContent = `Pontos Disponíveis: ${r} / ${totalPts()}`;
    $('ptsDisplay').style.background = r < 0 ? 'rgba(255,85,85,.2)' : 'rgba(0,122,204,.2)';
    const s = statsFinal();
    STATS.forEach(([k]) => { $('r_' + k).textContent = s[k]; });
}
function atualizarRegras() {
    const max = RULES[$('raridade').value].maxLv;
    $('nivel').max = max;
    if (num('nivel') > max) $('nivel').value = max;
    calcular();
}
function toggleEspec() {
    const dupla = $('tipoEspec').value === 'Dupla';
    $('colElemento').style.display = dupla ? 'none' : 'block';
    $('colFuncao2').style.display = dupla ? 'block' : 'none';
}
$('raridade').oninput = atualizarRegras;
$('tipoEspec').oninput = toggleEspec;
['nivel', ...STATS.map(([k]) => 'p_' + k), ...STATS.map(([k]) => 'o_' + k)].forEach(id => $(id).oninput = calcular);

// ---------- montagem do personagem ----------
const slug = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

function buildSkill(i) {
    const n = (f) => $(`s${i}_${f}`).value;
    const name = n('nome').trim();
    if (!name) throw new Error(`Habilidade ${i + 1}: falta o nome.`);

    // ROUBO: escolhe uma skill de outro lutador e ocupa o próprio slot por alguns segundos (js/engine/steal.js)
    if ($(`s${i}_steal`).checked) {
        const duration = Math.min(60, Math.max(1, parseInt(n('stdur')) || STEAL_DURATION));
        return { name, cost: Math.min(100, Math.max(1, parseInt(n('custo')) || 20)), type: 'buff', mult: 0, hits: 0, critBonus: 0, critMult: 1, effects: [], desc: n('desc').trim(),
            steal: { mode: n('stmode') === 'copy' ? 'copy' : 'steal', from: n('stfrom'), pick: n('stpick'), duration } };
    }

    // CORINGA: o custo é dela; dano e efeitos vêm da skill sorteada (ver js/engine/wild.js)
    if ($(`s${i}_wild`).checked) {
        const cost = wildCost(i);
        if (cost > 45 && !confirm(`Habilidade ${i + 1}: com custo ${cost} o teto do sorteio chega a ${Math.floor(cost * WILD_MULT)}, então ela pode sortear qualquer ultimate. Salvar assim mesmo?`))
            throw new Error(`Habilidade ${i + 1}: reduza o custo da coringa (recomendado até 45).`);
        return { name, cost, type: 'buff', mult: 0, hits: 0, critBonus: 0, critMult: 1, effects: [], desc: n('desc').trim(),
            wild: { from: n('wfrom'), order: n('word') } };
    }

    const type = n('tipo'), dmg = type === 'dmg';
    const cost = Math.min(100, Math.max(1, parseInt(n('custo')) || 20));
    // respeita o custo mínimo do efeito (ex.: Congelar só em skills de 50+E)
    for (const x of fx[i]) {
        const fxdef = FX[x.type], need = fxdef?.minCost;
        if (need && cost < need) throw new Error(`Habilidade ${i + 1} (${fxdef.label}): exige custo de ao menos ${need}E (ficou ${cost}E).`);
    }

    let effects = fx[i].map((x) => {
        const d = FX[x.type];
        try {
            if (d.dmgOnly && !dmg) throw new Error('só funciona em skill de Dano.');
            const e = toEffect(x.type, x.vals);
            normalize(e);                                  // o motor valida o efeito antes de salvar
            return e;
        } catch (err) { throw new Error(`Habilidade ${i + 1} (${d.label}): ${err.message}`); }
    });
    // dano em si mesmo vai sempre por último: se derrubar o lutador, os outros efeitos já foram aplicados
    const selfDmg = (e) => e.type === 'damage' && e.target === 'self';
    effects = [...effects.filter(e => !selfDmg(e)), ...effects.filter(selfDmg)];
    if (!dmg && !effects.length) throw new Error(`Habilidade ${i + 1}: ${type} precisa de pelo menos um efeito.`);

    const s = {
        name, cost, type,
        mult: dmg ? (parseFloat(n('mult')) || 0.3) : 0,
        hits: dmg ? Math.max(1, parseInt(n('hits')) || 1) : 0,
        critBonus: dmg ? (parseInt(n('cb')) || 0) : 0, critMult: 1, effects, desc: n('desc').trim()
    };
    // Roxa e Ceifador valem para QUALQUER natureza (dano, cura, buff, debuff) — não só para ataques.
    if ($(`s${i}_roxa`).checked) { s.channel = true; s.channelMult = parseFloat(n('cmult')) || 3; }
    const reE = parseInt(n('reaperE')); if (reE > 0) s.reaperEnergy = Math.min(100, reE);
    const reD = parseFloat(n('reaperD')); if (reD > 0) s.reaperDuration = Math.min(10, reD);
    const reH = parseInt(n('reaperHeal')); if (reH > 0) s.reaperHeal = Math.min(100, reH);
    const reB = String(n('reaperBuff') || '');
    if (reB && !['haste', 'focus', 'efficiency', 'regen'].includes(reB))
        throw new Error(`Habilidade ${i + 1}: buff do Ceifador inválido (${reB}).`);
    if (reB) {
        s.reaperBuff = reB;
        const reBD = parseFloat(n('reaperBuffDur')); if (reBD > 0) s.reaperBuffDur = Math.min(30, reBD);
    }
    if (dmg) {
        if ($(`s${i}_aoe`).checked) s.aoe = true;
        if ($(`s${i}_inev`).checked) s.unavoidable = true;
        const cg = parseInt(n('carga')); if (cg > 1) s.chargeRequired = cg;
        const dr = parseInt(n('drain')); if (dr > 0) s.drainEnergy = dr;
        const ms = parseFloat(n('missing')); if (ms > 0) s.missingHp = ms / 100;          // 40 -> 0.4
        const vg = parseFloat(n('vengeance')); if (vg > 0) s.vengeance = vg / 100;        // 60 -> 0.6
        const hs = parseFloat(n('hpscale')); if (hs > 0) s.hpScale = Math.min(0.2, hs / 100); // até 20% da vida máxima
        const es = parseFloat(n('evascale')); if (es > 0) s.evaScale = Math.min(0.2, es / 100); // até 20% da esquiva final
        const rc = parseInt(n('recoil')); if (rc > 0) s.recoil = rc;
        if ($(`s${i}_bruto`).checked) {
            const pct = Math.max(1, Math.min(100, parseInt(n('brutoAtk')) || 0));
            if (!pct) throw new Error(`Habilidade ${i + 1}: o golpe bruto precisa de um % de ATK extra (ex.: 25).`);
            s.bruto = true;
            s.brutoAtk = pct / 100;                       // 25 -> 0.25 (fração do ATK somada a cada golpe)
        }
    }
    return s;
}

function buildChar() {
    const nome = $('nome').value.trim();
    if (!nome) throw new Error('Digite o nome do personagem.');
    if (restantes() < 0) throw new Error('Você gastou mais pontos do que tem.');
    const id = slug(nome);
    const idManual = ($('idManual').value || '').trim();
    const finalId = idManual ? slug(idManual) : id;
    if (!finalId) throw new Error('O nome precisa ter letras ou números.');
    const dupla = $('tipoEspec').value === 'Dupla';
    const s = statsFinal();
    const formOnly = $('formOnly').checked;
    const obtencao = obtencaoSelecionada();
    if (!formOnly && !obtencao.length) throw new Error('Selecione pelo menos uma forma de obtenção (ou marque "Somente forma").');
    const eventId = formOnly ? '' : $('eventoId').value;
    if (eventId && !obtencao.includes('evento')) obtencao.push('evento');
    return {
        id: finalId, name: nome, rarity: RULES[$('raridade').value].db, level: num('nivel') || 1,
        role: $('funcao1').value, types: [dupla ? $('selectFuncao2').value : $('selectElemento').value],
        image: $('imagem').value.trim(),
        hp: s.vida, maxHp: s.vida, atk: s.atq, crit: s.crit, eva: s.esq,
        skills: [0, 1, 2].map(buildSkill),
                ...($('mundo').value ? { world: $('mundo').value } : {}),
                ...(formOnly ? { formOnly: true } : {}),
                ...(eventId ? { eventId } : {}),
        obtencao,
        pontos: pts(), criadoEm: Date.now()
    };
}

function fichaTexto(c) {
    const dupla = $('tipoEspec').value === 'Dupla';
    const de = { all: 'qualquer lutador', allies: 'seus aliados', foes: 'os inimigos' };
    const mundo = CREATOR_WORLDS.find(w => w.id === c.world);      // usado no cabeçalho da ficha
    const evt = getSeasonalEvent(c.eventId);
    const formOnly = c.formOnly === true;
    const obt = formOnly ? 'Somente forma — sem drop; usada como destino de Transformação total'
        : obtencaoDe(c).map(k => SOURCES.find(s => s.key === k)?.label).filter(Boolean).join(', ');
    const sk = c.skills.map(s => {
        const wild = s.wild ? `\n🎲 Coringa: usa uma skill sorteada (${de[s.wild.from] || 'qualquer lutador'}, custo até ${Math.floor(s.cost * WILD_MULT)}${s.wild.order === 'cycle' ? ', em sequência fixa' : ''})` : '';
        const copy = s.steal?.mode === 'copy';
        const steal = s.steal ? `\n${copy ? '📋 Cópia' : '🌀 Roubo'}: pega ${s.steal.pick === 'choice' ? 'a skill que você escolher' : s.steal.pick === 'strongest' ? 'a mais forte' : 'a mais barata'} ${de[s.steal.from] || 'dos inimigos'} e coloca no lugar desta habilidade por ${s.steal.duration || STEAL_DURATION}s${copy ? ` (o dono continua usando a dele; a skill copiada custa ${Math.round(COPY_COST_MULT * 100)}% do custo)` : ' (o dono fica sem usar a dele)'}` : '';
        const inev = s.unavoidable ? '\n🎯 Inesquivável: o golpe sempre acerta' : '';
        const bruto = s.bruto ? `\n💪 Bruto: não critica nem gera caixas; +${Math.round((s.brutoAtk || 0) * 100)}% do ATK por golpe (essa parte acerta mesmo se o alvo esquivar)` : '';
        const escala = `${s.hpScale > 0 ? `\n🩸 Dano extra: +${Math.round(s.hpScale * 100)}% da sua vida máxima por golpe` : ''}${s.evaScale > 0 ? `\n🌀 Dano extra: +${Math.round(s.evaScale * 100)}% da sua esquiva por golpe` : ''}`;
        return `\n${s.name}:\nEfeito/dano: ${s.desc}${wild}${steal}${inev}${bruto}${escala}${s.effects.length ? '\n' + s.effects.map(e => '• ' + describeEffect(e)).join('\n') : ''}\nGasta: ${skillCost(s)} de barra${copy ? ` (a skill copiada custa ${Math.round(COPY_COST_MULT * 100)}% do custo original)` : ''}`;
    }).join('\n');
    return `Raridade: ${$('raridade').value}
Nível: ${c.level}
Nome: ${c.name}
Função: ${c.role}
${mundo ? `Mundo: ${mundo.icon} ${mundo.name}\n` : ''}Função: ${c.role}
${dupla ? 'Função Secundária' : 'Elemento'}: ${c.types[0]}
${formOnly ? '⚡ Ficha de forma (não entra na coleção)\n' : evt ? `Evento: ${evt.icon} ${evt.name}\n` : ''}Obtido por: ${obt}

Vida: ${c.hp}
Ataque: ${c.atk}
Esquiva: ${c.eva}
Crítico: ${c.crit}
${sk}`.trim();
}

// ---------- imagem ----------
// pasta: grava o arquivo em img/ pelo navegador (Chrome/Edge; nos outros, baixa o arquivo para você mover)
// banco: guarda a imagem como data URI no campo "image" da ficha (limite abaixo; pixel art costuma ter poucos KB)
const MAX_DB_BYTES = 120 * 1024;
const CAN_FOLDER = typeof window.showDirectoryPicker === 'function';
let dirHandle = null;
const imgFile = () => $('imgFile').files[0] || null;
const extOf = (f) => ({ 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg' }[f.type] || 'png');
const kb = (n) => Math.round(n / 1024);

function imgNote() {
    const f = imgFile(), m = $('imgMode').value;
    $('imgNote').textContent = m === 'folder'
        ? (CAN_FOLDER ? 'Ao salvar, o navegador pede a pasta do projeto (ou a pasta img) para gravar o arquivo. Depois, publique a pasta img junto com o site.'
            : 'Este navegador não grava em pastas (use Chrome ou Edge). O arquivo será baixado para você colocar em img/.')
        : m === 'db'
            ? `A imagem vai dentro da ficha no banco${f ? ` (${kb(f.size)} KB, máximo ${kb(MAX_DB_BYTES)} KB)` : ` (máximo ${kb(MAX_DB_BYTES)} KB)`}. Carrega junto com o catálogo, então prefira imagens pequenas.`
        : m === 'imgbb'
            ? 'A imagem vai para o imgbb (serviço gratuito, aceita hotlink) e a URL vira "Imagem". Não precisa publicar nada no projeto. Requer a chave do imgbb em js/data/imgbb.js.'
            : 'Só o caminho/URL digitado em "Imagem" é salvo; o arquivo não é enviado.';
}
$('imgMode').onchange = imgNote;
$('imgFile').onchange = () => {
    const f = imgFile();
    $('imgPrev').style.display = f ? '' : 'none';
    if (f) {
        $('imgPrev').src = URL.createObjectURL(f);
        if ($('imgMode').value === 'path') $('imgMode').value = CAN_FOLDER ? 'folder' : 'db';
    }
    imgNote();
};
imgNote();

function baixar(f, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(f);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// Devolve uma frase para o status. Preenche c.image com o que deve ir para o banco.
async function storeImage(c) {
    const mode = $('imgMode').value, f = imgFile();
    if (mode === 'path') return '';
    if (!f) throw new Error('Escolha o arquivo da imagem (ou mude o destino para "Só o caminho/URL").');
    if (!f.type.startsWith('image/')) throw new Error('O arquivo precisa ser uma imagem.');

    if (mode === 'db') {
        if (f.size > MAX_DB_BYTES) throw new Error(`A imagem tem ${kb(f.size)} KB e o limite para guardar no banco é ${kb(MAX_DB_BYTES)} KB. Reduza o arquivo ou use "Pasta img do projeto".`);
        c.image = await new Promise((res, rej) => {
            const r = new FileReader();
            r.onload = () => res(r.result);
            r.onerror = () => rej(new Error('Não consegui ler a imagem.'));
            r.readAsDataURL(f);
        });
        return `Imagem guardada no banco (${kb(f.size)} KB).`;
    }

    if (mode === 'imgbb') {
        c.image = await uploadToImgbb(f);
        $('imagem').value = c.image;
        $('imgPrev').src = c.image;
        $('imgPrev').style.display = 'block';
        return `Imagem enviada para o imgbb (${kb(f.size)} KB).`;
    }

    // pasta: se o campo "Imagem" já tem img/arquivo.ext, usa esse nome; senão cria <id>_pixelart.<ext>
    const typed = $('imagem').value.trim().match(/^img\/([\w.\-]+)$/);
    const name = typed ? typed[1] : `${c.id}_pixelart.${extOf(f)}`;
    c.image = `img/${name}`;
    $('imagem').value = c.image;

    if (CAN_FOLDER) {
        try {
            if (!dirHandle) dirHandle = await window.showDirectoryPicker({ mode: 'readwrite' });
            if (dirHandle.name !== 'img') {
                try { await dirHandle.getFileHandle('index.html'); }
                catch {
                    if (!confirm('Esta pasta não parece ser a do projeto (não tem index.html). Gravar mesmo assim?')) { dirHandle = null; throw new Error('Gravação cancelada.'); }
                }
            }
            const dir = dirHandle.name === 'img' ? dirHandle : await dirHandle.getDirectoryHandle('img', { create: true });
            let exists = true;
            try { await dir.getFileHandle(name); } catch { exists = false; }
            if (exists && !confirm(`Já existe img/${name}. Substituir?`)) throw new Error('Gravação cancelada (o arquivo já existia).');
            const w = await (await dir.getFileHandle(name, { create: true })).createWritable();
            await w.write(f);
            await w.close();
            return `Imagem gravada em img/${name}.`;
        } catch (e) {
            if (e.name === 'AbortError') throw new Error('Você cancelou a escolha da pasta. Nada foi salvo.');
            if (/^Gravação cancelada/.test(e.message)) throw e;
            console.warn('[criador] não consegui gravar na pasta, baixando o arquivo', e);
        }
    }
    baixar(f, name);
    return `Imagem baixada como ${name}: coloque na pasta img/ do projeto.`;
}

// ---------- gerar + salvar ----------
$('btnGerar').onclick = async () => {
    let c;
    try { c = buildChar(); } catch (e) { return alert(e.message); }

    // a imagem vem primeiro: escolher a pasta precisa acontecer logo após o clique
    const st = $('status');
    st.textContent = $('imgMode').value === 'imgbb' ? 'Enviando a imagem para o imgbb…' : 'Preparando a imagem…';
    let imgMsg = '';
    try { imgMsg = await storeImage(c); } catch (e) { return alert(e.message); }

    const out = $('output');
    out.textContent = fichaTexto(c);
    out.style.display = 'block';
    try { await navigator.clipboard.writeText(out.textContent); } catch {}

    const btn = $('btnGerar');
    btn.disabled = true;
    st.textContent = 'Salvando no Firebase...';
    try {
        if (await characterExists(c.id) && !confirm(`Já existe "${c.id}" no banco. Sobrescrever?`)) {
            st.textContent = 'Ficha gerada, mas NÃO salva (já existia).';
            return;
        }
        await saveCharacter(c);
        st.textContent = `✅ ${c.name} salvo no banco (id: ${c.id}) e ficha copiada!${imgMsg ? ' ' + imgMsg : ''}`;
        // atualiza a lista e seleciona o que acabou de ser salvo
        await carregarLista();
        $('existente').value = c.id;
    } catch (e) {
        console.error(e);
        st.textContent = '❌ Ficha gerada, mas não foi possível salvar: confira a config e as regras do Firebase em js/db.js.';
    } finally {
        btn.disabled = false;
    }
};

atualizarRegras();

// ================= EDITAR UM EXISTENTE =================
// Lista personagens do banco (fallback json local) e preenche a tela com os detalhes daquele escolhido.
let existentes = [];
const FUNCOES_SET = new Set(FUNCOES.map(([v]) => v));
const ELEMENTOS_SET = new Set(ELEMENTOS);

async function carregarLista({ force = false } = {}) {
    try {
        const d = await import('../data/db.js');
        existentes = force ? await d.loadCharacters({ force: true }) : await d.loadCharacters();
        const sel = $('existente');
        sel.innerHTML = '<option value="">— novo personagem —</option>'
            + existentes.map(c => `<option value="${esc(c.id)}">${esc(c.name)} (${esc(c.rarity || '')})</option>`).join('');
    } catch (err) { console.warn('[criador] não consegui listar personagens', err); }
}
$('btnCarregar').onclick = () => carregarLista({ force: true });

// Efeito "normalizado" (do motor) → carta da interface { type, vals }. Se a skill saiu de uma
// transformação parcial, sua composição não casa com o cartão — devolve null.
// Converte um efeito normalizado do motor no "cartão" da interface { type, vals }.
// Retorna null quando um efeito não tem cartão dedicado (aparece como aviso e some).
function fxFromEffectRaw(raw) {
    const n = normalize(raw);

    // --- TRANSFORMAÇÃO PARCIAL (`form`, `tickEveryMs`, `tickEffects`) → cartão transform_form ---
    if (n.type === 'transform' && (n.form || n.tickEveryMs)) {
        const f = n.form || {};
        const vals = { duration: n.duration ?? 10 };
        // básicos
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
        // troca de habilidade: se tem 1 slot trocado, preenche o bloco de troca; se tem vários, usa o JSON avançado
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

    // --- demais efeitos: pelo cartão dedicado ---
    if (!FX[n.type]) return null;                                           // sem cartão
    const d = FX[n.type];
    const vals = {};
    for (const p of d.p) {
        if (p.group) continue;                                              // grupos de layout não têm dado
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
        else vals[p.key] = p.def ?? '';
    }
    // transformação total fixa tudo no catálogo (into)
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
// Ao carregar uma ficha, abre só os painéis avançados que realmente têm dados —
// os campos vazios continuam escondidos para não assustar quem está começando.
function openUsedSections(i, s) {
    const ignore = new Set([`s${i}_brutoAtk`, `s${i}_stdur`]);   // sempre vêm preenchidos, mas são só padrão
    $(`s${i}_box`).querySelectorAll('.sk-adv').forEach(d => {
        const used = [...d.querySelectorAll('input,select')].some(el => {
            if (ignore.has(el.id)) return false;
            if (el.type === 'checkbox') return el.checked;
            return String(el.value ?? '').trim() !== '';
        });
        d.open = !!s && used;
    });
}

function fillSkill(i, s) {
    const set = (f, v) => { $('s' + i + '_' + f).value = v ?? ''; };
    const c = $('s' + i + '_wild'), st = $('s' + i + '_steal');
    if (!s || !s.name) {
        set('nome', ''); set('custo', ''); set('tipo', 'dmg');
        c.checked = false; st.checked = false;
        fx[i].length = 0; drawFx(i);
        openUsedSections(i, null);
        $('s' + i + '_tipo').dispatchEvent(new Event('change'));
        return;
    }
    set('nome', s.name); set('custo', s.cost ?? 20); set('tipo', s.type ?? 'dmg');
    c.checked = !!s.wild; st.checked = !!s.steal;
    if (s.wild) { set('wfrom', s.wild?.from ?? 'all'); set('word', s.wild?.order ?? 'random'); }
    if (s.steal) { set('stmode', s.steal?.mode ?? 'steal'); set('stfrom', s.steal?.from ?? 'foes'); set('stpick', s.steal?.pick ?? 'choice'); set('stdur', s.steal?.duration ?? STEAL_DURATION); }
    $('s' + i + '_roxa').checked = !!s.channel;
    set('cmult', s.channelMult ?? '');
    set('reaperE', s.reaperEnergy ?? '');
    set('reaperD', s.reaperDuration ?? '');
    set('reaperHeal', s.reaperHeal ?? '');
    set('reaperBuff', s.reaperBuff ?? '');
    set('reaperBuffDur', s.reaperBuffDur ?? '');
    if (s.type === 'dmg') {
        set('mult', s.mult ?? 0.5); set('hits', s.hits ?? 1); set('cb', s.critBonus ?? 0);
        $('s' + i + '_aoe').checked = !!s.aoe;
        set('carga', s.chargeRequired ?? ''); set('drain', s.drainEnergy ?? '');
        set('missing', s.missingHp != null ? Math.round(s.missingHp * 100) : '');
        set('vengeance', s.vengeance != null ? Math.round(s.vengeance * 100) : '');
        set('hpscale', s.hpScale != null ? Math.min(20, Math.round(s.hpScale * 100)) : '');
        set('evascale', s.evaScale != null ? Math.min(20, Math.round(s.evaScale * 100)) : '');
        set('recoil', s.recoil ?? '');
        $('s' + i + '_inev').checked = !!s.unavoidable;
        $('s' + i + '_bruto').checked = !!s.bruto;
        set('brutoAtk', s.brutoAtk != null ? Math.round(s.brutoAtk * 100) : 25);
    }
    set('desc', s.desc ?? '');
    // efeitos: tentativa; transformação parcial é descartada com aviso
    fx[i].length = 0;
    const pulados = [];
    for (const raw of s.effects || []) {
        const r = fxFromEffectRaw(raw);
        if (r) fx[i].push(r); else pulados.push(raw.type || '?');
    }
    drawFx(i);
    if (pulados.length) {
        const p = document.createElement('div');
        p.className = 'w';
        p.style.cssText = 'color:#ffb347;font-size:.82rem;margin-top:6px';
        p.textContent = `⚠️ ${pulados.length} efeito(s) não aparecem na tela (salvar remove): ${pulados.join(', ')}`;
        $('s' + i + '_fxlist').closest('.fx-box').appendChild(p);
    }
    c.dispatchEvent(new Event('change'));
    st.dispatchEvent(new Event('change'));
    $('s' + i + '_tipo').dispatchEvent(new Event('change'));
    $('s' + i + '_custo').dispatchEvent(new Event('input'));
    openUsedSections(i, s);
    $('s' + i + '_stmode').dispatchEvent(new Event('change'));
    $('s' + i + '_stfrom').dispatchEvent(new Event('change'));
    $('s' + i + '_stpick').dispatchEvent(new Event('change'));
}

async function preencherPersonagem(c) {
    if (!c) return;
    // base
    $('nome').value = c.name || '';
    const rk = Object.entries(RULES).find(([, r]) => (r.db || 'normal') === (c.rarity || 'normal'))?.[0];
    $('raridade').value = rk || 'Normal';
    $('nivel').value = c.level ?? 1;
    atualizarRegras();
    $('mundo').value = c.world || '';
    $('formOnly').checked = c.formOnly === true;
    syncFormOnly();
    if (!c.formOnly) $('eventoId').value = c.eventId || '';
    setObtencao(obtencaoDe(c));
    $('imagem').value = c.image || '';
    // função / elemento
    const tipos = Array.isArray(c.types) ? c.types : [c.types].filter(Boolean);
    const dupla = tipos.length >= 2 && FUNCOES_SET.has(tipos[0]) && FUNCOES_SET.has(tipos[1]);
    if (dupla) {
        $('tipoEspec').value = 'Dupla'; toggleEspec();
        $('funcao1').value = tipos[0]; $('selectFuncao2').value = tipos[1];
    } else {
        $('tipoEspec').value = 'Elemento'; toggleEspec();
        if (ELEMENTOS_SET.has(tipos[0])) $('selectElemento').value = tipos[0];
        $('funcao1').value = FUNCOES_SET.has(c.role) ? c.role : FUNCOES[0][0];
    }
    // stats: pontos e overrides
    const p = c.pontos || {};
    STATS.forEach(([k]) => $('p_' + k).value = p[k] ?? 0);
    const F = { vida: 'hp', atq: 'atk', esq: 'eva', crit: 'crit' };
    STATS.forEach(([k, , cls]) => {
        const expected = BASE[k] + (p[k] ?? 0) * PER_PT[k];
        const saved = Number(c[F[k]]);
        $('o_' + k).value = Number.isFinite(saved) && saved !== expected ? saved : '';
    });
    calcular(); toggleEspec(); atualizarRegras();
    // skills
    for (let i = 0; i < 3; i++) fillSkill(i, c.skills?.[i]);
    // id (usado para sobrescrever ao salvar)
    $('idManual').value = c.id || '';
    // imagem
    $('imgPrev').src = c.image || '';
    $('imgPrev').style.display = c.image ? 'block' : 'none';
}

$('existente').onchange = () => {
    const c = existentes.find(x => x.id === $('existente').value);
    if (c) preencherPersonagem(c);
};
carregarLista();
