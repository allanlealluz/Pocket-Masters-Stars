// js/engine/drops.js — caixas surpresa e baterias (itens que aparecem na arena por 4s e o dono clica para pegar).
import { normalize, runEffects } from './effects.js';
import { BATTERY_CHARGE } from './auxiliares.js';

const BOX_CHANCE = 1 / 5, BATTERY_CHANCE = 0.25, DROP_MS = 4000;

const BUFFS = [
    { type: 'stat_mod', stat: 'atk', val: 5, duration: 5000, target: 'self' },
    { type: 'stat_mod', stat: 'crit', val: 30, duration: 5000, target: 'self' },
    { type: 'heal', val: 10, target: 'self' },
    { type: 'energy_gain', val: 20, target: 'self' },
    { type: 'status_set', status: 'shield', val: true, duration: 5000, target: 'self' }
].map(normalize);
const DEBUFFS = [
    { type: 'status_set', status: 'stunned', val: true, duration: 3000, target: 'enemy' },
    { type: 'status_set', status: 'vulnerable', val: true, duration: 5000, target: 'enemy' },
    { type: 'status_set', status: 'freeze_total', val: true, duration: 1, target: 'enemy' }
].map(normalize);

export function spawnDrop(b, side, kind) {
    b.drops.push({ id: ++b.dropSeq, owner: side, kind, left: DROP_MS,
        x: 10 + Math.floor(b.rng.next() * 80), y: 20 + Math.floor(b.rng.next() * 60) });
    b.emit('drop', { side, kind });
}

// Chamado depois de toda skill de dano: crítico garante caixa; bateria só se o auxiliar ainda precisa.
export function rollDrops(b, side, crit) {
    if (crit || b.rng.chance(b.arena?.boxChance ?? BOX_CHANCE)) spawnDrop(b, side, 'box');
    const aux = b.player(side).aux;
    if (aux && (aux.active || aux.charge < 100) && b.rng.chance(BATTERY_CHANCE)) spawnDrop(b, side, 'battery');
}

export function claimDrop(b, side, id) {
    if (b.winner) return false;
    const i = b.drops.findIndex(d => d.id === id && d.owner === side);
    if (i < 0) return false;
    const [d] = b.drops.splice(i, 1);
    const P = b.player(side), F = b.foe(side);
    if (d.kind === 'battery') { P.aux?.addCharge(b, P, BATTERY_CHARGE); return true; }
    const good = b.rng.chance(0.5);
    b.emit('boxOpen', { side, good });
    runEffects(b, P, F, [b.rng.pick(good ? BUFFS : DEBUFFS)]);
    return true;
}

export function tickDrops(b, dt) {
    b.drops.forEach(d => { d.left -= dt; });
    b.drops = b.drops.filter(d => d.left > 0);
}
