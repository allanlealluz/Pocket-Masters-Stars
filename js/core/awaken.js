// js/awaken.js — DESPERTAR (Treinador): regras puras sobre um recurso que muda a habilidade para sempre.
//
//   p.chars[id].awake = { "0": "sangria", "2": "quebra_aco" }   // slot da skill (índice) -> awakening id
//
// Regras:
//   • Só no nível MÁXIMO do personagem.
//   • Preço caro (800 a 1500 por habilidade), uma vez por habilidade.
//   • Dá para RESETAR: devolve metade e pode despertar de novo.
//   • Os despertares são ESPECÍFICOS POR TIPO de habilidade:
//       ataque | cura | buff | debuff | roubo
//
// Cada despertar vira um efeito EXTRA colado na habilidade (ou uma edição nela), passando pelo
// mesmo normalize do motor. Nada fica fora do motor.
import { RULES } from './balance.js';

const MAX_LV = Object.fromEntries(Object.values(RULES).map(r => [r.db, r.maxLv]));
const rkOf = (r) => {
    const v = String(r || 'normal').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (v === 'comum' || v === 'normal') return 'normal';
    if (v === 'raro' || v === 'rare') return 'rare';
    if (v === 'epico' || v === 'epic') return 'epic';
    if (v === 'lendario' || v === 'legendary') return 'legendary';
    return v;
};
export const maxLevelFor = (entry) => MAX_LV[rkOf(entry?.r)] ?? 20;
export const isAwakenable = (entry) => !!entry && (entry.lv || 1) >= maxLevelFor(entry);

// preço do despertar: pela CUSTO DA HABILIDADE (energia), de 800 (barata de usar) a 2.000 (poderosa).
export const AWAKEN_PRICE_MIN = 800;
export const AWAKEN_PRICE_MAX = 2000;
export const AWAKEN_REFUND = 0.5;
// 800 (custo 10E) → 2.000 (custo 78E), linear
export const priceForCost = (cost) => {
    const c = Math.max(0, Number(cost) || 10);
    return Math.min(AWAKEN_PRICE_MAX, Math.max(AWAKEN_PRICE_MIN, Math.round(800 + (c - 10) * (1200 / 68))));
};
export const awakePrice = (skillCost) => priceForCost(skillCost);
// a passagem do valor pago fica registrada no perfil (e.awakePrice), então o reset não depende do catálogo
export const awakeRefundFor = (entry, slot) => {
    const base = Number(entry?.awakePrice?.[String(slot)]) || awakePrice(0);
    return Math.floor(base * AWAKEN_REFUND);
};

export const AWAKE_MAX = 3;
export const slotAwake = (entry, slot) => entry?.awake?.[String(slot)] || null;
export const awakeCount = (entry) => Object.keys(entry?.awake || {}).length;
export const AWAKENING = (id) => AWAKENINGS.find(a => a.id === id) || null;
// despertares válidos para uma habilidade (pelo tipo; roubo tem a sua classe)
export const awakePool = (skill) => {
    if (!skill) return [];
    if (skill.steal) return AWAKENINGS.filter(a => a.kind === 'steal');
    const t = String(skill.type || '').toLowerCase();
    return AWAKENINGS.filter(a => a.kind === t);
};

// escala a duração de todos os efeitos de uma skill (usado por aura_estendida / maldicao_profunda)
const scaleDuration = (skill, factor, min = 1) => {
    for (const ef of skill.effects || []) {
        if (typeof ef.duration === 'number' && ef.duration > 0) {
            ef.duration = Math.max(min, Math.round(ef.duration * factor));
        }
    }
};

// ---------- os despertares (todos usam efeitos/mecânicas que já existem no motor) ----------
export const AWAKENINGS = [
    // ===== ATAQUE (skills de dano) =====
    { id: 'golpe_pesado', kind: 'dmg', name: 'Golpe pesado', icon: '🔨', desc: 'O multiplicador da habilidade sobe +0,20.',
      apply(skill) { skill.mult = Math.round((Number(skill.mult) || 0) * 10 + 2) / 10; } },
    { id: 'marca_predador', kind: 'dmg', name: 'Marca do predador', icon: '🎯', desc: 'Ao acertar, o alvo fica Vulnerável por 4s (recebe mais dano).',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'vulnerable', target: 'enemy', duration: 4 }]; } },
    { id: 'sangria', kind: 'dmg', name: 'Sangria', icon: '🩸', desc: 'A habilidade drena: cura 40% do dano causado (1 no mínimo).',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'lifesteal', percent: 40, floor1: true }]; } },

    // ===== CURA =====
    { id: 'mao_abençoada', kind: 'heal', name: 'Mão abençoada', icon: '🙏', desc: 'Cura adicional igual a 25% da VIDA MÁXIMA de quem cura.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal_max', target: 'self', value: 25 }]; } },
    { id: 'espirito_suporte', kind: 'heal', name: 'Espírito de suporte', icon: '🔰', desc: 'Ao usar, ganha um escudo que bloqueia o próximo golpe por 5s.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'shield', target: 'self', duration: 5 }]; } },
    { id: 'guarda_sagrada', kind: 'heal', name: 'Guarda Sagrada', icon: '🛡️', desc: 'Ao usar, o dano recebido é dividido pela metade por 6s.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'guard', target: 'self', duration: 6 }]; } },
    { id: 'protetor', kind: 'heal', name: 'Protetor', icon: '🤝', desc: 'Enquanto durar, parte do dano que os aliados levariam vem para você.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'protector', target: 'self', duration: 8, share: 0.5, reduce: 0.3 }]; } },

    // ===== BUFF =====
    { id: 'aura_estendida', kind: 'buff', name: 'Aura prolongada', icon: '✨', desc: 'Todos os efeitos da habilidade duram 50% mais.',
      apply(skill) { scaleDuration(skill, 1.5); } },
    { id: 'solidez', kind: 'buff', name: 'Solidez', icon: '⚔️', desc: 'Ao usar, ganha +4 de ATK por 6s.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'atk', value: 4, target: 'self', duration: 6 }]; } },
    { id: 'barreira', kind: 'buff', name: 'Barreira', icon: '🔰', desc: 'Ao usar, um escudo bloqueia o próximo golpe por 5s.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'shield', target: 'self', duration: 5 }]; } },
    { id: 'alento', kind: 'buff', name: 'Alento vital', icon: '💚', desc: 'Ao usar, cura 10 HP do próprio personagem.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal', target: 'self', value: 10 }]; } },

    // ===== DEBUFF =====
    { id: 'maldicao_profunda', kind: 'debuff', name: 'Maldição profunda', icon: '⏳', desc: 'Todos os efeitos da habilidade duram 20% mais.',
      apply(skill) { scaleDuration(skill, 1.20); } },
    { id: 'quebra_aco', kind: 'debuff', name: 'Quebra-aço', icon: '🔨', desc: 'Ao usar, dissipa todos os buffs do oponente.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'dispel', target: 'enemy' }]; } },
    { id: 'marca_toxica', kind: 'debuff', name: 'Marca tóxica', icon: '🧪', desc: 'Ao usar, envenena o alvo por 5s (2 de dano por segundo).',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'toxic', target: 'enemy', value: 2, duration: 5 }]; } },
    { id: 'selo_ferro', kind: 'debuff', name: 'Selo de ferro', icon: '⛓️', desc: 'Ao usar, o oponente não recebe buffs por 4s.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'nobuffs', target: 'enemy', duration: 4 }]; } },

    // ===== ROUBO (skills com "steal") =====
    { id: 'roubo_estendido', kind: 'steal', name: 'Roubo prolongado', icon: '⏳', desc: 'A habilidade roubada/copiada dura 5s a mais.',
      apply(skill) { if (skill.steal) skill.steal.duration = (Number(skill.steal.duration) || 12) + 5; } },
    { id: 'copia_tentadora', kind: 'steal', name: 'Cópia tentadora', icon: '🎟️', desc: 'A habilidade copiada custa 35% a menos (antes, 25%).',
      apply() { /* tratado no roubo (steal.js) pelo despertar da skill */ } },
    { id: 'casamento_mental', kind: 'steal', name: 'Casamento mental', icon: '✦', desc: 'Ao roubar/copiar, ganha +3 de ATK por 8s.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'atk', value: 3, target: 'self', duration: 8 }]; } },
    { id: 'predador', kind: 'steal', name: 'Predador', icon: '🦷', desc: 'A habilidade roubada/copiada ataca com a tipagem e o papel de quem a usou antes (a vantagem de tipo é calculada com a dele).',
      apply(skill) { skill.stealMimic = true; } }
];

// ---------- aplica o despertar numa ficha pronta para a luta (muta os dados) ----------
// entry = { awake: { slot: id } } ; fighter = a ficha do applyProgress/enemySpent/etc.
export function applyAwake(entry, fighter) {
    const aw = entry?.awake;
    if (!aw) return fighter;
    for (const [slot, id] of Object.entries(aw)) {
        const i = Number(slot);
        const def = AWAKENING(id);
        const skill = Number.isInteger(i) ? fighter?.skills?.[i] : null;
        if (!skill || !def) continue;
        if (!awakePool(skill).includes(def)) continue;      // a skill mudou (ex.: transformação): despertar ignora o slot
        def.apply(skill);
        skill.awake = id;                                   // a UI realça a marca (borda dourada)
    }
    return fighter;
}
