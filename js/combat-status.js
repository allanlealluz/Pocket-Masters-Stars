import { state } from './state.js';
import { log, render, showGameOver } from './ui.js';
import { sendSync } from './network.js';

const statusTimers = {};

export function applyTimedStatus(playerKey, statusName, val, durationMs) {
    let player = state[playerKey];
    if (!player) return;
    let activeChar = player.team[player.activeIdx];
    
    if (!player.status) player.status = {};
    player.status[statusName] = val;
    
    let durMs = durationMs ? (durationMs < 100 ? durationMs * 1000 : durationMs) : 5000;
    const timerKey = `${playerKey}:${statusName}`;
    clearTimeout(statusTimers[timerKey]);
    statusTimers[timerKey] = setTimeout(() => {
        if (state.running && state[playerKey]?.status) {
            state[playerKey].status[statusName] = (typeof val === 'number') ? 0 : false;
            log(`Status ${statusName} em ${activeChar ? activeChar.name : playerKey} acabou.`, 'text-dim');
            sendSync();
            render();
        }
    }, durMs);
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

            if (currentChar.hp <= 0) {
                currentChar.hp = 0;
                currentChar.isToxic = false;
                log(`${currentChar.name} sucumbiu ao veneno e caiu!`, 'l-dmg');

                if (currentPlayer.activeIdx === charIdx) {
                    currentPlayer.buffs = { atk: 0, crit: 0, eva: 0 };
                    currentPlayer.status = { stunned: false, cursed: false, vulnerable: false, weak: 0, healBlock: 0, shield: false, haste: false, buffBlock: false, switchBlock: false, counter: false };
                    currentPlayer.consumables = [];
                    currentPlayer.energy = 0;
                    log(`A energia da barra foi COMPLETAMENTE ZERADA com a queda de ${currentChar.name}!`, 'l-dmg');

                    let nextIdx = currentPlayer.team.findIndex(c => c.hp > 0);
                    if (nextIdx !== -1) {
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
    if (!ef) return;
    if (ef.type === 'status_set' && (ef.status === 'freeze_total' || ef.status === 'freeze_half')) {
        ef = { type: ef.status, target: ef.target || 'enemy' };
    }
    if (ef.type === 'status_set' && ef.status === 'counter') {
        ef = { type: 'counter', val: Number(ef.val ?? ef.value ?? 10), duration: ef.duration || 1, target: 'self' };
    }
    if (ef.type === 'status_set' && ef.status === 'shield') {
        ef = { type: 'status_set', status: 'shield', val: true, duration: ef.duration || 5000, target: ef.target || 'self' };
    }

    if(ef.type === 'stun') ef = { type: 'status_set', status: 'stunned', val: true, duration: (ef.duration || 1) * 1000, target: ef.target || 'enemy' };
    if(ef.type === 'curse') ef = { type: 'status_set', status: 'cursed', val: true, duration: (ef.duration || 1) * 10000, target: ef.target || 'enemy' };
    if(ef.type === 'vulnerable') ef = { type: 'status_set', status: 'vulnerable', val: true, duration: (ef.duration || 1) * 1000, target: ef.target || 'enemy' };
    if(ef.type === 'weak') ef = { type: 'status_set', status: 'weak', val: Number(ef.value ?? ef.val ?? 10), duration: (ef.duration || 1) * 1000, target: ef.target || 'enemy' };
    if(ef.type === 'counter') ef = { type: 'status_set', status: 'counter', val: Number(ef.value ?? ef.val ?? 10), duration: (ef.duration || 1) * 1000, target: 'self' };
    if(ef.type === 'atk_boost') ef = { type: 'stat_mod', stat: 'atk', val: Number(ef.value ?? ef.val ?? 0), duration: ef.duration || 5000, target: ef.target || 'self' };
    if(ef.type === 'eva_boost') ef = { type: 'stat_mod', stat: 'eva', val: Number(ef.value ?? ef.val ?? 0), duration: ef.duration || 5000, target: ef.target || 'self' };
    if(ef.type === 'crit_boost') ef = { type: 'stat_mod', stat: 'crit', val: Number(ef.value ?? ef.val ?? 0), duration: ef.duration || 5000, target: ef.target || 'self' };
    if(ef.type === 'atk_reduction') ef = { type: 'stat_mod', stat: 'atk', val: -Number(ef.value ?? ef.val ?? 0), duration: ef.duration || 5000, target: ef.target || 'enemy' };
    if(ef.type === 'crit_double') ef = { type: 'stat_mod', stat: 'crit', val: 100, duration: ef.duration || 5000, target: 'self' };

    let affKey = ef.target === 'self' ? actorKey : targetKey;
    let player = state[affKey];
    if (!player) return;
    let activeChar = player.team[player.activeIdx];
    
    if(ef.type === 'heal') {
        let healVal = Number(ef.value ?? ef.val ?? 0);
        if (activeChar) activeChar.hp = Math.min(activeChar.maxHp, activeChar.hp + healVal);
        log(`${activeChar ? activeChar.name : affKey} recuperou ${healVal} HP!`, 'l-heal');
    }
    else if(ef.type === 'freeze_half') {
        player.energy = Math.max(0, player.energy - 50);
        log(` Congelamento! ${activeChar ? activeChar.name : affKey} perdeu 50 de Energia!`, 'l-dmg');
    }
    else if(ef.type === 'freeze_total') {
        player.energy = 0;
        log(` Congelamento Total! Energia de ${activeChar ? activeChar.name : affKey} foi a zero!`, 'l-dmg');
    }
    else if(ef.type === 'stat_mod') {
        if (!player.buffs) player.buffs = { atk: 0, crit: 0, eva: 0 };
        if (player.buffs[ef.stat] === undefined) player.buffs[ef.stat] = 0;

        if(ef.val > 0 && player.status?.buffBlock) {
            log(` ${activeChar ? activeChar.name : affKey} não pode receber buffs (Limitação)!`, 'text-dim');
            return;
        }
        player.buffs[ef.stat] += ef.val;
        log(`${ef.val > 0 ? "Aumentou" : "Reduziu"} ${ef.stat.toUpperCase()} da equipe de ${activeChar ? activeChar.name : affKey}!`, ef.val > 0 ? "l-buff" : "l-dmg");
        
        let durMs = ef.duration ? (ef.duration < 100 ? ef.duration * 1000 : ef.duration) : 0;
        if(durMs > 0) {
            setTimeout(() => {
                if(state.running) {
                    if (state[affKey]?.buffs) state[affKey].buffs[ef.stat] -= ef.val;
                    log(`Buff/Debuff de ${ef.stat} expirou em ${activeChar ? activeChar.name : affKey}.`, 'text-dim');
                    sendSync(); render();
                }
            }, durMs);
        } else {
            if(!player.consumables) player.consumables = [];
            player.consumables.push({ stat: ef.stat, val: ef.val });
        }
    }
    else if(ef.type === 'status_set') {
        if (!player.status) player.status = {};
        player.status[ef.status] = ef.val; 
        let msgMap = { 'stunned': 'está ATORDOADA ⛔!', 'cursed': 'foi AMALDIÇOADA ☠️!', 'vulnerable': 'está VULNERÁVEL 💔!', 'weak': `está com FRAQUEZA 📉!`, 'shield': 'ativou um ESCUDO 🛡️!', 'haste': 'está com PRESSA ⚡!', 'buffBlock': 'sofreu LIMITAÇÃO 🚫!', 'switchBlock': 'sofreu RESTRIÇÃO ⛓️!', 'counter': 'entrou em POSTURA DE CONTRA-ATAQUE ⚔️!' };
        log(`A equipe de ${activeChar ? activeChar.name : affKey} ${msgMap[ef.status] || 'atualizou status.'}`, ef.status === 'shield' || ef.status === 'haste' ? 'l-buff' : 'l-dmg');
        
        applyTimedStatus(affKey, ef.status, ef.val, ef.duration);
    }
    else if(ef.type === 'energy_gain') {
        let val = Number(ef.value ?? ef.val ?? 0);
        player.energy = Math.min(100, player.energy + val);
        log(`⚡ ${activeChar ? activeChar.name : affKey} ganhou ${val} de Energia!`, 'l-buff');
    }
}