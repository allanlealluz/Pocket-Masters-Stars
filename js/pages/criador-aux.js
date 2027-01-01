// js/pages/criador-aux.js — script da página pages/criador-aux.html (extraído do HTML).
import { normalize } from '../engine/effects.js';
import { describeEffect } from '../engine/describe.js';
import { WORLDS } from '../data/story-data.js';
import { ALTERNATE_WORLDS } from '../data/planets.js';
import { BOSS_HUNT_ARTIFACTS } from '../data/mode-artifacts.js';
import { requireAdmin } from '../data/cloud.js';
import {
    toInvokeEffect, newSkillCard, skillCardFromRaw, fxFromEffectRaw,
    SKILL_PARAMS, skillSummary, invokePreviewHtml, isParamVisible,
    resolveFxCard, resolveFxList, resolveFxParent
} from './fx-catalog.js';

await requireAdmin();   // escrita no catálogo exige login + claim admin

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const auxWorldOptions = (list) => list.map(w => `<option value="${w.id}">${w.icon} ${w.name}</option>`).join('');
$('mundo').innerHTML = '<option value="">- Sem filiação -</option>'
    + `<optgroup label="Mundos da história">${auxWorldOptions(WORLDS)}</optgroup>`
    + `<optgroup label="Versões alternativas">${auxWorldOptions(ALTERNATE_WORLDS)}</optgroup>`;
// Dominação continua só com os 6 mundos da história.
$('domMundo').innerHTML = WORLDS.map(w => `<option value="${w.id}">${w.icon} ${w.name}</option>`).join('');
$('bhBoss').innerHTML = BOSS_HUNT_ARTIFACTS.map(a => `<option value="${esc(a.bossHuntBoss)}">${esc(a.icon)} ${esc(a.name)}</option>`).join('');

function sincronizarOrigem() {
    const o = $('origem').value;
    $('mundo').closest('.col').hidden = o !== 'historia';
    $('loc-dominacao').hidden = o !== 'domination';
    $('loc-dominacao-regiao').hidden = o !== 'domination';
    $('loc-coliseu').hidden = o !== 'coliseu';
    $('loc-bosshunt').hidden = o !== 'bosshunt';
}
$('origem').onchange = sincronizarOrigem;
sincronizarOrigem();

// ================= PASSIVOS =================
const PASSIVOS = [
    ['energyRegenMult', 'Energia ×', 'num'], ['damageDealtMult', 'Dano causado ×', 'num'], ['damageTakenMult', 'Dano sofrido ×', 'num'],
    ['reflectPercent', 'Reflete % do dano', 'num'], ['lifestealPercent', 'Rouba % de vida', 'num'], ['counterPercent', 'Contra-ataca %', 'num'],
    ['atkBonus', 'Bônus de ATK (pode ser negativo)', 'num'], ['enemyAtkPenalty', 'ATK do inimigo −', 'num'], ['critChanceMult', 'Chance de crítico ×', 'num'],
    ['guaranteedHit', 'Nunca erra', 'chk'], ['blockEnemyBuffs', 'Inimigo não recebe buffs', 'chk'], ['ignoreShield', 'Ignora escudo', 'chk']
];
$('passivos').innerHTML = PASSIVOS.map(([k, l, t]) => t === 'num'
    ? `<div class="col"><label>${l}</label><input type="number" step="any" id="p_${k}"></div>`
    : `<div class="col"><label class="chk"><input type="checkbox" id="p_${k}"> ${l}</label></div>`).join('');

// ================= CATÁLOGO DE EFEITOS =================
// Efeito novo no motor (effects.js) = uma entrada aqui.
//   g: grupo | icon/label | target: alvo padrão | p: parâmetros | any: precisa de ao menos um destes
//   parâmetro: t = num | sel | txt | chk ; req = obrigatório ; nz = não pode ser 0 ; def = valor inicial ('' = opcional)
const N = (key, label, def, o = {}) => ({ key, label, t: 'num', def, ...o });
const S = (key, label, options, def) => ({ key, label, t: 'sel', options, def });
const X = (key, label, def, o = {}) => ({ key, label, t: 'txt', def, ...o });
const C = (key, label) => ({ key, label, t: 'chk', def: false });
const DUR = (def) => N('duration', 'Duração (s)', def, { req: true });
const TG = S('target', 'Alvo', [['self', 'Em si'], ['enemy', 'No inimigo']], 'self');

const CURA_BASE = [['atk', 'ATK de quem usa'], ['self', 'Vida máxima de quem usa'], ['target', 'Vida máxima de quem recebe']];
const FX = {
    heal_scaled:  { g: 'Cura e energia', icon: '💚', label: 'Cura escalada (ATK / vida sua / vida do alvo)', target: 'self',
                    hint: 'Escolha a BASE da cura e a porcentagem. "Equipe inteira" usa a base de cada aliado (no ATK, o ATK de quem lança o artefato).',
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

    damage:       { g: 'Dano', icon: '💥', label: 'Dano direto (inclui dano em si mesmo)', target: 'enemy', any: ['atkPercent', 'value'],
                    p: [S('target', 'Alvo', [['enemy', 'No inimigo'], ['self', 'Em si (dano de custo)']], 'enemy'),
                        N('atkPercent', '% do ATK', 25), N('value', '+ dano fixo', ''), N('min', 'Dano mínimo (padrão 1)', ''),
                        C('aoe', 'Em área (toda a equipe do alvo)'), C('nonlethal', 'Em si: nunca mata (deixa 1 de vida)'), C('pierce', 'Ignora escudo')] },
    drain:        { g: 'Dano', icon: '🩸', label: 'Dreno (dano + cura)', target: 'enemy', any: ['atkPercent', 'value'],
                    p: [N('atkPercent', '% do ATK', 25), N('value', '+ dano fixo', ''), N('percent', '% do dano que vira cura', 100), C('aoe', 'Em área')] },
    wound:        { g: 'Dano', icon: '🩸', label: 'Ferida (corta vida máxima)', target: 'enemy',
                    p: [N('percent', '% da vida máxima cortada por aplicação', 5, { req: true, nz: true })] },
    toxic:        { g: 'Dano', icon: '🦠', label: 'Veneno', target: 'enemy',
                     hint: 'Deixe o dano vazio para usar 20% do ATK de quem ativou o artefato (não há golpe para medir). O veneno some quando o artefato expirar.',
                     p: [N('value', 'Dano por segundo (vazio = 20% do ATK)', ''), DUR(5)] },
    flames:       { g: 'Dano', icon: '🔥', label: 'Chamas (dano contínuo, apaga escudos e impede cura)', target: 'enemy', any: ['value', 'atkPercent'],
                     p: [N('value', 'Dano por pulso (fixo)', ''), N('atkPercent', '+ % do ATK por pulso', ''),
                         N('every', 'A cada (s)', 1), DUR(5)] },
    bleed:        { g: 'Dano', icon: '🩸', label: 'Sangramento (atacar piora o próximo pulso)', target: 'enemy', any: ['value', 'atkPercent'],
                     hint: 'Dano pequeno por pulso. Se o alvo causar dano enquanto sangra, guarda uma fração do dano causado por ataque (acumula) e leva esse total em si no próximo pulso. Como artefato, o sangramento some quando ele expira.',
                     p: [N('value', 'Dano por pulso (fixo)', ''), N('atkPercent', '+ % do ATK por pulso', ''),
                         N('every', 'A cada (s)', 1), N('selfPct', '% do dano do ataque que volta em si (0 a 100)', 20, { req: true }), DUR(5)] },
    lifesteal:    { g: 'Dano', icon: '🩸', label: 'Roubo de vida (passivo: cura ao atacar)', target: 'self', asPassive: 'lifestealPercent',
                     hint: 'Na ficha é um modificador de habilidade de dano. Como artefato não há golpe para medir, ele vira o PASSIVO "Rouba % de vida": cura em cada ataque que causar dano enquanto o artefato estiver ativo. Pode ser colocado em qualquer lista.',
                     p: [N('percent', '% do dano causado que vira cura', 25, { req: true })] },
    shock:        { g: 'Dano', icon: '🔌', label: 'Choque (trava a energia)', target: 'enemy',
                    p: [DUR(5), N('every', 'A cada (s)', 2), N('lock', 'Trava (s)', 1), N('damage', 'Dano por choque', 1)] },

    stat:         { g: 'Atributos e buffs', icon: '📊', label: 'Alterar atributo (buff/nerf)', target: 'self',
                    p: [S('stat', 'Atributo', [['atk', 'Ataque'], ['crit', 'Crítico'], ['eva', 'Esquiva']], 'atk'), N('value', 'Valor (negativo = nerf)', 3, { req: true, nz: true }), DUR(8), TG] },
    stat_pct:     { g: 'Atributos e buffs', icon: '📈', label: 'Alterar atributo em % (multiplica o base)', target: 'self',
                    p: [S('stat', 'Atributo', [['atk', 'Ataque'], ['crit', 'Crítico'], ['eva', 'Esquiva']], 'atk'), N('value', 'Variação % (negativo = nerf)', 20, { req: true, nz: true }), DUR(8), TG] },
    haste:        { g: 'Atributos e buffs', icon: '⚡', label: 'Pressa (energia +75%)', target: 'self', p: [DUR(5)] },
    focus:        { g: 'Atributos e buffs', icon: '🎯', label: 'Foco (acertos garantidos)', target: 'self', p: [DUR(4)] },
    efficiency:   { g: 'Atributos e buffs', icon: '⚡', label: 'Eficiência (custo reduzido da equipe)', target: 'self',
                     hint: 'No artefato não há custo de habilidade: a redução vale para as skills do seu time enquanto o artefato estiver ativo.',
                     p: [DUR(6), N('value', 'Redução (%)', 25, { req: true })] },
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
                    hint: 'Imune a TODO dano (inclusive veneno, chamas e dano da arena), efeitos hostis e interrupções. Só o Dispel remove. Em troca, a energia regenera mais devagar.',
                    p: [DUR(5), N('regenMult', 'Regen de energia (0,5 = metade)', 0.5, { placeholder: 'Ex.: 0.5' }), C('team', 'Vale para o time todo (cada lutador recebe o seu)')] },
    cleanse:      { g: 'Atributos e buffs', icon: '✨', label: 'Purificar (tira seus debuffs e veneno)', target: 'self', p: [C('team', 'Purificar o time todo (inclusive a reserva)')] },

    stun:         { g: 'Debuffs e controle', icon: '⛔', label: 'Atordoar', target: 'enemy', p: [DUR(2)] },
    repel:        { g: 'Debuffs e controle', icon: '💨', label: 'Empurrão (o inimigo da frente sai de campo)', target: 'enemy',
                     hint: 'Força a troca: o inimigo da frente sai, o próximo vivo da equipe dele assume e fica sem trocar pelo tempo da trava. Não funciona em chefes (sem reserva) nem em times com um único lutador vivo.',
                     p: [N('swapLock', 'Trava de troca (s)', 4, { req: true, nz: true })] },
    controle:     { g: 'Debuffs e controle', icon: '😵', label: 'Controle mental (o inimigo ataca o próprio time; dura enquanto o artefato durar)', target: 'enemy',
                     hint: 'Na ativação, o inimigo fica charmeado: a ofensiva dele (dano, área, efeitos hostis) cai na PRÓPRIA equipe, só lança habilidades de custo ≤ 40E e buffs/curas dele funcionam normais. Dura enquanto o artefato estiver ativo (some quando expirar). Você continua jogando normalmente (sem o preço do controle de skill). Chefes imunes. É debuff — limpa com Purificar/artefato.',
                     p: [N('pending', 'Janela de aviso antes de travar (s; 0 = travar na hora)', 2),
                          N('maxCost', 'Teto de custo das skills do inimigo (E; vazio = 40E)', '')] },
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
    dispel:       { g: 'Debuffs e controle', icon: '🧹', label: 'Remover buffs do inimigo', target: 'enemy', p: [] },
    invert_buffs: { g: 'Debuffs e controle', icon: '🔄', label: 'Inversão (troca todos os buffs e debuffs entre você e o inimigo)', target: 'enemy', p: [] },
    swap_energy:  { g: 'Debuffs e controle', icon: '🔄', label: 'Trocar energia (cada um fica com a barra do outro)', target: 'enemy', p: [] },
    freeze_half:  { g: 'Debuffs e controle', icon: '❄️', label: 'Congelar (−50 de energia)', target: 'enemy', p: [] },
    freeze_total: { g: 'Debuffs e controle', icon: '🧊', label: 'Congelamento total (energia a 0)', target: 'enemy', p: [] },

    summon:       { g: 'Especiais', icon: '🪆', label: 'Invocar boneco', target: 'self',
                     hint: 'No artefato o boneco vive no máximo até o artefato acabar. Os 5 modos: Ataca junto, Revida, Dispara sozinho (volley), Concede buff e Compartilha dano (precisa de Vida > 0). Um ataque de boneco é dano direto: não crita e não ativa efeitos de golpe.',
                     p: [S('mode', 'Modo', [['assist', 'Ataca junto'], ['retaliate', 'Revida'], ['volley', 'Dispara sozinho'], ['buff', 'Concede buff à equipe'], ['shared', 'Compartilha dano da equipe']], 'assist'),
                         X('name', 'Nome', 'Boneco'), X('icon', 'Ícone', '🪆'),
                         N('atkPercent', '% do ATK por ataque', 50), N('value', '+ dano extra fixo', 0), DUR(15),
                         N('attacks', 'Máx. ataques (vazio = sem limite)', ''),
                         N('hp', 'Vida do boneco (compartilha dano)', ''), N('every', 'Dispara a cada X s (volley)', 3),
                         N('redirect', 'Fração do golpe absorvido (0 a 1)', 0.5), N('share', 'Fração absorvida devolvida ao atacante (0 a 1)', 0.5),
                         S('buff_stat', 'Atributo do buff', [['', '(nenhum)'], ['atk', 'Ataque'], ['crit', 'Crítico'], ['eva', 'Esquiva']], ''),
                         N('buff_value', 'Valor do atributo (diferente de 0)', ''),
                         N('buff_dealt', 'Multiplicador de dano causado', ''), N('buff_taken', 'Multiplicador de dano recebido', ''),
                         N('buff_regen', 'Multiplicador de regeneração', '')] },
    invoke:       { g: 'Especiais', icon: '✨', label: 'Invocação completa (aliado à parte com HP)', target: 'self',
                     hint: 'No artefato a invocação vive no máximo até o artefato acabar. Cria um aliado em slot próprio, com HP e energia: não é alvo de golpe único, mas leva dano em área (uma vez por golpe). Marque um ou mais critérios: ataca junto após a sua habilidade ofensiva, revida quando você leva dano, e/ou age sozinha a cada X segundos. Escolha as habilidades: as mesmas do dono (padrão), habilidades próprias montadas em slots, ou só o golpe básico.',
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
                     hint: 'Na ficha a marca dura a batalha inteira. No artefato ela só vale enquanto ele estiver ativo: se expirar antes da queda, o renascimento não acontece. Volta com a barra de energia zerada e sem forma. Dispel inimigo remove a marca.',
                     p: [N('value', 'Vida ao voltar (% da vida máxima)', 30, { req: true, nz: true }), C('team', 'Vale para o time todo (cada lutador tem sua marca)')] },
    transform:    { g: 'Transformação', icon: '✨', label: 'Transformação total (vira outro lutador)', target: 'self',
                     hint: 'No artefato a forma some quando ele expirar ou for desinstalado, e só o MESMO artefato pode encerrá-la com Reverter. Modo fixo usa um id do catálogo; "inimigo da frente" copia quem está te encarando; "escolha" usa a seleção da UI.',
                     p: [DUR(10),
                         S('intoMode', 'Personagem que você vira', [['fixed', 'Fixo (ID do catálogo)'], ['choice', 'Escolher um participante ao usar'], ['front', 'Copiar o inimigo à frente']], 'fixed'),
                         X('into', 'ID do personagem/forma (into)', '', { placeholder: 'Apenas no modo fixo — ex.: char_08' })] },
    transform_form: { g: 'Transformação', icon: '🔮', label: 'Transformação parcial (ajusta a forma atual)', target: 'self',
                     hint: 'Muda atributos, aparência, tipos e/ou habilidades da sua ficha por um tempo. No artefato a forma se desfaz quando ele expira — nunca fica presa ao lutador. Preencha só o que muda.',
                     p: [DUR(10),
                         X('name', 'Nome na forma', ''), X('image', 'Imagem na forma', ''),
                         N('atk', 'Bônus de ATK', ''), N('crit', 'Bônus de Crítico', ''), N('eva', 'Bônus de Esquiva', ''),
                         N('mult_dealt', 'Dano causado ×', ''), N('mult_taken', 'Dano recebido ×', ''), N('mult_regen', 'Regen ×', ''),
                         X('role', 'Função/role', ''), X('types', 'Tipos (separados por vírgula)', ''),
                         X('flags', 'Flags (separadas por vírgula)', ''),
                         X('skillsJson', 'Avançado: skills por slot (JSON)', ''),
                         N('tick_every', 'Efeito periódico: a cada X s', ''),
                         X('tick_effects', 'Efeitos do pulso (JSON de efeitos do motor)', '', { placeholder: '[{"type":"damage","target":"enemy","atkPercent":20}]' }),
                         S('swap_slot', 'Trocar habilidade do slot', [['', 'Não trocar'], ['0', 'Slot 1'], ['1', 'Slot 2'], ['2', 'Slot 3']], ''),
                         X('swap_name', 'Nome da nova habilidade', ''), N('swap_cost', 'Custo da nova habilidade', ''),
                         S('swap_type', 'Tipo da nova habilidade', [['dmg', 'Dano'], ['heal', 'Cura'], ['buff', 'Buff'], ['debuff', 'Debuff']], 'dmg'),
                         N('swap_mult', 'Multiplicador (dano/cura)', ''), N('swap_hits', 'Golpes', ''), N('swap_critBonus', 'Bônus de crítico (%)', ''),
                         C('swap_aoe', 'Nova habilidade em área'), C('swap_bruto', 'Nova habilidade bruta'),
                         N('swap_brutoAtk', 'Bruto: % do ATK extra', 25),
                         X('swap_desc', 'Descrição da nova habilidade', ''),
                         X('swap_effects', 'Efeitos da nova habilidade (JSON de efeitos)', '')] },
    revert:       { g: 'Transformação', icon: '↩️', label: 'Reverter (encerrar a forma criada por este artefato)', target: 'self',
                     hint: 'De artefato, encerra somente a forma criada por ele — nunca a forma de outra skill ou de outro artefato. Se o artefato expirar, a forma já terá voltado ao normal sozinha.',
                     p: [] },
    immortal:     { g: 'Especiais', icon: '✨', label: 'Imortalidade (1x por batalha)', target: 'self',
                     hint: 'Uso único por batalha: por alguns segundos, seu HP não cai abaixo de 1. Você ainda toma dano e interrupção normalmente. É um buff — o Dispel inimigo pode remover.',
                     p: [N('duration', 'Duração (s)', 10, { req: true, nz: true }), C('team', 'Vale para o time todo (cada lutador tem sua marca)')] },
    box:          { g: 'Especiais', icon: '🎁', label: 'Caixa surpresa', target: 'self', p: [N('count', 'Quantidade', 1)] }
};
const GROUPS = [...new Set(Object.values(FX).map(d => d.g))];
const FX_OPTIONS = GROUPS.map(g => `<optgroup label="${g}">${Object.entries(FX).filter(([, d]) => d.g === g && !d.legacy).map(([k, d]) => `<option value="${k}">${d.icon} ${d.label}</option>`).join('')}</optgroup>`).join('');
const EVENTS = [['owner_attacked', 'Quando você é atacado'], ['any_crit', 'Quando ALGUÉM crita (qualquer lutador)']];
const CRIT_TARGETS = [['critter', 'Em quem criticou'], ['victim', 'Em quem levou o crítico'], ['owner', 'No dono do artefato']];
const CRIT_WHENS = [['any', 'Qualquer crítico da luta'], ['dealt', 'Só quando você crita'], ['taken', 'Só quando você leva um crítico']];

// vals (campos) -> efeito no formato do motor
function parseFxJson(label, raw) {
    if (raw == null || String(raw).trim() === '') return [];
    let arr;
    try { arr = JSON.parse(raw); } catch { throw new Error('"' + label + '" precisa ser um JSON válido.'); }
    if (!Array.isArray(arr)) throw new Error('"' + label + '" precisa ser uma lista JSON de efeitos.');
    return arr.map((e, i) => {
        try { const n = normalize(e); if (!FX[n.type]) throw new Error('sem cartão para "' + n.type + '"'); return n; }
        catch (err) { throw new Error(label + ' — efeito #' + (i + 1) + ': ' + err.message); }
    });
}
function parseJsonField(label, raw) {
    if (raw == null || String(raw).trim() === '') return null;
    try { return JSON.parse(raw); } catch { throw new Error('"' + label + '" precisa ser um JSON válido.'); }
}

function toEffect(type, vals) {
    const d = FX[type];
    if (type === 'transform') {
        const mode = String(vals.intoMode || 'fixed').toLowerCase();
        const e = { type: 'transform', target: 'self', duration: Number(vals.duration) || 10, intoMode: mode };
        if (mode === 'fixed') {
            const into = String(vals.into || '').trim();
            if (!into) throw new Error('preencha "ID do personagem/forma (into)".');
            e.into = into;
        } else if (mode !== 'choice' && mode !== 'front') throw new Error('"' + mode + '" não é um modo de transformação válido.');
        return e;
    }
    if (type === 'transform_form') {
        const e = { type: 'transform', target: 'self', duration: Number(vals.duration) || 10, form: {} };
        const form = e.form;
        for (const k of ['name', 'image', 'role']) if (vals[k]) form[k] = String(vals[k]).trim();
        if (vals.types) { const a = String(vals.types).split(',').map(x => x.trim()).filter(Boolean); if (a.length) form.types = a; }
        if (vals.flags) { const a = String(vals.flags).split(',').map(x => x.trim()).filter(Boolean); if (a.length) form.flags = a; }
        const stats = {}, mult = {};
        for (const k of ['atk', 'crit', 'eva']) if (vals[k] !== '' && vals[k] != null) stats[k] = Number(vals[k]);
        if (Object.keys(stats).length) form.stats = stats;
        for (const [k, key] of [['mult_dealt', 'dealt'], ['mult_taken', 'taken'], ['mult_regen', 'regen']])
            if (vals[k] !== '' && vals[k] != null) mult[key] = Number(vals[k]);
        if (Object.keys(mult).length) form.mult = mult;
        const extra = parseJsonField('Skills por slot', vals.skillsJson);
        if (extra && typeof extra === 'object' && !Array.isArray(extra)) form.skills = extra;
        const tickEffects = parseFxJson('Efeitos do pulso', vals.tick_effects);
        const tickSecs = vals.tick_every === '' || vals.tick_every == null ? 0 : Number(vals.tick_every);
        if (vals.tick_every !== '' && vals.tick_every != null && !Number.isFinite(tickSecs)) throw new Error('"A cada X segundos" precisa ser um número.');
        if (tickEffects.length && tickSecs > 0) e.tickEveryMs = Math.max(0, tickSecs) * 1000;
        else if (tickEffects.length) throw new Error('preencha "A cada X segundos" para os efeitos periódicos.');
        else if (tickSecs > 0) throw new Error('adicione ao menos 1 efeito em "Efeitos do pulso".');
        if (tickEffects.length) e.tickEffects = tickEffects;
        const swapEffects = parseFxJson('Efeitos da nova habilidade', vals.swap_effects);
        const slot = vals.swap_slot === '' || vals.swap_slot == null ? null : String(vals.swap_slot);
        if (slot !== null) {
            if (!String(vals.swap_name || '').trim()) throw new Error('preencha o nome da nova habilidade da forma.');
            const st = vals.swap_type || 'dmg', dmg = st === 'dmg';
            const selfDmg = (x) => x.type === 'damage' && x.target === 'self';
            const sk = { name: String(vals.swap_name).trim(), cost: Math.min(100, Math.max(1, parseInt(vals.swap_cost) || 20)),
                type: st, mult: (dmg || st === 'heal') ? (parseFloat(vals.swap_mult) || 0) : 0,
                hits: dmg ? Math.max(1, parseInt(vals.swap_hits) || 1) : 0,
                critBonus: dmg ? (parseInt(vals.swap_critBonus) || 0) : 0, critMult: 1,
                effects: [...swapEffects.filter(x => !selfDmg(x)), ...swapEffects.filter(selfDmg)],
                desc: String(vals.swap_desc || '').trim() };
            if (dmg && vals.swap_aoe) sk.aoe = true;
            if (dmg && vals.swap_bruto) { sk.bruto = true; sk.brutoAtk = Math.max(0.01, Math.min(1, (Number(vals.swap_brutoAtk) || 25) / 100)); }
            form.skills = { ...(form.skills || {}), [slot]: sk };
        }
        if (!Object.keys(form).length && !e.tickEveryMs) throw new Error('preencha ao menos um campo da transformação parcial.');
        return e;
    }
    if (type === 'revert') return { type: 'revert', target: 'self' };
    if (type === 'invoke') return toInvokeEffect(vals);
    if (type === 'summon') {
        const num = (key) => { const v = vals[key]; return (v === '' || v == null) ? undefined : Number(v); };
        const needNum = (v, label) => { if (!Number.isFinite(v)) throw new Error('"' + label + '" precisa ser um número.'); return v; };
        const fracv = (v, label) => { if (v === undefined) return undefined; if (!Number.isFinite(v) || v < 0 || v > 1) throw new Error('"' + label + '" precisa ser entre 0 e 1.'); return v; };
        const mode = String(vals.mode || 'assist');
        if (!['assist', 'retaliate', 'volley', 'buff', 'shared'].includes(mode)) throw new Error('"' + mode + '" não é um modo de boneco válido.');
        const e = { type: 'summon', target: 'self', mode,
            name: String(vals.name || 'Boneco').trim() || 'Boneco', icon: String(vals.icon || '🪆') || '🪆' };
        const atk = num('atkPercent'); if (atk !== undefined) e.atkPercent = needNum(atk, '% do ATK');
        const val = num('value'); if (val !== undefined) e.value = needNum(val, 'dano extra fixo');
        e.duration = Number(vals.duration) || 15;
        const atks = num('attacks'); if (atks !== undefined && Number.isFinite(atks) && atks > 0) e.attacks = Math.floor(atks);
        const hp = num('hp'); if (hp !== undefined) { needNum(hp, 'Vida do boneco'); e.hp = Math.max(0, Math.floor(hp)); }
        const every = num('every'); if (every !== undefined) { needNum(every, 'Dispara a cada X s'); e.every = Math.max(1, every); }
        const red = fracv(num('redirect'), 'Fração absorvida'); if (red !== undefined) e.redirect = red;
        const shr = fracv(num('share'), 'Fração devolvida'); if (shr !== undefined) e.share = shr;
        if (mode === 'shared' && !(e.hp > 0)) throw new Error('modo "Compartilha dano" precisa de Vida do boneco maior que 0.');
        const buff = {};
        const bstat = String(vals.buff_stat || ''), bval = num('buff_value');
        if (bstat) {
            if (!['atk', 'crit', 'eva'].includes(bstat)) throw new Error('Atributo do buff inválido.');
            if (bval === undefined || !Number.isFinite(bval) || bval === 0) throw new Error('preencha o Valor do atributo (diferente de 0) para o buff.');
            buff.stats = { [bstat]: bval };
        }
        const mult = {};
        for (const [k, key] of [['buff_dealt', 'dealt'], ['buff_taken', 'taken'], ['buff_regen', 'regen']]) {
            const v = num(k); if (v !== undefined) { needNum(v, key); if (!(v > 0)) throw new Error('multiplicador "' + key + '" precisa ser maior que 0.'); mult[key] = v; }
        }
        if (Object.keys(mult).length) buff.mult = mult;
        if (mode === 'buff' && !Object.keys(buff).length) throw new Error('modo "Concede buff": preencha ao menos um campo do buff.');
        if (Object.keys(buff).length) e.buff = buff;
        return e;
    }
    const e = { type, target: d.target };
    for (const p of d.p) {
        const v = vals[p.key];
        if (p.group || p.t === 'fxlist') continue;
        if (p.t === 'chk') { if (v) e[p.key] = true; continue; }
        if (v === '' || v == null) { if (p.req) throw new Error(`preencha "${p.label}".`); continue; }
        if (p.t === 'num') {
            if (!Number.isFinite(Number(v))) throw new Error(`"${p.label}" precisa ser um número.`);
            if (p.nz && Number(v) === 0) throw new Error(`"${p.label}" não pode ser 0.`);
            e[p.key] = Number(v);
        } else e[p.key] = v;
    }
    if (d.any && !d.any.some(k => e[k] !== undefined)) throw new Error('preencha ao menos um valor.');
    if (type === 'lifesteal') { e.percent = e.percent ?? (Number(vals.percent) || 25); e.type = 'lifesteal'; }
    return e;
}
const cloneDef = (v) => (Array.isArray(v) || (v && typeof v === 'object')) ? JSON.parse(JSON.stringify(v)) : v;
const defaults = (type) => Object.fromEntries((FX[type]?.p || []).filter(p => !p.group).map(p => [p.key, cloneDef(p.def)]));
const newFx = (type) => ({ type, vals: defaults(type), nth: '', event: 'owner_attacked', critTarget: 'critter', when: 'any' });
const isSelfDmg = (x) => x.type === 'damage' && String(x.vals?.target) === 'self';

function descOf(x) {
    try {
        const e = toEffect(x.type, x.vals);
        let t = describeEffect(e);
        if (isSelfDmg(x)) t = '💢 Dano em você mesmo: ' + (toEffect(x.type, x.vals).atkPercent || 0) + '% do SEU ATK'
            + (toEffect(x.type, x.vals).value ? ' + ' + toEffect(x.type, x.vals).value : '')
            + (toEffect(x.type, x.vals).aoe ? ' em TODA a sua equipe' : '') + '. Passa por escudo e guarda.';
        if (x.type === 'lifesteal') t = '🩸 Passivo: cada ataque seu que causar dano cura ' + (Number(x.vals.percent) || 25) + '% do dano, enquanto o artefato estiver ativo.';
        if (x.type === 'controle' && Number(x.vals.pending) === 0) t = '😵 Controle mental: tranca na hora (sem janela de aviso) e dura enquanto o artefato estiver ativo.';
        if (x.type === 'revert') t = '↩️ Encerra somente a forma criada por ESTE artefato (se houver).';
        if (x.type === 'revive') t = '🔥 Volta ao cair com ' + (Number(x.vals.value) || 30) + '% da vida, uma vez — só enquanto o artefato estiver ativo.';
        if (x.event === 'any_crit') {
            const alvo = x.critTarget === 'victim' ? 'quem levou o crítico'
                : x.critTarget === 'owner' ? 'você (dono do artefato)' : 'quem criticou';
            const gatilho = x.when === 'dealt' ? 'Quando VOCÊ critar'
                : x.when === 'taken' ? 'Quando VOCÊ levar um crítico' : 'Quando ALGUÉM criticar';
            t = `💥 ${gatilho}: ${t} — alvo forçado: ${alvo}.`;
        }
        return t;
    } catch (err) { return '⚠️ ' + err.message; }
}

// referência: texto automático de cada efeito com os valores iniciais
FX.lifesteal.descPassive = true;
$('ref').innerHTML = GROUPS.map(g => `<h3>${g}</h3><ul>${Object.entries(FX).filter(([, d]) => d.g === g && !d.legacy).map(([k, d]) => {
    let t; try { t = describeEffect(toEffect(k, defaults(k))); } catch { t = esc(d.hint || ''); }
    return `<li><b>${d.icon} ${d.label}</b><br><small>${esc(t)}</small></li>`;
}).join('')}</ul>`).join('');

// ================= ESTADO + TELA DOS EFEITOS =================
const LISTS = ['onUse', 'onTick', 'onEvent'];
const lists = { onUse: [], onTick: [], onEvent: [] };

// Caminhos genéricos dentro da lista raiz: "0", "0/tick_effects/1", "0/skills/0/effects/1".
function rootExtraHtml(list, j, x) {
    const extra = [];
    if (list === 'onEvent') {
        extra.push(`<label class="pm">Evento<select data-fx="${list}:${j}:event">${EVENTS.map(([k, l]) => `<option value="${k}" ${k === x.event ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`);
        if (x.event === 'any_crit') extra.push(`<div class="fx-form-banner">Escolha QUANDO dispara e DEPOIS quem recebe o efeito. O "alvo" do efeito é ignorado aqui.</div>`
            + `<label class="pm">Gatilho<select data-fx="${list}:${j}:when">${CRIT_WHENS.map(([k, l]) => `<option value="${k}" ${k === x.when ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`
            + `<label class="pm">Mirar<select data-fx="${list}:${j}:critTarget">${CRIT_TARGETS.map(([k, l]) => `<option value="${k}" ${k === x.critTarget ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`);
    }
    if (list === 'onTick') extra.push(`<label class="pm">Só a cada N pulsos (vazio = todo pulso)<input type="number" min="2" data-fx="${list}:${j}:nth" value="${esc(x.nth)}"></label>`);
    return extra.join('');
}

function paramHtml(list, p, v, cardPath, depth = 0) {
    if (p.group) return `<div class="fx-group"><span class="fx-group-title">${esc(p.label)}</span></div>`;
    const at = `data-fxpath="${esc(cardPath)}" data-fxkey="${esc(p.key)}"`;
    if (p.t === 'fxlist' || p.t === 'skills') {
        const listPath = `${cardPath}/${p.key}`;
        const arr = resolveFxList(lists[list], listPath);
        const cards = arr.length
            ? arr.map((c, n) => fxCardHtml(list, c, `${listPath}/${n}`, depth + 1)).join('')
            : `<p class="fx-empty">${p.t === 'skills'
                ? 'Nenhuma habilidade própria ainda. Sem nenhuma, a invocação cai no golpe básico.'
                : 'Nenhum efeito ainda.'}</p>`;
        const inner = p.t === 'skills'
            ? `<p class="fx-owner-note">Cada cartão abaixo é uma habilidade própria da invocação. Abra o cartão para definir custo, tipo, dano/cura, efeitos e quando ela pode ser usada.</p>
                <div class="fxlist" data-fxlist="${esc(listPath)}">${cards}</div>
                <div class="fx-addbar"><button type="button" class="add" data-fxaddskill="${esc(listPath)}">+ Adicionar habilidade própria</button></div>`
            : `<div class="fxlist" data-fxlist="${esc(listPath)}">${cards}</div>
                <div class="fx-addbar"><select class="fx-add-sel" aria-label="Tipo de efeito">${FX_OPTIONS}</select><button type="button" class="add" data-fxadd="${esc(listPath)}">+ Adicionar efeito</button></div>`;
        return `<div class="fx-list-wrap${p.t === 'skills' ? ' fx-skills-wrap' : ''}">
            <span class="fx-sub-title">${esc(p.label)}</span>${inner}</div>`;
    }
    const hint = p.placeholder ? `<small class="pm-hint">${esc(p.placeholder)}</small>` : '';
    if (p.t === 'chk') return `<label class="pm chk"><input type="checkbox" ${at} ${v ? 'checked' : ''}> ${esc(p.label)}</label>`;
    if (p.t === 'sel') return `<label class="pm">${esc(p.label)}<select ${at}>${p.options.map(([k, l]) => `<option value="${k}" ${String(k) === String(v ?? '') ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>${hint}</label>`;
    if (p.t === 'area') return `<label class="pm" style="flex:1 1 100%">${esc(p.label)}<textarea ${at} rows="4" placeholder="${esc(p.placeholder || '')}">${esc(v ?? '')}</textarea>${hint}</label>`;
    if (p.t === 'txt') return `<label class="pm">${esc(p.label)}<input ${at} value="${esc(v ?? '')}" placeholder="${esc(p.placeholder || '')}">${hint}</label>`;
    return `<label class="pm">${esc(p.label)}<input type="number" step="any" ${at} value="${esc(v ?? '')}" placeholder="${esc(p.placeholder || '')}">${hint}</label>`;
}

function skillCardHtml(list, card, cardPath, depth = 0) {
    const params = SKILL_PARAMS
        .filter(p => isParamVisible(p, card.vals || {}))
        .map(p => paramHtml(list, p, card.vals?.[p.key], cardPath, depth)).join('');
    return `<div class="fx-card fx-skill-card${depth ? ' fx-sub' : ''}" data-fxrow="${esc(cardPath)}">
        <div class="fx-head"><b>🧩 ${esc(card.vals?.name || 'Habilidade própria')}</b>
            <span><button type="button" class="ghost" data-fxmv="${esc(cardPath)}:-1" title="Subir">↑</button><button type="button" class="ghost" data-fxmv="${esc(cardPath)}:1" title="Descer">↓</button><button type="button" class="del" data-fxrm="${esc(cardPath)}" title="Remover">✕</button></span></div>
        <div class="fx-skill-summary" data-fxsummary="${esc(cardPath)}">${esc(skillSummary(card))}</div>
        ${params ? `<div class="fx-params">${params}</div>` : ''}
    </div>`;
}

function fxCardHtml(list, card, cardPath, depth = 0) {
    if (!card || typeof card !== 'object') return '';
    if (card.isSkill) return skillCardHtml(list, card, cardPath, depth);
    const d = FX[card.type] || { icon: '❓', label: card.type || 'desconhecido', p: [] };
    const isRoot = depth === 0;
    const rootJ = isRoot ? Number(cardPath) : -1;
    const extra = isRoot ? rootExtraHtml(list, rootJ, card) : '';
    const params = (d.p || [])
        .filter(p => isParamVisible(p, card.vals || {}))
        .filter(p => !(isRoot && list === 'onEvent' && card.event === 'any_crit' && p.key === 'target'))
        .map(p => paramHtml(list, p, card.vals?.[p.key], cardPath, depth)).join('');
    const preview = card.type === 'invoke'
        ? `<div class="fx-preview" data-fxpreview="${esc(cardPath)}">${invokePreviewHtml(card.vals || {}, null)}</div>`
        : '';
    return `<div class="fx-card${depth ? ' fx-sub' : ''}${isSelfDmg(card) ? ' self-dmg' : ''}" data-fxrow="${esc(cardPath)}">
        <div class="fx-head"><b>${d.icon} ${esc(d.label)}</b>
            <span><button type="button" class="ghost" data-fxmv="${esc(cardPath)}:-1" title="Subir">↑</button><button type="button" class="ghost" data-fxmv="${esc(cardPath)}:1" title="Descer">↓</button><button type="button" class="del" data-fxrm="${esc(cardPath)}" title="Remover">✕</button></span></div>
        ${d.hint ? `<div class="fx-form-banner">${esc(d.hint)}</div>` : ''}
        ${extra || params ? `<div class="fx-params">${extra}${params}</div>` : ''}
        ${preview}
        <div class="fx-desc" data-fxdesc="${esc(cardPath)}">${esc(descOf(card))}</div>
    </div>`;
}

function draw(list) {
    const cards = document.querySelector(`[data-list="${list}"] [data-cards]`);
    if (!cards) return;
    cards.innerHTML = lists[list].length
        ? lists[list].map((x, j) => fxCardHtml(list, x, String(j), 0)).join('')
        : `<p class="fx-empty">Nenhum efeito ainda.</p>`;
}

function refreshAuxUi(list) {
    const box = document.querySelector(`[data-list="${list}"] [data-cards]`);
    if (!box || typeof box.querySelectorAll !== 'function') return;
    box.querySelectorAll('[data-fxsummary]').forEach(el => {
        const card = resolveFxCard(lists[list], el.dataset.fxsummary);
        if (card?.isSkill) el.textContent = skillSummary(card);
    });
    box.querySelectorAll('[data-fxdesc]').forEach(el => {
        const card = resolveFxCard(lists[list], el.dataset.fxdesc);
        if (!card || card.isSkill) return;
        el.textContent = descOf(card);
        const cardEl = el.closest('.fx-card');
        if (cardEl) cardEl.classList.toggle('self-dmg', isSelfDmg(card));
    });
    box.querySelectorAll('[data-fxpreview]').forEach(el => {
        const card = resolveFxCard(lists[list], el.dataset.fxpreview);
        if (card && card.type === 'invoke') el.innerHTML = invokePreviewHtml(card.vals || {}, null);
    });
}

LISTS.forEach(l => {
    const sel = document.querySelector(`[data-list="${l}"] [data-sel]`);
    if (sel) sel.innerHTML = FX_OPTIONS;
    draw(l);
});

document.addEventListener('click', (ev) => {
    const b = ev.target.closest('button[data-add],button[data-fxadd],button[data-fxaddskill],button[data-fxrm],button[data-fxmv]');
    if (!b) return;
    const box = b.closest('[data-list]');
    if (!box) return;
    const l = box.dataset.list;
    if (b.hasAttribute('data-add')) {
        const sel = box.querySelector('[data-sel]');
        lists[l].push(newFx(sel?.value || 'vulnerable'));
        draw(l);
        return;
    }
    if (b.dataset.fxaddskill !== undefined) {
        resolveFxList(lists[l], b.dataset.fxaddskill || '').push(newSkillCard());
        draw(l);
        return;
    }
    if (b.dataset.fxadd !== undefined) {
        const listPath = b.dataset.fxadd || '';
        const sel = b.closest('.fx-addbar')?.querySelector('.fx-add-sel');
        resolveFxList(lists[l], listPath).push(newFx(sel?.value || 'vulnerable'));
        draw(l);
        return;
    }
    if (b.dataset.fxrm !== undefined) {
        const target = resolveFxParent(lists[l], b.dataset.fxrm);
        if (target) target.list.splice(target.index, 1);
        draw(l);
        return;
    }
    const [path, dir] = String(b.dataset.fxmv || '').split(':');
    const target = resolveFxParent(lists[l], path);
    if (!target) return;
    const k = target.index + Number(dir);
    if (k < 0 || k >= target.list.length) return;
    [target.list[target.index], target.list[k]] = [target.list[k], target.list[target.index]];
    draw(l);
});
function onField(ev) {
    const el = ev.target.closest?.('[data-fxpath][data-fxkey]');
    if (el) {
        const box = el.closest('[data-list]');
        if (!box) return;
        const l = box.dataset.list;
        const card = resolveFxCard(lists[l], el.dataset.fxpath);
        if (!card) return;
        if (!card.vals) card.vals = {};
        card.vals[el.dataset.fxkey] = el.type === 'checkbox' ? el.checked : el.value;
        // Selects e checkboxes mudam a visibilidade dos campos e o resumo; texto/número só
        // atualizam descrições e prévias (sem perder o foco do campo).
        if (el.tagName === 'SELECT' || el.type === 'checkbox') draw(l);
        else refreshAuxUi(l);
        return;
    }
    const k = ev.target.dataset?.fx;
    if (!k) return;
    const [l, j, key] = k.split(':');
    const x = lists[l]?.[+j];
    if (!x) return;
    const v = ev.target.type === 'checkbox' ? ev.target.checked : ev.target.value;
    if (['nth', 'event', 'critTarget', 'when'].includes(key)) x[key] = v;
    // "event" alterna o Mirar/Gatilho; os demais só atualizam descrição/prévia.
    if (key === 'event') draw(l);
    else refreshAuxUi(l);
}
document.addEventListener('input', onField);
document.addEventListener('change', onField);

// ================= MONTAR / VALIDAR =================
const slug = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
let idManual = false;
$('id').oninput = () => { idManual = true; };
$('nome').oninput = () => { if (!idManual) $('id').value = slug($('nome').value); };

const NOMES = { onUse: 'Ao usar', onTick: 'Pulso', onEvent: 'Quando acontecer algo' };
function efeitos(list, passivo) {
    return lists[list].map((x, j) => {
        try {
            if (x.type === 'lifesteal') {
                const v = Number(x.vals.percent) || 25;
                passivo.lifestealPercent = (Number(passivo.lifestealPercent) || 0) + v;
                return null;
            }
            const e = toEffect(x.type, x.vals);
            normalize(e);                                  // o motor valida antes de salvar
            if (list === 'onTick' && Number(x.nth) > 1) e.nth = Number(x.nth);
            if (list === 'onEvent') {
                e.event = x.event;
                if (e.event === 'any_crit') {
                    e.critTarget = x.critTarget || 'critter';
                    e.when = x.when || 'any';
                }
            }
            return e;
        } catch (err) { throw new Error(`${NOMES[list]}, efeito #${j + 1} (${FX[x.type].label}): ${err.message}`); }
    }).filter(Boolean);
}

function montar() {
    const a = {
        id: $('id').value.trim() || slug($('nome').value),
        name: $('nome').value.trim(), icon: $('icone').value.trim() || '🔧', desc: $('desc').value.trim(),
        chargeTime: Number($('carga').value) || 60
    };
    const origem = $('origem').value || 'historia';
    if (origem === 'historia') {
        const world = $('mundo').value;
        if (world) a.world = world;
    } else {
        a.origin = origem;
        a.exclusive = true;
        if (origem === 'domination') {
            a.dominationWorld = $('domMundo').value || WORLDS[0].id;
            a.dominationRegion = $('domRegiao').value || 'r1';
            a.dominationRegionName = $('domRegiao').selectedOptions[0]?.textContent?.split('—')[0]?.trim() || a.dominationRegion;
            a.dominationRegionName = a.dominationRegionName.charAt(0).toUpperCase() + a.dominationRegionName.slice(1);
        } else if (origem === 'coliseu') {
            a.coliseuCycle = Math.max(1, Number($('coliseuCiclo').value) || 1);
        } else if (origem === 'bosshunt') {
            a.bossHuntBoss = $('bhBoss').value || BOSS_HUNT_ARTIFACTS[0].bossHuntBoss;
        }
    }
    const dur = Number($('duracao').value) || 0;
    if (dur > 0) a.duration = dur;
    const passive = {};
    for (const [k, , t] of PASSIVOS) {
        const el = $('p_' + k);
        if (t === 'chk') { if (el.checked) passive[k] = true; }
        else if (el.value !== '') passive[k] = Number(el.value);
    }
    const onUse = efeitos('onUse', passive), onTick = efeitos('onTick', passive), onEvent = efeitos('onEvent', passive);
    if (Object.keys(passive).length) a.passive = passive;
    if (onUse.length) a.onUse = onUse;
    if (onTick.length) a.onTick = { every: Number($('tickEvery').value) || 0, effects: onTick };
    if (onEvent.length) a.onEvent = onEvent;
    return a;
}

function validar(a) {
    const e = [], w = [];
    if (!a.name) e.push('Falta o nome.');
    if (!a.id) e.push('Falta o id.');
    if (!/^[a-z0-9_]+$/.test(a.id || '')) e.push('O id só pode ter letras minúsculas, números e _.');
    if (!a.desc) w.push('Sem descrição: o jogador não vai saber o que ele faz.');
    if (!(a.passive || a.onUse || a.onTick || a.onEvent)) e.push('O artefato não faz nada: preencha um passivo ou algum efeito.');
    if (a.passive && !a.duration) e.push('Passivos só valem enquanto o artefato está ativo, então precisam de duração maior que 0.');
    if (a.onEvent && !a.duration) e.push('Efeitos "quando acontecer algo" só funcionam com o artefato ativo: defina uma duração.');
    if (a.onTick) {
        if (!a.onTick.every) e.push('Pulso: preencha "A cada (s)".');
        if (!a.duration) e.push('Pulso precisa de duração maior que 0.');
        else if (a.onTick.every && a.duration < a.onTick.every) e.push('A duração é menor que o intervalo do pulso: ele nunca dispara.');
        else if (a.onTick.every) w.push(`O pulso vai disparar ${Math.floor(a.duration / a.onTick.every)} vez(es).`);
    }
    (a.onEvent || []).forEach((x, i) => { if (!x.event) e.push(`Evento #${i + 1}: falta o campo "event".`); });
    const todos = [...(a.onUse || []), ...(a.onTick?.effects || []), ...(a.onEvent || [])];
    todos.forEach((x, i) => {
        if (!x.type) e.push(`Efeito #${i + 1}: falta o "type".`);
        else { try { normalize(x); } catch (err) { e.push(`Efeito #${i + 1}: ${err.message}`); } }
        if (x.type === 'damage' && x.target === 'self') w.push('Há dano em quem usa o auxiliar. Ele pode derrubar o lutador da frente (e a equipe, se for em área).');
    });
    const regulados = new Set(['transform', 'transform_form', 'revert', 'revive', 'controle', 'toxic', 'flames', 'immortal', 'summon', 'regen', 'protector', 'protector_inverse', 'intangible']);
    if (todos.some(x => regulados.has(x.type)) && !a.duration) w.push('Este efeito dura mais que o artefato se ele for de uso instantâneo (duração 0). Defina uma duração para limitá-lo ao artefato.');
    if (todos.some(x => x.type === 'revert') && !todos.some(x => x.type === 'transform')) w.push('"Reverter" só encerra a forma criada por ESTE artefato. Sem uma transformação dele na mesma lista, não faz nada.');
    if (todos.some(x => x.type === 'revive')) w.push('"Renascimento" só vale enquanto o artefato estiver ativo; se expirar antes da queda, a marca vai junto.');
    if (a.passive?.lifestealPercent) w.push('"Roubo de vida" virou o passivo "Rouba % de vida": some quando o artefato expirar e cura em todo golpe que causar dano.');
    return { e, w };
}

function mostrar(a, v) {
    $('out').textContent = a ? JSON.stringify(a, null, 2) : '';
    $('problems').innerHTML = [...v.e.map(x => `<div class="e">❌ ${esc(x)}</div>`), ...[...new Set(v.w)].map(x => `<div class="w">⚠️ ${esc(x)}</div>`),
        v.e.length ? '' : '<div class="o">✅ Pronto para salvar.</div>'].join('');
}
function tentar() {
    let a;
    try { a = montar(); } catch (err) { mostrar(null, { e: [err.message], w: [] }); return null; }
    const v = validar(a);
    mostrar(a, v);
    return v.e.length ? null : a;
}
$('btnValidar').onclick = tentar;
$('btnCopiar').onclick = async () => { const a = tentar(); if (a) { try { await navigator.clipboard.writeText(JSON.stringify(a, null, 2)); $('status').textContent = 'JSON copiado.'; } catch { $('status').textContent = 'Não consegui copiar; selecione o texto abaixo.'; } } };

// ================= BANCO =================
let db = null;
async function banco() {
    if (db) return db;
    db = await import('../data/db.js');
    if (!db.saveAux || !db.auxExists) {
        db = null;
        throw new Error('O js/db.js ainda não tem saveAux e auxExists. Adicione as 2 linhas indicadas e recarregue.');
    }
    return db;
}

$('btnSalvar').onclick = async () => {
    const a = tentar(); if (!a) return;
    const st = $('status'), btn = $('btnSalvar');
    btn.disabled = true; st.textContent = 'Salvando no Firebase...';
    try {
        const d = await banco();
        if (await d.auxExists(a.id) && !confirm(`Já existe "${a.id}" no banco. Sobrescrever?`)) { st.textContent = 'Não salvo (já existia).'; return; }
        await d.saveAux(a);
        const origem = a.origin && a.origin !== 'historia'
            ? a.origin === 'domination' ? `${a.origin}/${a.dominationWorld}/${a.dominationRegion}`
                : a.origin === 'coliseu' ? `${a.origin}/ciclo ${a.coliseuCycle}`
                    : `${a.origin}/${a.bossHuntBoss}`
            : (a.world || 'sem filiação');
        const comoGanhar = a.origin === 'coliseu' ? 'concluindo o ciclo no Coliseu'
            : a.origin === 'bosshunt' ? 'vencendo o chefe no Boss Hunt'
                : a.origin === 'domination' ? 'conquistando a região na Dominação'
                    : 'coloque o id em "drops" de um chefe no story-data.js';
        st.textContent = `✅ ${a.name} salvo no banco (id: ${a.id}, origem: ${origem}). Ele pode ser ganho ${comoGanhar}.`;
        carregarLista();
    } catch (err) { console.error(err); st.textContent = '❌ ' + err.message; }
    finally { btn.disabled = false; }
};

$('btnLote').onclick = async () => {
    const st = $('status'), btn = $('btnLote');
    let itens;
    try { itens = JSON.parse($('lote').value); if (!Array.isArray(itens) || !itens.length) throw 0; } catch { return alert('Cole uma lista JSON válida.'); }
    const erros = itens.flatMap(a => validar(a).e.map(m => `${a.id || '?'}: ${m}`));
    if (erros.length) return alert('Corrija antes de enviar:\n\n' + erros.join('\n'));
    if (!confirm(`Enviar ${itens.length} artefato(s) para o banco? Os que já existem serão sobrescritos.`)) return;
    btn.disabled = true; st.textContent = 'Enviando...';
    try { const d = await import('../data/db.js'); await d.uploadAll('auxiliares', itens); st.textContent = `✅ ${itens.length} artefato(s) enviado(s).`; carregarLista(); }
    catch (err) { console.error(err); st.textContent = '❌ ' + err.message; }
    finally { btn.disabled = false; }
};

// ---------- sincronizar o arquivo com o banco ----------
const canon = (o) => Array.isArray(o) ? o.map(canon)
    : (o && typeof o === 'object') ? Object.fromEntries(Object.keys(o).sort().map(k => [k, canon(o[k])])) : o;
const igual = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
let pendentes = [];

$('btnComparar').onclick = async () => {
    const info = $('syncInfo'), send = $('btnSync');
    send.disabled = true; pendentes = []; info.textContent = 'Comparando...';
    try {
        const r = await fetch('json/auxiliares.json');
        if (!r.ok) throw new Error(`Não achei json/auxiliares.json (HTTP ${r.status}). A página precisa estar rodando num servidor.`);
        const arquivo = await r.json();
        const { getAux } = await import('../data/catalog.js');
        const bd = await getAux();
        if (bd.source === 'json') throw new Error('Não consegui ler o banco (a lista veio do JSON local). Sem isso eu não sei o que já existe lá. Tente de novo.');

        const noBanco = new Map(bd.list.map(a => [a.id, a]));
        const novos = arquivo.filter(a => !noBanco.has(a.id));
        const mudados = arquivo.filter(a => noBanco.has(a.id) && !igual(a, { ...noBanco.get(a.id), id: a.id }));
        const lista = [...novos, ...($('sobrescrever').checked ? mudados : [])];

        const ruins = lista.map(a => ({ a, e: validar(a).e })).filter(x => x.e.length);
        pendentes = lista.filter(a => !ruins.some(x => x.a === a));
        const nome = (a) => `${a.icon || ''} ${a.name || a.id}`;
        info.innerHTML = [
            `<div>No arquivo: <b>${arquivo.length}</b> · No banco: <b>${bd.list.length}</b></div>`,
            novos.length ? `<div class="o">➕ Novos (vão ser enviados): ${novos.map(nome).join(', ')}</div>` : '<div>Nenhum artefato novo.</div>',
            mudados.length ? `<div class="w">✏️ Já existem mas estão diferentes no arquivo: ${mudados.map(nome).join(', ')}${$('sobrescrever').checked ? ' (serão sobrescritos)' : ' (ficam como estão; marque a caixa acima para sobrescrever)'}</div>` : '',
            ...ruins.map(x => `<div class="e">❌ ${esc(x.a.id || '?')} não vai: ${esc(x.e.join('; '))}</div>`)
        ].join('');
        send.disabled = !pendentes.length;
        send.textContent = `2. Enviar ${pendentes.length} para o banco`;
    } catch (err) { console.error(err); info.innerHTML = `<div class="e">❌ ${esc(err.message)}</div>`; }
};

$('btnSync').onclick = async () => {
    if (!pendentes.length) return;
    const st = $('status'), btn = $('btnSync');
    btn.disabled = true; st.textContent = 'Enviando...';
    try {
        const d = await import('../data/db.js');
        await d.uploadAll('auxiliares', pendentes);
        st.textContent = `✅ ${pendentes.length} artefato(s) enviado(s): ${pendentes.map(a => a.id).join(', ')}`;
        pendentes = []; btn.textContent = '2. Enviar'; $('syncInfo').innerHTML = '<div class="o">Pronto. Clique em "Ver o que falta" para conferir.</div>';
        carregarLista();
    } catch (err) { console.error(err); st.textContent = '❌ ' + err.message; btn.disabled = false; }
};

// ================= EDITAR UM EXISTENTE =================
let existentes = [];
async function carregarLista() {
    try {
        // getAux() já inclui os exclusivos de Dominação, Coliseu e Boss Hunt (mesclados ao banco/JSON).
        const { getAux } = await import('../data/catalog.js');
        const r = await getAux();
        existentes = Array.isArray(r?.list) ? r.list : [];
        const tag = (a) => a?.origin && a.origin !== 'historia'
            ? `[${a.origin === 'bosshunt' ? 'boss hunt' : a.origin}]`
            : a?.world ? `[${a.world}]` : '';
        $('existente').innerHTML = '<option value="">— novo artefato —</option>' + existentes.map(a => `<option value="${esc(a.id)}">${esc(a.icon || '')} ${esc(a.name)} ${esc(tag(a))}</option>`).join('');
    } catch (err) { console.warn('[criador-aux] não consegui listar', err); }
}
$('btnCarregar').onclick = carregarLista;

// efeito salvo -> cartão. Aceita apelidos antigos ("status", "stat_mod"...) porque passa pelo normalize().
function lerEfeitos(list, arr, pulados) {
    lists[list] = [];
    for (const raw of arr || []) {
        try {
            const n = normalize(raw);
            // "transform" com form é o cartão "transform_form" do criador (o motor usa o mesmo type).
            const tipoCartao = n.type === 'transform' && n.form ? 'transform_form' : n.type;
            const d = FX[tipoCartao];
            if (!d) throw new Error('sem cartão');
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
                if (p.t === 'chk') { vals[p.key] = !!n[p.key]; continue; }
                let v = n[p.key] ?? (p.key === 'target' ? d.target : '');
                if (tipoCartao === 'transform' && p.key === 'intoMode') v = n.intoMode || (n.into ? 'fixed' : 'front');
                if (tipoCartao === 'transform' && p.key === 'into') v = n.into || '';
                if (tipoCartao === 'transform_form') {
                    if (['name', 'image', 'role'].includes(p.key)) v = n.form[p.key] ?? '';
                    if (p.key === 'atk' || p.key === 'crit' || p.key === 'eva') v = n.form.stats?.[p.key] ?? '';
                    if (p.key === 'mult_dealt') v = n.form.mult?.dealt ?? '';
                    if (p.key === 'mult_taken') v = n.form.mult?.taken ?? '';
                    if (p.key === 'mult_regen') v = n.form.mult?.regen ?? '';
                    if (p.key === 'types' || p.key === 'flags') v = (n.form[p.key] || []).join(',');
                    if (p.key === 'tick_every') v = n.tickEveryMs ? n.tickEveryMs / 1000 : '';
                    if (p.key === 'tick_effects') v = JSON.stringify(n.tickEffects || []);
                    if (p.key === 'skillsJson') v = n.form.skills ? JSON.stringify(n.form.skills) : '';
                    if (p.key === 'swap_slot') v = n.form.skills ? Object.keys(n.form.skills)[0] ?? '' : '';
                    const sk = n.form.skills ? Object.values(n.form.skills)[0] : null;
                    if (sk) {
                        if (p.key === 'swap_name') v = sk.name || '';
                        if (p.key === 'swap_cost') v = sk.cost ?? '';
                        if (p.key === 'swap_type') v = sk.type || 'dmg';
                        if (p.key === 'swap_mult') v = sk.mult ?? '';
                        if (p.key === 'swap_hits') v = sk.hits ?? '';
                        if (p.key === 'swap_critBonus') v = sk.critBonus ?? '';
                        if (p.key === 'swap_aoe') v = !!sk.aoe;
                        if (p.key === 'swap_bruto') v = !!sk.bruto;
                        if (p.key === 'swap_brutoAtk') v = sk.brutoAtk ? sk.brutoAtk * 100 : 25;
                        if (p.key === 'swap_desc') v = sk.desc || '';
                        if (p.key === 'swap_effects') v = JSON.stringify(sk.effects || []);
                    }
                }
                if (n.type === 'summon' && n.buff) {
                    const stat = Object.keys(n.buff.stats || {})[0];
                    if (p.key === 'buff_stat') v = stat || '';
                    if (p.key === 'buff_value') v = stat ? n.buff.stats[stat] : '';
                    for (const [k, key] of [['buff_dealt', 'dealt'], ['buff_taken', 'taken'], ['buff_regen', 'regen']])
                        if (p.key === k) v = n.buff.mult?.[key] ?? '';
                }
                vals[p.key] = v;
            }
            if (n.type === 'lifesteal') { lists[list].push({ type: 'lifesteal', vals: { percent: n.percent ?? 25 }, nth: '', event: 'owner_attacked', critTarget: 'critter', when: 'any' }); continue; }
            if (n.type === 'invoke') {
                const cr = n.criteria && typeof n.criteria === 'object' ? n.criteria : {};
                for (const k of ['assist', 'retaliate', 'autonomous', 'support'])
                    vals[k] = n[k] !== undefined ? !!n[k] : !!cr[k];
                if (!Array.isArray(vals.skills)) vals.skills = (Array.isArray(n.skills) ? n.skills : []).map(skillCardFromRaw).filter(Boolean);
                vals.skillsMode = ['clone', 'custom', 'basic'].includes(n.skillsMode)
                    ? n.skillsMode
                    : (Array.isArray(n.skills) && n.skills.length ? 'custom' : 'clone');
            }
            lists[list].push({ type: tipoCartao, vals, nth: raw.nth ?? '', event: raw.event || 'owner_attacked',
                 critTarget: raw.critTarget || 'critter', when: raw.when || 'any' });
        } catch { pulados.push(`${NOMES[list]}: ${raw.type}${raw.status ? ':' + raw.status : ''}`); }
    }
}

$('existente').onchange = () => {
    const a = existentes.find(x => x.id === $('existente').value);
    if (!a) return;
    idManual = true;
    const origem = a.origin && a.origin !== 'historia' ? a.origin : 'historia';
    $('origem').value = origem;
    sincronizarOrigem();
    $('nome').value = a.name || ''; $('icone').value = a.icon || ''; $('id').value = a.id; $('desc').value = a.desc || '';
    $('carga').value = a.chargeTime ?? 60; $('duracao').value = a.duration ?? 0;
    $('mundo').value = a.world || '';
    $('domMundo').value = a.dominationWorld || WORLDS[0].id;
    $('domRegiao').value = a.dominationRegion || 'r1';
    $('coliseuCiclo').value = a.coliseuCycle || 1;
    $('bhBoss').value = a.bossHuntBoss || BOSS_HUNT_ARTIFACTS[0].bossHuntBoss;
    for (const [k, , t] of PASSIVOS) { const v = a.passive?.[k]; if (t === 'chk') $('p_' + k).checked = !!v; else $('p_' + k).value = v ?? ''; }
    const pulados = [];
    lerEfeitos('onUse', a.onUse, pulados);
    lerEfeitos('onEvent', a.onEvent, pulados);
    lerEfeitos('onTick', a.onTick?.effects, pulados);
    $('tickEvery').value = a.onTick?.every ?? '';
    LISTS.forEach(draw);
    tentar();
    if (a.origin && a.origin !== 'historia') {
        const onde = a.origin === 'domination' ? `Dominação (${a.dominationWorld}/${a.dominationRegion})`
            : a.origin === 'coliseu' ? `Coliseu (ciclo ${a.coliseuCycle})`
                : `Boss Hunt (${a.bossHuntBoss})`;
        $('status').textContent = `ℹ️ "${a.name}" é exclusivo de ${onde}. Salvar com o mesmo id substitui a versão do catálogo — mantenha os campos de origem acima preenchidos.`;
    } else $('status').textContent = '';
    if (pulados.length) $('problems').insertAdjacentHTML('beforeend', `<div class="w">⚠️ Estes efeitos não têm cartão e foram ignorados (salvar vai removê-los): ${esc(pulados.join(', '))}</div>`);
};
carregarLista();

// Exportado para os testes de paridade com o criador de fichas (a página continua funcionando igual).
export { FX, toEffect, montar, validar, lerEfeitos, lists };
