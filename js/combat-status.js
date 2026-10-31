import { state, ctx, freshStatus } from './state.js';
import { log, render, showGameOver } from './ui.js';
import { sendSync } from './network.js';
import { summonPuppet, tickSummons } from './combat-summon.js';
import { dealDirectDamage, checkDeath } from './combat.js';
import { blocksEnemyBuffs } from './auxiliares.js';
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

// Cancela a skill roxa que está sendo carregada (ou já carregada)
// Se quiser que uma skill PRONTA não cancele ao ser atingida, adicione: if (ch.ready) return false;
export function interruptChannel(playerKey, why = 'atingido') {
    const player = state[playerKey];
    const ch = player?.status?.channel;
    if (!ch) return false;
    player.status.channel = null;
    const c = player.team[player.activeIdx];
    log(`💢 ${ch.name} de ${c ? c.name : playerKey} foi INTERROMPIDA (${why})!`, 'l-dmg');
    return true;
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
                    currentPlayer.status = freshStatus();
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

    // ----- NOVOS ATALHOS -----
    // "drain" sem value/atkPercent é só um modificador de skill de dano (tratado em clickSkill)
    if (ef.type === 'drain' && ef.value === undefined && ef.atkPercent === undefined) return;
    if (ef.type === 'status_set' && ef.status === 'toxic') {
        ef = { type: 'toxic', target: ef.target || 'enemy', duration: ef.duration, value: typeof ef.value === 'number' ? ef.value : undefined };
    }
    if (ef.type === 'guard') ef = { type: 'status_set', status: 'guard', val: (ef.value > 0 && ef.value < 1) ? ef.value : true, duration: (ef.duration || 5) * 1000, target: ef.target || 'self' };
    if (ef.type === 'haste') ef = { type: 'status_set', status: 'haste', val: true, duration: (ef.duration || 5) * 1000, target: ef.target || 'self' };
    if (ef.type === 'summon') ef = { ...ef, target: 'self' };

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
    const nameOf = activeChar ? activeChar.name : affKey;

    // Qualquer efeito vindo do inimigo cancela a skill roxa em carga
    if (affKey !== actorKey) interruptChannel(affKey, 'efeito inimigo');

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

        const foeOfTarget = state[affKey === 'p1' ? 'p2' : 'p1'];
        if(ef.val > 0 && (player.status?.buffBlock || blocksEnemyBuffs(foeOfTarget))) {
        player.buffs[ef.stat] += ef.val;
        log(`${ef.val > 0 ? "Aumentou" : "Reduziu"} ${ef.stat.toUpperCase()} da equipe de ${activeChar ? activeChar.name : affKey}!`, ef.val > 0 ? "l-buff" : "l-dmg");
        }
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
        let msgMap = { 'stunned': 'está ATORDOADA ⛔!', 'cursed': 'foi AMALDIÇOADA ☠️!', 'vulnerable': 'está VULNERÁVEL 💔!', 'weak': `está com FRAQUEZA 📉!`, 'shield': 'ativou um ESCUDO 🛡️!', 'haste': 'está com PRESSA ⚡!', 'buffBlock': 'sofreu LIMITAÇÃO 🚫!', 'switchBlock': 'sofreu RESTRIÇÃO ⛓️!', 'counter': 'entrou em POSTURA DE CONTRA-ATAQUE ⚔️!', 'guard': 'ergueu a GUARDA 🛡️ (dano pela metade)!' };
        log(`A equipe de ${activeChar ? activeChar.name : affKey} ${msgMap[ef.status] || 'atualizou status.'}`, ['shield', 'haste', 'guard'].includes(ef.status) ? 'l-buff' : 'l-dmg');

        applyTimedStatus(affKey, ef.status, ef.val, ef.duration);
    }
    else if(ef.type === 'energy_gain') {
        let val = Number(ef.value ?? ef.val ?? 0);
        player.energy = Math.min(100, player.energy + val);
        log(`⚡ ${activeChar ? activeChar.name : affKey} ganhou ${val} de Energia!`, 'l-buff');
    }
    // ----- NOVOS EFEITOS -----
    else if(ef.type === 'toxic') {
        // Forma avulsa (skill sem dano): value = dano por segundo, duration = segundos
        const dot = Math.max(1, Number(ef.value ?? 1));
        const ticks = (ef.duration && ef.duration > 100) ? Math.floor(ef.duration / 1000) : (ef.duration || 5);
        applyToxic(affKey, player.activeIdx, dot, ticks);
    }
    else if(ef.type === 'shock') {
        player.status.shock = {
            timeLeft: (ef.duration || 5) * 1000,   // duração total (s)
            every: (ef.every || 2) * 1000,         // intervalo entre pulsos (s)
            acc: 0,
            lock: (ef.lock ?? 1) * 1000,           // quanto tempo a barra trava a cada pulso (s)
            dmg: ef.damage ?? 1
        };
        log(`🔌 ${nameOf} levou um CHOQUE! (${ef.duration || 5}s)`, 'l-dmg');
    }
    else if(ef.type === 'drain') {
        // Forma avulsa: causa dano e cura o atacante em 'percent'% (padrão 50%) do dano causado
        const actor = state[actorKey];
        const actorChar = actor?.team[actor.activeIdx];
        if (!actorChar) return;
        const atk = actorChar.atk + (actor.buffs?.atk || 0);
        const raw = Math.max(1, Math.floor(atk * (ef.atkPercent || 0) / 100) + (ef.value || 0));
        const dealt = dealDirectDamage(actorKey, affKey, raw, '🩸 Dreno');
        if (dealt > 0) {
            const heal = Math.max(1, Math.floor(dealt * (ef.percent ?? 50) / 100));
            actorChar.hp = Math.min(actorChar.maxHp, actorChar.hp + heal);
            log(`🩸 ${actorChar.name} drenou ${heal} HP!`, 'l-heal');
        }
    }
    else if(ef.type === 'summon') {
        summonPuppet(actorKey, ef);
    }
}

// Roda no loop de 33ms (só o host): choque e tempo de vida dos bonecos
export function tickStatuses(dt) {
    if (ctx.myRole !== 'host' || !state.running) return;
    tickSummons(dt);

    ['p1', 'p2'].forEach(key => {
        const p = state[key];
        const sh = p?.status?.shock;
        if (!sh || !state.running) return;

        sh.timeLeft -= dt;
        sh.acc += dt;

        if (sh.acc >= sh.every) {
            sh.acc -= sh.every;
            const c = p.team[p.activeIdx];
            if (c && c.hp > 0) {
                const before = p.team.map(x => x.hp > 0);
                c.hp -= sh.dmg;
                p.status.shockLock = sh.lock;
                log(`⚡ CHOQUE! ${c.name} sofreu ${sh.dmg} de dano e a barra travou!`, 'l-dmg');
                checkDeath(p, key, before);
            }
        }

        if (p.status.shock === sh && sh.timeLeft <= 0) {
            p.status.shock = null;
            log(`🔌 O choque na equipe ${key === 'p1' ? 'AZUL' : 'VERMELHA'} acabou.`, 'text-dim');
        }
    });
}