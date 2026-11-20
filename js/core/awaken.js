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

// Vingança só faz sentido em habilidade que causa dano — o bônus é somado ao dano dos golpes.
export const isDamageSkill = (s) => (Number(s?.mult) || 0) > 0 && String(s?.type || '').toLowerCase() !== 'heal';
const VENGEANCE_IDS = new Set(['heroi_vingador', 'lutador_vingador']);

export const awakePool = (skill, char) => awakeCandidates(skill, char).filter(a => !a.minCost || (Number(skill.cost) || 0) >= a.minCost);
export const awakeCandidates = (skill, char) => {
    if (!skill) return [];
    const out = [];
    out.push(...AWAKENINGS.filter(a => a.kind === 'universal'));
    if (skill.steal) out.push(...AWAKENINGS.filter(a => a.kind === 'steal'));
    else {
        const t = String(skill.type || '').toLowerCase();
        out.push(...AWAKENINGS.filter(a => a.kind === t));
    }
    const role = roleOf(char?.role);
    if (role) out.push(...AWAKENINGS.filter(a => a.kind === 'role' && a.role === role));
    for (const t of char?.types || []) {
        const el = elementOf(t);
        out.push(...AWAKENINGS.filter(a => a.kind === 'element' && a.element === el));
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
    { id: 'heroi_muralha', kind: 'role', role: 'heroi', name: "Bastião Inabalável", icon: "🛡️", desc: "Ao usar, ganha Muralha com cura: cada golpe recebido reduz o dano e recupera vida.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'bulwark', target: 'self', duration: dur(skill), reducePerHit: 8, maxStacks: 5, maxReduce: 50, healPerHit: 2 }]; } },
    { id: 'heroi_protetor', kind: 'role', role: 'heroi', name: "Reflexão Heroica", icon: "🪞", desc: "Ao usar, reflete 20% do dano que a equipe sofreria ao inimigo por alguns segundos, mas causa apenas 80% do dano enquanto ativo.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'protector_inverse', target: 'self', duration: dur(skill), share: 0.2 }]; } },
    { id: 'heroi_vingador', kind: 'role', role: 'heroi', name: "Vingança do Guardião", icon: "🔥", desc: "Habilidade de dano ganha 0,25 de Vingança: quanto menos vida, mais dano. Só aparece em habilidades que causam dano.", when: isDamageSkill, apply(skill) { skill.vengeance = (Number(skill.vengeance) || 0) + 0.25; } },
    { id: 'heroi_nova', kind: 'role', role: 'heroi', name: "Chamado do Bastião", icon: "☀️", desc: "Ao usar, invoca um guardião que compartilha dano com a equipe por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'summon', target: 'self', name: 'Guardião', icon: '🛡️', mode: 'shared', hp: 20, redirect: 0.4, share: 0.5, duration: 12 }]; } },
    { id: 'heroi_fantasma', kind: 'role', role: 'heroi', name: "Renascimento Heroico", icon: "👻", desc: "Ao usar, marca Renascimento: se cair, volta com 25% da vida (1x por batalha).", minCost: 40, apply(skill) { skill.effects = [...(skill.effects || []), { type: 'revive', target: 'self', value: 25 }]; } },
    { id: 'heroi_evasivo', kind: 'role', role: 'heroi', name: "Postura do Campeão", icon: "⚔️", desc: "Ao usar, entra em contra-ataque (devolve dano recebido + 40% do seu ATK) e ganha +10% de crítico por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'counter', target: 'self', duration: dur(skill), value: 10, reflectAtk: 0.4 }, { type: 'stat', stat: 'crit', value: 10, target: 'self', duration: dur(skill) }]; } },

    // ===== PAPEL — MÁGICO (debuff/controle) =====
    { id: 'magico_mente', kind: 'role', role: 'magico', name: "Selo Arcano", icon: "🧠", desc: "Ao acertar, o alvo não pode receber buffs por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'nobuffs', target: 'enemy', duration: dur(skill) }]; } },
    { id: 'magico_alquimia', kind: 'role', role: 'magico', name: "Ruptura Arcana", icon: "⚗️", desc: "Ao usar, dissipa os buffs do oponente e drena 6 de energia.", minCost: 40, apply(skill) { skill.effects = [...(skill.effects || []), { type: 'dispel', target: 'enemy' }, { type: 'steal_energy', target: 'enemy', value: 6 }]; } },
    { id: 'magico_pressa', kind: 'role', role: 'magico', name: "Silêncio de Mana", icon: "🔇", desc: "Ao acertar, trava a regeneração de energia e reduz o crítico do alvo.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'energylock', target: 'enemy', duration: dur(skill, 3) }, { type: 'stat', stat: 'crit', value: -10, target: 'enemy', duration: dur(skill) }]; } },
    { id: 'magico_congelar', kind: 'role', role: 'magico', name: "Congelamento Arcano", icon: "❄️", desc: "Ao acertar, reduz a energia do alvo pela metade (exige custo ≥ 50E).", minCost: 50, apply(skill) { skill.effects = [...(skill.effects || []), { type: 'freeze_half', target: 'enemy' }]; } },
    { id: 'magico_impecapa', kind: 'role', role: 'magico', name: "Hex da Fraqueza", icon: "📉", desc: "Ao acertar, reduz o ATK e a esquiva do alvo por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'atk', value: -5, target: 'enemy', duration: dur(skill) }, { type: 'stat', stat: 'eva', value: -10, target: 'enemy', duration: dur(skill) }]; } },
    { id: 'magico_pular', kind: 'role', role: 'magico', name: "Controle Mental", icon: "😵‍💫", desc: "Ao acertar, tenta controlar a mente do alvo (exige custo ≥ 40E).", minCost: 40, apply(skill) { skill.effects = [...(skill.effects || []), { type: 'controle', target: 'enemy', maxCost: 40, duration: dur(skill, 4) }]; } },

    // ===== PAPEL — SELVAGEM (DPS/assassino) =====
    { id: 'selvagem_ferocidade', kind: 'role', role: 'selvagem', name: "Instinto Feral", icon: "🐆", desc: "Ao usar, ganha +12% de crítico por alguns segundos (caçador preciso).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'crit', value: 12, target: 'self', duration: dur(skill) }]; } },
    { id: 'selvagem_mordida', kind: 'role', role: 'selvagem', name: "Mordida Predatória", icon: "🦷", desc: "Ao acertar, drena a vida do alvo (dreno direto: 30% do ATK).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'drain', target: 'enemy', atkPercent: 30, percent: 50 }]; } },
    { id: 'selvagem_fome', kind: 'role', role: 'selvagem', name: "Presas Tóxicas", icon: "☠️", desc: "Ao acertar, envenena e enfraquece o alvo (-4 ATK) por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'toxic', target: 'enemy', value: 2, duration: dur(skill) }, { type: 'weak', target: 'enemy', value: 4, duration: dur(skill) }]; } },
    { id: 'selvagem_astuto', kind: 'role', role: 'selvagem', name: "Emboscada Sombria", icon: "🦊", desc: "Ao usar, ganha +20% de esquiva e fica Intangível por 1s.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'eva', value: 20, target: 'self', duration: dur(skill) }, { type: 'intangible', target: 'self', duration: 1 }]; } },
    { id: 'selvagem_vigor', kind: 'role', role: 'selvagem', name: "Frenesi Predatório", icon: "⚡", desc: "Ao usar, a equipe ganha Pressa e você ganha +2 de ATK por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'haste', target: 'self', duration: dur(skill) }, { type: 'stat', stat: 'atk', value: 2, target: 'self', duration: dur(skill) }]; } },
    { id: 'selvagem_vivo', kind: 'role', role: 'selvagem', name: "Golpe nas Costas", icon: "🐾", desc: "Ao acertar, o alvo fica Vulnerável e perde 10 de energia.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'vulnerable', target: 'enemy', duration: dur(skill) }, { type: 'steal_energy', target: 'enemy', value: 10 }]; } },

    // ===== PAPEL — FOFO (healer/DPS) =====
    { id: 'fofo_coracao', kind: 'role', role: 'fofo', name: "Canção Regenerativa", icon: "💗", desc: "Ao usar, regenera 3 HP por segundo na equipe e cura 5 HP em si.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'regen', target: 'self', duration: dur(skill), value: 3, every: 2 }, { type: 'heal', target: 'self', value: 5 }]; } },
    { id: 'fofo_carinho', kind: 'role', role: 'fofo', name: "Carinho Curativo", icon: "💞", desc: "Ao usar, cura 12 HP em si e ganha +8% de crítico por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal', target: 'self', value: 12 }, { type: 'stat', stat: 'crit', value: 8, target: 'self', duration: dur(skill) }]; } },
    { id: 'fofo_regeneracao', kind: 'role', role: 'fofo', name: "Afeto em Grupo", icon: "🌸", desc: "Ao usar, cura 8 HP de cada aliado vivo e remove seus debuffs.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal_team', target: 'self', value: 8 }, { type: 'cleanse', target: 'self' }]; } },
    { id: 'fofo_fumaça', kind: 'role', role: 'fofo', name: "Bolha Aconchegante", icon: "🫧", desc: "Ao usar, ganha um escudo e regenera 2 HP por segundo por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'shield', target: 'self', duration: dur(skill) }, { type: 'regen', target: 'self', duration: dur(skill), value: 2, every: 2 }]; } },
    { id: 'fofo_refletia', kind: 'role', role: 'fofo', name: "Brilho Estelar", icon: "✨", desc: "Ao usar, invoca uma Caixa Surpresa e ganha +6% de crítico por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'box', target: 'self', count: 1 }, { type: 'stat', stat: 'crit', value: 6, target: 'self', duration: dur(skill) }]; } },
    { id: 'fofo_peqeno', kind: 'role', role: 'fofo', name: "Abraço Revigorante", icon: "☁️", desc: "Ao usar, cura 6 HP de cada aliado e ganha +8 de energia.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal_team', target: 'self', value: 6 }, { type: 'energy', target: 'self', value: 8 }]; } },

    // ===== PAPEL — LUTADOR (bruiser/tank) =====
    { id: 'lutador_punho', kind: 'role', role: 'lutador', name: "Punho Pesado", icon: "👊", desc: "Ao usar, ganha +5 de ATK e +5% de crítico por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'atk', value: 5, target: 'self', duration: dur(skill) }, { type: 'stat', stat: 'crit', value: 5, target: 'self', duration: dur(skill) }]; } },
    { id: 'lutador_crit', kind: 'role', role: 'lutador', name: "Golpe Decisivo", icon: "💥", desc: "Ao acertar, causa dano direto extra (30% do ATK) ignorando parte das defesas.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'damage', target: 'enemy', atkPercent: 30, source: '💥 golpe decisivo' }]; } },
    { id: 'lutador_pressa', kind: 'role', role: 'lutador', name: "Quebra-Braço", icon: "🥊", desc: "Ao acertar, reduz o ATK do alvo em 8 e impede troca por 4s.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'weak', target: 'enemy', value: 8, duration: dur(skill) }, { type: 'noswitch', target: 'enemy', duration: 4 }]; } },
    { id: 'lutador_vingador', kind: 'role', role: 'lutador', name: "Vingança da Arena", icon: "🔥", desc: "Habilidade de dano ganha 0,15 de Vingança: quanto menos vida, mais dano. Só aparece em habilidades que causam dano.", when: isDamageSkill, apply(skill) { skill.vengeance = (Number(skill.vengeance) || 0) + 0.15; } },
    { id: 'lutador_muralha', kind: 'role', role: 'lutador', name: "Postura de Ferro", icon: "🧱", desc: "Ao usar, ganha Muralha e Guarda (metade do dano) por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'bulwark', target: 'self', duration: dur(skill), reducePerHit: 8, maxStacks: 5, healPerHit: 1 }, { type: 'guard', target: 'self', duration: dur(skill) }]; } },
    { id: 'lutador_desarme', kind: 'role', role: 'lutador', name: "Clinch Implacável", icon: "⛓️", desc: "Ao acertar, impede troca por 5s e trava a energia do alvo por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'noswitch', target: 'enemy', duration: 5 }, { type: 'energylock', target: 'enemy', duration: dur(skill, 3) }]; } },

    // ===== PAPEL — MECÂNICO (versátil) =====
    { id: 'mecanico_nanopots', kind: 'role', role: 'mecanico', name: "Nanorreparo", icon: "🔩", desc: "Ao usar, ganha Muralha com reparo e regenera 2 HP por segundo.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'bulwark', target: 'self', duration: dur(skill), reducePerHit: 6, maxStacks: 4, maxReduce: 30, healPerHit: 1 }, { type: 'regen', target: 'self', duration: dur(skill), value: 2, every: 2 }]; } },
    { id: 'mecanico_overclock', kind: 'role', role: 'mecanico', name: "Escudo de Overclock", icon: "⚙️", desc: "Ao usar, ganha escudo e +8 de energia.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'shield', target: 'self', duration: dur(skill) }, { type: 'energy', target: 'self', value: 8 }]; } },
    { id: 'mecanico_escudo', kind: 'role', role: 'mecanico', name: "Blindagem Reativa", icon: "🛡️", desc: "Ao usar, reduz pela metade o dano recebido e ganha +3 de ATK por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'guard', target: 'self', duration: dur(skill) }, { type: 'stat', stat: 'atk', value: 3, target: 'self', duration: dur(skill) }]; } },
    { id: 'mecanico_pulso', kind: 'role', role: 'mecanico', name: "Drone de Assalto", icon: "🤖", desc: "Ao usar, invoca um drone que dispara sozinho contra o inimigo por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'summon', target: 'self', name: 'Drone', icon: '🤖', mode: 'volley', atkPercent: 30, value: 0, every: 3, attacks: 4, duration: 12 }]; } },
    { id: 'mecanico_relê', kind: 'role', role: 'mecanico', name: "Curto-Circuito Tático", icon: "⚡", desc: "Ao acertar, reduz a energia do alvo pela metade e aplica Choque fraco (exige custo ≥ 50E).", minCost: 50, apply(skill) { skill.effects = [...(skill.effects || []), { type: 'freeze_half', target: 'enemy' }, { type: 'shock', target: 'enemy', duration: dur(skill), every: 2, lock: 1, damage: 1 }]; } },
    { id: 'mecanico_clareza', kind: 'role', role: 'mecanico', name: "Núcleo Adaptativo", icon: "📿", desc: "Ao usar, drena 8 de energia do alvo, ganha 8 de energia e +5% de esquiva.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'steal_energy', target: 'enemy', value: 8 }, { type: 'energy', target: 'self', value: 8 }, { type: 'stat', stat: 'eva', value: 5, target: 'self', duration: dur(skill) }]; } },

    // ===== ELEMENTO — ÁGUA (limpeza: remove debuffs e buffs, cura fluida) =====
    { id: 'agua_nevoa', kind: 'element', element: 'agua', name: "Maré Purificadora", icon: "🌫️", desc: "Ao usar, dissipa todos os buffs do oponente (limpeza ofensiva).", minCost: 40, apply(skill) { skill.effects = [...(skill.effects || []), { type: 'dispel', target: 'enemy' }]; } },
    { id: 'agua_corredeira', kind: 'element', element: 'agua', name: "Águas Restauradoras", icon: "💧", desc: "Ao usar, remove todos os seus debuffs e cura 6 HP (limpeza defensiva).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'cleanse', target: 'self' }, { type: 'heal', target: 'self', value: 6 }]; } },
    { id: 'agua_tufao', kind: 'element', element: 'agua', name: "Torrente Curativa", icon: "🌊", desc: "Ao usar, regenera 4 HP por segundo na equipe por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'regen', target: 'self', duration: dur(skill), value: 4, every: 2 }]; } },
    { id: 'agua_bruto', kind: 'element', element: 'agua', name: "Prisão de Gelo", icon: "🧊", desc: "Ao acertar, reduz a energia do alvo pela metade e congela seus movimentos (-15 esquiva).", minCost: 50, apply(skill) { skill.effects = [...(skill.effects || []), { type: 'freeze_half', target: 'enemy' }, { type: 'stat', stat: 'eva', value: -15, target: 'enemy', duration: dur(skill) }]; } },
    { id: 'agua_sublime', kind: 'element', element: 'agua', name: "Bênção das Marés", icon: "💦", desc: "Ao usar, cura 10 HP de cada aliado vivo.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal_team', target: 'self', value: 10 }]; } },

    // ===== ELEMENTO — FOGO (chamas, fúria e combustão) =====
    { id: 'fogo_chamas', kind: 'element', element: 'fogo', name: "Labareda", icon: "🔥", desc: "Ao acertar, incendeia o alvo com Chamas fortes (dano contínuo e impede cura).", minCost: 40, apply(skill) { skill.effects = [...(skill.effects || []), { type: 'flames', target: 'enemy', value: 2, duration: dur(skill), every: 1 }]; } },
    { id: 'fogo_furia', kind: 'element', element: 'fogo', name: "Fúria Ígnea", icon: "🌋", desc: "Ao usar, ganha +6 de ATK mas sofre 3 de dano direto (poder em troca de vida).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'atk', value: 6, target: 'self', duration: dur(skill) }, { type: 'damage', target: 'self', value: 3, nonlethal: true, source: '🔥 fúria' }]; } },
    { id: 'fogo_catastrofe', kind: 'element', element: 'fogo', name: "Erupção", icon: "☄️", desc: "Ao acertar, causa dano direto extra (25% do ATK) em área e deixa o alvo Vulnerável.", minCost: 40, apply(skill) { skill.effects = [...(skill.effects || []), { type: 'damage', target: 'enemy', atkPercent: 25, aoe: true, source: '☄️ erupção' }, { type: 'vulnerable', target: 'enemy', duration: dur(skill) }]; } },
    { id: 'fogo_depois', kind: 'element', element: 'fogo', name: "Fênix em Brasas", icon: "🧨", desc: "Ao usar, marca Renascimento ardente: se cair, volta com 20% da vida (1x por batalha).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'revive', target: 'self', value: 20 }]; } },
    { id: 'fogo_turbulento', kind: 'element', element: 'fogo', name: "Explosão Térmica", icon: "♨️", desc: "Ao acertar, causa dano direto em área (20% do ATK) e enfraquece o alvo (-5 ATK).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'damage', target: 'enemy', atkPercent: 20, aoe: true, source: '♨️ explosão térmica' }, { type: 'weak', target: 'enemy', value: 5, duration: dur(skill) }]; } },

    // ===== ELEMENTO — ELÉTRICO (choque, velocidade e sobrecarga) =====
    { id: 'eletrico_choque', kind: 'element', element: 'eletrico', name: "Tempestade Elétrica", icon: "⚡", desc: "Ao acertar, aplica Choque forte (dano contínuo e trava energia).", minCost: 40, apply(skill) { skill.effects = [...(skill.effects || []), { type: 'shock', target: 'enemy', duration: dur(skill), every: 2, lock: 1, damage: 2 }]; } },
    { id: 'eletrico_carga', kind: 'element', element: 'eletrico', name: "Sobrecarga", icon: "🔌", desc: "Ao usar, ganha +18 de energia (carga elétrica intensa).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'energy', target: 'self', value: 18 }]; } },
    { id: 'eletrico_colapso', kind: 'element', element: 'eletrico', name: "Apagão", icon: "🌑", desc: "Ao acertar, zera a energia do alvo e bloqueia seus buffs (exige custo ≥ 50E).", minCost: 50, apply(skill) { skill.effects = [...(skill.effects || []), { type: 'freeze_total', target: 'enemy' }, { type: 'nobuffs', target: 'enemy', duration: dur(skill) }]; } },
    { id: 'eletrico_limpador', kind: 'element', element: 'eletrico', name: "Impulso Estático", icon: "🌩️", desc: "Ao usar, a equipe ganha Pressa e +5% de esquiva por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'haste', target: 'self', duration: dur(skill) }, { type: 'stat', stat: 'eva', value: 5, target: 'self', duration: dur(skill) }]; } },
    { id: 'eletrico_fade', kind: 'element', element: 'eletrico', name: "Raio Condutor", icon: "🔋", desc: "Ao acertar, drena 10 de energia e aplica Choque leve.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'steal_energy', target: 'enemy', value: 10 }, { type: 'shock', target: 'enemy', duration: dur(skill), every: 2, lock: 1, damage: 1 }]; } },

    // ===== ELEMENTO — PLANTA (veneno, raízes e vitalidade) =====
    { id: 'planta_semente', kind: 'element', element: 'planta', name: "Semente Venenosa", icon: "🌱", desc: "Ao acertar, envenena o alvo com toxina potente por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'toxic', target: 'enemy', value: 3, duration: dur(skill) }]; } },
    { id: 'planta_esporas', kind: 'element', element: 'planta', name: "Esporos Regenerativos", icon: "🍄", desc: "Ao usar, regenera 3 HP por segundo na equipe por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'regen', target: 'self', duration: dur(skill), value: 3, every: 2 }]; } },
    { id: 'planta_folhas', kind: 'element', element: 'planta', name: "Ervas Purificantes", icon: "🍂", desc: "Ao usar, cura 8 HP e remove todos os seus debuffs (incluindo veneno).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal', target: 'self', value: 8 }, { type: 'cleanse', target: 'self' }]; } },
    { id: 'planta_ocorrendo', kind: 'element', element: 'planta', name: "Raízes Prendentes", icon: "🌿", desc: "Ao acertar, impede o alvo de trocar de lutador por 6s e reduz sua esquiva.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'noswitch', target: 'enemy', duration: 6 }, { type: 'stat', stat: 'eva', value: -12, target: 'enemy', duration: dur(skill) }]; } },
    { id: 'planta_absorto', kind: 'element', element: 'planta', name: "Parasita de Seiva", icon: "🌺", desc: "Ao acertar, drena a vida do alvo e cura 40% do dano causado.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'drain', target: 'enemy', atkPercent: 40, percent: 40 }]; } },

    // ===== ELEMENTO — VENTO (empurrão, velocidade e cortes) =====
    { id: 'vento_rajada', kind: 'element', element: 'vento', name: "Rajada Expulsiva", icon: "🌬️", desc: "Ao acertar, empurra o inimigo da frente para fora de campo (repel).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'repel', target: 'enemy' }]; } },
    { id: 'vento_velo', kind: 'element', element: 'vento', name: "Vendaval Cortante", icon: "🪶", desc: "Ao acertar, causa dano direto em área (20% do ATK) e reduz o ATK do alvo.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'damage', target: 'enemy', atkPercent: 20, aoe: true, source: '🌬️ vendaval' }, { type: 'stat', stat: 'atk', value: -4, target: 'enemy', duration: dur(skill) }]; } },
    { id: 'vento_typhoon', kind: 'element', element: 'vento', name: "Dança do Tufão", icon: "🌪️", desc: "Ao usar, ganha +20% de esquiva e +10% de crítico por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'eva', value: 20, target: 'self', duration: dur(skill) }, { type: 'stat', stat: 'crit', value: 10, target: 'self', duration: dur(skill) }]; } },
    { id: 'vento_alcance', kind: 'element', element: 'vento', name: "Lâmina de Ar", icon: "🍃", desc: "Ao acertar, enfraquece o alvo (-7 ATK) e reduz seu crítico por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'weak', target: 'enemy', value: 7, duration: dur(skill) }, { type: 'stat', stat: 'crit', value: -12, target: 'enemy', duration: dur(skill) }]; } },
    { id: 'vento_sobrecarga', kind: 'element', element: 'vento', name: "Corrente Ascendente", icon: "🌀", desc: "Ao usar, ganha +14 de energia e a equipe ganha Pressa breve.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'energy', target: 'self', value: 14 }, { type: 'haste', target: 'self', duration: dur(skill, 3) }]; } },

    // ===== ELEMENTO — TERRA (atordoamento, defesa e ruptura) =====
    { id: 'terra_pedra', kind: 'element', element: 'terra', name: "Pele de Pedra", icon: "🪨", desc: "Ao usar, ganha Muralha pesada: cada golpe recebido reduz muito o dano sofrido.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'bulwark', target: 'self', duration: dur(skill), reducePerHit: 10, maxStacks: 5, maxReduce: 60, healPerHit: 2 }]; } },
    { id: 'terra_fraqueza', kind: 'element', element: 'terra', name: "Fissura", icon: "⛰️", desc: "Ao acertar, o alvo fica Vulnerável e com a esquiva reduzida por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'vulnerable', target: 'enemy', duration: dur(skill) }, { type: 'stat', stat: 'eva', value: -18, target: 'enemy', duration: dur(skill) }]; } },
    { id: 'terra_impacto', kind: 'element', element: 'terra', name: "Terremoto", icon: "🌋", desc: "Ao acertar, atordoa o alvo e causa dano direto em área (20% do ATK).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stun', target: 'enemy', duration: dur(skill, 2) }, { type: 'damage', target: 'enemy', atkPercent: 20, aoe: true, source: '🌋 terremoto' }]; } },
    { id: 'terra_pedregosa', kind: 'element', element: 'terra', name: "Armadura Rochosa", icon: "🗿", desc: "Ao usar, reduz pela metade o dano recebido e ganha um escudo.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'guard', target: 'self', duration: dur(skill) }, { type: 'shield', target: 'self', duration: dur(skill) }]; } },
    { id: 'terra_convergente', kind: 'element', element: 'terra', name: "Peso da Montanha", icon: "🏔️", desc: "Ao acertar, impede a troca do alvo por 6s e reduz seu ATK (exige custo ≥ 50E).", minCost: 50, apply(skill) { skill.effects = [...(skill.effects || []), { type: 'noswitch', target: 'enemy', duration: 6 }, { type: 'stat', stat: 'atk', value: -5, target: 'enemy', duration: dur(skill) }]; } },

    // ===== ELEMENTO — TREVAS (maldição, dreno e medo) =====
    { id: 'trevas_maldicao', kind: 'element', element: 'trevas', name: "Maldição Sombria", icon: "🌘", desc: "Ao acertar, amaldiçoa o alvo (energia rende 50% menos) por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'curse', target: 'enemy', duration: dur(skill) }]; } },
    { id: 'trevas_nevoa', kind: 'element', element: 'trevas', name: "Abraço das Sombras", icon: "🌑", desc: "Ao usar, drena 35% do dano causado em vida e ganha Intangível por 1s.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'lifesteal', percent: 35, floor1: true }, { type: 'intangible', target: 'self', duration: 1 }]; } },
    { id: 'trevas_fractal', kind: 'element', element: 'trevas', name: "Terror Paralisante", icon: "🕸️", desc: "Ao acertar, impede o alvo de trocar por 6s e aplica medo (reduz crítico).", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'noswitch', target: 'enemy', duration: 6 }, { type: 'stat', stat: 'crit', value: -15, target: 'enemy', duration: dur(skill) }]; } },
    { id: 'trevas_silencioso', kind: 'element', element: 'trevas', name: "Selo Profano", icon: "🚫", desc: "Ao acertar, o alvo não pode receber buffs e não pode trocar por 4s.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'nobuffs', target: 'enemy', duration: dur(skill) }, { type: 'noswitch', target: 'enemy', duration: 4 }]; } },
    { id: 'trevas_abyssal', kind: 'element', element: 'trevas', name: "Toque do Abismo", icon: "🕳️", desc: "Ao acertar, drena 12 de energia do alvo e reduz seu ATK por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'steal_energy', target: 'enemy', value: 12 }, { type: 'weak', target: 'enemy', value: 5, duration: dur(skill) }]; } },

    // ===== ELEMENTO — LUZ (purificação, proteção e bênção) =====
    { id: 'luz_atena', kind: 'element', element: 'luz', name: "Clarão Purificador", icon: "🌟", desc: "Ao usar, cura 10 HP, remove seus debuffs e dissipa os buffs do inimigo.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal', target: 'self', value: 10 }, { type: 'cleanse', target: 'self' }, { type: 'dispel', target: 'enemy' }]; } },
    { id: 'luz_imagem', kind: 'element', element: 'luz', name: "Égide Sagrada", icon: "✨", desc: "Ao usar, ganha um escudo e reduz pela metade o dano recebido por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'shield', target: 'self', duration: dur(skill) }, { type: 'guard', target: 'self', duration: dur(skill) }]; } },
    { id: 'luz_final', kind: 'element', element: 'luz', name: "Milagre", icon: "🕯️", desc: "Ao usar, cura 30 HP em si e ganha Renascimento (25% da vida, 1x) (exige custo ≥ 40E).", minCost: 40, apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal', target: 'self', value: 30 }, { type: 'revive', target: 'self', value: 25 }]; } },
    { id: 'luz_fidelidade', kind: 'element', element: 'luz', name: "Bênção Protetora", icon: "🛡️", desc: "Ao usar, parte do dano dos aliados é redirecionada para você e a equipe regenera 2 HP/s.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'protector', target: 'self', duration: dur(skill), share: 0.4, reduce: 0.25 }, { type: 'regen', target: 'self', duration: dur(skill), value: 2, every: 2 }]; } },
    { id: 'luz_absoluta', kind: 'element', element: 'luz', name: "Aurora Radiante", icon: "🌞", desc: "Ao usar, cura 10 HP de cada aliado e concede +10 de energia à equipe (exige custo ≥ 40E).", minCost: 40, apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal_team', target: 'self', value: 10 }, { type: 'energy', target: 'self', value: 10 }]; } },

    // ===== ELEMENTO — NEUTRO (adaptação, cópia e versatilidade) =====
    { id: 'neutro_absorto', kind: 'element', element: 'neutro', name: "Adaptação Tática", icon: "🔁", desc: "Ao usar, ganha +4 de ATK, +10% de crítico e +10% de esquiva por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'atk', value: 4, target: 'self', duration: dur(skill) }, { type: 'stat', stat: 'crit', value: 10, target: 'self', duration: dur(skill) }, { type: 'stat', stat: 'eva', value: 10, target: 'self', duration: dur(skill) }]; } },
    { id: 'neutro_rastro', kind: 'element', element: 'neutro', name: "Mimetismo Ofensivo", icon: "🍃", desc: "Ao acertar, copia a pressão: aplica Vulnerável e drena 6 de energia do alvo.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'vulnerable', target: 'enemy', duration: dur(skill) }, { type: 'steal_energy', target: 'enemy', value: 6 }]; } },
    { id: 'neutro_fluxo', kind: 'element', element: 'neutro', name: "Equilíbrio Perfeito", icon: "🌊", desc: "Ao usar, cura 8 HP, ganha +12 de energia e remove seus debuffs.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal', target: 'self', value: 8 }, { type: 'energy', target: 'self', value: 12 }, { type: 'cleanse', target: 'self' }]; } },
    { id: 'neutro_pressao', kind: 'element', element: 'neutro', name: "Mimetismo Defensivo", icon: "🛡️", desc: "Ao usar, entra em contra-ataque (devolve dano recebido + 40% do seu ATK) e ganha um escudo por alguns segundos.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'counter', target: 'self', duration: dur(skill), value: 10, reflectAtk: 0.4 }, { type: 'shield', target: 'self', duration: dur(skill) }]; } },
    { id: 'neutro_muralha', kind: 'element', element: 'neutro', name: "Instinto Camaleão", icon: "🎯", desc: "Ao usar, invoca um boneco assistente que ataca junto e ganha +8% de crítico.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'summon', target: 'self', name: 'Eco', icon: '🔁', mode: 'assist', atkPercent: 40, attacks: 3, duration: 12 }, { type: 'stat', stat: 'crit', value: 8, target: 'self', duration: dur(skill) }]; } },

    // ===== EXTRAS CRIATIVOS (novos despertares por tipo) =====
    { id: 'golpe_execucao', kind: 'dmg', name: "Execução", icon: "🗡️", desc: "Causa dano direto extra (20% do ATK) além do golpe.", apply(skill) { skill.effects = [...(skill.effects || []), { type: 'damage', target: 'enemy', atkPercent: 20, source: '🗡️ execução' }]; } },
    { id: 'golpe_recuo', kind: 'dmg', name: "Golpe Aprisionante", icon: "⛓️", desc: "Ao acertar, impede o alvo de trocar por 5s e reduz seu ATK (exige custo ≥ 40E).", minCost: 40, apply(skill) { skill.effects = [...(skill.effects || []), { type: 'noswitch', target: 'enemy', duration: 5 }, { type: 'stat', stat: 'atk', value: -3, target: 'enemy', duration: dur(skill) }]; } },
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
