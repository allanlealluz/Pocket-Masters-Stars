// Como ela pensa (a cada "reação"):
//   1. pega caixas/baterias e usa o auxiliar;
//   2. decide se vale TROCAR de lutador (vantagem de tipo + vida);
//   3. dá uma nota a cada skill: quanto de "dano em HP" ela vale AGORA, dividido pelo custo de energia.
//      A nota considera tipo, esquiva, crítico, escudo do inimigo, se dá para derrubá-lo, se ele está
//      carregando uma skill roxa (interromper), se o buff/debuff dá tempo de ser aproveitado (combo),
//      se o escudo/guarda chega na hora em que ele vai atacar, e se o efeito já está ativo.
//   4. joga a melhor (ou espera juntar energia se a melhor ainda não dá).
// O nível de dificuldade (js/ai-levels.js) liga e desliga cada uma dessas percepções.
import { makeRng } from './rng.js';
import { typeMult, typesOf } from './types.js';
import { evaChance, critChance } from '../balance.js';
import { wildPool } from './wild.js';

const BASE_REGEN = 6;   // energia por segundo (igual ao player.js)
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;

const DEFAULTS = {
    reaction: [600, 1200], smart: 0.8, noise: 0.2, types: 1, combo: 0.85, finish: 1, interrupt: 0.85, defend: 0.85,
    healBelow: 0.5, switchBelow: 0.3, switchChance: 0.6, auxChance: 0.8, boxChance: 0.7
};

const isDamage = (s) => s.type !== 'heal' && s.mult > 0;

export class AI {
    // level: uma entrada de AI_LEVELS (js/ai-levels.js). Sem ela, usa os números do nível Difícil.
    constructor(battle, side = 'b', { seed = 1, level = {}, startDelay = 1500 } = {}) {
        this.L = { ...DEFAULTS, ...level };
        Object.assign(this, { b: battle, side });
        this.rng = makeRng(seed + 7919);
        this.wait = startDelay;
        this.randIdx = null; this.randChar = null;       // jogada "distraída" em andamento
        this.lastSwitchAt = -1e9;
    }

    rnd(a, b) { return a + this.rng.next() * (b - a); }

    update(dt) {
        if (this.b.winner) return;
        this.wait -= dt;
        if (this.wait > 0) return;
        this.wait = this.rnd(...this.L.reaction);
        this.think();
    }

    // ================= DECISÃO =================
    think() {
        const b = this.b, side = this.side, P = b.player(side), F = b.foe(side), c = P.fighter;
        if (!c.alive) return;

        const drop = b.drops?.find(d => d.owner === side);
        if (drop && this.rng.chance(this.L.boxChance)) b.claimDrop(side, drop.id);
        if (P.aux && !P.aux.active && P.aux.charge >= 100 && this.rng.chance(this.L.auxChance)) b.useAux(side);

        if (P.has('stunned') || P.cast || P.has('counterStance')) return;
        if (this.trySwitch(P, F, c)) { this.randIdx = null; return; }

        if (this.rng.chance(this.L.smart)) this.smart(P, F, c);
        else this.dumb(P, c);
    }

    // Jogada sem pensar (mais comum nos níveis baixos): sorteia uma skill e espera a energia dela.
    dumb(P, c) {
        if (this.randIdx === null || this.randChar !== c.name) {
            this.randIdx = Math.floor(this.rng.next() * c.skills.length);
            this.randChar = c.name;
        }
        const s = c.skills[this.randIdx];
        if (P.energy >= s.cost) { const i = this.randIdx; this.randIdx = null; this.b.useSkill(this.side, i); }
    }

    // Jogada pensada: nota de cada skill, escolhe a melhor.
    smart(P, F, c) {
        const S = this.read(P, F, c);
        let best = -1, bestScore = -Infinity;
        c.skills.forEach((s, i) => {
            let score = this.skillValue(s, S) / Math.max(s.cost, 10);                   // HP "ganho" por energia gasta
            const waitSec = Math.max(0, s.cost - P.energy) / Math.max(1, S.myRate);
            score /= 1 + 0.2 * waitSec;                                                  // esperar tem um custo
            score *= 1 + (this.rng.next() - 0.5) * 2 * this.L.noise;                    // erro de julgamento
            if (score > bestScore) { bestScore = score; best = i; }
        });
        if (best === -1) return;
        if (P.energy >= c.skills[best].cost) { this.randIdx = null; this.b.useSkill(this.side, best); }
        // senão: espera juntar energia para a melhor jogada
    }

    // ================= LEITURA DA SITUAÇÃO =================
    // Números usados por todas as notas (calculados uma vez por decisão).
    read(P, F, c) {
        const t = F.fighter;
        const mine = c.skills.filter(isDamage), theirs = t.skills.filter(isDamage);
        const myExp = mine.map(s => this.dmgOf(P, F, s).exp);
        const foeExp = theirs.map(s => this.dmgOf(F, P, s).exp);
        const dpe = (skills, exps) => skills.length ? Math.max(...skills.map((s, i) => exps[i] / s.cost)) : 0.1;
        const avg = (a, d) => a.length ? a.reduce((x, y) => x + y, 0) / a.length : d;
        return {
            P, F, c, t,
            myRate: BASE_REGEN * P.mult('regen'),
            foeRate: F.has('stunned') ? 0 : BASE_REGEN * F.mult('regen'),
            myDpe: dpe(mine, myExp),                        // dano por energia (melhor skill)
            foeDpe: dpe(theirs, foeExp),
            avgCost: avg(mine.map(s => s.cost), 40),
            foeAvgCost: avg(theirs.map(s => s.cost), 40),
            avgDmg: avg(myExp, 6),
            foeMinCost: theirs.length ? Math.min(...theirs.map(s => s.cost)) : 30,
            // maior golpe isolado que ele pode dar (o que o escudo bloquearia)
            foeHit: theirs.length ? Math.max(...theirs.map((s, i) => foeExp[i] / (s.hits || 1))) : 4
        };
    }

    // Dano esperado de uma skill de A contra D (tipo, esquiva, crítico, escudo, vulnerável, vida restante).
    // Esquiva e crítico usam os mesmos tetos do combate (EVA_CAP / CRIT_CAP) e a mesma fórmula do strike().
    dmgOf(A, D, s) {
        const f = A.fighter, t = D.fighter, hits = s.hits || 1;
        const eva = (s.unavoidable || A.has('sureHit') || D.has('stunned')) ? 0 : evaChance(t.eva + D.sum('stats', 'eva'));
        const crit = critChance((A.stat('crit') + (s.critBonus || 0)) * (s.critMult || 1) * A.mult('crit'));
        const targets = s.aoe ? D.team.filter(x => x.alive) : [t];
        const shield = D.mods.some(m => m.key === 'shield');
        let exp = 0, kill = false;
        for (const tg of targets) {
            const tm = typeMult(typesOf(f), typesOf(tg));
            const per = Math.max(1, Math.floor(
                f.atk * s.mult * tm * A.mult('dealt') * D.mult('taken') * (targets.length > 1 ? 0.5 : 1)
                + A.sum('stats', 'atk') / hits));
            let n = hits * (1 - eva);
            if (shield && tg === t) n = Math.max(0, n - (1 - eva));         // o escudo come o 1º golpe
            const e = per * n * (1 + 0.5 * crit);
            exp += Math.min(e, tg.hp);                                       // dano além da vida dele é desperdício
            if (tg === t && e >= tg.hp) kill = true;
        }
        return { exp, kill, hitAny: 1 - Math.pow(eva, hits) };
    }

    // ================= NOTA DE UMA SKILL (em "HP equivalente") =================
    skillValue(s, S) {
        if (s.wild) return this.wildValue(s, S);
        const { P, F, t } = S, L = this.L;
        let v = 0;

        if (isDamage(s)) {
            const d = this.dmgOf(P, F, s);
            v += d.exp;
            // derrubar o lutador da frente zera a energia e os buffs dele
            if (d.kill) v += L.finish * (t.maxHp * 0.35 + F.energy * S.foeDpe);
            // acertar quem está carregando skill roxa cancela a skill
            if (F.cast && L.interrupt > 0) {
                const cs = t.skills[F.cast.idx];
                if (cs) v += L.interrupt * d.hitAny * (this.dmgOf(F, P, cs).exp * (0.6 + 0.4 * F.cast.prog / Math.max(1, F.cast.need)) + cs.cost * S.foeDpe);
            }
        }
        for (const ef of s.effects || []) v += this.effectValue(ef, s, S);
        return v;
    }

    // Skill coringa: vale a média do que ela pode sortear (ou a próxima da fila, se a ordem for fixa).
    wildValue(s, S) {
        const pool = wildPool(this.b, S.P, s);
        if (!pool.length) return 0;
        const vals = pool.map(x => this.skillValue(x.skill, S));
        return s.wild.order === 'cycle' ? vals[(s.wildIdx || 0) % vals.length] : vals.reduce((a, x) => a + x, 0) / vals.length;
    }

    // Quantos ataques meus cabem numa janela de `d` segundos, depois de pagar a skill `s`.
    // Sem noção de combo (nível baixo) assume sempre 1; com noção, calcula de verdade.
    attacksIn(d, s, S) {
        const n = Math.max(0.2, (Math.max(0, S.P.energy - s.cost) + S.myRate * d) / S.avgCost);
        return lerp(1, n, this.L.combo);
    }
    foeAttacksIn(d, S) { return Math.max(0.2, d * S.foeRate / S.foeAvgCost); }

    effectValue(ef, s, S) {
        const { P, F, c, t } = S, L = this.L;
        const d = clamp(Number(ef.duration) || 5, 1, 20);
        const self = ef.target === 'self';
        const foeEva = evaChance(t.eva + F.sum('stats', 'eva'));                // mesmo teto do combate (EVA_CAP)
        const foeSec = S.foeDpe * S.foeRate;                                    // dano por segundo que ele consegue dar
        const mySec = S.myDpe * S.myRate;
        const keyOn = (Q) => Q.mods.some(m => m.key === ef.type && m.left > 600);   // já está ativo (e vai durar)
        const noBuff = P.has('noBuffs');
        const risk = clamp((F.energy + S.foeRate * d) / S.foeMinCost - 0.4, 0.2, 1);   // chance dele atacar a tempo
        const def = lerp(0.5, 1, L.defend);

        switch (ef.type) {
            case 'heal': {
                const hpR = c.hp / c.maxHp, amt = Math.min(Number(ef.value) || 0, c.maxHp - c.hp);
                let v = amt * (1 + (1 - hpR) * 1.5);
                if (S.foeHit * 2 >= c.hp) v += amt;                              // está no alcance de um golpe: curar vale mais
                return hpR >= L.healBelow ? v * 0.4 : v;
            }
            case 'heal_team': {
                const per = Number(ef.value) || 0;
                return P.team.reduce((a, x) => a + (x.alive ? Math.min(per, x.maxHp - x.hp) : 0), 0);
            }
            case 'energy':
                if (!self || noBuff) return 0;
                return Math.min(Number(ef.value) || 0, 100 - P.energy) * S.myDpe;
            case 'stat': {
                const val = Number(ef.value) || 0, stat = ef.stat;
                if (self && val > 0) {
                    if (noBuff) return 0;
                    const have = P.sum('stats', stat) >= val * 0.9 ? 0.1 : 1;     // já tem esse buff
                    const n = this.attacksIn(d, s, S);
                    if (stat === 'atk') return have * val * n * (1 - foeEva);
                    if (stat === 'crit') return have * (val / 100) * 0.5 * S.avgDmg * n;
                    if (stat === 'eva') return have * (val / 100) * foeSec * d * def;
                    return 4;
                }
                if (!self && val < 0) {
                    const have = F.sum('stats', stat) <= val * 0.9 ? 0.1 : 1;
                    if (stat === 'atk') return have * -val * this.foeAttacksIn(d, S);
                    if (stat === 'crit') return have * (-val / 100) * 0.5 * S.foeHit * this.foeAttacksIn(d, S);
                    if (stat === 'eva') return have * (-val / 100) * mySec * d;
                    return 4;
                }
                return 2;
            }
            case 'stun': {
                const dur = Number(ef.duration) || 1;
                const cur = F.mods.find(m => m.key === 'stun');
                let v = dur * foeSec + this.attacksIn(dur, s, S) * S.avgDmg * foeEva;     // ele perde energia e não esquiva
                if (F.cast) v += this.dmgOf(F, P, t.skills[F.cast.idx] || { mult: 0 }).exp * L.interrupt;   // trava a carga dele
                return cur && cur.left > 500 ? v * 0.1 : v;
            }
            case 'curse': return (keyOn(F) ? 0.2 : 1) * 0.5 * d * foeSec;
            case 'vulnerable': return (keyOn(F) ? 0.2 : 1) * 0.5 * S.avgDmg * this.attacksIn(d, s, S);   // só vale se der tempo de bater
            case 'haste': return noBuff || keyOn(P) ? 0.5 : d * S.myRate * S.myDpe;
            case 'shield': return noBuff || keyOn(P) ? 0 : risk * S.foeHit * def;
            case 'guard': return noBuff || keyOn(P) ? 0 : 0.5 * foeSec * d * risk * def;
            case 'counter': return noBuff || keyOn(P) ? 0 : 0.8 * risk * S.foeHit * def;
            case 'dispel': return F.mods.filter(m => m.tag === 'buff').length * S.avgDmg * 0.8;
            case 'cleanse': return P.mods.filter(m => m.tag === 'debuff').length * S.avgDmg * 0.8;
            case 'freeze_half': return Math.min(F.energy, 50) * S.foeDpe;
            case 'freeze_total': return F.energy * S.foeDpe;
            case 'toxic': return 14;
            case 'shock': return 12;
            case 'weak': return 8;
            case 'summon': return 16;
            case 'drain': case 'lifesteal': return (c.hp < c.maxHp ? 0.35 : 0.1) * S.avgDmg;
            case 'damage': {
                if (!self) return 6;
                const hit = Math.max(ef.min ?? 1, Math.floor(P.stat('atk') * (ef.atkPercent || 0) / 100) + (Number(ef.value) || 0));
                return -hit * (ef.aoe ? P.team.filter(x => x.alive).length : 1);   // é um custo: vale negativo
            }
            default: return 6;
        }
    }

    // ================= TROCA DE LUTADOR =================
    // Valor de um lutador contra o da frente do inimigo: vantagem de tipo (ataque / defesa) e vida.
    fval(f, foeF) {
        const off = typeMult(typesOf(f), typesOf(foeF));
        const def = Math.max(0.25, typeMult(typesOf(foeF), typesOf(f)));
        return Math.pow(off / def, this.L.types) * (0.35 + 0.65 * (f.hp / f.maxHp)) * Math.pow(Math.max(1, f.hp), 0.25);
    }

    trySwitch(P, F, c) {
        if (P.switchCd > 0 || P.has('noSwitch') || P.has('stunned')) return false;
        if (this.b.time - this.lastSwitchAt < 8000) return false;               // não fica trocando de um lado para o outro
        const foeF = F.fighter, cur = this.fval(c, foeF);
        let idx = -1, best = 0;
        P.team.forEach((t, i) => {
            if (i === P.active || !t.alive) return;
            const v = this.fval(t, foeF);
            if (v > best) { best = v; idx = i; }
        });
        if (idx === -1) return false;
        const urgent = c.hp / c.maxHp < this.L.switchBelow;                       // quase morrendo
        const need = urgent ? 1.15 : lerp(3, 1.45, this.L.types);                 // sem noção de tipo só troca por vida
        if (best < cur * need) return false;
        if (P.cast && !urgent) return false;
        if (!this.rng.chance(this.L.switchChance)) return false;
        if (!this.b.switchTo(this.side, idx)) return false;
        this.lastSwitchAt = this.b.time;
        return true;
    }
}