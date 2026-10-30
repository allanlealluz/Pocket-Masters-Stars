import { state, ctx } from './state.js';
import { log, render } from './ui.js';
import { sendSync } from './network.js';
import { applyEffect, checkDeath } from './combat.js';

// ===== AJUSTES DE BALANCEAMENTO =====
const TICK_MS = 33;               
export const PASSIVE_FULL_MS = 60000; 
export const BATTERY_CHARGE = 10;

const myKey = () => (ctx.myRole === 'host' ? 'p1' : 'p2');
const otherKey = (k) => (k === 'p1' ? 'p2' : 'p1');

const periodicAcc = { p1: 0, p2: 0 };

// ===== CATÁLOGO DE COMPORTAMENTOS =====
export const AUX_DEFS = {
    reator_turbo: {
        chargeTime: 45000, 
        duration: 15000,
        energyMult: 2
    },

    pulso_sombrio: {
        chargeTime: 60000, 
        duration: 20000,
        interval: 5000,
        onInterval(key, enemyKey) {
            const me = state[key], foe = state[enemyKey];
            const attacker = me.team[me.activeIdx];
            const victim = foe.team[foe.activeIdx];
            if (!attacker || !victim || victim.hp <= 0) return;

            const dmg = Math.max(2, Math.floor(attacker.atk * 0.25));
            const before = foe.team.map(c => c.hp > 0);
            victim.hp -= dmg;
            log(`🕯️ Pulso Sombrio atingiu ${victim.name} por ${dmg} de dano!`, 'l-dmg');
            applyEffect({ type: 'status_set', status: 'cursed', val: true, duration: 6000, target: 'enemy' }, key, enemyKey);
            checkDeath(foe, enemyKey, before);
        }
    },

    nucleo_vital: {
        chargeTime: 50000, // 50 segundos
        duration: 16000,
        interval: 2000,
        onInterval(key) {
            const me = state[key];
            const c = me.team[me.activeIdx];
            if (c && c.hp > 0) c.hp = Math.min(c.maxHp, c.hp + 3);
        }
    },

    escudo_reserva: {
        chargeTime: 40000, // 40 segundos
        instant: true,
        onUse(key, enemyKey) {
            applyEffect({ type: 'heal', value: 10, target: 'self' }, key, enemyKey);
            // Corrigido: duração ajustada de 2ms para 6000ms (6s)
            applyEffect({ type: 'status_set', status: 'shield', val: true, duration: 6000, target: 'self' }, key, enemyKey);
        }
    },

    espada_renegado: {
        chargeTime: 75000, // 75 segundos
        duration: 20000,
        defMult: 0.7,      // Reduz todo o dano sofrido em 30%
        interval: 5000,
        onInterval(key, enemyKey) {
            const me = state[key], foe = state[enemyKey];
            const attacker = me.team[me.activeIdx];
            const victim = foe.team[foe.activeIdx];
            if (!attacker || !victim || victim.hp <= 0) return;

            const dmg = Math.max(5, Math.floor(attacker.atk * 0.40));
            const before = foe.team.map(c => c.hp > 0);
            victim.hp -= dmg;
            log(`🗡️ Espada do Renegado retalia! ${victim.name} recebeu ${dmg} de dano!`, 'l-dmg');
            checkDeath(foe, enemyKey, before);
        }
    },

    diario_de_deus: {
        chargeTime: 90000, // 90 segundos (mais demorado devido ao poder)
        duration: 15000,
        atkMult: 1.35,     // Aumenta todo o dano causado em +35%
        interval: 3000,
        onInterval(key) {
            const me = state[key];
            const c = me.team[me.activeIdx];
            if (!c || c.hp <= 0) return;

            // Cura a cada 3s
            c.hp = Math.min(c.maxHp, c.hp + 5);

            // Limpa status negativos do personagem ativo
            if (c.status) {
                ['cursed', 'poisoned', 'burn', 'slow', 'bleed'].forEach(st => {
                    delete c.status[st];
                });
            }
            log(`📖 Diário de Deus curou e purificou ${c.name}!`, 'l-buff');
        }
    }
};

// Cria o objeto que vai dentro de state.pX.aux
export function makeAux(data) {
    if (!data || !AUX_DEFS[data.id]) return null;
    return { id: data.id, name: data.name, icon: data.icon, desc: data.desc, charge: 0, active: false };
}

// ----- GETTERS PARA CÁLCULO DE ATRIBUTOS -----
export function getEnergyMult(player) {
    const aux = player?.aux;
    if (!aux || !aux.active) return 1;
    return (AUX_DEFS[aux.id] && AUX_DEFS[aux.id].energyMult) || 1;
}

export function getAuxAtkMult(player) {
    const aux = player?.aux;
    if (!aux || !aux.active) return 1;
    return (AUX_DEFS[aux.id] && AUX_DEFS[aux.id].atkMult) || 1;
}

export function getAuxDefMult(player) {
    const aux = player?.aux;
    if (!aux || !aux.active) return 1;
    return (AUX_DEFS[aux.id] && AUX_DEFS[aux.id].defMult) || 1;
}

// Chamado a cada tick do loop principal
export function tickAux() {
    ['p1', 'p2'].forEach(key => {
        const player = state[key];
        const aux = player.aux;
        if (!aux) return;
        const def = AUX_DEFS[aux.id];
        if (!def) return;
        if (player.team.every(c => c.hp <= 0)) return;

        const isOwner = key === myKey();

        if (aux.active) {
            const duration = def.duration || 10000;
            aux.charge = Math.max(0, aux.charge - (100 / duration) * TICK_MS);

            if (isOwner && def.interval && def.onInterval) {
                periodicAcc[key] += TICK_MS;
                if (periodicAcc[key] >= def.interval) {
                    periodicAcc[key] -= def.interval;
                    def.onInterval(key, otherKey(key));
                    sendSync();
                }
            }

            if (aux.charge <= 0) {
                aux.active = false;
                aux.charge = 0;
                periodicAcc[key] = 0;
                if (isOwner) { 
                    log(`${aux.icon} ${aux.name} se esgotou.`, 'text-dim'); 
                    sendSync(); 
                }
            }
        } else if (aux.charge < 100) {
            // Recarga individual por auxiliar baseada na propriedade chargeTime
            const fullMs = def.chargeTime || PASSIVE_FULL_MS;
            aux.charge = Math.min(100, aux.charge + (100 / fullMs) * TICK_MS);
        }
    });
}

// Bateria coletada
export function addAuxCharge(pKey, amount) {
    const aux = state[pKey].aux;
    if (!aux) return;
    aux.charge = Math.min(100, aux.charge + amount);
    log(`🔋 Bateria! ${aux.name} +${amount}%`, 'l-buff');
}

// Usar auxiliar ao clicar
export function useAux(pKey) {
    if (!state.running) return;
    if (pKey !== myKey()) return;

    const player = state[pKey];
    const aux = player.aux;
    if (!aux || aux.active || aux.charge < 100) return;

    const def = AUX_DEFS[aux.id];
    if (!def) return;
    const enemyKey = otherKey(pKey);

    if (def.instant) {
        aux.charge = 0;
        log(`${aux.icon} ${aux.name} ativado!`, 'l-buff');
        def.onUse(pKey, enemyKey);
    } else {
        aux.active = true;
        periodicAcc[pKey] = 0;
        log(`${aux.icon} ${aux.name} ATIVADO!`, 'l-buff');
    }

    sendSync(); 
    render();
}

window.useAux = useAux;