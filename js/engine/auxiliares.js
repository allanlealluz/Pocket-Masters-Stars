// js/engine/aux.js — Auxiliar: carrega até 100%, o jogador ativa, dura X segundos (ou é de uso instantâneo).
// Os passivos viram Modifiers (no dono e, se for o caso, no inimigo) enquanto o auxiliar está ativo.
import { Modifier } from './modifiers.js';
import { normalize, runEffects } from './effects.js';
import { leaveForm } from './form.js';

export const PASSIVE_FULL_MS = 60000;
export const BATTERY_CHARGE = 10;
const sec = (v) => (Number(v) > 0 ? Number(v) * 1000 : 0);
const list = (v) => (Array.isArray(v) ? v.filter(e => e && typeof e === 'object').map(normalize) : []);
const num = (v) => (typeof v === 'number' ? v : v === true ? 1 : 0);

export function normalizeAux(d) {
    const t = d.onTick || {}, effects = list(t.effects), every = sec(t.every);
    return {
        chargeMs: sec(d.chargeTime) || PASSIVE_FULL_MS,
        durationMs: sec(d.duration),
        passive: d.passive && typeof d.passive === 'object' ? d.passive : {},
        onUse: list(d.onUse),
        onEvent: list(d.onEvent),
        tick: every && effects.length ? { everyMs: every, effects } : null
    };
}

export class Aux {
    static from(d) { return d && d.id ? new Aux(d) : null; }

    constructor(d) {
        Object.assign(this, { id: d.id, name: d.name || d.id, icon: d.icon || '🔧', desc: d.desc || '' });
        this.def = normalizeAux(d);
        this.charge = 0; this.active = false; this.elapsed = 0; this.ticksDone = 0;
        this.mods = [];
        this.tracked = [];
        this.toxics = [];                 // lutadores envenenados por este artefato (veneno não é Modifier)
    }

    snapshot() { return { id: this.id, name: this.name, icon: this.icon, desc: this.desc, charge: this.charge, active: this.active }; }

    // passivos -> modificadores (valem só enquanto ativo)
    install(P, foe) {
        const p = this.def.passive, n = (k) => num(p[k]), has = (k) => p[k] !== undefined;
        const stats = {}, mult = {}, flags = [];
        const regen = has('energyRegenMult') ? n('energyRegenMult') : 0;   // aceleração de barra é do TIME (a energia é por time)
        if (n('atkBonus') && !P.has('noBuffs')) stats.atk = n('atkBonus');    // é um buff: some se estiverem bloqueados
        if (has('damageDealtMult')) mult.dealt = n('damageDealtMult');
        if (has('damageTakenMult')) mult.taken = n('damageTakenMult');
        if (has('critChanceMult')) mult.crit = n('critChanceMult');
        if (n('guaranteedHit')) flags.push('sureHit');
        if (n('ignoreShield')) flags.push('shieldPierce');   // battle.deliver marca o golpe como pierce

        const rp = n('reflectPercent'), cp = n('counterPercent'), lp = n('lifestealPercent');
        const events = this.def.onEvent.filter(e => e.event === 'owner_attacked');
        const critEvents = this.def.onEvent.filter(e => e.event === 'any_crit');
        const hooks = {};
        if (rp || cp || events.length) hooks.onAttacked = (ctx, m, owner, b) => {
            if (ctx.dealt <= 0) return;
            if (events.length) runEffects(b, owner, ctx.attacker, events);
            if (cp > 0 && ctx.firstDealt > 0) ctx.backlash(Math.max(1, Math.floor(ctx.firstDealt * cp / 100)), '🗡️ contra-ataque');
            if (rp > 0) ctx.backlash(Math.max(1, Math.floor(ctx.dealt * rp / 100)), '🔁 REFLEXÃO');
        };
        // EVENTO DE CRÍTICO: "when" decide o GATILHO e "critTarget" decide o DESTINO.
        //   when: 'any'    → qualquer crítico da luta (padrão)
        //         'dealt'  → só quando o DONO do artefato crita
        //         'taken'  → só quando o DONO leva um crítico
        //   critTarget: 'critter' (padrão), 'victim' ou 'owner'.
        // forceTarget faz esse alvo valer mesmo que o efeito tenha sido salvo com target 'self'/'enemy'.
        // O dano gerado aqui é direto (sem crítico), então não há recursão.
        if (critEvents.length) hooks.onCrit = (e, m, owner, b) => {
            for (const ef of critEvents) {
                const when = ef.when || 'any';
                if (when === 'dealt' && e.attacker !== owner) continue;
                if (when === 'taken' && e.defender !== owner) continue;
                const who = ef.critTarget === 'victim' ? e.defender
                    : ef.critTarget === 'owner' ? owner : e.attacker;
                if (who) runEffects(b, owner, who, [ef], { aux: this, forceTarget: 'foe' });
            }
        };
        if (lp) hooks.onAttack = (ctx, m, owner, b) => {
            if (ctx.dealt > 0 && owner.fighter.alive) b.heal(owner, owner.fighter, Math.max(1, Math.floor(ctx.dealt * lp / 100)), 'roubo de vida');
        };
        this.mods = [];
        if (Object.keys(stats).length || Object.keys(mult).length || flags.length || Object.keys(hooks).length) {
            const self = new Modifier({ key: `aux:${this.id}`, tag: 'aux', persist: true, stats, mult, flags, ...hooks });
            this.mods.push(self);
            P.addMod(self);
        }
        if (regen) {                                                        // ativação alterna em conjunto; escopo equipe: continua valendo com outro lutador na frente
            const team = new Modifier({ key: `aux:${this.id}:regen`, tag: 'aux', team: true, mult: { regen } });
            this.mods.push(team);
            P.addMod(team);
        }

        if (n('blockEnemyBuffs') || n('enemyAtkPenalty')) {                   // efeitos no INIMIGO também são modificadores
            const m = new Modifier({ key: `aux:${this.id}:foe`, tag: 'aux', persist: true,
                flags: n('blockEnemyBuffs') ? ['noBuffs'] : [], stats: n('enemyAtkPenalty') ? { atk: -n('enemyAtkPenalty') } : {} });
            this.mods.push(m);
            foe.addMod(m);
        }
    }

    // efeitos aplicados em OUTROS jogadores pelo artefato (ex.: Controle): rastreados para sumirem quando ele expirar
    track(m) { if (m) this.tracked.push(m); }
    trackToxic(f) { if (f) this.toxics.push(f); }   // veneno vive no Fighter, não em Modifier

    uninstall(b, P) {
        const mine = new Set(this.mods);
        // limpa também os mods que foram marcados ao outro lado (restore if any)
        const tracked = new Set(this.tracked);
        if (tracked.size) {
            // Forma criada por artefato: remover o Modifier não desfaz o Fighter. Sai pela porta
            // correta (leaveForm), senão o lutador fica com nome/atributos/skills da forma para sempre.
            for (const side of ['a', 'b']) {
                const owner = b?.players?.[side];
                if (!owner) continue;
                for (const m of [...owner.mods]) {
                    if (m.key !== 'form' || !tracked.has(m)) continue;
                    const f = owner.team[m.owner] || owner.fighter;
                    leaveForm(b, owner, f, { silent: false });
                }
            }
            P.removeMods(m => tracked.has(m));
            if (b && b.foe) b.foe(P.side).removeMods(m => tracked.has(m));
        }
        P.removeMods(m => mine.has(m));
        b.foe(P.side).removeMods(m => mine.has(m));
        for (const f of this.toxics) if (f?.toxic) f.toxic = null;
        this.toxics = [];
        this.tracked = [];
        this.mods = [];
    }

    activate(b, P) {
        if (this.active || this.charge < 100 || !P.alive || b.winner) return false;
        const foe = b.foe(P.side);
        if (this.def.durationMs > 0) {
            this.active = true; this.elapsed = 0; this.ticksDone = 0;
            this.install(P, foe);
            b.emit('auxOn', { side: P.side, name: this.name, icon: this.icon });
        } else {
            this.charge = 0;
            b.emit('auxUse', { side: P.side, name: this.name, icon: this.icon });
        }
        runEffects(b, P, foe, this.def.onUse, { aux: this });
        return true;
    }

    tick(dt, b, P) {
        const def = this.def;
        if (!P.alive) return;
        if (!this.active) {
            if (this.charge < 100) this.charge = Math.min(100, this.charge + (100 / def.chargeMs) * dt);
            return;
        }
        this.elapsed += dt;
        if (def.tick) {
            const due = Math.min(Math.floor(this.elapsed / def.tick.everyMs), Math.floor(def.durationMs / def.tick.everyMs));
            const foe = b.foe(P.side);
            while (this.ticksDone < due && !b.winner) {
                this.ticksDone++;
                runEffects(b, P, foe, def.tick.effects.filter(ef => !ef.nth || this.ticksDone % ef.nth === 0), { aux: this });   // "nth": a cada N pulsos
            }
        }
        if (this.elapsed >= def.durationMs) {
            this.active = false; this.charge = 0; this.elapsed = 0; this.ticksDone = 0;
            this.uninstall(b, P);
            b.emit('auxEnd', { side: P.side, name: this.name, icon: this.icon });
        } else {
            this.charge = 100 * (1 - this.elapsed / def.durationMs);
        }
    }

    // Bateria: ativo -> volta o relógio (estende a duração); carregando -> soma carga
    addCharge(b, P, amount) {
        if (this.active) {
            const D = this.def.durationMs;
            this.elapsed = Math.max(0, this.elapsed - D * amount / 100);
            if (this.def.tick) this.ticksDone = Math.min(this.ticksDone, Math.floor(this.elapsed / this.def.tick.everyMs));
            this.charge = Math.min(100, 100 * (1 - this.elapsed / D));
        } else {
            this.charge = Math.min(100, this.charge + amount);
        }
        b.emit('battery', { side: P.side, name: this.name, amount });
    }
}
