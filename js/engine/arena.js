// js/engine/arena.js — DINÂMICAS DE ARENA e CAMPEÕES do Modo Coliseu. Sem DOM.
//
//   new Battle(timeA, timeB, { arena: { rule: 'embers', champion: { id, name, mech, desc } } })
//
// Regra nova    = uma entrada em RULES (e nada mais). Campeão novo = uma entrada em MECH + uma ficha em json/campeoes.json.
// Tudo é feito com o que o motor já tem: Modifier (persistente: sobrevive à queda do lutador), EFFECTS e damageFighter.
// O Battle chama arena.tick(dt) a cada tick e lê arena.critMult / healMult / boxChance nos pontos de gancho.
import { Modifier } from './modifiers.js';
import { EFFECTS } from './effects.js';

const SIDES = ['a', 'b'];
const arenaMod = (o) => new Modifier({ tag: 'arena', persist: true, team: true, ...o });   // tag 'arena': dispel/cleanse não tiram; escopo equipe: vale para o time inteiro, mesmo após trocas
const eachPlayer = (b, fn) => SIDES.forEach(s => fn(b.player(s), s));
const randSide = (b) => (b.rng.chance(0.5) ? 'a' : 'b');

// ======================= DINÂMICAS DE ARENA (valem para os dois lados) =======================
//   setup(b, arena)  roda uma vez no início      every + pulse(b, arena)  roda a cada `every` ms
//   minTeam          só sorteia se o time do jogador tem pelo menos isso de lutadores
export const RULES = {
    crit: { icon: '💥', name: 'Críticos Brutais', desc: 'Todo crítico causa ×2 de dano (em vez de ×1,5).',
        setup(b, A) { A.critMult = 2; } },

    embers: { icon: '🔥', name: 'Chão em Brasa', desc: 'A cada 10s, quem está na frente leva 6 de dano.',
        every: 10000,
        pulse(b) {
            const order = b.rng.chance(0.5) ? SIDES : [...SIDES].reverse();     // quem morre primeiro não é sempre o mesmo lado
            for (const s of order) {
                const P = b.player(s);
                if (!P.fighter.alive || P.isIntangible()) continue;
                b.damageFighter(P, P.fighter, 6, { source: '🔥 Chão em brasa' });
                b.emit('arena', { side: s, tag: '🔥 BRASA', tone: 'bad' });
            }
            for (const s of order) b.checkDeaths(b.player(s));
        } },

    storm: { icon: '🌩️', name: 'Tempestade', desc: 'A cada 12s um raio cai em alguém: choque que trava a energia.',
        every: 12000,
        pulse(b) {
            const P = b.player(randSide(b));
            if (!P.fighter.alive || P.isIntangible()) return;   // intangível também ignora o raio e a trava de energia
            b.interrupt(P, 'tempestade');
            EFFECTS.shock.apply({ b, dst: P, ef: { duration: 4, every: 2, lock: 1, damage: 2 } });
            b.emit('arena', { side: P.side, tag: '🌩️ RAIO', tone: 'bad' });
        } },

    tide:  { icon: '⚡', name: 'Maré de Energia', desc: 'A energia de todos regenera 50% mais rápido.',
        setup(b) { eachPlayer(b, P => P.addMod(arenaMod({ key: 'arena:tide', mult: { regen: 1.5 } }))); } },

    glass: { icon: '🪟', name: 'Vidro', desc: 'Todo dano recebido é 30% maior.',
        setup(b) { eachPlayer(b, P => P.addMod(arenaMod({ key: 'arena:glass', mult: { taken: 1.3 } }))); } },

    fury:  { icon: '😡', name: 'Fúria', desc: 'Todo dano causado é 25% maior.',
        setup(b) { eachPlayer(b, P => P.addMod(arenaMod({ key: 'arena:fury', mult: { dealt: 1.25 } }))); } },

    silence: { icon: '🔇', name: 'Silêncio Arcano', desc: 'Ninguém consegue receber buffs.',
        setup(b) { eachPlayer(b, P => P.addMod(arenaMod({ key: 'arena:silence', flags: ['noBuffs'] }))); } },

    lockdown: { icon: '⛓️', name: 'Trancados', desc: 'Ninguém pode trocar de lutador (só quando o da frente cai).', minTeam: 2,
        setup(b) { eachPlayer(b, P => P.addMod(arenaMod({ key: 'arena:lockdown', flags: ['noSwitch'] }))); } },

    nohealing: { icon: '🚫', name: 'Sem Cura', desc: 'Nenhuma cura funciona (nem roubo de vida).',
        setup(b, A) { A.healMult = 0; } },

    chests: { icon: '🎁', name: 'Chuva de Caixas', desc: 'Caixas surpresa aparecem com muito mais frequência.',
        setup(b, A) { A.boxChance = 0.6; } },

    bloodthirst: { icon: '🩸', name: 'Sangue Quente', desc: 'Todo golpe cura quem bateu em 20% do dano causado.',
        setup(b) {
            eachPlayer(b, P => P.addMod(arenaMod({ key: 'arena:blood',
                onAttack(ctx, m, owner, bb) {
                    if (ctx.dealt > 0 && owner.fighter.alive) bb.heal(owner, owner.fighter, Math.max(1, Math.floor(ctx.dealt * 0.2)), 'sangue quente');
                } })));
        } }
};

// ======================= MECÂNICAS DOS CAMPEÕES (sempre no lado 'b'; o jogador é o 'a') =======================
const champMod = (o) => new Modifier({ tag: 'champion', persist: true, ...o });   // tag 'champion': ninguém remove

export const MECH = {
    // imune a atordoamento; a cada 15s assume postura de contra-ataque
    colosso(b, A) {
        const P = b.player('b');
        P.addMod(champMod({ key: 'champ:stone', onTick(dt, m, owner) { owner.removeMods(x => x.key === 'stun'); } }));
        A.every(15000, () => {
            if (!P.fighter.alive) return;
            EFFECTS.counter.apply({ b, dst: P, ef: { value: 10, duration: 3 } });
            b.emit('arena', { side: 'b', tag: '🗿 POSTURA DE PEDRA', tone: 'good' });
        });
    },

    // rouba 15% do dano que causa; abaixo de 50% de vida entra em frenesi (+ataque, energia mais rápida)
    ceifador(b) {
        const P = b.player('b');
        P.addMod(champMod({ key: 'champ:reaper', data: { frenzy: false },
            onAttack(ctx, m, owner, bb) {
                if (ctx.dealt > 0 && owner.fighter.alive) bb.heal(owner, owner.fighter, Math.max(1, Math.floor(ctx.dealt * 0.30)), 'ceifa');
            },
            onTick(dt, m, owner, bb) {
                const f = owner.fighter;
                if (m.data.frenzy || !f.alive || f.hp / f.maxHp >= 0.5) return;
                m.data.frenzy = true;
                owner.addMod(champMod({ key: 'champ:frenzy', stats: { atk: 4 }, mult: { regen: 1.8 } }));
                bb.emit('arena', { side: 'b', text: `💀 ${f.name} entrou em FRENESI!`, tag: '💀 FRENESI', tone: 'bad' });
            } }));
    },

    // a cada 20s nasce uma cabeça que revida 3 golpes (a primeira aos 4s)
    hidra(b, A) {
        const P = b.player('b');
        A.every(30000, () => {
            if (!P.fighter.alive) return;
            EFFECTS.summon.apply({ b, src: P, ef: { mode: 'retaliate', name: 'Cabeça da Hidra', icon: '🐍', atkPercent: 40, duration: 8, attacks: 2 } });
        }, 10000);
    },

    // a cada 10s remove seus buffs; a cada 30s sela seus buffs por 8s
    oraculo(b, A) {
        const F = b.player('a');
        A.every(10000, () => {
            if (!F.fighter.alive || !F.mods.some(m => m.tag === 'buff')) return;
            // Dispel é a contra-jogada que TIRA o intangível — esse continua valendo.
            EFFECTS.dispel.apply({ b, dst: F });
            b.emit('arena', { side: 'a', tag: '🔮 BUFFS REMOVIDOS', tone: 'bad' });
        });
        A.every(30000, () => {
            if (!F.fighter.alive || F.isIntangible()) return;
            EFFECTS.nobuffs.apply({ b, dst: F, ef: { duration: 8 } });
            b.emit('arena', { side: 'a', text: '🔮 O Oráculo selou os seus buffs por 8s!', tag: '🚫 SEM BUFFS', tone: 'bad' });
        }, 20000);
    },

    // a cada 12s um choque cai em quem está na frente do jogador
    tempestade(b, A) {
        A.every(12000, () => {
            const F = b.player('a');
            if (!F.fighter.alive || F.isIntangible()) return;
            b.interrupt(F, 'tempestade viva');
            EFFECTS.shock.apply({ b, dst: F, ef: { duration: 6, every: 2, lock: 1, damage: 2 } });
            b.emit('arena', { side: 'a', tag: '⚡ CHOQUE', tone: 'bad' });
        }, 6000);
    }
};

// ======================= A ARENA =======================
export class Arena {
    constructor(b, { rule = null, champion = null } = {}) {
        this.b = b;
        this.rule = RULES[rule] || null;
        this.ruleId = this.rule ? rule : null;
        this.champion = champion;
        this.critMult = null;     // null = usa o padrão do skill.js
        this.healMult = 1;
        this.boxChance = null;    // null = usa o padrão do drops.js
        this.time = 0;
        this.timers = [];
        if (this.rule) {
            this.rule.setup?.(b, this);
            if (this.rule.every) this.every(this.rule.every, () => this.rule.pulse(b, this));
            b.emit('arena', { text: `🏟️ Dinâmica da arena: ${this.rule.icon} ${this.rule.name} — ${this.rule.desc}` });
        }
        if (champion) {
            MECH[champion.mech]?.(b, this);
            b.emit('arena', { text: `👑 Campeão da arena: ${champion.name}${champion.desc ? ' — ' + champion.desc : ''}` });
        }
    }

    every(ms, fn, first = ms) { this.timers.push({ ms, left: first, fn }); }

    tick(dt) {
        this.time += dt;
        for (const t of this.timers) {
            t.left -= dt;
            while (t.left <= 0 && !this.b.winner) { t.left += t.ms; t.fn(); }
        }
    }

    snapshot() {
        const r = this.rule, c = this.champion;
        return {
            rule: this.ruleId, name: r?.name || null, icon: r?.icon || null, desc: r?.desc || null,
            champion: c ? { id: c.id, name: c.name, icon: c.icon || '👑', desc: c.desc || '' } : null
        };
    }
}