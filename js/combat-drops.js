import { state, ctx } from './state.js';
import { log, render } from './ui.js';
import { sendSync } from './network.js';
import { addAuxCharge, BATTERY_CHARGE } from './auxiliares.js';
import { applyEffect } from './combat-status.js';

const BOX_CHANCE = 1 / 5;     
const BATTERY_CHANCE = 0.25;   
const DROP_TIMER_MS = 4000;   

function pushDrop(pKey, kind) {
    if (!state.boxes) state.boxes = [];
    state.boxes.push({
        id: Date.now() + Math.random(), owner: pKey, kind: kind, timer: DROP_TIMER_MS,
        x: Math.floor(Math.random() * 80) + 10, y: Math.floor(Math.random() * 60) + 20
    });
}

export function spawnLootBox(pKey, isCrit) {
    if (!isCrit && Math.random() >= BOX_CHANCE) return;
    pushDrop(pKey, 'box');
    log(`🎁 Uma Caixa Surpresa apareceu para a equipe ${pKey === 'p1' ? 'AZUL' : 'VERMELHA'}!`, 'l-buff');
}

export function spawnBattery(pKey) {
    const aux = state[pKey]?.aux;
    if (!aux) return;
    if (!aux.active && aux.charge >= 100) return;
    if (Math.random() >= BATTERY_CHANCE) return;
    pushDrop(pKey, 'battery');
    log(`🔋 Uma Bateria apareceu para a equipe ${pKey === 'p1' ? 'AZUL' : 'VERMELHA'}!`, 'l-buff');
}

// forceKey: usado pela IA para pegar as caixas do p2
export function clickBox(boxId, forceKey) {
    if (!state.running) return;
    let boxIdx = state.boxes.findIndex(b => b.id === boxId);
    if (boxIdx === -1) return;
    let box = state.boxes[boxIdx];
    let myKey = forceKey || (ctx.myRole === 'host' ? 'p1' : 'p2');
    if (box.owner !== myKey) return;

    state.boxes.splice(boxIdx, 1);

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
            { type: 'status_set', status: 'shield', val: true, duration: 5000, target: 'self' }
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

window.clickBox = clickBox;