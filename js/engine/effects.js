// js/engine/effects.js — agregador do registro de efeitos.
// As definições vivem em js/engine/effects/*.js (uma categoria por arquivo). Aqui ficam
// a normalização (normalize) e a execução (runEffects), além dos conjuntos ANNOUNCE/BUFF_TYPES.
//
// Contrato público (inalterado): { EFFECTS, defineEffect, normalize, runEffects }.
import { EFFECTS, defineEffect } from './effects/registry.js';
import { withAux } from './effects/helpers.js';
import './effects/cura.js';
import './effects/stats.js';
import './effects/damage.js';
import './effects/transform.js';
import { enterForm, leaveForm } from './form.js';

// ================= NORMALIZAÇÃO (roda UMA vez, ao carregar o personagem) =================
// Resolve apelidos, unidade de duração (sempre segundos) e alvo padrão. Efeito inválido estoura AQUI,
// com mensagem clara (o criador.html pode chamar normalize() pra validar antes de salvar).
const STAT_SHORTCUT = { atk_boost: ['atk', 1, 'self'], eva_boost: ['eva', 1, 'self'], crit_boost: ['crit', 1, 'self'], atk_reduction: ['atk', -1, 'enemy'] };
const TYPE_ALIAS = { energy_gain: 'energy', stat_mod: 'stat', buff: 'stat', status: 'status_set' };
const STATUS_ALIAS = { stunned: 'stun', cursed: 'curse', buffBlock: 'nobuffs', switchBlock: 'noswitch', cegueira: 'blind' };
const STAT_ALIAS = { atk: 'atk', ataque: 'atk', atq: 'atk', crit: 'crit', critico: 'crit', 'crítico': 'crit', eva: 'eva', esq: 'eva', esquiva: 'eva' };
const TARGET_ALIAS = { ally: 'self', team: 'self', user: 'self', owner: 'self', caster: 'self', me: 'self',
                       foe: 'enemy', opponent: 'enemy' };

export function normalize(raw) {
    let e = { ...raw };
    e.type = TYPE_ALIAS[e.type] || e.type;
    if (e.value === undefined && typeof e.val === 'number') e.value = e.val;

    if (e.type === 'crit_double') e = { ...e, type: 'stat', stat: 'crit', value: 100, target: 'self' };
    const sc = STAT_SHORTCUT[e.type];
    if (sc) e = { ...e, type: 'stat', stat: sc[0], value: sc[1] * Math.abs(Number(e.value ?? 0)), target: e.target ?? sc[2] };
    if (e.type === 'status_set') e.type = STATUS_ALIAS[e.status] || e.status;
    e.type = STATUS_ALIAS[e.type] || e.type;
    // "drain" sem value/atkPercent é só um modificador de skill de dano (cura % do dano causado)
    if (e.type === 'drain' && e.value === undefined && e.atkPercent === undefined) e = { ...e, type: 'lifesteal', percent: e.percent ?? 50, floor1: true };

    const def = EFFECTS[e.type];
    if (!def) throw new Error(`Efeito desconhecido: "${raw.type}${raw.status ? ':' + raw.status : ''}"`);

    if (e.type === 'stat' || e.type === 'stat_pct') {
        e.stat = STAT_ALIAS[String(e.stat).toLowerCase()] || e.stat;
        if (!['atk', 'crit', 'eva'].includes(e.stat)) throw new Error(`Atributo inválido em efeito "${e.type}": "${raw.stat}"`);
        e.value = Number(e.value ?? 0);
    }
    e.target = TARGET_ALIAS[e.target] || e.target
        || ((e.type === 'stat' || e.type === 'stat_pct') && e.value < 0 ? 'enemy' : def.target);
    if (e.type === 'heal_scaled') {
        e.base = ['atk', 'self', 'target'].includes(e.base) ? e.base : 'atk';
        e.percent = Math.max(0, Number(e.percent) || 0);
        e.value = Math.max(0, Number(e.value) || 0);
        e.team = !!e.team;
        e.target = 'self';                                  // cura sempre sai de quem usa a skill
    }
    // Dado antigo em ms -> segundos. Só a partir de 1000: durações em segundos acima de
    // 100 (ex.: invocação de 120s) eram divididas por 1000 e viravam fração de segundo.
    if (e.duration >= 1000) e.duration /= 1000;
    def.prep?.(e, raw);
    return e;
}

// skipDamageMods: numa skill de dano, veneno/roubo de vida já foram tratados por golpe.
// skipFoe: o alvo caiu durante a skill, então o que era "contra o inimigo" não vale para quem entrou no lugar.
// Efeitos que a UI anuncia ("POSE DE CONTRA-ATAQUE", "ATORDOADO"...). Buff barrado por noBuffs não é anunciado.
// skill: a habilidade que invocou estes efeitos (o Controle lê o custo dela para o teto de energia do charme).
// `limbo` NÃO entra aqui: o evento próprio é emitido antes da troca forçada, com o nome de quem saiu.
const ANNOUNCE = new Set(['stun', 'curse', 'vulnerable', 'nobuffs', 'noswitch', 'weak', 'haste', 'shield', 'guard', 'crit_resist', 'counter', 'regen', 'bulwark', 'intangible', 'protector', 'protector_inverse', 'energylock', 'flames', 'bleed', 'controle', 'focus', 'efficiency', 'immortal', 'frostbite', 'incuravel', 'blind']);
const BUFF_TYPES = new Set(['haste', 'shield', 'guard', 'crit_resist', 'counter', 'regen', 'bulwark', 'intangible', 'protector', 'protector_inverse', 'focus', 'efficiency', 'immortal']);
// Hostile/debuffs: com o src controlado, caem na propria equipe (src).
const HOSTILE_TYPES = new Set(['stun', 'curse', 'vulnerable', 'weak', 'frostbite', 'incuravel', 'blind', 'nobuffs', 'noswitch', 'limbo', 'energylock', 'toxic', 'flames', 'bleed', 'shock', 'wound', 'freeze_half', 'freeze_total', 'steal_energy', 'swap_energy', 'dispel', 'invert_buffs', 'controle', 'repel', 'drain', 'damage', 'lifesteal']);
// Mecanicas so do proprio lutador (ficam no src mesmo sob controle).
const SELF_ONLY = new Set(['transform', 'mirrorForm', 'revert', 'summon', 'invoke', 'box']);
function isControlled(src) {
    if (!src) return false;
    if (typeof src.activeControle === 'function') return !!src.activeControle();
    return !!(Array.isArray(src.mods) && src.mods.some(m => m.key === 'controle' && !m.data?.pending));
}
export function resolveDestination(src, foe, ef, forceTarget) {
    if (forceTarget === 'foe') return foe;
    if (forceTarget === 'self') return src;
    if (!isControlled(src)) return ef.target === 'self' ? src : foe;
    // controlado: self-only fica no src; hostil/debuff fica no src; suporte/buff vai pro foe (controlador)
    if (SELF_ONLY.has(ef.type)) return src;
    if (HOSTILE_TYPES.has(ef.type)) return src;
    return foe;
}
// Estes efeitos "self" SEMPRE criam uma MARCA PESSOAL POR LUTADOR, inclusive na reserva e mesmo
// quando a ficha não traz `team:true`: revive, immortal, intangible e cleanse são resolvidos pelo
// índice do lutador (`Player.addMod` usa `active`; `checkRevives`/`damageFighter` procuram
// `owner === índice`). Um único mod com `owner:null` NÃO serve para eles. Trocamos o `active` só
// durante a aplicação e devolvemos em seguida.
// Curas de equipe já cuidam dos aliados por conta própria — não entram aqui (evita cura dobrada).
const PER_FIGHTER_TEAM_FX = new Set(['revive', 'immortal', 'intangible', 'cleanse']);

function applyEffect(b, src, foe, ef, def, { skipFoe, skill, aux, forceTarget }) {
    const dst = resolveDestination(src, foe, ef, forceTarget);
    const friendly = dst === src || (isControlled(src) && dst === foe && !HOSTILE_TYPES.has(ef.type) && !SELF_ONLY.has(ef.type));
    if (skipFoe && !friendly) return;
    // Intangível: efeitos hostis não acertam (dispel ainda pode remover o buff, como contra-jogada)
    if (!friendly && dst.isIntangible() && ef.type !== 'dispel') {
        b.emit('intangible', { side: dst.side, name: dst.fighter.name });
        return;
    }
    // LIMBO: está fora da luta — nem efeitos aliados nem hostis chegam nele (nem cura).
    if (dst.isInLimbo?.(dst.fighter)) return;
    if (!friendly) b.interrupt(dst, 'efeito inimigo');   // qualquer efeito hostil cancela a skill roxa
    def.apply({ b, src, dst, ef, skill, aux });
    if (ANNOUNCE.has(ef.type) && !(BUFF_TYPES.has(ef.type) && dst.has('noBuffs')))
        b.emit('status', { side: dst.side, name: dst.fighter.name, kind: ef.type, duration: ef.duration });
}

// forceTarget: quando o GATILHO define o alvo (ex.: reação a crítico), ele tem prioridade sobre o
// "target" gravado no efeito — senão um efeito com alvo "self/enemy" overrida o alvo escolhido no gatilho.
export function runEffects(b, src, foe, effects = [], { skipDamageMods = false, skipFoe = false, skill, aux, forceTarget = null } = {}) {
    // Efeito de artefato: tudo que ele criar vive no máximo até o fim do artefato.
    return withAux(aux, () => {
        const ctx = { skipFoe, skill, aux, forceTarget };
        for (const ef of effects) {
            if (b.winner) return;
            const def = EFFECTS[ef.type];
            if (skipDamageMods && def.damageMod) continue;
            if (PER_FIGHTER_TEAM_FX.has(ef.type) && ef.target === 'self' && !forceTarget && !skipFoe) {
                const teamSide = resolveDestination(src, foe, ef, forceTarget);
                const previous = teamSide.active;
                try {
                    for (let i = 0; i < teamSide.team.length && !b.winner; i++) {
                        if (!teamSide.team[i].alive) continue;
                        teamSide.active = i;
                        const ft = (teamSide === src) ? 'self' : 'foe';
                        applyEffect(b, src, foe, ef, def, { ...ctx, forceTarget: ft });
                    }
                } finally { teamSide.active = previous; }
            } else applyEffect(b, src, foe, ef, def, ctx);
        }
    });
}

export { EFFECTS, defineEffect };
// Re-exportar enterForm/leaveForm para compatibilidade (alguns módulos importam de effects.js).
export { enterForm, leaveForm } from './form.js';
