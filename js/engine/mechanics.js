// js/engine/mechanics.js — MECÂNICAS DE CHEFE. Uma mecânica nova = uma entrada aqui (igual ao effects.js).
// Ficam no JSON do lutador:  "mechanics": [ { "type": "phase", ... }, { "type": "pulse", ... } ]
// Cada mecânica vira Modifier(s) instalados quando o lutador ENTRA em campo e removidos quando ele sai ou cai.
//
//   phase   abaixo de X% de vida ganha bônus, imunidades e (opcional) cura
//   pulse   a cada N segundos roda efeitos (qualquer efeito do effects.js: summon, shield, stat, dispel...)
//   aura    enquanto ele está em campo, o INIMIGO recebe flags/atributos (ex.: não recebe buffs)
//   enrage  depois de X segundos de luta, o ATK dele sobe aos poucos (evita empate com escudo/contra-ataque)
//
// Imunidade: "immune": ["stunned"] bloqueia qualquer modificador que carregue essa flag.
// Flags úteis: stunned, shocked, energyLock, noSwitch, noBuffs.
import { Modifier } from './modifiers.js';
import { normalize, runEffects } from './effects.js';
import { describeEffect } from './describe.js';

export const MECHANICS = {};
export const defineMechanic = (type, def) => { MECHANICS[type] = def; };

const sec = (v, fallback) => (Number(v) > 0 ? Number(v) : fallback) * 1000;
const announce = (b, P, d, fallbackTitle) =>
    b.emit('mech', { side: P.side, name: P.fighter.name, title: d.banner || fallbackTitle, sub: d.sub || '', tone: d.tone || 'dmg' });

// ---------- FASE: abaixo de X% da vida ----------
defineMechanic('phase', { build(d, i, f) {
    let on = false;
    const self = new Modifier({ key: `mech:${i}`, tag: 'mech', data: { mech: 'phase' },
        onTick(dt, m, owner, b) {
            if (on || !f.alive || owner.fighter !== f || f.hp / f.maxHp > (d.hpBelow ?? 0.5)) return;
            on = true;
            const stats = {};
            if (d.atkBonus) stats.atk = d.atkBonus;
            if (d.critBonus) stats.crit = d.critBonus;
            if (d.evaBonus) stats.eva = d.evaBonus;
            owner.addMod(new Modifier({ key: `mech:${i}:on`, tag: 'mech', stats,
                mult: { ...(d.mult || {}), ...(d.regenMult ? { regen: d.regenMult } : {}) },
                data: { mech: 'phase', hpBelow: d.hpBelow ?? 0.5, banner: d.banner || '' },
                flags: (d.immune || []).map(x => `immune:${x}`) }));
            if ((d.immune || []).includes('stunned')) owner.removeMods(x => x.key === 'stun');
            if (d.heal) b.heal(owner, f, d.heal);
            announce(b, owner, d, '👹 FASE FINAL');
        } });
    return { self };
} });

// ---------- PULSO: a cada N segundos roda efeitos ----------
// Efeito hostil (target "enemy") interrompe a skill roxa do jogador, como qualquer golpe.
defineMechanic('pulse', { build(d, i, f) {
    const effects = (d.effects || []).map(normalize);      // efeito inválido estoura aqui, no começo da luta
    const every = sec(d.every, 15);
    let acc = d.first > 0 ? every - d.first * 1000 : 0;    // "first": primeira vez antes do intervalo normal
    const self = new Modifier({ key: `mech:${i}`, tag: 'mech', data: { mech: 'pulse' },
        onTick(dt, m, owner, b) {
            acc += dt;
            if (acc < every) return;
            acc -= every;
            if (b.winner || !f.alive || owner.fighter !== f) return;
            if (owner.has('warmup')) return;           // chefe contido: pulsos também não disparam
            if (d.banner) announce(b, owner, d, '');
            runEffects(b, owner, b.foe(owner.side), effects);
        } });
    return { self };
} });

// ---------- AURA: afeta o INIMIGO enquanto o chefe está em campo ----------
defineMechanic('aura', { build(d, i, f, P) {
    const foe = new Modifier({ key: `mechfoe:${P.side}:${i}`, tag: 'aura', persist: true, team: true,
        flags: d.foeFlags || [], stats: d.foeStats || {}, mult: d.foeMult || {}, data: { mech: 'aura' } });
    return { foe, announceOnInstall: true };
} });

// ---------- FÚRIA: ATK sobe depois de X segundos de luta ----------
defineMechanic('enrage', { build(d, i, f) {
    const after = sec(d.afterS, 60), every = sec(d.everyS, 10), step = d.atk ?? 1, max = d.max ?? 8;
    let acc = 0, n = 0;
    const self = new Modifier({ key: `mech:${i}`, tag: 'mech', stats: { atk: 0 }, data: { mech: 'enrage' },
        onTick(dt, m, owner, b) {
            if (b.time < after || n >= max || owner.fighter !== f) return;
            acc += dt;
            if (acc < every) return;
            acc -= every;
            n++;
            m.stats.atk += step;
            announce(b, owner, { banner: d.banner, sub: `+${n * step} ATK`, tone: 'dmg' }, '🔥 FÚRIA CRESCENTE');
        } });
    return { self };
} });

// ---------- BARRAS: N camadas de vida que precisam ser quebradas dentro da janela ----------
// Cada barra absorve dano (e some ao chegar a 0). Se a janela fechar com barras de pé, cada uma
// dá +atkPerBar de ATK PERMANENTE ao chefe. Quebrar todas deixa o chefe vulnerável por alguns segundos.
// É a mecânica do Ganesha: "bater nele para ele parar de usar", senão o dano escala.
defineMechanic('ward', { build(d, i, f, P) {
    const every = sec(d.every, 20);
    const count = Math.max(1, Number(d.count) || 2);
    const hp = Math.max(1, Number(d.hp) || 40);
    const windowMs = sec(d.window, 10);
    const atkPer = Math.max(0, Number(d.atkPerBar ?? 3));
    const vuln = sec(d.breakVulnerable, 4);
    const data = { mech: 'ward', bars: [], max: hp, count, left: 0 };
    let acc = d.first > 0 ? every - d.first * 1000 : 0;
    const self = new Modifier({ key: `mech:${i}`, tag: 'mech', stats: { atk: 0 }, data,
        onTick(dt, m, owner, b) {
            if (b.winner || owner.fighter !== f || !f.alive) return;
            if (!data.bars.length && !data.left) {
                acc += dt;
                if (acc < every) return;
                acc = 0;
                data.bars = Array.from({ length: count }, () => hp);
                data.left = windowMs;
                b.emit('mech', { side: P.side, name: f.name, title: d.banner || '🔆 BARRAS DE LUZ',
                    sub: `${count} barra(s) — quebre todas em ${Math.round(windowMs / 1000)}s`, tone: 'buff' });
                b.emit('ward', { side: P.side, name: f.name, bars: [...data.bars], max: hp, left: windowMs });
                return;
            }
            if (!data.bars.length) { data.left = 0; acc = 0; return; }
            data.left -= dt;
            if (data.left > 0) return;
            const left = data.bars.length;
            data.bars = []; data.left = 0; acc = 0;
            if (atkPer && left) m.stats.atk += atkPer * left;
            b.emit('ward', { side: P.side, name: f.name, bars: [], max: hp, left: 0, failed: left, atk: atkPer * left });
            b.emit('mech', { side: P.side, name: f.name, title: d.failBanner || '🔆 LUZ ENDURECIDA',
                sub: `${left} barra(s) sobreviveram: +${atkPer * left} ATK permanente`, tone: 'dmg' });
        },
        onIncoming(hit, m, owner, b) {
            if (hit.target !== f || !data.bars.length || hit.amount <= 0) return;
            let rest = hit.amount, broken = 0;
            while (rest > 0 && data.bars.length) {
                const take = Math.min(data.bars[0], rest);
                data.bars[0] -= take; rest -= take;
                if (data.bars[0] <= 0) { data.bars.shift(); broken++; }
            }
            hit.amount = rest;
            if (broken) b.emit('wardBreak', { side: P.side, name: f.name, left: data.bars.length, total: count });
            if (!data.bars.length) {
                data.left = 0; acc = 0;
                owner.addMod(new Modifier({ key: 'vulnerable', tag: 'debuff', durationMs: vuln,
                    mult: { taken: d.breakMult ?? 1.5 } }));
                b.emit('mech', { side: P.side, name: f.name, title: d.breakBanner || '💥 BARRAS QUEBRADAS',
                    sub: 'o chefe está VULNERÁVEL!', tone: 'good' });
            }
            b.emit('ward', { side: P.side, name: f.name, bars: [...data.bars], max: hp, left: Math.max(0, data.left) });
        }
    });
    return { self };
} });

// ---------- FOME DE ENERGIA (starve): o chefe regenera energia bem mais devagar ----------
defineMechanic('starve', { build(d, i, f, P) {
    const mult = d.mult ?? 0.35;
    const self = new Modifier({ key: `mech:${i}`, tag: 'mech', data: { mech: 'starve' },
        mult: { regen: mult }, flags: ['starve'] });
    return { self, announceOnInstall: false };
} });

// ---------- AQUECIMENTO: o chefe começa "contido" e só acorda na primeira fase ----------
// Enquanto estiver ativo (vida acima de `until`), o chefe causa pouco dano, tem ATK reduzido e NÃO usa skills.
// É a "graça" do Boss Hunt: você bate nele sem ele revidar, e ele desperta e fica perigoso na primeira fase.
defineMechanic('warmup', { build(d, i, f, P) {
    const until = d.until ?? 0.66;
    const after = sec(d.afterS, 20);              // depois de N segundos, ele acorda de qualquer forma
    const banner = d.banner || '👹 O CHEFE ACORDA';
    const sub = d.sub || 'ele para de se segurar!';
    let woke = false;
    const self = new Modifier({ key: `mech:${i}`, tag: 'mech', data: { mech: 'warmup' },
        stats: { atk: -(d.atk ?? 3) }, mult: { dealt: d.dealt ?? 0.35, regen: 0 }, flags: ['warmup'],
        onTick(dt, m, owner, b) {
            if (woke || !f.alive || owner.fighter !== f) return;
            if (f.hp / f.maxHp > until && b.time < after) return;
            woke = true;
            owner.removeMods(x => x === m);
            b.emit('mech', { side: owner.side, name: f.name, title: banner, sub, tone: 'dmg' });
        } });
    return { self };
} });

// ---------- instalação ----------
// Chame sempre que o lutador da frente de P mudar (início, troca, queda).
export function syncMechanics(b, P) {
    P.removeMods(m => m.key && m.key.startsWith('mech:'));
    const F = b.foe(P.side);
    F.removeMods(m => m.key && m.key.startsWith(`mechfoe:${P.side}:`));
    const f = P.fighter;
    if (!f.alive) return;
    (f.mechanics || []).forEach((d, i) => {
        const M = MECHANICS[d.type];
        if (!M) return console.warn(`[mechanics] mecânica desconhecida: "${d.type}" em ${f.name}`);
        const r = M.build(d, i, f, P, b);
        if (r.self) {
            P.addMod(r.self);
            if (r.announceOnInstall && d.banner) announce(b, P, d, '');
        }
        if (r.foe) { F.addMod(r.foe); if (r.announceOnInstall && d.banner) announce(b, P, d, ''); }
    });
}

// ---------- texto para a tela de informações ----------
const IMMUNE = { stunned: 'atordoamento', shocked: 'choque', energyLock: 'trava de energia', noSwitch: 'trava de troca', noBuffs: 'bloqueio de buffs' };
export function describeMechanic(d) {
    if (d.desc) return d.desc;
    switch (d.type) {
        case 'phase': {
            const bits = [];
            if (d.atkBonus) bits.push(`+${d.atkBonus} ATK`);
            if (d.critBonus) bits.push(`+${d.critBonus} crítico`);
            if (d.evaBonus) bits.push(`+${d.evaBonus} esquiva`);
            if (d.regenMult) bits.push(`energia ×${d.regenMult}`);
            if (d.heal) bits.push(`cura ${d.heal} HP`);
            if ((d.immune || []).length) bits.push(`imune a ${d.immune.map(x => IMMUNE[x] || x).join(', ')}`);
            return `${d.banner || '👹 Fase final'}: abaixo de ${Math.round((d.hpBelow ?? 0.5) * 100)}% de vida — ${bits.join(', ') || 'muda de forma'}`;
        }
        case 'pulse':
            return `${d.banner ? d.banner + ': ' : '⏱️ '}a cada ${d.every || 15}s — ${(d.effects || []).map(describeEffect).join(' · ')}`;
        case 'aura': {
            const bits = [];
            if ((d.foeFlags || []).includes('noBuffs')) bits.push('você não consegue receber buffs');
            if (d.foeStats?.atk) bits.push(`${d.foeStats.atk > 0 ? '+' : ''}${d.foeStats.atk} ATK para você`);
            return `${d.banner || '☠️ Aura'}: enquanto ele estiver em campo, ${bits.join(', ') || 'algo muda em você'}`;
        }
        case 'warmup': {
            const until = Math.round((d.until ?? 0.66) * 100);
            return `${d.banner || '👹 Contido'}: até ${until}% de vida ele não usa skills e causar menos dano — ele acorda nas fases.`;
        }
        case 'enrage':
            return `${d.banner || '🔥 Fúria'}: depois de ${d.afterS || 60}s de luta, ganha +${d.atk ?? 1} ATK a cada ${d.everyS || 10}s (até ${d.max ?? 8}x)`;
        case 'ward':
            return `${d.banner || '🔆 Barras de luz'}: a cada ${d.every || 20}s ergue ${d.count || 2} barra(s) de ${d.hp || 40} HP por ${d.window || 10}s. Barra que sobrar dá +${d.atkPerBar ?? 3} ATK permanente; quebrar todas deixa o chefe vulnerável.`;
        case 'starve': {
            const pct = Math.round((d.mult ?? 0.35) * 100);
            return `${d.banner || '🔋 Fome de Energia'}: o núcleo dele regenera energia ${pct}% mais devagar (alma única, time dividido).`;
        }
        default: return `Mecânica: ${d.type}`;
    }
}