// js/combat-summon.js
import { state } from './state.js';
import { log } from './ui.js';
import { dealDirectDamage } from './combat.js';

const activeOf = (k) => state[k]?.team?.[state[k].activeIdx];

export function summonPuppet(ownerKey, ef) {
    const owner = state[ownerKey];
    if (!owner) return;
    const mode = ef.mode === 'retaliate' ? 'retaliate' : 'assist';
    owner.summon = {
        name: ef.name || 'Boneco',
        icon: ef.icon || '🪆',
        mode,
        atkPercent: ef.atkPercent ?? (ef.value === undefined ? 50 : 0),
        value: ef.value ?? 0,
        timeLeft: (Number(ef.duration) > 0 ? Number(ef.duration) : 15) * 1000,
        attacksLeft: Number(ef.attacks) > 0 ? Number(ef.attacks) : null,
        summoner: activeOf(ownerKey)?.name || ''
    };
    const s = owner.summon;
    log(`${s.icon} ${s.name} foi invocado! (${mode === 'assist' ? 'ataca junto com a equipe' : 'revida quando a equipe é atacada'})`, 'l-buff');
}

function strike(ownerKey, foeKey, why) {
    const owner = state[ownerKey];
    const sm = owner?.summon;
    const ownerChar = activeOf(ownerKey);
    const foeChar = activeOf(foeKey);
    if (!sm || !ownerChar || ownerChar.hp <= 0 || !foeChar || foeChar.hp <= 0) return;

    const atk = ownerChar.atk + (owner.buffs?.atk || 0);
    const raw = Math.max(1, Math.floor(atk * sm.atkPercent / 100) + sm.value);
    dealDirectDamage(ownerKey, foeKey, raw, `${sm.icon} ${sm.name} ${why}`);

    if (sm.attacksLeft !== null) {
        sm.attacksLeft--;
        if (sm.attacksLeft <= 0) {
            owner.summon = null;
            log(`${sm.icon} ${sm.name} se desfez.`, 'text-dim');
        }
    }
}

export function puppetAssist(ownerKey, foeKey) {
    if (state[ownerKey]?.summon?.mode === 'assist') strike(ownerKey, foeKey, 'ataca junto');
}

export function puppetRetaliate(ownerKey, attackerKey) {
    if (state[ownerKey]?.summon?.mode === 'retaliate') strike(ownerKey, attackerKey, 'revida');
}

export function tickSummons(dt) {
    ['p1', 'p2'].forEach(k => {
        const sm = state[k]?.summon;
        if (!sm) return;
        sm.timeLeft -= dt;
        if (sm.timeLeft <= 0) {
            state[k].summon = null;
            log(`${sm.icon} ${sm.name} desapareceu.`, 'text-dim');
        }
    });
}