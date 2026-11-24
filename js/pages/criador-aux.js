// js/pages/criador-aux.js — script da página pages/criador-aux.html (extraído do HTML).
import { normalize } from '../engine/effects.js';
import { describeEffect } from '../engine/describe.js';
import { WORLDS } from '../data/story-data.js';
import { BOSS_HUNT_ARTIFACTS } from '../data/mode-artifacts.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

$('mundo').innerHTML = '<option value="">— Sem filiação —</option>' + WORLDS.map(w => `<option value="${w.id}">${w.icon} ${w.name}</option>`).join('');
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
    ['guaranteedHit', 'Nunca erra', 'chk'], ['blockEnemyBuffs', 'Inimigo não recebe buffs', 'chk'], ['ignoreShield', 'Ignora escudo (precisa de suporte no motor)', 'chk']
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
const X = (key, label, def) => ({ key, label, t: 'txt', def });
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
                        C('aoe', 'Em área (toda a equipe do alvo)'), C('pierce', 'Ignora escudo')] },
    drain:        { g: 'Dano', icon: '🩸', label: 'Dreno (dano + cura)', target: 'enemy', any: ['atkPercent', 'value'],
                    p: [N('atkPercent', '% do ATK', 25), N('value', '+ dano fixo', ''), N('percent', '% do dano que vira cura', 100), C('aoe', 'Em área')] },
    wound:        { g: 'Dano', icon: '🩸', label: 'Ferida (corta vida máxima)', target: 'enemy',
                    p: [N('percent', '% da vida máxima cortada por aplicação', 5, { req: true, nz: true })] },
    toxic:        { g: 'Dano', icon: '🦠', label: 'Veneno', target: 'enemy', p: [N('value', 'Dano por segundo', 2, { req: true }), DUR(5)] },
    shock:        { g: 'Dano', icon: '🔌', label: 'Choque (trava a energia)', target: 'enemy',
                    p: [DUR(5), N('every', 'A cada (s)', 2), N('lock', 'Trava (s)', 1), N('damage', 'Dano por choque', 1)] },

    stat:         { g: 'Atributos e buffs', icon: '📊', label: 'Alterar atributo (buff/nerf)', target: 'self',
                    p: [S('stat', 'Atributo', [['atk', 'Ataque'], ['crit', 'Crítico'], ['eva', 'Esquiva']], 'atk'), N('value', 'Valor (negativo = nerf)', 3, { req: true, nz: true }), DUR(5), TG] },
    stat_pct:     { g: 'Atributos e buffs', icon: '📈', label: 'Alterar atributo em % (multiplica o base)', target: 'self',
                    p: [S('stat', 'Atributo', [['atk', 'Ataque'], ['crit', 'Crítico'], ['eva', 'Esquiva']], 'atk'), N('value', 'Variação % (negativo = nerf)', 20, { req: true, nz: true }), DUR(5), TG] },
    haste:        { g: 'Atributos e buffs', icon: '⚡', label: 'Pressa (energia 2x)', target: 'self', p: [DUR(5)] },
    shield:       { g: 'Atributos e buffs', icon: '🔰', label: 'Escudo (bloqueia 1 golpe)', target: 'self', p: [DUR(5)] },
    guard:        { g: 'Atributos e buffs', icon: '🛡️', label: 'Guarda (reduz dano)', target: 'self', p: [DUR(5), N('value', 'Fração recebida (0 a 1; vazio = 0,5)', '')] },
    counter:      { g: 'Atributos e buffs', icon: '⚔️', label: 'Pose de contra-ataque', target: 'self', p: [DUR(2), N('value', 'Energia por golpe', 10), N('reflectAtk', 'Fração do ATK somada à reflexão (0 a 2)', 0.4, { placeholder: 'Ex.: 0.4' })] },
    bulwark:      { g: 'Atributos e buffs', icon: '🧱', label: 'Postura de muralha (acúmulos)',
                    hint: 'Cada golpe recebido acumula 1 carga. As cargas dão resistência e/ou dano extra; o golpe que gera a carga já recebe o bônus.',
                    target: 'self',
                    p: [DUR(8), N('reducePerHit', '% de resistência por acúmulo', 8), N('maxStacks', 'Máx. acúmulos', 5),
                        N('maxReduce', 'Teto de resistência (%)', 60), N('dmgPerHit', '% de dano extra por acúmulo', 0),
                        N('healPerHit', 'Cura por golpe', 3), N('decayEvery', 'Perde 1 acúmulo a cada X s sem golpe (0 = nunca)', 0),
                        C('refreshOnHit', 'Renova a duração a cada golpe')] },
    protector:    { g: 'Atributos e buffs', icon: '🛡️', label: 'Protetor (divide o dano da equipe)', target: 'self',
                    hint: 'Enquanto ativo, parte do dano que qualquer aliado levar é desviada para você. Você também recebe menos dano.',
                    p: [DUR(6), N('share', 'Fração desviada para você (0 a 1)', 0.5, { placeholder: 'Ex.: 0.5' }),
                        N('reduce', 'Redução do dano em você (0 a 1)', 0.3, { placeholder: 'Ex.: 0.3' })] },
    protector_inverse: { g: 'Atributos e buffs', icon: '🪞', label: 'Reflexão (desvia dano ao oponente, reduz seu dano)', target: 'self',
                    hint: 'Enquanto ativo, parte do dano que a sua equipe sofreria é desviada para o oponente. Seu dano causado cai na mesma proporção da reflexão (ex.: 75% refletido = 25% de dano), com mínimo de 10%.',
                    p: [DUR(5), N('share', 'Fração desviada para o oponente (0 a 1)', 1, { placeholder: 'Ex.: 1' })] },
    intangible:   { g: 'Atributos e buffs', icon: '👻', label: 'Intangível (não pode ser atingido)', target: 'self',
                    hint: 'Imune a TODO dano (inclusive veneno, chamas e dano da arena), efeitos hostis e interrupções. Só o Dispel remove. Em troca, a energia regenera mais devagar.',
                    p: [DUR(5), N('regenMult', 'Regen de energia (0,5 = metade)', 0.5, { placeholder: 'Ex.: 0.5' })] },
    cleanse:      { g: 'Atributos e buffs', icon: '✨', label: 'Purificar (tira seus debuffs e veneno)', target: 'self', p: [] },

    stun:         { g: 'Debuffs e controle', icon: '⛔', label: 'Atordoar', target: 'enemy', p: [DUR(2)] },
    controle:     { g: 'Debuffs e controle', icon: '😵', label: 'Controle mental (o inimigo ataca o próprio time; dura enquanto o artefato durar)', target: 'enemy',
                     hint: 'Na ativação, o inimigo fica charmeado: a ofensiva dele (dano, área, efeitos hostis) cai na PRÓPRIA equipe, só lança habilidades de custo ≤ 40E e buffs/curas dele funcionam normais. Dura enquanto o artefato estiver ativo (some quando expirar). Você continua jogando normalmente (sem o preço do controle de skill). Chefes imunes. É debuff — limpa com Purificar/artefato.',
                     p: [] },
    curse:        { g: 'Debuffs e controle', icon: '☠️', label: 'Maldição (energia pela metade)', target: 'enemy', p: [DUR(5)] },
    vulnerable:   { g: 'Debuffs e controle', icon: '💔', label: 'Vulnerável (+50% de dano)', target: 'enemy', p: [DUR(5)] },
    weak:         { g: 'Debuffs e controle', icon: '📉', label: 'Fraqueza (dano dele cai)', target: 'enemy', p: [N('value', 'Dano reduzido', 10, { req: true }), DUR(5)] },
    nobuffs:      { g: 'Debuffs e controle', icon: '🚫', label: 'Bloquear buffs', target: 'enemy', p: [DUR(5)] },
    noswitch:     { g: 'Debuffs e controle', icon: '⛓️', label: 'Bloquear troca', target: 'enemy', p: [DUR(5)] },
    dispel:       { g: 'Debuffs e controle', icon: '🧹', label: 'Remover buffs do inimigo', target: 'enemy', p: [] },
    freeze_half:  { g: 'Debuffs e controle', icon: '❄️', label: 'Congelar (−50 de energia)', target: 'enemy', p: [] },
    freeze_total: { g: 'Debuffs e controle', icon: '🧊', label: 'Congelamento total (energia a 0)', target: 'enemy', p: [] },

    summon:       { g: 'Especiais', icon: '🪆', label: 'Invocar boneco', target: 'self',
                    p: [S('mode', 'Modo', [['assist', 'Ataca junto'], ['retaliate', 'Revida']], 'assist'), X('name', 'Nome', 'Boneco'), X('icon', 'Ícone', '🪆'),
                        N('atkPercent', '% do ATK por ataque', 50), DUR(15), N('attacks', 'Máx. ataques (vazio = sem limite)', '')] },
    immortal:     { g: 'Especiais', icon: '✨', label: 'Imortalidade (1x por batalha)', target: 'self',
                     hint: 'Uso único por batalha: por alguns segundos, seu HP não cai abaixo de 1. Você ainda toma dano e interrupção normalmente. É um buff — o Dispel inimigo pode remover.',
                     p: [N('duration', 'Duração (s)', 10, { req: true, nz: true })] },
    box:          { g: 'Especiais', icon: '🎁', label: 'Caixa surpresa', target: 'self', p: [N('count', 'Quantidade', 1)] }
};
const GROUPS = [...new Set(Object.values(FX).map(d => d.g))];
const FX_OPTIONS = GROUPS.map(g => `<optgroup label="${g}">${Object.entries(FX).filter(([, d]) => d.g === g && !d.legacy).map(([k, d]) => `<option value="${k}">${d.icon} ${d.label}</option>`).join('')}</optgroup>`).join('');
const EVENTS = [['owner_attacked', 'Quando você é atacado'], ['any_crit', 'Quando ALGUÉM crita (qualquer lutador)']];
const CRIT_TARGETS = [['critter', 'Em quem criticou'], ['victim', 'Em quem levou o crítico'], ['owner', 'No dono do artefato']];
const CRIT_WHENS = [['any', 'Qualquer crítico da luta'], ['dealt', 'Só quando você crita'], ['taken', 'Só quando você leva um crítico']];

// vals (campos) -> efeito no formato do motor
function toEffect(type, vals) {
    const d = FX[type], e = { type, target: d.target };
    for (const p of d.p) {
        const v = vals[p.key];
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
const defaults = (type) => Object.fromEntries(FX[type].p.map(p => [p.key, p.def]));
const newFx = (type) => ({ type, vals: defaults(type), nth: '', event: 'owner_attacked', critTarget: 'critter', when: 'any' });
const isSelfDmg = (x) => x.type === 'damage' && x.vals.target === 'self';

function descOf(x) {
    try {
        const e = toEffect(x.type, x.vals);
        let t = describeEffect(e);
        if (isSelfDmg(x)) t = `💢 Dano em você mesmo: ${e.atkPercent || 0}% do SEU ATK${e.value ? ` + ${e.value}` : ''}${e.aoe ? ' em TODA a sua equipe' : ''}. Passa por escudo e guarda.`;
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
$('ref').innerHTML = GROUPS.map(g => `<h3>${g}</h3><ul>${Object.entries(FX).filter(([, d]) => d.g === g && !d.legacy).map(([k, d]) => {
    let t; try { t = describeEffect(toEffect(k, defaults(k))); } catch { t = ''; }
    return `<li><b>${d.icon} ${d.label}</b><br><small>${esc(t)}</small></li>`;
}).join('')}</ul>`).join('');

// ================= ESTADO + TELA DOS EFEITOS =================
const LISTS = ['onUse', 'onTick', 'onEvent'];
const lists = { onUse: [], onTick: [], onEvent: [] };

const paramHtml = (list, j, p, v) => {
    const at = `data-fx="${list}:${j}:${p.key}"`;
    if (p.t === 'sel') return `<label class="pm">${p.label}<select ${at}>${p.options.map(([k, l]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`;
    if (p.t === 'txt') return `<label class="pm">${p.label}<input ${at} value="${esc(v)}" placeholder="${esc(p.placeholder || '')}"></label>`;
    if (p.t === 'chk') return `<label class="pm chk"><input type="checkbox" ${at} ${v ? 'checked' : ''}> ${p.label}</label>`;
    return `<label class="pm">${p.label}<input type="number" step="any" ${at} value="${esc(v)}" placeholder="${esc(p.placeholder || '')}"></label>`;
};

function draw(list) {
    const cards = document.querySelector(`[data-list="${list}"] [data-cards]`);
    cards.innerHTML = lists[list].length ? lists[list].map((x, j) => {
        const d = FX[x.type];
        const extra = [];
        if (list === 'onEvent') {
            extra.push(`<label class="pm">Evento<select data-fx="${list}:${j}:event">${EVENTS.map(([k, l]) => `<option value="${k}" ${k === x.event ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`);
            if (x.event === 'any_crit') extra.push(`<div class="fx-form-banner">Escolha QUANDO dispara e DEPOIS quem recebe o efeito. O "alvo" do efeito é ignorado aqui.</div>`
                + `<label class="pm">Gatilho<select data-fx="${list}:${j}:when">${CRIT_WHENS.map(([k, l]) => `<option value="${k}" ${k === x.when ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`
                + `<label class="pm">Mirar<select data-fx="${list}:${j}:critTarget">${CRIT_TARGETS.map(([k, l]) => `<option value="${k}" ${k === x.critTarget ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`);
        }
        if (list === 'onTick') extra.push(`<label class="pm">Só a cada N pulsos (vazio = todo pulso)<input type="number" min="2" data-fx="${list}:${j}:nth" value="${esc(x.nth)}"></label>`);
        return `<div class="fx-card ${isSelfDmg(x) ? 'self-dmg' : ''}">
            <div class="fx-head"><b>${d.icon} ${d.label}</b>
                <span><button type="button" class="ghost" data-mv="${list}:${j}:-1" title="Subir">↑</button><button type="button" class="ghost" data-mv="${list}:${j}:1" title="Descer">↓</button><button type="button" class="del" data-del="${list}:${j}" title="Remover">✕</button></span></div>
            ${d.hint ? `<div class="fx-form-banner">${esc(d.hint)}</div>` : ''}
            ${d.p.length || extra.length ? `<div class="fx-params">${extra.join('')}${d.p.filter(p => x.event !== 'any_crit' || p.key !== 'target').map(p => paramHtml(list, j, p, x.vals[p.key])).join('')}</div>` : ''}
            <div class="fx-desc" id="d_${list}_${j}">${esc(descOf(x))}</div>
        </div>`;
    }).join('') : `<p class="fx-empty">Nenhum efeito ainda.</p>`;
}

LISTS.forEach(l => {
    document.querySelector(`[data-list="${l}"] [data-sel]`).innerHTML = FX_OPTIONS;
    draw(l);
});

document.addEventListener('click', (ev) => {
    const b = ev.target.closest('button[data-add],button[data-del],button[data-mv]');
    if (!b) return;
    if (b.hasAttribute('data-add')) {
        const l = b.closest('[data-list]').dataset.list;
        lists[l].push(newFx(b.closest('[data-list]').querySelector('[data-sel]').value));
        draw(l);
    } else if (b.dataset.del !== undefined) {
        const [l, j] = b.dataset.del.split(':'); lists[l].splice(+j, 1); draw(l);
    } else {
        const [l, j, dir] = b.dataset.mv.split(':'), a = +j, k = a + +dir;
        if (k < 0 || k >= lists[l].length) return;
        [lists[l][a], lists[l][k]] = [lists[l][k], lists[l][a]];
        draw(l);
    }
});
function onField(ev) {
    const k = ev.target.dataset?.fx;
    if (!k) return;
    const [l, j, key] = k.split(':'), x = lists[l][+j];
    const v = ev.target.type === 'checkbox' ? ev.target.checked : ev.target.value;
    if (key === 'nth' || key === 'event' || key === 'critTarget' || key === 'when') x[key] = v; else x.vals[key] = v;
    $(`d_${l}_${j}`).textContent = descOf(x);
    // "event" e "target" precisam redesenhar: um mostra/esconde o Mirar, o outro troca a cor do cartão.
    if (key === 'target' || key === 'event') draw(l);
}
document.addEventListener('input', onField);
document.addEventListener('change', onField);

// ================= MONTAR / VALIDAR =================
const slug = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
let idManual = false;
$('id').oninput = () => { idManual = true; };
$('nome').oninput = () => { if (!idManual) $('id').value = slug($('nome').value); };

const NOMES = { onUse: 'Ao usar', onTick: 'Pulso', onEvent: 'Quando acontecer algo' };
function efeitos(list) {
    return lists[list].map((x, j) => {
        try {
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
    });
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
    if (Object.keys(passive).length) a.passive = passive;
    const onUse = efeitos('onUse'), onTick = efeitos('onTick'), onEvent = efeitos('onEvent');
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
    if (a.passive?.ignoreShield) w.push('"Ignora escudo" só funciona se o motor tiver suporte a essa chave.');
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
            const d = FX[n.type];
            if (!d) throw new Error('sem cartão');
            const vals = {};
            for (const p of d.p) vals[p.key] = p.t === 'chk' ? !!n[p.key] : (n[p.key] ?? (p.key === 'target' ? d.target : ''));
            lists[list].push({ type: n.type, vals, nth: raw.nth ?? '', event: raw.event || 'owner_attacked',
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
