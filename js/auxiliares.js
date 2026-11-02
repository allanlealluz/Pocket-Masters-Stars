import { log, render } from './ui.js';
import { sendSync } from './network.js';
import { state, ctx, guardDmg } from './state.js';
import { applyEffect, applyTimedStatus, checkDeath, interruptChannel } from './combat.js';
import { BUFF_STATUS, buffsBlockedOn } from './combat-status.js';
import { spawnLootBox } from './combat-drops.js';

export const PASSIVE_FULL_MS = 60000;   
export const BATTERY_CHARGE = 10;      
const MAX_DT = 200;                 

const CLEANSE_DEFAULT = ['cursed', 'stunned', 'vulnerable', 'weak', 'toxic', 'poisoned', 'burn', 'slow', 'bleed', 'buffBlock', 'switchBlock'];

const otherKey = (k) => (k === 'p1' ? 'p2' : 'p1');
const myKey = () => (ctx.myRole === 'host' ? 'p1' : 'p2');
const activeOf = (key) => state[key]?.team?.[state[key].activeIdx];
const asList = (v) => (Array.isArray(v) ? v.filter(e => e && typeof e === 'object') : []);
const sec = (v) => (Number(v) > 0 ? Number(v) * 1000 : 0);

// ----- CRIAÇÃO E NORMALIZAÇÃO DE DEFINIÇÃO -----
export function normalizeDef(d) {
    if (!d) return { chargeMs: PASSIVE_FULL_MS, durationMs: 0, passive: {}, onUse: [], onEvent: [], tick: null };
    const t = d.onTick || {};
    const tickEffects = asList(t.effects);
    return {
        chargeMs: sec(d.chargeTime) || PASSIVE_FULL_MS,
        durationMs: sec(d.duration),
        passive: d.passive && typeof d.passive === 'object' ? d.passive : {},
        onUse: asList(d.onUse),
        onEvent: asList(d.onEvent),   // antes não era copiado, então triggerAuxEvent nunca achava nada
        tick: sec(t.every) && tickEffects.length ? { everyMs: sec(t.every), effects: tickEffects } : null
    };
}

export function makeAux(data) {
    if (!data || !data.id) return null;
    return {
        id: data.id, 
        name: data.name || data.id, 
        icon: data.icon || '🔧', 
        desc: data.desc || '',
        def: data.def && typeof data.def === 'object' ? data.def : normalizeDef(data),
        charge: data.charge ?? 0, 
        active: data.active ?? false, 
        elapsed: data.elapsed ?? 0, 
        ticksDone: data.ticksDone ?? 0
    };
}

// ----- MODIFICADORES PASSIVOS -----
// Aceita número ou `true` (true vale 1). Antes só número passava, então
// "blockEnemyBuffs": true nunca ligava.
function passive(player, name, fallback) {
    const aux = player && player.aux;
    if (!aux || !aux.active || !aux.def) return fallback;
    const v = aux.def.passive ? aux.def.passive[name] : undefined;
    if (typeof v === 'number') return v;
    if (v === true) return 1;
    return fallback;
}
export function getEnergyMult(player) { return passive(player, 'energyRegenMult', 1); }
export function getAuxAtkMult(player) { return passive(player, 'damageDealtMult', 1); }
export function getAuxDefMult(player) { return passive(player, 'damageTakenMult', 1); }
export function getReflectPct(player) { return passive(player, 'reflectPercent', 0); }
export function getLifestealPct(player) { return passive(player, 'lifestealPercent', 0); }
// true quando o auxiliar ATIVO deste jogador faz todos os ataques dele acertarem (ignora esquiva)
export function hasSureHit(player) { return passive(player, 'guaranteedHit', 0) > 0; }
// true quando o auxiliar ATIVO deste jogador impede o oponente de receber buffs
export function blocksEnemyBuffs(player) { return passive(player, 'blockEnemyBuffs', 0) > 0; }

// Ajuste de ATK vindo de auxiliares, calculado em tempo real (sem timers):
//   + atkBonus do próprio auxiliar (é um buff: some se os buffs estiverem bloqueados)
//   - enemyAtkPenalty do auxiliar do inimigo (é um nerf: sempre vale)
export function auxAtkDelta(me, foe) {
    const blocked = !!(me?.status?.buffBlock || blocksEnemyBuffs(foe));
    const bonus = blocked ? 0 : passive(me, 'atkBonus', 0);
    return bonus - passive(foe, 'enemyAtkPenalty', 0);
}

// ----- EXECUÇÃO DE EFEITOS DE AUXILIARES -----
// tickNo: número do tick atual (1, 2, 3...). Um efeito com "nth": N só roda a cada N ticks.
function runEffects(effects, ownerKey, aux, tickNo) {
    if (!Array.isArray(effects)) return;
    effects.forEach(ef => {
        if (ef.nth && tickNo && tickNo % ef.nth !== 0) return;
        runEffect(ef, ownerKey, aux);
    });
}

// Duração do JSON: > 100 já está em ms, senão está em segundos (padrão 5s)
const durToMs = (d) => (d ? (d > 100 ? d : d * 1000) : 5000);

function runEffect(ef, ownerKey, aux) {
    if (!state.running || !ef) return;
    const foeKey = otherKey(ownerKey);
    // Quem recebe quando o JSON não diz "target": dano e nerf de ataque -> inimigo; o resto -> dono
    const side = ef.target || ((ef.type === 'damage' || ef.type === 'atk_reduction') ? 'enemy' : 'self');
    const targetKey = side === 'self' ? ownerKey : foeKey;
    const owner = state[ownerKey], target = state[targetKey];
    const ownerChar = activeOf(ownerKey), targetChar = activeOf(targetKey);
    if (!ownerChar || !targetChar) return;
    if (targetKey !== ownerKey) interruptChannel(targetKey, 'atingido');
    const say = (msg, cls) => { if (ef.log !== false) log(msg, cls); };
    const tag = `${aux.icon || '🔧'} ${aux.name || ''}`;

    switch (ef.type) {
        case 'damage': {
            // "aoe": true acerta todos os vivos da equipe alvo (o dano de cada um é o mesmo)
            const victims = ef.aoe
                ? target.team.filter(c => c.hp > 0)
                : (targetChar.hp > 0 ? [targetChar] : []);
            if (!victims.length) return;

            const atk = ownerChar.atk + (owner.buffs?.atk || 0) + auxAtkDelta(owner, target);
            let dmg = Math.floor(atk * (ef.atkPercent || 0) / 100) + (ef.value || 0);
            dmg *= getAuxAtkMult(owner) * getAuxDefMult(target);
            if (target.status?.vulnerable) dmg *= 1.5;
            dmg = Math.max(ef.min ?? 1, Math.floor(dmg));

            // Mesmo comportamento do dealDirectDamage: escudo bloqueia tudo e quebra.
            // "pierce": true faz o efeito ignorar o escudo.
            if (target.status?.shield && !ef.pierce) {
                target.status.shield = false;
                say(`🛡️ O escudo de ${targetChar.name} bloqueou ${tag} e quebrou!`, 'l-heal');
                break;
            }

            dmg = guardDmg(target, dmg);
            const before = target.team.map(c => c.hp > 0);
            victims.forEach(v => { v.hp -= dmg; });
            say(`${tag}: ${victims.length > 1 ? 'a equipe inimiga' : targetChar.name} sofreu ${dmg} de dano!`, 'l-dmg');
            checkDeath(target, targetKey, before);
            break;
        }
        case 'heal': {
            if (targetChar.hp <= 0) return;
            const amount = Math.floor(targetChar.atk * (ef.atkPercent || 0) / 100) + (ef.value || 0);
            targetChar.hp = Math.min(targetChar.maxHp, targetChar.hp + amount);
            say(`${tag}: ${targetChar.name} recuperou ${amount} HP!`, 'l-heal');
            break;
        }
        case 'status':
        case 'status_set': {
            const st = ef.status;
            if (!st) break;
            // status de buff (escudo, pressa, guarda, contra-ataque) também respeitam o bloqueio
            if (BUFF_STATUS.has(st) && buffsBlockedOn(targetKey)) {
                say(`🚫 ${tag}: buff bloqueado em ${targetChar.name}!`, 'l-dmg');
                break;
            }
            const val = ef.value !== undefined ? ef.value : (ef.val !== undefined ? ef.val : true);
            applyTimedStatus(targetKey, st, val, durToMs(ef.duration));
            break;
        }
        case 'cleanse': {
            let cleaned = false;
            (ef.statuses || CLEANSE_DEFAULT).forEach(st => {
                if (st === 'toxic') {
                    if (targetChar.isToxic) { targetChar.isToxic = false; targetChar.toxicTicks = 0; cleaned = true; }
                } else if (target.status && target.status[st]) {
                    target.status[st] = typeof target.status[st] === 'number' ? 0 : false;
                    cleaned = true;
                }
            });
            if (cleaned) say(`${tag} purificou ${targetChar.name}!`, 'l-buff');
            break;
        }
        case 'energy':
        case 'energy_gain': {
            const v = Number(ef.value ?? ef.val ?? 0);
            if (v > 0 && buffsBlockedOn(targetKey)) {
                say(`🚫 ${tag}: ganho de energia bloqueado em ${targetChar.name}!`, 'l-dmg');
                break;
            }
            target.energy = Math.max(0, Math.min(100, target.energy + v));
            say(`${tag}: energia de ${targetChar.name} ${v >= 0 ? '+' : ''}${v}!`, v >= 0 ? 'l-buff' : 'l-dmg');
            break;
        }
        // Buff/nerf genérico de atributo. O sinal do valor decide o alvo quando não há "target":
        // positivo -> dono (buff), negativo -> inimigo (nerf).
        case 'stat':
        case 'stat_mod':
        case 'buff': {
            const v = Number(ef.value ?? ef.val ?? 0);
            applyEffect({
                type: 'stat_mod',
                stat: ef.stat || 'atk',
                val: v,
                duration: durToMs(ef.duration),
                target: ef.target || (v < 0 ? 'enemy' : 'self')
            }, ownerKey, foeKey);
            break;
        }
        // Atalhos: o applyEffect já resolve sinal e alvo
        // (atk_reduction vira valor NEGATIVO no inimigo; os boosts viram positivos no dono).
        case 'atk_boost':
        case 'crit_boost':
        case 'eva_boost':
        case 'atk_reduction':
        case 'crit_double': {
            applyEffect({
                ...ef,
                target: ef.target || (ef.type === 'atk_reduction' ? 'enemy' : 'self')
            }, ownerKey, foeKey);
            break;
        }
        case 'box': {
            const n = Math.max(1, Number(ef.count) || 1);
            for (let i = 0; i < n; i++) spawnLootBox(ownerKey, true);
            break;
        }
        default:
            applyEffect(ef, ownerKey, foeKey);
            break;
    }
}

// ----- LOOP DE CARGA/DURAÇÃO -----
let lastTickAt = 0;
export function getCritChanceMult(player) {
    return passive(player, 'critChanceMult', 1);
}

export function getCounterPct(player) {
    return passive(player, 'counterPercent', 0);
}

export function triggerAuxEvent(eventName, ownerKey) {
    if (!state.running) return;

    const player = state[ownerKey];
    const aux = player?.aux;

    if (!aux?.active || !aux.def) return;

    const effects = asList(aux.def.onEvent)
        .filter(ef => ef.event === eventName);

    if (!effects.length) return;

    effects.forEach(ef => {
        const effect = { ...ef };
        delete effect.event;
        runEffect(effect, ownerKey, aux);
    });
}

export function tickAux() {
    if (ctx.myRole !== 'host') return;
    const now = performance.now();
    const dt = lastTickAt ? Math.min(now - lastTickAt, MAX_DT) : 33;
    lastTickAt = now;

    ['p1', 'p2'].forEach(key => {
        const player = state[key];
        if (!player) return;
        const aux = player.aux;
        if (!aux) return;
        if (!aux.def && aux.id) aux.def = normalizeDef(aux);
        if (!aux.def) return;
        if (player.team.every(c => c.hp <= 0)) return;

        const def = aux.def;

        if (aux.active) {
            aux.elapsed = (aux.elapsed || 0) + dt;

            if (def.tick) {
                const maxTicks = Math.floor(def.durationMs / def.tick.everyMs);
                const due = Math.min(Math.floor(aux.elapsed / def.tick.everyMs), maxTicks);
                let fired = false;
                while ((aux.ticksDone || 0) < due && state.running) {
                    aux.ticksDone = (aux.ticksDone || 0) + 1;
                    runEffects(def.tick.effects, key, aux, aux.ticksDone);
                    fired = true;
                }
                if (fired) sendSync();
            }

            if (aux.elapsed >= def.durationMs) {
                aux.active = false; aux.charge = 0; aux.elapsed = 0; aux.ticksDone = 0;
                log(`${aux.icon} ${aux.name} se esgotou.`, 'text-dim');
                sendSync();
            } else {
                aux.charge = 100 * (1 - aux.elapsed / def.durationMs);
            }
        } else if (aux.charge < 100) {
            aux.charge = Math.min(100, aux.charge + (100 / def.chargeMs) * dt);
        }
    });
}

// ----- RECARGA DE BATERIA -----
export function addAuxCharge(pKey, amount) {
    const player = state[pKey];
    if (!player) return;
    const aux = player.aux;
    if (!aux) return;
    if (!aux.def && aux.id) aux.def = normalizeDef(aux);
    if (!aux.def) return;

    if (aux.active) {
        const D = aux.def.durationMs;
        aux.elapsed = Math.max(0, (aux.elapsed || 0) - D * amount / 100);
        if (aux.def.tick) aux.ticksDone = Math.min(aux.ticksDone || 0, Math.floor(aux.elapsed / aux.def.tick.everyMs));
        aux.charge = Math.min(100, 100 * (1 - aux.elapsed / D));
    } else {
        aux.charge = Math.min(100, aux.charge + amount);
    }
    log(`🔋 Bateria! ${aux.name} +${amount}%`, 'l-buff');
}

// ----- ATIVAÇÃO DO AUXILIAR -----
export function activateAux(pKey) {
    if (!state.running) return;
    const player = state[pKey];
    if (!player) return;

    if (player.aux && !player.aux.def) {
        player.aux.def = normalizeDef(player.aux);
    }

    const aux = player.aux;
    if (!aux || !aux.def || aux.active || aux.charge < 100) return;
    if (player.team.every(c => c.hp <= 0)) return;

    if (aux.def.durationMs > 0) {
        aux.active = true; aux.elapsed = 0; aux.ticksDone = 0;
        log(`${aux.icon} ${aux.name} ATIVADO!`, 'l-buff');
    } else {
        aux.charge = 0;
        log(`${aux.icon} ${aux.name} ativado!`, 'l-buff');
    }
    runEffects(aux.def.onUse, pKey, aux);
    sendSync();
    render();
}

export function useAux(pKey) {
    if (!state.running) return;
    const playerKey = pKey || myKey();
    if (playerKey !== myKey()) return;

    if (ctx.myRole === 'host') { 
        activateAux(playerKey); 
        return; 
    }

    const aux = state[playerKey]?.aux;
    if (!aux || aux.active || aux.charge < 100) return;
    if (ctx.conn && ctx.conn.open) ctx.conn.send({ type: 'USE_AUX', pKey: playerKey });
}

window.useAux = useAux;
window.activateAux = activateAux;