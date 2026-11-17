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

// escala a duração de todos os efeitos de uma skill (usado por aura_estendida / maldicao_profunda)
const scaleDuration = (skill, factor, min = 1) => {
    for (const ef of skill.effects || []) {
        if (typeof ef.duration === 'number' && ef.duration > 0) {
            ef.duration = Math.max(min, Math.round(ef.duration * factor));
        }
    }
};
// duração dos despertares: quanto maior o custo da hab, mais tempo dura.
// custo ÷ 10, mínimo 3s  (ex.: 10E → 3s · 30E → 3s · 45E → 5s · 60E → 6s · 80E → 8s)
const dur = (skill, min = 3) => Math.max(min, Math.round((Number(skill?.cost) || 10) / 10));

// despertares válidos para uma habilidade + seu personagem (tipo + papel + elementos, com a trava de custo)
export const awakePool = (skill, char) => awakeCandidates(skill, char).filter(a => !a.minCost || (Number(skill.cost) || 0) >= a.minCost);
// lista completa, sem a trava de custo (para a UI mostrar como "🔒 requer custo 40E+")
export const awakeCandidates = (skill, char) => {
    if (!skill) return [];
    const out = [];
    // tipo da habilidade
    if (skill.steal) out.push(...AWAKENINGS.filter(a => a.kind === 'steal'));
    else {
        const t = String(skill.type || '').toLowerCase();
        out.push(...AWAKENINGS.filter(a => a.kind === t));
    }
    // papel do personagem
    const role = roleOf(char?.role);
    if (role) out.push(...AWAKENINGS.filter(a => a.kind === 'role' && a.role === role));
    // elementos do personagem (um personagem pode ter mais de um)
    for (const t of char?.types || []) {
        const el = elementOf(t);
        out.push(...AWAKENINGS.filter(a => a.kind === 'element' && a.element === el));
    }
    // transformação parcial: a habilidade que contém a forma ganha despertares próprios
    const hasForm = (skill?.effects || []).some(e => e && e.type === 'transform' && e.form);
    if (hasForm) out.push(...AWAKENINGS.filter(a => a.kind === 'transform'));
    const seen = new Set();
    return out.filter(a => (seen.has(a.id) ? false : (seen.add(a.id), true)));
};

// ---------- os despertares (todos usam efeitos/mecânicas que já existem no motor) ----------
export const AWAKENINGS = [
    // ===== ATAQUE (skills de dano) =====
    { id: 'golpe_pesado', kind: 'dmg', name: 'Golpe pesado', icon: '🔨', desc: 'O multiplicador da habilidade sobe +0,20.',
      apply(skill) { skill.mult = Math.round((Number(skill.mult) || 0) * 10 + 2) / 10; } },
    { id: 'marca_predador', kind: 'dmg', name: 'Marca do predador', icon: '🎯', desc: 'Ao acertar, o alvo fica Vulnerável por alguns segundos (recebe mais dano)..',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'vulnerable', target: 'enemy', duration: dur(skill) }]; } },
    { id: 'sangria', kind: 'dmg', name: 'Sangria', icon: '🩸', desc: 'A habilidade drena: cura 40% do dano causado (1 no mínimo).',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'lifesteal', percent: 40, floor1: true }]; } },

    // ataque adicional
    { id: 'golpe_atonal', kind: 'dmg', name: 'Golpe Atônico', icon: '💥', desc: 'Ao acertar, atordoa o alvo por 1s.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stun', target: 'enemy', duration: 1 }]; } },
    { id: 'golpe_relâmpago', kind: 'dmg', name: 'Golpe Relâmpago', icon: '⚡', desc: 'Ao acertar, o alvo fica Choque (dano ao longo do tempo + trava a energia).',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'shock', target: 'enemy', duration: dur(skill), every: 2, lock: 1, damage: 1 }]; } },

    // ===== CURA =====
    { id: 'mao_abençoada', kind: 'heal', name: 'Mão abençoada', icon: '🙏', desc: 'Cura adicional igual a 25% da VIDA MÁXIMA de quem cura.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal_max', target: 'self', value: 25 }]; } },
    { id: 'espirito_suporte', kind: 'heal', name: 'Espírito de suporte', icon: '🔰', desc: 'Ao usar, ganha um escudo que bloqueia o próximo golpe por alguns segundos.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'shield', target: 'self', duration: dur(skill) }]; } },
    { id: 'guarda_sagrada', kind: 'heal', name: 'Guarda Sagrada', icon: '🛡️', desc: 'Ao usar, o dano recebido é dividido pela metade por alguns segundos.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'guard', target: 'self', duration: dur(skill) }]; } },
    { id: 'protetor', kind: 'heal', name: 'Protetor', icon: '🤝', desc: 'Enquanto durar, parte do dano que os aliados levariam vem para você.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'protector', target: 'self', duration: dur(skill), share: 0.5, reduce: 0.3 }]; } },

    // cura adicional
    { id: 'cura_perseveranca', kind: 'heal', name: 'Cura Persistente', icon: '💧', desc: 'Ao curar, ganha +12 HP adicionais.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal', target: 'self', value: 12 }]; } },
    { id: 'cura_guerreiro', kind: 'heal', name: 'Cura de Batalha', icon: '⚔️', desc: 'Ao usar, ganha +3 de ATK por alguns segundos (acompanhando o custo da habilidade).',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'atk', value: 3, target: 'self', duration: dur(skill) }]; } },

    // ===== BUFF =====
    { id: 'aura_estendida', kind: 'buff', name: 'Aura prolongada', icon: '✨', desc: 'Todos os efeitos da habilidade duram 50% mais.',
      apply(skill) { scaleDuration(skill, 1.5); } },
    { id: 'solidez', kind: 'buff', name: 'Solidez', icon: '⚔️', desc: 'Ao usar, ganha +4 de ATK por alguns segundos.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'atk', value: 4, target: 'self', duration: dur(skill) }]; } },
    { id: 'barreira', kind: 'buff', name: 'Barreira', icon: '🔰', desc: 'Ao usar, um escudo bloqueia o próximo golpe por alguns segundos.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'shield', target: 'self', duration: dur(skill) }]; } },
    { id: 'alento', kind: 'buff', name: 'Alento vital', icon: '💚', desc: 'Ao usar, cura 10 HP do próprio personagem.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal', target: 'self', value: 10 }]; } },

    // buff adicional
    { id: 'aura_vital', kind: 'buff', name: 'Aura Vital', icon: '🔋', desc: 'Ao usar, ganha +10 de energia.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'energy', target: 'self', value: 10 }]; } },
    { id: 'aura_persa', kind: 'buff', name: 'Aura Persa', icon: '🗡️', desc: 'Ao usar, ganha +2 de ATK por alguns segundos (acompanhando o custo da habilidade).',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'atk', value: 2, target: 'self', duration: dur(skill) }]; } },
    { id: 'muralha_viva', kind: 'buff', name: 'Muralha Viva', icon: '🧱', desc: 'Ao usar, ganha Muralha (cada golpe recebido reduz o dano sofrido).',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'bulwark', target: 'self', duration: dur(skill), reducePerHit: 10, maxStacks: 5, maxReduce: 50, dmgPerHit: 5, healPerHit: 2 }]; } },
    { id: 'purificacao', kind: 'buff', name: 'Purificação', icon: '✨', desc: 'Ao usar, remove todos os seus debuffs (incluindo veneno).',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'cleanse', target: 'self' }]; } },
    { id: 'ruptura', kind: 'buff', name: 'Ruptura', icon: '🧹', desc: 'Ao usar, dissipa todos os buffs do oponente.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'dispel', target: 'enemy' }]; } },

    // ===== DEBUFF =====
    { id: 'maldicao_profunda', kind: 'debuff', name: 'Maldição profunda', icon: '⏳', desc: 'Todos os efeitos da habilidade duram 20% mais.',
      apply(skill) { scaleDuration(skill, 1.20); } },
    { id: 'quebra_aco', kind: 'debuff', name: 'Quebra-aço', icon: '🔨', desc: 'Ao usar, dissipa todos os buffs do oponente.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'dispel', target: 'enemy' }]; } },
    { id: 'debilidade', kind: 'debuff', name: 'Debilidade', icon: '💀', desc: 'Ao acertar, o alvo perde 4 de ATK por alguns segundos.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'atk', value: -4, target: 'enemy', duration: dur(skill) }]; } },
    { id: 'selo_ferro', kind: 'debuff', name: 'Selo de ferro', icon: '⛓️', desc: 'Ao usar, o oponente não recebe buffs.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'nobuffs', target: 'enemy', duration: dur(skill) }]; } },
    { id: 'maldicao_anatema', kind: 'debuff', name: 'Maldição do Anatema', icon: '🌀', desc: 'Ao acertar, o alvo perde 10 de energia.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'steal_energy', target: 'enemy', value: 10 }]; } },
    { id: 'maldicao_aturdente', kind: 'debuff', name: 'Maldição Atordoante', icon: '😵', desc: 'Ao acertar, atordoa o alvo por 2s.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stun', target: 'enemy', duration: 2 }]; } },

    // ===== ROUBO (skills com "steal") =====
    { id: 'roubo_estendido', kind: 'steal', name: 'Roubo prolongado', icon: '⏳', desc: 'A habilidade roubada/copiada dura 5s a mais (12s → 17s).',
      apply(skill) { if (skill.steal) skill.steal.duration = (Number(skill.steal.duration) || 12) + 5; } },
    { id: 'copia_tentadora', kind: 'steal', name: 'Cópia tentadora', icon: '🎟️', desc: 'A habilidade copiada custa 35% a menos (antes, 25%).',
      apply() { /* tratado no roubo (steal.js) pelo despertar da skill */ } },
    { id: 'casamento_mental', kind: 'steal', name: 'Casamento mental', icon: '✦', desc: 'Ao roubar/copiar, ganha +3 de ATK por alguns segundos.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'atk', value: 3, target: 'self', duration: dur(skill) }]; } },
    { id: 'predador', kind: 'steal', name: 'Predador', icon: '🦷', desc: 'A habilidade roubada/copiada ataca com a tipagem e o papel do dono original: em 1v1 o multiplicador fica neutro; em 3v3/área, acerta as fraquezas do time dele.',
      apply() { /* verificado em steal.js (clone recebe castRole/castTypes) e em skill.js (strike usa-os) */ } },

    // ===== PAPEL — HERÓI =====
    { id: 'heroi_muralha', kind: 'role', role: 'heroi', name: 'Muralha do Herói', icon: '🛡️', desc: 'Ao usar, ganha um escudo (bloqueia o próximo golpe) por alguns segundos.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'shield', target: 'self', duration: dur(skill) }]; } },
    { id: 'heroi_protetor', kind: 'role', role: 'heroi', name: 'Protetor da Guilda', icon: '🤝', desc: 'Ao usar, ganha Protetor por alguns segundos (a sua parte do dano vem para você).',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'protector', target: 'self', duration: dur(skill), share: 0.5, reduce: 0.3 }]; } },
    { id: 'heroi_vingador', kind: 'role', role: 'heroi', name: 'Vingador', icon: '💀', desc: 'Habilidades de dano passam a causar 𝗩𝗶𝗻𝗴𝗮𝗻ç𝗮 𝗱𝗲 𝟬,𝟯: quanto menos vida você tiver, MUITO mais dano você causa.',
      minCost: 40,
      apply(skill) { skill.vengeance = (Number(skill.vengeance) || 0) + 0.3; } },

    // ===== PAPEL — MÁGICO =====
    { id: 'magico_mente', kind: 'role', role: 'magico', name: 'Mente Absurda', icon: '🧠', desc: 'Ao usar, ganha +15 de energia.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'energy', target: 'self', value: 15 }]; } },
    { id: 'magico_alquimia', kind: 'role', role: 'magico', name: 'Alquimia', icon: '⚗️', desc: 'Ao usar, dissipa todos os buffs do oponente.',
      minCost: 40,
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'dispel', target: 'enemy' }]; } },
    { id: 'magico_pressa', kind: 'role', role: 'magico', name: 'Mente Rápida', icon: '⚡', desc: 'Ao usar, a equipe ganha Pressa (energia 2x mais rápido) por alguns segundos.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'haste', target: 'self', duration: dur(skill) }]; } },

    // ===== PAPEL — SELVAGEM =====
    { id: 'selvagem_ferocidade', kind: 'role', role: 'selvagem', name: 'Instinto Feral', icon: '🐆', desc: 'Ao usar, ganha +10% de chance Crítica por alguns segundos.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'crit', value: 10, target: 'self', duration: dur(skill) }]; } },
    { id: 'selvagem_mordida', kind: 'role', role: 'selvagem', name: 'Mordida Faminta', icon: '🦷', desc: 'A habilidade drena: cura 40% do dano causado.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'lifesteal', percent: 40, floor1: true }]; } },
    { id: 'selvagem_fome', kind: 'role', role: 'selvagem', name: 'Fome de Presa', icon: '🪤', desc: 'Ao acertar, rouba 10 de energia do oponente.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'steal_energy', target: 'enemy', value: 10 }]; } },

    // ===== PAPEL — FOFO =====
    { id: 'fofo_coracao', kind: 'role', role: 'fofo', name: 'Coração Dócil', icon: '💗', desc: 'Ao usar, o dano recebido é dividido pela metade por alguns segundos.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'guard', target: 'self', duration: dur(skill) }]; } },
    { id: 'fofo_carinho', kind: 'role', role: 'fofo', name: 'Cura por Carinho', icon: '💞', desc: 'Ao usar, cura 10 HP.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal', target: 'self', value: 10 }]; } },
    { id: 'fofo_regeneracao', kind: 'role', role: 'fofo', name: 'Afeto', icon: '🌸', desc: 'Ao usar, regenera 2 HP por segundo por alguns segundos.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'regen', target: 'self', duration: dur(skill), value: 2, every: 2 }]; } },

    // ===== PAPEL — LUTADOR =====
    { id: 'lutador_punho', kind: 'role', role: 'lutador', name: 'Punho Pesado', icon: '👊', desc: 'Ao usar, ganha +4 de ATK por alguns segundos.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'atk', value: 4, target: 'self', duration: dur(skill) }]; } },
    { id: 'lutador_crit', kind: 'role', role: 'lutador', name: 'Dose de Impacto', icon: '💥', desc: 'Ao usar, ganha +10% de chance Crítica por alguns segundos.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'crit', value: 10, target: 'self', duration: dur(skill) }]; } },
    { id: 'lutador_pressa', kind: 'role', role: 'lutador', name: 'Golpe Final', icon: '🥊', desc: 'Ao acertar, rouba 8 de energia do oponente.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'steal_energy', target: 'enemy', value: 8 }]; } },

    // ===== PAPEL — MECÂNICO =====
    { id: 'mecanico_nanopots', kind: 'role', role: 'mecanico', name: 'Nanobots', icon: '🔩', desc: 'Ao usar, regenera 2 HP por segundo por alguns segundos.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'regen', target: 'self', duration: dur(skill), value: 2, every: 2 }]; } },
    { id: 'mecanico_overclock', kind: 'role', role: 'mecanico', name: 'Overclock', icon: '⚙️', desc: 'Ao usar, a equipe ganha Pressa (energia 2x mais rápido) por alguns segundos.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'haste', target: 'self', duration: dur(skill) }]; } },
    { id: 'mecanico_escudo', kind: 'role', role: 'mecanico', name: 'Escudo Paramétrico', icon: '🧱', desc: 'Ao usar, ganha um escudo (bloqueia o próximo golpe) por alguns segundos.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'shield', target: 'self', duration: dur(skill) }]; } },

    // ===== ELEMENTO — ÁGUA =====
    { id: 'agua_nevoa', kind: 'element', element: 'agua', name: 'Névoa', icon: '🌫️', desc: 'Ao usar, dissipa todos os buffs do oponente.',
      minCost: 40,
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'dispel', target: 'enemy' }]; } },
    { id: 'agua_corredeira', kind: 'element', element: 'agua', name: 'Correnteza', icon: '💧', desc: 'Ao usar, cura 10 HP.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal', target: 'self', value: 10 }]; } },

    // ===== ELEMENTO — FOGO =====
    { id: 'fogo_chamas', kind: 'element', element: 'fogo', name: 'Chamas', icon: '🔥', desc: 'Ao acertar, o alvo pega fogo por alguns segundos (chamas: não cura enquanto queima).',
      minCost: 40,
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'flames', target: 'enemy', value: 2, duration: dur(skill), every: 1 }]; } },
    { id: 'fogo_furia', kind: 'element', element: 'fogo', name: 'Fogo Interior', icon: '🌋', desc: 'Ao usar, ganha +4 de ATK por alguns segundos.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'atk', value: 4, target: 'self', duration: dur(skill) }]; } },

    // ===== ELEMENTO — ELÉTRICO =====
    { id: 'eletrico_choque', kind: 'element', element: 'eletrico', name: 'Choque Total', icon: '⚡', desc: 'Ao acertar, choca o alvo por alguns segundos (dano ao longo do tempo + trava a energia)..',
      minCost: 40,
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'shock', target: 'enemy', duration: dur(skill), every: 2, lock: 1, damage: 2 }]; } },
    { id: 'eletrico_carga', kind: 'element', element: 'eletrico', name: 'Sobrencarga', icon: '🔌', desc: 'Ao usar, a equipe ganha Pressa (energia 2x mais rápido) por alguns segundos.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'haste', target: 'self', duration: dur(skill) }]; } },

    // ===== ELEMENTO — PLANTA =====
    { id: 'planta_semente', kind: 'element', element: 'planta', name: 'Semente da Vida', icon: '🌱', desc: 'Ao usar, regenera 2 HP por segundo por alguns segundos.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'regen', target: 'self', duration: dur(skill), value: 2, every: 2 }]; } },
    { id: 'planta_esporas', kind: 'element', element: 'planta', name: 'Esporos', icon: '🍄', desc: 'Ao acertar, envenena o alvo por alguns segundos (2 de dano por segundo)..',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'toxic', target: 'enemy', value: 2, duration: dur(skill) }]; } },

    // ===== ELEMENTO — VENTO =====
    { id: 'vento_rajada', kind: 'element', element: 'vento', name: 'Rajada', icon: '🌬️', desc: 'Ao usar, a equipe ganha Pressa (energia 2x mais rápido) por alguns segundos.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'haste', target: 'self', duration: dur(skill) }]; } },
    { id: 'vento_velo', kind: 'element', element: 'vento', name: 'Véu', icon: '🪶', desc: 'Ao usar, ganha +10% de esquiva por alguns segundos.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'eva', value: 10, target: 'self', duration: dur(skill) }]; } },

    // ===== ELEMENTO — TERRA =====
    { id: 'terra_pedra', kind: 'element', element: 'terra', name: 'Pedra Viva', icon: '🪨', desc: 'Ao usar, ganha Muralha (cada golpe que leva reduz o dano recebido).',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'bulwark', target: 'self', duration: dur(skill), reducePerHit: 8, maxStacks: 5, healPerHit: 2 }]; } },
    { id: 'terra_fraqueza', kind: 'element', element: 'terra', name: 'Pés de Pedra', icon: '⛰️', desc: 'Ao acertar, o alvo fica Vulnerável por alguns segundos (recebe mais dano)..',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'vulnerable', target: 'enemy', duration: dur(skill) }]; } },

    // ===== ELEMENTO — TREVAS =====
    { id: 'trevas_maldicao', kind: 'element', element: 'trevas', name: 'Maldição', icon: '🌘', desc: 'Ao acertar, amaldiçoa o oponente por alguns segundos (energia rende 50% menos)..',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'curse', target: 'enemy', duration: dur(skill) }]; } },
    { id: 'trevas_nevoa', kind: 'element', element: 'trevas', name: 'Névoa Negra', icon: '🌑', desc: 'Ao usar, dissipa todos os buffs do oponente.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'dispel', target: 'enemy' }]; } },

    // ===== ELEMENTO — LUZ =====
    { id: 'luz_atena', kind: 'element', element: 'luz', name: 'Bênção Sagrada', icon: '🌟', desc: 'Ao usar, cura 12 HP.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal', target: 'self', value: 12 }]; } },
    { id: 'luz_imagem', kind: 'element', element: 'luz', name: 'Imagem Sagrada', icon: '✨', desc: 'Ao usar, ganha um escudo (bloqueia o próximo golpe) por alguns segundos.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'shield', target: 'self', duration: dur(skill) }]; } },

    // ===== ATAQUE MAIS =====
    { id: 'golpe_fiador', kind: 'dmg', name: 'Golpe Fiador', icon: '🎯', desc: 'Ao acertar, o alvo perde 8 de energia.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'steal_energy', target: 'enemy', value: 8 }]; } },
    { id: 'golpe_ruptura', kind: 'dmg', name: 'Golpe de Ruptura', icon: '💢', desc: 'Ao acertar, reduz a esquiva do alvo em 20 pontos por alguns segundos.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'eva', value: -20, target: 'enemy', duration: dur(skill) }]; } },
    { id: 'golpe_presas', kind: 'dmg', name: 'Golpe de Chamas', icon: '🔥', desc: 'Ao acertar, o alvo pega fogo por alguns segundos.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'flames', target: 'enemy', value: 1, duration: dur(skill), every: 1 }]; } },
    { id: 'golpe_maindrico', kind: 'dmg', name: 'Golpe de Mordida', icon: '🦷', desc: 'Ao acertar, o alvo fica Fora de Sincronia (choque por alguns segundos).',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'shock', target: 'enemy', duration: dur(skill), every: 2, lock: 1, damage: 1 }]; } },

    // ===== CURA MAIS =====
    { id: 'cura_sombra', kind: 'heal', name: 'Bênção da Sombra', icon: '🌑', desc: 'Ao usar, ganha +3 de ATK por alguns segundos (acompanhando o custo da habilidade).',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'atk', value: 3, target: 'self', duration: dur(skill) }]; } },
    { id: 'cura_zelo', kind: 'heal', name: 'Cura de Zelo', icon: '✨', desc: 'Ao usar, ganha +10% de chance Crítica por alguns segundos.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'crit', value: 10, target: 'self', duration: dur(skill) }]; } },
    { id: 'cura_dispersao', kind: 'heal', name: 'Cura de Dispersão', icon: '💧', desc: 'Ao usar, dissipa todos os buffs do oponente.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'dispel', target: 'enemy' }]; } },

    // ===== BUFF MAIS =====
    { id: 'aura_velo', kind: 'buff', name: 'Aura de Véu', icon: '🪶', desc: 'Ao usar, ganha +15% de esquiva por alguns segundos.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'eva', value: 15, target: 'self', duration: dur(skill) }]; } },
    { id: 'aura_sabia', kind: 'buff', name: 'Aura de Sabedoria', icon: '🧠', desc: 'Ao usar, a equipe ganha Pressa por alguns segundos.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'haste', target: 'self', duration: dur(skill) }]; } },
    { id: 'aura_guardiao', kind: 'buff', name: 'Aura do Guardião', icon: '🛡️', desc: 'Ao usar, ganha Intangível por 3s (não pode ser danificado nem interrompido).',
      minCost: 40,
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'intangible', target: 'self', duration: 3 }]; } },
    { id: 'aura_reflexo', kind: 'buff', name: 'Aura de Contra-Ataque', icon: '🔄', desc: 'Ao usar, ganha contra-ataque por alguns segundos (30% do dano que o golpe recebe).',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'counter', target: 'self', duration: dur(skill), value: 10 }]; } },

    // ===== DEBUFF MAIS =====
    { id: 'maldicao_ruptura', kind: 'debuff', name: 'Maldição da Ruptura', icon: '🌪️', desc: 'Ao acertar, o alvo perde 15 de energia e fica Vulnerável por alguns segundos.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'steal_energy', target: 'enemy', value: 15 }, { type: 'vulnerable', target: 'enemy', duration: dur(skill) }]; } },
    { id: 'maldicao_ignorancia', kind: 'debuff', name: 'Maldição da Ignorancia', icon: '😶', desc: 'Ao acertar, reduz a esquiva do alvo em 20 pontos por alguns segundos.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'eva', value: -20, target: 'enemy', duration: dur(skill) }]; } },
    { id: 'maldicao_bloqueio', kind: 'debuff', name: 'Maldição do Bloqueio', icon: '⛓️', desc: 'Ao acertar, o alvo não pode trocar de lutador por 6s.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'noswitch', target: 'enemy', duration: 6 }]; } },
    { id: 'maldicao_hibernacao', kind: 'debuff', name: 'Maldição da Hibernação', icon: '❄️', desc: 'Ao acertar, a energia do oponente vai a zero (exige custo ≥ 50E).',
      minCost: 50,
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'freeze_total', target: 'enemy' }]; } },

    // ===== ROUBO MAIS =====
    { id: 'steal_razao', kind: 'steal', name: 'Roubo Devastador', icon: '🌀', desc: 'Ao roubar/copiar, a equipe ganha Pressa por alguns segundos.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'haste', target: 'self', duration: dur(skill) }]; } },
    { id: 'steal_abssurdo', kind: 'steal', name: 'Roubo Absurdo', icon: '🥵', desc: 'Ao roubar/copiar, atordoa o oponente por 2s.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stun', target: 'enemy', duration: 2 }]; } },
    { id: 'steal_desperto', kind: 'steal', name: 'Roubo Desperto', icon: '🔮', desc: 'Ao roubar/copiar, ganha +3 de ATK por alguns segundos (acompanhando o custo da habilidade).',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'atk', value: 3, target: 'self', duration: dur(skill) }]; } },

    // ===== PAPEL — HERÓI MAIS =====
    { id: 'heroi_nova', kind: 'role', role: 'heroi', name: 'Nova Sagrada', icon: '☀️', desc: 'Ao usar, cura 8 HP e ganha +3 de ATK por alguns segundos (acompanhando o custo da habilidade).',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal', target: 'self', value: 8 }, { type: 'stat', stat: 'atk', value: 3, target: 'self', duration: dur(skill) }]; } },
    { id: 'heroi_fantasma', kind: 'role', role: 'heroi', name: 'Heroi Fantasma', icon: '👻', desc: 'Ao usar, ganha Intangível por 3s (não pode ser danificado nem interrompido).',
      minCost: 40,
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'intangible', target: 'self', duration: 3 }]; } },
    { id: 'heroi_evasivo', kind: 'role', role: 'heroi', name: 'Herói Evasivo', icon: '💨', desc: 'Ao usar, ganha +15% de esquiva por alguns segundos.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'eva', value: 15, target: 'self', duration: dur(skill) }]; } },

    // ===== PAPEL — MÁGICO MAIS =====
    { id: 'magico_pular', kind: 'role', role: 'magico', name: 'Pulso Arcano', icon: '🌟', desc: 'Ao usar, dissipa todos os buffs do oponente e ganha +4 de ATK por alguns segundos.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'dispel', target: 'enemy' }, { type: 'stat', stat: 'atk', value: 4, target: 'self', duration: dur(skill) }]; } },
    { id: 'magico_congelar', kind: 'role', role: 'magico', name: 'Congelamento', icon: '❄️', desc: 'Ao acertar, o alvo perde metade da energia (exige custo ≥ 50E).',
      minCost: 50,
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'freeze_half', target: 'enemy' }]; } },
    { id: 'magico_impecapa', kind: 'role', role: 'magico', name: 'Mestre do Arco', icon: '🏹', desc: 'Ao usar, ganha +20% de chance Crítica por alguns segundos.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'crit', value: 20, target: 'self', duration: dur(skill) }]; } },

    // ===== PAPEL — SELVAGEM MAIS =====
    { id: 'selvagem_astuto', kind: 'role', role: 'selvagem', name: 'Selvagem Astuto', icon: '🦊', desc: 'Ao acertar, o alvo perde 10 de energia.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'steal_energy', target: 'enemy', value: 10 }]; } },
    { id: 'selvagem_vigor', kind: 'role', role: 'selvagem', name: 'Vigor', icon: '💪', desc: 'Ao usar, regenera 3 HP por segundo por alguns segundos.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'regen', target: 'self', duration: dur(skill), value: 3, every: 2 }]; } },
    { id: 'selvagem_vivo', kind: 'role', role: 'selvagem', name: 'Selvagem Vivo', icon: '🐾', desc: 'Ao usar, a habilidade drena: cura 40% do dano causado.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'lifesteal', percent: 40, floor1: true }]; } },

    // ===== PAPEL — FOFO MAIS =====
    { id: 'fofo_fumaça', kind: 'role', role: 'fofo', name: 'Fumaça de Carinho', icon: '🩷', desc: 'Ao usar, ganha +20% de esquiva por alguns segundos.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'eva', value: 20, target: 'self', duration: dur(skill) }]; } },
    { id: 'fofo_refletia', kind: 'role', role: 'fofo', name: 'Reflexo de Tempera', icon: '🪞', desc: 'Ao usar, ganha contra-ataque por alguns segundos (devolve 30% do dano).',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'counter', target: 'self', duration: dur(skill), value: 10 }]; } },
    { id: 'fofo_peqeno', kind: 'role', role: 'fofo', name: 'Carinho Intangível', icon: '☁️', desc: 'Ao usar, ganha Intangível por 3s.',
      minCost: 40,
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'intangible', target: 'self', duration: 3 }]; } },

    // ===== PAPEL — LUTADOR MAIS =====
    { id: 'lutador_vingador', kind: 'role', role: 'lutador', name: 'Vingador da Areia', icon: '🥊', desc: 'Habilidades de dano ganham 0,15 de Vingança: quanto menos vida você tiver, mais dano causa.',
      apply(skill) { skill.vengeance = (Number(skill.vengeance) || 0) + 0.15; } },
    { id: 'lutador_muralha', kind: 'role', role: 'lutador', name: 'Muralha de Briga', icon: '🧱', desc: 'Ao usar, ganha Muralha (cada golpe reduz o dano recebido).',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'bulwark', target: 'self', duration: dur(skill), reducePerHit: 8, maxStacks: 5, healPerHit: 1 }]; } },
    { id: 'lutador_desarme', kind: 'role', role: 'lutador', name: 'Desarme', icon: '⛓️', desc: 'Ao acertar, o alvo não pode trocar de lutador por 5s.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'noswitch', target: 'enemy', duration: 5 }]; } },

    // ===== PAPEL — MECÂNICO MAIS =====
    { id: 'mecanico_pulso', kind: 'role', role: 'mecanico', name: 'Pulso de Sobrecarga', icon: '🔋', desc: 'Ao usar, ganha +5 de ATK por alguns segundos.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'atk', value: 5, target: 'self', duration: dur(skill) }]; } },
    { id: 'mecanico_relê', kind: 'role', role: 'mecanico', name: 'Relê', icon: '⚡', desc: 'Ao usar, o alvo perde metade da energia (exige custo ≥ 50E).',
      minCost: 50,
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'freeze_half', target: 'enemy' }]; } },
    { id: 'mecanico_clareza', kind: 'role', role: 'mecanico', name: 'Clareza', icon: '📿', desc: 'Ao usar, ganha +15% de chance Crítica por alguns segundos.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'crit', value: 15, target: 'self', duration: dur(skill) }]; } },

    // ===== ELEMENTO — ÁGUA MAIS =====
    { id: 'agua_tufao', kind: 'element', element: 'agua', name: 'Tufão de Gelo', icon: '🌊', desc: 'Ao acertar, atordoa o alvo por 2s.',
      minCost: 40,
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stun', target: 'enemy', duration: 2 }]; } },
    { id: 'agua_bruto', kind: 'element', element: 'agua', name: 'Maré de Gelo', icon: '🧊', desc: 'Ao acertar, o alvo perde metade da energia (exige custo ≥ 50E).',
      minCost: 50,
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'freeze_half', target: 'enemy' }]; } },
    { id: 'agua_sublime', kind: 'element', element: 'agua', name: 'Veia Sublime', icon: '💦', desc: 'Ao usar, ganha +4 de ATK por alguns segundos.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'atk', value: 4, target: 'self', duration: dur(skill) }]; } },

    // ===== ELEMENTO — FOGO MAIS =====
    { id: 'fogo_catastrofe', kind: 'element', element: 'fogo', name: 'Catástrofe de Chamas', icon: '🌋', desc: 'Ao acertar, pega fogo (chamas: 4 de dano por segundo por alguns segundos).',
      minCost: 40,
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'flames', target: 'enemy', value: 4, duration: dur(skill), every: 1 }]; } },
    { id: 'fogo_depois', kind: 'element', element: 'fogo', name: 'Brasa de Cinzas', icon: '🧨', desc: 'Ao usar, ganha Intangível por 3s.',
      minCost: 40,
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'intangible', target: 'self', duration: 3 }]; } },
    { id: 'fogo_turbulento', kind: 'element', element: 'fogo', name: 'Fogo Deflagrante', icon: '☄️', desc: 'Ao usar, a equipe ganha Pressa por alguns segundos.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'haste', target: 'self', duration: dur(skill) }]; } },

    // ===== ELEMENTO — ELÉTRICO MAIS =====
    { id: 'eletrico_colapso', kind: 'element', element: 'eletrico', name: 'Colapso Elétrico', icon: '🌑', desc: 'Ao acertar, a energia do oponente vai a zero (exige custo ≥ 50E).',
      minCost: 50,
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'freeze_total', target: 'enemy' }]; } },
    { id: 'eletrico_limpador', kind: 'element', element: 'eletrico', name: 'Campo Agro', icon: '🌩️', desc: 'Ao acertar, atordoa o alvo por 2s.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stun', target: 'enemy', duration: 2 }]; } },
    { id: 'eletrico_fade', kind: 'element', element: 'eletrico', name: 'Sobre-Energia', icon: '🔋', desc: 'Ao usar, ganha +25 de energia.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'energy', target: 'self', value: 25 }]; } },

    // ===== ELEMENTO — PLANTA MAIS =====
    { id: 'planta_folhas', kind: 'element', element: 'planta', name: 'Folhas Fatais', icon: '🍂', desc: 'Ao usar, ganha Intangível por 3s (não pode ser danificado nem interrompido).',
      minCost: 40,
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'intangible', target: 'self', duration: 3 }]; } },
    { id: 'planta_ocorrendo', kind: 'element', element: 'planta', name: 'Ocerrecrutamento', icon: '🌺', desc: 'Ao usar, ganha +3 de ATK por alguns segundos (acompanhando o custo da habilidade).',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'atk', value: 3, target: 'self', duration: dur(skill) }]; } },
    { id: 'planta_absorto', kind: 'element', element: 'planta', name: 'Folha de Lótus', icon: '🍃', desc: 'Ao usar, a habilidade drena: cura 40% do dano causado.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'lifesteal', percent: 40, floor1: true }]; } },

    // ===== ELEMENTO — VENTO MAIS =====
    { id: 'vento_typhoon', kind: 'element', element: 'vento', name: 'Typhoon', icon: '🌪️', desc: 'Ao usar, ganha Intangível por 3s.',
      minCost: 40,
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'intangible', target: 'self', duration: 3 }]; } },
    { id: 'vento_alcance', kind: 'element', element: 'vento', name: 'Alcance', icon: '🍃', desc: 'Ao usar, ganha +20% de esquiva por alguns segundos.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'eva', value: 20, target: 'self', duration: dur(skill) }]; } },
    { id: 'vento_sobrecarga', kind: 'element', element: 'vento', name: 'Sobrecarga de Ar', icon: '🌀', desc: 'Ao usar, ganha +25 de energia.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'energy', target: 'self', value: 25 }]; } },

    // ===== ELEMENTO — TERRA MAIS =====
    { id: 'terra_impacto', kind: 'element', element: 'terra', name: 'Impacto de Vale', icon: '🌋', desc: 'Ao acertar, atordoa o alvo por 2s.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stun', target: 'enemy', duration: 2 }]; } },
    { id: 'terra_pedregosa', kind: 'element', element: 'terra', name: 'Pedra Seca', icon: '🗿', desc: 'Ao acertar, reduz a esquiva do alvo em 20 pontos por alguns segundos.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'eva', value: -20, target: 'enemy', duration: dur(skill) }]; } },
    { id: 'terra_convergente', kind: 'element', element: 'terra', name: 'Terremoto', icon: '⛰️', desc: 'Ao acertar, o alvo perde metade da energia (exige custo ≥ 50E).',
      minCost: 50,
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'freeze_half', target: 'enemy' }]; } },

    // ===== ELEMENTO — TREVAS MAIS =====
    { id: 'trevas_fractal', kind: 'element', element: 'trevas', name: 'Fractal Sombrio', icon: '🕸️', desc: 'Ao acertar, o alvo perde metade da energia (exige custo ≥ 50E).',
      minCost: 50,
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'freeze_half', target: 'enemy' }]; } },
    { id: 'trevas_silencioso', kind: 'element', element: 'trevas', name: 'Silêncio Negra', icon: '🚫', desc: 'Ao acertar, o alvo não pode trocar de lutador por 6s.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'noswitch', target: 'enemy', duration: 6 }]; } },
    { id: 'trevas_abyssal', kind: 'element', element: 'trevas', name: 'Abismo Abyssal', icon: '🕳️', desc: 'Ao usar, ganha Intangível por 3s.',
      minCost: 40,
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'intangible', target: 'self', duration: 3 }]; } },

    // ===== ELEMENTO — LUZ MAIS =====
    { id: 'luz_final', kind: 'element', element: 'luz', name: 'Luz Final', icon: '🕯️', desc: 'Ao usar, cura 40 HP total (deve ser usado com cuidado).',
      minCost: 40,
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'heal', target: 'self', value: 40 }]; } },
    { id: 'luz_fidelidade', kind: 'element', element: 'luz', name: 'Fidelidade de Luz', icon: '🕯️', desc: 'Ao usar, ganha +20% de esquiva por alguns segundos.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'eva', value: 20, target: 'self', duration: dur(skill) }]; } },
    { id: 'luz_absoluta', kind: 'element', element: 'luz', name: 'Luz Absoluta', icon: '🌞', desc: 'Ao usar, ganha Intangível por 3s.',
      minCost: 40,
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'intangible', target: 'self', duration: 3 }]; } },

    // ===== ELEMENTO — NEUTRO MAIS =====
    { id: 'neutro_absorto', kind: 'element', element: 'neutro', name: 'Absorto', icon: '🌫️', desc: 'Ao usar, ganha +3 de ATK por alguns segundos (acompanhando o custo da habilidade).',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stat', stat: 'atk', value: 3, target: 'self', duration: dur(skill) }]; } },
    { id: 'neutro_rastro', kind: 'element', element: 'neutro', name: 'Rastro de Vento', icon: '🍃', desc: 'Ao acertar, atordoa o alvo por 2s.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'stun', target: 'enemy', duration: 2 }]; } },
    { id: 'neutro_fluxo', kind: 'element', element: 'neutro', name: 'Fluxo Vital', icon: '🌊', desc: 'Ao usar, regenera 3 HP por segundo por alguns segundos.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'regen', target: 'self', duration: dur(skill), value: 3, every: 2 }]; } },

    // ===== ELEMENTO — NEUTRO (originais) =====
    { id: 'neutro_pressao', kind: 'element', element: 'neutro', name: 'Peso', icon: '🌫️', desc: 'Ao acertar, o alvo fica Vulnerável por alguns segundos (recebe mais dano).',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'vulnerable', target: 'enemy', duration: dur(skill) }]; } },
    { id: 'neutro_muralha', kind: 'element', element: 'neutro', name: 'Muralha', icon: '🧱', desc: 'Ao usar, o dano recebido é dividido pela metade por alguns segundos.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'guard', target: 'self', duration: dur(skill) }]; } },

    // ===== TRANSFORMAÇÃO (skill que contém transformação parcial) =====
    { id: 'desperta_vigor', kind: 'transform', name: 'Vigor', icon: '💫', desc: 'A forma dura +50% de tempo.',
      apply(skill) { for (const e of skill.effects || []) if (e?.type === 'transform') e.duration = Math.round((Number(e.duration) || 10) * 1.5); } },
    { id: 'desperta_cascalho', kind: 'transform', name: 'Pele de Cascalho', icon: '🧱', desc: 'Na forma, você recebe -15% de dano (multiplica o quanto você recebe).',
      apply(skill) { for (const e of skill.effects || []) if (e?.type === 'transform' && e.form) { e.form.mult = { ...(e.form.mult || {}), taken: Math.round(((Number(e.form.mult?.taken) || 1) * 0.85) * 100) / 100 }; } } },
    { id: 'desperta_sangue', kind: 'transform', name: 'Sangue de Pedra', icon: '🪨', desc: 'Na forma, você ganha +5 de ATK.',
      apply(skill) { for (const e of skill.effects || []) if (e?.type === 'transform' && e.form) { e.form.stats = { ...(e.form.stats || {}), atk: ((Number(e.form.stats?.atk) || 0) + 5) }; } } },
    { id: 'desperta_evasivo', kind: 'transform', name: 'Forma Evasiva', icon: '💨', desc: 'Na forma, você ganha +15% de esquiva.',
      apply(skill) { for (const e of skill.effects || []) if (e?.type === 'transform' && e.form) { e.form.stats = { ...(e.form.stats || {}), eva: ((Number(e.form.stats?.eva) || 0) + 15) }; } } },
    { id: 'desperta_raiva', kind: 'transform', name: 'Fúria de Entrar', icon: '💥', desc: 'Ao entrar na forma, ganha +25 de energia.',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'energy', target: 'self', value: 25 }]; } },
    { id: 'desperta_aura', kind: 'transform', name: 'Presença Arcana', icon: '✨', desc: 'Ao entrar na forma, purifica todos os seus debuffs (incluindo veneno).',
      apply(skill) { skill.effects = [...(skill.effects || []), { type: 'cleanse', target: 'self' }]; } },
    { id: 'desperta_veia', kind: 'transform', name: 'Veia Voraz', icon: '🩸', desc: 'Habilidades trazidas pela forma também drenam 40% do dano causado.',
      apply(skill) { for (const e of skill.effects || []) if (e?.type === 'transform' && e.form?.skills) { for (const k of Object.keys(e.form.skills)) { const sk = e.form.skills[k]; sk.effects = [...(sk?.effects || []), { type: 'lifesteal', percent: 40, floor1: true }]; } } } }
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
        if (!awakePool(skill, fighter).includes(def)) continue;   // a skill/personagem mudou: despertar ignora o slot
        def.apply(skill);
        skill.awake = id;                                          // a UI realça a marca (borda dourada)
    }
    return fighter;
}
