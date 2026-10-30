
import { state, ctx } from './state.js';
import { log, render } from './ui.js';
import { sendSync } from './network.js';
import { applyEffect, applyTimedStatus, checkDeath } from './combat.js';

export const PASSIVE_FULL_MS = 60000;   
export const BATTERY_CHARGE = 10;      
const MAX_DT = 200;                 

const CLEANSE_DEFAULT = ['cursed', 'stunned', 'vulnerable', 'weak', 'toxic'];

const otherKey = (k) => (k === 'p1' ? 'p2' : 'p1');
const myKey = () => (ctx.myRole === 'host' ? 'p1' : 'p2');
const activeOf = (key) => state[key].team[state[key].activeIdx];
const asList = (v) => (Array.isArray(v) ? v.filter(e => e && typeof e === 'object') : []);
const sec = (v) => (Number(v) > 0 ? Number(v) * 1000 : 0);

// ----- CRIAÇÃO: converte o item do JSON em auxiliar de jogo -----
function normalizeDef(d) {
    const t = d.onTick || {};
    const tickEffects = asList(t.effects);
    return {
        chargeMs: sec(d.chargeTime) || PASSIVE_FULL_MS,
        durationMs: sec(d.duration),                       // 0 = instantâneo
        passive: d.passive && typeof d.passive === 'object' ? d.passive : {},
        onUse: asList(d.onUse),
        tick: sec(t.every) && tickEffects.length ? { everyMs: sec(t.every), effects: tickEffects } : null
    };
}

export function makeAux(data) {
    if (!data || !data.id) return null;
    return {
        id: data.id, name: data.name || data.id, icon: data.icon || '🔧', desc: data.desc || '',
        def: normalizeDef(data),
        charge: 0, active: false, elapsed: 0, ticksDone: 0
    };
}

// ----- MODIFICADORES PASSIVOS (lidos pelo combate e pela regen) -----
function passive(player, name, fallback) {
    const aux = player && player.aux;
    if (!aux || !aux.active || !aux.def) return fallback;
    const v = aux.def.passive[name];
    return typeof v === 'number' ? v : fallback;
}
export function getEnergyMult(player) { return passive(player, 'energyRegenMult', 1); }
export function getAuxAtkMult(player) { return passive(player, 'damageDealtMult', 1); }
export function getAuxDefMult(player) { return passive(player, 'damageTakenMult', 1); }
export function getReflectPct(player) { return passive(player, 'reflectPercent', 0); }

// ----- EXECUÇÃO DE EFEITOS -----
function runEffects(effects, ownerKey, aux) {
    effects.forEach(ef => runEffect(ef, ownerKey, aux));
}

function runEffect(ef, ownerKey, aux) {
    if (!state.running) return;
    const foeKey = otherKey(ownerKey);
    const side = ef.target || (ef.type === 'damage' ? 'enemy' : 'self');
    const targetKey = side === 'self' ? ownerKey : foeKey;
    const owner = state[ownerKey], target = state[targetKey];
    const ownerChar = activeOf(ownerKey), targetChar = activeOf(targetKey);
    if (!ownerChar || !targetChar) return;
    const say = (msg, cls) => { if (ef.log !== false) log(msg, cls); };
    const tag = `${aux.icon} ${aux.name}`;

    switch (ef.type) {
        case 'damage': {
            if (targetChar.hp <= 0) return;
            const atk = ownerChar.atk + (owner.buffs.atk || 0);
            let dmg = Math.floor(atk * (ef.atkPercent || 0) / 100) + (ef.value || 0);
            dmg *= getAuxAtkMult(owner) * getAuxDefMult(target);
            dmg = Math.max(ef.min ?? 1, Math.floor(dmg));
            const before = target.team.map(c => c.hp > 0);
            targetChar.hp -= dmg;
            say(`${tag}: ${targetChar.name} sofreu ${dmg} de dano!`, 'l-dmg');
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
        case 'status': {
            if (!ef.status) return;
            const val = ef.value !== undefined ? ef.value : true;
            applyTimedStatus(targetKey, ef.status, val, (ef.duration || 1) * 1000);
            break;
        }
        case 'cleanse': {
            let cleaned = false;
            (ef.statuses || CLEANSE_DEFAULT).forEach(st => {
                if (st === 'toxic') {
                    if (targetChar.isToxic) { targetChar.isToxic = false; targetChar.toxicTicks = 0; cleaned = true; }
                } else if (target.status[st]) {
                    target.status[st] = typeof target.status[st] === 'number' ? 0 : false;
                    cleaned = true;
                }
            });
            if (cleaned) say(`${tag} purificou ${targetChar.name}!`, 'l-buff');
            break;
        }
        case 'energy': {
            const v = Number(ef.value || 0);
            target.energy = Math.max(0, Math.min(100, target.energy + v));
            say(`${tag}: energia de ${targetChar.name} ${v >= 0 ? '+' : ''}${v}!`, v >= 0 ? 'l-buff' : 'l-dmg');
            break;
        }
        case 'stat': {
            applyEffect({
                type: 'stat_mod', stat: ef.stat, val: Number(ef.value || 0),
                duration: (ef.duration || 0) * 1000, target: side === 'self' ? 'self' : 'enemy'
            }, ownerKey, foeKey);
            break;
        }
        default:
            console.warn('Efeito de auxiliar desconhecido:', ef.type);
    }
}

// ----- LOOP (chamado a cada tick pelo loop do host) -----
let lastTickAt = 0;

export function tickAux() {
    if (ctx.myRole !== 'host') return;   // só o host simula o tempo
    const now = performance.now();
    const dt = lastTickAt ? Math.min(now - lastTickAt, MAX_DT) : 33;
    lastTickAt = now;

    ['p1', 'p2'].forEach(key => {
        const aux = state[key].aux;
        if (!aux || !aux.def) return;
        if (state[key].team.every(c => c.hp <= 0)) return;
        const def = aux.def;

        if (aux.active) {
            aux.elapsed = (aux.elapsed || 0) + dt;

            if (def.tick) {
                const maxTicks = Math.floor(def.durationMs / def.tick.everyMs);
                const due = Math.min(Math.floor(aux.elapsed / def.tick.everyMs), maxTicks);
                let fired = false;
                while ((aux.ticksDone || 0) < due && state.running) {
                    aux.ticksDone = (aux.ticksDone || 0) + 1;
                    runEffects(def.tick.effects, key, aux);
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

// ----- BATERIA -----
export function addAuxCharge(pKey, amount) {
    const aux = state[pKey].aux;
    if (!aux || !aux.def) return;
    if (aux.active) {
        // Ativo: a bateria estende a duração
        const D = aux.def.durationMs;
        aux.elapsed = Math.max(0, (aux.elapsed || 0) - D * amount / 100);
        if (aux.def.tick) aux.ticksDone = Math.min(aux.ticksDone || 0, Math.floor(aux.elapsed / aux.def.tick.everyMs));
        aux.charge = Math.min(100, 100 * (1 - aux.elapsed / D));
    } else {
        aux.charge = Math.min(100, aux.charge + amount);
    }
    log(`🔋 Bateria! ${aux.name} +${amount}%`, 'l-buff');
}

// ----- ATIVAÇÃO -----
// Roda SEMPRE no host (o convidado só pede via mensagem USE_AUX).
export function activateAux(pKey) {
    if (!state.running) return;
    const player = state[pKey];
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
    if (!state.running || pKey !== myKey()) return;
    if (ctx.myRole === 'host') { activateAux(pKey); return; }

    const aux = state[pKey].aux;
    if (!aux || aux.active || aux.charge < 100) return;
    if (ctx.conn && ctx.conn.open) ctx.conn.send({ type: 'USE_AUX' });
}

window.useAux = useAux;