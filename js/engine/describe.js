// js/engine/describe.js — textos automáticos: o que cada skill/efeito FAZ, em português.
// Pura (sem DOM): serve para a tela de informações do personagem e para os testes.
import { normalize } from './effects.js';
import { TYPE_ADVANTAGE } from './types.js';
import { wildCap } from './wild.js';
import { stealCfg, skillCost, COPY_COST_MULT } from './steal.js';

export const TYPE_LABEL = {
    heroi: 'Herói', magico: 'Mágico', selvagem: 'Selvagem', fofo: 'Fofo', lutador: 'Lutador', mecanico: 'Mecânico',
    fogo: 'Fogo', agua: 'Água', planta: 'Planta', eletrico: 'Elétrico', vento: 'Vento', terra: 'Terra',
    trevas: 'Trevas', luz: 'Luz', neutro: 'Neutro'
};
const key = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
export const typeLabel = (s) => TYPE_LABEL[key(s)] || String(s);
const clamp01 = (v) => Math.max(0, Math.min(1, Number(v) || 0));
const num = (v) => (Math.round((Number(v) || 0) * 100) / 100).toString().replace('.', ',');
// Vingança só soma dano em habilidade que causa dano (o despertar é filtrado por isso no Treinador).
const dealsDamage = (s) => (Number(s?.mult) || 0) > 0 && String(s?.type || '').toLowerCase() !== 'heal';
const REAP_BUFF_LABEL = { haste: 'Pressa (energia +75%)', focus: 'Foco (acertos garantidos)',
    efficiency: 'Eficiência (-25% de custo)', regen: 'Regeneração (3 HP/2s)' };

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
const frac = (v, fb) => { const n = Number(v); return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : fb; };

// Buff que um boneco concede enquanto vive ("buff": { stats, mult, flags }).
const describeBuff = (b) => {
    if (!b || typeof b !== 'object') return 'buff';
    const bits = [];
    if (b.stats?.atk) bits.push(`${b.stats.atk > 0 ? '+' : ''}${b.stats.atk} ATK`);
    if (b.stats?.crit) bits.push(`${b.stats.crit > 0 ? '+' : ''}${b.stats.crit} CRIT`);
    if (b.stats?.eva) bits.push(`${b.stats.eva > 0 ? '+' : ''}${b.stats.eva} ESQ`);
    if (b.mult?.dealt !== undefined) bits.push(`dano ×${b.mult.dealt}`);
    if (b.mult?.regen !== undefined) bits.push(`energia ×${b.mult.regen}`);
    if (b.mult?.taken !== undefined) bits.push(`recebe ×${b.mult.taken}`);
    if (Array.isArray(b.flags) && b.flags.length) bits.push(b.flags.join(', '));
    return bits.join(', ') || 'buff';
};

export function describeEffect(raw, skill = null) {
    if (!raw || !raw.type) return null;             // efeito vazio do banco (lixo) — não explicar
    let e;
    try { e = normalize(raw); } catch { return `Efeito: ${raw.type}`; }
    const who = e.target === 'self' ? 'em si' : 'no inimigo';
    const d = dur(e);
    switch (e.type) {
        case 'heal':         return `Cura ${e.value || 0} HP${e.atkPercent ? ` + ${e.atkPercent}% do ATK` : ''}`;
        case 'heal_max':     return `Cura ${e.value || 25}% da vida máxima de quem usou a habilidade`;
        case 'heal_target_max': return `Cura ${e.value || 25}% da vida máxima de ${e.team ? 'cada aliado vivo' : 'quem recebe a cura'}`;
        case 'heal_scaled': {
            const base = { atk: 'do ATK de quem usa', self: 'da vida máxima de quem usa', target: 'da vida máxima de quem recebe' }[e.base] || 'do ATK de quem usa';
            const who = e.team ? ' em cada aliado vivo' : '';
            const flat = e.value ? ` + ${e.value} HP fixos` : '';
            return `Cura ${e.percent || 0}% ${base}${flat}${who}`;
        }
        case 'heal_team':    return `Cura ${e.value} HP de cada aliado vivo`;
        case 'revive':      return `🔥 RENASCIMENTO DE EQUIPE: uma vez por batalha, cada lutador do seu time (inclusive a reserva) volta com ${e.value || 30}% da vida máxima (barra zerada, sem a forma). É um buff — o Dispel inimigo pode REMOVER a marca antes da queda`;
        case 'immortal':    return `✨ IMORTALIDADE DE EQUIPE${d || ' por 10s'}: uma vez por batalha, enquanto ativa o HP de cada lutador do seu time (inclusive a reserva) não cai abaixo de 1 (ainda toma dano e interrupção). É um buff — o Dispel inimigo pode remover`;
        case 'regen':        return `🌿 Regeneração${dur(e, 10)}: cura ${e.value || 0} HP de cada aliado vivo a cada ${e.every || 2}s (continua mesmo se o lutador da frente cair)`;
        case 'energy':       return `${e.value >= 0 ? 'Ganha' : 'Perde'} ${Math.abs(e.value)} de energia ${who === 'em si' ? '' : 'do inimigo'}`.trim();
        case 'invert_buffs': return '🔁 INVERSÃO: troca todos os buffs e debuffs entre você e o inimigo — os dele vêm para você e os seus vão para ele (o tempo restante de cada um continua)';
        case 'swap_energy':  return '🔄 TROCA DE ENERGIA: vocês trocam as barras — ele fica com a sua energia e você com a dele (já com o custo da habilidade descontado)';
        case 'stat':         return `${e.value > 0 ? '+' : ''}${e.value} de ${STAT[e.stat]} ${who}${d || ' por 5s'}`;
        case 'stat_pct':     return `${e.value > 0 ? '+' : ''}${e.value}% de ${STAT[e.stat]} ${who}${d || ' por 5s'} (multiplica o atributo base)`;
        case 'weak':         return `📉 WEAK (Fraqueza)${e.aoe ? ' em TODA a equipe inimiga' : ''}${d || ' por 1s'}: ataques do inimigo causam -${Math.abs(e.value ?? 10)} de dano`;
        case 'frostbite':    return `❄️ GELO${e.aoe ? ' em TODA a equipe inimiga' : ''}: reduz ${Math.abs(e.value ?? 10)} de ESQ por aplicação (acumula, teto 50% da ESQ base) e dura até o fim da batalha`;
        case 'incuravel':    return `🚫 INCURÁVEL${e.aoe ? ' em TODA a equipe inimiga' : ''}${d || ' por 5s'}: impede o alvo de receber cura`;
        case 'blind':        return `🙈 CEGUEIRA${e.aoe ? ' em TODA a equipe inimiga' : ''}${d || ' por 5s'}: acerto do time inimigo reduzido em 50% (metade dos golpes erra)`;
        case 'stun':         return `⛔ Atordoa ${e.aoe ? 'TODA a equipe inimiga' : 'o inimigo'}${dur(e, 1)}: não usa skill, não esquiva e não recupera energia`;
        case 'limbo': {
            const raw = e.value;
            const per = raw === undefined || raw === null || raw === '' ? 1 : Math.max(0, Math.floor(Number(raw) || 0));
            const every = Math.max(0.5, Number(e.every) || 1);
            const dmgTxt = per > 0 ? ` Enquanto está lá dentro, sofre ${per} de dano a cada ${every}s.` : '';
            return `🌑 LIMBO${d || ' por 4s'}: o lutador SAIRÁ DO JOGO — não pode ser selecionado, atacado, curado nem receber efeitos, e não regenera energia.${dmgTxt} Outro aliado vivo assume na hora. Não manda o último lutador jogável para o limbo`;
        }
        case 'curse':        return `☠️ Maldição${d || ' por 5s'}: energia do inimigo regenera pela metade`;
        case 'vulnerable':   return `💔 Vulnerável${d || ' por 5s'}: inimigo recebe +50% de dano`;
        case 'nobuffs':      return `🚫 Inimigo não consegue receber buffs${d}`;
        case 'noswitch':     return `⛓️ Inimigo não consegue trocar de lutador${d}`;
        case 'controle':    return `😵 CONTROLE MENTAL${dur(e, 10)}: 2s após o lançamento, o alvo vira contra a própria equipe (ofensiva dele cai nela) e passa a usar habilidades sozinho, só as de custo ≤ ao da skill de controle. Você paga: não usa habilidades enquanto o controle durar, sua barra regenera pela metade e controle acaba na hora se você trocar de lutador. Buffs/curas dele funcionam normalmente. Chefes são imunes — e cleanse remove à vontade`;
        case 'repel':        return `💨 EMPURRÃO: o inimigo da frente é obrigado a sair de campo (o próximo vivo dele assume) e fica sem poder trocar por ${e.swapLock || 4}s. Não funciona em chefes nem em times sem ninguém vivo para render`;
        case 'haste':        return `⚡ Pressa${d || ' por 5s'}: a energia do seu TIME regenera 75% mais rápido (1,75x) — vale mesmo trocando o lutador da frente`;
case 'focus':        return `🎯 Foco${d || ' por 4s'}: toda a sua equipe acerta com 100% de certeza (ignora esquiva)`;
case 'efficiency':   return `⚡ Eficiência${d || ' por 6s'}: as habilidades dos aliados custam ${e.value || 25}% a menos de energia`;
        case 'shield':       return `🔰 Escudo${d || ' por 5s'}: bloqueia TODO o dano do próximo golpe`;
        case 'guard':        return `🛡️ Guarda${d || ' por 5s'}: dano recebido ${e.value > 0 && e.value < 1 ? `x${e.value}` : 'pela metade'}`;
        case 'crit_resist':  return `🛡️ Resistência a crítico${d || ' por 6s'}: se o golpe for crítico, cada lutador do seu time leva ${Math.round(Math.max(0, Math.min(95, Number(e.value ?? 75))))}% menos dano. Ataques normais não mudam`;
        case 'counter': {
            const reflectAtk = Math.round((e.reflectAtk ?? 0.4) * 100);
            return `⚔️ POSE DE CONTRA-ATAQUE${dur(e, 1)}: o time não usa skills e regenera 4x mais devagar, mas cada lutador recebe só 30% do dano e devolve 70% do dano recebido${reflectAtk > 0 ? ` + ${reflectAtk}% do ATK de cada um` : ''}${(e.value ?? 10) > 0 ? `; ganha ${e.value ?? 10} de energia por golpe` : ''}`;
        }
        case 'bulwark': {
            const per = Number(e.reducePerHit ?? 8), max = Number(e.maxStacks ?? 5), heal = Number(e.healPerHit ?? 3);
            const cap = Math.min(Number(e.maxReduce ?? 60), per * max), dmg = Number(e.dmgPerHit ?? 0);
            const reflect = Math.max(0, Number(e.reflect) || 0), reflectAtk = Math.max(0, Number(e.reflectAtk) || 0);
            const energy = Math.max(0, Math.min(50, Number(e.energyPerHit) || 0));
            return `🧱 POSTURA DE MURALHA${dur(e, 8)}: cada golpe sofrido acumula 1 carga (até ${max}). Cada carga dá -${per}% de dano recebido (teto -${cap}%)${dmg > 0 ? ` e +${dmg}% de dano causado` : ''}${heal > 0 ? `, além de curar ${heal} HP por golpe` : ''}${energy > 0 ? ` e ganha ${energy} de energia por golpe de atacante` : ''}${reflect > 0 ? `. Revida ${Math.round(reflect * 100)}% do dano recebido${reflectAtk > 0 ? ` + ${Math.round(reflectAtk * 100)}% do seu ATK` : ''} ao atacante (não vale para veneno/dano direto)` : ''}. Você continua usando skills`;
        }
        case 'protector': {
            const share = Math.round(frac(e.share, 0.5) * 100), red = Math.round(frac(e.reduce, 0.3) * 100);
            return `🛡️ PROTETOR${dur(e, 6)}: ${share}% do dano que a equipe receberia é desviado para você, que ainda recebe ${red}% menos dano. Vale na reserva: sair de campo NÃO desativa`;
        }
        case 'protector_inverse': {
            const shareFrac = frac(e.share, 1);
            const share = Math.round(shareFrac * 100);
            const dealt = Math.round(Math.max(0.1, 1 - shareFrac) * 100);
            return `🔁 REFLEXÃO${dur(e, 5)}: ${share}% do dano que a sua equipe receberia é desviado para o oponente, mas você causa apenas ${dealt}% do dano enquanto ativo (mínimo 10%). ${e.team ? 'O efeito vale para todo o time, inclusive a reserva.' : 'Se você sair de campo, acaba.'}`;
        }
        case 'intangible': {
            const regen = e.regenMult ?? 0.5;
            return `👻 INTANGÍVEL DE EQUIPE${d || ' por 5s'}: imune a todo dano (golpes, veneno, chamas, arena) e interrupções; só o Dispel tira. Vale para todo o time, inclusive a reserva (cada lutador é intangível por sua vez). A energia regenera ${regen === 0 ? '0x (parada)' : `${regen}x (mais devagar)`}`;
        }
        case 'dispel':       return e.aoe ? '🧹 Remove todos os buffs de TODO o time inimigo' : '🧹 Remove todos os buffs do inimigo';
        case 'cleanse':      return Array.isArray(e.statuses) ? '✨ Remove alguns debuffs do time todo (inclusive a reserva)' : '✨ Remove todos os debuffs e o veneno do time todo (inclusive a reserva)';
        case 'lifesteal':    return `🩸 Cura ${e.percent ?? e.value ?? 0}% do dano causado`;
        case 'toxic':        return typeof e.value === 'number'
            ? `🦠 TOXIC (veneno): ${e.value} de dano por segundo durante ${e.duration || 5}s`
            : `🦠 TOXIC (veneno): 20% do dano causado, por segundo, durante ${e.duration || 5}s (passa para o reserva se ele entrar)`;
        case 'flames':      return `🔥 Chamas${e.duration ? ` por ${e.duration}s` : ''}: ${e.value ? `${e.value} de dano` : ''}${e.atkPercent ? `${e.value ? ' + ' : ''}${e.atkPercent}% do ATK` : ''} a cada ${e.every || 1}s. Apaga escudos e o alvo não consegue se curar`;
        case 'bleed': {
            const parts = [];
            if (Number(e.value)) parts.push(`${e.value} de dano`);
            if (Number(e.atkPercent)) parts.push(`${e.atkPercent}% do ATK de quem aplicou`);
            const base = parts.length ? parts.join(' + ') : '1 de dano';
            const pct = Math.max(0, Number(e.selfPct ?? 20));
            return `🩸 SANGRAMENTO por ${e.duration || 5}s: ${base} a cada ${e.every || 1}s. Se quem sangra causar dano, guarda ${pct}% do dano causado a cada ataque (vários ataques acumulam) e leva esse total em DANO A SI no próximo pulso. Esquiva, erro, buff e cura não arma; Purificar remove`;
        }
        case 'shock':        return `🔌 SHOCK (choque) por ${e.duration || 5}s: a cada ${e.every || 2}s causa ${e.damage ?? 1} de dano e trava a barra de energia por ${e.lock ?? 1}s`;
        case 'freeze_half':  return `❄️ Congela: o inimigo perde ${Math.max(0, Number(e.value ?? 50))} de energia`;
        case 'freeze_total': return '❄️ Congelamento total: energia do inimigo vai a zero';
       case 'damage': return e.target === 'self'
    ? `💢 Você sofre ${e.atkPercent ? `${e.atkPercent}% do SEU ATK` : ''}${e.atkPercent && e.value ? ' + ' : ''}${e.value ? e.value : ''}${!e.atkPercent && !e.value ? '1' : ''} de dano${e.aoe ? ' (em toda a sua equipe)' : ''}${e.nonlethal ? ', mas nunca morre por isso' : ''}`
    : `Dano direto: ${e.atkPercent || 0}% do ATK${e.value ? ` + ${e.value}` : ''}${e.aoe ? ' em toda a equipe' : ''}${e.pierce ? ' (ignora escudo)' : ''}`;
        case 'drain': {
            const healPct = e.percent ?? 50;
            return e.atkPercent
                ? `🩸 Dreno${e.aoe ? ' em área' : ''}: ${e.atkPercent}% do ATK${e.aoe ? ' em TODA a equipe inimiga' : ''} e cura ${healPct}% do dano total causado`
                : `🩸 Dreno: cura ${healPct}% do dano causado${e.aoe ? ' em área' : ''}`;
        }
        case 'summon': {
            const mode = e.mode === 'retaliate' ? 'revida quando sua equipe é atacada'
                : e.mode === 'volley' ? `dispara sozinho a cada ${e.every || 3}s`
                : e.mode === 'buff' ? `concede buff à equipe enquanto vive (${describeBuff(e.buff)})`
                : e.mode === 'shared' ? `tem ${e.hp || 0} de HP e compartilha dano com você (absorve ${Math.round((e.redirect ?? 0.5) * 100)}%, devolve ${Math.round((e.share ?? 0.5) * 100)}%)`
                : 'ataca junto com a equipe';
            const attacks = e.mode === 'buff' || e.mode === 'shared' ? ''
                : ` (${e.atkPercent ?? 50}% do ATK${e.value ? ` + ${e.value}` : ''})${e.attacks ? `, até ${e.attacks} disparos` : ''}`;
            const corruptTypes = e.corruptedTypes?.length ? e.corruptedTypes : e.types?.length ? e.types : null;
            const corrupt = corruptTypes ? ` TIPO CORROMPIDO: ${corruptTypes.join(', ')}.` : '';
            return `🪆 Invoca ${e.name || 'um boneco'}: ${mode}${attacks} por ${e.duration || 15}s.${corrupt}`;
        }
        case 'invoke': {
            const c = e.criteria && typeof e.criteria === 'object' ? e.criteria : {};
            const on = (k) => (e[k] !== undefined ? !!e[k] : !!c[k]);
            const crits = [];
            if (on('assist')) crits.push('ataca junto após sua habilidade ofensiva');
            if (on('retaliate')) crits.push('revida quando o dono leva dano');
            if (on('autonomous')) crits.push(`age sozinha a cada ${e.every || 4}s`);
            if (on('support')) crits.push(`dá suporte a cada ${e.every || 4}s`);
            if (!crits.length) crits.push('ataca junto após sua habilidade ofensiva');
            const en = e.energyMode === 'owner' ? 'energia do dono'
                : e.energyMode === 'free' ? 'sem custo de energia'
                : `energia própria (${e.energyMax ?? 100}, +${e.energyRegen ?? 6}/s)`;
            const mode = e.skillsMode === 'custom' || e.skillsMode === 'basic' ? e.skillsMode : 'clone';
            let skills;
            if (mode === 'basic') skills = 'usa só o golpe básico';
            else if (mode === 'custom') {
                const names = (Array.isArray(e.skills) ? e.skills : []).map(s => s?.name).filter(Boolean);
                skills = names.length
                    ? `habilidades próprias (${names.join(', ')})`
                    : 'habilidades próprias (nenhuma definida: usa o golpe básico)';
            } else {
                const mul = Math.round((Number.isFinite(Number(e.cloneMult)) ? Number(e.cloneMult) : 0.6) * 100);
                const rawUses = e.cloneUses;
                const uses = Number(rawUses);
                const usesTxt = rawUses === '' || rawUses == null || !Number.isFinite(uses) ? '1 uso(s) por habilidade'
                    : uses > 0 ? `${Math.floor(uses)} uso(s) por habilidade` : 'usos ilimitados';
                skills = `clone das habilidades padrão do dono (${mul}% do multiplicador, ${usesTxt})`;
            }
            return `✨ Invocação completa: ${e.name || 'um aliado'} (${e.hp ?? 60} HP, ${e.atkPercent ?? 60}% do ATK, ${e.duration ?? 20}s) — ${crits.join('; ')}. ${en}; ${skills}. Não é alvo de golpe único, mas leva dano em área.`;
        }
        case 'box':          return `🎁 Faz surgir ${e.count || 1} Caixa(s) Surpresa`;
        case 'wound': {
            const pct = e.percent ?? e.value ?? 5;
            const area = !!(e.aoe || skill?.aoe);      // skill em área fere todos os atingidos
            return `🩸 FERIDA${area ? ' EM ÁREA' : ''}: reduz a vida máxima de ${area ? 'cada inimigo vivo' : 'alvo'} em ${pct}% (da vida máxima base) e causa dano igual ao corte. Acumula até 50% da vida máxima e dura a batalha inteira. Não afeta chefes`;
        }
        case 'transform': {
            const secs = e.duration ? ` por ${e.duration}s` : '';
            if (e.into) return `✨ TRANSFORMAÇÃO TOTAL${secs}: assume a forma de "${e.into}" (atributos e habilidades mudam) e volta ao normal ao fim`;
            const form = e.form || {};
            const bits = [];
            if (form.name) bits.push(`nome "${form.name}"`);
            if (form.stats) {
                if (form.stats.atk) bits.push(`+${form.stats.atk} ATK`);
                if (form.stats.crit) bits.push(`+${form.stats.crit} CRIT`);
                if (form.stats.eva) bits.push(`+${form.stats.eva} ESQ`);
            }
            if (form.types?.length) bits.push(`tipos: ${form.types.join('/')}`);
            if (form.role) bits.push(`papel: ${form.role}`);
            if (form.mult) {
                if (form.mult.taken !== undefined) bits.push(`recebe ×${form.mult.taken} do dano`);
                if (form.mult.dealt !== undefined) bits.push(`causa ×${form.mult.dealt} de dano`);
                if (form.mult.regen !== undefined) bits.push(`energia ×${form.mult.regen}`);
            }
            if (form.flags?.length) bits.push(`flags: ${form.flags.join(', ')}`);
            if (e.tickEveryMs) bits.push(`efeitos a cada ${Math.round(e.tickEveryMs / 1000)}s`);
            if (form.skills) {
                const slotList = Object.entries(form.skills)
                    .map(([slot, sk]) => `#${Number(slot) + 1} vira "${sk.name || 'sem nome'}"`)
                    .join(', ');
                bits.push(`habilidade(s): ${slotList}`);
            }
            return `✨ TRANSFORMAÇÃO PARCIAL${secs}: ${bits.length ? bits.join(' · ') : 'ajustes de forma'}. Volta ao normal ao fim.`;
        }
        case 'revert':       return '↩️ Encerra a transformação e volta à forma original';
        
        default:             return `Efeito: ${e.type}`;
    }
}

// Linhas explicando a skill. O 2º argumento pode ser o ATK (como antes) ou a ficha inteira:
// com a ficha, a linha "Dano por golpe" mostra ATK + bônus + bruto já como o motor lê (inteiro).
export function describeSkill(s, atkOrFighter) {
    const f = atkOrFighter && typeof atkOrFighter === 'object' ? atkOrFighter : null;
    const atk = f ? f.atk : atkOrFighter;
    const lines = [];
    const steal = stealCfg(s);
    if (steal) {
        const copy = steal.mode === 'copy';
        const from = steal.from === 'allies' ? 'dos seus aliados' : steal.from === 'all' ? 'de qualquer lutador da batalha' : 'dos inimigos';
        const pick = steal.pick === 'strongest' ? 'a mais forte' : steal.pick === 'cheapest' ? 'a mais barata' : 'a que você escolher';
        const cost = skillCost(s);
        lines.push(`${copy ? '📋 CÓPIA' : '🌀 ROUBO'} DE HABILIDADE: gasta ${cost} de energia, pega ${pick} skill ${from} e coloca no lugar desta habilidade por ${steal.duration}s`);
        lines.push(copy
            ? `O dono original continua com a skill e pode usá-la. A skill COPIADA custa ${Math.round(COPY_COST_MULT * 100)}% do custo original enquanto estiver no lugar desta e usa o SEU ATK, crítico e buffs. Quando o tempo acaba, esta habilidade volta`
            : 'O dono original NÃO consegue usar essa skill enquanto você a tiver. A cópia usa o SEU ATK, crítico e buffs. Quando o tempo acaba, esta habilidade volta');
        if (steal.maxCostMult > 0) lines.push(`Só pode ${copy ? 'copiar' : 'roubar'} skills de custo até ${Math.floor((Number(s.baseCost ?? s.cost) || 0) * steal.maxCostMult)}`);
    }
    if (s.wild) {
        const de = s.wild.from === 'allies' ? 'dos seus aliados' : s.wild.from === 'foes' ? 'dos inimigos' : 'de qualquer lutador da batalha (seus e dos inimigos)';
        lines.push(`🎲 MAGIA CAÓTICA: gasta ${s.cost} de energia e usa uma skill ${s.wild.order === 'cycle' ? 'em sequência fixa' : 'sorteada'} ${de}, de custo até ${wildCap(s)} (pode sair uma mais barata)`);
        lines.push('A skill usada aproveita o SEU ATK, crítico e buffs. Skills roxas, de cargas e outras coringas não entram no sorteio');
    }
    if (s.mult > 0 && s.type !== 'heal') {
        const hits = s.hits || 1;
        const hpPct = Math.round(clamp01(Math.min(0.2, s.hpScale)) * 100);
        const evaPct = Math.round(clamp01(Math.min(0.2, s.evaScale)) * 100);
        const brutoPct = Math.round(clamp01(s.brutoAtk) * 100);
        const atkPart = (Number(atk) || 0) * s.mult;
        const hpPart = f ? (Number(f.maxHp ?? f.hp) || 0) * hpPct / 100 : 0;
        const evaPart = f ? (Number(f.eva) || 0) * evaPct / 100 : 0;
        const brutoPart = f && s.bruto ? (Number(atk) || 0) * brutoPct / 100 : 0;
        const per = f ? '' : atk ? ` (≈ ${Math.max(1, Math.floor(atk * s.mult))} por golpe, sem crítico/tipo)` : '';
        lines.push(`Dano: ${hits > 1 ? `${hits} golpes de ` : ''}${Math.round(s.mult * 100)}% do ATK${per}`);
        if (f) {
            const final = Math.max(1, Math.floor(atkPart + hpPart + evaPart + brutoPart));
            const terms = [`${num(atkPart)} (ATK)`];
            if (hpPart > 0) terms.push(`${num(hpPart)} (vida)`);
            if (evaPart > 0) terms.push(`${num(evaPart)} (esquiva)`);
            if (brutoPart > 0) terms.push(`${num(brutoPart)} (bruto)`);
            lines.push(`💥 Dano por golpe: ${terms.length > 1 ? `${terms.join(' + ')} → ` : ''}${final}`);
        }
        if (s.missingHp > 0) lines.push(`⚖️ JUÍZO: +${Math.round(s.missingHp * 100)}% da vida perdida do alvo (30% de eficiência quando um chefe está envolvido)`);
        if (s.hpScale > 0) lines.push(`🩸 VIDA MÁXIMA: +${hpPct}% da sua vida máxima (30% de eficiência quando um chefe está envolvido)`);
        if (s.evaScale > 0) lines.push(`🌀 ESQUIVA: +${evaPct}% da sua esquiva final`);
        if (s.aoe) lines.push('🌪️ EM ÁREA: atinge TODA a equipe inimiga (com mais de um alvo, cada um leva metade do dano)');
        if (s.unavoidable) lines.push('🎯 INESQUIVÁVEL: o golpe sempre acerta, mesmo contra quem tem muita esquiva');
        if (s.bruto) lines.push(`💪 BRUTO: +${brutoPct}% do ATK, não critica e acerta mesmo se o alvo esquivar`);
        if (s.critBonus) lines.push(`🎯 +${s.critBonus}% de chance de crítico`);
        if (s.recoil) lines.push(`Você sofre ${s.recoil}% do dano causado`);
    } else if (s.type === 'heal' && s.mult > 0) lines.push(`Cura ${Math.round(s.mult * 100)}% do ATK`);
    if (s.vengeance > 0) {
        const pct = Math.round(s.vengeance * 100);
        lines.push(dealsDamage(s)
            ? `🔥 VINGANÇA: cada golpe causa +${pct}% da vida que VOCÊ já perdeu como dano extra (quanto mais ferido, mais forte; 30% de eficiência quando um chefe está envolvido)`
            : `⚠️ VINGANÇA (${pct}%) INATIVA: este despertar só funciona em habilidades de dano, e esta não causa dano. Escolha outra habilidade ou outro despertar para aproveitar o efeito.`);
    }
    if (s.channel) lines.push('🟣 SKILL ROXA: gasta a energia na hora e conjura sozinha; a energia NÃO é devolvida nem ao terminar nem se for interrompida. Enquanto carrega, você não regenera energia');
    if (Number(s.cooldown) > 0) lines.push(`⏱️ RECARGA: só pode usar de novo depois de ${num(s.cooldown)}s (a energia gasta enquanto recarrega continua voltando)`);
    const reHeal = Math.max(0, Number(s.reaperHeal) || 0), reBuff = String(s.reaperBuff || '');
    if ((Number(s.reaperEnergy) || 0) > 0 || (Number(s.reaperDuration) || 0) > 0 || reHeal || REAP_BUFF_LABEL[reBuff]) {
        const gains = [];
        if ((Number(s.reaperEnergy) || 0) > 0) gains.push(`+${Number(s.reaperEnergy)} de energia`);
        if ((Number(s.reaperDuration) || 0) > 0) gains.push(`+${Number(s.reaperDuration)}s em TODOS os seus buffs ativos`);
        if (reHeal) gains.push(`cura ${reHeal} HP em cada aliado vivo`);
        if (REAP_BUFF_LABEL[reBuff]) gains.push(`concede ${REAP_BUFF_LABEL[reBuff]} ao time${Number(s.reaperBuffDur) > 0 ? ` por ${num(s.reaperBuffDur)}s` : ''}`);
        lines.push(`💀 CEIFADOR: ao derrotar um alvo com esta habilidade, ganha ${gains.join(' e ')}`);
    }
    if (s.chargeRequired) lines.push(`⏳ Precisa ser usada ${s.chargeRequired} vezes para disparar (as primeiras só carregam)`);
    for (const ef of s.effects || []) { const t = describeEffect(ef, s); if (t) lines.push(t); }

    // detalha as habilidades que entram no lugar durante uma TRANSFORMAÇÃO PARCIAL
    const tf = (s.effects || []).find(e => e?.type === 'transform' && e?.form?.skills);
    if (tf) {
        const form = tf.form || {};
        for (const [slot, sk] of Object.entries(form.skills || {})) {
            lines.push(`   ↳ slot ${Number(slot) + 1} "${sk.name}":`);
            describeSkill(
                { ...sk, effects: sk.effects || [] },
                f || atk
            ).forEach(l => lines.push(`      • ${l}`));
        }
    }
    return lines;
}

export function skillBadges(s) {
    if (s.steal) return [s.steal.mode === 'copy' ? '📋 Cópia' : '🌀 Roubo'];
    if (s.wild) return ['🎲 Coringa'];
    const b = [];
    if (s.mult > 0 && s.type !== 'heal') b.push(s.aoe ? '🌪️ Área' : '🎯 Alvo único');
    if ((s.hits || 1) > 1 && s.mult > 0) b.push(`×${s.hits} golpes`);
    if (s.unavoidable && s.mult > 0) b.push('🎯 Inesquivável');
    if (s.bruto && s.mult > 0) b.push('💪 Bruto');
    if (s.missingHp > 0 && s.mult > 0) b.push('⚖️ Juízo');
    if (s.hpScale > 0 && s.mult > 0) b.push('🩸 Vida máx.');
    if (s.evaScale > 0 && s.mult > 0) b.push('🌀 Esquiva');
    if (s.vengeance > 0) b.push(dealsDamage(s) ? '🔥 Vingança' : '⚠️ Vingança inativa');
    if (s.channel) b.push('🟣 Roxa');
    if ((Number(s.reaperEnergy) || 0) > 0 || (Number(s.reaperDuration) || 0) > 0 || (Number(s.reaperHeal) || 0) > 0 || REAP_BUFF_LABEL[String(s.reaperBuff || '')]) b.push('💀 Ceifador');
    if ((s.effects || []).some(e => e?.type === 'bulwark' && (Number(e.reflect) || 0) > 0)) b.push('⚔️ Muralha que revida');
    if ((s.effects || []).some(e => e?.type === 'bulwark' && (Number(e.energyPerHit) || 0) > 0)) b.push('⚡ Muralha que carrega');
    if ((s.effects || []).some(e => e?.type === 'bleed')) b.push('🩸 Sangramento');
    if (s.chargeRequired) b.push(`⏳ ${s.chargeRequired} cargas`);
    if (s.type === 'heal') b.push('💚 Cura');
    if (s.type === 'buff') b.push('⬆️ Buff');
    if (s.type === 'debuff') b.push('⬇️ Debuff');
    if (!b.length) b.push('✨ Utilidade');
    return b;
}

const PASSIVE_DESC = {
  energyRegenMult: (v) => v > 1 ? `Recarga de energia x${num(v)}` : v > 0 && v < 1 ? `Recarga de energia x${num(v)}` : null,
  atkBonus: (v) => v ? `${v>0?'+':''}${v} de ATK` : null,
  enemyAtkPenalty: (v) => v ? `Inimigo perde ${Math.abs(v)} de ATK` : null,
  damageTakenMult: (v) => v < 1 ? `Recebe ${Math.round((1-v)*100)}% menos dano` : v > 1 ? `Recebe ${Math.round((v-1)*100)}% mais dano` : null,
  damageDealtMult: (v) => v > 1 ? `Causa ${Math.round((v-1)*100)}% mais dano` : v < 1 ? `Causa ${Math.round((1-v)*100)}% menos dano` : null,
  reflectPercent: (v) => v ? `Devolve ${v}% do dano recebido ao atacante` : null,
  counterPercent: (v) => v ? `Contra-ataca com ${v}% do dano recebido` : null,
  lifestealPercent: (v) => v ? `Roubo de vida: cura ${v}% do dano causado` : null,
  ignoreShield: (v) => v ? 'Ataques ignoram escudos' : null,
  ignoreEvasion: (v) => v ? 'Ataques ignoram esquiva' : null,
  guaranteedHit: (v) => v ? 'Ataques n?o erram (acerto garantido)' : null,
  critChanceMult: (v) => v > 1 ? `Chance de cr?tico x${num(v)}` : null,
  critBonus: (v) => v ? `+${v} de cr?tico` : null,
  blockEnemyBuffs: (v) => v ? 'Impede o inimigo de receber buffs' : null,
  immuneDebuffs: (v) => v ? 'Imune a efeitos negativos (debuffs)' : null,
  energyOnHitTaken: (v) => v ? `Ganha ${v} de energia ao ser atacado` : null,
  retaliationFlat: (v) => v ? `Devolve ${v} de dano fixo ao ser atacado` : null,
};

function describePassive(passive) {
  if (!passive || typeof passive !== 'object') return [];
  const out = [];
  for (const [k, v] of Object.entries(passive)) {
    const fn = PASSIVE_DESC[k];
    const txt = fn ? fn(v) : null;
    if (txt) out.push(txt);
    else if (typeof v === 'number' && v !== 0) out.push(`${k}: ${v}`);
    else if (typeof v === 'boolean' && v) out.push(k);
  }
  return out;
}

function describeEffectList(list = []) {
  return (list || []).map(e => describeEffect(e)).filter(Boolean);
}

export function describeAux(a) {
  if (!a) return [];
  const lines = [];
  for (const l of describePassive(a.passive)) lines.push(`Passivo: ${l}.`);
  for (const l of describePassive(a.passiveEnemy)) lines.push(`No inimigo: ${l}.`);
  if (Array.isArray(a.onUse) && a.onUse.length) {
    for (const l of describeEffectList(a.onUse)) lines.push(`Ao ativar: ${l}.`);
  }
  if (a.onTick) {
    const ticks = Array.isArray(a.onTick) ? a.onTick : [a.onTick];
    for (const t of ticks) {
      const effects = Array.isArray(t.effects) ? t.effects : [];
      if (!effects.length) continue;
      const every = Number(t.every) || 0;
      const prefix = every ? `A cada ${every}s` : 'Periodicamente';
      for (const l of describeEffectList(effects)) lines.push(`${prefix}: ${l}.`);
    }
  }
  if (Array.isArray(a.onEvent) && a.onEvent.length) {
    const EVENT = { owner_attacked: 'Quando voc? ? atacado', owner_attack: 'Quando voc? ataca', enemy_attack: 'Quando o inimigo ataca', any_crit: 'Quando h? acerto cr?tico' };
    for (const ev of a.onEvent) {
      const label = EVENT[ev.event] || ev.event || 'Evento';
      const l = describeEffect(ev);
      if (l) lines.push(`${label}: ${l}.`);
    }
  }
  const hook = (key, label) => {
    const raw = a[key];
    const arr = Array.isArray(raw) ? raw : (raw && typeof raw === 'object' && Array.isArray(raw.effects) ? [raw] : (raw ? [raw] : []));
    for (const item of arr) {
      if (item && Array.isArray(item.effects)) {
        const chance = Number(item.chance);
        const pfx = chance > 0 && chance < 1 ? `${label} (${Math.round(chance*100)}% de chance)` : label;
        for (const l of describeEffectList(item.effects)) lines.push(`${pfx}: ${l}.`);
      } else {
        const l = describeEffect(item);
        if (l) lines.push(`${label}: ${l}.`);
      }
    }
  };
  hook('onHit', 'Ao acertar um ataque');
  hook('onHitTaken', 'Ao receber ataque');
  hook('onHitAlly', 'Quando um aliado ? atingido');
  if (Array.isArray(a.replaceSkills) && a.replaceSkills.length) lines.push('Enquanto ativo: substitui as habilidades do usu?rio por habilidades especiais do artefato.');
  if (a.summon) lines.push('Invoca uma unidade aliada durante o efeito.');
  if (a.lowHp) lines.push('Possui efeito extra quando o usu?rio est? com HP baixo.');
  return lines;
}
