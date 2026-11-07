// js/engine/player.js — Fighter (dados de um lutador) e Player (equipe + energia + modificadores + auxiliar).
// TODA regra sobre "um jogador" mora aqui. Ninguém mais mexe em status direto.
import { normalize } from './effects.js';
import { Aux } from './auxiliares.js';

export const BASE_REGEN = 6;   // energia por segundo
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export class Fighter {
    constructor(data) {
        Object.assign(this, structuredClone(data));            // inclui "mechanics" (chefes)
        this.maxHp = data.maxHp ?? data.hp;
        this.hp = data.hp ?? this.maxHp;
        this.skills = (data.skills || []).map(s => ({ ...s, effects: (s.effects || []).map(normalize) }));
        this.toxic = null;     // { dmg, ticks, acc } — o veneno fica no LUTADOR (continua no banco e contagia na troca)
    }
    get alive() { return this.hp > 0; }
}

export class Player {
    constructor(teamData, side, auxData = null) {
        this.side = side;
        this.team = teamData.map(d => new Fighter(d));
        this.active = 0;
        this.energy = 0;
        this.switchCd = 0;
        this.cast = null;      // skill roxa em conjuração: { idx, prog, need, speed }
        this.charges = 0;      // cargas de skills com chargeRequired
        this.mods = [];
        this.aux = Aux.from(auxData);
    }

    get fighter() { return this.team[this.active]; }
    get alive() { return this.team.some(f => f.alive); }

    // ---- atributos efetivos (base do lutador + modificadores) ----
    sum(group, name) { return this.mods.reduce((a, m) => a + (m[group][name] || 0), 0); }
    stat(name) { return this.fighter[name] + this.sum('stats', name); }
    mult(name) { return this.mods.reduce((a, m) => a * (m.mult[name] ?? 1), 1); }
    has(flag) { return this.mods.some(m => m.flags.has(flag)); }

    // ---- modificadores ----
    addMod(m) {
        if (m.tag === 'buff' && this.has('noBuffs')) return false;          // bloqueio de buff: UM lugar só
        for (const fl of m.flags) if (this.has(`immune:${fl}`)) return false;   // imunidade (chefes): "immune:stunned" etc.
        const i = m.key ? this.mods.findIndex(x => x.key === m.key) : -1;
        if (i < 0) this.mods.push(m);
        else if (m.replace) this.mods[i] = m;
        else this.mods[i].left = Math.max(this.mods[i].left, m.left);       // mesma chave: renova
        return true;
    }
    removeMods(pred) {
        const before = this.mods.length;
        this.mods = this.mods.filter(m => !pred(m));
        return before - this.mods.length;
    }
    tickMods(dt, battle) {
        for (const m of [...this.mods]) { m.onTick?.(dt, m, this, battle); m.left -= dt; }
        const gone = this.mods.filter(m => m.left <= 0);
        if (gone.length) {
            this.mods = this.mods.filter(m => m.left > 0);
            gone.forEach(m => battle.emit('expire', { side: this.side, key: m.key, tag: m.tag }));
        }
    }

    // ---- energia ----
    // Maldição, pressa, contra-ataque e auxiliar são só modificadores com mult.regen: sem if especial.
    regenPerSec() { return this.has('stunned') || this.has('energyLock') ? 0 : BASE_REGEN * this.mult('regen'); }
    gain(v) { this.energy = clamp(this.energy + v, 0, 100); }

    // Lutador da frente caiu: zera o que era "da equipe". Auxiliar e boneco (persist) continuam.
    onFighterDown() { this.mods = this.mods.filter(m => m.persist); this.energy = 0; this.cast = null; this.charges = 0; }
}