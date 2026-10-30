// js/combat.js
import { state, ctx, TYPE_ADVANTAGE } from './state.js';
import { log, render, showGameOver } from './ui.js';
import { sendSync } from './network.js';
import { addAuxCharge, BATTERY_CHARGE } from './auxiliares.js';

// ===== AJUSTES DE DROPS =====
const BOX_CHANCE = 1 / 5;      // 1 chance em 5 num ataque normal (crítico = garantido)
const BATTERY_CHANCE = 0.25;   // chance de uma bateria aparecer após um ataque
const DROP_TIMER_MS = 4000;    // tempo que a caixa/bateria fica na tela

// Guarda o timeout de cada status para que reaplicar o status RENOVE o tempo
// (antes o timeout antigo apagava o status novo antes da hora)
const statusTimers = {};

export function calcTypeMult(atkTypes, defTypes) {
    let vantagens = 0; let desvantagens = 0;
    for (let aType of atkTypes) {
        if (!aType) continue; 
        let atkLower = aType.toLowerCase().trim();
        for (let dType of defTypes) {
            if (!dType) continue;
            let defLower = dType.toLowerCase().trim();
            if (TYPE_ADVANTAGE[atkLower] && TYPE_ADVANTAGE[atkLower].includes(defLower)) vantagens++;
            if (TYPE_ADVANTAGE[defLower] && TYPE_ADVANTAGE[defLower].includes(atkLower)) desvantagens++;
        }
    }
    return Math.max(0, 1.0 + (vantagens * 0.5) - (desvantagens * 0.25));
}

// Verifica quem morreu, zera a barra se o ativo caiu e troca de personagem / encerra a partida
export function checkDeath(player, key, livingBeforeArray) {
    let someoneDied = false;
    player.team.forEach((c, i) => {
        if (livingBeforeArray[i] && c.hp <= 0) { c.hp = 0; log(`☠️ ${c.name} foi derrotado!`, 'l-dmg'); someoneDied = true; }
    });
    if (!someoneDied) return;

    if (player.team[player.activeIdx].hp <= 0) {
        player.buffs = { atk: 0, crit: 0, eva: 0 };
        player.status = { stunned: false, cursed: false, vulnerable: false, weak: 0, healBlock: 0, shield: false, haste: false, buffBlock: false, switchBlock: false };
        player.consumables = [];

        player.energy = 0; 
        log(`📉 A energia da barra foi COMPLETAMENTE ZERADA com a queda de ${player.team[player.activeIdx].name}!`, 'l-dmg');
        
        let nextIdx = player.team.findIndex(char => char.hp > 0);
        if (nextIdx !== -1) { 
            player.activeIdx = nextIdx; 
            log(`🔄 ${player.team[nextIdx].name} entrou no lugar do aliado caído!`, 'l-buff'); 
        } else { 
            state.running = false; 
            showGameOver(key === 'p1' ? 'p2' : 'p1'); 
        }
    }
}

export function applyToxic(playerKey, charIdx, dotVal, durationTicks) {
    if (!state.running) return;
    let player = state[playerKey];
    let char = player.team[charIdx];

    if (char.isToxic) {
        char.toxicVal = Math.max(char.toxicVal || 0, dotVal);
        char.toxicTicks = durationTicks;
        log(`O veneno de ${char.name} foi RENOVADO!`, 'l-dmg');
    } else {
        char.isToxic = true;
        char.toxicVal = dotVal;
        char.toxicTicks = durationTicks;
        log(`${char.name} foi INFECTADO e perderá ${dotVal} HP por segundo!`, 'l-dmg');
    }
    
    sendSync(); render();

    const tick = () => {
        if (!state.running) return;
        let currentPlayer = state[playerKey];
        let currentChar = currentPlayer.team[charIdx];

        if (currentChar.hp > 0 && currentChar.isToxic && currentChar.toxicTicks > 0) {
            currentChar.hp -= currentChar.toxicVal;
            currentChar.toxicTicks--;
            
            let isBench = currentPlayer.activeIdx !== charIdx;
            let locMsg = isBench ? "NO BANCO DE RESERVAS" : "na linha de frente";
            log(`${currentChar.name} sofreu ${currentChar.toxicVal} de dano tóxico ${locMsg}!`, 'l-dmg');

            // Verifica se morreu de veneno
            if (currentChar.hp <= 0) {
                currentChar.hp = 0;
                currentChar.isToxic = false;
                log(`${currentChar.name} sucumbiu ao veneno e caiu!`, 'l-dmg');

                // Se quem morreu pro veneno era o cara da linha de frente, perde a barra!
                if (currentPlayer.activeIdx === charIdx) {
                    currentPlayer.buffs = { atk: 0, crit: 0, eva: 0 };
                    currentPlayer.status = { stunned: false, cursed: false, vulnerable: false, weak: 0, healBlock: 0, shield: false, haste: false, buffBlock: false, switchBlock: false, counter: false };
                    currentPlayer.consumables = [];
                    currentPlayer.energy = 0;
                    log(`A energia da barra foi COMPLETAMENTE ZERADA com a queda de ${currentChar.name}!`, 'l-dmg');

                    let nextIdx = currentPlayer.team.findIndex(c => c.hp > 0);
                    if(nextIdx !== -1) {
                        currentPlayer.activeIdx = nextIdx;
                        log(`${currentPlayer.team[nextIdx].name} entrou no lugar do aliado caído!`, 'l-buff');
                    } else {
                        state.running = false;
                        showGameOver(playerKey === 'p1' ? 'p2' : 'p1');
                    }
                }
            }

            sendSync(); render();

            if (currentChar.toxicTicks > 0 && currentChar.hp > 0) {
                setTimeout(tick, 1000);
            } else {
                currentChar.isToxic = false;
                if (currentChar.hp > 0) log(`🧪 O organismo de ${currentChar.name} venceu a infecção tóxica.`, 'text-dim');
                sendSync(); render();
            }
        } else {
            currentChar.isToxic = false;
        }
    };
    setTimeout(tick, 1000);
}

export function applyEffect(ef, actorKey, targetKey) {
    if (ef.type === 'status_set' && (ef.status === 'freeze_total' || ef.status === 'freeze_half')) {
        ef = { type: ef.status, target: ef.target || 'enemy' };
    }
    if (ef.type === 'status_set' && ef.status === 'counter') {
        ef = { type: 'counter', val: Number(ef.val ?? ef.value ?? 10), duration: ef.duration || 1, target: 'self' };
    }
    if (ef.type === 'status_set' && ef.status === 'shield') {
        ef = { type: 'status_set', status: 'shield', val: true, duration: (ef.duration || 1) * 5000, target: ef.target || 'self' };
    }

    if(ef.type === 'stun') ef = { type: 'status_set', status: 'stunned', val: true, duration: (ef.duration || 1) * 1000, target: ef.target || 'enemy' };
    if(ef.type === 'curse') ef = { type: 'status_set', status: 'cursed', val: true, duration: (ef.duration || 1) * 10000, target: ef.target || 'enemy' };
    if(ef.type === 'vulnerable') ef = { type: 'status_set', status: 'vulnerable', val: true, duration: (ef.duration || 1) * 1000, target: ef.target || 'enemy' };
    if(ef.type === 'weak') ef = { type: 'status_set', status: 'weak', val: Number(ef.value ?? ef.val ?? 10), duration: (ef.duration || 1) * 1000, target: ef.target || 'enemy' };
    if(ef.type === 'counter') ef = { type: 'status_set', status: 'counter', val: Number(ef.value ?? ef.val ?? 10), duration: (ef.duration || 1) * 1000, target: 'self' };
    if(ef.type === 'atk_boost') ef = { type: 'stat_mod', stat: 'atk', val: Number(ef.value ?? ef.val ?? 0), duration: (ef.duration || 1) * 5000, target: ef.target || 'self' };
    if(ef.type === 'eva_boost') ef = { type: 'stat_mod', stat: 'eva', val: Number(ef.value ?? ef.val ?? 0), duration: (ef.duration || 1) * 5000, target: ef.target || 'self' };
    if(ef.type === 'crit_boost') ef = { type: 'stat_mod', stat: 'crit', val: Number(ef.value ?? ef.val ?? 0), duration: (ef.duration || 1) * 5000, target: ef.target || 'self' };
    if(ef.type === 'atk_reduction') ef = { type: 'stat_mod', stat: 'atk', val: -Number(ef.value ?? ef.val ?? 0), duration: (ef.duration || 1) * 5000, target: ef.target || 'enemy' };
    if(ef.type === 'crit_double') ef = { type: 'stat_mod', stat: 'crit', val: 100, duration: (ef.duration || 1) * 5000, target: 'self' };

    let affKey = ef.target === 'self' ? actorKey : targetKey;
    let player = state[affKey];
    let activeChar = player.team[player.activeIdx];
    
    if(ef.type === 'heal') {
        let healVal = Number(ef.value ?? ef.val ?? 0);
        activeChar.hp = Math.min(activeChar.maxHp, activeChar.hp + healVal);
        log(`${activeChar.name} recuperou ${healVal} HP!`, 'l-heal');
    }
    else if(ef.type === 'freeze_half') {
        player.energy = Math.max(0, player.energy - 50);
        log(` Congelamento! ${activeChar.name} perdeu 50 de Energia!`, 'l-dmg');
    }
    else if(ef.type === 'freeze_total') {
        player.energy = 0;
        log(` Congelamento Total! Energia de ${activeChar.name} foi a zero!`, 'l-dmg');
    }
    else if(ef.type === 'stat_mod') {
        if(ef.val > 0 && player.status.buffBlock) {
            log(` ${activeChar.name} não pode receber buffs (Limitação)!`, 'text-dim');
            return;
        }
        player.buffs[ef.stat] += ef.val;
        log(`${ef.val > 0 ? "Aumentou" : "Reduziu"} ${ef.stat.toUpperCase()} da equipe de ${activeChar.name}!`, ef.val > 0 ? "l-buff" : "l-dmg");
        
        if(ef.duration > 0) {
            setTimeout(() => {
                if(state.running) {
                    state[affKey].buffs[ef.stat] -= ef.val;
                    log(`Buff/Debuff de ${ef.stat} expirou em ${activeChar.name}.`, 'text-dim');
                    sendSync(); render();
                }
            }, ef.duration);
        } else {
            if(!player.consumables) player.consumables = [];
            player.consumables.push({ stat: ef.stat, val: ef.val });
        }
    }
    else if(ef.type === 'status_set') {
        player.status[ef.status] = ef.val; 
        let msgMap = { 'stunned': 'está ATORDOADA ⛔!', 'cursed': 'foi AMALDIÇOADA ☠️!', 'vulnerable': 'está VULNERÁVEL 💔!', 'weak': `está com FRAQUEZA 📉!`, 'shield': 'ativou um ESCUDO 🛡️!', 'haste': 'está com PRESSA ⚡!', 'buffBlock': 'sofreu LIMITAÇÃO 🚫!', 'switchBlock': 'sofreu RESTRIÇÃO ⛓️!', 'counter': 'entrou em POSTURA DE CONTRA-ATAQUE ⚔️!' };
        log(`A equipe de ${activeChar.name} ${msgMap[ef.status]}`, ef.status === 'shield' || ef.status === 'haste' ? 'l-buff' : 'l-dmg');
        
        // Reaplicar o mesmo status renova o tempo em vez de deixar o timeout antigo apagá-lo
        const timerKey = `${affKey}:${ef.status}`;
        clearTimeout(statusTimers[timerKey]);
        statusTimers[timerKey] = setTimeout(() => {
            if(state.running) {
                state[affKey].status[ef.status] = (typeof ef.val === 'number') ? 0 : false;
                log(`Status ${ef.status} em ${activeChar.name} acabou.`, 'text-dim');
                sendSync(); render();
            }
        }, ef.duration);
    }
    else if(ef.type === 'energy_gain') {
        let val = Number(ef.value ?? ef.val ?? 0);
        player.energy = Math.min(100, player.energy + val);
        log(`⚡ ${activeChar.name} ganhou ${val} de Energia!`, 'l-buff');
    }
}

export function switchChar(pKey, idx) {
    if (pKey !== (ctx.myRole === 'host' ? 'p1' : 'p2')) return;
    let player = state[pKey];
    let targetChar = player.team[idx];
    let activeChar = player.team[player.activeIdx];

    if(player.switchCooldown > 0 || player.status.switchBlock || player.status.stunned || targetChar.hp <= 0 || player.activeIdx === idx) return;

    if (activeChar.isToxic && !targetChar.isToxic) {
        log(`🦠 CONTÁGIO! Ao recuar, ${activeChar.name} espalhou o veneno para ${targetChar.name}!`, 'l-dmg');
        applyToxic(pKey, idx, activeChar.toxicVal, activeChar.toxicTicks);
    }

    player.activeIdx = idx;
    player.switchCooldown = 3000; 
    log(`${targetChar.name} assumiu a linha de frente!`, 'l-buff');
    sendSync(); render();
}

// ===== DROPS: CAIXAS E BATERIAS =====
function pushDrop(pKey, kind) {
    if (!state.boxes) state.boxes = [];
    state.boxes.push({
        id: Date.now() + Math.random(), owner: pKey, kind: kind, timer: DROP_TIMER_MS,
        x: Math.floor(Math.random() * 80) + 10, y: Math.floor(Math.random() * 60) + 20
    });
}

export function spawnLootBox(pKey, isCrit) {
    // Crítico = caixa garantida. Ataque normal = 1 chance em 5.
    if (!isCrit && Math.random() >= BOX_CHANCE) return;
    pushDrop(pKey, 'box');
    log(`🎁 Uma Caixa Surpresa apareceu para a equipe ${pKey === 'p1' ? 'AZUL' : 'VERMELHA'}!`, 'l-buff');
}

export function spawnBattery(pKey) {
    const aux = state[pKey].aux;
    if (!aux) return;                              // sem auxiliar, sem bateria
    if (!aux.active && aux.charge >= 100) return;  // já cheio e parado: bateria seria inútil
    if (Math.random() >= BATTERY_CHANCE) return;
    pushDrop(pKey, 'battery');
    log(`🔋 Uma Bateria apareceu para a equipe ${pKey === 'p1' ? 'AZUL' : 'VERMELHA'}!`, 'l-buff');
}

export function clickBox(boxId) {
    if (!state.running) return;
    let boxIdx = state.boxes.findIndex(b => b.id === boxId);
    if (boxIdx === -1) return;
    let box = state.boxes[boxIdx];
    let myKey = ctx.myRole === 'host' ? 'p1' : 'p2';
    if (box.owner !== myKey) return;

    state.boxes.splice(boxIdx, 1);

    // Bateria: recarrega o auxiliar
    if (box.kind === 'battery') {
        addAuxCharge(myKey, BATTERY_CHARGE);
        sendSync(); render();
        return;
    }

    let targetKey = myKey === 'p1' ? 'p2' : 'p1';
    
    if (Math.random() > 0.5) {
        let buffs = [
            { type: 'stat_mod', stat: 'atk', val: 5, duration: 5000, target: 'self' },
            { type: 'stat_mod', stat: 'crit', val: 30, duration: 5000, target: 'self' },
            { type: 'heal', val: 10, target: 'self' },
            { type: 'energy_gain', val: 20, target: 'self' },
            { type: 'status_set', status: 'shield', val: true, duration: 1, target: 'self' } // antes era type:'shield', que não fazia nada
        ];
        applyEffect(buffs[Math.floor(Math.random() * buffs.length)], myKey, targetKey);
        log(`🎁 A caixa concedeu um BUFF!`, 'l-buff');
    } else {
        let debuffs = [
            { type: 'status_set', status: 'stunned', val: true, duration: 3000, target: 'enemy' },
            { type: 'status_set', status: 'vulnerable', val: true, duration: 5000, target: 'enemy' },
            { type: 'status_set', status: 'freeze_total', val: true, duration: 1, target: 'enemy' }, 
        ];
        applyEffect(debuffs[Math.floor(Math.random() * debuffs.length)], myKey, targetKey);
        log(`🎁 A caixa amaldiçoou o inimigo!`, 'l-dmg');
    }
    sendSync(); render();
}

export function clickSkill(pKey, skillIdx) {
    if (pKey !== (ctx.myRole === 'host' ? 'p1' : 'p2')) return;
    let actorPlayer = state[pKey];
    let actorChar = actorPlayer.team[actorPlayer.activeIdx];
    if(actorPlayer.status.stunned || actorPlayer.status.counter) return;

    let skill = actorChar.skills[skillIdx];
    let targetKey = pKey === 'p1' ? 'p2' : 'p1';
    let targetPlayer = state[targetKey];
    let targetChar = targetPlayer.team[targetPlayer.activeIdx];

    if(actorChar.hp <= 0 || actorPlayer.energy < skill.cost) return;

    if(skill.type === 'heal') {
        actorPlayer.energy -= skill.cost;
        let healVal = skill.mult > 0 ? Math.floor(actorChar.atk * skill.mult) * (skill.hits || 1) : 0;
        if(skill.effects) skill.effects.forEach(ef => ef.type === 'heal' ? healVal += Number(ef.value ?? ef.val ?? 0) : applyEffect(ef, pKey, targetKey));
        actorChar.hp = Math.min(actorChar.maxHp, actorChar.hp + healVal);
        log(`${actorChar.name} recuperou ${healVal} HP!`, 'l-heal');
        sendSync(); render(); return;
    }

    if(skill.mult === 0) {
        actorPlayer.energy -= skill.cost;
        if(skill.effects) skill.effects.forEach(ef => applyEffect(ef, pKey, targetKey));
        sendSync(); render(); return;
    }

    // CARGA
    if (skill.chargeRequired) {
        actorPlayer.status.charges = (actorPlayer.status.charges || 0) + 1;
        if (actorPlayer.status.charges < skill.chargeRequired) {
            actorPlayer.energy -= skill.cost; 
            log(`⏳ ${actorChar.name} está carregando a habilidade... (${actorPlayer.status.charges}/${skill.chargeRequired})`, 'l-buff');
            sendSync(); render(); 
            return;
        } else {
            actorPlayer.status.charges = 0; 
            log(`🔥 CARGA MÁXIMA! ${actorChar.name} disparou a habilidade!`, 'l-crit');
        }
    } else {
        actorPlayer.status.charges = 0; 
    }

    actorPlayer.energy -= skill.cost; 
    
    // MATEMÁTICA FLUTUANTE DE DANO
    let totalHits = skill.hits || 1;
    let isAoE = !!skill.aoe;
    let targets = isAoE ? targetPlayer.team.filter(c => c.hp > 0) : [targetChar];
    
    let baseHitFloat = actorChar.atk * skill.mult;
    
    // NERF DE ÁREA: Perde 50% do dano base por alvo se houver mais de 1 inimigo vivo
    if (isAoE && targets.length > 1) {
        baseHitFloat *= 0.50; 
    }
    
    let rawBuffAtk = actorPlayer.buffs.atk || 0;
    let distributedBuff = Math.floor(rawBuffAtk / totalHits);
    
    let rawWeak = actorPlayer.status.weak || 0;
    let distributedWeak = Math.floor(rawWeak / totalHits);

    if (isAoE) log(`🌪️ ${actorChar.name} usou ${skill.name} atacando TODA A EQUIPE!`, 'l-buff');
    else if (!skill.chargeRequired) log(`⚔️ ${actorChar.name} usou ${skill.name}!`, 'l-buff');

    let triggeredCrit = false; let totalRecoilDmg = 0; let totalReflectedDmg = 0;
    let targetLivingBefore = targetPlayer.team.map(c => c.hp > 0);
    let actorLivingBefore = actorPlayer.team.map(c => c.hp > 0);

    targets.forEach(enemyChar => {
        let atacanteTipos = [actorChar.role, ...(actorChar.types || [])];
        let defensorTipos = [enemyChar.role, ...(enemyChar.types || [])];
        let typeMult = calcTypeMult(atacanteTipos, defensorTipos);

        let effMsg = "";
        if (typeMult >= 2.0) effMsg = " (SUPER EFETIVO! 🌋)";
        else if (typeMult > 1.0) effMsg = " (Efetivo 🔥)";
        else if (typeMult < 1.0) effMsg = " (Pouco Efetivo 🛡️)";

        let totalDmgOnTarget = 0;

        for (let h = 1; h <= totalHits; h++) {
            if (enemyChar.hp <= 0) break;

            let hitLabel = totalHits > 1 ? `[Hit ${h}/${totalHits}] ` : "";

            if ((Math.floor(Math.random() * 100) + 1) <= (targetPlayer.status.stunned ? 0 : enemyChar.eva + (targetPlayer.buffs.eva || 0))) {
                log(`💨 ${hitLabel}${enemyChar.name} ESQUIVOU!`, 'l-eva');
                continue;
            }

            let isCrit = (Math.floor(Math.random() * 100) + 1) <= ((actorChar.crit + (actorPlayer.buffs.crit || 0) + (skill.critBonus || 0)) * (skill.critMult || 1));
            if (isCrit) triggeredCrit = true;

            let dmgFloat = baseHitFloat * typeMult;
            if(targetPlayer.status.vulnerable) dmgFloat *= 1.5;
            if(isCrit) { dmgFloat *= 1.5; log(`💥 ${hitLabel}CRÍTICO em ${enemyChar.name}!`, 'l-crit'); }
            
            dmgFloat += distributedBuff;
            if(distributedWeak > 0) dmgFloat -= distributedWeak;

            let finalDmg = Math.max(1, Math.floor(dmgFloat));

            if (targetPlayer.status.shield) {
                finalDmg = 0; targetPlayer.status.shield = false; 
                log(`🛡️ ${hitLabel}O escudo protegeu ${enemyChar.name} de TODO O DANO e quebrou!`, 'l-heal');
            } else if (targetPlayer.status.counter) {
                let dmgTaken = Math.max(1, Math.floor(finalDmg * 0.3));
                let reflectedDmg = finalDmg - dmgTaken;
                enemyChar.hp -= dmgTaken;
                log(`⚔️ ${hitLabel}${enemyChar.name} CONTRA-ATACOU! Recebeu ${dmgTaken} e devolveu ${reflectedDmg}!`, 'l-buff');
                totalReflectedDmg += reflectedDmg;
                if(typeof targetPlayer.status.counter === 'number' && targetPlayer.status.counter > 0) {
                    targetPlayer.energy = Math.min(100, targetPlayer.energy + targetPlayer.status.counter);
                }
            } else {
                enemyChar.hp -= finalDmg;
                totalDmgOnTarget += finalDmg;
                if (totalHits > 1) {
                    log(`${hitLabel}${enemyChar.name} sofreu ${finalDmg} de dano!`, typeMult > 1 ? 'l-buff' : 'l-dmg');
                }
            }

            if(skill.recoil) totalRecoilDmg += Math.floor(finalDmg * (skill.recoil / 100));
            if(skill.effects) {
                let lsEf = skill.effects.find(ef => ef.type === 'lifesteal');
                if(lsEf && finalDmg > 0 && !targetPlayer.status.shield && !targetPlayer.status.counter) {
                    let heal = Math.floor(finalDmg * (lsEf.val / 100));
                    actorChar.hp = Math.min(actorChar.maxHp, actorChar.hp + heal);
                    log(`🧛 ${hitLabel}${actorChar.name} roubou ${heal} HP!`, 'l-heal');
                }
            }
        } 

        if (totalHits === 1 && totalDmgOnTarget > 0) {
            log(`⚡ ${enemyChar.name} sofreu ${totalDmgOnTarget} de dano!${effMsg}`, typeMult > 1 ? 'l-buff' : 'l-dmg');
        } else if (totalHits > 1 && totalDmgOnTarget > 0) {
            log(`🩸 RESUMO: ${enemyChar.name} perdeu ${totalDmgOnTarget} de HP no total!${effMsg}`, 'l-dmg');
        }

        // ===============================================
        // PROCESSAMENTO DO VENENO (SNAPSHOT DO DANO)
        // ===============================================
        if (totalDmgOnTarget > 0 && skill.effects) {
            let toxEf = skill.effects.find(ef => ef.type === 'toxic');
            if (toxEf && !targetPlayer.status.shield && !targetPlayer.status.counter) {
                // 20% do dano sofrido (no mínimo 1)
                let dotVal = Math.max(1, Math.floor(totalDmgOnTarget * 0.2));
                
                // Converte tempo, aceitando tanto segundos crus (5) ou milissegundos (5000)
                let ticks = (toxEf.duration && toxEf.duration > 100) ? Math.floor(toxEf.duration / 1000) : (toxEf.duration || 5);
                
                let enemyIdx = targetPlayer.team.findIndex(c => c.name === enemyChar.name);
                if (enemyIdx !== -1) {
                    applyToxic(targetKey, enemyIdx, dotVal, ticks);
                }
            }
        }
    });

    // Filtra o lifesteal E o veneno para não aplicá-los com status normais na applyEffect
    if(skill.effects) skill.effects.forEach(ef => {
        if(ef.type !== 'lifesteal' && ef.type !== 'toxic') {
            applyEffect(ef, pKey, targetKey);
        }
    });

    // Drops após atacar: caixa (crítico = garantida) e bateria do auxiliar
    spawnLootBox(pKey, triggeredCrit);
    spawnBattery(pKey);

    checkDeath(targetPlayer, targetKey, targetLivingBefore);
    if(totalRecoilDmg > 0 || totalReflectedDmg > 0) {
        if(totalRecoilDmg > 0) { actorChar.hp -= totalRecoilDmg; log(`${actorChar.name} sofreu ${totalRecoilDmg} de dano de recuo!`, 'l-dmg'); }
        if(totalReflectedDmg > 0) { actorChar.hp -= totalReflectedDmg; log(`💥 ${actorChar.name} sofreu ${totalReflectedDmg} de dano do contra-ataque!`, 'l-dmg'); }
        checkDeath(actorPlayer, pKey, actorLivingBefore);
    }

    if(actorPlayer.consumables) actorPlayer.consumables = actorPlayer.consumables.filter(c => ['atk','crit'].includes(c.stat) ? (actorPlayer.buffs[c.stat] -= c.val, false) : true);
    if(targetPlayer.consumables) targetPlayer.consumables = targetPlayer.consumables.filter(c => c.stat === 'eva' ? (targetPlayer.buffs[c.stat] -= c.val, false) : true);

    sendSync(); render();
}

window.switchChar = switchChar;
window.clickSkill = clickSkill;
window.clickBox = clickBox;