// js/engine/drops.js — caixas surpresa e baterias (itens que aparecem na arena por 4s e o dono clica para pegar).
import { normalize, runEffects } from './effects.js';
import { BATTERY_CHARGE } from './auxiliares.js';

const BOX_CHANCE = 1 / 5, BATTERY_CHANCE = 0.25, DROP_MS = 4000;
const MAX_CRIT_BOXES = 3;   // cada golpe crítico garante uma caixa, até 3 por ataque

// O que uma caixa pode trazer. Os efeitos usam o MESMO registro das skills (effects.js) — buff para você, ou maldição para o rival.
// "good" = bom para quem abriu · "bad" = ruim para o rival · "battery" = carrega o auxiliar (ou dá energia se não tiver)
const GOOD = [
    // atributos
    { type: 'stat_mod', stat: 'atk', val: 8, duration: 8, target: 'self' },
    { type: 'stat_mod', stat: 'crit', val: 25, duration: 8, target: 'self' },
    { type: 'stat_mod', stat: 'eva', val: 15, duration: 8, target: 'self' },
    // cura
    { type: 'heal', val: 14, target: 'self' },                    // cura individual
    { type: 'heal_team', val: 3, target: 'self' },                // cura o time (leve, é só a caixa)
    { type: 'cleanse', target: 'self' },                          // remove debuffs e veneno
    // ofensas e defesas
    { type: 'energy_gain', val: 22, target: 'self' },
    { type: 'haste', duration: 8, target: 'self' },               // time regenera 75% mais rápido (1,75x)
    { type: 'shield', duration: 8, target: 'self' },           // bloqueia o próximo golpe
    { type: 'guard', duration: 6, value: 0.5, target: 'self' },   // metade do dano
    { type: 'counter', duration: 5, value: 10, target: 'self' },  // devolve parte do dano
    { type: 'focus', duration: 5, target: 'self' },               // acertos garantidos
    { type: 'efficiency', duration: 8, value: 25, target: 'self' }, // habilidades custam menos
    { type: 'crit_resist', duration: 8, value: 50, target: 'self' }, // corta dano de crítico
    { type: 'regen', value: 3, every: 1, duration: 8, target: 'self' }, // cura ao longo do tempo
    { type: 'dispel', target: 'enemy' },                          // remove buffs do rival
    // boneco e bateria
    { type: 'summon', target: 'self', mode: 'assist', name: 'Boneco de Sucata', icon: '🪆', atkPercent: 45, duration: 8, attacks: 3 },
    'battery'
].map(normalizeIfObj);

const BAD = [
    { type: 'status_set', status: 'stunned', val: true, duration: 2, target: 'enemy' },   // atordoa o rival
    { type: 'status_set', status: 'vulnerable', val: true, duration: 8, target: 'enemy' },// +50% de dano recebido
    { type: 'status_set', status: 'cursed', val: true, duration: 8, target: 'enemy' },    // maldição: ele regenera metade
    { type: 'weak', value: 5, duration: 8, target: 'enemy' },                             // -ATK dele
    { type: 'frostbite', value: 5, target: 'enemy' },                                     // gelo: -ESQ permanente (acumula)
    { type: 'incuravel', duration: 8, target: 'enemy' },                                  // não pode ser curado
    { type: 'toxic', value: 3, duration: 6, target: 'enemy' },                            // veneno nele
    { type: 'flames', value: 3, every: 1, duration: 5, target: 'enemy' },                 // queimando
    { type: 'bleed', value: 2, every: 1, duration: 6, selfPct: 15, target: 'enemy' },     // sangramento
    { type: 'shock', duration: 5, every: 2, target: 'enemy' },                            // choque: dano e trava a energia dele
    { type: 'steal_energy', value: 25, target: 'enemy' },                                 // rouba a energia dele
    { type: 'drain', atkPercent: 40, percent: 55, target: 'enemy' },                      // drena e se cura
    { type: 'nobuffs', duration: 8, target: 'enemy' },                                    // ele não recebe buffs
    { type: 'noswitch', duration: 5, target: 'enemy' },                                   // não pode trocar
    { type: 'energylock', duration: 4, target: 'enemy' },                                 // trava barra de energia
    { type: 'freeze_total', val: true, duration: 1, target: 'enemy' }                     // zera a energia dele
].map(normalizeIfObj);

const pick = (b, list) => b.rng.pick(list);   // qualquer um traz valor — não existe "caixa ruim"
const GOOD_CHANCE = 0.55;                      // levemente mais provável vir algo a favor de você

export function spawnDrop(b, side, kind) {
    b.drops.push({ id: ++b.dropSeq, owner: side, kind, left: DROP_MS,
        x: 10 + Math.floor(b.rng.next() * 80), y: 20 + Math.floor(b.rng.next() * 60) });
    b.emit('drop', { side, kind });
}

// Chamado depois de toda skill de dano: cada crítico garante uma caixa (até 3 por ataque);
// sem crítico, a caixa vem pela chance normal. Bateria só se o auxiliar ainda precisar.
// noBoxes = golpe BRUTO: corta as duas fontes de caixa, mas deixa a bateria do auxiliar.
export function rollDrops(b, side, crits = 0, noBoxes = false) {
    const n = Math.max(0, Math.min(MAX_CRIT_BOXES, Number(crits) || 0));
    if (!noBoxes) {
        if (n > 0) {
            for (let i = 0; i < n; i++) spawnDrop(b, side, 'box');
        } else if (b.rng.chance(b.arena?.boxChance ?? BOX_CHANCE)) {
            spawnDrop(b, side, 'box');
        }
    }
    const aux = b.player(side).aux;
    if (aux && (aux.active || aux.charge < 100) && b.rng.chance(BATTERY_CHANCE)) spawnDrop(b, side, 'battery');
}

function usefulEffect(P, F, ef) {
    if (!ef || typeof ef !== 'object') return true;
    switch (ef.type) {
        case 'energy': return P.energy < 100;
        case 'heal': return P.fighter.hp < P.fighter.maxHp;
        case 'heal_team': return P.team.some(x => x.alive && x.hp < x.maxHp);
        case 'cleanse': return P.mods.some(m => m.tag === 'debuff') || P.team.some(x => x.toxic);
        case 'dispel': return F.mods.some(m => m.tag === 'buff');
        case 'shield': return !P.has('shield');
        case 'frostbite': return (F.fighter?.eva || 0) > 0;
        case 'steal_energy': return (F.energy || 0) > 0;
        case 'freeze_total': return (F.energy || 0) > 0;
        case 'energylock': return true;
        default: return true;
    }
}

function fallbackGood(P) {
    // Garante que a caixa sempre entregue algo.
    if (P.fighter.hp < P.fighter.maxHp) return { type: 'heal', value: 12, target: 'self' };
    if (P.energy < 100) return { type: 'energy', value: 20, target: 'self' };
    return { type: 'stat', stat: 'atk', value: 6, duration: 8, target: 'self' };
}

export function claimDrop(b, side, id) {
    if (b.winner) return false;
    const i = b.drops.findIndex(d => d.id === id && d.owner === side);
    if (i < 0) return false;
    const [d] = b.drops.splice(i, 1);
    const P = b.player(side), F = b.foe(side);
    if (d.kind === 'battery') {
        if (P.aux && (P.aux.active || P.aux.charge < 100)) P.aux.addCharge(b, P, BATTERY_CHARGE);
        else if (P.energy < 100) P.gain(20);
        else { b.emit('boxOpen', { side, good: true }); runEffects(b, P, F, [fallbackGood(P)]); return true; }
        b.emit('boxOpen', { side, good: true });
        return true;
    }
    const good = b.rng.chance(GOOD_CHANCE);
    let picked = pick(b, good ? GOOD : BAD);
    if (picked === 'battery') {                             // a caixa trouxe a bateria em vez de um efeito
        if (P.aux && (P.aux.active || P.aux.charge < 100)) P.aux.addCharge(b, P, BATTERY_CHARGE);
        else if (P.energy < 100) P.gain(20);
        else picked = fallbackGood(P);
        if (picked === 'battery') { b.emit('boxOpen', { side, good: true }); return true; }
        if (typeof picked === 'object' && (picked.type === 'energy' || picked.type === 'stat' || picked.type === 'heal')) {
            b.emit('boxOpen', { side, good: true });
            runEffects(b, P, F, [picked]);
            return true;
        }
        b.emit('boxOpen', { side, good: true });
        return true;
    }
    // Evita caixa "sem efeito": se o efeito sorteado não teria impacto, tenta alternativas do mesmo pool.
    if (!usefulEffect(P, F, picked)) {
        const pool = good ? GOOD : BAD;
        const alt = pool.find(x => typeof x === 'object' && usefulEffect(P, F, x));
        if (alt) picked = alt;
        else if (good) picked = fallbackGood(P);
    }
    b.emit('boxOpen', { side, good });
    runEffects(b, P, F, [picked]);
    return true;
}

export function tickDrops(b, dt) {
    b.drops.forEach(d => { d.left -= dt; });
    b.drops = b.drops.filter(d => d.left > 0);
}

// só normalize no que é efeito; 'battery' fica como está (é tratada à parte em claimDrop)
function normalizeIfObj(item) { return typeof item === 'string' ? item : normalize(item); }
