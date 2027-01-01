// js/awaken.js — DESPERTAR (Treinador): regras puras sobre um recurso que muda a habilidade para sempre.
//
//   p.chars[id].awake = { "0": "sangria", "2": "quebra_aco" }   // slot da skill (índice) -> awakening id
//   p.chars[id].awakePrice = { "0": 1153, "2": 1183 }           // quanto você pagou ao despertar (para o reset)
//
// Regras:
//   • Só no nível MÁXIMO do personagem.
//   • Preço caro, pelo CUSTO DE ENERGIA da habilidade (800 a 2.000). Uma vez por habilidade.
//   • Dá para RESETAR: devolve metade e pode despertar de novo.
//   • Os despertares são ESPECÍFICOS:
//       • DANO | DRENO | CURA | REGENERAÇÃO | PURIFICAÇÃO | PROTEÇÃO | BUFF | DEBUFF | CONTROLE |
//         INVOCAÇÃO | ROUBO — CLASSE DETALHADA DA HABILIDADE (uma skill pode cair em mais de uma)
//       • TRANSFORMAÇÃO PARCIAL (ef.form) e TRANSFORMAÇÃO TOTAL (ef.into/intoData) — pools SEPARADOS
//       • HERÓI | MÁGICO | SELVAGEM | FOFO | LUTADOR | MECÂNICO — papel DO PERSONAGEM
//       • ÁGUA | FOGO | ELÉTRICO | PLANTA | VENTO | TERRA | TREVAS | LUZ | NEUTRO — elemento(s) DO PERSONAGEM
//   • Despertares de PAPEL e ELEMENTO também declaram `natures`: só aparecem em habilidades
//     da natureza em que o efeito faz sentido (dmg / heal / buff / debuff). Um despertar de
//     cura, por exemplo, nunca aparece num ataque — e vice-versa. Efeitos "ao usar" valem
//     para qualquer natureza; efeitos que só funcionam com golpe ficam em `natures: ['dmg']`.
//   • Alguns dos mais fortes exigem habilidade com CUSTO >= 40 de energia.
//
// Cada despertar vira um efeito EXTRA colado na habilidade (ou uma edição nela), passando pelo
// mesmo normalize do motor. Nada fica fora do motor.
import { RULES } from './balance.js';

const MAX_LV = Object.fromEntries(Object.values(RULES).map(r => [r.db, r.maxLv]));
const FOLD = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const rkOf = (r) => {
    const v = FOLD(r);
    if (v === 'comum' || v === 'normal') return 'normal';
    if (v === 'raro' || v === 'rare') return 'rare';
    if (v === 'epico' || v === 'epic') return 'epic';
    if (v === 'lendario' || v === 'legendary') return 'legendary';
    return v;
};
const roleOf = (r) => FOLD(r);
const elementOf = (t) => FOLD(t);
export const maxLevelFor = (entry) => MAX_LV[rkOf(entry?.r)] ?? 20;
export const isAwakenable = (entry) => !!entry && (entry.lv || 1) >= maxLevelFor(entry);

export const AWAKEN_PRICE_MIN = 800;
export const AWAKEN_PRICE_MAX = 2000;
export const AWAKEN_REFUND = 0.5;
export const priceForCost = (cost) => {
    const c = Math.max(0, Number(cost) || 10);
    return Math.min(AWAKEN_PRICE_MAX, Math.max(AWAKEN_PRICE_MIN, Math.round(800 + (c - 10) * (1200 / 68))));
};
export const awakePrice = (skillCost) => priceForCost(skillCost);
export const awakeRefundFor = (entry, slot) => {
    const base = Number(entry?.awakePrice?.[String(slot)]) || awakePrice(0);
    return Math.floor(base * AWAKEN_REFUND);
};

export const AWAKE_MAX = 3;
export const slotAwake = (entry, slot) => entry?.awake?.[String(slot)] || null;
export const awakeCount = (entry) => Object.keys(entry?.awake || {}).length;
export const AWAKENING = (id) => AWAKENINGS.find(a => a.id === id) || null;

const scaleDuration = (skill, factor, min = 1) => {
    for (const ef of skill.effects || []) {
        if (typeof ef.duration === 'number' && ef.duration > 0) {
            ef.duration = Math.max(min, Math.round(ef.duration * factor));
        }
    }
};
// Rebalanceamento: buffs/debuffs duram mais (base 8s, +4s a cada 25E acima de 10E).
// Atordoamento tem regra própria: base 3s, +2s a cada 30E, teto de 8s para não travar a luta.
const costOf = (skill) => Number(skill?.cost) || 10;
const dur = (skill, min = 8) => min + Math.max(0, Math.floor((costOf(skill) - 10) / 25)) * 4;
const durStun = (skill) => Math.min(8, 3 + Math.max(0, Math.floor((costOf(skill) - 10) / 30)) * 2);
// Despertares que mexem na barra inimiga: alguns aplicam Gelo no alvo (ESQ fixa e permanente)
// e os demais drenam metade do custo da habilidade (mín. 1, máx. 50).
const halfCostDrain = (skill) => Math.max(1, Math.min(50, Math.floor(costOf(skill) * 0.5)));
const frostbiteFx = (value = 10) => ({ type: 'frostbite', target: 'enemy', value });
// Duração escalada pelo custo, mas com teto (ex.: imortalidade de 3 a 6s).
const durCap = (skill, min, max) => Math.min(max, dur(skill, min));
// Efeitos curtos (intangibilidade) escalam com o custo: 3s em 10E, 4s em 40E, 5s em 70E.
const durIntangible = (skill) => Math.min(5, 3 + Math.max(0, Math.floor((costOf(skill) - 10) / 30)));

// NATUREZA DA HABILIDADE: o mesmo motor já separa dano de "só efeitos" em resolveSkill().
// O `type` do JSON/Criador é a fonte; se faltar, inferimos pelo que a habilidade faz.
export const SKILL_NATURES = ['dmg', 'heal', 'buff', 'debuff'];
export const skillNature = (s) => {
    const t = String(s?.type || '').toLowerCase();
    if (SKILL_NATURES.includes(t)) return t;
    if ((Number(s?.mult) || 0) > 0) return 'dmg';
    const fx = s?.effects || [];
    if (fx.some(e => e && /^(heal|heal_max|heal_scaled|heal_target_max|heal_team|regen)$/.test(String(e.type)))) return 'heal';
    if (fx.some(e => e && e.target === 'enemy')) return 'debuff';
    return 'buff';
};
const fitsNature = (a, nature) => !a.natures || a.natures.includes(nature);

// Vingança só faz sentido em habilidade que causa dano — o bônus é somado ao dano dos golpes.
export const isDamageSkill = (s) => skillNature(s) === 'dmg' && (Number(s?.mult) || 0) > 0;
const VENGEANCE_IDS = new Set(['heroi_vingador', 'lutador_vingador']);

// CLASSES DETALHADAS: uma habilidade pode pertencer a mais de uma (ex.: dreno + controle).
// É o que separa "cura" de "regeneração"/"purificação"/"proteção", e "debuff" de "controle",
// além de dar um pool exclusivo para cada tipo de transformação.
export const SKILL_CLASSES = ['dmg', 'drain', 'heal', 'regen', 'cleanse', 'protect', 'buff',
    'debuff', 'control', 'summon', 'steal', 'transform_partial', 'transform_total'];

// Rótulos únicos para o Treinador (vitrine por classe) e para o picker do Personalizar.
// `role`/`element` vêm por último porque são filtros do personagem, não da habilidade.
export const AWAKEN_SECTIONS = [
    { kind: 'universal', label: 'Universal', icon: '✦' },
    { kind: 'dmg', label: 'Dano', icon: '⚔️' },
    { kind: 'drain', label: 'Dreno', icon: '🩸' },
    { kind: 'heal', label: 'Cura', icon: '💚' },
    { kind: 'regen', label: 'Regeneração', icon: '🌱' },
    { kind: 'cleanse', label: 'Purificação', icon: '🧹' },
    { kind: 'protect', label: 'Proteção', icon: '🛡️' },
    { kind: 'buff', label: 'Buff', icon: '⬆️' },
    { kind: 'debuff', label: 'Debuff', icon: '⬇️' },
    { kind: 'control', label: 'Controle', icon: '❄️' },
    { kind: 'summon', label: 'Invocação', icon: '🤖' },
    { kind: 'steal', label: 'Roubo', icon: '🎭' },
    { kind: 'transform_partial', label: 'Transformação Parcial', icon: '🔶' },
    { kind: 'transform_total', label: 'Transformação Total', icon: '🔷' },
    { kind: 'role', label: 'Por Papel', icon: '🏅' },
    { kind: 'element', label: 'Por Elemento', icon: '🌈' }
];
export const AWAKEN_LABEL = (kind) => AWAKEN_SECTIONS.find(s => s.kind === kind)?.label || 'Outros';
const CLASS_OF_EFFECT = {
    heal: 'heal', heal_max: 'heal', heal_target_max: 'heal', heal_scaled: 'heal', heal_team: 'heal',
    regen: 'regen', cleanse: 'cleanse', dispel: 'cleanse',
    shield: 'protect', guard: 'protect', crit_resist: 'protect', counter: 'protect', bulwark: 'protect',
    protector: 'protect', protector_inverse: 'protect', intangible: 'protect', immortal: 'protect', revive: 'protect',
    drain: 'drain', lifesteal: 'drain', steal_energy: 'steal', swap_energy: 'steal',
    toxic: 'debuff', flames: 'debuff', wound: 'debuff', weak: 'debuff', frostbite: 'debuff', incuravel: 'debuff', blind: 'debuff', curse: 'debuff',
    vulnerable: 'debuff', nobuffs: 'debuff', bleed: 'debuff', invert_buffs: 'debuff',
    stun: 'control', controle: 'control', noswitch: 'control', repel: 'control', energylock: 'control',
    freeze_half: 'control', freeze_total: 'control', shock: 'control', limbo: 'control',
    summon: 'summon', invoke: 'summon', box: 'summon'
};
export const skillClasses = (s) => {
    const out = new Set();
    if (isDamageSkill(s)) out.add('dmg');
    if (s?.steal) out.add('steal');
    for (const e of s?.effects || []) {
        if (!e) continue;
        const cls = CLASS_OF_EFFECT[e.type];
        if (cls) out.add(cls);
        if (e.type === 'stat' || e.type === 'stat_pct') {
            if (Number(e.value) > 0 && e.target !== 'enemy') out.add('buff');
            else if (Number(e.value) < 0 || e.target === 'enemy') out.add('debuff');
        }
        if (e.type === 'damage' && e.target !== 'self') out.add('dmg');
        if (e.type === 'transform') {
            if (e.form) out.add('transform_partial');       // muda atributos/skills do próprio lutador
            if (e.into || e.intoData || e.intoMode) out.add('transform_total'); // vira outro personagem (fixo/front/choice)
        }
    }
    const nature = skillNature(s);
    if (nature === 'buff' || nature === 'debuff') out.add(nature);
    return out;
};

// destas classes só as "novas" precisam de pool próprio; dmg/heal/buff/debuff/steal
// continuam sendo filtrados pelo `kind` antigo (mantém compatibilidade com saves e testes).
const CLASS_KINDS = new Set(['drain', 'regen', 'cleanse', 'protect', 'control', 'summon',
    'transform_partial', 'transform_total']);

export const awakePool = (skill, char) => awakeCandidates(skill, char).filter(a => !a.minCost || (Number(skill.cost) || 0) >= a.minCost);
export const awakeCandidates = (skill, char) => {
    if (!skill) return [];
    const out = [];
    const nature = skillNature(skill);
    out.push(...AWAKENINGS.filter(a => a.kind === 'universal'));
    if (skill.steal) out.push(...AWAKENINGS.filter(a => a.kind === 'steal'));
    else out.push(...AWAKENINGS.filter(a => a.kind === nature));
    const role = roleOf(char?.role);
    if (role) out.push(...AWAKENINGS.filter(a => a.kind === 'role' && a.role === role && fitsNature(a, nature)));
    for (const t of char?.types || []) {
        const el = elementOf(t);
        out.push(...AWAKENINGS.filter(a => a.kind === 'element' && a.element === el && fitsNature(a, nature)));
    }
    const classes = skillClasses(skill);
    for (const kind of CLASS_KINDS) {
        if (classes.has(kind)) out.push(...AWAKENINGS.filter(a => a.kind === kind));
    }
    const seen = new Set();
    return out.filter(a => {
        if (seen.has(a.id)) return false;
        seen.add(a.id);
        return !a.when || a.when(skill, char);   // ex.: Vingança só em habilidade de dano
    });
};

// ---------- pool diverso e criativo: sem efeitos repetidos no mesmo grupo e sem repetição entre grupos que coexistem no pool ----------
// Helper compacto para os despertares adicionais: mantém id/kind/nome/ícone/descrição/
// e peso do "Auto" (fit) juntos, sem repetir a sintaxe longa dos originais.
const AW = (id, kind, name, icon, desc, fit, apply, extra = {}) =>
    ({ id, kind, name, icon, desc, fit, ...extra, apply });
// Modificadores aplicados às skills da criatura DEPOIS que attachForms() resolve o "into".
const formBonus = (skill, bonus) => {
    for (const e of skill.effects || []) {
        if (e?.type === 'transform' && (e.into || e.intoData || e.intoMode))
            e.formSkillBonus = { ...(e.formSkillBonus || {}), ...bonus };
    }
};

    // ===== CATEGORIAS DETALHADAS: DRENO / REGENERAÇÃO / PURIFICAÇÃO / PROTEÇÃO / CONTROLE / INVOCAÇÃO =====
const CLASS_EXTRAS = [
    // --- DRENO (vida ou energia sugada do alvo) ---
    AW('dreno_vampirico', 'drain', 'Sanguessuga', '🩸', 'Drena 6 de vida e rouba 30% do dano causado.', 62,
        s => { s.effects = [...(s.effects || []), { type: 'drain', target: 'enemy', value: 6, percent: 30 }, { type: 'lifesteal', percent: 30, floor1: true }]; }),
    AW('dreno_inverso', 'drain', 'Dreno Reverso', '🌀', 'Drena 30% do ATK do alvo e converte parte em cura.', 58,
        s => { s.effects = [...(s.effects || []), { type: 'drain', target: 'enemy', atkPercent: 40, percent: 60 }, { type: 'heal_max', target: 'self', value: 12 }]; }),
    AW('dreno_seiva', 'drain', 'Seiva Roubada', '🌿', 'Drena 12 de vida, enfraquece o alvo (-8 ATK) e cura você.', 56,
        s => { s.effects = [...(s.effects || []), { type: 'drain', target: 'enemy', value: 12, percent: 40 }, { type: 'weak', target: 'enemy', value: 8, duration: dur(s) }]; }),
    AW('dreno_fome', 'drain', 'Fome Insaciável', '👄', 'Rouba 50% do dano causado em vida (exige custo ≥ 40E).', 68,
        s => { s.effects = [...(s.effects || []), { type: 'lifesteal', percent: 50, floor1: true }]; }, { minCost: 40 }),

    // --- REGENERAÇÃO (cura contínua, distinta de cura direta) ---
    AW('regen_primavera', 'regen', 'Primavera', '🌱', 'Regenera 3 HP por segundo na equipe por 8s+ (conforme o custo).', 80,
        s => { s.effects = [...(s.effects || []), { type: 'regen', target: 'self', value: 3, every: 1, duration: dur(s) }]; }),
    AW('regen_vinculo', 'regen', 'Vínculo Vital', '💞', 'Regenera 2 HP/s e cura 10 HP de cada aliado agora.', 78,
        s => { s.effects = [...(s.effects || []), { type: 'regen', target: 'self', value: 2, every: 1, duration: dur(s) }, { type: 'heal_team', target: 'self', value: 10 }]; }),
    AW('regen_marea', 'regen', 'Maré Vital', '🌊', 'Regeneração mais forte (4 HP/s) com duração limitada a 8s.', 80,
        s => { s.effects = [...(s.effects || []), { type: 'regen', target: 'self', value: 4, every: 1, duration: durCap(s, 4, 8) }]; }),
    AW('regen_fervura', 'regen', 'Fervor Regenerativo', '⚡', 'Regenera 2 HP/s e dá Pressa à equipe por 8s+ (conforme o custo).', 80,
        s => { s.effects = [...(s.effects || []), { type: 'regen', target: 'self', value: 2, every: 1, duration: dur(s) }, { type: 'haste', target: 'self', duration: dur(s, 3) }]; }),

    // --- PURIFICAÇÃO (limpar veneno/debuffs e buffs inimigos) ---
    AW('cleanse_total', 'cleanse', 'Purga Total', '🌿', 'Remove todos os debuffs do time e cura 14 HP em si.', 78,
        s => { s.effects = [...(s.effects || []), { type: 'cleanse', target: 'self' }, { type: 'heal', target: 'self', value: 14 }]; }),
    AW('cleanse_dispel', 'cleanse', 'Purga Ofensiva', '🧹', 'Dissipa os buffs do inimigo, limpa os debuffs do time e devolve 12 de energia.', 64,
        s => { s.effects = [...(s.effects || []), { type: 'dispel', target: 'enemy' }, { type: 'cleanse', target: 'self' }, { type: 'energy', target: 'self', value: 12 }]; }),
    AW('cleanse_barreira', 'cleanse', 'Purificação Blindada', '🛡️', 'Limpa os debuffs do time e ganha um escudo para todos.', 62,
        s => { s.effects = [...(s.effects || []), { type: 'cleanse', target: 'self' }, { type: 'shield', target: 'self', duration: dur(s) }]; }),
    AW('cleanse_energia', 'cleanse', 'Purga Luminosa', '✨', 'Limpa os debuffs do time e devolve 16 de energia.', 60,
        s => { s.effects = [...(s.effects || []), { type: 'cleanse', target: 'self' }, { type: 'energy', target: 'self', value: 16 }]; }),

    // --- PROTEÇÃO (escudo, guarda, muralha, intangibilidade, renascimento) ---
    AW('protect_egide', 'protect', 'Égide', '🔰', 'Ganha Guarda (metade do dano) e um escudo.', 82,
        s => { s.effects = [...(s.effects || []), { type: 'guard', target: 'self', duration: dur(s) }, { type: 'shield', target: 'self', duration: dur(s) }]; }),
    AW('protect_muralha', 'protect', 'Muralha Viva', '🧱', 'Cada golpe recebido reduz o dano e recupera 2 HP.', 66,
        s => { s.effects = [...(s.effects || []), { type: 'bulwark', target: 'self', duration: dur(s), reducePerHit: 10, maxStacks: 5, maxReduce: 60, healPerHit: 2 }]; }),
    AW('protect_pacto', 'protect', 'Pacto de Proteção', '🤝', 'Parte do dano do time vem para você, com redução, e a equipe regenera 1 HP/s.', 62,
        s => { s.effects = [...(s.effects || []), { type: 'protector', target: 'self', duration: dur(s), share: 0.5, reduce: 0.3 }, { type: 'regen', target: 'self', value: 1, every: 1, duration: dur(s) }]; }),
    AW('protect_fantasma', 'protect', 'Manto Etéreo', '👻', 'O time fica Intangível por 3s a 5s (conforme o custo) e marca Renascimento de 10% (exige custo ≥ 40E).', 46,
        s => { s.effects = [...(s.effects || []), { type: 'intangible', target: 'self', duration: durIntangible(s) }, { type: 'revive', target: 'self', value: 10 }]; }, { minCost: 40 }),

    // --- CONTROLE (atordoar, prender, empurrar, travar energia) ---
    AW('control_gelo', 'control', 'Gelo Profundo', '❄️', 'Atordoa o alvo e trava a regeneração de energia dele.', 88,
        s => { s.effects = [...(s.effects || []), { type: 'stun', target: 'enemy', duration: durStun(s) }, { type: 'energylock', target: 'enemy', duration: dur(s, 3) }]; }),
    AW('control_hemorragia', 'control', 'Hemorragia', '🩸', 'Causa Sangramento forte e impede a troca por 8s+.', 84,
        s => { s.effects = [...(s.effects || []), { type: 'bleed', target: 'enemy', value: 3, atkPercent: 15, duration: dur(s), every: 1, selfPct: 20 }, { type: 'noswitch', target: 'enemy', duration: dur(s) }]; }),
    AW('control_terra', 'control', 'Aprisionamento', '⛰️', 'Empurra o inimigo da frente e o impede de trocar por 8s.', 84,
        s => { s.effects = [...(s.effects || []), { type: 'repel', target: 'enemy' }, { type: 'noswitch', target: 'enemy', duration: dur(s) }]; }),
    AW('control_mana', 'control', 'Colapso Mágico', '🔇', 'Trava a regeneração de energia e bloqueia buffs do alvo por 8s+.', 86,
        s => { s.effects = [...(s.effects || []), { type: 'energylock', target: 'enemy', duration: dur(s, 3) }, { type: 'nobuffs', target: 'enemy', duration: dur(s) }]; }),

    // --- INVOCAÇÃO (bonecos e caixas) ---
    AW('summon_ecos', 'summon', 'Ecos de Batalha', '🔁', 'Invoca um eco que ataca junto 3 vezes.', 62,
        s => { s.effects = [...(s.effects || []), { type: 'summon', target: 'self', name: 'Eco', icon: '🔁', mode: 'assist', atkPercent: 40, attacks: 3, duration: 12 }]; }),
    AW('summon_guarda', 'summon', 'Guarda Sombrio', '🛡️', 'Invoca um guardião que compartilha o dano recebido.', 64,
        s => { s.effects = [...(s.effects || []), { type: 'summon', target: 'self', name: 'Guardião', icon: '🛡️', mode: 'shared', hp: 30, redirect: 0.4, share: 0.5, duration: 12 }]; }),
    AW('summon_drones', 'summon', 'Enxame de Drones', '🤖', 'Invoca drones que disparam contra o inimigo 4 vezes.', 60,
        s => { s.effects = [...(s.effects || []), { type: 'summon', target: 'self', name: 'Drone', icon: '🤖', mode: 'volley', atkPercent: 30, every: 3, attacks: 4, duration: 12 }]; }),
    AW('summon_arauto', 'summon', 'Arauto da Cura', '💚', 'Invoca um arauto que cura 8% da vida máxima do time a cada 4s por 12s.', 58,
        s => { s.effects = [...(s.effects || []), { type: 'invoke', target: 'self', name: 'Arauto', icon: '💚', hp: 50, atkPercent: 80, duration: 12, every: 4, skillsMode: 'custom', support: true, criteria: { support: true }, skills: [{ name: 'Bênção do Arauto', cost: 0, type: 'heal', mult: 0, hits: 1, effects: [{ type: 'heal_scaled', target: 'self', base: 'target', percent: 8, team: true }] }] }]; })
];

// ===== TRANSFORMAÇÃO PARCIAL: mexe na forma (skills/estatísticas) ou na entrada nela =====
const PARTIAL_EXTRAS = [
    AW('partial_pulso', 'transform_partial', 'Eco da Forma', '🌊', 'Enquanto a forma durar, causa dano em área a cada 2s.', 70,
        s => { for (const e of s.effects || []) if (e?.type === 'transform' && e.form) { e.tickEveryMs = 2000; e.tickEffects = [{ type: 'damage', target: 'enemy', atkPercent: 8, aoe: true, source: '🌊 eco da forma' }]; } }),
    AW('partial_escudo', 'transform_partial', 'Pele em Mutação', '🛡️', 'Ao entrar na forma, ganha escudo e +15% de ATK por 8s+ (conforme o custo).', 66,
        s => { s.effects = [...(s.effects || []), { type: 'shield', target: 'self', duration: dur(s) }, { type: 'stat_pct', stat: 'atk', value: 15, target: 'self', duration: dur(s) }]; }),
    AW('partial_furia', 'transform_partial', 'Ímpeto da Forma', '💥', 'Ao entrar na forma, ganha +8 ATK e +10% de crítico.', 68,
        s => { s.effects = [...(s.effects || []), { type: 'stat', stat: 'atk', value: 8, target: 'self', duration: dur(s) }, { type: 'stat', stat: 'crit', value: 10, target: 'self', duration: dur(s) }]; }),
    AW('partial_vinculo', 'transform_partial', 'Forma Simbiótica', '🌱', 'Na forma, regenera 3 HP/s e compartilha 30% do dano do time.', 80,
        s => { s.effects = [...(s.effects || []), { type: 'regen', target: 'self', value: 3, every: 1, duration: dur(s) }, { type: 'protector', target: 'self', duration: dur(s), share: 0.3, reduce: 0.2 }]; })
];

// ===== TRANSFORMAÇÃO TOTAL: mexe na criatura em que você se torna =====
const TOTAL_EXTRAS = [
    AW('total_duracao', 'transform_total', 'Forma Consumada', '🌠', 'A transformação total dura +60% de tempo.', 82,
        s => { for (const e of s.effects || []) if (e?.type === 'transform' && (e.into || e.intoData || e.intoMode)) e.duration = Math.round((Number(e.duration) || 10) * 1.6); }),
    AW('total_nucleo', 'transform_total', 'Núcleo Desperto', '🔋', 'Ao virar a criatura, ganha 30 de energia.', 52,
        s => { s.effects = [...(s.effects || []), { type: 'energy', target: 'self', value: 30 }]; }),
    AW('total_casca', 'transform_total', 'Casca Primordial', '🛡️', 'Ao virar a criatura, ganha Guarda e escudo.', 82,
        s => { s.effects = [...(s.effects || []), { type: 'guard', target: 'self', duration: dur(s) }, { type: 'shield', target: 'self', duration: dur(s) }]; }),
    AW('total_garras', 'transform_total', 'Garras da Forma', '🦾', 'Todas as habilidades da criatura ganham +0,20 de multiplicador.', 58,
        s => formBonus(s, { mult: 0.2 })),
    AW('total_sede', 'transform_total', 'Sede da Forma', '🩸', 'As habilidades da criatura roubam 35% do dano causado.', 78,
        s => formBonus(s, { lifesteal: 35 })),
    AW('total_pulso', 'transform_total', 'Pulso da Forma', '💫', 'Enquanto durar, a criatura causa dano em área a cada 2s.', 76,
        s => { for (const e of s.effects || []) if (e?.type === 'transform' && (e.into || e.intoData || e.intoMode)) { e.tickEveryMs = 2000; e.tickEffects = [{ type: 'damage', target: 'enemy', atkPercent: 10, aoe: true, source: '💫 pulso da forma' }]; } }),
    AW('total_renascer', 'transform_total', 'Renascimento Total', '🕊️', 'Ao virar a criatura, cura 15% da vida máxima e marca Renascimento de 12%.', 46,
        s => { s.effects = [...(s.effects || []), { type: 'heal_max', target: 'self', value: 15 }, { type: 'revive', target: 'self', value: 12 }]; }),
    AW('total_sobrecarga', 'transform_total', 'Sobrecarga da Forma', '⚡', 'Ao virar a criatura, a equipe ganha Pressa e -15% de custo.', 64,
        s => { s.effects = [...(s.effects || []), { type: 'haste', target: 'self', duration: dur(s) }, { type: 'efficiency', target: 'self', value: 15, duration: dur(s) }]; })
];


// ===== EXPANSÃO DE PAPEL (+4 cada) =====
const ROLE_EXTRAS = [
// Herói
AW('heroi_guardiao', 'role', 'Guardião Inabalável', '🛡️', 'Invoca um guardião que compartilha o dano do time.', 74,
    s => { s.effects = [...(s.effects || []), { type: 'summon', target: 'self', name: 'Guardião', icon: '🛡️', mode: 'shared', hp: 30, redirect: 0.5, share: 0.5, duration: 12 }]; }, { natures: ['buff', 'heal'], role: 'heroi' }),
AW('heroi_escudo_luz', 'role', 'Escudo da Aurora', '🌟', 'Cura 12 HP de cada aliado e ganha um escudo.', 82,
    s => { s.effects = [...(s.effects || []), { type: 'heal_team', target: 'self', value: 12 }, { type: 'shield', target: 'self', duration: dur(s) }]; }, { natures: ['heal', 'buff'], role: 'heroi' }),
AW('heroi_represalia', 'role', 'Represália Heroica', '⚔️', 'Entra em contra-ataque e deixa o alvo Vulnerável.', 70,
    s => { s.effects = [...(s.effects || []), { type: 'counter', target: 'self', duration: dur(s), value: 12, reflectAtk: 0.5 }, { type: 'vulnerable', target: 'enemy', duration: dur(s) }]; }, { natures: ['dmg', 'debuff'], role: 'heroi' }),
AW('heroi_resgate', 'role', 'Último Resgate', '🕊️', 'Cura 15% da vida máxima e ganha Guarda (metade do dano) por 8s+.', 72,
    s => { s.effects = [...(s.effects || []), { type: 'heal_max', target: 'self', value: 15 }, { type: 'guard', target: 'self', duration: dur(s) }]; }, { natures: ['heal', 'buff'], role: 'heroi' }),

// Mágico
AW('magico_silencio', 'role', 'Silêncio Arcano', '🔇', 'Amaldiçoa o alvo (energia rende 50% menos) e bloqueia seus buffs por 8s+.', 74,
    s => { s.effects = [...(s.effects || []), { type: 'curse', target: 'enemy', duration: dur(s) }, { type: 'nobuffs', target: 'enemy', duration: dur(s) }]; }, { natures: ['dmg', 'debuff'], role: 'magico' }),
AW('magico_transmutar', 'role', 'Transmutação', '⚗️', 'Dissipa os buffs do inimigo e ganha um escudo.', 70,
    s => { s.effects = [...(s.effects || []), { type: 'dispel', target: 'enemy' }, { type: 'shield', target: 'self', duration: dur(s) }]; }, { natures: ['buff', 'debuff'], role: 'magico' }),
AW('magico_asteroide', 'role', 'Asteroide Arcano', '☄️', 'Estrondo em ?rea: 60% do ATK em todos e 12% de Ferida.', 66,
    s => { s.effects = [...(s.effects || []), { type: 'damage', target: 'enemy', atkPercent: 60, aoe: true, source: '☄️ asteroide' }, { type: 'wound', target: 'enemy', percent: 12 }]; }, { natures: ['dmg'], role: 'magico' }),
AW('magico_augurio', 'role', 'Augúrio', '🔮', 'Regenera 2 HP/s e dá Foco à equipe por mais tempo.', 84,
    s => { s.effects = [...(s.effects || []), { type: 'regen', target: 'self', value: 2, every: 1, duration: dur(s) }, { type: 'focus', target: 'self', duration: dur(s) }]; }, { natures: ['heal', 'buff'], role: 'magico' }),

// Selvagem
AW('selvagem_instinto', 'role', 'Instinto Aguçado', '🐆', 'Ganha +15% de crítico e Pressa por 8s+ (conforme o custo).', 78,
    s => { s.effects = [...(s.effects || []), { type: 'stat', stat: 'crit', value: 15, target: 'self', duration: dur(s) }, { type: 'haste', target: 'self', duration: dur(s, 3) }]; }, { natures: ['dmg', 'buff'], role: 'selvagem' }),
AW('selvagem_presas', 'role', 'Presas Cruéis', '🦷', 'Rouba 45% do dano e causa Sangramento no alvo.', 76,
    s => { s.effects = [...(s.effects || []), { type: 'lifesteal', percent: 45, floor1: true }, { type: 'bleed', target: 'enemy', value: 2, atkPercent: 10, duration: dur(s), every: 1, selfPct: 15 }]; }, { natures: ['dmg'], role: 'selvagem' }),
AW('selvagem_camuflagem', 'role', 'Camuflagem', '🍃', 'O time ganha +20% de esquiva e limpa os debuffs de todos.', 68,
    s => { s.effects = [...(s.effects || []), { type: 'stat', stat: 'eva', value: 20, target: 'self', duration: dur(s) }, { type: 'cleanse', target: 'self' }]; }, { natures: ['buff', 'heal'], role: 'selvagem' }),
AW('selvagem_rugido', 'role', 'Rugido Aterrorizante', '😱', 'Atordoa o alvo e reduz o ATK dele em 8.', 70,
    s => { s.effects = [...(s.effects || []), { type: 'stun', target: 'enemy', duration: durStun(s) }, { type: 'weak', target: 'enemy', value: 8, duration: dur(s) }]; }, { natures: ['debuff'], role: 'selvagem' }),

// Fofo
AW('fofo_cantiga', 'role', 'Cantiga de Ninar', '🎵', 'A equipe ganha Pressa e as habilidades custam 15% a menos por 8s+.', 78,
    s => { s.effects = [...(s.effects || []), { type: 'haste', target: 'self', duration: dur(s) }, { type: 'efficiency', target: 'self', value: 15, duration: dur(s) }]; }, { natures: ['buff'], role: 'fofo' }),
AW('fofo_colhe', 'role', 'Colhe Folclórica', '🍬', 'Golpe de 40% do ATK que atordoa e enfraquece o alvo (-6 ATK) — o dano vem do controle.', 84,
    s => { s.effects = [...(s.effects || []), { type: 'damage', target: 'enemy', atkPercent: 40, source: '🍬 colhe' }, { type: 'stun', target: 'enemy', duration: durStun(s) }, { type: 'weak', target: 'enemy', value: 6, duration: dur(s) }]; }, { natures: ['dmg', 'debuff'], role: 'fofo' }),
AW('fofo_abraco', 'role', 'Abraço Quentinho', '🤗', 'Cura 10% da vida máxima de cada aliado e ganha Guarda (metade do dano) por 8s+.', 82,
    s => { s.effects = [...(s.effects || []), { type: 'heal_target_max', target: 'self', value: 10, team: true }, { type: 'guard', target: 'self', duration: dur(s) }]; }, { natures: ['heal', 'buff'], role: 'fofo' }),
AW('fofo_brilho', 'role', 'Brilho Encantador', '💫', 'Ganha +14% de crítico por 8s+ e devolve 12 de energia.', 70,
    s => { s.effects = [...(s.effects || []), { type: 'stat', stat: 'crit', value: 14, target: 'self', duration: dur(s) }, { type: 'energy', target: 'self', value: 12 }]; }, { natures: ['buff'], role: 'fofo' }),

// Lutador
AW('lutador_combo', 'role', 'Combo de Lutador', '🥊', 'Sobe +0,15 o multiplicador e dá +8% de crítico.', 58,
    s => { s.mult = Math.round(((Number(s.mult) || 0) + 0.15) * 100) / 100; s.effects = [...(s.effects || []), { type: 'stat', stat: 'crit', value: 8, target: 'self', duration: dur(s) }]; }, { natures: ['dmg'], role: 'lutador' }),
AW('lutador_ferro', 'role', 'Pele de Aço', '🛡️', 'Ganha 75% de resistência a crítico e Muralha com reparo por 8s+.', 76,
    s => { s.effects = [...(s.effects || []), { type: 'crit_resist', target: 'self', value: 75, duration: dur(s) }, { type: 'bulwark', target: 'self', duration: dur(s), reducePerHit: 8, maxStacks: 5, maxReduce: 50, healPerHit: 2 }]; }, { natures: ['buff', 'heal'], role: 'lutador' }),
AW('lutador_arremesso', 'role', 'Arremesso', '🌪️', 'Empurra e atordoa o inimigo e causa 12% de Ferida.', 82,
    s => { s.effects = [...(s.effects || []), { type: 'repel', target: 'enemy' }, { type: 'stun', target: 'enemy', duration: durStun(s) }, { type: 'wound', target: 'enemy', percent: 12 }]; }, { natures: ['dmg', 'debuff'], role: 'lutador' }),
AW('lutador_guarde', 'role', 'Guarda-Costas', '🤝', 'Cura 18 HP e compartilha 40% do dano do time.', 82,
    s => { s.effects = [...(s.effects || []), { type: 'heal', target: 'self', value: 18 }, { type: 'protector', target: 'self', duration: dur(s), share: 0.4, reduce: 0.25 }]; }, { natures: ['heal', 'buff'], role: 'lutador' }),

// Mecânico
AW('mecanico_maquina', 'role', 'Máquina de Guerra', '🤖', 'Invoca uma sentinela que revida quando você é atingido e ganha +8 de ATK.', 72,
    s => { s.effects = [...(s.effects || []), { type: 'summon', target: 'self', name: 'Sentinela', icon: '🛰️', mode: 'retaliate', atkPercent: 45, attacks: 3, duration: 12 }, { type: 'stat', stat: 'atk', value: 8, target: 'self', duration: dur(s) }]; }, { natures: ['dmg', 'buff'], role: 'mecanico' }),
AW('mecanico_reator', 'role', 'Reator Ativo', '⚛️', 'Devolve 18 de energia e reduz o custo das skills em 10%.', 48,
    s => { s.effects = [...(s.effects || []), { type: 'energy', target: 'self', value: 18 }, { type: 'efficiency', target: 'self', value: 10, duration: dur(s) }]; }, { natures: ['buff'], role: 'mecanico' }),
AW('mecanico_antidoto', 'role', 'Antídoto Nuclear', '🧪', 'Limpa os debuffs do time e ganha 50% de resistência a crítico por 8s+ (conforme o custo).', 78,
    s => { s.effects = [...(s.effects || []), { type: 'cleanse', target: 'self' }, { type: 'crit_resist', target: 'self', value: 50, duration: dur(s) }]; }, { natures: ['buff'], role: 'mecanico' }),
AW('mecanico_virus', 'role', 'Vírus Lógico', '🦠', 'Veneno persistente: 15% do ATK, toxina forte e energia travada.', 72,
    s => { s.effects = [...(s.effects || []), { type: 'toxic', target: 'enemy', value: 4, duration: dur(s) }, { type: 'energylock', target: 'enemy', duration: dur(s, 3) }, { type: 'damage', target: 'enemy', atkPercent: 40, source: '🦠 vírus' }]; }, { natures: ['dmg', 'debuff'], role: 'mecanico' })
];

// ===== EXPANSÃO DE ELEMENTO (+4 cada) =====
const ELEMENT_EXTRAS = [
// Água
AW('agua_redemoinho', 'element', 'Redemoinho', '🌊', 'Golpe de 40% do ATK que rasga a mira: -15 de esquiva.', 76,
    s => { s.effects = [...(s.effects || []), { type: 'damage', target: 'enemy', atkPercent: 40, source: '🌊 redemoinho' }, { type: 'stat', stat: 'eva', value: -15, target: 'enemy', duration: dur(s) }]; }, { natures: ['dmg'], element: 'agua' }),
AW('agua_presenca', 'element', 'Presença Gélida', '💧', 'Aplica Gelo no alvo (-10 de ESQ permanente, acumula até 50%) e reduz sua esquiva em 15 por 8s+.', 78,
    s => { s.effects = [...(s.effects || []), frostbiteFx(), { type: 'stat', stat: 'eva', value: -15, target: 'enemy', duration: dur(s) }]; }, { natures: ['debuff'], element: 'agua' }),
AW('agua_iceberg', 'element', 'Iceberg', '🧊', 'Aplica Gelo no alvo (-10 de ESQ permanente, acumula até 50%); com custo ≥ 50E, também atordoa.', 84,
    s => {
        s.effects = [...(s.effects || []), frostbiteFx()];
        // Custo baixo (ex.: 20E) não pode atordoar: a recarga curta deixaria o alvo preso quase o tempo todo.
        if (costOf(s) >= 50) s.effects.push({ type: 'stun', target: 'enemy', duration: durStun(s) });
    }, { natures: ['debuff', 'dmg'], element: 'agua' }),
AW('agua_correnteza', 'element', 'Correnteza', '🌬️', 'Dá Pressa à equipe e devolve 14 de energia.', 70,
    s => { s.effects = [...(s.effects || []), { type: 'haste', target: 'self', duration: dur(s) }, { type: 'energy', target: 'self', value: 14 }]; }, { natures: ['buff'], element: 'agua' }),

// Fogo
AW('fogo_incendio', 'element', 'Incêndio', '🔥', 'Incendeia o alvo com Chamas fortes e o deixa Vulnerável.', 78,
    s => { s.effects = [...(s.effects || []), { type: 'flames', target: 'enemy', value: 3, duration: dur(s), every: 1 }, { type: 'vulnerable', target: 'enemy', duration: dur(s) }]; }, { natures: ['dmg', 'debuff'], element: 'fogo' }),
AW('fogo_brasa', 'element', 'Brasa Viva', '🕯️', 'Cura 16 HP e ganha +8 de ATK por 8s+ (conforme o custo).', 72,
    s => { s.effects = [...(s.effects || []), { type: 'heal', target: 'self', value: 16 }, { type: 'stat', stat: 'atk', value: 8, target: 'self', duration: dur(s) }]; }, { natures: ['heal', 'buff'], element: 'fogo' }),
AW('fogo_meteoro', 'element', 'Meteoro', '☄️', 'Chuva de 35% do ATK em área que incendeia e impede cura.', 66,
    s => { s.effects = [...(s.effects || []), { type: 'damage', target: 'enemy', atkPercent: 60, aoe: true, source: '☄️ meteoro' }, { type: 'flames', target: 'enemy', value: 2, duration: dur(s), every: 1 }]; }, { natures: ['dmg'], element: 'fogo' }),
AW('fogo_fornalha', 'element', 'Fornalha', '🔥', 'Incendeia o alvo com Chamas fortes e bloqueia seus buffs por 8s+.', 72,
    s => { s.effects = [...(s.effects || []), { type: 'flames', target: 'enemy', value: 3, duration: dur(s), every: 1 }, { type: 'nobuffs', target: 'enemy', duration: dur(s) }]; }, { natures: ['dmg', 'debuff'], element: 'fogo' }),

// Elétrico
AW('eletrico_relampago', 'element', 'Relâmpago', '⚡', 'Causa 40% do ATK e aplica Choque leve no alvo.', 66,
    s => { s.effects = [...(s.effects || []), { type: 'damage', target: 'enemy', atkPercent: 40, source: '⚡ relâmpago' }, { type: 'shock', target: 'enemy', duration: dur(s), every: 2, lock: 1, damage: 1 }]; }, { natures: ['dmg'], element: 'eletrico' }),
AW('eletrico_bateria', 'element', 'Bateria Infinita', '🔋', 'Devolve 16 de energia e reduz o custo das skills em 15%.', 48,
    s => { s.effects = [...(s.effects || []), { type: 'energy', target: 'self', value: 16 }, { type: 'efficiency', target: 'self', value: 15, duration: dur(s) }]; }, { natures: ['buff'], element: 'eletrico' }),
AW('eletrico_curto', 'element', 'Curto Total', '🌑', 'Drena metade do custo da habilidade (até 50) de energia do alvo e trava a regeneração dele (exige custo ≥ 20E).', 74,
    s => { s.effects = [...(s.effects || []), { type: 'freeze_half', target: 'enemy', value: halfCostDrain(s) }, { type: 'energylock', target: 'enemy', duration: dur(s, 3) }]; }, { natures: ['dmg', 'debuff'], element: 'eletrico', minCost: 20 }),
AW('eletrico_aurora', 'element', 'Aurora Elétrica', '🌩️', 'Ganha +15% de crítico por 8s+ e devolve 12 de energia.', 66,
    s => { s.effects = [...(s.effects || []), { type: 'stat_pct', stat: 'crit', value: 15, target: 'self', duration: dur(s) }, { type: 'energy', target: 'self', value: 12 }]; }, { natures: ['buff'], element: 'eletrico' }),

// Planta
AW('planta_raiz', 'element', 'Raiz Profunda', '🌿', 'Prende o alvo por mais tempo, envenena e reduz a esquiva dele.', 86,
    s => { s.effects = [...(s.effects || []), { type: 'noswitch', target: 'enemy', duration: dur(s) }, { type: 'toxic', target: 'enemy', value: 3, duration: dur(s) }, { type: 'stat', stat: 'eva', value: -15, target: 'enemy', duration: dur(s) }]; }, { natures: ['dmg', 'debuff'], element: 'planta' }),
AW('planta_brotar', 'element', 'Brotar', '🌱', 'Cura 12% da vida máxima do time e regenera 2 HP/s.', 86,
    s => { s.effects = [...(s.effects || []), { type: 'heal_target_max', target: 'self', value: 12, team: true }, { type: 'regen', target: 'self', value: 2, every: 1, duration: dur(s) }]; }, { natures: ['heal'], element: 'planta' }),
AW('planta_carnivora', 'element', 'Planta Carnívora', '🪴', 'Drena 45% do ATK e rouba 25% do dano em vida.', 64,
    s => { s.effects = [...(s.effects || []), { type: 'drain', target: 'enemy', atkPercent: 40, percent: 50 }, { type: 'lifesteal', percent: 25, floor1: true }]; }, { natures: ['dmg'], element: 'planta' }),
AW('planta_bosque', 'element', 'Coração do Bosque', '🌳', 'Ganha Muralha que reduz o dano, cura e revida 20% do dano recebido por 8s+.', 76,
    s => { s.effects = [...(s.effects || []), { type: 'bulwark', target: 'self', duration: dur(s), reducePerHit: 8, maxStacks: 5, maxReduce: 50, healPerHit: 2, reflect: 0.2 }]; }, { natures: ['buff', 'heal'], element: 'planta' }),

// Vento
AW('vento_ciclone', 'element', 'Ciclone', '🌪️', 'Causa 24% do ATK em área e empurra o inimigo.', 70,
    s => { s.effects = [...(s.effects || []), { type: 'damage', target: 'enemy', atkPercent: 60, aoe: true, source: '🌪️ ciclone' }, { type: 'repel', target: 'enemy' }]; }, { natures: ['dmg', 'debuff'], element: 'vento' }),
AW('vento_sopro', 'element', 'Sopro Suave', '🍃', 'Cura 12 HP do time e ganha +20% de esquiva.', 72,
    s => { s.effects = [...(s.effects || []), { type: 'heal_team', target: 'self', value: 12 }, { type: 'stat', stat: 'eva', value: 20, target: 'self', duration: dur(s) }]; }, { natures: ['heal', 'buff'], element: 'vento' }),
AW('vento_lamina', 'element', 'Lâmina de Vento', '🗡️', 'Sobe +0,15 o multiplicador e ganha +15% de esquiva (corte ágil).', 74,
    s => { s.mult = Math.round(((Number(s.mult) || 0) + 0.15) * 100) / 100; s.effects = [...(s.effects || []), { type: 'stat', stat: 'eva', value: 15, target: 'self', duration: dur(s) }]; }, { natures: ['dmg'], element: 'vento' }),
AW('vento_voo', 'element', 'Vento Ligeiro', '🕊️', 'Dá Pressa à equipe e fica Intangível por 3s a 5s (conforme o custo).', 70,
    s => { s.effects = [...(s.effects || []), { type: 'haste', target: 'self', duration: dur(s) }, { type: 'intangible', target: 'self', duration: durIntangible(s) }]; }, { natures: ['buff'], element: 'vento' }),

// Terra
AW('terra_avalanche', 'element', 'Avalanche', '🏔️', 'Causa 32% do ATK em área e atordoa o alvo.', 72,
    s => { s.effects = [...(s.effects || []), { type: 'damage', target: 'enemy', atkPercent: 60, aoe: true, source: '🏔️ avalanche' }, { type: 'stun', target: 'enemy', duration: durStun(s) }]; }, { natures: ['dmg'], element: 'terra' }),
AW('terra_muros', 'element', 'Muros de Pedra', '🧱', 'Ganha Guarda (metade do dano) e 50% de resistência a crítico por 8s+.', 82,
    s => { s.effects = [...(s.effects || []), { type: 'guard', target: 'self', duration: dur(s) }, { type: 'crit_resist', target: 'self', value: 50, duration: dur(s) }]; }, { natures: ['buff'], element: 'terra' }),
AW('terra_fenda', 'element', 'Fenda Abissal', '⛰️', 'Causa 12% de Ferida e soma +10% da sua vida máxima ao dano (até 20%).', 74,
    s => { s.hpScale = Math.min(0.2, Math.max(0, Number(s.hpScale) || 0) + 0.10); s.effects = [...(s.effects || []), { type: 'wound', target: 'enemy', percent: 12 }]; }, { natures: ['dmg', 'debuff'], element: 'terra' }),
AW('terra_raiz', 'element', 'Raiz de Pedra', '🪨', 'Impede a troca por mais tempo e causa 10% de Ferida no alvo.', 84,
    s => { s.effects = [...(s.effects || []), { type: 'noswitch', target: 'enemy', duration: dur(s) }, { type: 'wound', target: 'enemy', percent: 10 }]; }, { natures: ['debuff'], element: 'terra' }),

// Trevas
AW('trevas_sombras', 'element', 'Sombras Profanas', '🌑', 'Causa 28% do ATK e cega o alvo (-15 de crítico).', 68,
    s => { s.effects = [...(s.effects || []), { type: 'damage', target: 'enemy', atkPercent: 40, source: '🌑 sombras' }, { type: 'stat', stat: 'crit', value: -15, target: 'enemy', duration: dur(s) }]; }, { natures: ['dmg', 'debuff'], element: 'trevas' }),
AW('trevas_vazio', 'element', 'Vazio Reconfortante', '🕳️', 'Drena 10 de vida do alvo e o amaldiçoa (energia rende 50% menos) por 8s+.', 68,
    s => { s.effects = [...(s.effects || []), { type: 'drain', target: 'enemy', value: 10, percent: 100 }, { type: 'curse', target: 'enemy', duration: dur(s) }]; }, { natures: ['dmg', 'debuff'], element: 'trevas' }),
AW('trevas_terror', 'element', 'Terror Noturno', '🕸️', 'Atordoa, bloqueia buffs e amaldiçoa o alvo.', 86,
    s => { s.effects = [...(s.effects || []), { type: 'stun', target: 'enemy', duration: durStun(s) }, { type: 'nobuffs', target: 'enemy', duration: dur(s) }, { type: 'curse', target: 'enemy', duration: dur(s) }]; }, { natures: ['debuff'], element: 'trevas' }),
AW('trevas_eterno', 'element', 'Trevas Eternas', '💀', 'Habilidade de dano ganha +15% de dano pela vida perdida do alvo e o amaldiçoa por 8s+ (exige custo ≥ 40E).', 66,
    s => { s.missingHp = Math.max(0, (Number(s.missingHp) || 0) + 0.15); s.effects = [...(s.effects || []), { type: 'curse', target: 'enemy', duration: dur(s) }]; }, { natures: ['dmg'], element: 'trevas', minCost: 40, when: isDamageSkill }),

// Luz
AW('luz_raio', 'element', 'Raio de Luz', '🌟', 'Causa 50% do ATK em área e enfraquece o alvo (-8 ATK) por 8s+ (conforme o custo).', 68,
    s => { s.effects = [...(s.effects || []), { type: 'damage', target: 'enemy', atkPercent: 50, aoe: true, source: '🌟 raio de luz' }, { type: 'weak', target: 'enemy', value: 8, duration: dur(s) }]; }, { natures: ['dmg'], element: 'luz' }),
AW('luz_bencao', 'element', 'Bênção Divina', '🙏', 'Cura 10% da vida máxima do time e dá 50% de resistência a crítico por 8s+.', 86,
    s => { s.effects = [...(s.effects || []), { type: 'heal_target_max', target: 'self', value: 10, team: true }, { type: 'crit_resist', target: 'self', value: 50, duration: dur(s) }]; }, { natures: ['heal', 'buff'], element: 'luz' }),
AW('luz_sagrado', 'element', 'Sagrado', '✨', 'Imortalidade curta e escudo (exige custo ≥ 40E).', 74,
    s => { s.effects = [...(s.effects || []), { type: 'immortal', target: 'self', duration: durCap(s, 3, 6) }, { type: 'shield', target: 'self', duration: dur(s) }]; }, { natures: ['buff', 'heal'], element: 'luz', minCost: 40 }),
AW('luz_julgamento_final', 'element', 'Julgamento Final', '⚖️', 'Causa 20% do ATK, bloqueia buffs e causa 10% de Ferida.', 72,
    s => { s.effects = [...(s.effects || []), { type: 'damage', target: 'enemy', atkPercent: 40, source: '⚖️ juízo final' }, { type: 'nobuffs', target: 'enemy', duration: dur(s) }, { type: 'wound', target: 'enemy', percent: 10 }]; }, { natures: ['dmg', 'debuff'], element: 'luz' }),

// Neutro
AW('neutro_camaleao', 'element', 'Camaleão', '🦎', 'Ganha +8 ATK, +12% de crítico e +12% de esquiva.', 74,
    s => { s.effects = [...(s.effects || []), { type: 'stat', stat: 'atk', value: 8, target: 'self', duration: dur(s) }, { type: 'stat', stat: 'crit', value: 12, target: 'self', duration: dur(s) }, { type: 'stat', stat: 'eva', value: 12, target: 'self', duration: dur(s) }]; }, { natures: ['dmg', 'buff'], element: 'neutro' }),
AW('neutro_espelho', 'element', 'Espelho Vivo', '🪞', 'Reflete 25% do dano que a equipe sofreria ao inimigo (causa 75% do dano enquanto ativo) e regenera 2 HP/s por 8s+.', 78,
    s => { s.effects = [...(s.effects || []), { type: 'protector_inverse', target: 'self', duration: dur(s), share: 0.25 }, { type: 'regen', target: 'self', value: 2, every: 1, duration: dur(s) }]; }, { natures: ['buff', 'heal'], element: 'neutro' }),
AW('neutro_sombra', 'element', 'Sombra Neutra', '🌫️', 'Drena metade do custo da habilidade (até 50) de energia, expõe o alvo e rouba 25% do dano.', 70,
    s => { s.effects = [...(s.effects || []), { type: 'steal_energy', target: 'enemy', value: halfCostDrain(s) }, { type: 'vulnerable', target: 'enemy', duration: dur(s) }, { type: 'lifesteal', percent: 25, floor1: true }]; }, { natures: ['dmg', 'debuff'], element: 'neutro' }),
AW('neutro_fluxo_vital', 'element', 'Fluxo Vital', '💚', 'Cura 16 HP e devolve 12 de energia.', 74,
    s => { s.effects = [...(s.effects || []), { type: 'heal', target: 'self', value: 16 }, { type: 'energy', target: 'self', value: 12 }]; }, { natures: ['heal'], element: 'neutro' })
];

export const AWAKENINGS = [

    // ===== UNIVERSAL (vale para qualquer habilidade) =====
    { id: 'universal_eficiencia', kind: 'universal', name: "Eficiência", icon: "🍃", desc: "A habilidade custa 15% a menos de energia (ex.: 40E → 34E).", apply(skill) { skill.cost = Math.max(1, Math.floor((Number(skill.cost) || 0) * 0.85)); } },
    { id: 'universal_foco', kind: 'universal', name: "Foco Absoluto", icon: "🎯", desc: "Por mais tempo, toda a equipe acerta com 100% de certeza (ignora esquiva).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'focus', target: 'self', duration: dur(skill, 6) }]; } },
    { id: 'universal_eficiencia_team', kind: 'universal', name: "Sinergia Eficiente", icon: "⚡", desc: "Por mais tempo, as habilidades dos aliados custam 15% a menos de energia.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'efficiency', target: 'self', value: 15, duration: dur(skill) }]; } },
    // Vale para QUALQUER natureza (dano, cura, buff, debuff): o gatilho é a queda do alvo, não o tipo de golpe.
    // Soma com o Ceifador configurado na ficha — nunca substitui.
    { id: 'universal_ceifador', kind: 'universal', name: "Ceifador", icon: "💀", desc: "Ao derrotar um alvo com esta habilidade, ganha +20 de energia e estende em +3s todos os seus buffs ativos. Soma com o Ceifador da ficha.", apply(skill) {
        skill.reaperEnergy = Math.max(0, (Number(skill.reaperEnergy) || 0) + 20);
        skill.reaperDuration = Math.max(0, (Number(skill.reaperDuration) || 0) + 3);
    } },

    // ===== TRANSFORMAÇÃO (skill que contém transformação parcial) =====
    { id: 'desperta_vigor', kind: 'transform_partial', name: "Forma Duradoura", icon: "💫", desc: "A forma dura +50% de tempo.", apply(skill) { for (const e of skill.effects || []) if (e?.type === 'transform') e.duration = Math.round((Number(e.duration) || 10) * 1.5); } },
    { id: 'desperta_cascalho', kind: 'transform_partial', name: "Pele Reforçada", icon: "🧱", desc: "Na forma, você recebe -15% de dano.", apply(skill) { for (const e of skill.effects || []) if (e?.type === 'transform' && e.form) { e.form.mult = { ...(e.form.mult || {}), taken: Math.round(((Number(e.form.mult?.taken) || 1) * 0.85) * 100) / 100 }; } } },
    { id: 'desperta_sangue', kind: 'transform_partial', name: "Garras Afiadas", icon: "🪨", desc: "Na forma, você ganha +8 de ATK.", apply(skill) { for (const e of skill.effects || []) if (e?.type === 'transform' && e.form) { e.form.stats = { ...(e.form.stats || {}), atk: ((Number(e.form.stats?.atk) || 0) + 8) }; } } },
    { id: 'desperta_evasivo', kind: 'transform_partial', name: "Forma Ágil", icon: "💨", desc: "Na forma, você ganha +15% de esquiva.", apply(skill) { for (const e of skill.effects || []) if (e?.type === 'transform' && e.form) { e.form.stats = { ...(e.form.stats || {}), eva: ((Number(e.form.stats?.eva) || 0) + 15) }; } } },
    { id: 'desperta_raiva', kind: 'transform_partial', name: "Explosão de Entrada", icon: "💥", desc: "Ao entrar na forma, ganha +25 de energia.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'energy', target: 'self', value: 25 }]; } },
    { id: 'desperta_aura', kind: 'transform_partial', name: "Renascimento da Forma", icon: "✨", desc: "Ao entrar na forma, ganha Renascimento: se cair, volta com 12% da vida (1x por batalha).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'revive', target: 'self', value: 12 }]; } },
    { id: 'desperta_veia', kind: 'transform_partial', name: "Instinto Predatório", icon: "🦷", desc: "Habilidades da forma drenam 40% do dano causado.", apply(skill) { for (const e of skill.effects || []) if (e?.type === 'transform' && e.form?.skills) { for (const k of Object.keys(e.form.skills)) { const sk = e.form.skills[k]; sk.effects = [...(sk?.effects || []), { type: 'lifesteal', percent: 40, floor1: true }]; } } } },

    // ===== ROUBO (skills com "steal") =====
    { id: 'roubo_estendido', kind: 'steal', name: "Roubo Prolongado", icon: "⏳", desc: "A habilidade roubada/copiada dura 5s a mais (12s → 17s).", apply(skill) { if (skill.steal) skill.steal.duration = (Number(skill.steal.duration) || 12) + 5; } },
    { id: 'copia_tentadora', kind: 'steal', name: "Cópia Eficiente", icon: "🎟️", desc: "A habilidade copiada custa 35% a menos (antes, 25%).", apply(skill) { /* tratado no roubo (steal.js) pelo despertar da skill */ } },
    { id: 'casamento_mental', kind: 'steal', name: "Saque de Energia", icon: "✦", desc: "Ao roubar/copiar, troca a sua energia com a do alvo (pode ser arriscado).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'swap_energy', target: 'enemy' }]; } },
    { id: 'predador', kind: 'steal', name: "Predador", icon: "🦷", desc: "A habilidade roubada/copiada ataca com a tipagem e o papel do dono original.", apply(skill) { /* verificado em steal.js (clone recebe castRole/castTypes) e em skill.js (strike usa-os) */ } },
    { id: 'steal_razao', kind: 'steal', name: "Roubo Revigorante", icon: "🌀", desc: "Ao roubar/copiar, drena metade do custo da habilidade (até 50) de energia do alvo e cura 8 HP em si.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'steal_energy', target: 'enemy', value: halfCostDrain(skill) }, { type: 'heal', target: 'self', value: 8 }]; } },
    { id: 'steal_abssurdo', kind: 'steal', name: "Cópia Caótica", icon: "🎁", desc: "Ao roubar/copiar, invoca uma Caixa Surpresa no campo.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'box', target: 'self', count: 1 }]; } },
    { id: 'steal_desperto', kind: 'steal', name: "Roubo Calculista", icon: "🔮", desc: "Ao roubar/copiar, trava a regeneração de energia do alvo por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'energylock', target: 'enemy', duration: dur(skill, 3) }]; } },

    // ===== ATAQUE (skills de dano) =====
    { id: 'golpe_pesado', kind: 'dmg', name: "Golpe Pesado", icon: "🔨", desc: "O multiplicador da habilidade sobe +0,20, mas o custo sobe 10% (dano bruto).", apply(skill) { skill.mult = Math.round(((Number(skill.mult) || 0) + 0.20) * 100) / 100; skill.cost = Math.round((Number(skill.cost) || 0) * 1.10); } },
    { id: 'marca_predador', kind: 'dmg', name: "Marca do Predador", icon: "🎯", desc: "Ao acertar, o alvo fica Vulnerável por 8s+ (conforme o custo) e perde 15 de esquiva.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'vulnerable', target: 'enemy', duration: dur(skill) }, { type: 'stat', stat: 'eva', value: -15, target: 'enemy', duration: dur(skill) }]; } },
    { id: 'sangria', kind: 'dmg', name: "Sangria", icon: "🩸", desc: "Roubo de vida: cura 40% do dano causado (mín. 1).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'lifesteal', percent: 40, floor1: true }]; } },
    { id: 'golpe_atonal', kind: 'dmg', name: "Impacto Atordoante", icon: "💥", desc: "Ao acertar, atordoa o alvo (stun escala com o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stun', target: 'enemy', duration: durStun(skill) }]; } },
    { id: 'golpe_relâmpago', kind: 'dmg', name: "Golpe Paralisante", icon: "⚡", desc: "Ao acertar, aplica Choque moderado (2 de dano contínuo e trava energia).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'shock', target: 'enemy', duration: dur(skill), every: 2, lock: 1, damage: 2 }]; } },
    { id: 'golpe_fiador', kind: 'dmg', name: "Golpe Drenante", icon: "🔋", desc: "Ao acertar, drena a vida do alvo (dreno direto: 10 de dano, cura 40% do causado).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'drain', target: 'enemy', value: 10, percent: 40 }]; } },
    { id: 'golpe_ruptura', kind: 'dmg', name: "Ruptura de Mira", icon: "💢", desc: "Ao acertar, reduz a esquiva do alvo em 25 pontos por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'eva', value: -25, target: 'enemy', duration: dur(skill) }]; } },
    { id: 'golpe_presas', kind: 'dmg', name: "Golpe em Chamas", icon: "🔥", desc: "Ao acertar, incendeia o alvo (chamas: dano contínuo, apaga escudos e impede cura).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'flames', target: 'enemy', value: 2, duration: dur(skill), every: 1 }]; } },
    { id: 'golpe_maindrico', kind: 'dmg', name: "Quebra-Guarda", icon: "🦾", desc: "Ao acertar, enfraquece o alvo (-8 de ATK) por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'weak', target: 'enemy', value: 8, duration: dur(skill) }]; } },
    { id: 'golpe_toxico', kind: 'dmg', name: "Lâmina Tóxica", icon: "☠️", desc: "Ao acertar, envenena o alvo e causa Sangramento por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'toxic', target: 'enemy', value: 3, duration: dur(skill) }, { type: 'bleed', target: 'enemy', value: 2, atkPercent: 8, duration: dur(skill), every: 1, selfPct: 15 }]; } },

    // ===== CURA (skills de cura) =====
    { id: 'mao_abençoada', kind: 'heal', name: "Mão Abençoada", icon: "🙏", desc: "Cura adicional igual a 25% da vida máxima de quem usa.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal_max', target: 'self', value: 25 }]; } },
    { id: 'espirito_suporte', kind: 'heal', name: "Bênção Protetora", icon: "🔰", desc: "Ao usar, ganha um escudo que bloqueia o próximo golpe e recupera 10% da vida máxima.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'shield', target: 'self', duration: dur(skill) }, { type: 'heal_scaled', target: 'self', base: 'self', percent: 10 }]; } },
    { id: 'guarda_sagrada', kind: 'heal', name: "Guarda Sagrada", icon: "🛡️", desc: "Ao usar, reduz 65% do dano recebido por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'guard', value: 0.35, target: 'self', duration: dur(skill) }]; } },
    { id: 'protetor', kind: 'heal', name: "Voto de Proteção", icon: "🤝", desc: "Ao usar, parte do dano dos aliados é redirecionada para você por 8s+ (conforme o custo) e cura 10 HP em si.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'protector', target: 'self', duration: dur(skill), share: 0.5, reduce: 0.3 }, { type: 'heal', target: 'self', value: 10 }]; } },
    { id: 'cura_perseveranca', kind: 'heal', name: "Cura em Grupo", icon: "💞", desc: "A cura também restaura 10% da vida máxima de cada aliado vivo.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal_scaled', target: 'self', base: 'target', percent: 10, team: true }]; } },
    { id: 'cura_guerreiro', kind: 'heal', name: "Bálsamo de Batalha", icon: "⚔️", desc: "Ao usar, ganha +15% de ATK por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat_pct', stat: 'atk', value: 15, target: 'self', duration: dur(skill) }]; } },
    { id: 'cura_zelo', kind: 'heal', name: "Zelo Defensivo", icon: "🛡️", desc: "Ao usar, ganha Muralha com cura: cada golpe recebido reduz o dano e recupera 3 HP por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'bulwark', target: 'self', duration: dur(skill), reducePerHit: 8, maxStacks: 5, maxReduce: 50, healPerHit: 3 }]; } },
    { id: 'cura_sombra', kind: 'heal', name: "Purificação Vital", icon: "🌿", desc: "Ao usar, remove todos os debuffs do time e recupera 10% da vida máxima.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'cleanse', target: 'self' }, { type: 'heal_scaled', target: 'self', base: 'self', percent: 10 }]; } },
    { id: 'cura_dispersao', kind: 'heal', name: "Sacrifício Curativo", icon: "🥀", desc: "Ao usar, cura 16 HP em si, sofre 4 de dano direto e dissipa os buffs do inimigo (troca arriscada).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal', target: 'self', value: 16 }, { type: 'dispel', target: 'enemy' }, { type: 'damage', target: 'self', value: 4, nonlethal: true, source: '💢 sacrifício' }]; } },

    // ===== BUFF (skills de buff) =====
    { id: 'aura_estendida', kind: 'buff', name: "Ressonância", icon: "✨", desc: "Todos os efeitos da habilidade duram 30% mais.", apply(skill) { scaleDuration(skill, 1.3); } },
    { id: 'solidez', kind: 'buff', name: "Fervor Ofensivo", icon: "⚔️", desc: "Ao usar, ganha +8 de ATK por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'atk', value: 8, target: 'self', duration: dur(skill) }]; } },
    { id: 'barreira', kind: 'buff', name: "Barreira Arcana", icon: "🔰", desc: "Ao usar, ganha um escudo que bloqueia o próximo golpe e +15% de esquiva por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'shield', target: 'self', duration: dur(skill) }, { type: 'stat_pct', stat: 'eva', value: 15, target: 'self', duration: dur(skill) }]; } },
    { id: 'aura_vital', kind: 'buff', name: "Inspiração", icon: "🔋", desc: "Ao usar, ganha +14 de energia.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'energy', target: 'self', value: 14 }]; } },
    { id: 'muralha_viva', kind: 'buff', name: "Fortificação", icon: "🧱", desc: "Ao usar, ganha Muralha: cada golpe recebido reduz o dano sofrido.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'bulwark', target: 'self', duration: dur(skill), reducePerHit: 10, maxStacks: 5, maxReduce: 50, dmgPerHit: 5, healPerHit: 2 }]; } },
    { id: 'purificacao', kind: 'buff', name: "Purificação", icon: "🌿", desc: "Ao usar, remove todos os debuffs do time (incluindo veneno) e dá +15% de esquiva por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'cleanse', target: 'self' }, { type: 'stat_pct', stat: 'eva', value: 15, target: 'self', duration: dur(skill) }]; } },
    { id: 'ruptura', kind: 'buff', name: "Sabotagem", icon: "🧹", desc: "Ao usar, reduz o ATK em 8 e o crítico em 12 do oponente por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'atk', value: -8, target: 'enemy', duration: dur(skill) }, { type: 'stat', stat: 'crit', value: -12, target: 'enemy', duration: dur(skill) }]; } },
    { id: 'aura_velo', kind: 'buff', name: "Passo Leve", icon: "🪶", desc: "Ao usar, ganha +20% de esquiva por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'eva', value: 20, target: 'self', duration: dur(skill) }]; } },
    { id: 'aura_sabia', kind: 'buff', name: "Cadência", icon: "🧠", desc: "Ao usar, a equipe ganha Pressa por 8s+ (conforme o custo) (energia +75%).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'haste', target: 'self', duration: dur(skill) }]; } },
    { id: 'aura_guardiao', kind: 'buff', name: "Forma Etérea", icon: "👻", desc: "Ao usar, remove os debuffs do time e o deixa Intangível por 3s a 5s (conforme o custo) (imune a dano e interrupções).", minCost: 40, apply(skill) { skill.effects = [...(skill.effects || []), { type: 'cleanse', target: 'self' }, { type: 'intangible', target: 'self', duration: durIntangible(skill) }]; } },
    { id: 'aura_reflexo', kind: 'buff', name: "Postura de Retaliação", icon: "🔄", desc: "Ao usar, entra em contra-ataque por 8s+ (conforme o custo): recebe menos dano e devolve parte do dano recebido somado a 60% do seu ATK.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'counter', target: 'self', duration: dur(skill), value: 14, reflectAtk: 0.6 }]; } },
    { id: 'aura_reflete', kind: 'buff', name: "Reflexão Reversa", icon: "🪞", desc: "Ao usar, reflete 30% do dano que a equipe sofreria ao inimigo, mas causa apenas 70% do dano enquanto ativo.", minCost: 40, apply(skill) { skill.effects = [...(skill.effects || []), { type: 'protector_inverse', target: 'self', duration: dur(skill), share: 0.3 }]; } },
    { id: 'aura_antidote', kind: 'buff', name: "Tônico Revigorante", icon: "🧪", desc: "Ao usar, cura 14 HP e ganha +14 de energia.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal', target: 'self', value: 14 }, { type: 'energy', target: 'self', value: 14 }]; } },
    { id: 'alento', kind: 'buff', name: "Alento Coletivo", icon: "💚", desc: "Ao usar, cura 12 HP de cada aliado vivo.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal_team', target: 'self', value: 12 }]; } },
    { id: 'aura_persa', kind: 'buff', name: "Vigor Renovador", icon: "🌸", desc: "Ao usar, regenera 2 HP por segundo por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'regen', target: 'self', duration: dur(skill), value: 2, every: 1 }]; } },

    // ===== DEBUFF (skills de debuff) =====
    { id: 'maldicao_profunda', kind: 'debuff', name: "Maldição Prolongada", icon: "⏳", desc: "Todos os efeitos da habilidade duram 20% mais.", apply(skill) { scaleDuration(skill, 1.20); } },
    { id: 'debilidade', kind: 'debuff', name: "Debilidade", icon: "💀", desc: "Ao acertar, reduz o ATK do alvo em 8 por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'atk', value: -8, target: 'enemy', duration: dur(skill) }]; } },
    { id: 'selo_ferro', kind: 'debuff', name: "Selo de Contenção", icon: "⛓️", desc: "Ao acertar, impede o alvo de trocar por mais tempo e trava sua energia.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'noswitch', target: 'enemy', duration: dur(skill) }, { type: 'energylock', target: 'enemy', duration: dur(skill, 3) }]; } },
    { id: 'maldicao_anatema', kind: 'debuff', name: "Veneno Paralisante", icon: "🌀", desc: "Ao acertar, envenena o alvo e rouba metade do custo da habilidade (até 50) de energia.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'toxic', target: 'enemy', value: 3, duration: dur(skill) }, { type: 'steal_energy', target: 'enemy', value: halfCostDrain(skill) }]; } },
    { id: 'maldicao_aturdente', kind: 'debuff', name: "Choque Atordoante", icon: "😵", desc: "Ao acertar, atordoa o alvo (stun escala com o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stun', target: 'enemy', duration: durStun(skill) }]; } },
    { id: 'maldicao_bloqueio', kind: 'debuff', name: "Ancoragem", icon: "⚓", desc: "Ao acertar, impede o alvo de trocar de lutador por mais tempo.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'noswitch', target: 'enemy', duration: dur(skill) }]; } },
    { id: 'maldicao_ignorancia', kind: 'debuff', name: "Visão Turva", icon: "😶", desc: "Ao acertar, reduz o crítico do alvo em 18 pontos por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'crit', value: -18, target: 'enemy', duration: dur(skill) }]; } },
    { id: 'maldicao_ruptura', kind: 'debuff', name: "Exposição", icon: "🌪️", desc: "Ao acertar, o alvo fica Vulnerável por 8s+ (conforme o custo) (recebe mais dano).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'vulnerable', target: 'enemy', duration: dur(skill) }]; } },
    { id: 'maldicao_hibernacao', kind: 'debuff', name: "Colapso Energético", icon: "❄️", desc: "Ao acertar, aplica Gelo no alvo (-10 de ESQ permanente, acumula até 50%) (exige custo ≥ 20E).", minCost: 20, apply(skill) { skill.effects = [...(skill.effects || []), frostbiteFx()]; } },
    { id: 'maldicao_exilio', kind: 'debuff', name: "Ruína", icon: "🌀", desc: "Ao acertar, causa 40% do ATK, deixa o alvo Vulnerável e o exila para o Limbo por 4s, onde sofre dano a cada segundo (exige custo ≥ 30E).", minCost: 30, apply(skill) { skill.effects = [...(skill.effects || []), { type: 'damage', target: 'enemy', atkPercent: 40, source: '🌀 ruína' }, { type: 'vulnerable', target: 'enemy', duration: dur(skill) }, { type: 'limbo', target: 'enemy', duration: 4 }]; } },

    // ===== PAPEL — HERÓI (tank) =====
    { id: 'heroi_muralha', kind: 'role', role: 'heroi', natures: ['buff', 'heal'], name: "Bastião Inabalável", icon: "🛡️", desc: "Ao usar, ganha Muralha com cura: cada golpe recebido reduz o dano e recupera vida.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'bulwark', target: 'self', duration: dur(skill), reducePerHit: 8, maxStacks: 5, maxReduce: 55, healPerHit: 2 }]; } },
    { id: 'heroi_protetor', kind: 'role', role: 'heroi', natures: ['buff', 'heal'], name: "Reflexão Heroica", icon: "🪞", desc: "Ao usar, reflete 20% do dano que a equipe sofreria ao inimigo por 8s+ (conforme o custo), mas causa apenas 80% do dano enquanto ativo.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'protector_inverse', target: 'self', duration: dur(skill), share: 0.2 }]; } },
    { id: 'heroi_vingador', kind: 'role', role: 'heroi', natures: ['dmg'], name: "Vingança do Guardião", icon: "🔥", desc: "Habilidade de dano ganha 0,25 de Vingança: quanto menos vida, mais dano. Só aparece em habilidades que causam dano.", when: isDamageSkill, apply(skill) { skill.vengeance = (Number(skill.vengeance) || 0) + 0.25; } },
    { id: 'heroi_nova', kind: 'role', role: 'heroi', natures: ['buff', 'heal'], name: "Chamado do Bastião", icon: "☀️", desc: "Ao usar, invoca uma sentinela que revida quando você é atingido por 12s.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'summon', target: 'self', name: 'Sentinela', icon: '🛰️', mode: 'retaliate', atkPercent: 45, attacks: 3, duration: 12 }]; } },
    { id: 'heroi_fantasma', kind: 'role', role: 'heroi', natures: ['buff', 'heal'], name: "Renascimento Heroico", icon: "👻", desc: "Ao usar, marca Renascimento: se cair, volta com 12% da vida (1x por batalha).", minCost: 40, apply(skill) { skill.effects = [...(skill.effects || []), { type: 'revive', target: 'self', value: 12 }]; } },
    { id: 'heroi_evasivo', kind: 'role', role: 'heroi', natures: ['buff'], name: "Postura do Campeão", icon: "⚔️", desc: "Ao usar, entra em contra-ataque (devolve dano recebido + 40% do seu ATK) e ganha +10% de crítico por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'counter', target: 'self', duration: dur(skill), value: 10, reflectAtk: 0.4 }, { type: 'stat', stat: 'crit', value: 10, target: 'self', duration: dur(skill) }]; } },
    { id: 'heroi_escudo_impacto', kind: 'role', role: 'heroi', natures: ['dmg'], name: "Escudo de Impacto", icon: "🛡️", desc: "Ao usar, empurra o inimigo da frente e atordoa o alvo por 3s a 8s (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'repel', target: 'enemy' }, { type: 'stun', target: 'enemy', duration: durStun(skill) }]; } },
    { id: 'heroi_gravame', kind: 'role', role: 'heroi', natures: ['debuff'], name: "Gravame Heroico", icon: "⛓️", desc: "Ao usar, reduz o ATK do oponente em 8 e trava a regeneração de energia dele por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'atk', value: -8, target: 'enemy', duration: dur(skill) }, { type: 'energylock', target: 'enemy', duration: dur(skill, 3) }]; } },

    // ===== PAPEL — MÁGICO (debuff/controle) =====
    { id: 'magico_mente', kind: 'role', role: 'magico', natures: ['dmg', 'debuff'], name: "Selo Arcano", icon: "🧠", desc: "Ao usar, o alvo não pode receber buffs por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'nobuffs', target: 'enemy', duration: dur(skill) }]; } },
    { id: 'magico_alquimia', kind: 'role', role: 'magico', natures: ['dmg', 'debuff'], name: "Ruptura Arcana", icon: "⚗️", desc: "Ao usar, dissipa os buffs do oponente e drena metade do custo da habilidade (até 50) de energia.", minCost: 40, apply(skill) { skill.effects = [...(skill.effects || []), { type: 'dispel', target: 'enemy' }, { type: 'steal_energy', target: 'enemy', value: halfCostDrain(skill) }]; } },
    { id: 'magico_pressa', kind: 'role', role: 'magico', natures: ['dmg', 'debuff'], name: "Silêncio de Mana", icon: "🔇", desc: "Ao usar, trava a regenera??o de energia e reduz o cr?tico do alvo em 12 por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'energylock', target: 'enemy', duration: dur(skill, 3) }, { type: 'stat', stat: 'crit', value: -12, target: 'enemy', duration: dur(skill) }]; } },
    { id: 'magico_congelar', kind: 'role', role: 'magico', natures: ['dmg', 'debuff'], name: "Congelamento Arcano", icon: "❄️", desc: "Ao usar, aplica Gelo no alvo (-10 de ESQ permanente, acumula até 50%) (exige custo ≥ 40E).", minCost: 40, apply(skill) { skill.effects = [...(skill.effects || []), frostbiteFx()]; } },
    { id: 'magico_impecapa', kind: 'role', role: 'magico', natures: ['dmg', 'debuff'], name: "Hex da Fraqueza", icon: "📉", desc: "Ao usar, reduz o ATK e a esquiva do alvo por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'atk', value: -5, target: 'enemy', duration: dur(skill) }, { type: 'stat', stat: 'eva', value: -10, target: 'enemy', duration: dur(skill) }]; } },
    { id: 'magico_pular', kind: 'role', role: 'magico', natures: ['dmg', 'debuff'], name: "Controle Mental", icon: "😵‍💫", desc: "Ao usar, tenta controlar a mente do alvo por 8s+ (conforme o custo) (exige custo ? 40E).", minCost: 40, apply(skill) { skill.effects = [...(skill.effects || []), { type: 'controle', target: 'enemy', maxCost: 40, duration: dur(skill, 4) }]; } },
    { id: 'magico_raio', kind: 'role', role: 'magico', natures: ['dmg'], name: "Raio Arcano", icon: "☄️", desc: "Golpe de 40% do ATK que recarrega 14 de energia — o dano paga a próxima.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'damage', target: 'enemy', atkPercent: 40, source: '☄️ raio arcano' }, { type: 'energy', target: 'self', value: 14 }]; } },
    { id: 'magico_ampulo', kind: 'role', role: 'magico', natures: ['buff'], name: "Amplo Arcano", icon: "🔮", desc: "Ao usar, ganha um escudo e +14 de energia para começar a próxima.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'shield', target: 'self', duration: dur(skill) }, { type: 'energy', target: 'self', value: 14 }]; } },
    { id: 'magico_bencao', kind: 'role', role: 'magico', natures: ['debuff'], name: "Bênção de Mana", icon: "💧", desc: "Ao usar, drena metade do custo da habilidade (até 50) de energia do alvo e bloqueia seus buffs por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'steal_energy', target: 'enemy', value: halfCostDrain(skill) }, { type: 'nobuffs', target: 'enemy', duration: dur(skill) }]; } },

    // ===== PAPEL — SELVAGEM (DPS/assassino) =====
    { id: 'selvagem_ferocidade', kind: 'role', role: 'selvagem', natures: ['dmg', 'buff'], name: "Instinto Feral", icon: "🐆", desc: "Ao usar, ganha +12% de crítico por 8s+ (conforme o custo) (caçador preciso).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'crit', value: 12, target: 'self', duration: dur(skill) }]; } },
    { id: 'selvagem_mordida', kind: 'role', role: 'selvagem', natures: ['dmg'], name: "Mordida Predatória", icon: "🦷", desc: "Ao usar, drena a vida do alvo (dreno direto: 45% do ATK).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'drain', target: 'enemy', atkPercent: 45, percent: 60 }]; } },
    { id: 'selvagem_fome', kind: 'role', role: 'selvagem', natures: ['dmg', 'debuff'], name: "Presas Tóxicas", icon: "☠️", desc: "Ao usar, envenena o alvo e o enfraquece (-10 ATK) por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'toxic', target: 'enemy', value: 2, duration: dur(skill) }, { type: 'weak', target: 'enemy', value: 10, duration: dur(skill) }]; } },
    { id: 'selvagem_astuto', kind: 'role', role: 'selvagem', natures: ['buff'], name: "Emboscada Sombria", icon: "🦊", desc: "Ao usar, dá +20% de esquiva ao time e o deixa Intangível por 3s a 5s (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'eva', value: 20, target: 'self', duration: dur(skill) }, { type: 'intangible', target: 'self', duration: durIntangible(skill) }]; } },
    { id: 'selvagem_vigor', kind: 'role', role: 'selvagem', natures: ['buff'], name: "Frenesi Predatório", icon: "⚡", desc: "Ao usar, a equipe ganha Pressa e você ganha +8 de ATK por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'haste', target: 'self', duration: dur(skill) }, { type: 'stat', stat: 'atk', value: 8, target: 'self', duration: dur(skill) }]; } },
    { id: 'selvagem_vivo', kind: 'role', role: 'selvagem', natures: ['dmg', 'debuff'], name: "Golpe nas Costas", icon: "🐾", desc: "Ao usar, o alvo fica Vulnerável e perde metade do custo da habilidade (até 50) em energia.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'vulnerable', target: 'enemy', duration: dur(skill) }, { type: 'steal_energy', target: 'enemy', value: halfCostDrain(skill) }]; } },
    { id: 'selvagem_fervura', kind: 'role', role: 'selvagem', natures: ['heal', 'buff'], name: "Fôlego da Presa", icon: "💚", desc: "Ao usar, cura 12 HP em si e ganha Pressa por 3s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal', target: 'self', value: 12 }, { type: 'haste', target: 'self', duration: dur(skill, 3) }]; } },

    // ===== PAPEL — FOFO (healer/DPS) =====
    { id: 'fofo_coracao', kind: 'role', role: 'fofo', natures: ['heal'], name: "Canção Regenerativa", icon: "💗", desc: "Ao usar, regenera 3 HP por segundo na equipe e cura 8 HP em si.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'regen', target: 'self', duration: dur(skill), value: 3, every: 1 }, { type: 'heal', target: 'self', value: 8 }]; } },
    { id: 'fofo_carinho', kind: 'role', role: 'fofo', natures: ['dmg', 'buff'], name: "Carinho Curativo", icon: "💞", desc: "Ao usar, cura 16 HP em si e ganha +12% de crítico por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal', target: 'self', value: 16 }, { type: 'stat', stat: 'crit', value: 12, target: 'self', duration: dur(skill) }]; } },
    { id: 'fofo_regeneracao', kind: 'role', role: 'fofo', natures: ['heal'], name: "Afeto em Grupo", icon: "🌸", desc: "Ao usar, cura 12 HP de cada aliado vivo e remove os debuffs do time.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal_team', target: 'self', value: 12 }, { type: 'cleanse', target: 'self' }]; } },
    { id: 'fofo_fumaça', kind: 'role', role: 'fofo', natures: ['buff'], name: "Bolha Aconchegante", icon: "🫧", desc: "Ao usar, ganha um escudo e regenera 2 HP por segundo por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'shield', target: 'self', duration: dur(skill) }, { type: 'regen', target: 'self', duration: dur(skill), value: 2, every: 1 }]; } },
    { id: 'fofo_refletia', kind: 'role', role: 'fofo', natures: ['buff'], name: "Brilho Estelar", icon: "✨", desc: "Ao usar, invoca uma Caixa Surpresa e ganha +12% de crítico por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'box', target: 'self', count: 1 }, { type: 'stat', stat: 'crit', value: 12, target: 'self', duration: dur(skill) }]; } },
    { id: 'fofo_peqeno', kind: 'role', role: 'fofo', natures: ['heal'], name: "Abraço Revigorante", icon: "☁️", desc: "Ao usar, restaura 8% da vida máxima de cada aliado e ganha +12 de energia.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal_scaled', target: 'self', base: 'target', percent: 8, team: true }, { type: 'energy', target: 'self', value: 12 }]; } },
    { id: 'fofo_beijo', kind: 'role', role: 'fofo', natures: ['dmg'], name: "Beijo Atordoante", icon: "💘", desc: "Ao usar, atordoa o alvo e remove os buffs dele.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stun', target: 'enemy', duration: durStun(skill) }, { type: 'dispel', target: 'enemy' }]; } },
    { id: 'fofo_tristeza', kind: 'role', role: 'fofo', natures: ['debuff'], name: "Olhar Magoado", icon: "🥺", desc: "Ao usar, reduz o ATK em 8 e o crítico em 12 do oponente e drena metade do custo da habilidade (até 50) de energia dele.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'atk', value: -8, target: 'enemy', duration: dur(skill) }, { type: 'stat', stat: 'crit', value: -12, target: 'enemy', duration: dur(skill) }, { type: 'steal_energy', target: 'enemy', value: halfCostDrain(skill) }]; } },

    // ===== PAPEL — LUTADOR (bruiser/tank) =====
    { id: 'lutador_punho', kind: 'role', role: 'lutador', natures: ['dmg', 'buff'], name: "Punho Pesado", icon: "👊", desc: "Ao usar, ganha +8 de ATK e +10% de crítico por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'atk', value: 8, target: 'self', duration: dur(skill) }, { type: 'stat', stat: 'crit', value: 10, target: 'self', duration: dur(skill) }]; } },
    { id: 'lutador_crit', kind: 'role', role: 'lutador', natures: ['dmg'], name: "Golpe Decisivo", icon: "💥", desc: "Golpe de 40% do ATK que ignora guarda e escudo — o dano é bruto.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'damage', target: 'enemy', atkPercent: 40, pierce: true, source: '💥 golpe decisivo' }]; } },
    { id: 'lutador_pressa', kind: 'role', role: 'lutador', natures: ['dmg', 'debuff'], name: "Quebra-Braço", icon: "🥊", desc: "Ao usar, reduz o ATK do alvo em 10 e impede a troca por mais tempo.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'weak', target: 'enemy', value: 10, duration: dur(skill) }, { type: 'noswitch', target: 'enemy', duration: dur(skill) }]; } },
    { id: 'lutador_vingador', kind: 'role', role: 'lutador', natures: ['dmg'], name: "Vingança da Arena", icon: "🔥", desc: "Habilidade de dano ganha 0,15 de Vingança: quanto menos vida, mais dano. Só aparece em habilidades que causam dano.", when: isDamageSkill, apply(skill) { skill.vengeance = (Number(skill.vengeance) || 0) + 0.15; } },
    { id: 'lutador_muralha', kind: 'role', role: 'lutador', natures: ['buff', 'heal'], name: "Postura de Ferro", icon: "🧱", desc: "Ao usar, ganha Muralha e Guarda (metade do dano) por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'bulwark', target: 'self', duration: dur(skill), reducePerHit: 8, maxStacks: 5, healPerHit: 2 }, { type: 'guard', target: 'self', duration: dur(skill) }]; } },
    { id: 'lutador_desarme', kind: 'role', role: 'lutador', natures: ['dmg', 'debuff'], name: "Clinch Implacável", icon: "⛓️", desc: "Ao usar, enfraquece o alvo (-10 ATK) e trava a regeneração de energia dele por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'weak', target: 'enemy', value: 10, duration: dur(skill) }, { type: 'energylock', target: 'enemy', duration: dur(skill, 3) }]; } },
    { id: 'lutador_respiro', kind: 'role', role: 'lutador', natures: ['heal'], name: "Fôlego de Guerra", icon: "🩹", desc: "Ao usar, cura 18 HP em si e dá Guarda ao time por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal', target: 'self', value: 18 }, { type: 'guard', target: 'self', duration: dur(skill) }]; } },

    // ===== PAPEL — MECÂNICO (versátil) =====
    { id: 'mecanico_nanopots', kind: 'role', role: 'mecanico', natures: ['buff', 'heal'], name: "Nanorreparo", icon: "🔩", desc: "Ao usar, ganha Muralha que reduz o dano, cura e recarrega 2 de energia a cada golpe recebido por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'bulwark', target: 'self', duration: dur(skill), reducePerHit: 6, maxStacks: 4, maxReduce: 30, healPerHit: 2, energyPerHit: 2 }]; } },
    { id: 'mecanico_overclock', kind: 'role', role: 'mecanico', natures: ['buff'], name: "Escudo de Overclock", icon: "⚙️", desc: "Ao usar, ganha escudo e reduz o custo das habilidades em 15% por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'shield', target: 'self', duration: dur(skill) }, { type: 'efficiency', target: 'self', value: 15, duration: dur(skill) }]; } },
    { id: 'mecanico_escudo', kind: 'role', role: 'mecanico', natures: ['buff'], name: "Blindagem Reativa", icon: "🛡️", desc: "Ao usar, reduz pela metade o dano recebido e ganha +7 de ATK por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'guard', target: 'self', duration: dur(skill) }, { type: 'stat', stat: 'atk', value: 7, target: 'self', duration: dur(skill) }]; } },
    { id: 'mecanico_pulso', kind: 'role', role: 'mecanico', natures: ['dmg', 'buff'], name: "Drone de Assalto", icon: "🤖", desc: "Ao usar, invoca um drone que dispara sozinho contra o inimigo por 12s.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'summon', target: 'self', name: 'Drone', icon: '🤖', mode: 'volley', atkPercent: 30, value: 0, every: 3, attacks: 4, duration: 12 }]; } },
    { id: 'mecanico_relê', kind: 'role', role: 'mecanico', natures: ['dmg', 'debuff'], name: "Curto-Circuito Tático", icon: "⚡", desc: "Ao usar, drena metade do custo da habilidade (até 50) de energia do alvo e aplica Choque fraco (exige custo ≥ 20E).", minCost: 20, apply(skill) { skill.effects = [...(skill.effects || []), { type: 'freeze_half', target: 'enemy', value: halfCostDrain(skill) }, { type: 'shock', target: 'enemy', duration: dur(skill), every: 2, lock: 1, damage: 1 }]; } },
    { id: 'mecanico_clareza', kind: 'role', role: 'mecanico', natures: ['dmg', 'debuff', 'buff'], name: "Núcleo Adaptativo", icon: "📿", desc: "Ao usar, drena metade do custo da habilidade (até 50) de energia do alvo, ganha 10 de energia e +10% de esquiva.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'steal_energy', target: 'enemy', value: halfCostDrain(skill) }, { type: 'energy', target: 'self', value: 10 }, { type: 'stat', stat: 'eva', value: 10, target: 'self', duration: dur(skill) }]; } },
    { id: 'mecanico_reparo', kind: 'role', role: 'mecanico', natures: ['heal'], name: "Kit de Reparo", icon: "🧰", desc: "Ao usar, cura 16 HP em si e regenera 2 HP/s na equipe por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal', target: 'self', value: 16 }, { type: 'regen', target: 'self', duration: dur(skill), value: 2, every: 1 }]; } },

    // ===== ELEMENTO — ÁGUA (limpeza: remove debuffs e buffs, cura fluida) =====
    { id: 'agua_nevoa', kind: 'element', element: 'agua', natures: ['dmg', 'debuff'], name: "Maré Purificadora", icon: "🌫️", desc: "Ao usar, dissipa todos os buffs do oponente e o enfraquece (-8 ATK) por 8s+ (exige custo ≥ 20E).", minCost: 20, apply(skill) { skill.effects = [...(skill.effects || []), { type: 'dispel', target: 'enemy' }, { type: 'weak', target: 'enemy', value: 8, duration: dur(skill) }]; } },
    { id: 'agua_corredeira', kind: 'element', element: 'agua', natures: ['heal', 'buff'], name: "Águas Restauradoras", icon: "💧", desc: "Ao usar, remove todos os debuffs do time e restaura 8% da vida máxima de cada aliado.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'cleanse', target: 'self' }, { type: 'heal_scaled', target: 'self', base: 'target', percent: 8, team: true }]; } },
    { id: 'agua_tufao', kind: 'element', element: 'agua', natures: ['debuff'], name: "Maré Interdita", icon: "🌊", desc: "Ao usar, enfraquece o alvo (-10 ATK) e trava a regeneração de energia dele por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'weak', target: 'enemy', value: 10, duration: dur(skill) }, { type: 'energylock', target: 'enemy', duration: dur(skill, 3) }]; } },
    { id: 'agua_bruto', kind: 'element', element: 'agua', natures: ['dmg', 'debuff'], name: "Prisão de Gelo", icon: "🧊", desc: "Ao usar, aplica Gelo no alvo (-10 de ESQ permanente, acumula até 50%) e congela seus movimentos (-15 esquiva).", minCost: 20, apply(skill) { skill.effects = [...(skill.effects || []), frostbiteFx(), { type: 'stat', stat: 'eva', value: -15, target: 'enemy', duration: dur(skill) }]; } },
    { id: 'agua_sublime', kind: 'element', element: 'agua', natures: ['heal'], name: "Bênção das Marés", icon: "💦", desc: "Ao usar, cura 14 HP de cada aliado vivo.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal_team', target: 'self', value: 14 }]; } },
    { id: 'agua_onda', kind: 'element', element: 'agua', natures: ['dmg'], name: "Onda Impactante", icon: "🌊", desc: "Ao usar, causa dano direto extra (40% do ATK) e enfraquece o alvo (-8 ATK) por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'damage', target: 'enemy', atkPercent: 40, source: '🌊 onda' }, { type: 'weak', target: 'enemy', value: 8, duration: dur(skill) }]; } },
    { id: 'agua_escudo', kind: 'element', element: 'agua', natures: ['buff'], name: "Escudo de Maré", icon: "🫧", desc: "Ao usar, ganha escudo, +10 de energia e +10% de esquiva por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'shield', target: 'self', duration: dur(skill) }, { type: 'energy', target: 'self', value: 10 }, { type: 'stat', stat: 'eva', value: 10, target: 'self', duration: dur(skill) }]; } },

    // ===== ELEMENTO — FOGO (chamas, fúria e combustão) =====
    { id: 'fogo_chamas', kind: 'element', element: 'fogo', natures: ['dmg'], name: "Labareda", icon: "🔥", desc: "Ao usar, incendeia o alvo com Chamas intensas (5 de dano por segundo e impede cura) — exige custo ≥ 40E.", minCost: 40, apply(skill) { skill.effects = [...(skill.effects || []), { type: 'flames', target: 'enemy', value: 5, duration: dur(skill), every: 1 }]; } },
    { id: 'fogo_furia', kind: 'element', element: 'fogo', natures: ['dmg', 'buff'], name: "Fúria Ígnea", icon: "🌋", desc: "Ao usar, ganha +10 de ATK mas sofre 3 de dano direto (poder em troca de vida).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'atk', value: 10, target: 'self', duration: dur(skill) }, { type: 'damage', target: 'self', value: 3, nonlethal: true, source: '🔥 fúria' }]; } },
    { id: 'fogo_catastrofe', kind: 'element', element: 'fogo', natures: ['dmg'], name: "Erupção", icon: "☄️", desc: "Ao usar, causa 60% do ATK em ?rea e deixa o alvo Vulner?vel (exige custo ≥ 20E).", minCost: 20, apply(skill) { skill.effects = [...(skill.effects || []), { type: 'damage', target: 'enemy', atkPercent: 60, aoe: true, source: '☄️ erupção' }, { type: 'vulnerable', target: 'enemy', duration: dur(skill) }]; } },
    { id: 'fogo_depois', kind: 'element', element: 'fogo', natures: ['dmg'], name: "Fênix em Brasas", icon: "🧨", desc: "Ao usar, causa 30% do ATK e rouba 35% do dano causado em vida.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'damage', target: 'enemy', atkPercent: 30, source: '🧨 fênix' }, { type: 'lifesteal', percent: 35, floor1: true }]; } },
    { id: 'fogo_turbulento', kind: 'element', element: 'fogo', natures: ['dmg'], name: "Explosão Térmica", icon: "♨️", desc: "Ao usar, causa 10% de Ferida no alvo e o enfraquece (-5 ATK).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'wound', target: 'enemy', percent: 10 }, { type: 'weak', target: 'enemy', value: 5, duration: dur(skill) }]; } },
    { id: 'fogo_fervura', kind: 'element', element: 'fogo', natures: ['dmg', 'debuff'], name: "Caldeirão", icon: "🍲", desc: "Ao usar, incendeia o alvo e o enfraquece (-8 ATK) por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'flames', target: 'enemy', value: 2, duration: dur(skill), every: 1 }, { type: 'weak', target: 'enemy', value: 8, duration: dur(skill) }]; } },
    { id: 'fogo_calor', kind: 'element', element: 'fogo', natures: ['dmg', 'debuff'], name: "Calor Ardente", icon: "🕯️", desc: "Ao usar, causa 40% do ATK e incendeia o alvo com Chamas fortes por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'damage', target: 'enemy', atkPercent: 40, source: '🕯️ calor' }, { type: 'flames', target: 'enemy', value: 3, duration: dur(skill), every: 1 }]; } },

    // ===== ELEMENTO — ELÉTRICO (choque, velocidade e sobrecarga) =====
    { id: 'eletrico_choque', kind: 'element', element: 'eletrico', natures: ['dmg'], name: "Tempestade Elétrica", icon: "⚡", desc: "Ao usar, aplica Choque forte (3 de dano contínuo e trava energia) — exige custo ≥ 40E.", minCost: 40, apply(skill) { skill.effects = [...(skill.effects || []), { type: 'shock', target: 'enemy', duration: dur(skill), every: 2, lock: 1, damage: 3 }]; } },
    { id: 'eletrico_carga', kind: 'element', element: 'eletrico', natures: ['buff'], name: "Sobrecarga", icon: "🔌", desc: "Ao usar, ganha +14 de energia e +12% de ATK por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'energy', target: 'self', value: 14 }, { type: 'stat_pct', stat: 'atk', value: 12, target: 'self', duration: dur(skill) }]; } },
    { id: 'eletrico_colapso', kind: 'element', element: 'eletrico', natures: ['dmg', 'debuff'], name: "Apagão", icon: "🌑", desc: "Ao usar, drena metade do custo da habilidade (até 50) de energia do alvo e bloqueia seus buffs (exige custo ≥ 20E).", minCost: 20, apply(skill) { skill.effects = [...(skill.effects || []), { type: 'freeze_half', target: 'enemy', value: halfCostDrain(skill) }, { type: 'nobuffs', target: 'enemy', duration: dur(skill) }]; } },
    { id: 'eletrico_limpador', kind: 'element', element: 'eletrico', natures: ['buff'], name: "Impulso Estático", icon: "🌩️", desc: "Ao usar, a equipe ganha Pressa e +15% de crítico por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'haste', target: 'self', duration: dur(skill) }, { type: 'stat', stat: 'crit', value: 15, target: 'self', duration: dur(skill) }]; } },
    { id: 'eletrico_fade', kind: 'element', element: 'eletrico', natures: ['dmg', 'debuff'], name: "Raio Condutor", icon: "🔋", desc: "Ao usar, drena metade do custo da habilidade (até 50) de energia e aplica Choque leve.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'steal_energy', target: 'enemy', value: halfCostDrain(skill) }, { type: 'shock', target: 'enemy', duration: dur(skill), every: 2, lock: 1, damage: 1 }]; } },
    { id: 'eletrico_pulso', kind: 'element', element: 'eletrico', natures: ['heal'], name: "Pulso Restaurador", icon: "💚", desc: "Ao usar, cura 10 HP em si, remove os debuffs do time e ganha +12 de energia.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal', target: 'self', value: 10 }, { type: 'cleanse', target: 'self' }, { type: 'energy', target: 'self', value: 12 }]; } },

    // ===== ELEMENTO — PLANTA (veneno, raízes e vitalidade) =====
    { id: 'planta_semente', kind: 'element', element: 'planta', natures: ['dmg', 'debuff'], name: "Semente Venenosa", icon: "🌱", desc: "Ao usar, envenena o alvo com toxina potente (5 de veneno) por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'toxic', target: 'enemy', value: 5, duration: dur(skill) }]; } },
    { id: 'planta_esporas', kind: 'element', element: 'planta', natures: ['dmg', 'debuff'], name: "Esporos Tóxicos", icon: "🍄", desc: "Ao usar, envenena o alvo e o enfraquece (-8 ATK) por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'toxic', target: 'enemy', value: 4, duration: dur(skill) }, { type: 'weak', target: 'enemy', value: 8, duration: dur(skill) }]; } },
    { id: 'planta_folhas', kind: 'element', element: 'planta', natures: ['heal', 'buff'], name: "Ervas Purificantes", icon: "🍂", desc: "Ao usar, remove todos os debuffs do time (incluindo veneno) e regenera 2 HP/s por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'cleanse', target: 'self' }, { type: 'regen', target: 'self', value: 2, every: 1, duration: dur(skill) }]; } },
    { id: 'planta_ocorrendo', kind: 'element', element: 'planta', natures: ['dmg', 'debuff'], name: "Raízes Prendentes", icon: "🌿", desc: "Ao usar, impede a troca do alvo, o enfraquece (-8 ATK) e o envenena por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'noswitch', target: 'enemy', duration: dur(skill) }, { type: 'weak', target: 'enemy', value: 8, duration: dur(skill) }, { type: 'toxic', target: 'enemy', value: 2, duration: dur(skill) }]; } },
    { id: 'planta_absorto', kind: 'element', element: 'planta', natures: ['dmg', 'debuff'], name: "Parasita de Seiva", icon: "🌺", desc: "Ao usar, drena 40% do ATK e envenena o alvo por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'drain', target: 'enemy', atkPercent: 40, percent: 50 }, { type: 'toxic', target: 'enemy', value: 4, duration: dur(skill) }]; } },
    { id: 'planta_casca', kind: 'element', element: 'planta', natures: ['buff'], name: "Casca Viva", icon: "🌳", desc: "Ao usar, ganha escudo, +6 de ATK e +12% de esquiva por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'shield', target: 'self', duration: dur(skill) }, { type: 'stat', stat: 'atk', value: 6, target: 'self', duration: dur(skill) }, { type: 'stat', stat: 'eva', value: 12, target: 'self', duration: dur(skill) }]; } },

    // ===== ELEMENTO — VENTO (empurrão, velocidade e cortes) =====
    { id: 'vento_rajada', kind: 'element', element: 'vento', natures: ['dmg', 'debuff'], name: "Rajada Expulsiva", icon: "🌬️", desc: "Ao usar, empurra o inimigo da frente para fora de campo (repel) e devolve 10 de energia.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'repel', target: 'enemy' }, { type: 'energy', target: 'self', value: 10 }]; } },
    { id: 'vento_velo', kind: 'element', element: 'vento', natures: ['dmg'], name: "Vendaval Cortante", icon: "🪶", desc: "Ao usar, empurra o inimigo da frente e reduz o ATK do alvo em 8.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'repel', target: 'enemy' }, { type: 'stat', stat: 'atk', value: -8, target: 'enemy', duration: dur(skill) }]; } },
    { id: 'vento_typhoon', kind: 'element', element: 'vento', natures: ['buff'], name: "Dança do Tufão", icon: "🌪️", desc: "Ao usar, ganha +20% de esquiva e +10% de crítico por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'eva', value: 20, target: 'self', duration: dur(skill) }, { type: 'stat', stat: 'crit', value: 10, target: 'self', duration: dur(skill) }]; } },
    { id: 'vento_alcance', kind: 'element', element: 'vento', natures: ['dmg', 'debuff'], name: "Lâmina de Ar", icon: "🍃", desc: "Ao usar, enfraquece o alvo (-9 ATK) e reduz seu crítico em 15 por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'weak', target: 'enemy', value: 9, duration: dur(skill) }, { type: 'stat', stat: 'crit', value: -15, target: 'enemy', duration: dur(skill) }]; } },
    { id: 'vento_sobrecarga', kind: 'element', element: 'vento', natures: ['buff'], name: "Corrente Ascendente", icon: "🌀", desc: "Ao usar, ganha +16 de energia e a equipe ganha Pressa breve.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'energy', target: 'self', value: 16 }, { type: 'haste', target: 'self', duration: dur(skill, 3) }]; } },
    { id: 'vento_brisa', kind: 'element', element: 'vento', natures: ['dmg', 'buff'], name: "Brisa Cortante", icon: "🍃", desc: "Ao usar, causa 30% do ATK e ganha +12% de crítico por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'damage', target: 'enemy', atkPercent: 30, source: '🍃 brisa' }, { type: 'stat', stat: 'crit', value: 12, target: 'self', duration: dur(skill) }]; } },

    // ===== ELEMENTO — TERRA (atordoamento, defesa e ruptura) =====
    { id: 'terra_pedra', kind: 'element', element: 'terra', natures: ['buff', 'heal'], name: "Pele de Pedra", icon: "🪨", desc: "Ao usar, ganha Muralha pesada: cada golpe recebido reduz 9 de dano (até 65%) e recupera 2 HP.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'bulwark', target: 'self', duration: dur(skill), reducePerHit: 9, maxStacks: 5, maxReduce: 65, healPerHit: 2 }]; } },
    { id: 'terra_fraqueza', kind: 'element', element: 'terra', natures: ['dmg', 'debuff'], name: "Fissura", icon: "⛰️", desc: "Ao usar, o alvo fica Vulnerável e com a esquiva reduzida em 15 por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'vulnerable', target: 'enemy', duration: dur(skill) }, { type: 'stat', stat: 'eva', value: -15, target: 'enemy', duration: dur(skill) }]; } },
    { id: 'terra_impacto', kind: 'element', element: 'terra', natures: ['dmg'], name: "Terremoto", icon: "🌋", desc: "Ao usar, atordoa o alvo e causa 12% de Ferida.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stun', target: 'enemy', duration: durStun(skill) }, { type: 'wound', target: 'enemy', percent: 12 }]; } },
    { id: 'terra_pedregosa', kind: 'element', element: 'terra', natures: ['buff'], name: "Armadura Rochosa", icon: "🗿", desc: "Ao usar, ganha Muralha (reduz o dano por golpe) e um escudo.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'bulwark', target: 'self', duration: dur(skill), reducePerHit: 6, maxStacks: 4, maxReduce: 40, healPerHit: 1 }, { type: 'shield', target: 'self', duration: dur(skill) }]; } },
    { id: 'terra_convergente', kind: 'element', element: 'terra', natures: ['dmg', 'debuff'], name: "Peso da Montanha", icon: "🏔️", desc: "Ao usar, impede a troca do alvo e o exila para o Limbo por 4s, onde sofre dano a cada segundo (exige custo ≥ 20E).", minCost: 20, apply(skill) { skill.effects = [...(skill.effects || []), { type: 'noswitch', target: 'enemy', duration: dur(skill) }, { type: 'limbo', target: 'enemy', duration: 4 }]; } },
    { id: 'terra_seiva', kind: 'element', element: 'terra', natures: ['heal'], name: "Seiva Mineral", icon: "💠", desc: "Ao usar, cura 16 HP em si e ganha um escudo.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal', target: 'self', value: 16 }, { type: 'shield', target: 'self', duration: dur(skill) }]; } },

    // ===== ELEMENTO — TREVAS (maldição, dreno e medo) =====
    { id: 'trevas_maldicao', kind: 'element', element: 'trevas', natures: ['dmg', 'debuff'], name: "Maldição Sombria", icon: "🌘", desc: "Ao usar, amaldiçoa o alvo (energia rende 50% menos) e reduz seu ATK em 8 por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'curse', target: 'enemy', duration: dur(skill) }, { type: 'weak', target: 'enemy', value: 8, duration: dur(skill) }]; } },
    { id: 'trevas_nevoa', kind: 'element', element: 'trevas', natures: ['dmg'], name: "Abraço das Sombras", icon: "🌑", desc: "Ao usar, soma +10% de dano pela vida perdida do alvo e rouba 35% do dano causado em vida.", apply(skill) { skill.missingHp = Math.max(0, (Number(skill.missingHp) || 0) + 0.10); skill.effects = [...(skill.effects || []), { type: 'lifesteal', percent: 35, floor1: true }]; } },
    { id: 'trevas_veu', kind: 'element', element: 'trevas', natures: ['buff'], name: "Véu de Trevas", icon: "🌫️", desc: "Ao usar, o time fica Intangível por 3s a 5s (conforme o custo) e o alvo é enfraquecido (-8 ATK).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'intangible', target: 'self', duration: durIntangible(skill) }, { type: 'weak', target: 'enemy', value: 8, duration: dur(skill) }]; } },
    { id: 'trevas_fractal', kind: 'element', element: 'trevas', natures: ['dmg', 'debuff'], name: "Terror Paralisante", icon: "🕸️", desc: "Ao usar, impede a troca por mais tempo e aplica medo (reduz crítico).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'noswitch', target: 'enemy', duration: dur(skill) }, { type: 'stat', stat: 'crit', value: -15, target: 'enemy', duration: dur(skill) }]; } },
    { id: 'trevas_silencioso', kind: 'element', element: 'trevas', natures: ['dmg', 'debuff'], name: "Selo Profano", icon: "🚫", desc: "Ao usar, o alvo não pode receber buffs por 8s+ e sua regeneração de energia fica travada.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'nobuffs', target: 'enemy', duration: dur(skill) }, { type: 'energylock', target: 'enemy', duration: dur(skill, 3) }]; } },
    { id: 'trevas_abyssal', kind: 'element', element: 'trevas', natures: ['dmg', 'debuff'], name: "Toque do Abismo", icon: "🕳️", desc: "Ao usar, drena metade do custo da habilidade (até 50) de energia do alvo e reduz seu ATK em 8 por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'steal_energy', target: 'enemy', value: halfCostDrain(skill) }, { type: 'weak', target: 'enemy', value: 8, duration: dur(skill) }]; } },
    { id: 'trevas_sombra', kind: 'element', element: 'trevas', natures: ['heal'], name: "Sombra Reconfortante", icon: "🌒", desc: "Ao usar, drena 8 de vida do alvo, remove os debuffs do time e o enfraquece (-8 ATK) por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'drain', target: 'enemy', value: 8, percent: 100 }, { type: 'cleanse', target: 'self' }, { type: 'weak', target: 'enemy', value: 8, duration: dur(skill) }]; } },
    { id: 'trevas_imortal', kind: 'element', element: 'trevas', natures: ['buff', 'heal'], name: "Imortalidade Sombria", icon: "💀", desc: "Ao usar, o time ganha Imortalidade por 3 a 6 segundos conforme o custo da habilidade (1x por batalha, por lutador; Dispel remove).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'immortal', target: 'self', duration: durCap(skill, 3, 6) }]; } },

    // ===== ELEMENTO — LUZ (purificação, proteção e bênção) =====
    { id: 'luz_atena', kind: 'element', element: 'luz', natures: ['heal', 'debuff'], name: "Clarão Purificador", icon: "🌟", desc: "Ao usar, cura 14 HP em si, remove os debuffs do time e dissipa os buffs do inimigo.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal', target: 'self', value: 14 }, { type: 'cleanse', target: 'self' }, { type: 'dispel', target: 'enemy' }]; } },
    { id: 'luz_imagem', kind: 'element', element: 'luz', natures: ['buff', 'heal'], name: "Égide Sagrada", icon: "✨", desc: "Ao usar, ganha um escudo e 50% de resistência a crítico por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'shield', target: 'self', duration: dur(skill) }, { type: 'crit_resist', target: 'self', value: 50, duration: dur(skill) }]; } },
    { id: 'luz_final', kind: 'element', element: 'luz', natures: ['heal'], name: "Milagre", icon: "🕯️", desc: "Ao usar, marca Renascimento no time: se alguém cair, volta com 12% da vida (1x por batalha, por lutador) (exige custo ≥ 40E).", minCost: 40, apply(skill) { skill.effects = [...(skill.effects || []), { type: 'revive', target: 'self', value: 12 }]; } },
    { id: 'luz_fidelidade', kind: 'element', element: 'luz', natures: ['heal', 'buff'], name: "Pacto Protetor", icon: "🛡️", desc: "Ao usar, parte do dano dos aliados é redirecionada para você e a equipe regenera 2 HP/s.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'protector', target: 'self', duration: dur(skill), share: 0.4, reduce: 0.25 }, { type: 'regen', target: 'self', duration: dur(skill), value: 2, every: 1 }]; } },
    { id: 'luz_absoluta', kind: 'element', element: 'luz', natures: ['heal', 'buff'], name: "Aurora Radiante", icon: "🌞", desc: "Ao usar, cura 14 HP de cada aliado e concede +14 de energia à equipe (exige custo ≥ 40E).", minCost: 40, apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal_team', target: 'self', value: 14 }, { type: 'energy', target: 'self', value: 14 }]; } },
    { id: 'luz_julgamento', kind: 'element', element: 'luz', natures: ['dmg'], name: "Julgamento", icon: "⚖️", desc: "Golpe de 40% do ATK que ignora defesas e garante o acerto da equipe.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'damage', target: 'enemy', atkPercent: 40, pierce: true, source: '⚖️ julgamento' }, { type: 'focus', target: 'self', duration: dur(skill) }]; } },
    { id: 'luz_anatema', kind: 'element', element: 'luz', natures: ['debuff'], name: "Anátema Luminoso", icon: "🔆", desc: "Ao usar, cega o alvo (-15 de crítico), reduz seu ATK em 8 e trava seus buffs por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'crit', value: -15, target: 'enemy', duration: dur(skill) }, { type: 'stat', stat: 'atk', value: -8, target: 'enemy', duration: dur(skill) }, { type: 'nobuffs', target: 'enemy', duration: dur(skill) }]; } },

    // ===== ELEMENTO — NEUTRO (adaptação, cópia e versatilidade) =====
    { id: 'neutro_absorto', kind: 'element', element: 'neutro', natures: ['buff'], name: "Adaptação Tática", icon: "🔁", desc: "Ao usar, ganha escudo, +16% de esquiva e +8 de energia.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'shield', target: 'self', duration: dur(skill) }, { type: 'stat', stat: 'eva', value: 16, target: 'self', duration: dur(skill) }, { type: 'energy', target: 'self', value: 8 }]; } },
    { id: 'neutro_rastro', kind: 'element', element: 'neutro', natures: ['dmg', 'debuff'], name: "Mimetismo Ofensivo", icon: "🍃", desc: "Ao usar, aplica Vulnerável e enfraquece o alvo (-8 ATK) por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'vulnerable', target: 'enemy', duration: dur(skill) }, { type: 'weak', target: 'enemy', value: 8, duration: dur(skill) }]; } },
    { id: 'neutro_fluxo', kind: 'element', element: 'neutro', natures: ['heal', 'buff'], name: "Equilíbrio Perfeito", icon: "🌊", desc: "Ao usar, troca todos os buffs e debuffs entre você e o inimigo (os dele vêm para você e os seus vão para ele), devolvendo 14 de energia.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'invert_buffs', target: 'enemy' }, { type: 'energy', target: 'self', value: 14 }]; } },
    { id: 'neutro_pressao', kind: 'element', element: 'neutro', natures: ['buff'], name: "Mimetismo Defensivo", icon: "🛡️", desc: "Ao usar, entra em contra-ataque (devolve dano recebido + 50% do seu ATK) e ganha um escudo por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'counter', target: 'self', duration: dur(skill), value: 10, reflectAtk: 0.5 }, { type: 'shield', target: 'self', duration: dur(skill) }]; } },
    { id: 'neutro_muralha', kind: 'element', element: 'neutro', natures: ['dmg'], name: "Instinto Camaleão", icon: "🎯", desc: "Ao usar, invoca um boneco assistente que ataca junto e ganha +12% de crítico.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'summon', target: 'self', name: 'Eco', icon: '🔁', mode: 'assist', atkPercent: 40, attacks: 3, duration: 12 }, { type: 'stat', stat: 'crit', value: 12, target: 'self', duration: dur(skill) }]; } },
    { id: 'neutro_eco', kind: 'element', element: 'neutro', natures: ['debuff'], name: "Eco Enfraquecedor", icon: "🌀", desc: "Ao usar, reduz o ATK em 8 e o crítico em 12 do oponente e trava a regeneração dele.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'atk', value: -8, target: 'enemy', duration: dur(skill) }, { type: 'stat', stat: 'crit', value: -12, target: 'enemy', duration: dur(skill) }, { type: 'energylock', target: 'enemy', duration: dur(skill, 3) }]; } },

    // ===== EXTRAS CRIATIVOS (novos despertares por tipo) =====
    { id: 'golpe_execucao', kind: 'dmg', name: "Execução", icon: "🗡️", desc: "Ao acertar, causa Sangramento persistente no alvo por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'bleed', target: 'enemy', value: 2, atkPercent: 12, duration: dur(skill), every: 1, selfPct: 20 }]; } },
    { id: 'golpe_recuo', kind: 'dmg', name: "Golpe Aprisionante", icon: "⛓️", desc: "Ao acertar, impede o alvo de trocar por mais tempo e reduz seu ATK em 7 (exige custo ≥ 20E).", minCost: 20, apply(skill) { skill.effects = [...(skill.effects || []), { type: 'noswitch', target: 'enemy', duration: dur(skill) }, { type: 'stat', stat: 'atk', value: -7, target: 'enemy', duration: dur(skill) }]; } },
    // Bônus de dano da ficha SOMAM com o despertar — nunca "o mais forte vence".
    { id: 'golpe_juizo', kind: 'dmg', name: "Sentença", icon: "⚖️", desc: "Ao acertar, soma +12% de Juízo: dano extra igual a essa fração da vida que o alvo já perdeu (30% contra chefes).", apply(skill) { skill.missingHp = Math.max(0, (Number(skill.missingHp) || 0) + 0.12); } },
    { id: 'golpe_bruto', kind: 'dmg', name: "Ariete", icon: "💪", desc: "Torna o golpe Bruto: não critica nem gera caixas, mas soma +30% do ATK por golpe e acerta mesmo na esquiva (se já era bruto, o bônus soma).", apply(skill) { skill.bruto = true; skill.brutoAtk = Math.min(1, Math.max(0, Number(skill.brutoAtk) || 0) + 0.30); } },
    { id: 'cura_renascimento', kind: 'heal', name: "Último Fôlego", icon: "🕊️", desc: "Ao usar, cura 16 HP de cada aliado vivo e ganha Guarda (metade do dano) por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal_team', target: 'self', value: 16 }, { type: 'guard', target: 'self', duration: dur(skill) }]; } },
    { id: 'cura_dron', kind: 'heal', name: "Drones de Cura", icon: "🤖", desc: "Ao usar, invoca um drone de suporte que concede regeneração à equipe enquanto ativo.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'summon', target: 'self', name: 'Drone Cura', icon: '💚', mode: 'buff', duration: 12, buff: {"stats":{},"mult":{"regen":1}} }, { type: 'regen', target: 'self', duration: dur(skill), value: 2, every: 1 }]; } },
    { id: 'buff_caixa', kind: 'buff', name: "Presente Tático", icon: "🎁", desc: "Ao usar, invoca uma Caixa Surpresa no campo.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'box', target: 'self', count: 1 }]; } },
    { id: 'buff_drone', kind: 'buff', name: "Sentinela", icon: "🛰️", desc: "Ao usar, invoca um boneco que revida quando você é atingido.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'summon', target: 'self', name: 'Sentinela', icon: '🛰️', mode: 'retaliate', atkPercent: 45, attacks: 3, duration: 12 }]; } },
    { id: 'debuff_controle', kind: 'debuff', name: "Colapso Mental", icon: "😵‍💫", desc: "Ao acertar, drena metade do custo da habilidade (até 50) de energia do alvo e reduz seu crítico em 15 (exige custo ≥ 20E).", minCost: 20, apply(skill) { skill.effects = [...(skill.effects || []), { type: 'freeze_half', target: 'enemy', value: halfCostDrain(skill) }, { type: 'stat', stat: 'crit', value: -15, target: 'enemy', duration: dur(skill) }]; } },
    { id: 'debuff_caixa_armadilha', kind: 'debuff', name: "Armadilha Surpresa", icon: "🪤", desc: "Ao usar, invoca uma Caixa Surpresa e reduz o ATK do alvo em 7 por 8s+ (conforme o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'box', target: 'self', count: 1 }, { type: 'stat', stat: 'atk', value: -7, target: 'enemy', duration: dur(skill) }]; } },
    ...CLASS_EXTRAS,
    ...PARTIAL_EXTRAS,
    ...TOTAL_EXTRAS,
    ...ROLE_EXTRAS,
    ...ELEMENT_EXTRAS
];

export function awakenDurationInfo(awaken, skill) {
    if (!awaken || !skill) return '';
    try {
        const base = { cost: Number(skill.cost) || 10, type: skill.type, mult: Number(skill.mult) || 0, effects: JSON.parse(JSON.stringify(skill.effects || [])) };
        const out = awaken.apply(base) || base;
        const durs = [...new Set((out.effects || []).map(e => Number(e?.duration)).filter(n => Number.isFinite(n) && n > 0))];
        if (!durs.length) return '';
        if (durs.length === 1) return durs[0] + 's';
        return durs.sort((a,b)=>a-b).join('/') + 's';
    } catch { return ''; }
}

export function applyAwake(entry, fighter) {
    const aw = entry?.awake;
    if (!aw) return fighter;
    for (const [slot, id] of Object.entries(aw)) {
        const i = Number(slot);
        const def = AWAKENING(id);
        const skill = Number.isInteger(i) ? fighter?.skills?.[i] : null;
        if (!skill || !def) continue;
        if (skill.awake === id) continue;                           // idempotente: uma vez por habilidade
        // Vingança de saves antigos continua valendo (e é avisada na ficha) mesmo em skill sem dano.
        if (!awakePool(skill, fighter).includes(def) && !VENGEANCE_IDS.has(id)) continue;
        def.apply(skill);
        skill.awake = id;
    }
    return fighter;
}
