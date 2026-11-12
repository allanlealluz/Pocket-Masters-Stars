// js/engine/describe.js — textos automáticos: o que cada skill/efeito FAZ, em português.
// Pura (sem DOM): serve para a tela de informações do personagem e para os testes.
import { normalize } from './effects.js';
import { TYPE_ADVANTAGE } from './types.js';
import { wildCap } from './wild.js';

export const TYPE_LABEL = {
    heroi: 'Herói', magico: 'Mágico', selvagem: 'Selvagem', fofo: 'Fofo', lutador: 'Lutador', mecanico: 'Mecânico',
    fogo: 'Fogo', agua: 'Água', planta: 'Planta', eletrico: 'Elétrico', vento: 'Vento', terra: 'Terra',
    trevas: 'Trevas', luz: 'Luz', neutro: 'Neutro'
};
const key = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
export const typeLabel = (s) => TYPE_LABEL[key(s)] || String(s);

// Contra quem o lutador é forte/fraco (soma role + elemento, igual ao cálculo do combate).
export function matchups(c) {
    const mine = [c.role, ...(c.types || [])].map(key).filter(Boolean);
    const strong = new Set(), weak = new Set();
    for (const t of mine) {
        (TYPE_ADVANTAGE[t] || []).forEach(x => strong.add(x));
        for (const [k, beats] of Object.entries(TYPE_ADVANTAGE)) if (beats.includes(t)) weak.add(k);
    }
    return { strong: [...strong].map(typeLabel), weak: [...weak].map(typeLabel) };
}

const STAT = { atk: 'ATK', crit: 'Crítico', eva: 'Esquiva' };
const dur = (e, fb) => (e.duration || fb ? ` por ${e.duration || fb}s` : '');

export function describeEffect(raw) {
    let e;
    try { e = normalize(raw); } catch { return `Efeito: ${raw.type}`; }
    const who = e.target === 'self' ? 'em si' : 'no inimigo';
    const d = dur(e);
    switch (e.type) {
        case 'heal':         return `Cura ${e.value || 0} HP${e.atkPercent ? ` + ${e.atkPercent}% do ATK` : ''}`;
        case 'heal_team':    return `Cura ${e.value} HP de cada aliado vivo`;
        case 'regen':        return `🌿 Regeneração${dur(e, 10)}: cura ${e.value || 0} HP de cada aliado vivo a cada ${e.every || 2}s (continua mesmo se o lutador da frente cair)`;
        case 'energy':       return `${e.value >= 0 ? 'Ganha' : 'Perde'} ${Math.abs(e.value)} de energia ${who === 'em si' ? '' : 'do inimigo'}`.trim();
        case 'stat':         return `${e.value > 0 ? '+' : ''}${e.value} de ${STAT[e.stat]} ${who}${d || ' por 5s'}`;
        case 'weak':         return `Fraqueza${d || ' por 1s'}: ataques do inimigo causam -${Math.abs(e.value ?? 10)} de dano`;
        case 'stun':         return `⛔ Atordoa o inimigo${dur(e, 1)}: não usa skill, não esquiva e não recupera energia`;
        case 'curse':        return `☠️ Maldição${d || ' por 5s'}: energia do inimigo regenera pela metade`;
        case 'vulnerable':   return `💔 Vulnerável${d || ' por 5s'}: inimigo recebe +50% de dano`;
        case 'nobuffs':      return `🚫 Inimigo não consegue receber buffs${d}`;
        case 'noswitch':     return `⛓️ Inimigo não consegue trocar de lutador${d}`;
        case 'haste':        return `⚡ Pressa${d || ' por 5s'}: sua energia regenera 2x mais rápido`;
        case 'shield':       return `🔰 Escudo${d || ' por 5s'}: bloqueia TODO o dano do próximo golpe`;
        case 'guard':        return `🛡️ Guarda${d || ' por 5s'}: dano recebido ${e.value > 0 && e.value < 1 ? `x${e.value}` : 'pela metade'}`;
        case 'counter':      return `⚔️ POSE DE CONTRA-ATAQUE${dur(e, 1)}: você não usa skills e regenera 4x mais devagar, mas recebe só 30% do dano e devolve 70%${(e.value ?? 10) > 0 ? `; ganha ${e.value ?? 10} de energia por golpe` : ''}`;
        case 'bulwark': {
            const per = e.reducePerHit ?? 8, max = e.maxStacks ?? 5, heal = e.healPerHit ?? 3;
            return `🧱 POSTURA DE MURALHA${dur(e, 8)}: a cada golpe que você sofre, recebe -${per}% de dano (acumula até ${max}x, no máximo -60%)${heal > 0 ? ` e se cura ${heal} HP` : ''}. Você continua usando skills`;
        }
        case 'dispel':       return '🧹 Remove todos os buffs do inimigo';
        case 'cleanse':      return Array.isArray(e.statuses) ? '✨ Remove alguns debuffs de si' : '✨ Remove todos os seus debuffs e veneno';
        case 'lifesteal':    return `🩸 Cura ${e.percent ?? e.value ?? 0}% do dano causado`;
        case 'toxic':        return typeof e.value === 'number'
            ? `🦠 Veneno: ${e.value} de dano por segundo durante ${e.duration || 5}s`
            : `🦠 Veneno: 20% do dano causado, por segundo, durante ${e.duration || 5}s (passa para o reserva se ele entrar)`;
        case 'shock':        return `🔌 Choque por ${e.duration || 5}s: a cada ${e.every || 2}s causa ${e.damage ?? 1} de dano e trava a barra de energia por ${e.lock ?? 1}s`;
        case 'freeze_half':  return '❄️ Congela: o inimigo perde 50 de energia';
        case 'freeze_total': return '❄️ Congelamento total: energia do inimigo vai a zero';
       case 'damage': return e.target === 'self'
    ? `💢 Você sofre ${e.atkPercent ? `${e.atkPercent}% do SEU ATK` : ''}${e.atkPercent && e.value ? ' + ' : ''}${e.value ? e.value : ''}${!e.atkPercent && !e.value ? '1' : ''} de dano${e.aoe ? ' (em toda a sua equipe)' : ''}${e.nonlethal ? ', mas nunca morre por isso' : ''}`
    : `Dano direto: ${e.atkPercent || 0}% do ATK${e.value ? ` + ${e.value}` : ''}${e.aoe ? ' em toda a equipe' : ''}${e.pierce ? ' (ignora escudo)' : ''}`;
        case 'drain':        return `🩸 Dreno${e.aoe ? ' em área' : ''}: ${e.atkPercent || 0}% do ATK${e.aoe ? ' em TODA a equipe inimiga' : ''} e cura ${e.percent ?? 50}% do dano${e.aoe ? ' total' : ''} causado`;
        case 'summon':       return `🪆 Invoca ${e.name || 'um boneco'}: ${e.mode === 'retaliate' ? 'revida quando sua equipe é atacada' : 'ataca junto com a equipe'} (${e.atkPercent ?? 50}% do ATK) por ${e.duration || 15}s${e.attacks ? `, até ${e.attacks} ataques` : ''}`;
        case 'box':          return `🎁 Faz surgir ${e.count || 1} Caixa(s) Surpresa`;
        case 'transform': {
            const secs = e.duration ? ` por ${e.duration}s` : '';
            if (e.into) return `✨ TRANSFORMAÇÃO${secs}: assume a forma de "${e.into}" (atributos e habilidades mudam) e volta ao normal ao fim`;
            const form = e.form || {};
            const bits = [];
            if (form.name) bits.push(`nome "${form.name}"`);
            if (form.skills) bits.push('habilidades alteradas');
            if (form.stats) bits.push('atributos alterados');
            if (form.types || form.role) bits.push('tipo/afinidade alterada');
            return `✨ TRANSFORMAÇÃO${secs}: muda de forma${bits.length ? ` (${bits.join(', ')})` : ''} e volta ao normal ao fim`;
        }
        case 'revert':       return '↩️ Encerra a transformação e volta à forma original';
        
        default:             return `Efeito: ${e.type}`;
    }
}

// Linhas explicando a skill. `atk` (opcional) mostra o dano aproximado por golpe.
export function describeSkill(s, atk) {
    const lines = [];
    if (s.wild) {
        const de = s.wild.from === 'allies' ? 'dos seus aliados' : s.wild.from === 'foes' ? 'dos inimigos' : 'de qualquer lutador da batalha (seus e dos inimigos)';
        lines.push(`🎲 MAGIA CAÓTICA: gasta ${s.cost} de energia e usa uma skill ${s.wild.order === 'cycle' ? 'em sequência fixa' : 'sorteada'} ${de}, de custo até ${wildCap(s)} (pode sair uma mais barata)`);
        lines.push('A skill usada aproveita o SEU ATK, crítico e buffs. Skills roxas, de cargas e outras coringas não entram no sorteio');
    }
    if (s.mult > 0 && s.type !== 'heal') {
        const hits = s.hits || 1;
        const per = atk ? ` (≈ ${Math.max(1, Math.floor(atk * s.mult))} por golpe, sem crítico/tipo)` : '';
        lines.push(`Dano: ${hits > 1 ? `${hits} golpes de ` : ''}${Math.round(s.mult * 100)}% do ATK${per}`);
        if (s.missingHp > 0) lines.push(`⚖️ JUÍZO: cada golpe causa +${Math.round(s.missingHp * 100)}% da vida que o alvo já perdeu como dano extra`);
        if (s.aoe) lines.push('🌪️ EM ÁREA: atinge TODA a equipe inimiga (com mais de um alvo, cada um leva metade do dano)');
        if (s.unavoidable) lines.push('🎯 INESQUIVÁVEL: o golpe sempre acerta, mesmo contra quem tem muita esquiva');
        if (s.critBonus) lines.push(`🎯 +${s.critBonus}% de chance de crítico`);
        if (s.recoil) lines.push(`Você sofre ${s.recoil}% do dano causado`);
    } else if (s.type === 'heal' && s.mult > 0) lines.push(`Cura ${Math.round(s.mult * 100)}% do ATK`);
    if (s.channel) lines.push('🟣 SKILL ROXA: gasta a energia na hora, conjura sozinha e dispara quando terminar. Se você levar um golpe ou efeito inimigo, ela é CANCELADA');
    if (s.chargeRequired) lines.push(`⏳ Precisa ser usada ${s.chargeRequired} vezes para disparar (as primeiras só carregam)`);
    for (const ef of s.effects || []) { const t = describeEffect(ef); if (t) lines.push(t); }
    return lines;
}

export function skillBadges(s) {
    if (s.wild) return ['🎲 Coringa'];
    const b = [];
    if (s.mult > 0 && s.type !== 'heal') b.push(s.aoe ? '🌪️ Área' : '🎯 Alvo único');
    if ((s.hits || 1) > 1 && s.mult > 0) b.push(`×${s.hits} golpes`);
    if (s.unavoidable && s.mult > 0) b.push('🎯 Inesquivável');
    if (s.missingHp > 0 && s.mult > 0) b.push('⚖️ Juízo');
    if (s.channel) b.push('🟣 Roxa');
    if (s.chargeRequired) b.push(`⏳ ${s.chargeRequired} cargas`);
    if (s.type === 'heal') b.push('💚 Cura');
    if (s.type === 'buff') b.push('⬆️ Buff');
    if (s.type === 'debuff') b.push('⬇️ Debuff');
    if (!b.length) b.push('✨ Utilidade');
    return b;
}