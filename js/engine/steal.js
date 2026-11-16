// js/engine/steal.js — ROUBO DE HABILIDADE (escolhido, não aleatório).
//
// Diferente da CORINGA (js/engine/wild.js), aqui QUEM USA escolhe a habilidade: ela não é sorteada.
// A skill alvo passa a ocupar o PRÓPRIO slot desta habilidade por alguns segundos; quando o
// tempo acaba, a habilidade original volta. O dono não perde a skill: na CÓPIA ele continua
// usando; no ROUBO fica sem usá-la enquanto você a segura (ver `mode` abaixo).
// Um lutador pode ter VÁRIAS skills de roubo/cópia: cada slot guarda a sua skill roubada ao
// mesmo tempo (ex.: uma skill de ROUBO e outra de CÓPIA no mesmo personagem).
//
// Na ficha do lutador:
//   { "name": "Roubo de Habilidade", "cost": 30, "type": "buff", "mult": 0, "hits": 0, "effects": [],
//     "steal": { "mode": "steal", "from": "foes", "pick": "choice", "duration": 12 } }
//
//   mode         "steal" (padrão: ROUBO, o dono NÃO consegue usar a skill enquanto você a tem)
//                "copy" (CÓPIA: o dono continua usando; a skill COPIADA custa 25% a menos enquanto durar)
//   from         "foes" (padrão: inimigos) | "allies" (aliados) | "all" (qualquer lutador da batalha)
//   pick         "choice" (padrão: o jogador escolhe na hora) | "strongest" | "cheapest"
//   duration     segundos que a skill roubada/copiada fica no lugar desta habilidade (padrão 12)
//   maxCostMult  teto opcional: custo da skill alvo <= custo desta skill × isto (ausente = sem teto)
//
// Ficam fora da lista: coringas (wild), outras skills de roubo/cópia, cópias temporários, skills bloqueadas
// e as skills do próprio usuário (o pool nunca oferece as suas).
// Skill roxa (channel) e de cargas PODEM ser roubadas: o clone mantém tipo e efeitos originais
// (na CÓPIA, o clone custa 25% menos).
//
// Este arquivo não conhece DOM nem a IA: é usado pelo battle.js, pelo ai.js, pelo describe.js e pela UI.

import { Modifier } from './modifiers.js';

export const STEAL_DURATION = 12;
// CÓPIA: a SKILL COPIADA custa 25% a menos enquanto ocupa o slot (o ato de copiar custa o normal).
export const COPY_COST_MULT = 0.75;

export function stealCfg(s) {
    const c = s?.steal;
    if (!c) return null;
    const from = c.from === 'allies' || c.from === 'all' ? c.from : 'foes';
    const pick = c.pick === 'strongest' || c.pick === 'cheapest' ? c.pick : 'choice';
    const mode = c.mode === 'copy' ? 'copy' : 'steal';
    const duration = Math.max(1, Number(c.duration) || STEAL_DURATION);
    const cap = Number(c.maxCostMult);
    return { mode, from, pick, duration, maxCostMult: cap > 0 ? cap : 0 };
}

// Custo efetivo da skill em batalha (o da ficha ou o clone já com o desconto da cópia).
export function skillCost(s) {
    return Number(s?.cost) || 0;
}

// Custo da SKILL COPIADA enquanto ela ocupa o slot (só no modo "cópia").
// O despertar "Cópia tentadora" torna a cópia mais barata (35% a menos).
export function copiedCost(s, own) {
    const baseCost = Number(s?.baseCost ?? s?.cost) || 0;
    const mult = own?.awake === 'copia_tentadora' ? 0.65 : COPY_COST_MULT;
    return Math.max(1, Math.round(baseCost * mult));
}

// Materializa a skill para a luta: guarda o custo base (o criador guarda o custo no campo "cost").
// O desconto da cópia NÃO é aplicado aqui — ele vai na skill alvo, quando a cópia é feita.
export function materializeSkill(s) {
    const out = { ...s };
    if (stealCfg(out)) out.baseCost = Number(out.baseCost ?? out.cost) || 0;
    return out;
}

// Lados de onde a skill `own` pode roubar, na ordem em que entram na lista.
export function stealSides(cfg, casterSide) {
    const foe = casterSide === 'a' ? 'b' : 'a';
    return cfg.from === 'allies' ? [casterSide] : cfg.from === 'all' ? [casterSide, foe] : [foe];
}

// Lista as skills disponíveis: [{ skill, from, side, char, slot }].
// `sides` = [{ side: 'a'|'b', team: [Fighter ou ficha] }]. Serve tanto para o motor quanto para a UI.
// `except` = { side, char } — o PRÓPRIO usuário nunca é alvo (as suas skills não entram).
export function stealPool(own, sides, except = null) {
    const cfg = stealCfg(own);
    if (!cfg) return [];
    const cap = cfg.maxCostMult > 0 ? Math.floor((Number(own.cost) || 0) * cfg.maxCostMult) : Infinity;
    const out = [];
    for (const { side, team } of sides) {
        for (let char = 0; char < team.length; char++) {
            const f = team[char];
            if (except && except.side === side && except.char === char) continue;   // as suas skills não
            (f.skills || []).forEach((sk, slot) => {
                if (!sk || sk === own || sk.steal || sk.wild || sk.stolen) return;
                if (skillLocked(sk)) return;                          // já está bloqueada por outro roubo
                if ((Number(sk.cost) || 0) > cap) return;
                out.push({ skill: sk, from: f.name, side, char, slot });
            });
        }
    }
    return out;
}

// `own` é materializada (o custo já é o efetivo). `except` deixa de fora o próprio usuário:
// com "todos", as suas skills não entram no pool (a do caster e as dele mesmo).
export function battleStealPool(b, P, own) {
    const cfg = stealCfg(own);
    if (!cfg) return [];
    return stealPool(own, stealSides(cfg, P.side).map(side => ({ side, team: b.player(side).team })), { side: P.side, char: P.active });
}

export const stealPower = (s) => (Number(s.cost) || 0) + (Number(s.mult) || 0) * 100 * (Number(s.hits) || 1) + (s.effects?.length || 0) * 5;

// Decide qual skill será roubada.
// `ref` = { side, char, slot } veio da escolha do jogador (ou da IA); sem ref, usa a regra de `pick`.
export function resolveSteal(b, P, own, ref) {
    const pool = battleStealPool(b, P, own);
    if (!pool.length) return null;
    if (ref) return pool.find(x => x.side === ref.side && x.char === ref.char && x.slot === ref.slot) || null;
    const cfg = stealCfg(own);
    if (cfg.pick === 'strongest') return pool.reduce((a, x) => (stealPower(x.skill) > stealPower(a.skill) ? x : a));
    if (cfg.pick === 'cheapest') return pool.reduce((a, x) => ((Number(x.skill.cost) || 0) < (Number(a.skill.cost) || 0) ? x : a));
    return null;                                        // "choice": a UI precisa mandar a escolha
}

// ---- bloqueio do dono (só o modo "steal") ----
// O dono da skill não a perde, mas não pode usá-la enquanto o ladrão a segura.
// `lockedBy` é uma lista de tokens (dois ladrões podem roubar a mesma skill).
let lockSeq = 0;
export const skillLocked = (s) => !!(s && Array.isArray(s.lockedBy) && s.lockedBy.length);

// Identificador do modificador de roubo. É único POR SLOT: assim os roubos de slots
// diferentes convivem (o Player.addMod não substitui um pelo outro) e cada um expira sozinho.
export const stealKey = (slot) => `steal:${slot}`;
export const isStealMod = (m) => m?.tag === 'steal' || m?.key === 'steal' || (typeof m?.key === 'string' && m.key.startsWith('steal:'));

function lockSkill(skill, name) {
    if (!skill) return null;
    const token = ++lockSeq;
    if (!Array.isArray(skill.lockedBy)) skill.lockedBy = [];
    skill.lockedBy.push({ token, name });
    return token;
}

function unlockSkill(skill, token) {
    if (!skill || !Array.isArray(skill.lockedBy)) return;
    skill.lockedBy = skill.lockedBy.filter(x => x.token !== token);
    if (!skill.lockedBy.length) delete skill.lockedBy;
}

// Troca o slot `slot` (a própria skill de roubo/cópia) pela cópia da skill escolhida.
export function applySteal(b, P, own, slot, pick) {
    const f = P.fighter;
    if (!f || f.skills[slot] !== own) return false;
    // um roubo por SLOT: se este mesmo slot já tinha um (caso raro), ele volta antes.
    // Roubos de OUTROS slots continuam ativos — dá para ter roubo e cópia ao mesmo tempo.
    for (const m of P.mods.filter(x => isStealMod(x) && x.data?.slot === slot)) restoreSteal(b, P, m, { silent: true });

    const cfg = stealCfg(own);
    const copy = { ...pick.skill, stolen: { from: pick.from } };
    if (pick.skill.effects) copy.effects = [...pick.skill.effects];
    // Predador: a habilidade roubada/copiada ataca com a tipagem e o papel do dono original
    const ownerFighter = b.player(pick.side)?.team?.[pick.char];
    if (own.awake === 'predador' && ownerFighter) {
        copy.castRole = ownerFighter.role;
        copy.castTypes = [...(ownerFighter.types || [])];
    }
    copy.awake = own.awake || null;              // o clone mantém a borda dourada do despertar
    delete copy.charges;                               // cargas não vêm junto: o clone começa do zero
    // CÓPIA: o desconto é na skill COPIADA (a que ocupa o slot), não no ato de copiar.
    if (cfg.mode === 'copy') {
        copy.baseCost = Number(pick.skill.baseCost ?? pick.skill.cost) || 0;
        copy.cost = copiedCost(copy, own);
    }
    f.skills[slot] = copy;

    let lockToken = null;
    if (cfg.mode === 'steal') lockToken = lockSkill(pick.skill, f.name);   // dono fica sem usar
    const m = new Modifier({
        key: stealKey(slot), tag: 'steal', replace: true, durationMs: cfg.duration * 1000,
        data: { slot, owner: P.active, from: pick.from, skill: pick.skill.name, back: own.name, mode: cfg.mode },
        onExpire: (mod, owner, battle) => restoreSteal(battle, owner, mod)
    });
    m.original = own;                                  // fora do snapshot: a ficha original volta no fim
    m.actor = f;
    m.lockedSkill = cfg.mode === 'steal' ? pick.skill : null;   // fora do snapshot
    m.lockToken = lockToken;
    P.addMod(m);

    b.emit('skillSteal', { side: P.side, name: f.name, skill: pick.skill.name, from: pick.from, duration: cfg.duration, mode: cfg.mode });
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
    if (m.lockedSkill && m.lockToken != null) { unlockSkill(m.lockedSkill, m.lockToken); m.lockToken = null; m.lockedSkill = null; }
    P.removeMods(x => x === m);
    if (!silent) b.emit('skillReturn', { side: P.side, name: f.name, skill: m.data?.skill, back: m.data?.back, mode: m.data?.mode || 'steal' });
    return true;
}

// Restaura todos os roubos do jogador (usado quando o lutador cai e a transformação começa,
// porque nesses casos o Player descarta os modificadores sem chamar onExpire).
export function restoreAllSteals(b, P, { silent = true } = {}) {
    for (const m of P.mods.filter(x => isStealMod(x))) restoreSteal(b, P, m, { silent });
}
