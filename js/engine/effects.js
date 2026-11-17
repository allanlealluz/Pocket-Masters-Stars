// js/engine/effects.js — REGISTRO DE EFEITOS. Uma mecânica nova = uma entrada aqui (e nada mais).
// Skills, caixas e auxiliares usam o mesmo registro.
import { Modifier } from './modifiers.js';
import { enterForm, leaveForm } from './form.js';

export const EFFECTS = {};
export const defineEffect = (type, def) => { EFFECTS[type] = def; };

const ms = (ef, fallbackSec = 5) => (ef.duration || fallbackSec) * 1000;
const give = (dst, o) => dst.addMod(new Modifier(o));
const frac = (v, fb) => { const n = Number(v); return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : fb; };
// buff barrado por "noBuffs" -> avisa a UI
const grant = (b, dst, o) => {
    const ok = give(dst, o);
    if (!ok) b.emit('buffBlocked', { side: dst.side, name: dst.fighter.name });
    return ok;
};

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

defineEffect('heal_team', { target: 'self', apply({ b, dst, ef }) {
    dst.team.forEach(f => { if (f.alive) b.heal(dst, f, Number(ef.value) || 0); });
} });

// Cura contínua: a cada `every` s (padrão 2) cura `value` HP de CADA aliado vivo, durante `duration` s (padrão 10).
// Continua mesmo se o lutador da frente cair (persist). É um buff: dispel remove e noBuffs bloqueia.
defineEffect('regen', { target: 'self', apply({ b, dst, ef }) {
    const v = Math.max(0, Number(ef.value) || 0), every = Math.max(1, Number(ef.every) || 2) * 1000;
    if (!v) return;
    let acc = 0;
    grant(b, dst, { key: 'regen', durationMs: ms(ef, 10), tag: 'buff', persist: true, replace: true,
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

defineEffect('freeze_half',  { target: 'enemy', apply({ b, dst }) { dst.energy = Math.max(0, dst.energy - 50); b.emit('freeze', { side: dst.side, name: dst.fighter.name, amount: 50 }); } });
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
    if (f.boss === true || f.tier === 'boss') return;      // chefes imunes
    const maxCost = Math.max(40, Number(ef.maxCost) || Number(skill?.cost) || 40);
    const duration = aux ? Number(aux.def?.durationMs) || 10_000 : ms(ef, 10);   // artefato: o controle dura o artefato
    const pendingMs = Math.max(0, Number(ef.pending) || 2) * 1000;
    const paid = !aux;                                      // o artefato não paga o contrato caro do controle de skill
    const m = give(dst, { key: 'controle', durationMs: duration, tag: 'debuff', flags: ['charmed', 'controlePending'], replace: true, team: true,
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
    if (f.boss === true || f.tier === 'boss') return;             // chefe: sem reserva — o efeito simplesmente não faz nada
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
defineEffect('energylock', { target: 'enemy', apply({ dst, ef }) {
    give(dst, { key: 'energyLock', durationMs: ms(ef, 3), tag: 'debuff', flags: ['energyLock'] });
} });

// ================= ATRIBUTOS E STATUS =================
defineEffect('stat', { target: 'self', apply({ b, dst, ef }) {
    const v = Number(ef.value) || 0;
    if (!v) return;
    grant(b, dst, { durationMs: ms(ef), tag: v > 0 ? 'buff' : 'debuff', stats: { [ef.stat]: v } });
} });

defineEffect('weak', { target: 'enemy', apply({ dst, ef }) {                    // -ATK fixo
    give(dst, { key: 'weak', durationMs: ms(ef, 1), tag: 'debuff', stats: { atk: -Math.abs(Number(ef.value ?? 10)) } });
} });

defineEffect('stun',       { target: 'enemy', apply({ dst, ef }) { give(dst, { key: 'stun', durationMs: ms(ef, 1), tag: 'debuff', flags: ['stunned'] }); } });
defineEffect('curse',      { target: 'enemy', apply({ dst, ef }) { give(dst, { key: 'curse', durationMs: ms(ef), tag: 'debuff', mult: { regen: 0.5 } }); } });
defineEffect('vulnerable', { target: 'enemy', apply({ dst, ef }) { give(dst, { key: 'vulnerable', durationMs: ms(ef), tag: 'debuff', mult: { taken: 1.5 } }); } });
defineEffect('nobuffs',    { target: 'enemy', apply({ dst, ef }) { give(dst, { key: 'nobuffs', durationMs: ms(ef), tag: 'debuff', flags: ['noBuffs'] }); } });
defineEffect('noswitch',   { target: 'enemy', apply({ dst, ef }) { give(dst, { key: 'noswitch', durationMs: ms(ef), tag: 'debuff', flags: ['noSwitch'] }); } });
// Pressa: a energia do TIME inteiro regenera 2x mais rápido — vale mesmo quando troca o lutador da frente
defineEffect('haste',      { target: 'self',  apply({ b, dst, ef }) { grant(b, dst, { key: 'haste', durationMs: ms(ef), tag: 'buff', team: true, mult: { regen: 2 } }); } });

defineEffect('shield', { target: 'self', apply({ b, dst, ef }) {                // bloqueia o próximo golpe e some
    grant(b, dst, { key: 'shield', durationMs: ms(ef), tag: 'buff', order: -10,
        onIncoming(hit, m, owner) { if (hit.blocked || hit.pierce) return; hit.blocked = true; owner.removeMods(x => x === m); } });
} });

defineEffect('guard', { target: 'self', apply({ b, dst, ef }) {                 // dano pela metade (ou fração em value)
    const keep = (ef.value > 0 && ef.value < 1) ? ef.value : 0.5;
    grant(b, dst, { key: 'guard', durationMs: ms(ef), tag: 'buff', order: 10,
        onIncoming(hit) { hit.amount = Math.max(1, Math.floor(hit.amount * keep)); hit.guarded = true; } });
} });

// Postura de contra-ataque: não usa skills, regen/4, leva 30% do golpe e devolve o resto; cada golpe dá energia (value).
defineEffect('counter', { target: 'self', apply({ b, dst, ef }) {
    const gain = Number(ef.value ?? 10);
    grant(b, dst, { key: 'counter', durationMs: ms(ef, 1), tag: 'buff', flags: ['counterStance'], mult: { regen: 0.25 },
        onIncoming(hit, m, owner, battle) {
            if (hit.direct) return;
            const taken = Math.max(1, Math.floor(hit.amount * 0.3));
            const reflected = hit.amount - taken;
            hit.reflect = (hit.reflect || 0) + reflected;
            hit.amount = taken;
            hit.countered = true;
            battle.emit('countered', { side: owner.side, name: owner.fighter.name, taken, reflected });
            if (gain > 0) owner.gain(gain);
        } });
} });

// Postura de muralha: cada golpe que o lutador (o que usou a skill) recebe acumula 1 carga (até maxStacks).
// Cada carga dá -reducePerHit% de dano recebido (teto maxReduce) e, se dmgPerHit > 0, +dmgPerHit% de dano causado.
// O golpe que gera a carga JÁ recebe a redução; healPerHit cura depois do dano. Vale NA RESERVA: sair de campo não desativa.
// decayEvery > 0: perde 1 carga a cada X segundos sem levar golpe. refreshOnHit: renovar a duração a cada golpe.
defineEffect('bulwark', { target: 'self', apply({ b, dst, ef }) {
    const f = dst.fighter;
    const per = Math.max(0, Number(ef.reducePerHit ?? 8));
    const maxReduce = Math.max(0, Number(ef.maxReduce ?? 60));
    const max = Math.max(1, Number(ef.maxStacks) || 5);
    const heal = Math.max(0, Number(ef.healPerHit ?? 3));
    const dmgPer = Math.max(0, Number(ef.dmgPerHit ?? 0));
    const decayMs = Math.max(0, Number(ef.decayEvery ?? 0)) * 1000;
    const refresh = !!ef.refreshOnHit;
    const data = { stacks: 0, max, per, maxReduce, reduce: 0, dmg: 0, idle: 0 };
    const sync = (m) => {
        data.reduce = Math.min(maxReduce, data.stacks * per);
        data.dmg = data.stacks * dmgPer;
        if (m) m.mult.dealt = 1 + data.dmg / 100;
    };
    grant(b, dst, { key: 'bulwark', durationMs: ms(ef, 8), tag: 'buff', replace: true, data,
        onTick(dt, m, owner, battle) {
            // (sem trava de frente: estando na reserva a muralha continua)
            if (decayMs <= 0 || data.stacks <= 0) return;
            data.idle += dt;
            const before = data.stacks;
            while (data.idle >= decayMs && data.stacks > 0) { data.idle -= decayMs; data.stacks--; }
            if (data.stacks !== before) {
                sync(m);
                battle.emit('bulwark', { side: owner.side, name: f.name, stacks: data.stacks, max, reduce: data.reduce, dmg: data.dmg, decayed: true });
            }
        },
        onIncoming(hit, m, owner, battle) {
            if (hit.target !== f || !f.alive) return;
            const before = data.stacks;
            data.idle = 0;
            if (data.stacks < max) data.stacks++;
            sync(m);
            if (refresh) m.left = m.total;
            if (data.reduce > 0) hit.amount = Math.max(1, Math.floor(hit.amount * (1 - data.reduce / 100)));
            if (heal > 0) (hit.after ||= []).push((h, battle) => { if (f.alive) battle.heal(owner, f, heal, 'muralha'); });
            if (data.stacks !== before)
                battle.emit('bulwark', { side: owner.side, name: f.name, stacks: data.stacks, max, reduce: data.reduce, dmg: data.dmg });
        } });
} });

// Protetor: enquanto durar, uma fração (share) do dano que QUALQUER aliado levar é desviada para quem usou a skill.
// O protetor também recebe `reduce` menos dano (inclusive no pedaço desviado). Vale NA RESERVA: sair de campo não desativa — ele ainda absorve pelo time.
defineEffect('protector', { target: 'self', apply({ b, dst, ef }) {
    const f = dst.fighter;
    const share = frac(ef.share, 0.5);
    const reduce = frac(ef.reduce, 0.3);
    const data = { share, reduce };
    grant(b, dst, { key: 'protector', durationMs: ms(ef, 6), tag: 'buff', replace: true, flags: ['protector'], data,
        onIncoming(hit) {
            if (hit.target !== f || !f.alive || reduce <= 0) return;
            hit.amount = Math.max(1, Math.floor(hit.amount * (1 - reduce)));
        },
        onTeamIncoming(hit, m, owner, battle) {
            if (hit.target === f || !f.alive || share <= 0 || hit.amount <= 0) return;
            const moved = Math.min(hit.amount, Math.floor(hit.amount * share));
            if (moved <= 0) return;
            hit.amount -= moved;
            (hit.redirects ||= []).push({ player: owner, fighter: f, amount: moved, source: '🛡️ protetor' });
            battle.emit('protector', { side: owner.side, name: f.name, from: hit.target.name, amount: moved });
        } });
} });

// Protetor inverso: o oposto. Uma fração (share) do dano que a sua equipe sofreria é desviada para o oponente.
// É um buff de quem usa: o inimigo é quem "leva no lugar". dispel remove; noBuffs bloqueia.
defineEffect('protector_inverse', { target: 'self', apply({ b, dst, ef }) {
    const f = dst.fighter;
    const share = frac(ef.share, 1);
    const data = { share };
    grant(b, dst, { key: 'protector_inverse', durationMs: ms(ef, 5), tag: 'buff', replace: true, flags: ['protectorInverse'], data,
        onTick(dt, m, owner) { if (owner.fighter !== f) m.left = 0; },
        onTeamIncoming(hit, m, owner, battle) {
            if (!f.alive || share <= 0 || hit.amount <= 0) return;
            const foe = battle.foe(owner.side);
            const target = foe.fighter;
            if (!target?.alive) return;
            const moved = Math.min(hit.amount, Math.floor(hit.amount * share));
            if (moved <= 0) return;
            hit.amount -= moved;
            (hit.redirects ||= []).push({ player: foe, fighter: target, amount: moved, source: '🔁 protetor inverso', attacker: foe });
            battle.emit('protectorInverse', { side: owner.side, name: f.name, to: target.name, amount: moved });
        } });
} });

// Intangível: durante a duração não pode ser atingido por golpes nem por efeitos hostis.
// Em troca, a energia regenera mais devagar (regenMult, padrão 0,5 = metade).
// Ainda pode ser removido por "dispel" (é um buff) e não impede custos/dano em si mesmo.
defineEffect('intangible', { target: 'self', apply({ b, dst, ef }) {
    const regen = ef.regenMult === undefined ? 0.5 : Math.max(0, Number(ef.regenMult) || 0);
    grant(b, dst, { key: 'intangible', durationMs: ms(ef, 5), tag: 'buff', flags: ['intangible'],
        mult: { regen } });
} });

defineEffect('dispel', { target: 'enemy', apply({ b, dst }) {
    const n = dst.removeMods(m => m.tag === 'buff');
    b.emit('dispel', { side: dst.side, name: dst.fighter.name, count: n });
} });

const CURE_KEYS = { cursed: 'curse', stunned: 'stun', buffBlock: 'nobuffs', switchBlock: 'noswitch' };
defineEffect('cleanse', { target: 'self', apply({ b, dst, ef }) {
    let n = 0;
    if (Array.isArray(ef.statuses)) {                                           // lista explícita (auxiliares)
        const keys = new Set(ef.statuses.map(s => CURE_KEYS[s] || s));
        n += dst.removeMods(m => m.tag === 'debuff' && keys.has(m.key));
        if (keys.has('toxic')) dst.team.forEach(f => { if (f.toxic) { f.toxic = null; n++; } });
    } else {                                                                    // padrão: tudo que é debuff + veneno
        n += dst.removeMods(m => m.tag === 'debuff');
        dst.team.forEach(f => { if (f.toxic) { f.toxic = null; n++; } });
    }
    b.emit('cleanse', { side: dst.side, name: dst.fighter.name, count: n });
} });

// ================= DANO EM CADEIA =================
// "damageMod": numa skill de DANO esses efeitos são tratados pelo skill.js (veneno por alvo, roubo de vida por golpe).
defineEffect('lifesteal', { target: 'self', damageMod: true, apply() {} });

defineEffect('toxic', { target: 'enemy', damageMod: true,
    prep(e, raw) { e.value = typeof raw.value === 'number' ? raw.value : undefined; },   // sem value = 20% do dano causado
    apply({ b, dst, ef }) { b.infect(dst, dst.fighter, Math.max(1, Number(ef.value) || 1), ef.duration || 5); } });

// Chamas: dano contínuo por pulso, quebra (remove) escudos na aplicação e impede CURA enquanto durar.
defineEffect('flames', { target: 'enemy', apply({ b, src, dst, ef }) {
    if (!dst.fighter.alive) return;
    const every = Math.max(0.5, Number(ef.every) || 1) * 1000;
    const duration = Math.max(1, Number(ef.duration) || 5);
    const dmg = Math.max(0, Number(ef.value) || 0);                       // dano fixo por pulso
    const pct = Math.max(0, Number(ef.atkPercent) || 0);                 // % do ATK do causador por pulso
    const atk = Number(src.stat('atk')) || 0;
    dst.removeMods(m => m.key === 'shield');                              // chamas apagam escudos
    let acc = 0;
    give(dst, { key: 'flames', durationMs: duration * 1000, tag: 'debuff', replace: true, flags: ['noHeal'],
        data: { dmg, pct },
        onTick(dt, m, owner, battle) {
            if (battle.winner) return;
            acc += dt;
            while (acc >= every) {
                acc -= every;
                const f = owner.fighter;
                if (!f?.alive) break;
                const per = Math.max(1, Math.floor(dmg + atk * pct / 100));
                battle.damageFighter(owner, f, per, { source: '🔥 Chamas' });
                battle.checkDeaths(owner);
            }
        } });
    b.emit('flamesStart', { side: dst.side, name: dst.fighter.name, duration });
} });

defineEffect('shock', { target: 'enemy', apply({ b, dst, ef }) {
    const every = (ef.every || 2) * 1000, lock = (ef.lock ?? 1) * 1000, dmg = ef.damage ?? 1;
    let acc = 0;
    give(dst, { key: 'shock', durationMs: (ef.duration || 5) * 1000, tag: 'debuff', flags: ['shocked'],
        onTick(dt, m, owner, battle) {
            acc += dt;
            if (acc < every) return;
            acc -= every;
            const f = owner.fighter;
            if (!f.alive) return;
            battle.damageFighter(owner, f, dmg, { source: '⚡ CHOQUE' });
            owner.addMod(new Modifier({ key: 'energyLock', durationMs: lock, tag: 'debuff', flags: ['energyLock'] }));
            battle.checkDeaths(owner);
        } });
    b.emit('shockStart', { side: dst.side, name: dst.fighter.name, duration: ef.duration || 5 });
} });

// Dano direto. Em inimigo: sem esquiva/crítico, respeita escudo, vulnerável, guarda e "pierce".
// Em si mesmo (target "self"): é CUSTO, não golpe. Ignora escudo/guarda e não interrompe a canalização.
//   aoe: true     = toda a sua equipe     nonlethal: true = nunca passa de (vida - 1)
defineEffect('damage', { target: 'enemy', apply({ b, src, dst, ef }) {
    const raw = Math.floor(src.stat('atk') * (ef.atkPercent || 0) / 100) + (Number(ef.value) || 0);
    if (dst === src) {
        if (b.winner) return;
        const targets = ef.aoe ? dst.team.filter(f => f.alive) : (dst.fighter.alive ? [dst.fighter] : []);
        for (const f of targets) {
            let amount = Math.max(ef.min ?? 1, raw);
            if (ef.nonlethal) amount = Math.min(amount, Math.max(0, f.hp - 1));
            if (amount > 0) b.damageFighter(dst, f, amount, { source: ef.source || '💢 custo' });
        }
        b.checkDeaths(dst);
        return;
    }
    b.direct(src, dst, raw, { source: ef.source, pierce: ef.pierce, aoe: ef.aoe, min: ef.min });
} });
// Dreno: dano direto + cura em % do dano causado. Com "aoe": true acerta toda a equipe inimiga e cura pela SOMA dos danos.
defineEffect('drain', { target: 'enemy', apply({ b, src, dst, ef }) {
    const raw = Math.max(1, Math.floor(src.stat('atk') * (ef.atkPercent || 0) / 100) + (ef.value || 0));
    const dealt = b.direct(src, dst, raw, { source: '🩸 Dreno', aoe: ef.aoe });
    if (dealt > 0 && src.fighter.alive) b.heal(src, src.fighter, Math.max(1, Math.floor(dealt * (ef.percent ?? 50) / 100)), 'dreno');
} });

defineEffect('box', { target: 'self', apply({ b, src, ef }) {
    for (let i = 0; i < Math.max(1, Number(ef.count) || 1); i++) b.spawnDrop(src.side, 'box');
} });

// Clona o lutador (só dados, sem os efeitos de runtime) para usar como forma de transformação total.
function cloneAlt(f) {
    return JSON.parse(JSON.stringify(f, (k, v) => (k === 'form' || k === 'toxic' || k === 'charges' ? undefined : v)));
}
// "escolha": acha o personagem pelo id pedido pela UI, priorizando o lado indicado em { side } (ou qualquer um se não vier).
function resolveTransformChoice(b, src, pick) {
    if (!pick || pick.into == null) return null;
    const fmt = (v) => String(v ?? '');
    const sides = pick.intoSide ? [pick.intoSide] : ['a', 'b'];
    for (const s of sides) {
        const P = b.player(s);
        const found = P.team.find(f => fmt(f.id) === fmt(pick.into));
        if (found) return found;
    }
    return null;
}

// Skills que vêm da própria ficha (formas parciais e transformação total) precisam passar pelo mesmo
// normalize dos efeitos do Fighter. Ficha antiga pode trazer efeito vazio/inválido (ex.: {}) — é lixo,
// então sai da lista; os demais são validados normalmente (tipo desconhecido continua estourando).
const normalizeSkillEntries = (skills) => {
    if (!skills) return skills;
    const one = (s) => (s && typeof s === 'object'
        ? { ...s, effects: (s.effects || []).filter(e => e && typeof e === 'object' && e.type).map(normalize) }
        : undefined);
    if (Array.isArray(skills)) return skills.map(one);
    return Object.fromEntries(Object.entries(skills).map(([slot, s]) => [slot, one(s)]).filter(([, s]) => s));
};

defineEffect('transform', {
    target: 'self',
    prep(ef) {
        if (ef.form?.skills) ef.form = { ...ef.form, skills: normalizeSkillEntries(ef.form.skills) };
        if (ef.intoData?.skills) ef.intoData = { ...ef.intoData, skills: normalizeSkillEntries(ef.intoData.skills) };
    },
    apply({ b, src, ef }) {
    ef = { ...ef };
    const mode = ef.intoMode || 'fixed';               // criadores sem intoMode (ou com into fixo) ficam no padrão
    if (mode === 'front') {
        const foe = b.foe(src.side)?.fighter;
        if (!foe?.alive) return;
        ef.into = foe.id;
        ef.intoData = cloneAlt(foe);
    } else if (mode === 'choice') {
        const pick = b.pendingInto;
        const alt = resolveTransformChoice(b, src, pick);
        if (!alt) return;
        ef.into = alt.id;
        ef.intoData = cloneAlt(alt);
    }
    b.pendingInto = null;
    const tickEveryMs = Math.max(0, Number(ef.tickEveryMs) || 0);
    const tickEffects = Array.isArray(ef.tickEffects) ? ef.tickEffects.slice().map(normalize) : [];
    if (tickEveryMs > 0 && tickEffects.length)
        ef._runTick = (battle, owner) => runEffects(battle, owner, battle.foe(owner.side), tickEffects);
    else ef._runTick = null;
    enterForm(b, src, src.fighter, ef);
} });

defineEffect('revert', { target: 'self', apply({ b, src }) {
    leaveForm(b, src, src.fighter);
} });

// Boneco: assist (ataca junto), retaliate (revida), volley (drones que disparam sozinhos),
// buff (concede buff à equipe enquanto vive) e shared (tem HP e comparte dano nos dois sentidos).
// Cada invocação ganha uma chave própria: vários bonecos convivem ao mesmo tempo.
let summonSeq = 0;
defineEffect('summon', { target: 'self', apply({ b, src, ef }) {
    const mode = ['assist', 'retaliate', 'volley', 'buff', 'shared'].includes(ef.mode) ? ef.mode
        : (ef.mode === 'retaliate' ? 'retaliate' : 'assist');
    const d = {
        name: ef.name || 'Boneco', icon: ef.icon || '🪆', mode,
        atkPercent: ef.atkPercent ?? (ef.value === undefined ? 50 : 0), value: ef.value ?? 0,
        attacksLeft: Number(ef.attacks) > 0 ? Number(ef.attacks) : null,
        hp: Math.max(0, Math.floor(Number(ef.hp) || 0)), maxHp: Math.max(0, Math.floor(Number(ef.hp) || 0)),
        redirect: frac(ef.redirect ?? 0.5, 0.5), share: frac(ef.share ?? 0.5, 0.5),
        every: Math.max(1, Number(ef.every) || 3) * 1000
    };
    const dur = (Number(ef.duration) > 0 ? Number(ef.duration) : 15) * 1000;
    const buffSpec = ef.buff && typeof ef.buff === 'object' ? ef.buff : null;
    let m = null, buffMod = null, acc = 0;
    const seq = ++summonSeq;

    const drop = (P) => {
        if (buffMod) { P.removeMods(x => x === buffMod); buffMod = null; }
        if (m) { P.removeMods(x => x === m); m = null; }
    };
    const grantBuff = (P) => {
        if (!buffSpec) return;
        buffMod = P.addMod(new Modifier({
            ...buffSpec, key: `summonBuff:${seq}`, tag: 'buff', replace: true, durationMs: dur,
            data: { summon: d.name }
        }));
    };
    const breakPuppet = (P, battle) => {
        battle.emit('summonEnd', { side: P.side, name: d.name, icon: d.icon, broken: true });
        drop(P);
    };

    const strike = (P, foe, battle, why) => {
        if (battle.winner || !P.fighter.alive || !foe.fighter.alive) return;
        const raw = Math.max(1, Math.floor(P.stat('atk') * d.atkPercent / 100) + d.value);
        battle.direct(P, foe, raw, { source: `${d.icon} ${d.name} ${why}`, dealt: false });
    };

    m = give(src, {
        key: `summon:${seq}`, durationMs: dur, tag: 'summon', persist: true, replace: true,
        flags: ['summon'], data: d,
        onTick(dt, mod, owner, battle) {
            if (battle.winner || !owner.fighter.alive) return;
            if (buffSpec) grantBuff(owner);                      // enquanto o boneco vive, o buff fica
            if (mode !== 'volley') return;
            acc += dt;
            while (acc >= d.every && !battle.winner) {
                acc -= d.every;
                const foe = battle.foe(owner.side);
                if (!owner.fighter.alive || !foe.fighter.alive) break;
                strike(owner, foe, battle, 'dispara');
                if (d.attacksLeft !== null && --d.attacksLeft <= 0) { breakPuppet(owner, battle); break; }
            }
        },
        // HP compartilhado: o boneco absorve uma parte do golpe e o dano volta para quem ele protege.
        onTeamIncoming(hit, mod, owner, battle) {
            if (mode !== 'shared' || hit.amount <= 0 || d.hp <= 0) return;
            const absorbed = Math.min(d.hp, Math.floor(hit.amount * d.redirect));
            if (absorbed <= 0) return;
            hit.amount -= absorbed;
            d.hp -= absorbed;
            const echo = Math.floor(absorbed * d.share);
            if (echo > 0 && hit.target?.alive) {
                battle.damageFighter(hit.defender, hit.target, echo, { source: `${d.icon} ${d.name} compartilha o dano` });
            }
            if (d.hp <= 0) breakPuppet(owner, battle);
        },
        afterSkill(ctx, mod, P, battle) {
            const triggered = mode === 'assist' ? ctx.attacker === P
                : mode === 'retaliate' ? (ctx.defender === P && ctx.dealt > 0) : false;
            if (!triggered) return;
            strike(P, mode === 'assist' ? ctx.defender : ctx.attacker, battle, mode === 'assist' ? 'ataca junto' : 'revida');
            if (d.attacksLeft !== null && --d.attacksLeft <= 0) {
                battle.emit('summonEnd', { side: P.side, name: d.name, icon: d.icon });
                drop(P);
            }
        },
        onExpire(mod, owner) { if (buffMod) { owner.removeMods(x => x === buffMod); buffMod = null; } }
    });
    if (buffSpec) grantBuff(src);
    b.emit('summon', { side: src.side, name: d.name, icon: d.icon, mode: d.mode, hp: d.hp });
} });

// Renascimento (marca pessoal): quando o lutador marcado cai — front ou reserva, mesmo num golpe que
// zere o time — ele volta com `value`% da vida máxima. Uma vez por batalha (a marca é consumida).
// É um buff comum: o nerf é que o Dispel inimigo REMOVE a marca antes da morte. Fica só com quem usou.
defineEffect('revive', { target: 'self', apply({ b, dst, ef }) {
    const percent = Math.max(1, Math.min(100, Number(ef.value) || 30));
    grant(b, dst, { key: 'revive', durationMs: Infinity, tag: 'buff', persist: true, replace: true,
        data: { percent } });
    b.emit('reviveMark', { side: dst.side, name: dst.fighter.name, percent });
} });

// ================= NORMALIZAÇÃO (roda UMA vez, ao carregar o personagem) =================
// Resolve apelidos, unidade de duração (sempre segundos) e alvo padrão. Efeito inválido estoura AQUI,
// com mensagem clara (o criador.html pode chamar normalize() pra validar antes de salvar).
const STAT_SHORTCUT = { atk_boost: ['atk', 1, 'self'], eva_boost: ['eva', 1, 'self'], crit_boost: ['crit', 1, 'self'], atk_reduction: ['atk', -1, 'enemy'] };
const TYPE_ALIAS = { energy_gain: 'energy', stat_mod: 'stat', buff: 'stat', status: 'status_set' };
const STATUS_ALIAS = { stunned: 'stun', cursed: 'curse', buffBlock: 'nobuffs', switchBlock: 'noswitch' };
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

    if (e.type === 'stat') {
        e.stat = STAT_ALIAS[String(e.stat).toLowerCase()] || e.stat;
        if (!['atk', 'crit', 'eva'].includes(e.stat)) throw new Error(`Atributo inválido em efeito "stat": "${raw.stat}"`);
        e.value = Number(e.value ?? 0);
    }
    e.target = TARGET_ALIAS[e.target] || e.target || (e.type === 'stat' && e.value < 0 ? 'enemy' : def.target);
    if (e.duration > 100) e.duration /= 1000;               // dado antigo em ms -> segundos
    def.prep?.(e, raw);
    return e;
}

// skipDamageMods: numa skill de dano, veneno/roubo de vida já foram tratados por golpe.
// skipFoe: o alvo caiu durante a skill, então o que era "contra o inimigo" não vale para quem entrou no lugar.
// Efeitos que a UI anuncia ("POSE DE CONTRA-ATAQUE", "ATORDOADO"...). Buff barrado por noBuffs não é anunciado.
// skill: a habilidade que invocou estes efeitos (o Controle lê o custo dela para o teto de energia do charme).
const ANNOUNCE = new Set(['stun', 'curse', 'vulnerable', 'nobuffs', 'noswitch', 'weak', 'haste', 'shield', 'guard', 'counter', 'regen', 'bulwark', 'intangible', 'protector', 'protector_inverse', 'energylock', 'flames', 'controle']);
const BUFF_TYPES = new Set(['haste', 'shield', 'guard', 'counter', 'regen', 'bulwark', 'intangible', 'protector', 'protector_inverse']);

export function runEffects(b, src, foe, effects = [], { skipDamageMods = false, skipFoe = false, skill, aux } = {}) {
    for (const ef of effects) {
        if (b.winner) return;
        const def = EFFECTS[ef.type];
        if (skipDamageMods && def.damageMod) continue;
        const dst = ef.target === 'self' ? src : foe;
        if (skipFoe && dst !== src) continue;
        // Intangível: efeitos hostis não acertam (dispel ainda pode remover o buff, como contra-jogada)
        if (dst !== src && dst.has('intangible') && ef.type !== 'dispel') {
            b.emit('intangible', { side: dst.side, name: dst.fighter.name });
            continue;
        }
        if (dst !== src) b.interrupt(dst, 'efeito inimigo');   // qualquer efeito hostil cancela a skill roxa
        def.apply({ b, src, dst, ef, skill, aux });
        if (ANNOUNCE.has(ef.type) && !(BUFF_TYPES.has(ef.type) && dst.has('noBuffs')))
            b.emit('status', { side: dst.side, name: dst.fighter.name, kind: ef.type, duration: ef.duration });
    }
}