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
//       • ATAQUE | CURA | BUFF | DEBUFF | ROUBO — tipo DA HABILIDADE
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
const dur = (skill, min = 5) => {
    const cost = Number(skill?.cost) || 10;
    return min + Math.max(0, Math.floor((cost - 10) / 25));
};
// Duração escalada pelo custo, mas com teto (ex.: imortalidade de 4 a 8s).
const durCap = (skill, min, max) => Math.min(max, dur(skill, min));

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
    const hasForm = (skill?.effects || []).some(e => e && e.type === 'transform' && e.form);
    if (hasForm) out.push(...AWAKENINGS.filter(a => a.kind === 'transform'));
    const seen = new Set();
    return out.filter(a => {
        if (seen.has(a.id)) return false;
        seen.add(a.id);
        return !a.when || a.when(skill, char);   // ex.: Vingança só em habilidade de dano
    });
};

// ---------- pool diverso e criativo: sem efeitos repetidos no mesmo grupo e sem repetição entre grupos que coexistem no pool ----------
export const AWAKENINGS = [

    // ===== UNIVERSAL (vale para qualquer habilidade) =====
    { id: 'universal_eficiencia', kind: 'universal', name: "Eficiência", icon: "🍃", desc: "A habilidade custa 25% a menos de energia (ex.: 40E → 30E).", apply(skill) { skill.cost = Math.max(1, Math.floor((Number(skill.cost) || 0) * 0.75)); } },
    { id: 'universal_foco', kind: 'universal', name: "Foco Absoluto", icon: "🎯", desc: "Por alguns segundos, toda a equipe acerta com 100% de certeza (ignora esquiva).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'focus', target: 'self', duration: dur(skill, 4) }]; } },
    { id: 'universal_eficiencia_team', kind: 'universal', name: "Sinergia Eficiente", icon: "⚡", desc: "Por alguns segundos, as habilidades dos aliados custam 25% a menos de energia.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'efficiency', target: 'self', value: 25, duration: dur(skill, 6) }]; } },
    // Vale para QUALQUER natureza (dano, cura, buff, debuff): o gatilho é a queda do alvo, não o tipo de golpe.
    // Soma com o Ceifador configurado na ficha — nunca substitui.
    { id: 'universal_ceifador', kind: 'universal', name: "Ceifador", icon: "💀", desc: "Ao derrotar um alvo com esta habilidade, ganha +20 de energia e estende em +3s todos os seus buffs ativos. Soma com o Ceifador da ficha.", apply(skill) {
        skill.reaperEnergy = Math.max(0, (Number(skill.reaperEnergy) || 0) + 20);
        skill.reaperDuration = Math.max(0, (Number(skill.reaperDuration) || 0) + 3);
    } },

    // ===== TRANSFORMAÇÃO (skill que contém transformação parcial) =====
    { id: 'desperta_vigor', kind: 'transform', name: "Forma Duradoura", icon: "💫", desc: "A forma dura +50% de tempo.", apply(skill) { for (const e of skill.effects || []) if (e?.type === 'transform') e.duration = Math.round((Number(e.duration) || 10) * 1.5); } },
    { id: 'desperta_cascalho', kind: 'transform', name: "Pele Reforçada", icon: "🧱", desc: "Na forma, você recebe -15% de dano.", apply(skill) { for (const e of skill.effects || []) if (e?.type === 'transform' && e.form) { e.form.mult = { ...(e.form.mult || {}), taken: Math.round(((Number(e.form.mult?.taken) || 1) * 0.85) * 100) / 100 }; } } },
    { id: 'desperta_sangue', kind: 'transform', name: "Garras Afiadas", icon: "🪨", desc: "Na forma, você ganha +5 de ATK.", apply(skill) { for (const e of skill.effects || []) if (e?.type === 'transform' && e.form) { e.form.stats = { ...(e.form.stats || {}), atk: ((Number(e.form.stats?.atk) || 0) + 5) }; } } },
    { id: 'desperta_evasivo', kind: 'transform', name: "Forma Ágil", icon: "💨", desc: "Na forma, você ganha +15% de esquiva.", apply(skill) { for (const e of skill.effects || []) if (e?.type === 'transform' && e.form) { e.form.stats = { ...(e.form.stats || {}), eva: ((Number(e.form.stats?.eva) || 0) + 15) }; } } },
    { id: 'desperta_raiva', kind: 'transform', name: "Explosão de Entrada", icon: "💥", desc: "Ao entrar na forma, ganha +25 de energia.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'energy', target: 'self', value: 25 }]; } },
    { id: 'desperta_aura', kind: 'transform', name: "Renascimento da Forma", icon: "✨", desc: "Ao entrar na forma, ganha Renascimento: se cair, volta com 30% da vida (1x por batalha).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'revive', target: 'self', value: 30 }]; } },
    { id: 'desperta_veia', kind: 'transform', name: "Instinto Predat?rio", icon: "??", desc: "Habilidades da forma drenam 40% do dano causado.", apply(skill) { for (const e of skill.effects || []) if (e?.type === 'transform' && e.form?.skills) { for (const k of Object.keys(e.form.skills)) { const sk = e.form.skills[k]; sk.effects = [...(sk?.effects || []), { type: 'lifesteal', percent: 40, floor1: true }]; } } } },

    // ===== ROUBO (skills com "steal") =====
    { id: 'roubo_estendido', kind: 'steal', name: "Roubo Prolongado", icon: "⏳", desc: "A habilidade roubada/copiada dura 5s a mais (12s → 17s).", apply(skill) { if (skill.steal) skill.steal.duration = (Number(skill.steal.duration) || 12) + 5; } },
    { id: 'copia_tentadora', kind: 'steal', name: "Cópia Eficiente", icon: "🎟️", desc: "A habilidade copiada custa 35% a menos (antes, 25%).", apply(skill) { /* tratado no roubo (steal.js) pelo despertar da skill */ } },
    { id: 'casamento_mental', kind: 'steal', name: "Saque de Energia", icon: "✦", desc: "Ao roubar/copiar, drena 12 de energia do alvo.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'steal_energy', target: 'enemy', value: 12 }]; } },
    { id: 'predador', kind: 'steal', name: "Predador", icon: "🦷", desc: "A habilidade roubada/copiada ataca com a tipagem e o papel do dono original.", apply(skill) { /* verificado em steal.js (clone recebe castRole/castTypes) e em skill.js (strike usa-os) */ } },
    { id: 'steal_razao', kind: 'steal', name: "Roubo Revigorante", icon: "🌀", desc: "Ao roubar/copiar, drena 8 de energia do alvo e cura 8 HP em si.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'steal_energy', target: 'enemy', value: 8 }, { type: 'heal', target: 'self', value: 8 }]; } },
    { id: 'steal_abssurdo', kind: 'steal', name: "Cópia Caótica", icon: "🎁", desc: "Ao roubar/copiar, invoca uma Caixa Surpresa no campo.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'box', target: 'self', count: 1 }]; } },
    { id: 'steal_desperto', kind: 'steal', name: "Roubo Calculista", icon: "🔮", desc: "Ao roubar/copiar, trava a regeneração de energia do alvo por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'energylock', target: 'enemy', duration: dur(skill, 3) }]; } },

    // ===== ATAQUE (skills de dano) =====
    { id: 'golpe_pesado', kind: 'dmg', name: "Golpe Pesado", icon: "🔨", desc: "O multiplicador da habilidade sobe +0,20 (dano bruto).", apply(skill) { skill.mult = Math.round((Number(skill.mult) || 0) * 10 + 2) / 10; } },
    { id: 'marca_predador', kind: 'dmg', name: "Marca do Predador", icon: "🎯", desc: "Ao acertar, o alvo fica Vulnerável por alguns segundos (recebe +50% de dano).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'vulnerable', target: 'enemy', duration: dur(skill) }]; } },
    { id: 'sangria', kind: 'dmg', name: "Sangria", icon: "🩸", desc: "Roubo de vida: cura 40% do dano causado (mín. 1).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'lifesteal', percent: 40, floor1: true }]; } },
    { id: 'golpe_atonal', kind: 'dmg', name: "Impacto Atordoante", icon: "💥", desc: "Ao acertar, atordoa o alvo (stun escala com o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stun', target: 'enemy', duration: dur(skill, 2) }]; } },
    { id: 'golpe_relâmpago', kind: 'dmg', name: "Golpe Paralisante", icon: "⚡", desc: "Ao acertar, aplica Choque (dano contínuo e trava energia).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'shock', target: 'enemy', duration: dur(skill), every: 2, lock: 1, damage: 1 }]; } },
    { id: 'golpe_fiador', kind: 'dmg', name: "Golpe Drenante", icon: "🔋", desc: "Ao acertar, drena a vida do alvo (dreno direto: 8 de dano, cura 30% do causado).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'drain', target: 'enemy', value: 8, percent: 30 }]; } },
    { id: 'golpe_ruptura', kind: 'dmg', name: "Ruptura de Mira", icon: "💢", desc: "Ao acertar, reduz a esquiva do alvo em 20 pontos por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'eva', value: -20, target: 'enemy', duration: dur(skill) }]; } },
    { id: 'golpe_presas', kind: 'dmg', name: "Golpe em Chamas", icon: "🔥", desc: "Ao acertar, incendeia o alvo (chamas: dano contínuo, apaga escudos e impede cura).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'flames', target: 'enemy', value: 1, duration: dur(skill), every: 1 }]; } },
    { id: 'golpe_maindrico', kind: 'dmg', name: "Quebra-Guarda", icon: "🦾", desc: "Ao acertar, enfraquece o alvo (-6 de ATK) por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'weak', target: 'enemy', value: 6, duration: dur(skill) }]; } },
    { id: 'golpe_toxico', kind: 'dmg', name: "Lâmina Tóxica", icon: "☠️", desc: "Ao acertar, envenena o alvo por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'toxic', target: 'enemy', value: 2, duration: dur(skill) }]; } },

    // ===== CURA (skills de cura) =====
    { id: 'mao_abençoada', kind: 'heal', name: "Mão Abençoada", icon: "🙏", desc: "Cura adicional igual a 25% da vida máxima de quem usa.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal_max', target: 'self', value: 25 }]; } },
    { id: 'espirito_suporte', kind: 'heal', name: "Bênção Protetora", icon: "🔰", desc: "Ao usar, ganha um escudo que bloqueia o próximo golpe.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'shield', target: 'self', duration: dur(skill) }]; } },
    { id: 'guarda_sagrada', kind: 'heal', name: "Guarda Sagrada", icon: "🛡️", desc: "Ao usar, reduz pela metade o dano recebido por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'guard', target: 'self', duration: dur(skill) }]; } },
    { id: 'protetor', kind: 'heal', name: "Voto de Proteção", icon: "🤝", desc: "Ao usar, parte do dano dos aliados é redirecionada para você por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'protector', target: 'self', duration: dur(skill), share: 0.5, reduce: 0.3 }]; } },
    { id: 'cura_perseveranca', kind: 'heal', name: "Cura em Grupo", icon: "💞", desc: "A cura também restaura 8 HP de cada aliado vivo.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal_team', target: 'self', value: 8 }]; } },
    { id: 'cura_guerreiro', kind: 'heal', name: "Bálsamo de Batalha", icon: "⚔️", desc: "Ao usar, ganha +3 de ATK por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'atk', value: 3, target: 'self', duration: dur(skill) }]; } },
    { id: 'cura_zelo', kind: 'heal', name: "Cura Contínua", icon: "🌱", desc: "Ao usar, regenera 2 HP por segundo na equipe por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'regen', target: 'self', duration: dur(skill), value: 2, every: 2 }]; } },
    { id: 'cura_sombra', kind: 'heal', name: "Purificação Vital", icon: "🌿", desc: "Ao usar, remove todos os seus debuffs (incluindo veneno).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'cleanse', target: 'self' }]; } },
    { id: 'cura_dispersao', kind: 'heal', name: "Sacrifício Curativo", icon: "🥀", desc: "Ao usar, cura 12 HP em si mas sofre 4 de dano direto (troca arriscada).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal', target: 'self', value: 12 }, { type: 'damage', target: 'self', value: 4, nonlethal: true, source: '💢 sacrifício' }]; } },

    // ===== BUFF (skills de buff) =====
    { id: 'aura_estendida', kind: 'buff', name: "Ressonância", icon: "✨", desc: "Todos os efeitos da habilidade duram 30% mais.", apply(skill) { scaleDuration(skill, 1.3); } },
    { id: 'solidez', kind: 'buff', name: "Fervor Ofensivo", icon: "⚔️", desc: "Ao usar, ganha +4 de ATK por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'atk', value: 4, target: 'self', duration: dur(skill) }]; } },
    { id: 'barreira', kind: 'buff', name: "Barreira Arcana", icon: "🔰", desc: "Ao usar, ganha um escudo que bloqueia o próximo golpe.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'shield', target: 'self', duration: dur(skill) }]; } },
    { id: 'aura_vital', kind: 'buff', name: "Inspiração", icon: "🔋", desc: "Ao usar, ganha +10 de energia.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'energy', target: 'self', value: 10 }]; } },
    { id: 'muralha_viva', kind: 'buff', name: "Fortificação", icon: "🧱", desc: "Ao usar, ganha Muralha: cada golpe recebido reduz o dano sofrido.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'bulwark', target: 'self', duration: dur(skill), reducePerHit: 10, maxStacks: 5, maxReduce: 50, dmgPerHit: 5, healPerHit: 2 }]; } },
    { id: 'purificacao', kind: 'buff', name: "Purificação", icon: "🌿", desc: "Ao usar, remove todos os seus debuffs (incluindo veneno).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'cleanse', target: 'self' }]; } },
    { id: 'ruptura', kind: 'buff', name: "Sabotagem", icon: "🧹", desc: "Ao usar, reduz o ATK e o crítico do oponente por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'atk', value: -5, target: 'enemy', duration: dur(skill) }, { type: 'stat', stat: 'crit', value: -10, target: 'enemy', duration: dur(skill) }]; } },
    { id: 'aura_velo', kind: 'buff', name: "Passo Leve", icon: "🪶", desc: "Ao usar, ganha +15% de esquiva por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'eva', value: 15, target: 'self', duration: dur(skill) }]; } },
    { id: 'aura_sabia', kind: 'buff', name: "Cadência", icon: "🧠", desc: "Ao usar, a equipe ganha Pressa por alguns segundos (energia 2x).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'haste', target: 'self', duration: dur(skill) }]; } },
    { id: 'aura_guardiao', kind: 'buff', name: "Forma Etérea", icon: "👻", desc: "Ao usar, fica Intangível por 2s (imune a dano e interrupções).", minCost: 40, apply(skill) { skill.effects = [...(skill.effects || []), { type: 'intangible', target: 'self', duration: 2 }]; } },
    { id: 'aura_reflexo', kind: 'buff', name: "Postura de Retaliação", icon: "🔄", desc: "Ao usar, entra em contra-ataque por alguns segundos: recebe menos dano e devolve parte do dano recebido somado a 40% do seu ATK.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'counter', target: 'self', duration: dur(skill), value: 10, reflectAtk: 0.4 }]; } },
    { id: 'aura_reflete', kind: 'buff', name: "Reflexão Reversa", icon: "🪞", desc: "Ao usar, reflete 30% do dano que a equipe sofreria ao inimigo, mas causa apenas 70% do dano enquanto ativo.", minCost: 40, apply(skill) { skill.effects = [...(skill.effects || []), { type: 'protector_inverse', target: 'self', duration: dur(skill), share: 0.3 }]; } },
    { id: 'aura_antidote', kind: 'buff', name: "Tônico Revigorante", icon: "🧪", desc: "Ao usar, cura 10 HP e ganha +8 de energia.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal', target: 'self', value: 10 }, { type: 'energy', target: 'self', value: 8 }]; } },
    { id: 'alento', kind: 'buff', name: "Alento Coletivo", icon: "💚", desc: "Ao usar, cura 6 HP de cada aliado vivo.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal_team', target: 'self', value: 6 }]; } },
    { id: 'aura_persa', kind: 'buff', name: "Vigor Renovador", icon: "🌸", desc: "Ao usar, regenera 2 HP por segundo por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'regen', target: 'self', duration: dur(skill), value: 2, every: 2 }]; } },

    // ===== DEBUFF (skills de debuff) =====
    { id: 'maldicao_profunda', kind: 'debuff', name: "Maldição Prolongada", icon: "⏳", desc: "Todos os efeitos da habilidade duram 20% mais.", apply(skill) { scaleDuration(skill, 1.20); } },
    { id: 'debilidade', kind: 'debuff', name: "Debilidade", icon: "💀", desc: "Ao acertar, reduz o ATK do alvo em 4 por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'atk', value: -4, target: 'enemy', duration: dur(skill) }]; } },
    { id: 'selo_ferro', kind: 'debuff', name: "Selo de Contenção", icon: "⛓️", desc: "Ao acertar, impede o alvo de trocar por 4s e trava sua energia por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'noswitch', target: 'enemy', duration: 4 }, { type: 'energylock', target: 'enemy', duration: dur(skill, 3) }]; } },
    { id: 'maldicao_anatema', kind: 'debuff', name: "Veneno Paralisante", icon: "🌀", desc: "Ao acertar, envenena o alvo e drena 8 de energia.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'toxic', target: 'enemy', value: 2, duration: dur(skill) }, { type: 'steal_energy', target: 'enemy', value: 8 }]; } },
    { id: 'maldicao_aturdente', kind: 'debuff', name: "Choque Atordoante", icon: "😵", desc: "Ao acertar, atordoa o alvo (stun escala com o custo).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stun', target: 'enemy', duration: dur(skill, 2) }]; } },
    { id: 'maldicao_bloqueio', kind: 'debuff', name: "Ancoragem", icon: "⚓", desc: "Ao acertar, impede o alvo de trocar de lutador por 6s.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'noswitch', target: 'enemy', duration: 6 }]; } },
    { id: 'maldicao_ignorancia', kind: 'debuff', name: "Visão Turva", icon: "😶", desc: "Ao acertar, reduz o crítico do alvo em 15 pontos por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'crit', value: -15, target: 'enemy', duration: dur(skill) }]; } },
    { id: 'maldicao_ruptura', kind: 'debuff', name: "Exposição", icon: "🌪️", desc: "Ao acertar, o alvo fica Vulnerável por alguns segundos (recebe mais dano).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'vulnerable', target: 'enemy', duration: dur(skill) }]; } },
    { id: 'maldicao_hibernacao', kind: 'debuff', name: "Colapso Energético", icon: "❄️", desc: "Ao acertar, zera a energia do alvo (exige custo ≥ 50E).", minCost: 50, apply(skill) { skill.effects = [...(skill.effects || []), { type: 'freeze_total', target: 'enemy' }]; } },
    { id: 'maldicao_exilio', kind: 'debuff', name: "Ruína", icon: "🌀", desc: "Ao acertar, causa dano direto (25% do ATK), deixa o alvo Vulnerável e reduz seu ATK (exige custo ≥ 60E).", minCost: 60, apply(skill) { skill.effects = [...(skill.effects || []), { type: 'damage', target: 'enemy', atkPercent: 25, source: '🌀 ruína' }, { type: 'vulnerable', target: 'enemy', duration: dur(skill) }, { type: 'stat', stat: 'atk', value: -4, target: 'enemy', duration: dur(skill) }]; } },

    // ===== PAPEL — HERÓI (tank) =====
    { id: 'heroi_muralha', kind: 'role', role: 'heroi', natures: ['buff', 'heal'], name: "Bastião Inabalável", icon: "🛡️", desc: "Ao usar, ganha Muralha com cura: cada golpe recebido reduz o dano e recupera vida.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'bulwark', target: 'self', duration: dur(skill), reducePerHit: 8, maxStacks: 5, maxReduce: 50, healPerHit: 2 }]; } },
    { id: 'heroi_protetor', kind: 'role', role: 'heroi', natures: ['buff', 'heal'], name: "Reflexão Heroica", icon: "🪞", desc: "Ao usar, reflete 20% do dano que a equipe sofreria ao inimigo por alguns segundos, mas causa apenas 80% do dano enquanto ativo.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'protector_inverse', target: 'self', duration: dur(skill), share: 0.2 }]; } },
    { id: 'heroi_vingador', kind: 'role', role: 'heroi', natures: ['dmg'], name: "Vingança do Guardião", icon: "🔥", desc: "Habilidade de dano ganha 0,25 de Vingança: quanto menos vida, mais dano. Só aparece em habilidades que causam dano.", when: isDamageSkill, apply(skill) { skill.vengeance = (Number(skill.vengeance) || 0) + 0.25; } },
    { id: 'heroi_nova', kind: 'role', role: 'heroi', natures: ['buff', 'heal'], name: "Chamado do Bastião", icon: "☀️", desc: "Ao usar, invoca um guardião que compartilha dano com a equipe por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'summon', target: 'self', name: 'Guardião', icon: '🛡️', mode: 'shared', hp: 20, redirect: 0.4, share: 0.5, duration: 12 }]; } },
    { id: 'heroi_fantasma', kind: 'role', role: 'heroi', natures: ['buff', 'heal'], name: "Renascimento Heroico", icon: "👻", desc: "Ao usar, marca Renascimento: se cair, volta com 25% da vida (1x por batalha).", minCost: 40, apply(skill) { skill.effects = [...(skill.effects || []), { type: 'revive', target: 'self', value: 25 }]; } },
    { id: 'heroi_evasivo', kind: 'role', role: 'heroi', natures: ['buff'], name: "Postura do Campeão", icon: "⚔️", desc: "Ao usar, entra em contra-ataque (devolve dano recebido + 40% do seu ATK) e ganha +10% de crítico por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'counter', target: 'self', duration: dur(skill), value: 10, reflectAtk: 0.4 }, { type: 'stat', stat: 'crit', value: 10, target: 'self', duration: dur(skill) }]; } },
    { id: 'heroi_escudo_impacto', kind: 'role', role: 'heroi', natures: ['dmg'], name: "Escudo de Impacto", icon: "🛡️", desc: "Ao usar, empurra o inimigo da frente e atordoa o alvo por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'repel', target: 'enemy' }, { type: 'stun', target: 'enemy', duration: dur(skill, 2) }]; } },
    { id: 'heroi_gravame', kind: 'role', role: 'heroi', natures: ['debuff'], name: "Gravame Heroico", icon: "⛓️", desc: "Ao usar, reduz o ATK do oponente em 6 e trava a regeneração de energia dele por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'atk', value: -6, target: 'enemy', duration: dur(skill) }, { type: 'energylock', target: 'enemy', duration: dur(skill, 3) }]; } },

    // ===== PAPEL — MÁGICO (debuff/controle) =====
    { id: 'magico_mente', kind: 'role', role: 'magico', natures: ['dmg', 'debuff'], name: "Selo Arcano", icon: "🧠", desc: "Ao usar, o alvo não pode receber buffs por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'nobuffs', target: 'enemy', duration: dur(skill) }]; } },
    { id: 'magico_alquimia', kind: 'role', role: 'magico', natures: ['dmg', 'debuff'], name: "Ruptura Arcana", icon: "⚗️", desc: "Ao usar, dissipa os buffs do oponente e drena 6 de energia.", minCost: 40, apply(skill) { skill.effects = [...(skill.effects || []), { type: 'dispel', target: 'enemy' }, { type: 'steal_energy', target: 'enemy', value: 6 }]; } },
    { id: 'magico_pressa', kind: 'role', role: 'magico', natures: ['dmg', 'debuff'], name: "Silêncio de Mana", icon: "🔇", desc: "Ao usar, trava a regeneração de energia e reduz o crítico do alvo.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'energylock', target: 'enemy', duration: dur(skill, 3) }, { type: 'stat', stat: 'crit', value: -10, target: 'enemy', duration: dur(skill) }]; } },
    { id: 'magico_congelar', kind: 'role', role: 'magico', natures: ['dmg', 'debuff'], name: "Congelamento Arcano", icon: "❄️", desc: "Ao usar, reduz a energia do alvo pela metade (exige custo ≥ 50E).", minCost: 50, apply(skill) { skill.effects = [...(skill.effects || []), { type: 'freeze_half', target: 'enemy' }]; } },
    { id: 'magico_impecapa', kind: 'role', role: 'magico', natures: ['dmg', 'debuff'], name: "Hex da Fraqueza", icon: "📉", desc: "Ao usar, reduz o ATK e a esquiva do alvo por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'atk', value: -5, target: 'enemy', duration: dur(skill) }, { type: 'stat', stat: 'eva', value: -10, target: 'enemy', duration: dur(skill) }]; } },
    { id: 'magico_pular', kind: 'role', role: 'magico', natures: ['dmg', 'debuff'], name: "Controle Mental", icon: "😵‍💫", desc: "Ao usar, tenta controlar a mente do alvo (exige custo ≥ 40E).", minCost: 40, apply(skill) { skill.effects = [...(skill.effects || []), { type: 'controle', target: 'enemy', maxCost: 40, duration: dur(skill, 4) }]; } },
    { id: 'magico_raio', kind: 'role', role: 'magico', natures: ['dmg'], name: "Raio Arcano", icon: "☄️", desc: "Ao usar, causa dano direto extra (25% do ATK) e deixa o alvo Vulnerável.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'damage', target: 'enemy', atkPercent: 25, source: '☄️ raio arcano' }, { type: 'vulnerable', target: 'enemy', duration: dur(skill) }]; } },
    { id: 'magico_ampulo', kind: 'role', role: 'magico', natures: ['buff'], name: "Amplo Arcano", icon: "🔮", desc: "Ao usar, ganha um escudo e +10 de energia para começar a próxima.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'shield', target: 'self', duration: dur(skill) }, { type: 'energy', target: 'self', value: 10 }]; } },
    { id: 'magico_bencao', kind: 'role', role: 'magico', natures: ['heal'], name: "Bênção de Mana", icon: "💧", desc: "Ao usar, cura 12 HP, remove seus debuffs e regenera 2 HP por segundo.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal', target: 'self', value: 12 }, { type: 'cleanse', target: 'self' }, { type: 'regen', target: 'self', duration: dur(skill), value: 2, every: 2 }]; } },

    // ===== PAPEL — SELVAGEM (DPS/assassino) =====
    { id: 'selvagem_ferocidade', kind: 'role', role: 'selvagem', natures: ['dmg', 'buff'], name: "Instinto Feral", icon: "🐆", desc: "Ao usar, ganha +12% de crítico por alguns segundos (caçador preciso).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'crit', value: 12, target: 'self', duration: dur(skill) }]; } },
    { id: 'selvagem_mordida', kind: 'role', role: 'selvagem', natures: ['dmg'], name: "Mordida Predatória", icon: "🦷", desc: "Ao usar, drena a vida do alvo (dreno direto: 30% do ATK).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'drain', target: 'enemy', atkPercent: 30, percent: 50 }]; } },
    { id: 'selvagem_fome', kind: 'role', role: 'selvagem', natures: ['dmg', 'debuff'], name: "Presas Tóxicas", icon: "☠️", desc: "Ao usar, envenena e enfraquece o alvo (-4 ATK) por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'toxic', target: 'enemy', value: 2, duration: dur(skill) }, { type: 'weak', target: 'enemy', value: 4, duration: dur(skill) }]; } },
    { id: 'selvagem_astuto', kind: 'role', role: 'selvagem', natures: ['buff'], name: "Emboscada Sombria", icon: "🦊", desc: "Ao usar, ganha +20% de esquiva e fica Intangível por 1s.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'eva', value: 20, target: 'self', duration: dur(skill) }, { type: 'intangible', target: 'self', duration: 1 }]; } },
    { id: 'selvagem_vigor', kind: 'role', role: 'selvagem', natures: ['buff'], name: "Frenesi Predatório", icon: "⚡", desc: "Ao usar, a equipe ganha Pressa e você ganha +2 de ATK por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'haste', target: 'self', duration: dur(skill) }, { type: 'stat', stat: 'atk', value: 2, target: 'self', duration: dur(skill) }]; } },
    { id: 'selvagem_vivo', kind: 'role', role: 'selvagem', natures: ['dmg', 'debuff'], name: "Golpe nas Costas", icon: "🐾", desc: "Ao usar, o alvo fica Vulnerável e perde 10 de energia.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'vulnerable', target: 'enemy', duration: dur(skill) }, { type: 'steal_energy', target: 'enemy', value: 10 }]; } },
    { id: 'selvagem_fervura', kind: 'role', role: 'selvagem', natures: ['heal'], name: "Fôlego da Presa", icon: "💚", desc: "Ao usar, cura 14 HP, remove seus debuffs e regenera 2 HP por segundo.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal', target: 'self', value: 14 }, { type: 'cleanse', target: 'self' }, { type: 'regen', target: 'self', duration: dur(skill), value: 2, every: 2 }]; } },

    // ===== PAPEL — FOFO (healer/DPS) =====
    { id: 'fofo_coracao', kind: 'role', role: 'fofo', natures: ['heal'], name: "Canção Regenerativa", icon: "💗", desc: "Ao usar, regenera 3 HP por segundo na equipe e cura 5 HP em si.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'regen', target: 'self', duration: dur(skill), value: 3, every: 2 }, { type: 'heal', target: 'self', value: 5 }]; } },
    { id: 'fofo_carinho', kind: 'role', role: 'fofo', natures: ['heal'], name: "Carinho Curativo", icon: "💞", desc: "Ao usar, cura 12 HP em si e ganha +8% de crítico por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal', target: 'self', value: 12 }, { type: 'stat', stat: 'crit', value: 8, target: 'self', duration: dur(skill) }]; } },
    { id: 'fofo_regeneracao', kind: 'role', role: 'fofo', natures: ['heal'], name: "Afeto em Grupo", icon: "🌸", desc: "Ao usar, cura 8 HP de cada aliado vivo e remove seus debuffs.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal_team', target: 'self', value: 8 }, { type: 'cleanse', target: 'self' }]; } },
    { id: 'fofo_fumaça', kind: 'role', role: 'fofo', natures: ['heal', 'buff'], name: "Bolha Aconchegante", icon: "🫧", desc: "Ao usar, ganha um escudo e regenera 2 HP por segundo por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'shield', target: 'self', duration: dur(skill) }, { type: 'regen', target: 'self', duration: dur(skill), value: 2, every: 2 }]; } },
    { id: 'fofo_refletia', kind: 'role', role: 'fofo', natures: ['buff'], name: "Brilho Estelar", icon: "✨", desc: "Ao usar, invoca uma Caixa Surpresa e ganha +6% de crítico por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'box', target: 'self', count: 1 }, { type: 'stat', stat: 'crit', value: 6, target: 'self', duration: dur(skill) }]; } },
    { id: 'fofo_peqeno', kind: 'role', role: 'fofo', natures: ['heal'], name: "Abraço Revigorante", icon: "☁️", desc: "Ao usar, cura 6 HP de cada aliado e ganha +8 de energia.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal_team', target: 'self', value: 6 }, { type: 'energy', target: 'self', value: 8 }]; } },
    { id: 'fofo_beijo', kind: 'role', role: 'fofo', natures: ['dmg'], name: "Beijo Atordoante", icon: "💘", desc: "Ao usar, atordoa o alvo e remove os buffs dele.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stun', target: 'enemy', duration: dur(skill, 2) }, { type: 'dispel', target: 'enemy' }]; } },
    { id: 'fofo_tristeza', kind: 'role', role: 'fofo', natures: ['debuff'], name: "Olhar Magoado", icon: "🥺", desc: "Ao usar, reduz o ATK e o crítico do oponente por alguns segundos e drena 6 de energia dele.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'atk', value: -5, target: 'enemy', duration: dur(skill) }, { type: 'stat', stat: 'crit', value: -10, target: 'enemy', duration: dur(skill) }, { type: 'steal_energy', target: 'enemy', value: 6 }]; } },

    // ===== PAPEL — LUTADOR (bruiser/tank) =====
    { id: 'lutador_punho', kind: 'role', role: 'lutador', natures: ['dmg', 'buff'], name: "Punho Pesado", icon: "👊", desc: "Ao usar, ganha +5 de ATK e +5% de crítico por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'atk', value: 5, target: 'self', duration: dur(skill) }, { type: 'stat', stat: 'crit', value: 5, target: 'self', duration: dur(skill) }]; } },
    { id: 'lutador_crit', kind: 'role', role: 'lutador', natures: ['dmg'], name: "Golpe Decisivo", icon: "💥", desc: "Ao usar, causa dano direto extra (30% do ATK) ignorando parte das defesas.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'damage', target: 'enemy', atkPercent: 30, source: '💥 golpe decisivo' }]; } },
    { id: 'lutador_pressa', kind: 'role', role: 'lutador', natures: ['dmg', 'debuff'], name: "Quebra-Braço", icon: "🥊", desc: "Ao usar, reduz o ATK do alvo em 8 e impede troca por 4s.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'weak', target: 'enemy', value: 8, duration: dur(skill) }, { type: 'noswitch', target: 'enemy', duration: 4 }]; } },
    { id: 'lutador_vingador', kind: 'role', role: 'lutador', natures: ['dmg'], name: "Vingança da Arena", icon: "🔥", desc: "Habilidade de dano ganha 0,15 de Vingança: quanto menos vida, mais dano. Só aparece em habilidades que causam dano.", when: isDamageSkill, apply(skill) { skill.vengeance = (Number(skill.vengeance) || 0) + 0.15; } },
    { id: 'lutador_muralha', kind: 'role', role: 'lutador', natures: ['buff', 'heal'], name: "Postura de Ferro", icon: "🧱", desc: "Ao usar, ganha Muralha e Guarda (metade do dano) por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'bulwark', target: 'self', duration: dur(skill), reducePerHit: 8, maxStacks: 5, healPerHit: 1 }, { type: 'guard', target: 'self', duration: dur(skill) }]; } },
    { id: 'lutador_desarme', kind: 'role', role: 'lutador', natures: ['dmg', 'debuff'], name: "Clinch Implacável", icon: "⛓️", desc: "Ao usar, impede troca por 5s e trava a energia do alvo por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'noswitch', target: 'enemy', duration: 5 }, { type: 'energylock', target: 'enemy', duration: dur(skill, 3) }]; } },
    { id: 'lutador_respiro', kind: 'role', role: 'lutador', natures: ['heal'], name: "Fôlego de Guerra", icon: "🩹", desc: "Ao usar, cura 14 HP, ganha Guarda por alguns segundos e remove seus debuffs.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal', target: 'self', value: 14 }, { type: 'guard', target: 'self', duration: dur(skill) }, { type: 'cleanse', target: 'self' }]; } },

    // ===== PAPEL — MECÂNICO (versátil) =====
    { id: 'mecanico_nanopots', kind: 'role', role: 'mecanico', natures: ['buff', 'heal'], name: "Nanorreparo", icon: "🔩", desc: "Ao usar, ganha Muralha com reparo e regenera 2 HP por segundo.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'bulwark', target: 'self', duration: dur(skill), reducePerHit: 6, maxStacks: 4, maxReduce: 30, healPerHit: 1 }, { type: 'regen', target: 'self', duration: dur(skill), value: 2, every: 2 }]; } },
    { id: 'mecanico_overclock', kind: 'role', role: 'mecanico', natures: ['buff'], name: "Escudo de Overclock", icon: "⚙️", desc: "Ao usar, ganha escudo e +8 de energia.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'shield', target: 'self', duration: dur(skill) }, { type: 'energy', target: 'self', value: 8 }]; } },
    { id: 'mecanico_escudo', kind: 'role', role: 'mecanico', natures: ['buff'], name: "Blindagem Reativa", icon: "🛡️", desc: "Ao usar, reduz pela metade o dano recebido e ganha +3 de ATK por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'guard', target: 'self', duration: dur(skill) }, { type: 'stat', stat: 'atk', value: 3, target: 'self', duration: dur(skill) }]; } },
    { id: 'mecanico_pulso', kind: 'role', role: 'mecanico', natures: ['dmg', 'buff'], name: "Drone de Assalto", icon: "🤖", desc: "Ao usar, invoca um drone que dispara sozinho contra o inimigo por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'summon', target: 'self', name: 'Drone', icon: '🤖', mode: 'volley', atkPercent: 30, value: 0, every: 3, attacks: 4, duration: 12 }]; } },
    { id: 'mecanico_relê', kind: 'role', role: 'mecanico', natures: ['dmg', 'debuff'], name: "Curto-Circuito Tático", icon: "⚡", desc: "Ao usar, reduz a energia do alvo pela metade e aplica Choque fraco (exige custo ≥ 50E).", minCost: 50, apply(skill) { skill.effects = [...(skill.effects || []), { type: 'freeze_half', target: 'enemy' }, { type: 'shock', target: 'enemy', duration: dur(skill), every: 2, lock: 1, damage: 1 }]; } },
    { id: 'mecanico_clareza', kind: 'role', role: 'mecanico', natures: ['dmg', 'debuff', 'buff'], name: "Núcleo Adaptativo", icon: "📿", desc: "Ao usar, drena 8 de energia do alvo, ganha 8 de energia e +5% de esquiva.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'steal_energy', target: 'enemy', value: 8 }, { type: 'energy', target: 'self', value: 8 }, { type: 'stat', stat: 'eva', value: 5, target: 'self', duration: dur(skill) }]; } },
    { id: 'mecanico_reparo', kind: 'role', role: 'mecanico', natures: ['heal'], name: "Kit de Reparo", icon: "🧰", desc: "Ao usar, cura 16 HP, remove seus debuffs e regenera 2 HP por segundo.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal', target: 'self', value: 16 }, { type: 'cleanse', target: 'self' }, { type: 'regen', target: 'self', duration: dur(skill), value: 2, every: 2 }]; } },

    // ===== ELEMENTO — ÁGUA (limpeza: remove debuffs e buffs, cura fluida) =====
    { id: 'agua_nevoa', kind: 'element', element: 'agua', natures: ['dmg', 'debuff'], name: "Maré Purificadora", icon: "🌫️", desc: "Ao usar, dissipa todos os buffs do oponente (limpeza ofensiva).", minCost: 40, apply(skill) { skill.effects = [...(skill.effects || []), { type: 'dispel', target: 'enemy' }]; } },
    { id: 'agua_corredeira', kind: 'element', element: 'agua', natures: ['heal'], name: "Águas Restauradoras", icon: "💧", desc: "Ao usar, remove todos os seus debuffs e cura 6 HP (limpeza defensiva).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'cleanse', target: 'self' }, { type: 'heal', target: 'self', value: 6 }]; } },
    { id: 'agua_tufao', kind: 'element', element: 'agua', natures: ['heal', 'buff'], name: "Torrente Curativa", icon: "🌊", desc: "Ao usar, regenera 4 HP por segundo na equipe por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'regen', target: 'self', duration: dur(skill), value: 4, every: 2 }]; } },
    { id: 'agua_bruto', kind: 'element', element: 'agua', natures: ['dmg', 'debuff'], name: "Prisão de Gelo", icon: "🧊", desc: "Ao usar, reduz a energia do alvo pela metade e congela seus movimentos (-15 esquiva).", minCost: 50, apply(skill) { skill.effects = [...(skill.effects || []), { type: 'freeze_half', target: 'enemy' }, { type: 'stat', stat: 'eva', value: -15, target: 'enemy', duration: dur(skill) }]; } },
    { id: 'agua_sublime', kind: 'element', element: 'agua', natures: ['heal'], name: "Bênção das Marés", icon: "💦", desc: "Ao usar, cura 10 HP de cada aliado vivo.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal_team', target: 'self', value: 10 }]; } },
    { id: 'agua_onda', kind: 'element', element: 'agua', natures: ['dmg'], name: "Onda Impactante", icon: "🌊", desc: "Ao usar, causa dano direto extra (22% do ATK) e reduz o ATK do alvo por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'damage', target: 'enemy', atkPercent: 22, source: '🌊 onda' }, { type: 'weak', target: 'enemy', value: 4, duration: dur(skill) }]; } },
    { id: 'agua_escudo', kind: 'element', element: 'agua', natures: ['buff'], name: "Escudo de Maré", icon: "🫧", desc: "Ao usar, ganha escudo, +10 de energia e +10% de esquiva por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'shield', target: 'self', duration: dur(skill) }, { type: 'energy', target: 'self', value: 10 }, { type: 'stat', stat: 'eva', value: 10, target: 'self', duration: dur(skill) }]; } },

    // ===== ELEMENTO — FOGO (chamas, fúria e combustão) =====
    { id: 'fogo_chamas', kind: 'element', element: 'fogo', natures: ['dmg'], name: "Labareda", icon: "🔥", desc: "Ao usar, incendeia o alvo com Chamas fortes (dano contínuo e impede cura).", minCost: 40, apply(skill) { skill.effects = [...(skill.effects || []), { type: 'flames', target: 'enemy', value: 2, duration: dur(skill), every: 1 }]; } },
    { id: 'fogo_furia', kind: 'element', element: 'fogo', natures: ['dmg', 'buff'], name: "Fúria Ígnea", icon: "🌋", desc: "Ao usar, ganha +6 de ATK mas sofre 3 de dano direto (poder em troca de vida).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'atk', value: 6, target: 'self', duration: dur(skill) }, { type: 'damage', target: 'self', value: 3, nonlethal: true, source: '🔥 fúria' }]; } },
    { id: 'fogo_catastrofe', kind: 'element', element: 'fogo', natures: ['dmg'], name: "Erupção", icon: "☄️", desc: "Ao usar, causa dano direto extra (25% do ATK) em área e deixa o alvo Vulnerável.", minCost: 40, apply(skill) { skill.effects = [...(skill.effects || []), { type: 'damage', target: 'enemy', atkPercent: 25, aoe: true, source: '☄️ erupção' }, { type: 'vulnerable', target: 'enemy', duration: dur(skill) }]; } },
    { id: 'fogo_depois', kind: 'element', element: 'fogo', natures: ['buff', 'heal'], name: "Fênix em Brasas", icon: "🧨", desc: "Ao usar, marca Renascimento ardente: se cair, volta com 20% da vida (1x por batalha).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'revive', target: 'self', value: 20 }]; } },
    { id: 'fogo_turbulento', kind: 'element', element: 'fogo', natures: ['dmg'], name: "Explosão Térmica", icon: "♨️", desc: "Ao usar, causa 10% de Ferida no alvo e o enfraquece (-5 ATK).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'wound', target: 'enemy', percent: 10 }, { type: 'weak', target: 'enemy', value: 5, duration: dur(skill) }]; } },
    { id: 'fogo_fervura', kind: 'element', element: 'fogo', natures: ['debuff'], name: "Caldeirão", icon: "🍲", desc: "Ao usar, atordoa o alvo, trava a regeneração de energia dele e reduz o ATK em 5.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stun', target: 'enemy', duration: dur(skill, 2) }, { type: 'energylock', target: 'enemy', duration: dur(skill, 3) }, { type: 'weak', target: 'enemy', value: 5, duration: dur(skill) }]; } },
    { id: 'fogo_calor', kind: 'element', element: 'fogo', natures: ['heal'], name: "Calor Reconfortante", icon: "🕯️", desc: "Ao usar, cura 12 HP, remove seus debuffs e ganha um escudo de cinzas.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal', target: 'self', value: 12 }, { type: 'cleanse', target: 'self' }, { type: 'shield', target: 'self', duration: dur(skill) }]; } },

    // ===== ELEMENTO — ELÉTRICO (choque, velocidade e sobrecarga) =====
    { id: 'eletrico_choque', kind: 'element', element: 'eletrico', natures: ['dmg'], name: "Tempestade Elétrica", icon: "⚡", desc: "Ao usar, aplica Choque forte (dano contínuo e trava energia).", minCost: 40, apply(skill) { skill.effects = [...(skill.effects || []), { type: 'shock', target: 'enemy', duration: dur(skill), every: 2, lock: 1, damage: 2 }]; } },
    { id: 'eletrico_carga', kind: 'element', element: 'eletrico', natures: ['buff'], name: "Sobrecarga", icon: "🔌", desc: "Ao usar, ganha +18 de energia (carga elétrica intensa).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'energy', target: 'self', value: 18 }]; } },
    { id: 'eletrico_colapso', kind: 'element', element: 'eletrico', natures: ['dmg', 'debuff'], name: "Apagão", icon: "🌑", desc: "Ao usar, zera a energia do alvo e bloqueia seus buffs (exige custo ≥ 50E).", minCost: 50, apply(skill) { skill.effects = [...(skill.effects || []), { type: 'freeze_total', target: 'enemy' }, { type: 'nobuffs', target: 'enemy', duration: dur(skill) }]; } },
    { id: 'eletrico_limpador', kind: 'element', element: 'eletrico', natures: ['buff'], name: "Impulso Estático", icon: "🌩️", desc: "Ao usar, a equipe ganha Pressa e +5% de esquiva por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'haste', target: 'self', duration: dur(skill) }, { type: 'stat', stat: 'eva', value: 5, target: 'self', duration: dur(skill) }]; } },
    { id: 'eletrico_fade', kind: 'element', element: 'eletrico', natures: ['dmg', 'debuff'], name: "Raio Condutor", icon: "🔋", desc: "Ao usar, drena 10 de energia e aplica Choque leve.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'steal_energy', target: 'enemy', value: 10 }, { type: 'shock', target: 'enemy', duration: dur(skill), every: 2, lock: 1, damage: 1 }]; } },
    { id: 'eletrico_pulso', kind: 'element', element: 'eletrico', natures: ['heal'], name: "Pulso Restaurador", icon: "💚", desc: "Ao usar, cura 12 HP, remove seus debuffs e ganha +8 de energia.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal', target: 'self', value: 12 }, { type: 'cleanse', target: 'self' }, { type: 'energy', target: 'self', value: 8 }]; } },

    // ===== ELEMENTO — PLANTA (veneno, raízes e vitalidade) =====
    { id: 'planta_semente', kind: 'element', element: 'planta', natures: ['dmg', 'debuff'], name: "Semente Venenosa", icon: "🌱", desc: "Ao usar, envenena o alvo com toxina potente por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'toxic', target: 'enemy', value: 3, duration: dur(skill) }]; } },
    { id: 'planta_esporas', kind: 'element', element: 'planta', natures: ['heal', 'buff'], name: "Esporos Regenerativos", icon: "🍄", desc: "Ao usar, regenera 3 HP por segundo na equipe por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'regen', target: 'self', duration: dur(skill), value: 3, every: 2 }]; } },
    { id: 'planta_folhas', kind: 'element', element: 'planta', natures: ['heal'], name: "Ervas Purificantes", icon: "🍂", desc: "Ao usar, cura 8 HP e remove todos os seus debuffs (incluindo veneno).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal', target: 'self', value: 8 }, { type: 'cleanse', target: 'self' }]; } },
    { id: 'planta_ocorrendo', kind: 'element', element: 'planta', natures: ['dmg', 'debuff'], name: "Raízes Prendentes", icon: "🌿", desc: "Ao usar, impede o alvo de trocar de lutador por 6s e reduz sua esquiva.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'noswitch', target: 'enemy', duration: 6 }, { type: 'stat', stat: 'eva', value: -12, target: 'enemy', duration: dur(skill) }]; } },
    { id: 'planta_absorto', kind: 'element', element: 'planta', natures: ['dmg'], name: "Parasita de Seiva", icon: "🌺", desc: "Ao usar, drena a vida do alvo e cura 40% do dano causado.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'drain', target: 'enemy', atkPercent: 40, percent: 40 }]; } },
    { id: 'planta_casca', kind: 'element', element: 'planta', natures: ['buff'], name: "Casca Viva", icon: "🌳", desc: "Ao usar, ganha escudo, +4 de ATK e +10% de esquiva por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'shield', target: 'self', duration: dur(skill) }, { type: 'stat', stat: 'atk', value: 4, target: 'self', duration: dur(skill) }, { type: 'stat', stat: 'eva', value: 10, target: 'self', duration: dur(skill) }]; } },

    // ===== ELEMENTO — VENTO (empurrão, velocidade e cortes) =====
    { id: 'vento_rajada', kind: 'element', element: 'vento', natures: ['dmg', 'debuff'], name: "Rajada Expulsiva", icon: "🌬️", desc: "Ao usar, empurra o inimigo da frente para fora de campo (repel).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'repel', target: 'enemy' }]; } },
    { id: 'vento_velo', kind: 'element', element: 'vento', natures: ['dmg'], name: "Vendaval Cortante", icon: "🪶", desc: "Ao usar, empurra o inimigo da frente e reduz o ATK do alvo.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'repel', target: 'enemy' }, { type: 'stat', stat: 'atk', value: -4, target: 'enemy', duration: dur(skill) }]; } },
    { id: 'vento_typhoon', kind: 'element', element: 'vento', natures: ['buff'], name: "Dança do Tufão", icon: "🌪️", desc: "Ao usar, ganha +20% de esquiva e +10% de crítico por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'eva', value: 20, target: 'self', duration: dur(skill) }, { type: 'stat', stat: 'crit', value: 10, target: 'self', duration: dur(skill) }]; } },
    { id: 'vento_alcance', kind: 'element', element: 'vento', natures: ['dmg', 'debuff'], name: "Lâmina de Ar", icon: "🍃", desc: "Ao usar, enfraquece o alvo (-7 ATK) e reduz seu crítico por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'weak', target: 'enemy', value: 7, duration: dur(skill) }, { type: 'stat', stat: 'crit', value: -12, target: 'enemy', duration: dur(skill) }]; } },
    { id: 'vento_sobrecarga', kind: 'element', element: 'vento', natures: ['buff'], name: "Corrente Ascendente", icon: "🌀", desc: "Ao usar, ganha +14 de energia e a equipe ganha Pressa breve.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'energy', target: 'self', value: 14 }, { type: 'haste', target: 'self', duration: dur(skill, 3) }]; } },
    { id: 'vento_brisa', kind: 'element', element: 'vento', natures: ['heal'], name: "Brisa Serena", icon: "🍃", desc: "Ao usar, cura 10 HP, remove seus debuffs e regenera 2 HP por segundo.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal', target: 'self', value: 10 }, { type: 'cleanse', target: 'self' }, { type: 'regen', target: 'self', duration: dur(skill), value: 2, every: 2 }]; } },

    // ===== ELEMENTO — TERRA (atordoamento, defesa e ruptura) =====
    { id: 'terra_pedra', kind: 'element', element: 'terra', natures: ['buff', 'heal'], name: "Pele de Pedra", icon: "🪨", desc: "Ao usar, ganha Muralha pesada: cada golpe recebido reduz muito o dano sofrido.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'bulwark', target: 'self', duration: dur(skill), reducePerHit: 10, maxStacks: 5, maxReduce: 60, healPerHit: 2 }]; } },
    { id: 'terra_fraqueza', kind: 'element', element: 'terra', natures: ['dmg', 'debuff'], name: "Fissura", icon: "⛰️", desc: "Ao usar, o alvo fica Vulnerável e com a esquiva reduzida por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'vulnerable', target: 'enemy', duration: dur(skill) }, { type: 'stat', stat: 'eva', value: -18, target: 'enemy', duration: dur(skill) }]; } },
    { id: 'terra_impacto', kind: 'element', element: 'terra', natures: ['dmg'], name: "Terremoto", icon: "🌋", desc: "Ao usar, atordoa o alvo e causa 10% de Ferida.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stun', target: 'enemy', duration: dur(skill, 2) }, { type: 'wound', target: 'enemy', percent: 10 }]; } },
    { id: 'terra_pedregosa', kind: 'element', element: 'terra', natures: ['buff', 'heal'], name: "Armadura Rochosa", icon: "🗿", desc: "Ao usar, reduz pela metade o dano recebido e ganha um escudo.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'guard', target: 'self', duration: dur(skill) }, { type: 'shield', target: 'self', duration: dur(skill) }]; } },
    { id: 'terra_convergente', kind: 'element', element: 'terra', natures: ['dmg', 'debuff'], name: "Peso da Montanha", icon: "🏔️", desc: "Ao usar, impede a troca do alvo por 6s e reduz seu ATK (exige custo ≥ 50E).", minCost: 50, apply(skill) { skill.effects = [...(skill.effects || []), { type: 'noswitch', target: 'enemy', duration: 6 }, { type: 'stat', stat: 'atk', value: -5, target: 'enemy', duration: dur(skill) }]; } },
    { id: 'terra_seiva', kind: 'element', element: 'terra', natures: ['heal'], name: "Seiva Mineral", icon: "💠", desc: "Ao usar, cura 15 HP, ganha um escudo e remove seus debuffs.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal', target: 'self', value: 15 }, { type: 'shield', target: 'self', duration: dur(skill) }, { type: 'cleanse', target: 'self' }]; } },

    // ===== ELEMENTO — TREVAS (maldição, dreno e medo) =====
    { id: 'trevas_maldicao', kind: 'element', element: 'trevas', natures: ['dmg', 'debuff'], name: "Maldição Sombria", icon: "🌘", desc: "Ao usar, amaldiçoa o alvo (energia rende 50% menos) por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'curse', target: 'enemy', duration: dur(skill) }]; } },
    { id: 'trevas_nevoa', kind: 'element', element: 'trevas', natures: ['dmg'], name: "Abraço das Sombras", icon: "🌑", desc: "Ao usar, drena 35% do dano causado em vida e ganha Intangível por 1s.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'lifesteal', percent: 35, floor1: true }, { type: 'intangible', target: 'self', duration: 1 }]; } },
    { id: 'trevas_veu', kind: 'element', element: 'trevas', natures: ['buff'], name: "Véu de Trevas", icon: "🌫️", desc: "Ao usar, ganha escudo, +12% de esquiva e fica Intangível por 1s.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'shield', target: 'self', duration: dur(skill) }, { type: 'stat', stat: 'eva', value: 12, target: 'self', duration: dur(skill) }, { type: 'intangible', target: 'self', duration: 1 }]; } },
    { id: 'trevas_fractal', kind: 'element', element: 'trevas', natures: ['dmg', 'debuff'], name: "Terror Paralisante", icon: "🕸️", desc: "Ao usar, impede o alvo de trocar por 6s e aplica medo (reduz crítico).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'noswitch', target: 'enemy', duration: 6 }, { type: 'stat', stat: 'crit', value: -15, target: 'enemy', duration: dur(skill) }]; } },
    { id: 'trevas_silencioso', kind: 'element', element: 'trevas', natures: ['dmg', 'debuff'], name: "Selo Profano", icon: "🚫", desc: "Ao usar, o alvo não pode receber buffs e não pode trocar por 4s.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'nobuffs', target: 'enemy', duration: dur(skill) }, { type: 'noswitch', target: 'enemy', duration: 4 }]; } },
    { id: 'trevas_abyssal', kind: 'element', element: 'trevas', natures: ['dmg', 'debuff'], name: "Toque do Abismo", icon: "🕳️", desc: "Ao usar, drena 12 de energia do alvo e reduz seu ATK por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'steal_energy', target: 'enemy', value: 12 }, { type: 'weak', target: 'enemy', value: 5, duration: dur(skill) }]; } },
    { id: 'trevas_sombra', kind: 'element', element: 'trevas', natures: ['heal'], name: "Sombra Reconfortante", icon: "🌒", desc: "Ao usar, drena 8 de vida do alvo para curar a si, remove seus debuffs e ganha Intangível por 1s.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'drain', target: 'enemy', value: 8, percent: 100 }, { type: 'cleanse', target: 'self' }, { type: 'intangible', target: 'self', duration: 1 }]; } },
    { id: 'trevas_imortal', kind: 'element', element: 'trevas', natures: ['buff', 'heal'], name: "Imortalidade Sombria", icon: "💀", desc: "Ao usar, ganha Imortalidade por 4 a 8 segundos conforme o custo da habilidade (1x por batalha; Dispel remove).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'immortal', target: 'self', duration: durCap(skill, 4, 8) }]; } },

    // ===== ELEMENTO — LUZ (purificação, proteção e bênção) =====
    { id: 'luz_atena', kind: 'element', element: 'luz', natures: ['heal', 'debuff'], name: "Clarão Purificador", icon: "🌟", desc: "Ao usar, cura 10 HP, remove seus debuffs e dissipa os buffs do inimigo.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal', target: 'self', value: 10 }, { type: 'cleanse', target: 'self' }, { type: 'dispel', target: 'enemy' }]; } },
    { id: 'luz_imagem', kind: 'element', element: 'luz', natures: ['buff', 'heal'], name: "Égide Sagrada", icon: "✨", desc: "Ao usar, ganha um escudo e reduz pela metade o dano recebido por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'shield', target: 'self', duration: dur(skill) }, { type: 'guard', target: 'self', duration: dur(skill) }]; } },
    { id: 'luz_final', kind: 'element', element: 'luz', natures: ['heal'], name: "Milagre", icon: "🕯️", desc: "Ao usar, marca Renascimento: se cair, volta com 25% da vida (1x por batalha) (exige custo ≥ 40E).", minCost: 40, apply(skill) { skill.effects = [...(skill.effects || []), { type: 'revive', target: 'self', value: 25 }]; } },
    { id: 'luz_fidelidade', kind: 'element', element: 'luz', natures: ['heal', 'buff'], name: "Bênção Protetora", icon: "🛡️", desc: "Ao usar, parte do dano dos aliados é redirecionada para você e a equipe regenera 2 HP/s.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'protector', target: 'self', duration: dur(skill), share: 0.4, reduce: 0.25 }, { type: 'regen', target: 'self', duration: dur(skill), value: 2, every: 2 }]; } },
    { id: 'luz_absoluta', kind: 'element', element: 'luz', natures: ['heal', 'buff'], name: "Aurora Radiante", icon: "🌞", desc: "Ao usar, cura 10 HP de cada aliado e concede +10 de energia à equipe (exige custo ≥ 40E).", minCost: 40, apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal_team', target: 'self', value: 10 }, { type: 'energy', target: 'self', value: 10 }]; } },
    { id: 'luz_julgamento', kind: 'element', element: 'luz', natures: ['dmg'], name: "Julgamento", icon: "⚖️", desc: "Ao usar, causa dano direto extra (24% do ATK) e deixa o alvo Vulnerável.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'damage', target: 'enemy', atkPercent: 24, source: '⚖️ julgamento' }, { type: 'vulnerable', target: 'enemy', duration: dur(skill) }]; } },
    { id: 'luz_anatema', kind: 'element', element: 'luz', natures: ['debuff'], name: "Anátema Luminoso", icon: "🔆", desc: "Ao usar, cega o alvo (-15 de crítico), reduz seu ATK em 5 e trava seus buffs por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'crit', value: -15, target: 'enemy', duration: dur(skill) }, { type: 'stat', stat: 'atk', value: -5, target: 'enemy', duration: dur(skill) }, { type: 'nobuffs', target: 'enemy', duration: dur(skill) }]; } },

    // ===== ELEMENTO — NEUTRO (adaptação, cópia e versatilidade) =====
    { id: 'neutro_absorto', kind: 'element', element: 'neutro', natures: ['buff'], name: "Adaptação Tática", icon: "🔁", desc: "Ao usar, ganha +4 de ATK, +10% de crítico e +10% de esquiva por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'atk', value: 4, target: 'self', duration: dur(skill) }, { type: 'stat', stat: 'crit', value: 10, target: 'self', duration: dur(skill) }, { type: 'stat', stat: 'eva', value: 10, target: 'self', duration: dur(skill) }]; } },
    { id: 'neutro_rastro', kind: 'element', element: 'neutro', natures: ['dmg', 'debuff'], name: "Mimetismo Ofensivo", icon: "🍃", desc: "Ao usar, copia a pressão: aplica Vulnerável e drena 6 de energia do alvo.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'vulnerable', target: 'enemy', duration: dur(skill) }, { type: 'steal_energy', target: 'enemy', value: 6 }]; } },
    { id: 'neutro_fluxo', kind: 'element', element: 'neutro', natures: ['heal'], name: "Equilíbrio Perfeito", icon: "🌊", desc: "Ao usar, cura 8 HP, ganha +12 de energia e remove seus debuffs.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal', target: 'self', value: 8 }, { type: 'energy', target: 'self', value: 12 }, { type: 'cleanse', target: 'self' }]; } },
    { id: 'neutro_pressao', kind: 'element', element: 'neutro', natures: ['buff'], name: "Mimetismo Defensivo", icon: "🛡️", desc: "Ao usar, entra em contra-ataque (devolve dano recebido + 40% do seu ATK) e ganha um escudo por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'counter', target: 'self', duration: dur(skill), value: 10, reflectAtk: 0.4 }, { type: 'shield', target: 'self', duration: dur(skill) }]; } },
    { id: 'neutro_muralha', kind: 'element', element: 'neutro', natures: ['dmg'], name: "Instinto Camaleão", icon: "🎯", desc: "Ao usar, invoca um boneco assistente que ataca junto e ganha +8% de crítico.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'summon', target: 'self', name: 'Eco', icon: '🔁', mode: 'assist', atkPercent: 40, attacks: 3, duration: 12 }, { type: 'stat', stat: 'crit', value: 8, target: 'self', duration: dur(skill) }]; } },
    { id: 'neutro_eco', kind: 'element', element: 'neutro', natures: ['debuff'], name: "Eco Enfraquecedor", icon: "🌀", desc: "Ao usar, reduz o ATK e o crítico do oponente e trava a regeneração dele por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'atk', value: -5, target: 'enemy', duration: dur(skill) }, { type: 'stat', stat: 'crit', value: -10, target: 'enemy', duration: dur(skill) }, { type: 'energylock', target: 'enemy', duration: dur(skill, 3) }]; } },

    // ===== EXTRAS CRIATIVOS (novos despertares por tipo) =====
    { id: 'golpe_execucao', kind: 'dmg', name: "Execução", icon: "🗡️", desc: "Ao acertar, causa 10% de Ferida no alvo (reduz a vida máxima).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'wound', target: 'enemy', percent: 10 }]; } },
    { id: 'golpe_recuo', kind: 'dmg', name: "Golpe Aprisionante", icon: "⛓️", desc: "Ao acertar, impede o alvo de trocar por 5s e reduz seu ATK (exige custo ≥ 40E).", minCost: 40, apply(skill) { skill.effects = [...(skill.effects || []), { type: 'noswitch', target: 'enemy', duration: 5 }, { type: 'stat', stat: 'atk', value: -3, target: 'enemy', duration: dur(skill) }]; } },
    // Bônus de dano da ficha SOMAM com o despertar — nunca "o mais forte vence".
    { id: 'golpe_juizo', kind: 'dmg', name: "Sentença", icon: "⚖️", desc: "Ao acertar, soma +12% de Juízo: dano extra igual a essa fração da vida que o alvo já perdeu (30% contra chefes).", apply(skill) { skill.missingHp = Math.max(0, (Number(skill.missingHp) || 0) + 0.12); } },
    { id: 'golpe_bruto', kind: 'dmg', name: "Ariete", icon: "💪", desc: "Torna o golpe Bruto: não critica nem gera caixas, mas soma +20% do ATK por golpe e acerta mesmo na esquiva (se já era bruto, o bônus soma).", apply(skill) { skill.bruto = true; skill.brutoAtk = Math.min(1, Math.max(0, Number(skill.brutoAtk) || 0) + 0.20); } },
    { id: 'cura_renascimento', kind: 'heal', name: "Último Fôlego", icon: "🕊️", desc: "Ao usar, cura 15 HP de cada aliado vivo e ganha um escudo.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal_team', target: 'self', value: 15 }, { type: 'shield', target: 'self', duration: dur(skill) }]; } },
    { id: 'cura_dron', kind: 'heal', name: "Drones de Cura", icon: "🤖", desc: "Ao usar, invoca um drone de suporte que concede regeneração à equipe enquanto ativo.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'summon', target: 'self', name: 'Drone Cura', icon: '💚', mode: 'buff', duration: 12, buff: {"stats":{},"mult":{"regen":1}} }, { type: 'regen', target: 'self', duration: dur(skill), value: 2, every: 2 }]; } },
    { id: 'buff_caixa', kind: 'buff', name: "Presente Tático", icon: "🎁", desc: "Ao usar, invoca uma Caixa Surpresa no campo.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'box', target: 'self', count: 1 }]; } },
    { id: 'buff_drone', kind: 'buff', name: "Sentinela", icon: "🛰️", desc: "Ao usar, invoca um boneco que revida quando você é atingido.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'summon', target: 'self', name: 'Sentinela', icon: '🛰️', mode: 'retaliate', atkPercent: 45, attacks: 3, duration: 12 }]; } },
    { id: 'debuff_controle', kind: 'debuff', name: "Colapso Mental", icon: "😵‍💫", desc: "Ao acertar, reduz a energia do alvo pela metade e reduz seu crítico (exige custo ≥ 50E).", minCost: 50, apply(skill) { skill.effects = [...(skill.effects || []), { type: 'freeze_half', target: 'enemy' }, { type: 'stat', stat: 'crit', value: -12, target: 'enemy', duration: dur(skill) }]; } },
    { id: 'debuff_caixa_armadilha', kind: 'debuff', name: "Armadilha Surpresa", icon: "🪤", desc: "Ao usar, invoca uma Caixa Surpresa e reduz o ATK do alvo por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'box', target: 'self', count: 1 }, { type: 'stat', stat: 'atk', value: -3, target: 'enemy', duration: dur(skill) }]; } },
];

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
