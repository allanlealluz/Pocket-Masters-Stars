// js/pages/boss-mechanics.js — catálogo e conversão das mecânicas de chefe para o editor.
// Mantém a mesma ideia do catálogo de efeitos: cada mecânica vira um cartão editável,
// e campos que o formulário não conhece ficam preservados num JSON avançado.
import { MECHANICS, describeMechanic } from '../engine/mechanics.js';
import { normalize } from '../engine/effects.js';
import {
    FX, fxFromEffectRaw, newFx, toEffect,
    SKILL_PARAMS, newSkillCard, skillCardFromRaw, skillCardToEngine
} from './fx-catalog.js';

const cloneJson = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

// ---------- cartões de efeito (usados nas habilidades e nas mecânicas) ----------
export function effectCardFromRaw(rawEffect) {
    if (!rawEffect || typeof rawEffect !== 'object') return null;
    let c;
    try { c = fxFromEffectRaw(rawEffect); } catch { return null; }
    if (!c) return null;
    try { toEffect(c.type, c.vals || {}); } catch { return null; }
    c.raw = cloneJson(rawEffect);
    return c;
}

// Junta o efeito gerado pelo cartão (já com edições do usuário) com os campos crus que
// o cartão não conhece/expõe (ex.: `aoe` em wound/stun/dispel, `buff` em summon).
export function mergeEffectRaw(gen, raw) {
    if (!raw || raw.type !== gen.type) return gen;
    const out = cloneJson(gen);
    const d = FX[gen.type];
    const exposed = new Set((d?.p || []).map(p => p.key));
    if (gen.type === 'transform') ['intoMode', 'into'].forEach(k => exposed.add(k));
    if (gen.type === 'invoke') ['skillsMode', 'skills'].forEach(k => exposed.add(k));
    if (gen.type === 'transform_form') ['tickEffects', 'tickEveryMs', 'form'].forEach(k => exposed.add(k));
    let def = null;
    try { def = toEffect(gen.type, defaultVals(gen.type)); } catch { def = null; }
    for (const k of Object.keys(out)) {
        if (k === 'type' || k in raw) continue;
        if (exposed.has(k) && def && JSON.stringify(out[k]) === JSON.stringify(def[k])) delete out[k];
    }
    for (const [k, v] of Object.entries(raw)) {
        if (k === 'type') continue;
        if (k === 'target' && !exposed.has('target')) { out.target = cloneJson(v); continue; }
        if (!(k in out) && !exposed.has(k)) out[k] = cloneJson(v);
    }
    // Mantém a ordem original das chaves (JSON do chefe) sempre que possível.
    const ordered = {};
    for (const k of Object.keys(raw)) {
        if (k === 'type') continue;
        if (k in out) { ordered[k] = out[k]; delete out[k]; }
    }
    for (const [k, v] of Object.entries(out)) ordered[k] = v;
    return { type: gen.type, ...ordered };
}

const defaultVals = (type) => Object.fromEntries((FX[type]?.p || [])
    .filter(p => !p.group)
    .map(p => [p.key, cloneJson(p.def)]));

// Efeitos crus -> cartões + plano de ordem (preserva efeitos sem cartão no lugar original).
export function fxCardsFromRaw(rawEffects) {
    const cards = [], plan = [];
    for (const e of (Array.isArray(rawEffects) ? rawEffects : [])) {
        if (!e || typeof e !== 'object') continue;
        const c = effectCardFromRaw(e);
        if (c) {
            c._rawId = `e${cards.length}`;
            cards.push(c);
            plan.push({ card: c._rawId });
        } else {
            plan.push({ raw: cloneJson(e) });
        }
    }
    return { cards, plan };
}

// Cartões -> efeitos no formato do motor, mantendo a ordem do plano quando existe.
export function fxCardsToRaw(cards, plan, label = 'Mecânica') {
    const list = Array.isArray(cards) ? cards : [];
    const produced = [];
    for (let i = 0; i < list.length; i++) {
        const c = list[i];
        if (!c || !FX[c.type]) continue;
        let gen;
        try { gen = toEffect(c.type, c.vals || {}); }
        catch (err) { throw new Error(`${label}: efeito ${i + 1}: ${err.message || err}`); }
        try { normalize(gen); }
        catch (err) { throw new Error(`${label}: efeito ${i + 1}: ${err.message || err}`); }
        const eff = c.raw ? mergeEffectRaw(gen, c.raw) : normalize(gen);
        produced.push({ card: c, eff });
    }
    const isSelfDamage = (c) => c?.type === 'damage' && String(c?.vals?.target) === 'self';
    const ordered = [
        ...produced.filter(x => !isSelfDamage(x.card)),
        ...produced.filter(x => isSelfDamage(x.card))
    ];
    if (!Array.isArray(plan)) return ordered.map(x => x.eff);
    // O plano guarda os espaços dos cartões e a posição dos efeitos sem editor.
    // Os cartões preenchem esses espaços na ordem atual (assim mover/duplicar/remover funciona).
    const queue = produced.slice();
    const out = [];
    let qi = 0;
    for (const step of plan) {
        if (step && step.card) {
            if (qi < queue.length) out.push(queue[qi++].eff);
        } else if (step && step.raw) {
            out.push(cloneJson(step.raw));
        }
    }
    while (qi < queue.length) out.push(queue[qi++].eff);
    return out;
}

// ---------- definições dos campos por mecânica ----------
const F = (key, label, opts = {}) => ({ key, label, t: 'num', ...opts });
const T = (key, label, opts = {}) => ({ key, label, t: 'txt', ...opts });
const A = (key, label, opts = {}) => ({ key, label, t: 'area', ...opts });
const C = (key, label, opts = {}) => ({ key, label, t: 'chk', def: false, ...opts });
const S = (key, label, options, opts = {}) => ({ key, label, t: 'sel', options, ...opts });
const L = (key, label, opts = {}) => ({ key, label, t: 'list', ...opts });
const NS = (key, label, opts = {}) => ({ key, label, t: 'nums', ...opts });
const J = (key, label, opts = {}) => ({ key, label, t: 'json', ...opts });

const BANNER = T('banner', 'Banner (título do aviso na luta)');
const SUB = T('sub', 'Subtítulo do aviso');
const DESC = A('desc', 'Descrição (opcional — vazio usa o texto automático)');
const EFFECTS = { effects: true };

const META = {
    phase: { icon: '💥', label: 'Fase (muda abaixo de X% de vida)', group: 'Fases e pulsos',
        hint: 'Quando a vida cruza o limite, o chefe ganha bônus, imunidades, cura, efeitos ou troca de habilidades.' },
    pulse: { icon: '⏱️', label: 'Pulso periódico (efeitos a cada N s)', group: 'Fases e pulsos',
        hint: 'Dispara efeitos do catálogo em intervalo fixo — ideal para roubar energia, aplicar debuff ou invocar algo.' },
    warmup: { icon: '👹', label: 'Aquecimento (contido até a 1ª fase)', group: 'Fases e pulsos',
        hint: 'Enquanto estiver acima do limite, o chefe causa menos dano, perde ATK e não usa habilidades.' },
    ward: { icon: '🛡️', label: 'Barras de energia (ward)', group: 'Defesa e resistência',
        hint: 'A cada intervalo ergue barras que precisam ser quebradas dentro da janela; sobras dão ATK permanente.' },
    starve: { icon: '🔋', label: 'Fome de energia (regeneração lenta)', group: 'Defesa e resistência',
        hint: 'Multiplica a regeneração de energia do chefe (0.35 = 35% do normal).' },
    armor: { icon: '🧱', label: 'Armadura (reduz dano recebido)', group: 'Defesa e resistência',
        hint: 'Corta uma porcentagem de todo dano recebido. Pode ser suspensa por outra mecânica.' },
    opening: { icon: '🗿', label: 'Guarda aberta (janelas de vulnerabilidade)', group: 'Defesa e resistência',
        hint: 'Recebe menos dano normalmente, mas abre a guarda periodicamente e fica vulnerável.' },
    testudo: { icon: '🐢', label: 'Testudo (guarda e revide)', group: 'Defesa e resistência',
        hint: 'Fecha a guarda por alguns segundos, acumula golpes e devolve dano em área.' },
    mirage: { icon: '🌪️', label: 'Miragem (esquiva + contra-ataque)', group: 'Defesa e resistência',
        hint: 'A cada intervalo ganha bônus de esquiva e postura de contra-ataque.' },
    weakness: { icon: '⚡', label: 'Fraqueza (leva mais dano de tipos/papéis)', group: 'Defesa e resistência',
        hint: 'Aumenta o dano recebido de certos elementos e/ou funções (papéis).' },
    engulf: { icon: '🟥', label: 'Engolhida (arena adversa)', group: 'Pressão e dano',
        hint: 'Engole a arena por alguns segundos: todo mundo sangra e o chefe fica mais vulnerável.' },
    enrage: { icon: '🔥', label: 'Fúria crescente (mais ATK com o tempo)', group: 'Pressão e dano',
        hint: 'Depois de X segundos de luta, ganha ATK aos poucos até um limite.' },
    rage: { icon: '🦁', label: 'Fúria recebida (+ATK por golpe)', group: 'Pressão e dano',
        hint: 'Cada golpe recebido acumula ATK permanente até o limite de acúmulos.' },
    charge: { icon: '⚡', label: 'Carga (golpe avisado e punição)', group: 'Pressão e dano',
        hint: 'Avisa, carrega um golpe pesado e, se o jogador evitar com intangível/escudo, fica exposto.' },
    acidSpit: { icon: '🧪', label: 'Cuspe de ácido (retaguarda)', group: 'Pressão e dano',
        hint: 'Atinge quem está atrás com dano e veneno; o lutador da frente não é atingido.' },
    wildfire: { icon: '🔥', label: 'Incêndio (chamas que espalham)', group: 'Pressão e dano',
        hint: 'Incendeia a frente; se o alvo já estiver queimando, espalha e sobe de nível.' },
    stampede: { icon: '🐘', label: 'Carga em área (stampede)', group: 'Pressão e dano',
        hint: 'Atropela o time inimigo em área ignorando escudo e aplica fraqueza.' },
    guerrilla: { icon: '🌿', label: 'Emboscada (sangramento + pressa)', group: 'Pressão e dano',
        hint: 'Aplica sangramento na frente e ganha pressa por alguns segundos.' },
    conquest: { icon: '⚔️', label: 'Conquista (recompensa por abater)', group: 'Pressão e dano',
        hint: 'Inimigos derrotados ou com vida baixa dão ATK permanente, cura e pressa ao chefe.' },
    uprising: { icon: '⛓️', label: 'Levante (invoca gladiadores)', group: 'Invocação e aliados',
        hint: 'Ao cruzar limiares de vida, invoca ajudantes e ganha pressa.' },
    legion: { icon: '🦅', label: 'Legião (invoca legionários)', group: 'Invocação e aliados',
        hint: 'Invoca um legionário periódico que ataca junto e buffa o ATK do chefe enquanto vive.' },
    rift: { icon: '🕳️', label: 'Ruptura (dreno + corrompidos)', group: 'Invocação e aliados',
        hint: 'Drena vida/energia passivamente e invoca personagens de outros mundos corrompidos para Trevas.' },
    giftbag: { icon: '🎁', label: 'Saco de presentes (buff de aliados)', group: 'Invocação e aliados',
        hint: 'Distribui presentes periódicos que acumulam +ATK nos aliados vivos.' },
    sleighGuard: { icon: '🛷', label: 'Guarda do trenó (protegido por aliados)', group: 'Invocação e aliados',
        hint: 'Cada aliado vivo reduz o dano recebido; sozinho o chefe fica exposto.' },
    tactician: { icon: '🎯', label: 'Estratega (dispela buffs e ganha ATK)', group: 'Controle e utilidade',
        hint: 'Remove buffs do alvo, aplica fraqueza e converte cada buff removido em ATK permanente.' },
    charm: { icon: '🐍', label: 'Beijo (atordoa, drena e cura)', group: 'Controle e utilidade',
        hint: 'Atordoa quem está na frente, drena energia e cura o próprio chefe.' },
    scourge: { icon: '☠️', label: 'Flagelo (bloqueia cura + sangramento)', group: 'Controle e utilidade',
        hint: 'Enquanto vive, o jogador não pode ser curado; os golpes dele aplicam sangramento.' },
    dampen: { icon: '🧸', label: 'Freio (causa menos dano a um papel)', group: 'Controle e utilidade',
        hint: 'Reduz o dano causado a personagens de uma função específica (ex.: Fofo).' },
    crit_react: { icon: '💢', label: 'Reação a crítico', group: 'Controle e utilidade',
        hint: 'Reage a críticos (levados, causados ou de qualquer um) com reflexo, cura, escudo ou efeitos.' },
    aura: { icon: '🌫️', label: 'Aura (afeta o inimigo em campo)', group: 'Controle e utilidade',
        hint: 'Enquanto o chefe está em campo, o time adversário recebe penalidades de atributos, flags ou multiplicadores.' },
    mirrorPact: { icon: '🪞', label: 'Pacto da Máscara (troca de forma)', group: 'Controle e utilidade',
        hint: 'Sorteia um personagem do catálogo e troca de lugar com ele ou transforma o alvo por algum tempo.' }
};

const FIELDS = {
    phase: [
        F('hpBelow', 'Vida abaixo de (0 a 1)', { def: 0.5, placeholder: 'Ex.: 0.66 = 66% da vida' }),
        BANNER, SUB,
        F('atkBonus', 'Bônus de ATK', { def: 0 }),
        F('critBonus', 'Bônus de crítico', { def: 0 }),
        F('evaBonus', 'Bônus de esquiva', { def: 0 }),
        F('regenMult', 'Multiplicador de regeneração', { placeholder: 'Ex.: 1.2' }),
        F('heal', 'Cura ao ativar (HP)', { def: 0 }),
        L('immune', 'Imunidades', { placeholder: 'Ex.: stunned, energyLock, noBuffs' }),
        DESC
    ],
    pulse: [
        F('every', 'A cada (s)', { def: 15 }),
        F('first', 'Primeiro disparo (s)', { placeholder: 'Ex.: 8' }),
        F('stopBelow', 'Para abaixo de (0 a 1)', { placeholder: 'Opcional · ex.: 0.5' }),
        F('stopAbove', 'Para acima de (0 a 1)', { placeholder: 'Opcional · ex.: 0.66' }),
        BANNER, DESC
    ],
    warmup: [
        F('until', 'Acorda abaixo de (0 a 1)', { def: 0.66 }),
        F('afterS', 'Acorda depois de (s)', { def: 20 }),
        F('dealt', 'Multiplicador de dano causado', { def: 0.35 }),
        F('atk', 'ATK reduzido em', { def: 3 }),
        BANNER, SUB, DESC
    ],
    ward: [
        F('every', 'A cada (s)', { def: 20 }),
        F('first', 'Primeira vez em (s)', { placeholder: 'Opcional' }),
        F('count', 'Quantidade de barras', { def: 2 }),
        F('hits', 'Golpes por barra (0 = barras de HP)', { def: 0 }),
        F('hp', 'HP de cada barra', { def: 40 }),
        F('window', 'Janela para quebrar (s)', { def: 10 }),
        F('atkPerBar', 'ATK permanente por barra sobrando', { def: 3 }),
        F('atkPerAliveBar', 'ATK por barra de pé', { def: 0 }),
        F('regenMult', 'Multiplicador de regen enquanto de pé', { def: 1 }),
        F('breakVulnerable', 'Vulnerável após quebrar (s)', { def: 4 }),
        F('breakMult', 'Multiplicador de dano recebido ao quebrar', { def: 1.5 }),
        F('takenMult', 'Multiplicador de dano recebido nas barras', { def: 1 }),
        BANNER, T('failBanner', 'Banner de falha (bars sobrando)'),
        T('breakBanner', 'Banner de barras quebradas'), SUB, DESC
    ],
    starve: [
        F('mult', 'Multiplicador de regeneração', { def: 0.35, placeholder: 'Ex.: 0.35 = 35%' }),
        BANNER, DESC
    ],
    armor: [
        F('reduction', 'Redução de dano (%)', { def: 30 }),
        F('energyOnHit', 'Energia ganha ao ser atingido', { def: 0 }),
        T('suspendedBy', 'Suspensa enquanto a mecânica...', { placeholder: 'Ex.: engulf (opcional)' }),
        BANNER, DESC
    ],
    opening: [
        F('every', 'A cada (s)', { def: 16 }),
        F('first', 'Primeira abertura em (s)', { placeholder: 'Opcional' }),
        F('openS', 'Guarda aberta por (s)', { def: 5 }),
        F('keep', 'Dano recebido com guarda (0 a 1)', { def: 0.45 }),
        F('openMult', 'Multiplicador de dano na janela', { def: 1.6 }),
        F('regenMult', 'Multiplicador de regeneração', { def: 1 }),
        BANNER, T('closeBanner', 'Banner ao fechar a guarda'),
        T('closeSub', 'Subtítulo ao fechar a guarda'), DESC
    ],
    testudo: [
        F('every', 'A cada (s)', { def: 16 }),
        F('first', 'Primeira guarda em (s)', { placeholder: 'Opcional' }),
        F('window', 'Guarda por (s)', { def: 4 }),
        F('keep', 'Dano recebido na guarda (0 a 1)', { def: 0.45 }),
        F('atkPercent', '% do ATK por golpe acumulado', { def: 35 }),
        F('maxHits', 'Máximo de golpes acumulados', { def: 5 }),
        T('source', 'Nome do golpe', { placeholder: '🛡️ TESTUDO' }),
        BANNER, T('endBanner', 'Banner ao revidar'), SUB, DESC
    ],
    mirage: [
        F('every', 'A cada (s)', { def: 15 }),
        F('first', 'Primeira vez em (s)', { placeholder: 'Opcional' }),
        F('eva', 'Bônus de esquiva', { def: 35 }),
        F('evaS', 'Esquiva por (s)', { def: 4 }),
        F('counterS', 'Contra-ataque por (s)', { def: 3.5 }),
        F('counterValue', 'Energia por golpe do contra-ataque', { def: 10 }),
        BANNER, SUB, DESC
    ],
    weakness: [
        L('types', 'Tipos que causam mais dano', { placeholder: 'Ex.: Fogo, Gelo' }),
        L('roles', 'Papéis que causam mais dano', { placeholder: 'Ex.: Fofo, Lutador' }),
        F('mult', 'Multiplicador de dano recebido', { def: 1.5 }),
        BANNER, DESC
    ],
    engulf: [
        F('every', 'A cada (s)', { def: 28 }),
        F('first', 'Primeira engolida em (s)', { placeholder: 'Opcional' }),
        F('duration', 'Duração (s)', { def: 8 }),
        F('dps', 'Dano por segundo em todos', { def: 2 }),
        F('takenMult', 'Dano recebido pelo chefe (multiplicador)', { def: 2 }),
        BANNER, T('endBanner', 'Banner ao terminar'), SUB, DESC
    ],
    enrage: [
        F('afterS', 'Começa depois de (s)', { def: 60 }),
        F('everyS', 'Ganha a cada (s)', { def: 10 }),
        F('atk', 'ATK por vez', { def: 1 }),
        F('max', 'Máximo de vezes', { def: 8 }),
        BANNER, SUB, DESC
    ],
    rage: [
        F('atk', 'ATK por golpe recebido', { def: 1 }),
        F('max', 'Máximo de acúmulos', { def: 8 }),
        BANNER, SUB, DESC
    ],
    charge: [
        F('every', 'A cada (s)', { def: 22 }),
        F('first', 'Primeira carga em (s)', { placeholder: 'Opcional' }),
        F('windup', 'Tempo de carga (s)', { def: 2.5 }),
        F('atkPercent', '% do ATK no golpe', { def: 180 }),
        F('value', 'Dano fixo extra', { def: 0 }),
        F('vulnMult', 'Multiplicador de dano ao esquivar', { def: 2.25 }),
        F('vulnS', 'Exposto por (s)', { def: 5 }),
        BANNER, T('dodgeBanner', 'Banner quando o golpe é evitado'), DESC
    ],
    acidSpit: [
        F('every', 'A cada (s)', { def: 15 }),
        F('first', 'Primeiro cuspe em (s)', { placeholder: 'Opcional' }),
        F('damage', '% do ATK na retaguarda', { def: 60 }),
        F('toxicDmg', 'Veneno por segundo', { def: 2 }),
        F('toxicDuration', 'Duração do veneno (s)', { def: 5 }),
        BANNER, DESC
    ],
    wildfire: [
        F('every', 'A cada (s)', { def: 14 }),
        F('first', 'Primeiro incêndio em (s)', { placeholder: 'Opcional' }),
        F('duration', 'Duração das chamas (s)', { placeholder: 'Padrão: intervalo + 1s' }),
        F('tick', 'Pulso das chamas a cada (s)', { def: 1 }),
        F('atkPercent', '% do ATK por pulso (nível 1)', { def: 12 }),
        F('atkStep', '% do ATK extra por nível', { def: 6 }),
        F('maxLevel', 'Nível máximo', { def: 4 }),
        BANNER, T('spreadBanner', 'Banner quando espalha'), DESC
    ],
    stampede: [
        F('every', 'A cada (s)', { def: 18 }),
        F('first', 'Primeira carga em (s)', { placeholder: 'Opcional' }),
        F('atkPercent', '% do ATK em área', { def: 55 }),
        F('weak', 'ATK reduzido pelo debuff', { def: 3 }),
        F('weakDuration', 'Duração da fraqueza (s)', { def: 4 }),
        T('source', 'Nome do golpe', { placeholder: '🐘 CARGA DE ELEFANTES' }),
        BANNER, SUB, DESC
    ],
    guerrilla: [
        F('every', 'A cada (s)', { def: 15 }),
        F('first', 'Primeira emboscada em (s)', { placeholder: 'Opcional' }),
        F('bleedDuration', 'Duração do sangramento (s)', { def: 6 }),
        F('atkPercent', '% do ATK no sangramento', { def: 10 }),
        F('selfPct', '% do dano sofrido que volta em si', { def: 20 }),
        F('hasteS', 'Pressa por (s)', { def: 3 }),
        BANNER, SUB, DESC
    ],
    conquest: [
        F('hpBelow', 'Considera inimigo dominado abaixo de (0 a 1)', { def: 0.5 }),
        F('max', 'Máximo de conquistas', { def: 3 }),
        F('atk', 'ATK permanente por conquista', { def: 2 }),
        F('heal', 'Cura por conquista', { def: 6 }),
        F('hasteS', 'Pressa por (s)', { def: 4 }),
        BANNER, SUB, DESC
    ],
    uprising: [
        NS('thresholds', 'Limiares de vida (0 a 1)', { placeholder: 'Ex.: 0.66, 0.33' }),
        F('duration', 'Duração dos gladiadores (s)', { def: 10 }),
        F('attacks', 'Ataques dos gladiadores', { def: 3 }),
        F('atkPercent', '% do ATK dos gladiadores', { def: 38 }),
        F('hasteS', 'Pressa por (s)', { def: 5 }),
        T('summonName', 'Nome do gladiador', { placeholder: 'Gladiador Rebelde' }),
        T('summonIcon', 'Ícone do gladiador', { placeholder: '⚔️' }),
        BANNER, SUB, DESC
    ],
    legion: [
        F('every', 'A cada (s)', { def: 18 }),
        F('first', 'Primeiro legionário em (s)', { placeholder: 'Opcional' }),
        F('duration', 'Duração (s)', { def: 12 }),
        F('attacks', 'Ataques', { def: 3 }),
        F('atkPercent', '% do ATK por golpe', { def: 35 }),
        F('buffAtk', 'ATK extra enquanto o legionário vive', { def: 2, keys: ['buffAtk', 'buff'],
            read: (d) => d.buff?.stats?.atk ?? d.buffAtk ?? '',
            write: (out, v) => {
                delete out.buffAtk;
                if (v === undefined) delete out.buff;
                else out.buff = { stats: { atk: v } };
            } }),
        T('summonName', 'Nome do legionário', { placeholder: 'Legionário de César' }),
        T('summonIcon', 'Ícone do legionário', { placeholder: '🛡️' }),
        BANNER, SUB, DESC
    ],
    rift: [
        F('every', 'Invocação a cada (s)', { def: 24 }),
        F('first', 'Primeira invocação em (s)', { placeholder: 'Opcional' }),
        F('drainEvery', 'Dreno a cada (s)', { def: 2 }),
        F('drainHp', 'Dreno de HP fixo', { def: 0 }),
        F('drainPct', 'Dreno de % da vida máxima', { def: 0 }),
        F('drainEnergy', 'Dreno de energia', { def: 0 }),
        T('drainSource', 'Nome do dreno', { placeholder: '🕳️ Fome Interdimensional' }),
        F('atkPercent', '% do ATK do corrompido', { def: 45 }),
        F('summonEvery', 'Corrompido ataca a cada (s)', { def: 3 }),
        F('duration', 'Duração do corrompido (s)', { def: 14 }),
        F('hp', 'Vida do corrompido', { def: 0 }),
        BANNER, SUB, DESC
    ],
    giftbag: [
        F('every', 'A cada (s)', { def: 10 }),
        F('first', 'Primeiro presente em (s)', { def: 4 }),
        F('atk', 'ATK por presente', { def: 2 }),
        F('max', 'Máximo de acúmulos por aliado', { def: 4 }),
        F('duration', 'Duração do presente (s)', { def: 12 }),
        BANNER, SUB, DESC
    ],
    sleighGuard: [
        F('perAlly', 'Redução de dano por aliado vivo (%)', { def: 10 }),
        F('maxReduction', 'Redução máxima (%)', { def: 30 }),
        F('aloneTaken', 'Multiplicador de dano quando sozinho', { def: 1.25 }),
        BANNER, DESC
    ],
    tactician: [
        F('every', 'A cada (s)', { def: 15 }),
        F('first', 'Primeiro plano em (s)', { placeholder: 'Opcional' }),
        F('atkPerBuff', 'ATK permanente por buff removido', { def: 1 }),
        F('max', 'Máximo de ATK acumulado', { def: 6 }),
        F('weak', 'ATK reduzido pela fraqueza', { def: 3 }),
        F('weakDuration', 'Duração da fraqueza (s)', { def: 4 }),
        BANNER, SUB, DESC
    ],
    charm: [
        F('every', 'A cada (s)', { def: 16 }),
        F('first', 'Primeiro beijo em (s)', { placeholder: 'Opcional' }),
        F('stunS', 'Atordoamento (s)', { def: 2 }),
        F('drainEnergy', 'Energia drenada', { def: 18 }),
        F('heal', 'Cura do chefe (HP)', { def: 8 }),
        BANNER, SUB, DESC
    ],
    scourge: [
        F('bleedDuration', 'Duração do sangramento (s)', { def: 5 }),
        F('atkPercent', '% do ATK no sangramento', { def: 10 }),
        F('selfPct', '% do dano sofrido que volta em si', { def: 20 }),
        BANNER, SUB, DESC
    ],
    dampen: [
        T('role', 'Papel afetado', { placeholder: 'Ex.: Fofo, Lutador, Magico' }),
        F('mult', 'Multiplicador de dano causado', { def: 0.3 }),
        BANNER, DESC
    ],
    crit_react: [
        S('when', 'Quando reage', [['taken', 'Quando ele leva um crítico'], ['dealt', 'Quando ele crita'], ['any', 'Quando qualquer lutador crita']], { def: 'taken' }),
        F('reflect', 'Reflexo do dano do crítico (0 a 2)', { def: 0, placeholder: 'Ex.: 0.5 = devolve 50%' }),
        F('cooldown', 'Intervalo mínimo entre reações (s)', { def: 0 }),
        F('max', 'Máximo de reações (0 = sem limite)', { def: 0 }),
        F('hpBelow', 'Só abaixo de (0 a 1)', { placeholder: 'Opcional · ex.: 0.5' }),
        C('onlyUnresisted', 'Só crítico não resistido'),
        S('effectsTarget', 'Alvo dos efeitos', [['', 'Padrão (quem levou/atacou)'], ['self', 'No próprio chefe'], ['critter', 'Em quem critou'], ['victim', 'Em quem levou o crítico']]),
        BANNER, DESC
    ],
    aura: [
        L('foeFlags', 'Flags no inimigo', { placeholder: 'Ex.: noBuffs, noHeal, noSwitch' }),
        J('foeStats', 'Atributos somados no inimigo (JSON)', { placeholder: 'Ex.: {"atk": 2, "eva": -5}' }),
        J('foeMult', 'Multiplicadores no inimigo (JSON)', { placeholder: 'Ex.: {"regen": 1.35}' }),
        BANNER, SUB, DESC
    ],
    mirrorPact: [
        F('every', 'A cada (s)', { def: 30 }),
        F('first', 'Primeiro pacto em (s)', { placeholder: 'Opcional' }),
        F('duration', 'Duração (s)', { def: 10 }),
        F('hpBonusPercent', 'Vida extra ao transformar (%)', { def: 15 }),
        BANNER, SUB, DESC
    ]
};

const EFFECT_TYPES = new Set(['phase', 'pulse', 'crit_react']);

export const MECHANIC_META = META;
export const MECHANIC_FIELDS = FIELDS;
export function mechanicFields(type) { return FIELDS[type] || []; }
export function mechanicMeta(type) { return META[type] || { icon: '⚙️', label: type, group: 'Outras', hint: '' }; }
export function hasMechanicEffects(type) { return EFFECT_TYPES.has(type); }
export function mechanicLabel(type) {
    const m = mechanicMeta(type);
    return `${m.icon} ${m.label}`;
}
export function mechanicOptionsHtml(selected = '') {
    const keys = Object.keys(MECHANICS);
    const groups = new Map();
    for (const k of keys) {
        const m = mechanicMeta(k);
        if (!groups.has(m.group)) groups.set(m.group, []);
        groups.get(m.group).push(k);
    }
    return [...groups.entries()].map(([group, list]) =>
        `<optgroup label="${group}">${list.map(k =>
            `<option value="${k}"${k === selected ? ' selected' : ''}>${MECHANIC_META[k]?.icon || '⚙️'} ${MECHANIC_META[k]?.label || k}</option>`
        ).join('')}</optgroup>`
    ).join('');
}

const fieldKeys = (f) => (Array.isArray(f.keys) && f.keys.length ? f.keys : [f.key]);
const managedKey = (f, k) => fieldKeys(f).includes(k);

function displayValue(f, value) {
    if (f.t === 'chk') return !!value;
    if (f.t === 'sel') return value !== undefined && value !== null ? String(value) : String(f.def ?? '');
    if (f.t === 'json') {
        if (value === undefined || value === null) return '';
        try { return JSON.stringify(value, null, 2); } catch { return ''; }
    }
    if (f.t === 'list' || f.t === 'nums') return Array.isArray(value) ? value.join(', ') : (value == null ? '' : String(value));
    return value === undefined || value === null ? '' : String(value);
}

function readRawField(f, raw) {
    if (typeof f.read === 'function') return f.read(raw || {});
    return raw ? raw[f.key] : undefined;
}

function ensureCardMeta(card) {
    if (!card._present) card._present = new Set();
    if (!card._touched) card._touched = new Set();
    return card;
}

export function newMechanicCard(type) {
    if (!MECHANICS[type]) type = Object.keys(MECHANICS)[0] || 'phase';
    const card = ensureCardMeta({
        type,
        vals: {},
        extra: {},
        fx: [],
        plan: null,
        _present: new Set(),
        _touched: new Set(),
        _hadEffects: false
    });
    // O cartão novo já mostra os valores padrão do motor; colocar um valor no campo
    // marca o campo como editado, então o JSON gerado fica explícito e fácil de revisar.
    for (const f of mechanicFields(type)) card.vals[f.key] = displayValue(f, f.def);
    return card;
}

export function mechanicCardFromRaw(raw) {
    if (!raw || typeof raw !== 'object' || !raw.type) return null;
    const card = ensureCardMeta({
        type: raw.type,
        vals: {},
        extra: {},
        fx: [],
        plan: null,
        _present: new Set(Object.keys(raw)),
        _touched: new Set(),
        _hadEffects: Array.isArray(raw.effects)
    });
    const fields = mechanicFields(raw.type);
    for (const f of fields) card.vals[f.key] = displayValue(f, readRawField(f, raw));
    const managed = new Set(['type']);
    for (const f of fields) for (const k of fieldKeys(f)) managed.add(k);
    for (const [k, v] of Object.entries(raw)) {
        if (managed.has(k)) continue;
        if (k === 'effects' && hasMechanicEffects(raw.type)) continue;
        card.extra[k] = cloneJson(v);
    }
    if (hasMechanicEffects(raw.type)) {
        const { cards, plan } = fxCardsFromRaw(raw.effects);
        card.fx = cards;
        card.plan = plan.length ? plan : null;
    }
    return card;
}

// Converte o valor digitado no campo para o formato do motor. undefined = omitir a chave.
export function parseMechanicField(f, value, label) {
    const raw = value;
    const err = (msg) => { throw new Error(`${label}: ${msg}`); };
    if (f.t === 'chk') return raw ? true : undefined;
    if (raw == null) return undefined;
    if (f.t === 'sel') return String(raw) === '' ? undefined : String(raw);
    if (f.t === 'num') {
        if (String(raw).trim() === '') return undefined;
        const n = Number(raw);
        if (!Number.isFinite(n)) err(`"${f.label}" precisa ser um número.`);
        return n;
    }
    if (f.t === 'txt' || f.t === 'area') {
        const s = String(raw).trim();
        return s === '' ? undefined : s;
    }
    if (f.t === 'list') {
        const list = String(raw).split(',').map(x => x.trim()).filter(Boolean);
        return list.length ? list : undefined;
    }
    if (f.t === 'nums') {
        const parts = String(raw).split(',').map(x => x.trim()).filter(Boolean);
        if (!parts.length) return undefined;
        const nums = parts.map(x => {
            const n = Number(x);
            if (!Number.isFinite(n)) err(`"${f.label}" precisa ser uma lista de números separados por vírgula.`);
            return n;
        });
        return nums;
    }
    if (f.t === 'json') {
        const s = String(raw).trim();
        if (!s) return undefined;
        try { return JSON.parse(s); }
        catch { err(`"${f.label}" precisa ser um JSON válido.`); }
    }
    return raw;
}

export function mechanicCardToRaw(card, label = 'Mecânica') {
    ensureCardMeta(card);
    if (!card?.type) throw new Error(`${label}: escolha o tipo da mecânica.`);
    if (card._extraError) throw new Error(`${label}: campos avançados: ${card._extraError}`);
    const built = {};
    // Campos avançados (não editados pelo formulário) vêm primeiro.
    for (const [k, v] of Object.entries(card.extra || {})) {
        if (k === 'type') continue;
        built[k] = cloneJson(v);
    }
    for (const f of mechanicFields(card.type)) {
        const keys = fieldKeys(f);
        const present = keys.some(k => card._present?.has(k));
        const touched = keys.some(k => card._touched?.has(k));
        const rawVal = card.vals?.[f.key];
        const parsed = parseMechanicField(f, rawVal, label);
        // Campo que já não existia no original e não foi mexido: não inventa chave.
        const untouchedDefault = !present && !touched && (
            parsed === undefined ||
            (f.t === 'sel' && String(rawVal) === String(f.def ?? '')) ||
            (f.t === 'chk' && parsed === undefined)
        );
        if (untouchedDefault) continue;
        if (typeof f.write === 'function') f.write(built, parsed);
        else if (parsed === undefined) delete built[f.key];
        else built[f.key] = parsed;
    }
    if (hasMechanicEffects(card.type)) {
        const fx = fxCardsToRaw(card.fx || [], card.plan, label);
        if (fx.length) built.effects = fx;
        else if (card._hadEffects && !card._effectsTouched && !card.fx?.length && !card.plan) built.effects = [];
    }
    // Preserva a ordem original das chaves quando o cartão veio de um chefe existente.
    const out = { type: card.type };
    const original = card._present instanceof Set ? [...card._present] : [];
    for (const k of original) {
        if (k === 'type') continue;
        if (k in built) { out[k] = built[k]; delete built[k]; }
    }
    for (const [k, v] of Object.entries(built)) {
        if (k === 'type') continue;
        if (v !== undefined) out[k] = v;
    }
    return out;
}

export function describeMechanicCard(card, label = 'Mecânica') {
    try {
        const raw = mechanicCardToRaw(card, label);
        if (!MECHANICS[raw.type]) throw new Error(`tipo desconhecido "${raw.type}"`);
        const desc = describeMechanic(raw) || `${raw.type}`;
        const meta = mechanicMeta(raw.type);
        return { raw, desc, title: meta.label, icon: meta.icon };
    } catch (err) {
        return { raw: null, desc: '', error: err.message || String(err) };
    }
}

// Usado pela página para atualizar o preview de um campo sem re-renderizar o cartão inteiro.
export function setMechanicField(card, key, value, meta = {}) {
    ensureCardMeta(card);
    card.vals[key] = value;
    card._touched.add(key);
    if (meta.effectsTouched) card._effectsTouched = true;
}

export function newMechanicFx(type) {
    if (!FX[type]) type = 'vulnerable';
    const fx = newFx(type);
    fx._rawId = `n${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    return fx;
}

// ---------- cartões de habilidade (compartilham o catálogo de efeitos) ----------
const SKILL_MANAGED_KEYS = new Set([...SKILL_PARAMS.map(p => p.key), 'effects']);
const CARD_INTERNAL_KEYS = new Set(['_effectPlan', '_rawEffects']);

// Habilidade crua -> cartão da UI. Campos do motor que o formulário não conhece
// (cooldown, channel, critMult, missingHp...) ficam em `card.extra` e voltam iguais.
// Efeitos sem cartão dedicado (ex.: energylock, summon em modo buff) ficam no plano
// `_effectPlan`, preservando a ordem original.
export function skillCardFromBoss(raw) {
    const card = skillCardFromRaw({ ...(raw || {}), effects: [] }) || newSkillCard();
    const extra = {};
    for (const [k, v] of Object.entries(raw || {})) {
        if (!SKILL_MANAGED_KEYS.has(k)) extra[k] = cloneJson(v);
    }
    const rawEffects = Array.isArray(raw?.effects) ? raw.effects : [];
    const { cards, plan } = fxCardsFromRaw(rawEffects);
    if (plan.length) extra._effectPlan = plan;
    card.extra = extra;
    card.vals.effects = cards;
    return card;
}

// Cartão da UI -> habilidade crua. Usa o mesmo `fxCardsToRaw` das mecânicas para
// manter efeitos sem editor no lugar e mesclar campos extras dos efeitos.
export function skillCardToBoss(card, label = 'Habilidade') {
    if (card?._extraError) throw new Error(`${label}: campos avançados: ${card._extraError}`);
    const sk = skillCardToEngine(card, label);
    const extra = card?.extra || {};
    for (const [k, v] of Object.entries(extra)) {
        if (CARD_INTERNAL_KEYS.has(k) || v === undefined || v === null) continue;
        sk[k] = cloneJson(v);
    }
    const cards = Array.isArray(card?.vals?.effects) ? card.vals.effects : [];
    let effects = fxCardsToRaw(cards, extra._effectPlan, `${label}: efeitos`);
    if (Array.isArray(extra._rawEffects) && extra._rawEffects.length) {
        effects = [...effects, ...cloneJson(extra._rawEffects)];
    }
    sk.effects = effects;
    return sk;
}

export function skillCardInternalKeys() { return new Set(CARD_INTERNAL_KEYS); }
