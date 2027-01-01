// Como ela pensa (a cada "reação"):
//   1. pega caixas/baterias e usa o auxiliar;
//   2. decide se vale TROCAR de lutador (vantagem de tipo + vida);
//   3. dá uma nota a cada skill: quanto de "dano em HP" ela vale AGORA, dividido pelo custo de energia.
//      A nota considera tipo, esquiva, crítico, escudo/guarda/contra-ataque do inimigo, se dá para derrubá-lo,
//      se ele está carregando uma skill roxa (interromper), se o buff/debuff dá tempo de ser aproveitado (combo),
//      se o escudo/guarda chega na hora em que ele vai atacar, e se o efeito JÁ ESTÁ ATIVO (valor marginal:
//      só conta o que a skill acrescenta de verdade; refazer um debuff que ainda dura vale quase nada).
//   4. contramedidas do alvo: imune ao efeito (ex.: chefe imune a atordoamento), em postura de contra-ataque
//      (bater nele devolve 70% do golpe), com guarda/muralha (o golpe vale menos).
//   5. joga a melhor. Se nada vale a pena agora, GUARDA a energia (não gasta à toa).
//      Repetir a mesma skill de efeito várias vezes seguidas é penalizado.
// O nível de dificuldade (js/ai-levels.js) liga e desliga cada uma dessas percepções.
import { makeRng } from './rng.js';
import { typeMult, typesOf } from './types.js';
import { evaChance, critChance, hpBonusFactor } from '../core/balance.js';
import { wildPool } from './wild.js';
import { battleStealPool, skillLocked, stealCfg, stealPower, COPY_COST_MULT } from './steal.js';

const BASE_REGEN = 6;   // energia por segundo (igual ao player.js)
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;
// Custo efetivo = a mesma conta do Battle.useSkill (P.mult('cost') vem da Eficiência).
// Sem isto, a IA acha que uma skill de 40E ainda custa 40E quando ela custa 30E.
const costOf = (s, P) => Math.max(1, Math.round((Number(s?.cost) || 0) * P.mult('cost')));

const DEFAULTS = {
    reaction: [600, 1200], smart: 0.8, noise: 0.2, types: 1, combo: 0.85, finish: 1, interrupt: 0.85, defend: 0.85,
    healBelow: 0.5, switchBelow: 0.3, switchChance: 0.6, auxChance: 0.8, boxChance: 0.7,
    predict: 0, smartDispel: 0, smartSummon: 0
};

const isDamage = (s) => s.type !== 'heal' && s.mult > 0;

// efeito hostil -> flag que o alvo pode ter como imunidade ("immune:stunned" nos chefes)
const IMMUNE_FLAG = { stun: 'stunned', shock: 'shocked', nobuffs: 'noBuffs', noswitch: 'noSwitch' };
// duração padrão do motor quando a ficha não informa (effects.js)
const DEF_DUR = { stun: 1, weak: 1, frostbite: 1, incuravel: 5, blind: 5, counter: 1, regen: 10, bulwark: 8, shock: 5, intangible: 5, protector: 6, protector_inverse: 5, crit_resist: 6, limbo: 4, focus: 4, efficiency: 6, immortal: 10 };
// efeitos que o motor guarda com chave própria (renovar não empilha: só estende a duração)
const KEYED = new Set(['stun', 'curse', 'vulnerable', 'weak', 'frostbite', 'incuravel', 'blind', 'nobuffs', 'noswitch', 'haste', 'shield', 'guard', 'crit_resist', 'counter', 'bulwark', 'regen', 'shock', 'summon', 'invoke', 'intangible', 'protector', 'protector_inverse', 'focus', 'efficiency']);
const BUFF_FX = new Set(['haste', 'shield', 'guard', 'crit_resist', 'counter', 'regen', 'bulwark', 'intangible', 'protector', 'protector_inverse', 'focus', 'efficiency']);const IDLE = 0.5;            // abaixo disto (em HP equivalente) a melhor jogada não compensa: espera
const REPEAT_KEEP = 0.4;     // cada repetição seguida da mesma skill de efeito multiplica a nota por isto
const REPEAT_WINDOW = 12000; // ms
// roubo/cópia: ajustes de valor dos alvos (multiplicadores sobre o valor da skill)
const STEAL_ALLY = 0.15;     // roubar do próprio time enfraquece o aliado
const STEAL_DENIAL = 1.35;   // roubar do inimigo também nega a skill para ele
const STEAL_HAVE = 0.35;     // skill que a IA já tem repete o arsenal dela
const STEAL_PRICEY = 0.25;   // skill cara demais para usar dentro da duração

export class AI {
    // level: uma entrada de AI_LEVELS (js/ai-levels.js). Sem ela, usa os números do nível Difícil.
    // skillsOnly: não usa caixas, artefato nem troca de lutador — só escolhe habilidades
    // (usado pelo piloto automático de um lutador do jogador sob Controle Mental).
    constructor(battle, side = 'b', { seed = 1, level = {}, startDelay = 1500, skillsOnly = false } = {}) {
        this.L = { ...DEFAULTS, ...level };
        Object.assign(this, { b: battle, side, skillsOnly });
        this.rng = makeRng(seed + 7919);
        this.wait = startDelay;
        this.randIdx = null; this.randChar = null;       // jogada "distraída" em andamento
        this.lastSwitchAt = -1e9;
        this.hist = [];                                  // últimas skills usadas: { key, t }
    }

    rnd(a, b) { return a + this.rng.next() * (b - a); }

    update(dt) {
        if (this.b.winner) return;
        this.wait -= dt;
        if (this.wait > 0) return;
        this.wait = this.rnd(...this.L.reaction);
        this.think();
    }

    // usa a skill e lembra dela (para não ficar repetindo a mesma)
    cast(i, c) {
        const s = c.skills[i], name = s?.name;
        if (skillLocked(s)) return false;                 // roubada por alguém: não pode usar
        // ROUBO/CÓPIA: respeita a configuração da skill.
        //   "choice"               -> a IA escolhe na hora o melhor alvo (valor por energia)
        //   "strongest"/"cheapest" -> o motor aplica a regra; aqui só conferimos se há alvo
        let opts;
        if (s?.steal) {
            const cfg = stealCfg(s);
            if (cfg.pick === 'choice') {
                const pick = this.bestSteal(s);
                if (!pick) return false;
                opts = { steal: pick };
            } else if (!battleStealPool(this.b, this.b.player(this.side), s).length) return false;
        }
        if (!this.b.useSkill(this.side, i, opts)) return false;
        this.hist.push({ key: `${c.name}:${name}`, t: this.b.time });
        if (this.hist.length > 6) this.hist.shift();
        return true;
    }

    // Skill de efeito (buff/debuff/cura) usada várias vezes seguidas: cada repetição vale menos.
    repeatPenalty(c, s) {
        if (isDamage(s) || s.wild || s.steal || !this.hist.length) return 1;
        const key = `${c.name}:${s.name}`;
        let n = 0;
        for (let i = this.hist.length - 1; i >= 0 && this.hist[i].key === key; i--) n++;
        if (!n || this.b.time - this.hist[this.hist.length - 1].t > REPEAT_WINDOW) return 1;
        return Math.pow(REPEAT_KEEP, n);
    }

    // limite de custo imposto pelo Controle Mental (o charm está DESTE lado — P é o charmeado)
    costCeil(P, F) {
        const ctrl = typeof P.activeControle === 'function'
            ? P.activeControle()
            : P.mods.find(m => m.key === 'controle' && !m.data?.pending);
        return ctrl ? Number(ctrl.data?.maxCost ?? 40) : Infinity;
    }

    // ================= DECISÃO =================
    think() {
        const b = this.b, side = this.side, P = b.player(side), F = b.foe(side), c = P.fighter;
        if (!c.alive) return;

        if (!this.skillsOnly) {
            const drop = b.drops?.find(d => d.owner === side);
            if (drop && this.rng.chance(this.L.boxChance)) b.claimDrop(side, drop.id);
            if (P.aux && !P.aux.active && P.aux.charge >= 100 && this.rng.chance(this.L.auxChance)) b.useAux(side);
        }

        if (P.has('stunned') || P.cast || P.has('counterStance')) return;
        if (!this.skillsOnly && this.trySwitch(P, F, c)) { this.randIdx = null; return; }

        if (this.rng.chance(this.L.smart)) this.smart(P, F, c);
        else this.dumb(P, F, c);
    }

    // Jogada sem pensar (mais comum nos níveis baixos): sorteia uma skill e espera a energia dela.
    // Mesmo distraída, não sorteia skill de efeito que seria inútil agora (ex.: debuff que já está ativo).
    dumb(P, F, c) {
        if (this.randIdx === null || this.randChar !== c.name || this.randIdx < 0) {
            this.randIdx = this.pickDumb(P, F, c);
            this.randChar = c.name;
        }
        const i = this.randIdx, s = c.skills[i];
        const cap = this.costCeil(P, F);
        if (!s || skillLocked(s) || costOf(s, P) > cap) { this.randIdx = null; return; }     // virou inútil enquanto esperava: sorteia de novo
        if (P.skillCdLeft(c, i, this.b.time) > 0) { this.randIdx = null; return; }     // entrou em recarga enquanto esperava
        if (this.futile(s, P, F, c)) { this.randIdx = null; return; }     // virou inútil enquanto esperava: sorteia de novo
        if (P.energy >= costOf(s, P)) { this.randIdx = null; this.cast(i, c); }
    }

    pickDumb(P, F, c) {
        const cap = this.costCeil(P, F);
        const all = c.skills.map((_, i) => i).filter(i => !skillLocked(c.skills[i]) && costOf(c.skills[i], P) <= cap
            && P.skillCdLeft(c, i, this.b.time) <= 0);
        const ok = all.filter(i => !this.futile(c.skills[i], P, F, c));
        const list = ok.length ? ok : all;
        return list.length ? list[Math.floor(this.rng.next() * list.length)] : -1;
    }

    // Jogada pensada: nota de cada skill, escolhe a melhor.
    smart(P, F, c) {
        const S = this.read(P, F, c);
        const cap = this.costCeil(P, F);
        let best = -1, bestScore = -Infinity, bestRaw = -Infinity;
        c.skills.forEach((s, i) => {
            if (skillLocked(s)) return;                                  // bloqueada por roubo: não tenta
            if (costOf(s, P) > cap) return;                                // acima do teto do controle: nem tenta conjurar
            if (P.skillCdLeft(c, i, this.b.time) > 0) return;              // ainda recarregando: nem considera
            const raw = this.skillValue(s, S);
            let score = raw / Math.max(costOf(s, P), 10);                              // HP "ganho" por energia gasta
            const waitSec = Math.max(0, costOf(s, P) - P.energy) / Math.max(1, S.myRate);
            score /= 1 + 0.2 * waitSec;                                                  // esperar tem um custo
            if (score > 0) score *= this.repeatPenalty(c, s);                            // não fica repetindo skill de efeito
            score *= 1 + (this.rng.next() - 0.5) * 2 * this.L.noise;                    // erro de julgamento
            if (score > bestScore) { bestScore = score; best = i; bestRaw = raw; }
        });
        if (best === -1) return;
        if (bestRaw <= IDLE && P.energy < 95) return;                                    // nada compensa agora: guarda a energia
        if (P.energy >= costOf(c.skills[best], P)) { this.randIdx = null; this.cast(best, c); }
        // senão: espera juntar energia para a melhor jogada
    }

    // ================= LEITURA DA SITUAÇÃO =================
    // Números usados por todas as notas (calculados uma vez por decisão).
    read(P, F, c) {
        const t = F.fighter;
        const mine = c.skills.filter(s => isDamage(s) && !skillLocked(s)), theirs = t.skills.filter(s => isDamage(s) && !skillLocked(s));
        const myExp = mine.map(s => this.dmgOf(P, F, s).exp);
        const foeExp = theirs.map(s => this.dmgOf(F, P, s).exp);
        // piso de 10 de energia: skill de custo 0 (ex.: Tromba do Ganesha) não pode virar "dano por energia infinito"
        // e inflar o valor de Pressa/Eficiência a ponto de a IA só querer se buffar.
        const dpe = (skills, exps, who) => skills.length ? Math.max(...skills.map((s, i) => exps[i] / Math.max(10, costOf(s, who)))) : 0.1;
        const avg = (a, d) => a.length ? a.reduce((x, y) => x + y, 0) / a.length : d;
        const foeRateNow = F.has('stunned') ? 0 : BASE_REGEN * F.mult('regen');
        const foeAffordable = theirs.map((s, i) => ({ s, exp: foeExp[i], cost: costOf(s, F) })).filter(x => x.cost <= F.energy + foeRateNow * 2.5);
        const foeBest = (foeAffordable.length ? foeAffordable : theirs.map((s, i) => ({ s, exp: foeExp[i], cost: costOf(s, F) })))
            .sort((a, b) => b.exp / Math.max(10, b.cost) - a.exp / Math.max(10, a.cost))[0] || null;
        const foeThreat = foeBest ? foeBest.exp : (theirs.length ? Math.max(...foeExp) : 4);
        return {
            P, F, c, t,
            myRate: BASE_REGEN * P.mult('regen'),
            foeRate: foeRateNow,
            myDpe: dpe(mine, myExp, P),                     // dano por energia (melhor skill)
            foeDpe: dpe(theirs, foeExp, F),
            avgCost: avg(mine.map(s => costOf(s, P)), 40),
            foeAvgCost: avg(theirs.map(s => costOf(s, F)), 40),
            avgDmg: avg(myExp, 6),
            foeMinCost: theirs.length ? Math.min(...theirs.map(s => costOf(s, F))) : 30,
            // maior golpe isolado que ele pode dar (o que o escudo bloquearia)
            foeHit: theirs.length ? Math.max(...theirs.map((s, i) => foeExp[i] / (s.hits || 1))) : 4,
            foeThreat, foeBest
        };
    }

    // Dano esperado de uma skill de A contra D (tipo, esquiva, crítico, escudo, guarda, contra-ataque, vulnerável, vida restante).
    // Esquiva e crítico usam os mesmos tetos do combate (EVA_CAP / CRIT_CAP) e a mesma fórmula do strike().
    // back = dano que VOLTA para quem bateu (postura de contra-ataque do alvo devolve 70% do golpe).
    dmgOf(A, D, s) {
        const f = A.fighter, t = D.fighter, hits = s.hits || 1;
        const sureHit = s.unavoidable || A.has('sureHit');
        const baseEva = (sureHit || D.has('stunned')) ? 0
            : evaChance((t.eva + D.sum('stats', 'eva')) * D.mult('eva'));
        const eva = (A.has('blind') && !sureHit) ? 1 - (1 - baseEva) * 0.5 : baseEva;
        const bruto = s.bruto === true;
        const atk = f.atk * A.mult('atk');
        const graze = bruto ? Math.max(0, atk * clamp(Number(s.brutoAtk) || 0, 0, 1)) : 0;
        const hpScale = clamp(Number(s.hpScale) || 0, 0, 0.2);
        const evaScale = clamp(Number(s.evaScale) || 0, 0, 0.2);
        const evasion = (A.stat('eva') || 0) * A.mult('eva');
        const crit = bruto ? 0 : critChance((A.stat('crit') + (s.critBonus || 0)) * (s.critMult || 1) * A.mult('crit'));
        const targets = s.aoe ? D.team.filter(x => x.alive && !D.isInLimbo?.(x)) : [t];
        const shield = D.mods.some(m => m.key === 'shield');
        const counter = D.has('counterStance');
        const bw = D.mods.find(m => m.key === 'bulwark');
        const bwCut = bw ? 1 - Math.min(bw.data?.maxReduce ?? 60, (bw.data?.stacks || 0) * (bw.data?.per ?? 8)) / 100 : 1;
        const prot = D.mods.find(m => m.key === 'protector');
        const inv = D.mods.find(m => m.key === 'protector_inverse');
        // Protetor: o aliado só leva (1 - share) do golpe; o resto vai para o protetor (que reduz). Média simples.
        const protCut = prot ? (1 - (prot.data?.share ?? 0.5) * (1 - (prot.data?.reduce ?? 0.3))) : 1;
        const invCut = inv ? (1 - (inv.data?.share ?? 1)) : 1;
        const cut = (D.mods.some(m => m.key === 'guard') ? 0.5 : 1) * bwCut * protCut * invCut;
        // Resistência a crítico do defensor: o crítico rende menos, então a IA não supervaloriza a skill crítica.
        const resist = D.mods.find(m => m.key === 'crit_resist');
        const critKeep = resist ? 1 - clamp(Number(resist.data?.cut ?? 75), 0, 95) / 100 : 1;
        const critFactor = 1 + 0.5 * crit * critKeep;
        const spread = targets.length > 1 ? 0.5 : 1;
        let exp = 0, kill = false, back = 0;
        for (const tg of targets) {
            const tm = typeMult(typesOf(f), typesOf(tg));
            const hpF = hpBonusFactor(f, tg);                                                // chefe envolvido: 30% no bônus por vida
            const vg = s.vengeance > 0 ? Math.max(0, f.maxHp - f.hp) * s.vengeance * hpF : 0;
            const jz = s.missingHp > 0 ? Math.max(0, tg.maxHp - tg.hp) * s.missingHp * hpF : 0;
            const core = atk * s.mult + f.maxHp * hpScale * hpF + evasion * evaScale;        // mesma regra do strike(): teto de 20%
            const grazeDmg = graze * tm * A.mult('dealt') * D.mult('taken') * spread;
            const raw = Math.max(1, Math.floor(
                (core + vg + jz) * tm * A.mult('dealt') * D.mult('taken') * spread
                + grazeDmg + A.sum('stats', 'atk') / hits));
            const per = counter ? Math.max(1, Math.floor(raw * 0.3)) : Math.max(1, Math.floor(raw * cut));
            const grazePer = grazeDmg ? Math.max(1, Math.floor(grazeDmg * cut)) : 0;
            let n = hits * (1 - eva);
            if (shield && tg === t) n = Math.max(0, n - (1 - eva));         // o escudo come o 1º golpe
            const e = per * n * critFactor + grazePer * hits * eva;          // o bruto ainda arranha quando esquiva
            exp += Math.min(e, tg.hp);                                       // dano além da vida dele é desperdício
            if (counter) back += (raw - per) * n * critFactor;
            if (tg === t && e >= tg.hp) kill = true;
        }
        return { exp, kill, hitAny: 1 - Math.pow(eva, hits), back };
    }

    // ================= NOTA DE UMA SKILL (em "HP equivalente") =================
    skillValue(s, S) {
        if (s.steal) return this.stealValue(s, S);
        if (s.wild) return this.wildValue(s, S);
        const { P, F, t } = S, L = this.L;
        let v = 0;

        if (isDamage(s)) {
            const d = this.dmgOf(P, F, s);
            v += d.exp - Math.min(d.back, S.c.hp);                           // bater em quem contra-ataca custa vida
            // derrubar o lutador da frente zera a energia e os buffs dele
            if (d.kill) v += L.finish * (t.maxHp * 0.35 + F.energy * S.foeDpe);
            // acertar quem está carregando skill roxa cancela a skill
            if (F.cast && L.interrupt > 0) {
                const cs = t.skills[F.cast.idx];
                if (cs) v += L.interrupt * d.hitAny * (this.dmgOf(F, P, cs).exp * (0.6 + 0.4 * F.cast.prog / Math.max(1, F.cast.need)) + costOf(cs, F) * S.foeDpe);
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

    // ---- roubo/cópia: candidatos avaliados pela IA ----
    // O valor de cada alvo considera:
    //   • quanto a skill renderia se usada por mim agora (skillValue);
    //   • roubar do PRÓPRIO time é ruim (o aliado fica sem a skill enquanto eu a seguro);
    //     roubar do inimigo também nega a skill para ele (por isso o roubo vale mais que a cópia);
    //   • uma skill que eu já tenho repete o meu arsenal (vale menos);
    //   • skill cara demais para pagar dentro da duração ficaria ocupando o slot sem uso.
    stealCandidates(s, S) {
        const P = S.P, cfg = stealCfg(s);
        if (!cfg) return [];
        const budget = Math.min(100, Math.max(0, P.energy - costOf(s, P)) + P.regenPerSec() * cfg.duration);
        const mine = new Set(P.fighter.skills.filter(x => x && !x.steal && !x.stolen).map(x => x.name));
        const out = [];
        for (const x of battleStealPool(this.b, P, s)) {
            // no modo cópia, a skill copiada fica 25% mais barata: a conta usa o custo real dela
            const rawCost = Number(x.skill.cost) || 0;
            const base = cfg.mode === 'copy' ? Math.round(rawCost * COPY_COST_MULT) : rawCost;
            const cost = Math.max(10, Math.round(base * P.mult('cost')));
            if (cost > 100) continue;                                     // energia máxima é 100: nunca daria para usar
            let v = this.skillValue(x.skill, S);
            if (v <= 0) continue;
            if (cfg.mode === 'steal') {
                if (x.side === P.side) v *= STEAL_ALLY;                   // roubar do aliado enfraquece o time
                else v *= STEAL_DENIAL;                                   // negar a skill do inimigo também vale
            }
            if (mine.has(x.skill.name)) v *= STEAL_HAVE;                  // já tenho essa skill
            if (cost > budget) v *= STEAL_PRICEY;                         // não consigo pagar dentro da janela
            out.push({ ...x, v, cost });
        }
        return out;
    }

    // Qual alvo a IA escolhe. Em "strongest"/"cheapest" segue a mesma regra do motor.
    pickCandidate(s, S) {
        const cfg = stealCfg(s);
        if (!cfg) return null;
        const list = this.stealCandidates(s, S);
        if (!list.length) return null;
        if (cfg.pick === 'cheapest') return list.reduce((a, x) => (x.cost < a.cost ? x : a));
        if (cfg.pick === 'strongest') return list.reduce((a, x) => (stealPower(x.skill) > stealPower(a.skill) ? x : a));
        return list.reduce((a, x) => (x.v / x.cost > a.v / a.cost ? x : a));   // "choice": melhor valor por energia
    }

    // Roubo/cópia: vale a skill que a IA realmente vai pegar. A cópia vale um pouco menos
    // porque o dono continua usando a dele (só o roubo tira a skill do adversário).
    stealValue(s, S) {
        const cfg = stealCfg(s);
        if (!cfg) return 0;
        const pick = this.pickCandidate(s, S);
        if (!pick) return 0;
        return cfg.mode === 'copy' ? pick.v * 0.8 : pick.v;
    }

    // Alvo da escolha da IA. Só para "choice"; nos outros o motor decide pela configuração
    // (devolver undefined faz o cast deixar o motor aplicar a regra).
    bestSteal(s) {
        if (stealCfg(s)?.pick !== 'choice') return undefined;
        const P = this.b.player(this.side), F = this.b.foe(this.side);
        const pick = this.pickCandidate(s, this.read(P, F, P.fighter));
        return pick ? { side: pick.side, char: pick.char, slot: pick.slot } : null;
    }

    // Quantos ataques meus cabem numa janela de `d` segundos, depois de pagar a skill `s`.
    // Sem noção de combo (nível baixo) assume sempre 1; com noção, calcula de verdade.
    attacksIn(d, s, S) {
        const n = Math.max(0.2, (Math.max(0, S.P.energy - costOf(s, S.P)) + S.myRate * d) / S.avgCost);
        return lerp(1, n, this.L.combo);
    }
    foeAttacksIn(d, S) { return Math.max(0.2, d * S.foeRate / S.foeAvgCost); }

    // Quanto do efeito ainda "vale": 1 = não está ativo; perto de 0 = já está ativo e vai durar.
    // Renovar um efeito com chave só estende a duração, então só a parte nova conta.
    fresh(Q, key, durSec) {
        const m = Q.mods.find(x => x.key === key);
        if (!m || !Number.isFinite(m.left)) return 1;
        const full = Math.max(1000, durSec * 1000);
        return clamp((full - m.left) / full, 0, 1);
    }

    // Igual a fresh(), mas por tag: bonecos têm chave única (vários ao mesmo tempo).
    freshTag(Q, tag, durSec) {
        const m = Q.mods.find(x => x.tag === tag);
        if (!m || !Number.isFinite(m.left)) return 1;
        const full = Math.max(1000, durSec * 1000);
        return clamp((full - m.left) / full, 0, 1);
    }

    // Contramedida: o alvo é imune a este efeito (ex.: chefe com "immune:stunned") ou está intangível.
    blocked(ef, Q) {
        if (ef.target !== 'self' && Q.isIntangible() && ef.type !== 'dispel') return true;
        const flag = IMMUNE_FLAG[ef.type];
        return !!flag && Q.has(`immune:${flag}`);
    }

    effectValue(ef, s, S) {
        const { P, F, c, t } = S, L = this.L;
        const d = clamp(Number(ef.duration) || (DEF_DUR[ef.type] ?? 5), 1, 20);
        const self = ef.target === 'self';
        const foeEva = evaChance(t.eva + F.sum('stats', 'eva'));                // mesmo teto do combate (EVA_CAP)
        const foeSec = S.foeDpe * S.foeRate;                                    // dano por segundo que ele consegue dar
        const mySec = S.myDpe * S.myRate;
        const noBuff = P.has('noBuffs');
        const predict = this.L.predict || 0;
        const threatSoon = clamp((S.foeThreat || 0) / Math.max(1, c.hp * 0.45), 0, 2);
        const riskBase = clamp((F.energy + S.foeRate * d) / S.foeMinCost - 0.4, 0.2, 1);   // chance dele atacar a tempo
        const risk = clamp(riskBase + predict * 0.25 * threatSoon, 0.2, 1.2);
        const def = lerp(0.5, 1, Math.min(1, L.defend + predict * 0.2));
        const fresh = (Q, key, dur = d) => this.fresh(Q, key, dur);

        if (!self && this.blocked(ef, F)) return 0;                             // ele é imune: não adianta

        switch (ef.type) {
            case 'heal': {
                const hpR = c.hp / c.maxHp, amt = Math.min(Number(ef.value) || 0, c.maxHp - c.hp);
                let v = amt * (1 + (1 - hpR) * 1.5);
                if (S.foeHit * 2 >= c.hp) v += amt;                              // está no alcance de um golpe: curar vale mais
                return hpR >= L.healBelow ? v * 0.4 : v;
            }
            case 'heal_max':
            case 'heal_target_max':
            case 'heal_scaled': {
                const pct = ef.type === 'heal_scaled' ? Math.max(0, Number(ef.percent) || 0) / 100
                    : Math.max(0, Number(ef.value) || 0) / 100;
                const flat = ef.type === 'heal_scaled' ? Math.max(0, Number(ef.value) || 0) : 0;
                const base = ef.type === 'heal_scaled' ? ef.base : 'target';
                const per = (f) => {
                    const b = base === 'atk' ? c.atk : base === 'self' ? c.maxHp : f.maxHp;
                    return Math.floor(b * pct) + flat;
                };
                const amt = ef.team ? P.team.reduce((a, x) => a + (x.alive ? Math.min(per(x), x.maxHp - x.hp) : 0), 0)
                    : Math.min(per(c), c.maxHp - c.hp);
                const hpR = c.hp / c.maxHp;
                let v = amt * (1 + (1 - hpR) * 1.5);
                if (S.foeHit * 2 >= c.hp) v += amt;
                return hpR >= L.healBelow ? v * 0.4 : v;
            }
            case 'heal_team': {
                const per = Number(ef.value) || 0;
                return P.team.reduce((a, x) => a + (x.alive ? Math.min(per, x.maxHp - x.hp) : 0), 0);
            }
            case 'regen': {                                                      // cura contínua da equipe
                if (noBuff) return 0;
                const per = Number(ef.value) || 0, every = Math.max(1, Number(ef.every) || 2);
                const missing = P.team.reduce((a, x) => a + (x.alive ? x.maxHp - x.hp : 0), 0);
                const total = per * Math.floor(d / every) * P.team.filter(x => x.alive).length;
                return Math.min(total, missing) * fresh(P, 'regen');
            }
            case 'energy': {
                const v = Number(ef.value) || 0;
                if (self) return v > 0 && !noBuff ? Math.min(v, 100 - P.energy) * S.myDpe : 0;
                return v < 0 ? Math.min(F.energy, -v) * S.foeDpe : 0;           // tirar energia dele também vale
            }
            case 'invert_buffs': {
                // Espiral Temporal: troca todos os buffs e debuffs entre os dois lados.
                const ganho = F.mods.filter(m => m.tag === 'buff').length * 3;
                const dano = P.mods.filter(m => m.tag === 'debuff').length * 2;
                const perco = P.mods.filter(m => m.tag === 'buff').length * 3;
                const recebo = F.mods.filter(m => m.tag === 'debuff').length * 2;
                return ganho + dano - perco - recebo;
            }
            case 'swap_energy': {
                // A barra dele entra na nossa (depois do custo); a nossa vai para ele — por isso o desconto.
                return Math.max(0, F.energy * S.myDpe - P.energy * S.foeDpe);
            }
            case 'stat_pct':
            case 'stat': {
                const stat = ef.stat;
                // Buff percentual é avaliado como o ganho FIXO equivalente no atributo base.
                const pct = ef.type === 'stat_pct' ? (Number(ef.value) || 0) / 100 : 0;
                const baseF = self ? c : t;
                const val = pct ? (baseF[stat] || 0) * pct : (Number(ef.value) || 0);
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
                let v = d * foeSec + this.attacksIn(d, s, S) * S.avgDmg * foeEva;     // ele perde energia e não esquiva
                if (F.cast) v += this.dmgOf(F, P, t.skills[F.cast.idx] || { mult: 0 }).exp * L.interrupt;   // trava a carga dele
                if (F.has('counterStance')) v *= 0.3;                                  // em postura ele já não usa skills
                return v * fresh(F, 'stun');
            }
            case 'limbo': {
                // LIMBO (Nidere): o lutador SAIRÁ DO JOGO por d segundos — não ataca, não troca,
                // não regenera energia. Diferente de stun, vale também contra chefe. O motor não manda
                // o último lutador jogável para o limbo, então nesse caso a skill não tem valor.
                if (F.team.filter(x => x.alive && !F.isInLimbo?.(x)).length <= 1) return 0;
                let v = d * foeSec * 1.15;                                             // fora de campo (sem dano e sem regen)
                if (F.cast) v += this.dmgOf(F, P, t.skills[F.cast.idx] || { mult: 0 }).exp * L.interrupt;
                if (F.team.some(x => x.alive && x !== t && !F.isInLimbo?.(x))) v += 5;  // também impede trocar
                return v * fresh(F, 'limbo');
            }
            case 'curse': return F.has('stunned') ? 0 : 0.5 * d * foeSec * fresh(F, 'curse');
            case 'vulnerable': return 0.5 * S.avgDmg * this.attacksIn(d, s, S) * fresh(F, 'vulnerable');   // só vale se der tempo de bater
            case 'weak': {                                                         // -ATK dele: tira `val` de dano de cada ataque
                const val = Math.abs(Number(ef.value ?? 10));
                return val * this.foeAttacksIn(d, S) * fresh(F, 'weak');
            }
            case 'frostbite': {                                                    // -ESQ dele (valor pedido, teto 50% da ESQ base)
                const val = Math.abs(Number(ef.value ?? 10));
                return val * this.foeAttacksIn(d, S) * fresh(F, 'frostbite');
            }
            case 'incuravel': {                                                    // bloqueia cura do alvo
                const heals = (t.skills || []).some(x => x.type === 'heal' || (x.effects || []).some(e => ['heal','heal_max','heal_team','heal_scaled','regen'].includes(e.type)));
                return (heals ? 18 : 6) * fresh(F, 'incuravel');
            }
            case 'blind': {                                                        // metade dos golpes do inimigo erra
                return 0.5 * foeSec * d * fresh(F, 'blind');
            }
            case 'nobuffs': {
                const buffy = t.skills.some(x => x.type === 'buff');
                return (buffy ? 6 : 1) * fresh(F, 'nobuffs');
            }
            case 'noswitch': {
                const bench = F.team.some(x => x.alive && x !== t);
                return (bench ? 5 : 0) * fresh(F, 'noswitch');
            }
            case 'haste': return noBuff ? 0 : d * S.myRate * S.myDpe * fresh(P, 'haste');
            case 'focus': return noBuff ? 0 : 0.8 * S.myRate * S.myDpe * fresh(P, 'focus');
            case 'efficiency': return noBuff ? 0 : 0.7 * d * S.myRate * S.myDpe * fresh(P, 'efficiency');            case 'shield': return noBuff ? 0 : risk * S.foeHit * def * fresh(P, 'shield');
            case 'guard': return noBuff ? 0 : 0.5 * foeSec * d * risk * def * fresh(P, 'guard');
            case 'crit_resist': {                              // crítico rende ~50% de dano extra; cortar 75% disso é o valor real
                const cut = clamp(Number(ef.value ?? 75), 0, 95) / 100;
                return noBuff ? 0 : 0.5 * cut * foeSec * d * risk * def * fresh(P, 'crit_resist');
            }
            case 'counter': return noBuff ? 0 : 0.8 * risk * S.foeHit * def * fresh(P, 'counter');
            case 'bulwark': {
                if (noBuff) return 0;
                const cap = Math.min(Number(ef.maxReduce ?? 60), Number(ef.reducePerHit ?? 8) * Number(ef.maxStacks ?? 5)) / 100;
                const attacks = this.foeAttacksIn(d, S);
                const heal = Math.max(0, Number(ef.healPerHit ?? 3)) * attacks;
                const energy = Math.max(0, Math.min(50, Number(ef.energyPerHit) || 0)) * attacks * 0.03;
                return (0.55 * cap * foeSec * d + heal + energy) * risk * def * fresh(P, 'bulwark');
            }
            case 'protector': {
                if (noBuff) return 0;
                const share = clamp(Number(ef.share ?? 0.5), 0, 1), red = clamp(Number(ef.reduce ?? 0.3), 0, 1);
                return 0.55 * foeSec * d * share * (1 - red * 0.6) * def * fresh(P, 'protector');
            }
            case 'protector_inverse': {
                if (noBuff) return 0;
                const share = clamp(Number(ef.share ?? 1), 0, 1);
                return 0.75 * foeSec * d * share * def * fresh(P, 'protector_inverse');
            }
            case 'intangible': return noBuff ? 0 : 0.7 * (risk * S.foeHit + foeSec * d) * def * fresh(P, 'intangible');
            case 'dispel': {
                // Dispel em área (Investida da Luz) vale pelos buffs de cada inimigo vivo,
                // não só pelos do lutador da frente.
                const owners = ef.aoe
                    ? F.team.map((f, i) => ({ f, i })).filter(({ f }) => f.alive && !F.isInLimbo?.(f))
                    : [{ f: F.fighter, i: F.active }];
                const buffs = F.mods.filter(m => m.tag === 'buff'
                    && (!ef.aoe || m.owner == null || owners.some(o => o.i === m.owner)));
                if (!buffs.length) return 0;
                const impact = buffs.reduce((a, m) => {
                    const k = m.key || '';
                    if (['shield','guard','intangible','protector','protector_inverse','bulwark','counter','crit_resist'].includes(k)) return a + 2.2;
                    if (['haste','focus','efficiency','regen'].includes(k)) return a + 1.4;
                    return a + 1;
                }, 0);
                const smart = 1 + (this.L.smartDispel || 0) * 0.8;
                const threat = 1 + (this.L.predict || 0) * Math.min(1.5, (S.foeThreat || 0) / Math.max(1, S.avgDmg * 2));
                return impact * S.avgDmg * 0.55 * smart * threat;
            }
            case 'cleanse': return (P.mods.filter(m => m.tag === 'debuff').length + P.team.filter(x => x.toxic).length) * S.avgDmg * 0.8;
            case 'freeze_half': return Math.min(F.energy, Math.max(0, Number(ef.value ?? 50))) * S.foeDpe;
            case 'freeze_total': return F.energy * S.foeDpe;
            case 'toxic': {                                                        // dano por segundo; renovar só vale pela parte nova
                const dot = typeof ef.value === 'number' ? Math.max(1, ef.value) : Math.max(1, 0.2 * S.avgDmg);
                const fr = t.toxic ? clamp((d - t.toxic.ticks) / d, 0, 1) : 1;
                return Math.min(dot * d, t.hp * 0.6) * fr;
            }
            case 'shock': {
                const every = Math.max(1, Number(ef.every) || 2), ticks = Math.floor(d / every);
                const dmg = ef.damage ?? 1, lock = ef.lock ?? 1;
                return (ticks * dmg + ticks * lock * S.foeRate * S.foeDpe) * fresh(F, 'shock');
            }
            case 'summon': {                                                       // boneco: dano de cada ataque dele × quantos vai dar
                const per = Math.max(1, Math.floor(P.stat('atk') * (ef.atkPercent ?? 50) / 100) + (Number(ef.value) || 0));
                const cap = Number(ef.attacks) > 0 ? Number(ef.attacks) : Infinity;
                const alive = this.freshTag(P, 'summon', d);
                const smarts = this.L.smartSummon || 0;
                const predict = this.L.predict || 0;
                const threatSoon = clamp((S.foeThreat || 0) / Math.max(1, c.hp * 0.5), 0, 2);
                if (ef.mode === 'volley') {                                     // drone: dispara sozinho
                    const shots = Math.min(cap, Math.max(1, Math.floor(d / (Number(ef.every) || 3))));
                    return per * shots * alive * (1 + smarts * 0.3);
                }
                if (ef.mode === 'buff') {                                       // buff enquanto vive
                    const atk = Number(ef.buff?.stats?.atk) || 0;
                    const regen = Number(ef.buff?.mult?.regen) || 1;
                    return (atk * 2 + (regen - 1) * 4 + 4) * alive * (1 + smarts * 0.4);
                }
                if (ef.mode === 'shared') return (Number(ef.hp) || 30) * (ef.redirect ?? 0.2) * alive * (1 + predict * 0.5 * threatSoon + smarts * 0.3);
                const strikes = ef.mode === 'retaliate' ? this.foeAttacksIn(d, S) : (S.myRate * d) / Math.max(10, S.avgCost);
                return per * Math.min(cap, Math.max(0.5, strikes)) * alive * (1 + smarts * 0.2);
            }
            case 'invoke': {                                                       // aliado à parte: estima o dano por ação
                const alive = this.freshTag(P, 'invoke', d);
                const per = Math.max(1, Math.floor(P.stat('atk') * (Number(ef.atkPercent ?? 60) / 100)));
                const crit = ef.criteria && typeof ef.criteria === 'object' ? ef.criteria : ef;
                const has = (k) => (ef[k] !== undefined ? !!ef[k] : !!crit[k]);
                const assist = has('assist') ? (S.myRate * d) / Math.max(10, S.avgCost) : 0;
                const retal = has('retaliate') ? this.foeAttacksIn(d, S) : 0;
                const every = Math.max(1, Number(ef.every) || 4);
                const ticks = d / every;
                const auto = has('autonomous') ? ticks : 0;
                const support = has('support') ? ticks * (c.hp / c.maxHp < 0.75 ? 2.5 : 0.8) : 0;
                const acts = clamp(Math.max(0.5, assist + retal + auto), 0.5, d);
                return (per * acts + support) * alive * (1 + (this.L.smartSummon || 0) * 0.25);
            }
            case 'drain': case 'lifesteal': return (c.hp < c.maxHp ? 0.35 : 0.1) * S.avgDmg;
            case 'damage': {
                if (!self) return 6;
                const hit = Math.max(ef.min ?? 1, Math.floor(P.stat('atk') * (ef.atkPercent || 0) / 100) + (Number(ef.value) || 0));
                return -hit * (ef.aoe ? P.team.filter(x => x.alive).length : 1);   // é um custo: vale negativo
            }
            default: return 6;
        }
    }

    // ================= SKILL INÚTIL AGORA? (usado pela jogada "distraída") =================
    // Skill de efeito em que TODOS os efeitos seriam desperdício: debuff que já está ativo, alvo imune, cura com vida cheia...
    futile(s, P, F, c) {
        if (isDamage(s) || s.wild || s.steal) return false;
        const fx = s.effects || [];
        return fx.length > 0 && fx.every(ef => this.effectFutile(ef, P, F, c));
    }

    effectFutile(ef, P, F, c) {
        const self = ef.target === 'self';
        if (!self && this.blocked(ef, F)) return true;
        if (ef.type === 'curse' && F.has('stunned')) return true;
        if (ef.type === 'noswitch') return !F.team.some(x => x.alive && x !== F.fighter);
        if (BUFF_FX.has(ef.type) && self && P.has('noBuffs')) return true;
        if (KEYED.has(ef.type)) {
            const q = self ? P : F, key = ef.type === 'summon' ? 'summon' : ef.type;
            const tagged = ef.type === 'summon' || ef.type === 'invoke';
            const fallback = ef.type === 'invoke' ? 20 : 5;
            const fresh = tagged ? this.freshTag(q, ef.type, Number(ef.duration) || DEF_DUR[ef.type] || fallback)
                : this.fresh(q, key, Number(ef.duration) || DEF_DUR[ef.type] || 5);
            return fresh < 0.3;
        }
        switch (ef.type) {
            case 'heal':
            case 'heal_max': return c.hp >= c.maxHp;
            case 'heal_team': return P.team.every(x => !x.alive || x.hp >= x.maxHp);
            case 'heal_scaled':
            case 'heal_target_max': return ef.team
                ? P.team.every(x => !x.alive || x.hp >= x.maxHp)
                : c.hp >= c.maxHp;
            case 'cleanse': return !P.mods.some(m => m.tag === 'debuff') && !P.team.some(x => x.toxic);
            case 'dispel': return !F.mods.some(m => m.tag === 'buff');
            case 'energy': return !self && Number(ef.value) < 0 ? F.energy < 5 : false;
            case 'limbo': return F.team.filter(x => x.alive && !F.isInLimbo?.(x)).length <= 1
                || this.fresh(F, 'limbo', Number(ef.duration) || DEF_DUR.limbo) < 0.3;
            default: return false;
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
            if (i === P.active || !t.alive || P.isInLimbo?.(t)) return;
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