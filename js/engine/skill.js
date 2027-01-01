// js/engine/skill.js — resolução de uma skill, em etapas pequenas.
//   resolveSkill -> (cura / só efeitos) | (cargas -> strike por golpe -> ganchos -> mortes -> recuo -> efeitos -> bonecos)
//   strike: esquiva -> monta o golpe -> b.deliver (interrupção, defesas dos modificadores, dano)
import { typeMult, typesOf } from './types.js';
import { runEffects } from './effects.js';
import { evaChance, critChance, hpBonusFactor } from '../core/balance.js';

const CRIT_MULT = 1.5;   // o balance.js tem CRIT_DMG = 2.0, mas o combate antigo sempre usou 1.5. Troque aqui se quiser.

export function resolveSkill(b, side, skill) {
    const A = b.player(side), D = b.foe(side);
    const effects = skill.effects || [];
    // CONTROLE MENTAL: o charme vira a ofensiva contra o próprio time — golpe único acerta o próprio charmeado;
    // área acerta a equipe dele inteira (como se fossem inimigos). Só vale quando o controle TRAVOU (após a janela de 2s).
    const charmed = !!A.activeControle();
    const hostile = charmed ? A : D;                     // o "lado alvo" dos golpes e efeitos hostis

    // ---- cura e skills sem dano (buff/debuff/boneco): só efeitos ----
    if (skill.type === 'heal' || !(skill.mult > 0)) {
        if (skill.type === 'heal' && skill.mult > 0) {
    const targetFighter = charmed ? D.fighter : A.fighter;
    b.heal(A, targetFighter, Math.floor(A.fighter.atk * A.mult('atk') * skill.mult) * (skill.hits || 1));
}
        runEffects(b, A, D, effects, { skill });
        return;
    }

    // ---- skills que precisam de várias cargas antes de disparar ----
    // As cargas ficam GUARDADAS na própria skill do lutador: não zeram ao usar outra skill nem ao trocar de lutador.
    if (skill.chargeRequired) {
        skill.charges = (skill.charges || 0) + 1;
        if (skill.charges < skill.chargeRequired) {
            b.emit('charging', { side, name: A.fighter.name, n: skill.charges, of: skill.chargeRequired });
            return;
        }
        skill.charges = 0;
        b.emit('fullCharge', { side, name: A.fighter.name });
    }

    // ---- dano ----
    const ctx = { skill, attacker: A, defender: hostile, dealt: 0, firstDealt: 0, crit: false, crits: 0, recoil: 0, backlashList: [], batch: {},
        backlash(amount, source) { if (amount > 0) this.backlashList.push({ amount, source }); } };
    const attackerFront = A.fighter, front = hostile.fighter;
    const targets = charmed ? (skill.aoe ? A.team.filter(f => f.alive && !A.isInLimbo?.(f)) : [A.fighter])
        : (skill.aoe ? D.team.filter(f => f.alive && !D.isInLimbo?.(f)) : [front]);
    const lifesteal = effects.find(e => e.type === 'lifesteal');
    const toxics = effects.filter(e => e.type === 'toxic');               // todos os venenos entram; os despertares somam o dano por segundo

    for (const t of targets) {
        const hits = [];
        for (let h = 0; h < (skill.hits || 1) && t.alive; h++) {
            const hit = strike(b, ctx, t, targets.length);
            if (!hit) continue;
            hits.push(hit);
            if (b.winner) return;                                    // reflexão pode derrubar quem atacou
            if (lifesteal && hit.dealt > 0 && !hit.countered && A.fighter.alive) {
                let v = Math.floor(hit.dealt * (lifesteal.percent ?? lifesteal.value ?? 0) / 100);
                if (lifesteal.floor1) v = Math.max(1, v);
                if (v > 0) b.heal(A, A.fighter, v, 'dreno');
            }
        }
        const total = hits.reduce((a, h) => a + h.dealt, 0);
        if (toxics.length && total > 0 && !hits.some(h => h.countered)) {
            // por padrão 20% do dano causado no alvo; "value" numérico força um valor fixo. Todos os venenos são aplicados (somam).
            for (const ef of toxics) {
                const dot = typeof ef.value === 'number' ? Math.max(1, ef.value) : Math.max(1, Math.floor(total * 0.2));
                b.interrupt(hostile, 'efeito inimigo');
                b.infect(hostile, t, dot, ef.duration || 5);
            }
        }
    }

    if (charmed) b.checkDeaths(A);                                     // o charmeado pode derrubar o próprio time — a vitória é decidida aqui
    if (!attackerFront.alive) { b.checkDeaths(A); return; }              // reflexão derrubou quem atacou
    if (ctx.dealt > 0) {
        for (const m of [...A.mods]) m.onAttack?.(ctx, m, A, b);      // roubo de vida do auxiliar
        for (const m of [...D.mods]) m.onAttacked?.(ctx, m, D, b);    // eventos/reflexo/contra-ataque do auxiliar
    }
    if (!A.isInvocation) b.rollDrops(side, ctx.crits, !!skill.bruto);   // bruto não gera caixa: nem por crítico, nem pela chance normal

    b.checkDeaths(D);
    if (b.winner) return;

    // ---- o que volta para quem atacou (recuo, contra-ataque, reflexos) ----
    if (ctx.recoil > 0) ctx.backlash(ctx.recoil, 'recuo');
    if (ctx.backlashList.length) {
        for (const x of ctx.backlashList) {
            if (A.fighter === attackerFront && attackerFront.alive) b.damageFighter(A, attackerFront, x.amount, { source: x.source, selfDamage: true });
        }
        b.checkDeaths(A);
        if (b.winner) return;
    }

    // Em área a equipe inteira era o alvo; o "skipFoe" só faz sentido no alvo único,
    // para não redirecionar efeitos ao lutador que entrou no lugar do que caiu.
    runEffects(b, A, D, effects, { skipDamageMods: true, skipFoe: charmed ? false : (!skill.aoe && D.fighter !== front), skill });
    if (b.winner) return;

    if (charmed) b.checkDeaths(A);                                     // efeitos hostis do charme derrubaram o próprio time?
    for (const m of [...A.mods]) m.afterSkill?.(ctx, m, A, b);        // bonecos
    for (const m of [...D.mods]) m.afterSkill?.(ctx, m, D, b);
}

function strike(b, ctx, target, nTargets) {
    const { skill, attacker: A, defender: D } = ctx;

    // GOLPE BRUTO: opção por habilidade. Não rola crítico, não gera caixa e acrescenta
    // uma fração do ATK ao dano. Se o alvo esquivar, só essa parte ainda encosta.
    const bruto = skill.bruto === true;
    const brutoPct = bruto ? Math.max(0, Math.min(1, Number(skill.brutoAtk) || 0)) : 0;
    const atk = A.fighter.atk * A.mult('atk');
    const brutoAtk = brutoPct > 0 ? atk * brutoPct : 0;
    // Escalonamento por atributo: % da VIDA MÁXIMA e da ESQUIVA soma ao núcleo de ATK.
    // Teto de 20% de cada (antes era 10%) para abrir builds de tanque/esquiva sem virar multiplicador solto.
    const hpScale = Math.max(0, Math.min(0.2, Number(skill.hpScale) || 0));
    const evaScale = Math.max(0, Math.min(0.2, Number(skill.evaScale) || 0));
    const evasion = (A.stat('eva') || 0) * A.mult('eva');

    // Predador: a habilidade roubada/copiada calcula a vantagem de tipo com o papel/tipos do dono original.
    const atkTypes = skill.castRole ? [skill.castRole, ...(skill.castTypes || [])] : typesOf(A.fighter);
    const tm = typeMult(atkTypes, typesOf(target));

    // 1) esquiva (atordoado não esquiva; acerto garantido ignora). A chance tem teto (EVA_CAP): nunca é 100%.
    // Cegueira no atacante reduz o acerto em 50%: metade dos golpes erra (multiplica a chance de acerto por 0,5).
    const sureHit = skill.unavoidable || A.has('sureHit');
    const baseEva = (sureHit || D.has('stunned')) ? 0
        : evaChance((target.eva + D.sum('stats', 'eva')) * D.mult('eva'));
    const eva = (A.has('blind') && !sureHit) ? 1 - (1 - baseEva) * 0.5 : baseEva;
    if (b.rng.chance(eva)) {
        b.emit('dodge', { side: D.side, name: target.name });
        if (!brutoAtk) return null;
        // O bruto não liga para acertar o "ponto fraco": a massa do golpe ainda alcança o alvo.
        const grazeRaw = brutoAtk * A.mult('dealt') * tm * D.mult('taken') * (nTargets > 1 ? 0.5 : 1);
        const graze = { amount: Math.max(1, Math.floor(grazeRaw)), crit: false, graze: true,
            attacker: A, defender: D, target, skill, ctx, batch: ctx.batch, typeMult: tm };
        b.deliver(graze);
        if (graze.dealt > 0) {
            ctx.dealt += graze.dealt;
            if (!ctx.firstDealt && !graze.countered) ctx.firstDealt = graze.dealt;
            if (skill.recoil) ctx.recoil += Math.floor(graze.dealt * skill.recoil / 100);
        }
        b.emit('graze', { side: D.side, name: target.name, amount: graze.dealt || 0 });
        return graze;
    }

    // 2) dano. A chance de crítico também tem teto (CRIT_CAP), contando bônus da skill, buffs e multiplicadores.
    // Bruto pula a rolagem: nunca crita e, por isso, nunca entra no ctx.crits que gera caixas.
    const crit = bruto ? false : b.rng.chance(critChance((A.stat('crit') + (skill.critBonus || 0)) * (skill.critMult || 1) * A.mult('crit')));
    const hits = skill.hits || 1;
    // Base da habilidade = ATK × mult + % da SUA vida máxima + % da SUA esquiva + bônus explícitos.
    // As escalas entram antes de tipo/crítico/buffs, então vantagem de tipo e crítico valem para elas.
    // Em skill de vários golpes, cada golpe vê a vida do momento (juízo: alvo; vingança: você).
    // DANO POR VIDA ENVOLVENDO CHEFE: 30% de eficiência. No PvE o finalizador já era limitado
    // quando o alvo era chefe; agora o mesmo vale quando o CHEFE ATACA — Juízo, Vingança e a
    // escala de vida máxima dele são reduzidas, já que a barra de um chefe é muito maior.
    const hpFactor = hpBonusFactor(A.fighter, target);
    const base = atk * skill.mult + A.fighter.maxHp * hpScale * hpFactor + evasion * evaScale
        + brutoAtk
        + (skill.missingHp > 0 ? Math.max(0, target.maxHp - target.hp) * skill.missingHp * hpFactor : 0)
        + (skill.vengeance > 0 ? Math.max(0, A.fighter.maxHp - A.fighter.hp) * skill.vengeance * hpFactor : 0);
    const raw = base * A.mult('dealt') * tm * D.mult('taken')
        * (nTargets > 1 ? 0.5 : 1) * (crit ? (b.arena?.critMult ?? CRIT_MULT) : 1)
        + A.sum('stats', 'atk') / hits;                       // buff/nerf de ataque dividido entre os golpes
    const hit = { amount: Math.max(1, Math.floor(raw)), crit, graze: false, blocked: false, attacker: A, defender: D, target, skill, ctx, batch: ctx.batch, typeMult: tm };
    if (crit) { ctx.crit = true; ctx.crits++; }

    // 3) entrega (interrupção, defesas dos modificadores do alvo, aplicação)
    b.deliver(hit);
    if (hit.dealt > 0) {
        ctx.dealt += hit.dealt;
        if (!ctx.firstDealt && !hit.countered) ctx.firstDealt = hit.dealt;
        if (skill.recoil) ctx.recoil += Math.floor(hit.dealt * skill.recoil / 100);
    }
    return hit;
}