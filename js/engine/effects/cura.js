// js/engine/effects/cura.js — cura, energia, controle, empurrão, trava de energia.
import { defineEffect } from './registry.js';
import { ms, give, frac, grant, scaleDuration, dur } from './helpers.js';
import { isBossFighter } from '../../core/balance.js';

// ================= CURA / ENERGIA =================
defineEffect('heal', { target: 'self', apply({ b, dst, ef }) {
    const f = dst.fighter;
    if (!f.alive) return;
    b.heal(dst, f, Math.floor(f.atk * (ef.atkPercent || 0) / 100) + (Number(ef.value) || 0));
} });

// "heal_max": a cura é uma fração da VIDA MÁXIMA DE QUEM USOU a skill (não do alvo). Usado pelo despertar.
defineEffect('heal_max', { target: 'self', apply({ b, src, dst, ef }) {
    const healer = src.fighter;
    const f = dst.fighter;
    if (!f.alive) return;
    b.heal(dst, f, Math.max(1, Math.floor(healer.maxHp * (Number(ef.value) || 25) / 100)), 'desperta');
} });

// "heal_target_max": o inverso — cada cura é uma fração da VIDA MÁXIMA DE QUEM RECEBE.
// `team: true` aplica a cada aliado vivo (cada um usando a própria máxima), igual a heal_team.
defineEffect('heal_target_max', { target: 'self', apply({ b, dst, ef }) {
    const pct = Math.max(0, Number(ef.value) || 0);
    if (!pct) return;
    const targets = ef.team ? dst.team.filter(f => f.alive) : [dst.fighter];
    for (const f of targets) {
        if (!f?.alive) continue;
        b.heal(dst, f, Math.max(1, Math.floor(f.maxHp * pct / 100)), 'cura máxima');
    }
} });

// Cartão único do Criador: escolhe a BASE da cura em vez de espalhar a regra em 3 efeitos.
//   base 'atk'    -> ATK de quem usa (respeita buffs percentuais de ATK)
//   base 'self'   -> vida máxima de quem usa
//   base 'target' -> vida máxima de quem recebe
// `value` é um HP fixo extra. `team: true` aplica a cada aliado vivo (cada um com a própria base).
defineEffect('heal_scaled', { target: 'self', apply({ b, src, dst, ef }) {
    const pct = Math.max(0, Number(ef.percent) || 0);
    const flat = Math.max(0, Number(ef.value) || 0);
    if (!pct && !flat) return;
    const base = ['atk', 'self', 'target'].includes(ef.base) ? ef.base : 'atk';
    const targets = ef.team ? dst.team.filter(f => f.alive) : [dst.fighter];
    for (const f of targets) {
        if (!f?.alive) continue;
        const baseValue = base === 'atk' ? src.fighter.atk * src.mult('atk')
            : base === 'self' ? src.fighter.maxHp
            : f.maxHp;
        const amount = Math.floor(baseValue * pct / 100) + flat;
        if (amount > 0) b.heal(dst, f, amount, 'cura escalada');
    }
} });

defineEffect('heal_team', { target: 'self', apply({ b, dst, ef }) {
    dst.team.forEach(f => { if (f.alive) b.heal(dst, f, Number(ef.value) || 0); });
} });

// Cura contínua: a cada `every` s (padrão 2) cura `value` HP de CADA aliado vivo, durante `duration` s (padrão 10).
// Continua mesmo se o lutador da frente cair (persist). É um buff: dispel remove e noBuffs bloqueia.
// Cada fonte vira seu próprio modificador (chave única): duas regenerações CURAM JUNTAS, não só a mais forte.
let regenSeq = 0;
defineEffect('regen', { target: 'self', apply({ b, dst, ef }) {
    const v = Math.max(0, Number(ef.value) || 0), every = Math.max(1, Number(ef.every) || 2) * 1000;
    if (!v) return;
    let acc = 0;
    grant(b, dst, { key: `regen:${++regenSeq}`, durationMs: ms(ef, 10), tag: 'buff', persist: true,
        onTick(dt, m, owner, battle) {
            acc += dt;
            while (acc >= every && !battle.winner) {
                acc -= every;
                owner.team.forEach(f => { if (f.alive) battle.heal(owner, f, v, 'regeneração'); });
            }
        } });
} });

defineEffect('energy', { target: 'self', apply({ b, dst, ef }) {
    const v = Number(ef.value) || 0;
    if (v > 0 && dst.has('noBuffs')) return b.emit('buffBlocked', { side: dst.side, name: dst.fighter.name });
    dst.gain(v);
} });

defineEffect('freeze_half',  { target: 'enemy', apply({ b, dst, ef }) {
    const amount = Math.max(0, Number(ef.value ?? 50));   // padrão continua 50; fichas podem configurar
    dst.energy = Math.max(0, dst.energy - amount);
    b.emit('freeze', { side: dst.side, name: dst.fighter.name, amount });
} });
defineEffect('freeze_total', { target: 'enemy', apply({ b, dst }) { dst.energy = 0; b.emit('freeze', { side: dst.side, name: dst.fighter.name, amount: 100 }); } });

// Roubo de energia (chefes): tira da barra do alvo e passa para quem usou.
// O que já foi gasto não volta; o ladrão só ganha o que realmente existia na barra.
defineEffect('steal_energy', { target: 'enemy', apply({ b, src, dst, ef }) {
    const want = Math.max(0, Math.floor(Number(ef.value ?? 30)));
    const got = Math.floor(Math.min(want, Math.max(0, dst.energy)));
    dst.energy -= got;
    if (src) src.gain(got);
    b.emit('steal', { side: dst.side, name: dst.fighter.name, amount: got, to: src?.fighter?.name });
} });

// Troca de barras (Espiral Temporal do Cthulhu): ele fica com a energia que o inimigo tinha e o
// inimigo com a dele — esta última já com o custo da habilidade descontado pelo Battle.
defineEffect('swap_energy', { target: 'enemy', apply({ b, src, dst }) {
    if (!src || !dst || src === dst) return;
    const theirs = Math.max(0, Math.min(100, Math.floor(dst.energy)));
    const mine = Math.max(0, Math.min(100, Math.floor(src.energy)));
    dst.energy = mine;
    src.energy = theirs;
    b.emit('energySwap', { by: src.fighter.name, side: dst.side, name: dst.fighter.name, mine, theirs });
} });

// CONTROLE MENTAL: o alvo passa a servir o seu próprio time ao contrário — toda a ofensiva dele é aplicada na equipe
// DELE (golpes, área e efeitos hostis), e só pode lançar habilidades de custo ≤ ao custo da skill que aplicou o charme.
// Buffs/curas/escudos dele funcionam normalmente. Chefes são imunes. (Skill de Controle exige custo ≥ 40E no criador.)
//
// Regras do contrato:
//  1) JANELA DE 2s: logo após a aplicação o charme fica ARMADO por ~2s — o inimigo pode agir/limpar normalmente;
//     passado esse tempo o controle tranca pelo resto da duração.
//  2) O CONTROLEADOR (quem aplicou) paga: a barra dele regenera metade e ele NÃO USA HABILIDADES enquanto durar
//     (calculado dinamicamente a partir deste mod — não precisa de cópia; se o charme cair, o controle some junto).
//  3) Se o controlador trocar de lutador, este controle é rasgado (libera o inimigo).
//  4) É debuff — cleanse/artefatos de limpeza removem o controle à vontade.
defineEffect('controle', { target: 'enemy', minCost: 40, apply({ b, src, dst, ef, skill, aux }) {
    const f = dst.fighter;
    if (!f?.alive) return;
    if (isBossFighter(f)) return;      // chefes imunes
    // Time com chefe/minichefe: o charme vale só para quem foi alvo (marca pessoal), nunca para o chefe.
    const bossInTeam = dst.team.some(x => x?.alive && isBossFighter(x));
    const maxCost = Math.max(40, Number(ef.maxCost) || Number(skill?.cost) || 40);
    const duration = aux ? Number(aux.def?.durationMs) || 10_000 : ms(ef, 10);   // artefato: o controle dura o artefato
    const pendingMs = Math.max(0, Number(ef.pending) || 2) * 1000;
    const paid = !aux;                                      // o artefato não paga o contrato caro do controle de skill
    const m = give(dst, { key: 'controle', durationMs: duration, tag: 'debuff', flags: ['charmed', 'controlePending'], replace: true, team: !bossInTeam,
        data: { maxCost, controller: src.side, pending: pendingMs > 0, pendingMs, elapsed: 0, paid, auxId: aux?.id || null },
        onTick(dt2, mod) {
            if (!mod.data.pending) return;
            mod.data.elapsed = (mod.data.elapsed || 0) + dt2;
            if (mod.data.elapsed >= mod.data.pendingMs) {
                mod.data.pending = false;
                if (mod.flags instanceof Set) mod.flags.delete('controlePending');
                else if (Array.isArray(mod.flags)) mod.flags = mod.flags.filter(x => x !== 'controlePending');
                b.emit('controleLock', { side: dst.side, name: f.name });
            }
        } });
    aux?.track?.(m);
    b.emit('controle', { side: dst.side, name: f.name, maxCost, duration: duration / 1000, pending: pendingMs / 1000, paid });
} });

// Empurrão: força o inimigo da frente a sair de campo; o PRÓXIMO VIVO da equipe dele assume.
// A vítima fica com a TROCA TRAVADA por `swapLock` segundos (padrão 4s) — não vai e volta no ato.
// Não funciona em chefes (não têm reserva para entrar) nem em times sem ninguém vivo para render.
defineEffect('repel', { target: 'enemy', apply({ b, src, dst, ef }) {
    const f = dst.fighter;
    if (!f?.alive) return;
    if (isBossFighter(f)) return;             // chefe: sem reserva — o efeito simplesmente não faz nada
    const P = b.player(dst.side);
    if (!P) return;
    const next = (() => { for (let i = 1; i < P.team.length; i++) { const j = (P.active + i) % P.team.length; if (P.team[j].alive) return j; } return -1; })();
    if (next === -1) return;                                       // só tem ele vivo: ninguém para entrar no lugar
    P.active = next;
    b.syncMechanics?.(P);                                        // o que saiu leva as mecânicas embora; o que entrou instala as dele
    b.emit('switch', { side: P.side, name: P.fighter.name, forced: true });
    const lock = Math.max(1, Number(ef.swapLock) || 4);
    give(P, { key: 'noswitch', durationMs: lock * 1000, tag: 'debuff', flags: ['noSwitch'], replace: true });
    b.emit('repel', { side: dst.side, name: f.name, by: src?.fighter?.name || null, swapLock: lock });
} });

// Trava de energia: a barra NÃO regenera durante a duração (o que já está nela continua lá).
// É a "barra travada" do Cthulhu: nem skill, nem regeneração — só esperar o tempo passar.
// Como todo debuff comum, vale para o TIME INTEIRO (`team:true` em helpers.js).
defineEffect('energylock', { target: 'enemy', apply({ dst, ef }) {
    give(dst, { key: 'energyLock', durationMs: ms(ef, 3), tag: 'debuff', flags: ['energyLock'] });
} });
