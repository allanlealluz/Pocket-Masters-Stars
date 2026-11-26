// js/engine/effects/helpers.js — helpers compartilhados pelas categorias de efeitos.
import { Modifier } from '../modifiers.js';

export const ms = (ef, fallbackSec = 5) => (ef.duration || fallbackSec) * 1000;

// REGULAÇÃO DE ARTEFATO: um efeito disparado por auxiliar não pode sobreviver ao auxiliar.
// runEffects() abre este contexto só enquanto aplica os efeitos; `give()` limita a duração
// de TODO modificador criado ali (buff, debuff, chamas, boneco, forma...) ao tempo do artefato
// e o registra para ser limpo no uninstall(). Fora do contexto, skills e mecânicas seguem iguais.
let activeAux = null;
export function withAux(aux, fn) {
    const prev = activeAux;
    activeAux = aux && Number(aux.def?.durationMs) > 0 ? aux : null;
    try { return fn(); } finally { activeAux = prev; }
}

export function give(dst, o) {
    const aux = activeAux;
    if (aux && Number.isFinite(o.durationMs) && o.durationMs > 0) {
        o.durationMs = Math.min(o.durationMs, aux.def.durationMs);
    }
    const m = dst.addMod(new Modifier(o));
    if (aux && m) aux.track(m);
    return m;
}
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
// Alvos de um efeito: o lutador da frente, ou toda a equipe viva quando `aoe: true`.
// `active` é trocado só durante o callback para que addMod/removeMods marquem o lutador certo.
export function eachTarget(dst, ef, cb) {
    const list = ef?.aoe
        ? dst.team.map((f, i) => ({ f, i })).filter(({ f }) => f.alive && !dst.isInLimbo?.(f))
        : [{ f: dst.fighter, i: dst.active }];
    const previous = dst.active;
    try { for (const t of list) { dst.active = t.i; cb(t); } } finally { dst.active = previous; }
}
// duração dos despertares: base 5s e cresce com o CUSTO da habilidade — cada 25E além de 10E soma +1s.
// (stun começa em 2s)  10-34E → 5s · 35-59E → 6s · 60-84E → 7s · 85E+ → 8s+
export const dur = (skill, min = 5) => {
    const cost = Number(skill?.cost) || 10;
    return min + Math.max(0, Math.floor((cost - 10) / 25));
};
