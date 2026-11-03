import { state, ctx, TYPE_ADVANTAGE, guardDmg, resetPlayerEffects } from './state.js';
import { log, render, showGameOver } from './ui.js';
import { sendSync } from './network.js';
import {
    getAuxAtkMult,
    getAuxDefMult,
    getCritChanceMult,
    getCounterPct,
    getLifestealPct,
    getReflectPct,
    hasSureHit,
    auxAtkDelta,
    triggerAuxEvent
} from './auxiliares.js';
import { applyEffect, applyToxic, interruptChannel } from './combat-status.js';
import { spawnLootBox, spawnBattery } from './combat-drops.js';
import { puppetAssist, puppetRetaliate } from './combat-summon.js';

export { applyEffect, applyTimedStatus, interruptChannel } from './combat-status.js';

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
        // zera buffs, mods agendados, status, consumíveis e energia
        resetPlayerEffects(player);

        log(`📉 A energia da barra foi COMPLETAMENTE ZERADA com a queda de ${activeChar.name}!`, 'l-dmg');

        const nextIdx = player.team.findIndex(char => char.hp > 0);

        if (nextIdx !== -1) {
            player.activeIdx = nextIdx;
            log(`🔄 ${player.team[nextIdx].name} entrou no lugar do aliado caído!`, 'l-buff');
        } else {
            state.running = false;
            showGameOver(key === 'p1' ? 'p2' : 'p1');
        }
    }
}

// Dano "direto" (boneco, dreno avulso): não esquiva nem critica,
// mas respeita escudo, vulnerável e Guarda. Cancela skill roxa do alvo.
export function dealDirectDamage(attackerKey, targetKey, raw, tag) {
    if (!state.running) return 0;
    const target = state[targetKey];
    const tChar = target?.team?.[target.activeIdx];
    if (!tChar || tChar.hp <= 0) return 0;

    interruptChannel(targetKey, 'atingido');

    if (target.status.shield) {
        target.status.shield = false;
        log(`🛡️ O escudo de ${tChar.name} bloqueou ${tag} e quebrou!`, 'l-heal');
        return 0;
    }

    let dmg = raw;
    if (target.status.vulnerable) dmg *= 1.5;
    dmg *= getAuxDefMult(target);
    dmg = guardDmg(target, Math.max(1, Math.floor(dmg)));

    const before = target.team.map(c => c.hp > 0);
    tChar.hp -= dmg;
    log(`${tag}: ${tChar.name} sofreu ${dmg} de dano!`, 'l-dmg');
    checkDeath(target, targetKey, before);
    return dmg;
}

// asAI = true: usado pela IA para controlar o p2
export function switchChar(pKey, idx, asAI = false) {
    if (!asAI && pKey !== (ctx.myRole === 'host' ? 'p1' : 'p2')) return;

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

    interruptChannel(pKey, 'troca de lutador');

    if (activeChar.isToxic && !targetChar.isToxic) {
        log(`🦠 CONTÁGIO! Ao recuar, ${activeChar.name} espalhou o veneno para ${targetChar.name}!`, 'l-dmg');
        applyToxic(pKey, idx, activeChar.toxicVal, activeChar.toxicTicks);
    }

    player.activeIdx = idx;
    player.switchCooldown = 3000;
    log(`${targetChar.name} assumiu a linha de frente!`, 'l-buff');
    sendSync();
    render();
}

// "drain" sem value/atkPercent = modificador da skill de dano (cura % do dano causado)
const isDrainMod = (ef) => ef.type === 'drain' && ef.value === undefined && ef.atkPercent === undefined;
const isToxicEf = (ef) => ef.type === 'toxic' || (ef.type === 'status_set' && ef.status === 'toxic');
const isDmgModifier = (ef) => ef.type === 'lifesteal' || isToxicEf(ef) || isDrainMod(ef);

// Valida e devolve os "atores" da jogada (ou null se algo estiver inválido)
function getActors(pKey, skillIdx) {
    const actorPlayer = state[pKey];
    const actorChar = actorPlayer?.team?.[actorPlayer.activeIdx];
    const targetKey = pKey === 'p1' ? 'p2' : 'p1';
    const targetPlayer = state[targetKey];
    const targetChar = targetPlayer?.team?.[targetPlayer.activeIdx];
    if (!actorPlayer || !actorChar || !targetPlayer || !targetChar) return null;
    const skill = actorChar.skills?.[skillIdx];
    if (!skill || actorChar.hp <= 0) return null;
    return { actorPlayer, actorChar, targetKey, targetPlayer, targetChar, skill };
}

// asAI = true: usado pela IA para controlar o p2
export function clickSkill(pKey, skillIdx, asAI = false) {
    if (!asAI && pKey !== (ctx.myRole === 'host' ? 'p1' : 'p2')) return;

    const a = getActors(pKey, skillIdx);
    if (!a) return;
    const { actorPlayer, actorChar, skill } = a;

    if (actorPlayer.status.stunned || actorPlayer.status.counter) return;

    // Enquanto uma skill roxa carrega, nenhuma outra skill pode ser usada
    if (actorPlayer.status.channel) return;

    if (skill.channel) {
        if (actorPlayer.energy < skill.cost) return;
        actorPlayer.status.channel = {
            idx: skillIdx,
            name: skill.name,
            from: actorPlayer.energy - skill.cost,  
            target: actorPlayer.energy,              
            mult: skill.channelMult || 3            
        };
        actorPlayer.energy -= skill.cost;
        log(`🟣 ${actorChar.name} começa a canalizar ${skill.name}...`, 'l-buff');
        sendSync();
        render();
        return;
    }

    if (actorPlayer.energy < skill.cost) return;
    executeSkill(pKey, skillIdx, skill.cost);
}

// Chamado pelo loop (host) quando a barra volta ao nível de antes: dispara a skill roxa na hora.
export function releaseChannel(pKey) {
    if (!state.running) return;
    const player = state[pKey];
    const ch = player?.status?.channel;
    if (!ch) return;

    player.status.channel = null;                 // limpa primeiro, para não disparar duas vezes

    const a = getActors(pKey, ch.idx);
    if (!a) return;
    log(`🟣 ${a.actorChar.name} libera ${a.skill.name}!`, 'l-buff');
    executeSkill(pKey, ch.idx, 0);                // energia já foi gasta no início
}

// Executa de fato a skill (dano, cura, buffs, bonecos...). 'cost' é a energia a descontar agora.
function executeSkill(pKey, skillIdx, cost) {
    const a = getActors(pKey, skillIdx);
    if (!a) return;
    const { actorPlayer, actorChar, targetKey, targetPlayer, targetChar, skill } = a;

    if (actorPlayer.energy < cost) return;

    // ================= SKILLS DE CURA =================
    if (skill.type === 'heal') {
        actorPlayer.energy -= cost;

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

        if (healVal > 0) {
            actorChar.hp = Math.min(actorChar.maxHp, actorChar.hp + healVal);
            log(`${actorChar.name} recuperou ${healVal} HP!`, 'l-heal');
        }
        sendSync();
        render();
        return;
    }

    // ================= SKILLS SEM DANO (buff/debuff/invocação) =================
    if (skill.mult === 0) {
        actorPlayer.energy -= cost;

        if (skill.effects) {
            skill.effects.forEach(ef => applyEffect(ef, pKey, targetKey));
        }

        sendSync();
        render();
        return;
    }

    // ================= SKILLS DE DANO =================
    if (skill.chargeRequired) {
        actorPlayer.status.charges = (actorPlayer.status.charges || 0) + 1;

        if (actorPlayer.status.charges < skill.chargeRequired) {
            actorPlayer.energy -= cost;
            log(`⏳ ${actorChar.name} está carregando a habilidade... (${actorPlayer.status.charges}/${skill.chargeRequired})`, 'l-buff');
            sendSync();
            render();
            return;
        }

        actorPlayer.status.charges = 0;
        log(`🔥 CARGA MÁXIMA! ${actorChar.name} disparou a habilidade!`, 'l-crit');
    } else {
        actorPlayer.status.charges = 0;
    }

    actorPlayer.energy -= cost;

    // Consumíveis que já existiam ANTES deste golpe. Os criados pelos efeitos desta
    // própria skill (ex.: "atk +5 até o próximo ataque") só são gastos no golpe seguinte.
    const actorConsumablesBefore  = new Set(actorPlayer.consumables  || []);
    const targetConsumablesBefore = new Set(targetPlayer.consumables || []);

    const totalHits = skill.hits || 1;
    const isAoE = Boolean(skill.aoe);
    const targets = isAoE
        ? targetPlayer.team.filter(c => c.hp > 0)
        : [targetChar];

    const atkAuxMult = getAuxAtkMult(actorPlayer);
    const defAuxMult = getAuxDefMult(targetPlayer);

    // Auxiliar de acerto garantido (ex.: Arco Encantado): ignora esquiva
    const sureHit = hasSureHit(actorPlayer);

    // Buff/nerf de ataque e fraqueza divididos igualmente entre os hits (sem arredondar
    // por hit, para não perder pontos; o dano final de cada hit é arredondado depois).
    // O ajuste de ATK dos auxiliares (Chifre do Rei Demônio) entra aqui, calculado ao vivo.
    const rawBuffAtk = (actorPlayer.buffs?.atk || 0) + auxAtkDelta(actorPlayer, targetPlayer);
    const distributedBuff = rawBuffAtk / totalHits;

    const rawWeak = actorPlayer.status?.weak || 0;
    const distributedWeak = rawWeak / totalHits;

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
        let guardUsed = false;

        for (let h = 1; h <= totalHits; h++) {
            if (enemyChar.hp <= 0) break;

            const hitLabel = totalHits > 1 ? `[Hit ${h}/${totalHits}] ` : '';

            const evaChance = Math.max(0, Math.min(100, enemyChar.eva + (targetPlayer.buffs?.eva || 0)));

            if (!sureHit && Math.floor(Math.random() * 100) + 1 <= (targetPlayer.status.stunned ? 0 : evaChance)) {
                log(`💨 ${hitLabel}${enemyChar.name} ESQUIVOU!`, 'l-eva');
                continue;
            }

            // Levou um ataque (não esquivou): cancela a skill roxa do alvo
            interruptChannel(targetKey, 'atingido');

            const critChance = Math.max(0, Math.min(100,
                (actorChar.crit + (actorPlayer.buffs?.crit || 0) + (skill.critBonus || 0)) *
                (skill.critMult || 1) *
                getCritChanceMult(actorPlayer)
            ));

            const isCrit = Math.floor(Math.random() * 100) + 1 <= critChance;
            if (isCrit) triggeredCrit = true;

            let baseHitFloat = actorChar.atk * skill.mult * atkAuxMult;
            if (isAoE && targets.length > 1) baseHitFloat *= 0.50;

            let dmgFloat = baseHitFloat * typeMult * defAuxMult;

            if (targetPlayer.status.vulnerable) dmgFloat *= 1.5;
            if (isCrit) {
                dmgFloat *= 1.5;
                log(`💥 ${hitLabel}CRÍTICO em ${enemyChar.name}!`, 'l-crit');
            }

            dmgFloat += distributedBuff;                       // buff (+) ou nerf (-) de ataque
            if (distributedWeak > 0) dmgFloat -= distributedWeak;

            const finalDmg = Math.max(1, Math.floor(dmgFloat));
            let actualDamage = 0;
            let attackBlocked = false;

            if (targetPlayer.status.shield) {
                attackBlocked = true;
                targetPlayer.status.shield = false;
                log(`🛡️ ${hitLabel}O escudo protegeu ${enemyChar.name} de TODO O DANO e quebrou!`, 'l-heal');
            } else if (targetPlayer.status.counter) {
                const rawTaken = Math.max(1, Math.floor(finalDmg * 0.3));
                const dmgTaken = guardDmg(targetPlayer, rawTaken);
                const reflectedDmg = finalDmg - rawTaken;
                if (dmgTaken < rawTaken) guardUsed = true;

                enemyChar.hp -= dmgTaken;
                actualDamage = dmgTaken;
                totalDmgOnTarget += dmgTaken;
                totalDamageDealt += dmgTaken;
                totalReflectedDmg += reflectedDmg;

                log(`⚔️ ${hitLabel}${enemyChar.name} CONTRA-ATACOU! Recebeu ${dmgTaken} e devolveu ${reflectedDmg}!`, 'l-buff');

                if (typeof targetPlayer.status.counter === 'number' && targetPlayer.status.counter > 0) {
                    targetPlayer.energy = Math.min(100, targetPlayer.energy + targetPlayer.status.counter);
                }
            } else {
                const dmgNow = guardDmg(targetPlayer, finalDmg);   // Guarda: metade, mínimo 1
                if (dmgNow < finalDmg) guardUsed = true;

                enemyChar.hp -= dmgNow;
                actualDamage = dmgNow;
                totalDmgOnTarget += dmgNow;
                totalDamageDealt += dmgNow;

                if (totalHits > 1) {
                    log(`${hitLabel}${enemyChar.name} sofreu ${dmgNow} de dano!`, typeMult > 1 ? 'l-buff' : 'l-dmg');
                }
            }

            const counterPct = getCounterPct(targetPlayer);

            if (actualDamage > 0 && counterPct > 0 && !counterTriggered && !attackBlocked && !targetPlayer.status.counter) {
                const counterDamage = Math.max(1, Math.floor(actualDamage * counterPct / 100));
                totalCounterDmg += counterDamage;
                counterTriggered = true;
                log(`🗡️ ${enemyChar.name} contra-atacou e causou ${counterDamage} de dano!`, 'l-dmg');
            }

            if (skill.recoil && actualDamage > 0) {
                totalRecoilDmg += Math.floor(actualDamage * (skill.recoil / 100));
            }

            // lifesteal (val%) ou drain (percent%, padrão 50%)
            if (skill.effects) {
                const drEf = skill.effects.find(ef => ef.type === 'lifesteal' || isDrainMod(ef));

                if (drEf && actualDamage > 0 && !attackBlocked && !targetPlayer.status.counter) {
                    const pct = drEf.type === 'drain' ? (drEf.percent ?? 50) : drEf.val;
                    let heal = Math.floor(actualDamage * (pct / 100));
                    if (drEf.type === 'drain') heal = Math.max(1, heal);
                    actorChar.hp = Math.min(actorChar.maxHp, actorChar.hp + heal);
                    log(`🧛 ${hitLabel}${actorChar.name} drenou ${heal} HP!`, 'l-heal');
                }
            }
        }

        if (guardUsed) effMsg += ' (Guarda 🛡️)';

        if (totalHits === 1 && totalDmgOnTarget > 0) {
            log(`⚡ ${enemyChar.name} sofreu ${totalDmgOnTarget} de dano!${effMsg}`, typeMult > 1 ? 'l-buff' : 'l-dmg');
        } else if (totalHits > 1 && totalDmgOnTarget > 0) {
            log(`🩸 RESUMO: ${enemyChar.name} perdeu ${totalDmgOnTarget} de HP no total!${effMsg}`, 'l-dmg');
        }

        if (totalDmgOnTarget > 0 && skill.effects) {
            const toxEf = skill.effects.find(isToxicEf);

            if (toxEf && !targetPlayer.status.shield && !targetPlayer.status.counter) {
                // por padrão 20% do dano causado; "value" numérico força um valor fixo
                const dotVal = typeof toxEf.value === 'number'
                    ? Math.max(1, toxEf.value)
                    : Math.max(1, Math.floor(totalDmgOnTarget * 0.2));
                const ticks = (toxEf.duration && toxEf.duration > 100)
                    ? Math.floor(toxEf.duration / 1000)
                    : (toxEf.duration || 5);

                const enemyIdx = targetPlayer.team.findIndex(c => c.name === enemyChar.name);

                if (enemyIdx !== -1) {
                    interruptChannel(targetKey, 'efeito inimigo');
                    applyToxic(targetKey, enemyIdx, dotVal, ticks);
                }
            }
        }
    });

    if (skill.effects) {
        skill.effects.forEach(ef => {
            if (!isDmgModifier(ef)) applyEffect(ef, pKey, targetKey);
        });
    }

    if (totalDamageDealt > 0) {
        triggerAuxEvent('owner_attacked', targetKey);

        // Lifesteal passivo do auxiliar (ex.: Foice do Orc Amaldiçoado): cura % de todo dano causado
        const lsPct = getLifestealPct(actorPlayer);
        if (lsPct > 0 && actorChar.hp > 0) {
            const heal = Math.max(1, Math.floor(totalDamageDealt * lsPct / 100));
            actorChar.hp = Math.min(actorChar.maxHp, actorChar.hp + heal);
            log(`🩸 ${actorChar.name} drenou ${heal} HP!`, 'l-heal');
        }
    }

    spawnLootBox(pKey, triggeredCrit);
    spawnBattery(pKey);

    checkDeath(targetPlayer, targetKey, targetLivingBefore);

    // Reflexo passivo do auxiliar do alvo (reflectPercent): devolve % do dano recebido ao atacante
    let totalAuxReflect = 0;
    const reflectPct = getReflectPct(targetPlayer);
    if (reflectPct > 0 && totalDamageDealt > 0) {
        totalAuxReflect = Math.max(1, Math.floor(totalDamageDealt * reflectPct / 100));
    }

    if (totalRecoilDmg > 0 || totalReflectedDmg > 0 || totalCounterDmg > 0 || totalAuxReflect > 0) {
        if (totalRecoilDmg > 0) {
            actorChar.hp -= totalRecoilDmg;
            log(`${actorChar.name} sofreu ${totalRecoilDmg} de dano de recuo!`, 'l-dmg');
        }

        if (totalReflectedDmg > 0) {
            actorChar.hp -= totalReflectedDmg;
            log(`💥 ${actorChar.name} sofreu ${totalReflectedDmg} de dano do contra-ataque!`, 'l-dmg');
        }

        if (totalCounterDmg > 0) {
            actorChar.hp -= totalCounterDmg;
            log(`🗡️ ${actorChar.name} sofreu ${totalCounterDmg} de dano da Espada do Renegado!`, 'l-dmg');
        }

        if (totalAuxReflect > 0) {
            actorChar.hp -= totalAuxReflect;
            log(`🪞 ${actorChar.name} sofreu ${totalAuxReflect} de dano refletido!`, 'l-dmg');
        }

        checkDeath(actorPlayer, pKey, actorLivingBefore);
    }

    // ================= BONECOS =================
    if (state.running) {
        puppetAssist(pKey, targetKey);                                   
        if (totalDamageDealt > 0) puppetRetaliate(targetKey, pKey);      
    }

    if (actorPlayer.consumables) {
        actorPlayer.consumables = actorPlayer.consumables.filter(c => {
            if (actorConsumablesBefore.has(c) && ['atk', 'crit'].includes(c.stat)) {
                actorPlayer.buffs[c.stat] -= c.val;
                return false;
            }
            return true;
        });
    }

    if (targetPlayer.consumables) {
        targetPlayer.consumables = targetPlayer.consumables.filter(c => {
            if (targetConsumablesBefore.has(c) && c.stat === 'eva') {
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