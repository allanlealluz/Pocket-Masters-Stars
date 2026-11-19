// js/engine/effects/helpers.js — helpers compartilhados pelas categorias de efeitos.
import { Modifier } from '../modifiers.js';

export const ms = (ef, fallbackSec = 5) => (ef.duration || fallbackSec) * 1000;
export const give = (dst, o) => dst.addMod(new Modifier(o));
export const frac = (v, fb) => { const n = Number(v); return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : fb; };
// buff barrado por "noBuffs" -> avisa a UI
export const grant = (b, dst, o) => {
    const ok = give(dst, o);
    if (!ok) b.emit('buffBlocked', { side: dst.side, name: dst.fighter.name });
    return ok;
};
// escala a duração de todos os efeitos de uma skill (usado por aura_estendida / maldicao_profunda)
export const scaleDuration = (skill, factor, min = 1) => {
    for (const ef of skill.effects || []) {
        if (typeof ef.duration === 'number' && ef.duration > 0) {
            ef.duration = Math.max(min, Math.round(ef.duration * factor));
        }
    }
};
// duração dos despertares: base 5s e cresce com o CUSTO da habilidade — cada 25E além de 10E soma +1s.
// (stun começa em 2s)  10-34E → 5s · 35-59E → 6s · 60-84E → 7s · 85E+ → 8s+
export const dur = (skill, min = 5) => {
    const cost = Number(skill?.cost) || 10;
    return min + Math.max(0, Math.floor((cost - 10) / 25));
};
