// js/engine/steal.js — ROUBO DE HABILIDADE (escolhido, não aleatório).
//
// Diferente da CORINGA (js/engine/wild.js), aqui QUEM USA escolhe a habilidade: ela não é sorteada.
// A skill roubada passa a ocupar o PRÓPRIO slot da skill de roubo por alguns segundos; quando o
// tempo acaba, a habilidade de roubo volta. O dono original NÃO perde a skill (é uma cópia temporária).
//
// Na ficha do lutador:
//   { "name": "Roubo de Habilidade", "cost": 30, "type": "buff", "mult": 0, "hits": 0, "effects": [],
//     "steal": { "from": "foes", "pick": "choice", "duration": 12 } }
//
//   from         "foes" (padrão: inimigos) | "allies" (aliados) | "all" (qualquer lutador da batalha)
//   pick         "choice" (padrão: o jogador escolhe na hora) | "strongest" | "cheapest"
//   duration     segundos que a skill roubada fica no lugar da skill de roubo (padrão 12)
//   maxCostMult  teto opcional: custo da skill roubada <= custo do roubo × isto (ausente = sem teto)
//
// Ficam fora da lista: coringas (wild), outras skills de roubo e a própria skill de roubo.
// Skill roxa (channel) e de cargas PODEM ser roubadas: o clone mantém custo, tipo e efeitos originais.
//
// Este arquivo não conhece DOM nem a IA: é usado pelo battle.js, pelo ai.js, pelo describe.js e pela UI.

import { Modifier } from './modifiers.js';

export const STEAL_DURATION = 12;

export function stealCfg(s) {
    const c = s?.steal;
    if (!c) return null;
    const from = c.from === 'allies' || c.from === 'all' ? c.from : 'foes';
    const pick = c.pick === 'strongest' || c.pick === 'cheapest' ? c.pick : 'choice';
    const duration = Math.max(1, Number(c.duration) || STEAL_DURATION);
    const cap = Number(c.maxCostMult);
    return { from, pick, duration, maxCostMult: cap > 0 ? cap : 0 };
}

// Lados de onde a skill `own` pode roubar, na ordem em que entram na lista.
export function stealSides(cfg, casterSide) {
    const foe = casterSide === 'a' ? 'b' : 'a';
    return cfg.from === 'allies' ? [casterSide] : cfg.from === 'all' ? [casterSide, foe] : [foe];
}

// Lista as skills disponíveis: [{ skill, from, side, char, slot }].
// `sides` = [{ side: 'a'|'b', team: [Fighter ou ficha] }]. Serve tanto para o motor quanto para a UI.
export function stealPool(own, sides) {
    const cfg = stealCfg(own);
    if (!cfg) return [];
    const cap = cfg.maxCostMult > 0 ? Math.floor((Number(own.cost) || 0) * cfg.maxCostMult) : Infinity;
    const out = [];
    for (const { side, team } of sides) {
        for (let char = 0; char < team.length; char++) {
            const f = team[char];
            (f.skills || []).forEach((sk, slot) => {
                if (!sk || sk === own || sk.steal || sk.wild) return;
                if ((Number(sk.cost) || 0) > cap) return;
                out.push({ skill: sk, from: f.name, side, char, slot });
            });
        }
    }
    return out;
}

export function battleStealPool(b, P, own) {
    const cfg = stealCfg(own);
    if (!cfg) return [];
    return stealPool(own, stealSides(cfg, P.side).map(side => ({ side, team: b.player(side).team })));
}

const power = (s) => (Number(s.cost) || 0) + (Number(s.mult) || 0) * 100 * (Number(s.hits) || 1) + (s.effects?.length || 0) * 5;

// Decide qual skill será roubada.
// `ref` = { side, char, slot } veio da escolha do jogador (ou da IA); sem ref, usa a regra de `pick`.
export function resolveSteal(b, P, own, ref) {
    const pool = battleStealPool(b, P, own);
    if (!pool.length) return null;
    if (ref) return pool.find(x => x.side === ref.side && x.char === ref.char && x.slot === ref.slot) || null;
    const cfg = stealCfg(own);
    if (cfg.pick === 'strongest') return pool.reduce((a, x) => (power(x.skill) > power(a.skill) ? x : a));
    if (cfg.pick === 'cheapest') return pool.reduce((a, x) => ((Number(x.skill.cost) || 0) < (Number(a.skill.cost) || 0) ? x : a));
    return null;                                        // "choice": a UI precisa mandar a escolha
}

// Troca o slot `slot` (a própria skill de roubo) pela cópia da skill escolhida.
export function applySteal(b, P, own, slot, pick) {
    const f = P.fighter;
    if (!f || f.skills[slot] !== own) return false;
    // um roubo por vez: o anterior volta antes de começar o novo
    for (const m of P.mods.filter(x => x.key === 'steal')) restoreSteal(b, P, m, { silent: true });

    const copy = { ...pick.skill, stolen: { from: pick.from } };
    if (pick.skill.effects) copy.effects = [...pick.skill.effects];
    delete copy.charges;                               // cargas não vêm junto: o clone começa do zero
    f.skills[slot] = copy;

    const cfg = stealCfg(own);
    const m = new Modifier({
        key: 'steal', tag: 'steal', replace: true, durationMs: cfg.duration * 1000,
        data: { slot, owner: P.active, from: pick.from, skill: pick.skill.name, back: own.name },
        onExpire: (mod, owner, battle) => restoreSteal(battle, owner, mod)
    });
    m.original = own;                                  // fora do snapshot: a ficha original volta no fim
    m.actor = f;
    P.addMod(m);

    b.emit('skillSteal', { side: P.side, name: f.name, skill: pick.skill.name, from: pick.from, duration: cfg.duration });
    return true;
}

// Devolve o slot original. Funciona também se o lutador estiver transformado:
//   • roubo feito ANTES da forma  -> a cópia está guardada em f.form.base.skills
//   • roubo feito DURANTE a forma -> a cópia está na lista atual de skills
export function restoreSteal(b, P, m, { silent = false } = {}) {
    const f = m.actor;
    if (!f) return false;
    const slot = m.data?.slot;
    if (f.skills?.[slot]?.stolen) f.skills[slot] = m.original;
    const base = f.form?.base?.skills;
    if (Array.isArray(base) && base[slot]?.stolen) base[slot] = m.original;

    if (m.data?.owner === P.active && P.cast?.idx === slot) b.interrupt(P, 'o roubo terminou');
    P.removeMods(x => x === m);
    if (!silent) b.emit('skillReturn', { side: P.side, name: f.name, skill: m.data?.skill, back: m.data?.back });
    return true;
}

// Restaura todos os roubos do jogador (usado quando o lutador cai e a transformação começa,
// porque nesses casos o Player descarta os modificadores sem chamar onExpire).
export function restoreAllSteals(b, P, { silent = true } = {}) {
    for (const m of P.mods.filter(x => x.key === 'steal')) restoreSteal(b, P, m, { silent });
}
