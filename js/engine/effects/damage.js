// js/engine/effects/damage.js — dano em cadeia, veneno, chamas, choque, dano direto, dreno, caixas, ferida.
import { defineEffect } from './registry.js';
import { ms, give, frac, grant, scaleDuration, dur, eachTarget } from './helpers.js';
import { addWound, isBossFighter } from '../wound.js';

// DoT pessoal (chamas/sangramento/choque): o pulso atinge o lutador DONO do modificador,
// não quem está na frente. Sem isso, ao trocar de lutador o DoT do que saiu passava a
// machucar quem entrou.
const dotTarget = (player, m) => player.team[m.owner ?? player.active];

// ================= DANO EM CADEIA =================
// "damageMod": numa skill de DANO esses efeitos são tratados pelo skill.js (veneno por alvo, roubo de vida por golpe).
defineEffect('lifesteal', { target: 'self', damageMod: true, apply() {} });

defineEffect('toxic', { target: 'enemy', damageMod: true,
    prep(e, raw) { e.value = typeof raw.value === 'number' ? raw.value : undefined; },   // sem value = 20% do dano causado
    apply({ b, src, dst, ef, aux }) {
        // Skill: o dano do veneno vem do golpe (skill.js). Artefato: não há golpe para medir,
        // então "vazio" vira 20% do ATK de quem ativou — não o dano fixo de 1 legado.
        const dot = typeof ef.value === 'number' ? Math.max(1, ef.value)
            : aux ? Math.max(1, Math.floor(src.stat('atk') * 0.2)) : 1;
        b.infect(dst, dst.fighter, dot, ef.duration || 5, dst === src);
        aux?.trackToxic?.(dst.fighter);
    } });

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
                const f = dotTarget(owner, m);
                if (!f?.alive) break;
                const per = Math.max(1, Math.floor(dmg + atk * pct / 100));
                battle.damageFighter(owner, f, per, { source: '🔥 Chamas' });
                battle.checkDeaths(owner);
            }
        } });
    b.emit('flamesStart', { side: dst.side, name: dst.fighter.name, duration });
} });

// Sangramento: dano pequeno por pulso. Se quem sangra CAUSAR DANO com uma habilidade, guarda
// selfPct% do dano causado (padrão 20%); vários ataques antes do pulso SOMAM. No próximo pulso,
// além do dano base, o acumulado volta em dano a si mesmo (selfDamage: sem esquiva/escudo/revide).
defineEffect('bleed', { target: 'enemy', apply({ b, src, dst, ef }) {
    if (!dst.fighter.alive) return;
    const every = Math.max(0.5, Number(ef.every) || 1) * 1000;
    const duration = Math.max(1, Number(ef.duration) || 5);
    const dmg = Math.max(0, Number(ef.value) || 0);                       // dano fixo por pulso
    const pct = Math.max(0, Number(ef.atkPercent) || 0);                 // % do ATK de quem aplicou
    const selfPct = Math.max(0, Math.min(100, Number(ef.selfPct ?? 20)));// % do dano causado que volta
    const atk = Number(src.stat('atk')) || 0;
    // Reaplicar renova o tempo e mantém o que já foi acumulado, para não "perdoar" ataques anteriores.
    const anterior = dst.mods.find(m => m.key === 'bleed' && (m.team || m.owner === dst.active));
    let acc = 0;
    give(dst, { key: 'bleed', durationMs: duration * 1000, tag: 'debuff', replace: true,
        data: { dmg, pct, selfPct, charge: Number(anterior?.data?.charge) || 0 },
        onAttack(ctx, m, owner, battle) {
            const dealt = Number(ctx.dealt) || 0;
            if (dealt <= 0) return;                       // esquiva, erro, buff/cura/armadilha não armam
            m.data.charge = (Number(m.data.charge) || 0) + dealt * (m.data.selfPct / 100);
        },
        onTick(dt, m, owner, battle) {
            if (battle.winner) return;
            acc += dt;
            while (acc >= every) {
                acc -= every;
                const f = dotTarget(owner, m);
                if (!f?.alive) break;
                const base = Math.max(1, Math.floor(dmg + atk * pct / 100));
                battle.damageFighter(owner, f, base, { source: '🩸 Sangramento' });
                const recoil = Math.floor(m.data.charge || 0);
                if (recoil > 0) {
                    m.data.charge = 0;                    // desarma: só o próximo ataque arma de novo
                    battle.damageFighter(owner, f, recoil, { source: '🩸 Sangramento do ataque', selfDamage: true });
                    battle.emit('bleedStrike', { side: owner.side, name: f.name, amount: recoil, base });
                }
                battle.checkDeaths(owner);
                if (battle.winner) break;
            }
        } });
    b.emit('bleedStart', { side: dst.side, name: dst.fighter.name, duration });
} });

// CHOQUE: o DANO é pessoal (fica no mod `shock` de quem recebeu), mas a TRAVA DA BARRA é de
// equipe — `energyLock` entra na regra padrão (`team:true`) e vale para todos os lutadores.
defineEffect('shock', { target: 'enemy', apply({ b, dst, ef }) {
    const every = (ef.every || 2) * 1000, lock = (ef.lock ?? 1) * 1000, dmg = ef.damage ?? 1;
    let acc = 0;
    give(dst, { key: 'shock', durationMs: (ef.duration || 5) * 1000, tag: 'debuff', flags: ['shocked'],
        onTick(dt, m, owner, battle) {
            acc += dt;
            if (acc < every) return;
            acc -= every;
            const f = dotTarget(owner, m);
            if (!f?.alive) return;
            battle.damageFighter(owner, f, dmg, { source: '🔌 SHOCK' });
            give(owner, { key: 'energyLock', durationMs: lock, tag: 'debuff', flags: ['energyLock'] });
            battle.checkDeaths(owner);
        } });
    b.emit('shockStart', { side: dst.side, name: dst.fighter.name, duration: ef.duration || 5 });
} });

// Dano direto. Em inimigo: sem esquiva/crítico, respeita escudo, vulnerável, guarda e "pierce".
// Em si mesmo (target "self"): é CUSTO, não golpe. Ignora escudo/guarda e não interrompe a canalização.
//   aoe: true     = toda a sua equipe     nonlethal: true = nunca passa de (vida - 1)
defineEffect('damage', { target: 'enemy', apply({ b, src, dst, ef, skill }) {
    const raw = Math.floor(src.stat('atk') * (ef.atkPercent || 0) / 100) + (Number(ef.value) || 0);
    if (dst === src) {
        if (b.winner) return;
        const targets = ef.aoe ? dst.team.filter(f => f.alive) : (dst.fighter.alive ? [dst.fighter] : []);
        for (const f of targets) {
            let amount = Math.max(ef.min ?? 1, raw);
            if (ef.nonlethal) amount = Math.min(amount, Math.max(0, f.hp - 1));
            if (amount > 0) b.damageFighter(dst, f, amount, { source: ef.source || '💢 custo', selfDamage: true });
        }
        b.checkDeaths(dst);
        return;
    }
    b.direct(src, dst, raw, { source: ef.source, pierce: ef.pierce, aoe: ef.aoe, min: ef.min, skill });
} });
// Dreno: dano direto + cura em % do dano causado. Com "aoe": true acerta toda a equipe inimiga e cura pela SOMA dos danos.
defineEffect('drain', { target: 'enemy', apply({ b, src, dst, ef, skill }) {
    const raw = Math.max(1, Math.floor(src.stat('atk') * (ef.atkPercent || 0) / 100) + (ef.value || 0));
    const dealt = b.direct(src, dst, raw, { source: '🩸 Dreno', aoe: ef.aoe, skill });
    if (dealt > 0 && src.fighter.alive) b.heal(src, src.fighter, Math.max(1, Math.floor(dealt * (ef.percent ?? 50) / 100)), 'dreno');
} });

defineEffect('box', { target: 'self', apply({ b, src, ef }) {
    for (let i = 0; i < Math.max(1, Number(ef.count) || 1); i++) b.spawnDrop(src.side, 'box');
} });

// Ferida: reduz a vida máxima do alvo de forma permanente na batalha (acumula até 50%). Não afeta chefes.
// `percent` (ou `value`) = % da vida máxima base cortado por aplicação (ex.: 5, 10, 20).
defineEffect('wound', { target: 'enemy', apply({ b, dst, ef, skill }) {
    const percent = Math.max(0, Number(ef.percent ?? ef.value) || 0);
    if (percent <= 0) return;
    // Skill em área: a ferida acompanha o ataque e acerta todos os alvos atingidos.
    const area = { ...ef, aoe: !!(ef.aoe || skill?.aoe) };
    let hit = false;
    eachTarget(dst, area, () => {
        const f = dst.fighter;
        if (!f?.alive || isBossFighter(f)) return;
        const beforeMax = f.maxHp;
        const cut = addWound(f, percent);
        if (cut <= 0 && beforeMax === f.maxHp) {
            b.emit('wound', { side: dst.side, name: f.name, cut: 0, percent, totalPct: Math.round((f.woundPct || 0) * 100), capped: true });
            return;
        }
        b.emit('wound', { side: dst.side, name: f.name, cut, percent, maxHp: f.maxHp, totalPct: Math.round((f.woundPct || 0) * 100) });
        hit = true;
    });
    if (hit) b.checkDeaths(dst);
} });
