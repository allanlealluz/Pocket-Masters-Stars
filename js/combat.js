import { state, ctx, TYPE_ADVANTAGE } from './state.js';
import { log, render, showGameOver } from './ui.js';
import { sendSync } from './network.js';
import {
    getAuxAtkMult,
    getAuxDefMult,
    getCritChanceMult,
    getCounterPct,
    triggerAuxEvent
} from './auxiliares.js';
import { applyEffect, applyToxic } from './combat-status.js';
import { spawnLootBox, spawnBattery } from './combat-drops.js';

export { applyEffect, applyTimedStatus } from './combat-status.js';

export function calcTypeMult(atkTypes, defTypes) {
    let vantagens = 0;
    let desvantagens = 0;

    for (const aType of atkTypes) {
        if (!aType) continue;
        const atkLower = aType.toLowerCase().trim();

        for (const dType of defTypes) {
            if (!dType) continue;
            const defLower = dType.toLowerCase().trim();

            if (TYPE_ADVANTAGE[atkLower]?.includes(defLower)) vantagens++;
            if (TYPE_ADVANTAGE[defLower]?.includes(atkLower)) desvantagens++;
        }
    }

    return Math.max(0, 1.0 + (vantagens * 0.5) - (desvantagens * 0.25));
}

export function checkDeath(player, key, livingBeforeArray) {
    if (!player?.team) return;

    let someoneDied = false;

    player.team.forEach((c, i) => {
        if (livingBeforeArray[i] && c.hp <= 0) {
            c.hp = 0;
            log(`☠️ ${c.name} foi derrotado!`, 'l-dmg');
            someoneDied = true;
        }
    });

    if (!someoneDied) return;

    const activeChar = player.team[player.activeIdx];

    if (activeChar?.hp <= 0) {
        player.buffs = { atk: 0, crit: 0, eva: 0 };
        player.status = {
            stunned: false,
            cursed: false,
            vulnerable: false,
            weak: 0,
            healBlock: 0,
            shield: false,
            haste: false,
            buffBlock: false,
            switchBlock: false,
            counter: false
        };
        player.consumables = [];
        player.energy = 0;

        log(
            `📉 A energia da barra foi COMPLETAMENTE ZERADA com a queda de ${activeChar.name}!`,
            'l-dmg'
        );

        const nextIdx = player.team.findIndex(char => char.hp > 0);

        if (nextIdx !== -1) {
            player.activeIdx = nextIdx;
            log(
                `🔄 ${player.team[nextIdx].name} entrou no lugar do aliado caído!`,
                'l-buff'
            );
        } else {
            state.running = false;
            showGameOver(key === 'p1' ? 'p2' : 'p1');
        }
    }
}

export function switchChar(pKey, idx) {
    if (pKey !== (ctx.myRole === 'host' ? 'p1' : 'p2')) return;

    const player = state[pKey];
    const targetChar = player?.team?.[idx];
    const activeChar = player?.team?.[player.activeIdx];

    if (!player || !targetChar || !activeChar) return;

    if (
        player.switchCooldown > 0 ||
        player.status.switchBlock ||
        player.status.stunned ||
        targetChar.hp <= 0 ||
        player.activeIdx === idx
    ) return;

    if (activeChar.isToxic && !targetChar.isToxic) {
        log(
            `🦠 CONTÁGIO! Ao recuar, ${activeChar.name} espalhou o veneno para ${targetChar.name}!`,
            'l-dmg'
        );
        applyToxic(pKey, idx, activeChar.toxicVal, activeChar.toxicTicks);
    }

    player.activeIdx = idx;
    player.switchCooldown = 3000;
    log(`${targetChar.name} assumiu a linha de frente!`, 'l-buff');
    sendSync();
    render();
}

export function clickSkill(pKey, skillIdx) {
    if (pKey !== (ctx.myRole === 'host' ? 'p1' : 'p2')) return;

    const actorPlayer = state[pKey];
    const actorChar = actorPlayer?.team?.[actorPlayer.activeIdx];
    const targetKey = pKey === 'p1' ? 'p2' : 'p1';
    const targetPlayer = state[targetKey];
    const targetChar = targetPlayer?.team?.[targetPlayer.activeIdx];

    if (!actorPlayer || !actorChar || !targetPlayer || !targetChar) return;
    if (actorPlayer.status.stunned || actorPlayer.status.counter) return;

    const skill = actorChar.skills?.[skillIdx];
    if (!skill) return;

    if (actorChar.hp <= 0 || actorPlayer.energy < skill.cost) return;

    if (skill.type === 'heal') {
        actorPlayer.energy -= skill.cost;

        let healVal = skill.mult > 0
            ? Math.floor(actorChar.atk * skill.mult) * (skill.hits || 1)
            : 0;

        if (skill.effects) {
            skill.effects.forEach(ef => {
                if (ef.type === 'heal') {
                    healVal += Number(ef.value ?? ef.val ?? 0);
                } else {
                    applyEffect(ef, pKey, targetKey);
                }
            });
        }

        actorChar.hp = Math.min(actorChar.maxHp, actorChar.hp + healVal);
        log(`${actorChar.name} recuperou ${healVal} HP!`, 'l-heal');
        sendSync();
        render();
        return;
    }

    if (skill.mult === 0) {
        actorPlayer.energy -= skill.cost;

        if (skill.effects) {
            skill.effects.forEach(ef => applyEffect(ef, pKey, targetKey));
        }

        sendSync();
        render();
        return;
    }

    if (skill.chargeRequired) {
        actorPlayer.status.charges = (actorPlayer.status.charges || 0) + 1;

        if (actorPlayer.status.charges < skill.chargeRequired) {
            actorPlayer.energy -= skill.cost;
            log(
                `⏳ ${actorChar.name} está carregando a habilidade... (${actorPlayer.status.charges}/${skill.chargeRequired})`,
                'l-buff'
            );
            sendSync();
            render();
            return;
        }

        actorPlayer.status.charges = 0;
        log(`🔥 CARGA MÁXIMA! ${actorChar.name} disparou a habilidade!`, 'l-crit');
    } else {
        actorPlayer.status.charges = 0;
    }

    actorPlayer.energy -= skill.cost;

    const totalHits = skill.hits || 1;
    const isAoE = Boolean(skill.aoe);
    const targets = isAoE
        ? targetPlayer.team.filter(c => c.hp > 0)
        : [targetChar];

    const atkAuxMult = getAuxAtkMult(actorPlayer);
    const defAuxMult = getAuxDefMult(targetPlayer);

    const rawBuffAtk = actorPlayer.buffs?.atk || 0;
    const distributedBuff = Math.floor(rawBuffAtk / totalHits);

    const rawWeak = actorPlayer.status?.weak || 0;
    const distributedWeak = Math.floor(rawWeak / totalHits);

    if (isAoE && targets.length > 1) {
        log(
            `🌪️ ${actorChar.name} usou ${skill.name} atacando TODA A EQUIPE!`,
            'l-buff'
        );}

    if (isAoE) {
        log(`🌪️ ${actorChar.name} usou ${skill.name} atacando TODA A EQUIPE!`, 'l-buff');
    } else if (!skill.chargeRequired) {
        log(`⚔️ ${actorChar.name} usou ${skill.name}!`, 'l-buff');
    }

    let triggeredCrit = false;
    let totalRecoilDmg = 0;
    let totalReflectedDmg = 0;
    let totalCounterDmg = 0;
    let counterTriggered = false;
    let totalDamageDealt = 0;

    const targetLivingBefore = targetPlayer.team.map(c => c.hp > 0);
    const actorLivingBefore = actorPlayer.team.map(c => c.hp > 0);

    targets.forEach(enemyChar => {
        const atacanteTipos = [actorChar.role, ...(actorChar.types || [])];
        const defensorTipos = [enemyChar.role, ...(enemyChar.types || [])];
        const typeMult = calcTypeMult(atacanteTipos, defensorTipos);

        let effMsg = '';
        if (typeMult >= 2.0) effMsg = ' (SUPER EFETIVO! 🌋)';
        else if (typeMult > 1.0) effMsg = ' (Efetivo 🔥)';
        else if (typeMult < 1.0) effMsg = ' (Pouco Efetivo 🛡️)';

        let totalDmgOnTarget = 0;

        for (let h = 1; h <= totalHits; h++) {
            if (enemyChar.hp <= 0) break;

            const hitLabel = totalHits > 1 ? `[Hit ${h}/${totalHits}] ` : '';

            const evaChance = Math.max(
                0,
                Math.min(
                    100,
                    enemyChar.eva + (targetPlayer.buffs?.eva || 0)
                )
            );

            if (
                Math.floor(Math.random() * 100) + 1 <=
                (targetPlayer.status.stunned ? 0 : evaChance)
            ) {
                log(`💨 ${hitLabel}${enemyChar.name} ESQUIVOU!`, 'l-eva');
                continue;
            }

            const critChance = Math.max(
                0,
                Math.min(
                    100,
                    (
                        actorChar.crit +
                        (actorPlayer.buffs?.crit || 0) +
                        (skill.critBonus || 0)
                    ) *
                    (skill.critMult || 1) *
                    getCritChanceMult(actorPlayer)
                )
            );

            const isCrit =
                Math.floor(Math.random() * 100) + 1 <= critChance;

            if (isCrit) triggeredCrit = true;

            let baseHitFloat = actorChar.atk * skill.mult * atkAuxMult;

            if (isAoE && targets.length > 1) {
                baseHitFloat *= 0.50;
            }

            let dmgFloat = baseHitFloat * typeMult * defAuxMult;

            if (targetPlayer.status.vulnerable) dmgFloat *= 1.5;
            if (isCrit) {
                dmgFloat *= 1.5;
                log(`💥 ${hitLabel}CRÍTICO em ${enemyChar.name}!`, 'l-crit');
            }

            dmgFloat += distributedBuff;
            if (distributedWeak > 0) dmgFloat -= distributedWeak;

            const finalDmg = Math.max(1, Math.floor(dmgFloat));
            let actualDamage = 0;
            let attackBlocked = false;

            if (targetPlayer.status.shield) {
                attackBlocked = true;
                targetPlayer.status.shield = false;
                log(
                    `🛡️ ${hitLabel}O escudo protegeu ${enemyChar.name} de TODO O DANO e quebrou!`,
                    'l-heal'
                );
            } else if (targetPlayer.status.counter) {
                const dmgTaken = Math.max(1, Math.floor(finalDmg * 0.3));
                const reflectedDmg = finalDmg - dmgTaken;

                enemyChar.hp -= dmgTaken;
                actualDamage = dmgTaken;
                totalDmgOnTarget += dmgTaken;
                totalDamageDealt += dmgTaken;
                totalReflectedDmg += reflectedDmg;

                log(
                    `⚔️ ${hitLabel}${enemyChar.name} CONTRA-ATACOU! Recebeu ${dmgTaken} e devolveu ${reflectedDmg}!`,
                    'l-buff'
                );

                if (
                    typeof targetPlayer.status.counter === 'number' &&
                    targetPlayer.status.counter > 0
                ) {
                    targetPlayer.energy = Math.min(
                        100,
                        targetPlayer.energy + targetPlayer.status.counter
                    );
                }
            } else {
                enemyChar.hp -= finalDmg;
                actualDamage = finalDmg;
                totalDmgOnTarget += finalDmg;
                totalDamageDealt += finalDmg;

                if (totalHits > 1) {
                    log(
                        `${hitLabel}${enemyChar.name} sofreu ${finalDmg} de dano!`,
                        typeMult > 1 ? 'l-buff' : 'l-dmg'
                    );
                }
            }

            const counterPct = getCounterPct(targetPlayer);

            if (
                actualDamage > 0 &&
                counterPct > 0 &&
                !counterTriggered &&
                !attackBlocked &&
                !targetPlayer.status.counter
            ) {
                const counterDamage = Math.max(
                    1,
                    Math.floor(actualDamage * counterPct / 100)
                );

                totalCounterDmg += counterDamage;
                counterTriggered = true;

                log(
                    `🗡️ ${enemyChar.name} contra-atacou e causou ${counterDamage} de dano!`,
                    'l-dmg'
                );
            }

            if (skill.recoil && actualDamage > 0) {
                totalRecoilDmg += Math.floor(
                    actualDamage * (skill.recoil / 100)
                );
            }

            if (skill.effects) {
                const lsEf = skill.effects.find(ef => ef.type === 'lifesteal');

                if (lsEf && actualDamage > 0 && !attackBlocked && !targetPlayer.status.counter) {
                    const heal = Math.floor(actualDamage * (lsEf.val / 100));
                    actorChar.hp = Math.min(actorChar.maxHp, actorChar.hp + heal);
                    log(`🧛 ${hitLabel}${actorChar.name} roubou ${heal} HP!`, 'l-heal');
                }
            }
        }

        if (totalHits === 1 && totalDmgOnTarget > 0) {
            log(
                `⚡ ${enemyChar.name} sofreu ${totalDmgOnTarget} de dano!${effMsg}`,
                typeMult > 1 ? 'l-buff' : 'l-dmg'
            );
        } else if (totalHits > 1 && totalDmgOnTarget > 0) {
            log(
                `🩸 RESUMO: ${enemyChar.name} perdeu ${totalDmgOnTarget} de HP no total!${effMsg}`,
                'l-dmg'
            );
        }

        if (totalDmgOnTarget > 0 && skill.effects) {
            const toxEf = skill.effects.find(ef => ef.type === 'toxic');

            if (toxEf && !targetPlayer.status.shield && !targetPlayer.status.counter) {
                const dotVal = Math.max(1, Math.floor(totalDmgOnTarget * 0.2));
                const ticks = (toxEf.duration && toxEf.duration > 100)
                    ? Math.floor(toxEf.duration / 1000)
                    : (toxEf.duration || 5);

                const enemyIdx = targetPlayer.team.findIndex(
                    c => c.name === enemyChar.name
                );

                if (enemyIdx !== -1) {
                    applyToxic(targetKey, enemyIdx, dotVal, ticks);
                }
            }
        }
    });

    if (skill.effects) {
        skill.effects.forEach(ef => {
            if (ef.type !== 'lifesteal' && ef.type !== 'toxic') {
                applyEffect(ef, pKey, targetKey);
            }
        });
    }

    if (totalDamageDealt > 0) {
        triggerAuxEvent('owner_attacked', targetKey);
    }

    spawnLootBox(pKey, triggeredCrit);
    spawnBattery(pKey);

    checkDeath(targetPlayer, targetKey, targetLivingBefore);

    if (
        totalRecoilDmg > 0 ||
        totalReflectedDmg > 0 ||
        totalCounterDmg > 0
    ) {
        if (totalRecoilDmg > 0) {
            actorChar.hp -= totalRecoilDmg;
            log(
                `${actorChar.name} sofreu ${totalRecoilDmg} de dano de recuo!`,
                'l-dmg'
            );
        }

        if (totalReflectedDmg > 0) {
            actorChar.hp -= totalReflectedDmg;
            log(
                `💥 ${actorChar.name} sofreu ${totalReflectedDmg} de dano do contra-ataque!`,
                'l-dmg'
            );
        }

        if (totalCounterDmg > 0) {
            actorChar.hp -= totalCounterDmg;
            log(
                `🗡️ ${actorChar.name} sofreu ${totalCounterDmg} de dano da Espada do Renegado!`,
                'l-dmg'
            );
        }

        checkDeath(actorPlayer, pKey, actorLivingBefore);
    }

    if (actorPlayer.consumables) {
        actorPlayer.consumables = actorPlayer.consumables.filter(c => {
            if (['atk', 'crit'].includes(c.stat)) {
                actorPlayer.buffs[c.stat] -= c.val;
                return false;
            }
            return true;
        });
    }

    if (targetPlayer.consumables) {
        targetPlayer.consumables = targetPlayer.consumables.filter(c => {
            if (c.stat === 'eva') {
                targetPlayer.buffs[c.stat] -= c.val;
                return false;
            }
            return true;
        });
    }

    sendSync();
    render();
}

if (typeof window !== 'undefined') {
    window.switchChar = switchChar;
    window.clickSkill = clickSkill;
}
