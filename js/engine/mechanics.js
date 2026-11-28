// js/engine/mechanics.js — MECÂNICAS DE CHEFE. Uma mecânica nova = uma entrada aqui (igual ao effects.js).
// Ficam no JSON do lutador:  "mechanics": [ { "type": "phase", ... }, { "type": "pulse", ... } ]
// Cada mecânica vira Modifier(s) instalados quando o lutador ENTRA em campo e removidos quando ele sai ou cai.
//
//   phase   abaixo de X% de vida ganha bônus, imunidades e (opcional) cura
//   pulse   a cada N segundos roda efeitos (qualquer efeito do effects.js: summon, shield, stat, dispel...)
//   aura    enquanto ele está em campo, o INIMIGO recebe flags/atributos (ex.: não recebe buffs)
//   enrage  depois de X segundos de luta, o ATK dele sobe aos poucos (evita empate com escudo/contra-ataque)
//   crit_react quando um crítico acontece na luta (nele, por padrão), dispara reflexo/efeitos/banner
//   charge     avisa, carrega um golpe pesado; se evitado com intangível/escudo, ele fica vulnerável
//   rift       drena vida/energia passivamente e abre rupturas: invoca corrompidos de outros mundos (Trevas)
//   armor      reduz X% do dano recebido; "suspendedBy" desliga a redução enquanto outra mecânica estiver ativa
//
// Imunidade: "immune": ["stunned"] bloqueia qualquer modificador que carregue essa flag.
// Chefes (`boss: true`) também recebem `immune:stunned` automaticamente desde o início da luta,
// sem precisar esperar uma fase. Flags úteis: stunned, shocked, energyLock, noSwitch, noBuffs.
import { Modifier } from './modifiers.js';
import { normalize, runEffects } from './effects.js';
import { describeEffect, typeLabel } from './describe.js';
import { typesOf } from './types.js';

export const MECHANICS = {};
export const defineMechanic = (type, def) => { MECHANICS[type] = def; };

const sec = (v, fallback) => (Number(v) > 0 ? Number(v) : fallback) * 1000;
const announce = (b, P, d, fallbackTitle) =>
    b.emit('mech', { side: P.side, name: P.fighter.name, title: d.banner || fallbackTitle, sub: d.sub || '', tone: d.tone || 'dmg' });

// ---------- FASE: abaixo de X% da vida ----------
defineMechanic('phase', { build(d, i, f) {
    // `effects` opcional: a fase também pode disparar efeitos do effects.js no próprio chefe
    // (imortalidade de último suspiro, pressa, energia...). Normaliza uma vez, como em `pulse`.
    const effects = (d.effects || []).map(normalize);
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
            // A fase também pode TROCAR as habilidades (ex.: Aleph deixa os protocolos e parte para
            // os socos ao cair abaixo da metade da barra). Cada entrada substitui um slot.
            if (Array.isArray(d.skills) && d.skills.length) {
                f.skills = d.skills.map(s => ({ ...s, effects: (s.effects || []).map(normalize) }));
                b.emit('skillSwap', { side: owner.side, name: f.name, count: f.skills.length });
            }
            if (effects.length) runEffects(b, owner, owner, effects, { forceTarget: 'self' });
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
            // stopBelow/stopAbove: a mecânica para de disparar em certa faixa de vida (ex.: chefe que
            // abandona os drones ao entrar na transformação final).
            if (d.stopBelow != null && f.hp / f.maxHp <= Number(d.stopBelow)) return;
            if (d.stopAbove != null && f.hp / f.maxHp >= Number(d.stopAbove)) return;
            if (d.banner) announce(b, owner, d, '');
            runEffects(b, owner, b.foe(owner.side), effects);
        } });
    return { self };
} });

// ---------- PACTO DA MÁSCARA: Asmodeus troca de lugar com um personagem sorteado ----------
// Sorteia um alvo do catálogo injetado em `intoPool` e escolhe entre virar essa versão reforçada
// ou transformar o lutador da frente. A trava `mirrorPactLock` vale para os dois: nunca simultâneos.
defineMechanic('mirrorPact', { build(d, i, f) {
    const every = sec(d.every, 30);
    const duration = Math.max(1, Number(d.duration) || 10);
    let acc = d.first > 0 ? every - Number(d.first) * 1000 : 0;
    const self = new Modifier({ key: `mech:${i}`, tag: 'mech', data: { mech: 'mirrorPact' },
        onTick(dt, m, owner, b) {
            if (b.winner || !f.alive || owner.fighter !== f || owner.has('mirrorPactLock')) return;
            acc += dt;
            if (acc < every) return;
            acc -= every;
            const pool = Array.isArray(d.intoPool) ? d.intoPool : [];
            if (!pool.length) return;
            const alt = b.rng.pick(pool);
            const onFoe = b.rng.chance(0.5);
            if (!onFoe && !f.alive) return;
            if (onFoe && !b.foe(owner.side)?.fighter?.alive) return;
            runEffects(b, owner, b.foe(owner.side), [{
                type: 'mirrorForm', target: 'self', duration, intoData: alt,
                hpBonusPercent: Number(d.hpBonusPercent) || 0, inheritAwake: true, onFoe
            }]);
            owner.addMod(new Modifier({ key: 'mirrorPactLock', tag: 'mech', team: true, replace: true,
                durationMs: duration * 1000 + 500, data: { mech: 'mirrorPact' } }));
            announce(b, owner, d, '🪞 PACTO DA MÁSCARA');
        } });
    return { self };
} });

// ---------- RUPTURA: fome passiva + invocação de corrompidos de outros mundos ----------
// O dreno passivo usa damageFighter (respeita intangível) e tira energia da barra do time inimigo.
// A ruptura escolhe um nome do `roster` com o RNG da partida e invoca um boneco volley com
// `corruptedTypes`: o tipo do personagem vem trocado por Trevas, como pede a lore de Mefyst.
defineMechanic('rift', { build(d, i, f) {
    const every = sec(d.every, 24);
    let acc = d.first > 0 ? every - d.first * 1000 : 0;
    const roster = (d.roster || []).filter(x => x && x.name);
    const drainMs = Math.max(0.5, Number(d.drainEvery ?? 2)) * 1000;
    const drainHp = Math.max(0, Number(d.drainHp ?? 0));
    const drainPct = Math.max(0, Number(d.drainPct ?? 0));
    const drainEnergy = Math.max(0, Number(d.drainEnergy ?? 0));
    const source = d.drainSource || '🕳️ Fome Interdimensional';
    let drainAcc = 0;
    const self = new Modifier({ key: `mech:${i}`, tag: 'mech', data: { mech: 'rift' },
        onTick(dt, m, owner, b) {
            if (b.winner || !f.alive || owner.fighter !== f) return;
            const Q = b.foe(owner.side);

            drainAcc += dt;
            while (drainAcc >= drainMs) {
                drainAcc -= drainMs;
                for (const t of Q.team) {
                    if (!t.alive) continue;
                    const amount = Math.floor(drainHp + (drainPct / 100) * (t.maxHp || 1));
                    if (amount > 0) b.damageFighter(Q, t, amount, { source });
                }
                // Intangível bloqueia também o dreno de energia (não é só o HP).
                if (drainEnergy > 0 && Q.fighter?.alive && Q.energy > 0 && !Q.isIntangible?.()) {
                    Q.energy = Math.max(0, Q.energy - drainEnergy);
                }
                b.checkDeaths(Q);                              // dreno passivo também pode derrubar alguém
            }

            acc += dt;
            if (acc < every) return;
            acc -= every;
            if (!roster.length) return;
            const pick = b.rng.pick(roster);
            b.emit('mech', { side: owner.side, name: f.name,
                title: (d.banner || '🕳️ RUPTURA').replace('{name}', pick.name),
                sub: (d.sub || '{world} · corrompido para Trevas').replace('{world}', pick.world || 'outro mundo'),
                tone: d.tone || 'dmg' });
            runEffects(b, owner, Q, [normalize({
                type: 'summon', target: 'self', mode: 'volley',
                name: pick.name, icon: pick.icon || '🌀',
                atkPercent: d.atkPercent ?? 45, every: d.summonEvery ?? 3,
                duration: d.duration ?? 14, hp: d.hp ?? 0,
                corruptedTypes: ['Trevas'], world: pick.world
            })]);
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

// ---------- BARRAS: N barras que absorvem dano (ou só hits) dentro da janela ----------
// Modo HP (padrão): cada barra absorve dano e some ao chegar a 0.
// Modo GOLPES (hits > 0): dano não as quebra; cada golpe que CONECTA tira 1 ponto de 5 (ou o que for).
// Enquanto uma barra estiver de pé, o chefe ganha bônus: +regenMult na energia (1,3 = +30%) e +atkPerAliveBar ATK por barra viva.
// Se a janela fechar com barras de pé, cada uma dá +atkPerBar de ATK PERMANENTE. Quebrar todas deixa o chefe vulnerável.
defineMechanic('ward', { build(d, i, f, P) {
    const every = sec(d.every, 20);
    const count = Math.max(1, Number(d.count) || 2);
    const hitsMode = Number(d.hits) > 0;
    const hp = hitsMode ? Math.max(1, Math.floor(Number(d.hits))) : Math.max(1, Number(d.hp) || 40);
    const windowMs = sec(d.window, 10);
    const atkPer = Math.max(0, Number(d.atkPerBar ?? 3));
    const aUp = Math.max(0, Number(d.atkPerAliveBar ?? 0));
    const regenUp = Number(d.regenMult) > 1 ? Number(d.regenMult) : 1;
    const vuln = sec(d.breakVulnerable, 4);
    const takenMult = (Number(d.takenMult) > 0 && Number(d.takenMult) < 1) ? Number(d.takenMult) : 1;
    const data = { mech: 'ward', bars: [], max: hp, count, left: 0, hitsMode };
    let acc = d.first > 0 ? every - d.first * 1000 : 0;
    let upMod = null;
    const dropUp = (owner) => {
        if (upMod) { owner.removeMods(x => x === upMod); upMod = null; }
    };
    const syncUp = (owner) => {                     // mantém o bônus "enquanto de pé" casado com as barras vivas
        if (!aUp && regenUp === 1) return;
        if (!data.bars.length) return dropUp(owner);
        if (!upMod) {
            upMod = owner.addMod(new Modifier({ key: `mech:${i}:up`, tag: 'mech', replace: true, durationMs: windowMs,
                stats: { atk: aUp * data.bars.length }, mult: regenUp !== 1 ? { regen: regenUp } : {},
                data: { mech: 'wardUp' } })) || null;
        } else {
            upMod.stats.atk = aUp * data.bars.length;
        }
    };
    const self = new Modifier({ key: `mech:${i}`, tag: 'mech', stats: { atk: 0 }, data,
        onTick(dt, m, owner, b) {
            if (b.winner || owner.fighter !== f || !f.alive) return;
            if (!data.bars.length && !data.left) {
                acc += dt;
                if (acc < every) return;
                acc = 0;
                data.bars = Array.from({ length: count }, () => hp);
                data.left = windowMs;
                syncUp(owner);
                b.emit('mech', { side: P.side, name: f.name, title: d.banner || '🛡️ BARRAS DE ENERGIA',
                    sub: hitsMode ? `${count} barra(s) — cada uma precisa de ${Math.floor(Number(d.hits))} golpes em ${Math.round(windowMs / 1000)}s` : `${count} barra(s) — quebre todas em ${Math.round(windowMs / 1000)}s`, tone: 'buff' });
                b.emit('ward', { side: P.side, name: f.name, bars: [...data.bars], max: hp, left: windowMs });
                return;
            }
            if (!data.bars.length) { data.left = 0; acc = 0; return; }
            data.left -= dt;
            if (data.left > 0) return;
            const left = data.bars.length;
            data.bars = []; data.left = 0; acc = 0;
            dropUp(owner);
            if (atkPer && left) m.stats.atk += atkPer * left;
            b.emit('ward', { side: P.side, name: f.name, bars: [], max: hp, left: 0, failed: left, atk: atkPer * left });
            b.emit('mech', { side: P.side, name: f.name, title: d.failBanner || '⚡ ENERGIA ENDURECIDA',
                sub: `${left} barra(s) sobreviveram: +${atkPer * left} ATK permanente`, tone: 'dmg' });
        },
        onIncoming(hit, m, owner, b) {
            if (hit.target !== f || !data.bars.length || hit.amount <= 0) return;
            if (hit.blocked) return;                                          // golpe parado no escudo não conta como golpe na barra
            if (takenMult < 1) hit.amount = Math.max(0, Math.ceil(hit.amount * takenMult));
            if (hitsMode) {
                // UM golpe = 1 ponto de barra, não importa o dano
                let rest = 1, broken = 0;
                while (rest > 0 && data.bars.length) {
                    data.bars[0] -= 1; rest -= 1;
                    if (data.bars[0] <= 0) { data.bars.shift(); broken++; }
                }
                if (broken) b.emit('wardBreak', { side: P.side, name: f.name, left: data.bars.length, total: count });
            } else {
                let rest = hit.amount, broken = 0;
                while (rest > 0 && data.bars.length) {
                    const take = Math.min(data.bars[0], rest);
                    data.bars[0] -= take; rest -= take;
                    if (data.bars[0] <= 0) { data.bars.shift(); broken++; }
                }
                hit.amount = rest;
                if (broken) b.emit('wardBreak', { side: P.side, name: f.name, left: data.bars.length, total: count });
            }
            syncUp(owner);
            if (!data.bars.length) {
                data.left = 0; acc = 0;
                dropUp(owner);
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

// ---------- CARGA: avisa, carrega um golpe pesado e o desfere ----------
// Se o golpe for evitado com INTANGÍVEL ou ESCUDO, o chefe "bate a cabeça": fica exposto
// (mult.taken alto) por alguns segundos. É a resposta para quem só defendia — o jogador
// precisa escolher entre bloquear e explorar a janela.
defineMechanic('charge', { build(d, i, f, P) {
    const every = sec(d.every, 22);
    const windup = sec(d.windup ?? d.chargeS, 2.5);
    const first = Number(d.first) > 0 ? every - Number(d.first) * 1000 : 0;
    const pct = Number(d.atkPercent ?? 180);
    const flat = Math.max(0, Number(d.value) || 0);
    const vulnMult = Number(d.vulnMult ?? 2.25);
    const vulnMs = sec(d.vulnS ?? 5, 5);
    let acc = first, left = 0, charging = false;
    const data = { mech: 'charge', charging: false };
    const self = new Modifier({ key: `mech:${i}`, tag: 'mech', data,
        onTick(dt, m, owner, b) {
            if (b.winner || !f.alive || owner.fighter !== f) return;
            if (charging) {
                left -= dt;
                if (left > 0) return;
                charging = false;
                data.charging = false;
                const Q = b.foe(owner.side);
                if (!Q.fighter.alive) return;
                const raw = Math.max(1, Math.floor(owner.stat('atk') * pct / 100) + flat);
                const hit = {
                    amount: Math.max(1, Math.floor(raw * owner.mult('dealt') * Q.mult('taken'))),
                    crit: false, blocked: false, attacker: owner, defender: Q, target: Q.fighter,
                    direct: true, source: d.banner || '💥 GOLPE CARREGADO'
                };
                // A defesa é decidida ANTES de deliver: intangível e escudo saem cedo e não
                // chegam ao hook "after" do golpe.
                const dodged = Q.isIntangible?.(Q.fighter) || Q.mods.some(x => x.key === 'shield');
                b.deliver(hit);
                b.checkDeaths(Q);
                if (dodged && !b.winner) {
                    owner.addMod(new Modifier({ key: 'chargeStun', tag: 'debuff', durationMs: vulnMs,
                        mult: { taken: vulnMult }, data: { mech: 'charge', exposed: true } }));
                    b.emit('mech', { side: owner.side, name: f.name,
                        title: d.dodgeBanner || '💥 ELE BATE A CABEÇA!',
                        sub: `exposto por ${Math.round(vulnMs / 1000)}s — leva ${vulnMult}x de dano`, tone: 'good' });
                }
                return;
            }
            acc += dt;
            if (acc < every) return;
            acc = 0;
            charging = true;
            left = windup;
            data.charging = true;
            announce(b, owner, d, '⚡ CARREGANDO ATAQUE');
        }
    });
    return { self };
} });

// ---------- ENGOLHIDA: a arena fica vermelha, todo mundo sangra e ele recebe o dobro de dano ----------
defineMechanic('engulf', { build(d, i, f, P) {
    const every = sec(d.every, 28);
    const dur = sec(d.duration, 8);
    const dps = Math.max(1, Number(d.dps) || 2);
    const taken = Number(d.takenMult) || 2;
    let acc = d.first > 0 ? every - d.first * 1000 : 0;
    let active = null;
    const self = new Modifier({ key: `mech:${i}`, tag: 'mech', data: { mech: 'engulf' },
        onTick(dt, m, owner, b) {
            if (b.winner || !f.alive || owner.fighter !== f) return;
            if (owner.has('warmup')) return;
            if (active) {
                active.left -= dt; active.acc += dt;
                while (active.acc >= 1000 && !b.winner) {
                    active.acc -= 1000;
                    for (const s of ['a', 'b']) {
                        const Q = b.player(s);
                        for (const t of Q.team) if (t.alive) b.damageFighter(Q, t, dps, { source: '🟥 Engolhida' });
                        b.checkDeaths(Q);
                    }
                }
                if (active.left > 0) return;
                active = null;
                m.data.active = false;
                owner.removeMods(x => x.data?.mech === 'engulf' && x !== m);
                b.emit('mech', { side: owner.side, name: f.name, title: d.endBanner || '🟥 A ARENA RESPIRA', sub: '', tone: 'good' });
                return;
            }
            acc += dt;
            if (acc < every) return;
            acc = 0;
            active = { left: dur, acc: 0 };
            m.data.active = true;
            owner.addMod(new Modifier({ key: `mech:${i}:on`, tag: 'mech', replace: true, durationMs: dur,
                mult: { taken }, data: { mech: 'engulf' } }));
            announce(b, owner, d, '🟥 ENGOLHIDA');
            b.emit('arenaFx', { engulf: true });
        } });
    return { self };
} });

// ---------- FRAQUEZA: leva mais dano de um tipo (ex.: Elétrico) ou PAPEL (ex.: Fofo) ----------
// `roles` aceita papel(es) do atacante; `types`, afinidades. Configurar os dois vale como OU.
defineMechanic('weakness', { build(d, i, f) {
    const types = (d.types || []).map(x => String(x).toLowerCase()).filter(Boolean);
    const roles = (Array.isArray(d.roles) ? d.roles : d.role ? [d.role] : [])
        .map(x => String(x).toLowerCase()).filter(Boolean);
    const mult = Number(d.mult) || 1.5;
    if (!types.length && !roles.length) return {};
    const self = new Modifier({ key: `mech:${i}`, tag: 'mech', data: { mech: 'weakness' },
        onIncoming(hit) {
            const foe = hit.attacker?.fighter;
            if (!foe) return;
            const at = typesOf(foe).map(x => String(x).toLowerCase());
            const role = String(foe.role || '').toLowerCase();
            if (!((types.length && at.some(t => types.includes(t))) || (roles.length && roles.includes(role)))) return;
            hit.amount = Math.max(1, Math.floor(hit.amount * mult));
        } });
    return { self, announceOnInstall: false };
} });

// ---------- REAÇÃO A CRÍTICO: "ao levar crítico, ele faz alguma coisa" ----------
// "when": "taken" (padrão) reage quando o DONO leva o crítico; "dealt" quando ele crita;
// "any" reage a QUALQUER crítico da luta, independente de quem levou dano.
// order 20: roda depois de guarda (10) e crit_resist (15), então reflect/cura usam o dano já reduzido.
// Efeitos são quaisquer efeitos do effects.js (stat, heal, shield, summon, energy...).
defineMechanic('crit_react', { build(d, i, f) {
    const effects = (d.effects || []).map(normalize);
    const reflect = Math.max(0, Math.min(2, Number(d.reflect) || 0));
    const hpBelow = d.hpBelow != null ? Number(d.hpBelow) : null;
    const max = Number(d.max) > 0 ? Number(d.max) : Infinity;
    const cooldown = sec(d.cooldown, 0);
    const when = d.when === 'dealt' || d.when === 'any' ? d.when : 'taken';
    const dealt = when === 'dealt';
    let n = 0, last = -Infinity;
    const self = new Modifier({ key: `mech:${i}`, tag: 'mech', order: 20, data: { mech: 'crit_react' },
        onCrit(e, m, owner, b) {
            if (b.winner || !f.alive || owner.fighter !== f || e.hit?.direct) return;
            if (when === 'taken' && e.defender !== owner) return;
            if (when === 'dealt' && e.attacker !== owner) return;
            if (d.onlyUnresisted && e.hit?.critResisted) return;
            if (hpBelow != null && f.hp / f.maxHp > hpBelow) return;
            if (n >= max || b.time - last < cooldown) return;
            n++; last = b.time;
            if (reflect > 0 && when === 'taken' && e.attacker && e.hit)
                e.hit.reflect = (e.hit.reflect || 0) + Math.max(1, Math.floor(e.amount * reflect));
            if (effects.length) {
                // effectsTarget manda no destino, não o "target" de cada efeito (forceTarget).
                const who = d.effectsTarget === 'self' ? owner
                    : d.effectsTarget === 'critter' ? e.attacker
                    : d.effectsTarget === 'victim' ? e.defender
                    : (dealt ? e.defender : e.attacker) || b.foe(owner.side);
                runEffects(b, owner, who, effects, { forceTarget: 'foe' });
            }
            b.emit('critReact', { side: owner.side, name: f.name, by: e.attacker?.fighter?.name || '', amount: e.amount });
            if (d.banner) announce(b, owner, d, '💢 REAÇÃO AO CRÍTICO');
        } });
    return { self };
} });

// ---------- ARMADURA: reduz X% do dano recebido; pode ser suspensa por outra mecânica ----------
// "suspendedBy": 'engulf' faz a redução sumir enquanto a mecânica correspondente estiver com
// data.active === true (a goela aberta da Mandragora, por exemplo). Volta automaticamente depois.
defineMechanic('armor', { build(d, i, f, P) {
    const keep = Math.max(0, Math.min(0.95, 1 - Number(d.reduction ?? 30) / 100));
    const suspendedBy = d.suspendedBy || null;
    const energyOnHit = Math.max(0, Number(d.energyOnHit) || 0);
    const self = new Modifier({ key: `mech:${i}`, tag: 'mech', order: 12, data: { mech: 'armor' },
        onIncoming(hit) {
            if (hit.amount <= 0 || hit.armored) return;
            if (suspendedBy && P.mods.some(m => m.data?.mech === suspendedBy && m.data.active)) return;
            hit.amount = Math.max(1, Math.floor(hit.amount * keep));
            hit.armored = true;
            if (energyOnHit) P.gain(energyOnHit);
        } });
    return { self };
} });

// ---------- FREIO: causa menos dano a uma afinidade (ex.: Fofo) ----------
defineMechanic('dampen', { build(d, i, f) {
    const role = String(d.role || '').toLowerCase();
    const mult = Number(d.mult);
    if (!role || !(mult > 0)) return {};
    const self = new Modifier({ key: `mech:${i}`, tag: 'mech', data: { mech: 'dampen' },
        onOutgoing(hit) {
            const r = hit.defender?.fighter?.role;
            if (r == null || String(r).toLowerCase() !== role) return;
            hit.amount = Math.max(1, Math.floor(hit.amount * mult));
        } });
    return { self, announceOnInstall: false };
} });

// ---------- CUSPIDO DE CHAMA NA RETAGUARDA: ácido vai nos de trás, não no da frente ----------
// A cada N segundos, cospe ácido em todo lutador VIVO que não está na frente. Não bate no da frente.
defineMechanic('acidSpit', { build(d, i, f) {
    const every = sec(d.every, 15);
    const first = Number(d.first) > 0 ? every - Number(d.first) * 1000 : 0;
    const dmgPct = Math.max(1, Number(d.damage ?? 60));
    const toxicDmg = Math.max(1, Number(d.toxicDmg ?? 2));
    const toxicDur = Math.max(3, Number(d.toxicDuration ?? 5));
    let acc = first;
    const self = new Modifier({ key: `mech:${i}`, tag: 'mech', data: { mech: 'acidSpit' },
        onTick(dt, m, owner, b) {
            if (b.winner || !f.alive || owner.fighter !== f) return;
            if (owner.has('warmup')) return;
            acc += dt;
            if (acc < every) return;
            acc -= every;
            const Q = b.foe(owner.side);
            const front = Q.fighter;
            const backline = Q.team.filter(x => x.alive && x !== front);
            if (!backline.length) return;             // ninguém atrás: nada acontece
            for (const t of backline) {
                const dmg = Math.max(1, Math.floor(owner.stat('atk') * dmgPct / 100));
                b.damageFighter(Q, t, dmg, { source: '🧪 Ácido da retaguarda' });
                b.infect(Q, t, toxicDmg, toxicDur);
            }
            b.checkDeaths(Q);
            b.emit('mech', { side: owner.side, name: f.name, title: d.banner || '🧪 CUSPIPE DE ÁCIDO',
                sub: 'retaguarda queimando!', tone: 'dmg' });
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
    if (f.boss === true || f.tier === 'boss') {
        // Todo chefe é imune a atordoamento desde o 1º segundo — não depende de fase.
        P.addMod(new Modifier({ key: 'mech:boss-immunity', tag: 'mech', persist: true,
            flags: ['immune:stunned'], data: { mech: 'boss', immune: ['stunned'] } }));
        P.removeMods(x => x.key === 'stun');
    }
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
            for (const ef of (d.effects || [])) bits.push(describeEffect(ef));
            if ((d.immune || []).length) bits.push(`imune a ${d.immune.map(x => IMMUNE[x] || x).join(', ')}`);
            return `${d.banner || '👹 Fase final'}: abaixo de ${Math.round((d.hpBelow ?? 0.5) * 100)}% de vida — ${bits.join(', ') || 'muda de forma'}`;
        }
        case 'pulse':
            return `${d.banner ? d.banner + ': ' : '⏱️ '}a cada ${d.every || 15}s — ${(d.effects || []).map(describeEffect).join(' · ')}`;
        case 'crit_react': {
            const bits = [];
            if (d.reflect) bits.push(`devolve ${Math.round(d.reflect * 100)}% do dano do crítico`);
            for (const ef of (d.effects || [])) bits.push(describeEffect(ef));
            const when = d.when === 'dealt' ? 'quando ele crita'
                : d.when === 'any' ? 'quando QUALQUER lutador crita' : 'quando leva um crítico';
            const limit = d.max ? ` (até ${d.max}x)` : d.cooldown ? ` (a cada ${d.cooldown}s)` : '';
            return `${d.banner || '💢 Reação'}: ${when}${d.hpBelow ? ` abaixo de ${Math.round(Number(d.hpBelow) * 100)}% de vida` : ''} — ${bits.join(' · ') || 'reage'}${limit}`;
        }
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
        case 'charge': {
            const mult = d.vulnMult ?? 2.25;
            return `${d.banner || '⚡ Ataque carregado'}: a cada ${d.every || 22}s ele avisa e carrega por ${d.windup || d.chargeS || 2.5}s. Se você evitar com intangível ou escudo, ${d.dodgeBanner || 'ele bate a cabeça'} e leva ${mult}x de dano por ${d.vulnS || 5}s.`;
        }
        case 'enrage':
            return `${d.banner || '🔥 Fúria'}: depois de ${d.afterS || 60}s de luta, ganha +${d.atk ?? 1} ATK a cada ${d.everyS || 10}s (até ${d.max ?? 8}x)`;
        case 'acidSpit': {
            const dps = Math.max(1, Number(d.toxicDmg ?? 2));
            return `${d.banner || '🧪 Cuspe de Ácido'}: a cada ${d.every || 15}s cospe ácido na retaguarda — ${d.damage ?? 60}% do ATK + ${dps} de veneno por segundo por ${d.toxicDuration ?? 5}s. O da frente não é atingido.`;
        }
        case 'ward': {
            const barText = d.hits
                ? `${d.count || 2} barra(s) de ${d.hits} golpes cada (dano não conta — só golpe conectado; golpe parado no escudo não conta)`
                : `${d.count || 2} barra(s) de ${d.hp || 40} HP`;
            const upBits = [];
            if (Number(d.regenMult) > 1) upBits.push(`energia ${Math.round((Number(d.regenMult) - 1) * 100)}% mais rápida`);
            if (Number(d.atkPerAliveBar) > 0) upBits.push(`+${d.atkPerAliveBar} ATK por barra de pé`);
            return `${d.banner || '🛡️ Barras de energia'}: a cada ${d.every || 20}s ergue ${barText} por ${d.window || 10}s.${upBits.length ? ` Enquanto de pé, ${upBits.join(' e ')}.` : ''} ${d.hits ? 'Dano não quebra as barras.' : `Barra que sobrar dá +${d.atkPerBar ?? 3} ATK permanente.`} Quebrar todas deixa o chefe vulnerável.`;
        }
        case 'starve': {
            const pct = Math.round((d.mult ?? 0.35) * 100);
            return `${d.banner || '🔋 Fome de Energia'}: o núcleo dele regenera energia ${pct}% mais devagar (alma única, time dividido).`;
        }
        case 'engulf': {
            const secs = Math.round(sec(d.duration, 8) / 1000);
            return `${d.banner || '🟥 Engolhida'}: a cada ${d.every || 28}s engole a equipe por ${secs}s — a arena fica vermelha, todo mundo leva ${d.dps || 2} de dano por segundo e ele recebe ${d.takenMult || 2}x de dano.`;
        }
        case 'armor': {
            const pct = Math.round(Number(d.reduction ?? 30));
            const off = d.suspendedBy === 'engulf' ? ' Enquanto a goela está aberta, perde essa proteção.'
                : d.suspendedBy ? ` Enquanto ${d.suspendedBy} estiver ativo, perde essa proteção.` : '';
            return `${d.banner || '🛡️ Armadura'}: reduz ${pct}% do dano recebido.${off}`;
        }
        case 'weakness': {
            const labels = [
                ...(d.types || []).map(typeLabel),
                ...(Array.isArray(d.roles) ? d.roles : d.role ? [d.role] : []).map(typeLabel)
            ];
            return `${d.banner || '⚡ Fraqueza'}: leva ${d.mult || 1.5}x de dano de ${labels.join(', ') || 'um tipo'}.`;
        }
        case 'dampen': {
            const less = Math.round((1 - (Number(d.mult) || 0.3)) * 100);
            return `${d.banner || '🧸 Freio'}: causa ${less}% menos dano a personagens ${typeLabel(d.role)}.`;
        }
        case 'mirrorPact':
            return `${d.banner || '🪞 Pacto da Máscara'}: a cada ${d.every || 30}s sortea um personagem do catálogo e, por ${d.duration || 10}s, troca de lugar com ele (+${d.hpBonusPercent ?? 15}% de vida e os despertares dele). Nunca os dois ao mesmo tempo.`;
        case 'rift': {
            const hp = Number(d.drainHp) || 0, pct = Number(d.drainPct) || 0, energy = Number(d.drainEnergy) || 0;
            const drain = hp || pct || energy
                ? ` Drena ${hp} HP${pct ? ` + ${pct}% da vida máxima` : ''}${energy ? ` e ${energy} energia` : ''} a cada ${d.drainEvery || 2}s.`
                : '';
            return `${d.banner || '🕳️ Ruptura'}:${drain} A cada ${d.every || 24}s invoca um personagem de outro mundo corrompido para Trevas por ${d.duration || 14}s.`;
        }
        default: return `Mecânica: ${d.type}`;
    }
}