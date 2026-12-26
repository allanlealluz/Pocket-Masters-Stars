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
//   opening    reduz o dano recebido normalmente e abre a guarda em janelas periódicas (leva mais dano)
//   legion     invoca legionários que atacam junto e buffam o ATK enquanto vivos
//   wildfire   incendeia quem está na frente; se já estiver em chamas, espalha e sobe de nível
//   rage       acumula +ATK permanente a cada golpe recebido (ignora dano direto/bloqueado)
//   uprising   ao cruzar limiares de vida, invoca gladiadores rebeldes e ganha pressa
//   stampede   carga em área que ignora escudo e aplica fraqueza em área
//   tactician  dispela os buffs do alvo, aplica fraqueza e ganha +ATK permanente por buff removido
//   charm      atordoa quem está na frente, drena energia e cura o próprio chefe
//   guerrilla  aplica sangramento no alvo da frente e ganha pressa (emboscada)
//   mirage     ganha esquiva e postura de contra-ataque periodicamente
//   scourge    bloqueia a cura inimiga enquanto vive; seus golpes aplicam sangramento
//   testudo    reduz dano recebido por alguns segundos, acumula golpes e devolve dano em área
//   conquest   conquistas (inimigos a ≤50% ou mortos) dão cura, pressa e +ATK permanente ao chefe
//   giftbag    distribui presentes periódicos aos aliados vivos (pilhas de +ATK; Sem Buffs bloqueia)
//   sleighGuard reduz o dano recebido por aliado vivo; sozinho fica exposto e leva mais dano
//
// Imunidade: "immune": ["stunned"] bloqueia qualquer modificador que carregue essa flag.
// Chefes (`boss: true`) também recebem `immune:stunned` automaticamente desde o início da luta,
// sem precisar esperar uma fase. Flags úteis: stunned, shocked, energyLock, noSwitch, noBuffs.
import { Modifier } from './modifiers.js';
import { EFFECTS, normalize, runEffects } from './effects.js';
import { describeEffect, typeLabel } from './describe.js';
import { typesOf } from './types.js';
import { isBossFighter } from '../core/balance.js';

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

// ---------- GUARDA ABERTA (Adriano): tanque normal + janelas de vulnerabilidade ----------
defineMechanic('opening', { build(d, i, f) {
    const every = sec(d.every, 16);
    const first = Number(d.first) > 0 ? Number(d.first) : 0;
    const openMs = sec(d.openS ?? d.open, 5);
    const keep = Math.max(0.05, Math.min(1, Number(d.keep ?? 0.45)));
    const openMult = Math.max(1, Number(d.openMult ?? 1.6));
    const regenMult = Number(d.regenMult) > 0 ? Number(d.regenMult) : 1;
    const data = { mech: 'opening', open: false, left: 0 };
    let acc = first > 0 ? Math.max(0, every - first * 1000) : 0;
    const self = new Modifier({ key: `mech:${i}`, tag: 'mech', data,
        mult: regenMult !== 1 ? { regen: regenMult } : {},
        onTick(dt, m, owner, b) {
            if (b.winner || !f.alive || owner.fighter !== f) return;
            acc += dt;
            if (data.open) {
                data.left -= dt;
                if (data.left <= 0) {
                    data.open = false; data.left = 0;
                    b.emit('mech', { side: owner.side, name: f.name, title: d.closeBanner || '🗿 GUARDA FECHADA',
                        sub: d.closeSub || `volta a reduzir o dano recebido em ${Math.round((1 - keep) * 100)}%`, tone: 'good' });
                    b.emit('opening', { side: owner.side, name: f.name, open: false, left: 0 });
                }
            }
            if (!data.open && acc >= every) {
                acc -= every;
                data.open = true; data.left = openMs;
                announce(b, owner, d, '🗿 GUARDA ABERTA');
                b.emit('opening', { side: owner.side, name: f.name, open: true, left: openMs });
            }
        },
        onIncoming(hit, m, owner, b) {
            if (b.winner || !f.alive || owner.fighter !== f || hit.target !== f) return;
            if (hit.blocked || hit.amount <= 0 || hit.opening) return;
            hit.amount = Math.max(1, Math.floor(hit.amount * (data.open ? openMult : keep)));
            hit.opening = true;
        } });
    return { self };
} });

// ---------- LEGIÃO: invoca um legionário que ataca junto e buffa o ATK enquanto vive ----------
defineMechanic('legion', { build(d, i, f) {
    const every = sec(d.every, 18);
    const first = Number(d.first) > 0 ? Number(d.first) : 0;
    let acc = first > 0 ? Math.max(0, every - first * 1000) : 0;
    const duration = Math.max(1, Number(d.duration ?? 12));
    const attacks = Math.max(1, Number(d.attacks ?? 3));
    const atkPercent = Number(d.atkPercent ?? 35);
    const buffAtk = Number(d.buff?.stats?.atk ?? d.buffAtk ?? 2);
    const ef = { type: 'summon', target: 'self', mode: 'assist',
        name: d.summonName || 'Legionário de César', icon: d.summonIcon || '🛡️',
        atkPercent, duration, attacks, buff: { stats: { atk: buffAtk } } };
    const self = new Modifier({ key: `mech:${i}`, tag: 'mech', data: { mech: 'legion' },
        onTick(dt, m, owner, b) {
            if (b.winner || !f.alive || owner.fighter !== f) return;
            if (owner.has('warmup')) return;
            acc += dt;
            if (acc < every) return;
            acc -= every;
            announce(b, owner, d, '🦅 LEGIÃO DE CÉSAR');
            EFFECTS.summon.apply({ b, src: owner, ef });
            b.emit('legion', { side: owner.side, name: f.name, summon: ef.name, duration, attacks, atkPercent, buffAtk });
        } });
    return { self };
} });

// ---------- INCÊNDIO: chamas no alvo da frente; se já queima, espalha e sobe de nível ----------
defineMechanic('wildfire', { build(d, i, f) {
    const every = sec(d.every, 14);
    const first = Number(d.first) > 0 ? Number(d.first) : 0;
    let acc = first > 0 ? Math.max(0, every - first * 1000) : 0;
    const duration = Math.max(1, Number(d.duration ?? (every / 1000 + 1)));
    const tickS = Math.max(0.5, Number(d.tick ?? 1));
    const maxLevel = Math.max(1, Number(d.maxLevel ?? 4));
    const startPct = Number(d.atkPercent ?? 12);
    const stepPct = Number(d.atkStep ?? 6);
    let level = 0;
    const self = new Modifier({ key: `mech:${i}`, tag: 'mech', data: { mech: 'wildfire', level: 0, maxLevel },
        onTick(dt, m, owner, b) {
            if (b.winner || !f.alive || owner.fighter !== f) return;
            if (owner.has('warmup')) return;
            acc += dt;
            if (acc < every) return;
            acc -= every;
            const Q = b.foe(owner.side);
            if (!Q.fighter?.alive) return;
            const burning = (player, index) => player.mods.some(x => x.key === 'flames'
                && (x.owner == null || x.owner === index));
            const frontBurning = burning(Q, Q.active);
            if (frontBurning) level = Math.min(maxLevel, Math.max(1, level) + 1);
            else if (level < 1) level = 1;
            const pct = startPct + (level - 1) * stepPct;
            const list = frontBurning
                ? Q.team.map((t, j) => ({ t, j })).filter(x => x.t.alive)
                : [{ t: Q.fighter, j: Q.active }];
            let any = false;
            const prev = Q.active;
            try {
                for (const { t, j } of list) {
                    if (!t.alive || Q.isIntangible?.(t) || Q.isInLimbo?.(t)) continue;
                    Q.active = j;
                    EFFECTS.flames.apply({ b, src: owner, dst: Q,
                        ef: { type: 'flames', target: 'enemy', atkPercent: pct, value: 0, duration, every: tickS } });
                    any = true;
                }
            } finally { Q.active = prev; }
            if (!any) return;
            b.interrupt(Q, 'incêndio');
            m.data.level = level;
            b.emit('mech', { side: owner.side, name: f.name,
                title: frontBurning ? (d.spreadBanner || d.banner || '🔥 INCÊNDIO GERAL') : (d.banner || '🔥 CHAMAS DE NERO'),
                sub: `${frontBurning ? 'espalha' : 'incendeia a frente'} · nível ${level} (${pct}% do ATK/s)`, tone: 'dmg' });
            b.emit('wildfire', { side: owner.side, name: f.name, level, pct, spread: frontBurning,
                targets: list.length, duration });
        } });
    return { self };
} });

// ---------- FÚRIA RECEBIDA: cada golpe recebido acumula ATK permanente ----------
defineMechanic('rage', { build(d, i, f) {
    const step = Number(d.atk) > 0 ? Number(d.atk) : 1;
    const max = Math.max(1, Number(d.max ?? 8));
    const self = new Modifier({ key: `mech:${i}`, tag: 'mech', stats: { atk: 0 },
        data: { mech: 'rage', stacks: 0, max },
        onIncoming(hit, m, owner, b) {
            if (b.winner || !f.alive || owner.fighter !== f) return;
            if (hit.target !== f || hit.direct || hit.blocked || hit.amount <= 0) return;
            const stacks = Number(m.data.stacks) || 0;
            if (stacks >= max) return;
            m.data.stacks = stacks + 1;
            m.stats.atk = (Number(m.stats.atk) || 0) + step;
            b.emit('rage', { side: owner.side, name: f.name, stacks: m.data.stacks, atk: m.stats.atk, max });
            if (m.data.stacks === max) announce(b, owner, d, '🦁 FÚRIA MÁXIMA');
        } });
    return { self };
} });

// ---------- LEVANTE: ao cruzar limiares de vida, invoca gladiadores e dá pressa ----------
defineMechanic('uprising', { build(d, i, f) {
    const raw = Array.isArray(d.thresholds) && d.thresholds.length ? d.thresholds : [d.hpBelow ?? 0.66, 0.33];
    const thresholds = raw.map(Number).filter(v => v > 0 && v < 1).sort((a, b) => b - a);
    let next = 0;
    const duration = Math.max(1, Number(d.duration ?? 10));
    const attacks = Math.max(1, Number(d.attacks ?? 3));
    const atkPercent = Number(d.atkPercent ?? 38);
    const hasteS = Math.max(1, Number(d.hasteS ?? 5));
    const summonEf = normalize({ type: 'summon', target: 'self', mode: 'assist',
        name: d.summonName || 'Gladiador Rebelde', icon: d.summonIcon || '⚔️',
        atkPercent, duration, attacks });
    const hasteEf = normalize({ type: 'haste', target: 'self', duration: hasteS });
    const self = new Modifier({ key: `mech:${i}`, tag: 'mech', data: { mech: 'uprising', triggered: 0 },
        onTick(dt, m, owner, b) {
            if (b.winner || !f.alive || owner.fighter !== f) return;
            while (next < thresholds.length && !b.winner) {
                const th = thresholds[next];
                if (f.maxHp <= 0 || f.hp / f.maxHp > th) break;
                next++;
                m.data.triggered = next;
                b.emit('mech', { side: owner.side, name: f.name, title: d.banner || '⛓️ REVOLTA DOS GLADIADORES',
                    sub: `abaixo de ${Math.round(th * 100)}%: ${summonEf.name} + pressa`, tone: 'dmg' });
                runEffects(b, owner, b.foe(owner.side), [summonEf, hasteEf]);
                b.emit('uprising', { side: owner.side, name: f.name, threshold: th, summon: summonEf.name,
                    duration, attacks, atkPercent, haste: hasteS });
            }
        } });
    return { self };
} });

// ---------- CARGA EM ÁREA: atropela o time inimigo e aplica fraqueza ----------
defineMechanic('stampede', { build(d, i, f) {
    const every = sec(d.every, 18);
    const first = Number(d.first) > 0 ? Number(d.first) : 0;
    let acc = first > 0 ? Math.max(0, every - first * 1000) : 0;
    const atkPercent = Number(d.atkPercent ?? 55);
    const weakValue = Math.max(1, Math.abs(Number(d.weak ?? 3)));
    const weakS = Math.max(1, Number(d.weakDuration ?? 4));
    const weakEf = normalize({ type: 'weak', target: 'enemy', value: weakValue, duration: weakS, aoe: true });
    const source = d.source || '🐘 CARGA DE ELEFANTES';
    const self = new Modifier({ key: `mech:${i}`, tag: 'mech', data: { mech: 'stampede' },
        onTick(dt, m, owner, b) {
            if (b.winner || !f.alive || owner.fighter !== f) return;
            if (owner.has('warmup')) return;
            acc += dt;
            if (acc < every) return;
            acc -= every;
            const Q = b.foe(owner.side);
            if (!Q.fighter?.alive) return;
            announce(b, owner, d, '🐘 CARGA DE ELEFANTES');
            const raw = Math.max(1, Math.floor(owner.stat('atk') * atkPercent / 100));
            const total = b.direct(owner, Q, raw, { aoe: true, pierce: true, source });
            if (!b.winner) runEffects(b, owner, Q, [weakEf]);
            b.emit('stampede', { side: owner.side, name: f.name, amount: total, weak: weakValue, duration: weakS });
        } });
    return { self };
} });

// ---------- ESTRATEGA: dispela buffs, aplica fraqueza e converte buffs removidos em ATK ----------
defineMechanic('tactician', { build(d, i, f) {
    const every = sec(d.every, 15);
    const first = Number(d.first) > 0 ? Number(d.first) : 0;
    let acc = first > 0 ? Math.max(0, every - first * 1000) : 0;
    const atkPerBuff = Math.max(1, Number(d.atkPerBuff ?? 1));
    const maxGain = Math.max(1, Number(d.max ?? 6));
    const weakValue = Math.max(1, Math.abs(Number(d.weak ?? 3)));
    const weakS = Math.max(1, Number(d.weakDuration ?? 4));
    const dispelEf = normalize({ type: 'dispel', target: 'enemy' });
    const weakEf = normalize({ type: 'weak', target: 'enemy', value: weakValue, duration: weakS });
    const countBuffs = (Q) => Q.mods.filter(x => x.tag === 'buff' && (x.owner == null || x.owner === Q.active)).length;
    const self = new Modifier({ key: `mech:${i}`, tag: 'mech', stats: { atk: 0 }, data: { mech: 'tactician', gained: 0 },
        onTick(dt, m, owner, b) {
            if (b.winner || !f.alive || owner.fighter !== f) return;
            if (owner.has('warmup')) return;
            acc += dt;
            if (acc < every) return;
            acc -= every;
            const Q = b.foe(owner.side);
            if (!Q.fighter?.alive || Q.isInLimbo?.(Q.fighter)) return;
            const before = countBuffs(Q);
            runEffects(b, owner, Q, [dispelEf, weakEf]);
            const removed = Math.max(0, before - countBuffs(Q));
            const gained = Number(m.data.gained) || 0;
            let added = 0;
            if (removed > 0 && gained < maxGain) {
                added = Math.min(removed * atkPerBuff, maxGain - gained);
                m.data.gained = gained + added;
                m.stats.atk = (Number(m.stats.atk) || 0) + added;
            }
            b.emit('mech', { side: owner.side, name: f.name, title: d.banner || '🎯 PLANO DE CIPIÃO',
                sub: removed ? `${removed} buff(s) removido(s) · +${added} ATK permanente` : 'nenhum buff para remover', tone: 'dmg' });
            b.emit('tactician', { side: owner.side, name: f.name, removed, added,
                totalAtk: m.data.gained, weak: weakValue, duration: weakS });
        } });
    return { self };
} });

// ---------- BEIJO: atordoa a frente, drena energia e cura o próprio chefe ----------
defineMechanic('charm', { build(d, i, f) {
    const every = sec(d.every, 16);
    const first = Number(d.first) > 0 ? Number(d.first) : 0;
    let acc = first > 0 ? Math.max(0, every - first * 1000) : 0;
    const stunS = Math.max(0.5, Number(d.stunS ?? 2));
    const drain = Math.max(0, Math.floor(Number(d.drainEnergy ?? 18)));
    const heal = Math.max(0, Number(d.heal ?? 8));
    const self = new Modifier({ key: `mech:${i}`, tag: 'mech', data: { mech: 'charm' },
        onTick(dt, m, owner, b) {
            if (b.winner || !f.alive || owner.fighter !== f) return;
            if (owner.has('warmup')) return;
            acc += dt;
            if (acc < every) return;
            acc -= every;
            const Q = b.foe(owner.side);
            const target = Q.fighter;
            if (!target?.alive) return;
            if (Q.isIntangible?.(target) || Q.isInLimbo?.(target)) return;
            // Atordoamento PESSOAL (o efeito stun comum é de equipe): só quem está na frente.
            const stun = new Modifier({ key: 'stun', tag: 'debuff', durationMs: stunS * 1000,
                flags: ['stunned'], team: false, data: { mech: 'charm' } });
            const stunned = !!Q.addMod(stun);
            if (stunned) {
                b.interrupt(Q, 'charme');
                b.emit('status', { side: Q.side, name: target.name, kind: 'stun', duration: stunS });
            }
            let drained = 0;
            if (drain > 0) {
                const before = Number(Q.energy) || 0;
                Q.energy = Math.max(0, before - drain);
                drained = Math.max(0, before - Q.energy);
            }
            const healed = heal > 0 ? b.heal(owner, f, heal, '🐍 Beijo de Cleópatra') : 0;
            b.emit('mech', { side: owner.side, name: f.name, title: d.banner || '🐍 BEIJO DE CLEÓPATRA',
                sub: `${stunned ? `atordoa ${stunS}s` : 'atordoamento resistido'} · −${drained} energia · +${healed} HP`, tone: 'dmg' });
            b.emit('charm', { side: owner.side, name: f.name, target: target.name, stunned,
                stun: stunS, drained, heal: healed });
        } });
    return { self };
} });

// ---------- EMBOSCADA: sangramento na frente + pressa curta ----------
defineMechanic('guerrilla', { build(d, i, f) {
    const every = sec(d.every, 15);
    const first = Number(d.first) > 0 ? Number(d.first) : 0;
    let acc = first > 0 ? Math.max(0, every - first * 1000) : 0;
    const bleedS = Math.max(1, Number(d.bleedDuration ?? 6));
    const atkPercent = Number(d.atkPercent ?? 10);
    const selfPct = Math.max(0, Math.min(100, Number(d.selfPct ?? 20)));
    const hasteS = Math.max(1, Number(d.hasteS ?? 3));
    const bleedEf = normalize({ type: 'bleed', target: 'enemy', duration: bleedS, every: 1,
        atkPercent, selfPct });
    const hasteEf = normalize({ type: 'haste', target: 'self', duration: hasteS });
    const self = new Modifier({ key: `mech:${i}`, tag: 'mech', data: { mech: 'guerrilla' },
        onTick(dt, m, owner, b) {
            if (b.winner || !f.alive || owner.fighter !== f) return;
            if (owner.has('warmup')) return;
            acc += dt;
            if (acc < every) return;
            acc -= every;
            const Q = b.foe(owner.side);
            if (!Q.fighter?.alive) return;
            b.emit('mech', { side: owner.side, name: f.name, title: d.banner || '🌿 EMBOSCADA GAULESA',
                sub: `sangramento ${bleedS}s · pressa ${hasteS}s`, tone: 'dmg' });
            runEffects(b, owner, Q, [bleedEf, hasteEf]);
            b.emit('guerrilla', { side: owner.side, name: f.name, bleed: bleedS, selfPct,
                atkPercent, haste: hasteS });
        } });
    return { self };
} });

// ---------- MIRAGEM: esquiva e postura de contra-ataque periódicas ----------
defineMechanic('mirage', { build(d, i, f) {
    const every = sec(d.every, 15);
    const first = Number(d.first) > 0 ? Number(d.first) : 0;
    let acc = first > 0 ? Math.max(0, every - first * 1000) : 0;
    const evaBonus = Number(d.eva ?? 35);
    const evaS = Math.max(1, Number(d.evaS ?? 4));
    const counterS = Math.max(1, Number(d.counterS ?? 3.5));
    const counterValue = Number(d.counterValue ?? 10);
    const effects = [
        normalize({ type: 'stat', stat: 'eva', value: evaBonus, target: 'self', duration: evaS }),
        normalize({ type: 'counter', target: 'self', value: counterValue, duration: counterS })
    ];
    const self = new Modifier({ key: `mech:${i}`, tag: 'mech', data: { mech: 'mirage' },
        onTick(dt, m, owner, b) {
            if (b.winner || !f.alive || owner.fighter !== f) return;
            if (owner.has('warmup')) return;
            acc += dt;
            if (acc < every) return;
            acc -= every;
            b.emit('mech', { side: owner.side, name: f.name, title: d.banner || '🌪️ MIRAGEM DO DESERTO',
                sub: `+${evaBonus} esquiva (${evaS}s) · contra-ataque (${counterS}s)`, tone: 'buff' });
            runEffects(b, owner, b.foe(owner.side), effects);
            b.emit('mirage', { side: owner.side, name: f.name, eva: evaBonus, evaS, counterS });
        } });
    return { self };
} });

// ---------- FLAGELO: bloqueia cura inimiga e aplica sangramento em cada golpe ----------
defineMechanic('scourge', { build(d, i, f, P) {
    const bleedS = Math.max(1, Number(d.bleedDuration ?? 5));
    const atkPercent = Number(d.atkPercent ?? 10);
    const selfPct = Math.max(0, Math.min(100, Number(d.selfPct ?? 20)));
    const bleedEf = normalize({ type: 'bleed', target: 'enemy', duration: bleedS, every: 1,
        atkPercent, selfPct });
    const self = new Modifier({ key: `mech:${i}`, tag: 'mech', data: { mech: 'scourge' },
        onOutgoing(hit, m, owner, battle) {
            if (battle.winner || !f.alive || owner.fighter !== f) return;
            if (hit.amount <= 0 || hit.blocked) return;
            const D = hit.defender, T = hit.target;
            if (!D || !T || T === f || !T.alive) return;
            const idx = D.team.indexOf(T);
            if (idx < 0) return;
            const prev = D.active;
            try {
                D.active = idx;
                EFFECTS.bleed.apply({ b: battle, src: owner, dst: D, ef: bleedEf });
            } finally { D.active = prev; }
        } });
    const foe = new Modifier({ key: `mechfoe:${P.side}:${i}`, tag: 'mech', team: true, persist: true,
        flags: ['noHeal'], data: { mech: 'scourge' } });
    return { self, foe };
} });

// ---------- TESTUDO: reduz dano, acumula golpes e devolve dano em área ao fechar ----------
defineMechanic('testudo', { build(d, i, f) {
    const every = sec(d.every, 16);
    const first = Number(d.first) > 0 ? Number(d.first) : 0;
    let acc = first > 0 ? Math.max(0, every - first * 1000) : 0;
    const windowMs = sec(d.window ?? d.duration, 4);
    const keep = Math.max(0.05, Math.min(1, Number(d.keep ?? 0.45)));
    const perHitPct = Number(d.atkPercent ?? 35);
    const maxHits = Math.max(1, Number(d.maxHits ?? 5));
    const data = { mech: 'testudo', active: false, left: 0, hits: 0 };
    const self = new Modifier({ key: `mech:${i}`, tag: 'mech', data,
        onTick(dt, m, owner, b) {
            if (b.winner || !f.alive || owner.fighter !== f) return;
            acc += dt;
            if (data.active) {
                data.left -= dt;
                if (data.left <= 0) {
                    const hits = data.hits;
                    data.active = false; data.left = 0; data.hits = 0;
                    if (hits > 0 && !b.winner) {
                        const Q = b.foe(owner.side);
                        if (Q.fighter?.alive) {
                            const n = Math.min(hits, maxHits);
                            const raw = Math.max(1, Math.floor(owner.stat('atk') * perHitPct / 100 * n));
                            const total = b.direct(owner, Q, raw, { aoe: true, source: d.source || '🛡️ TESTUDO' });
                            b.emit('mech', { side: owner.side, name: f.name, title: d.endBanner || '🛡️ TESTUDO — REVIDE',
                                sub: `${hits} golpe(s) absorvido(s) · ${raw} de dano em área`, tone: 'dmg' });
                            b.emit('testudo', { side: owner.side, name: f.name, active: false, hits,
                                amount: raw, dealt: total });
                        }
                    }
                }
            }
            if (!data.active && acc >= every) {
                acc -= every;
                data.active = true; data.left = windowMs; data.hits = 0;
                announce(b, owner, d, '🛡️ TESTUDO');
                b.emit('testudo', { side: owner.side, name: f.name, active: true, hits: 0, left: windowMs });
            }
        },
        onIncoming(hit, m, owner, b) {
            if (b.winner || !f.alive || owner.fighter !== f) return;
            if (hit.target !== f || !data.active || hit.blocked || hit.amount <= 0 || hit.testudo) return;
            data.hits++;
            hit.amount = Math.max(1, Math.floor(hit.amount * keep));
            hit.testudo = true;
        } });
    return { self };
} });

// ---------- CONQUISTA: inimigos humilhados ou derrotados fortalecem Alexandre ----------
defineMechanic('conquest', { build(d, i, f, P, b) {
    const hpBelow = d.hpBelow != null ? Number(d.hpBelow) : 0.5;
    const max = Math.max(1, Number(d.max ?? 3));
    const atkGain = Math.max(1, Number(d.atk ?? 2));
    const heal = Math.max(0, Number(d.heal ?? 6));
    const hasteS = Math.max(1, Number(d.hasteS ?? 4));
    const hasteEf = normalize({ type: 'haste', target: 'self', duration: hasteS });
    const seen = new Set();
    const Q0 = b?.foe?.(P.side);
    if (Q0) for (const t of Q0.team) {
        if (!t || !t.alive || t.maxHp <= 0 || t.hp / t.maxHp <= hpBelow) seen.add(t);
    }
    const self = new Modifier({ key: `mech:${i}`, tag: 'mech', stats: { atk: 0 },
        data: { mech: 'conquest', count: 0, max },
        onTick(dt, m, owner, battle) {
            if (battle.winner || !f.alive || owner.fighter !== f) return;
            if ((Number(m.data.count) || 0) >= max) return;
            const Q = battle.foe(owner.side);
            for (const t of Q.team) {
                if (!t || seen.has(t)) continue;
                const fallen = !t.alive;
                const low = t.alive && t.maxHp > 0 && t.hp / t.maxHp <= hpBelow;
                if (!fallen && !low) continue;
                seen.add(t);
                if ((Number(m.data.count) || 0) >= max) break;
                m.data.count = (Number(m.data.count) || 0) + 1;
                m.stats.atk = (Number(m.stats.atk) || 0) + atkGain;
                const healed = heal > 0 ? battle.heal(owner, f, heal, '⚔️ Conquista') : 0;
                if (!battle.winner) runEffects(battle, owner, Q, [hasteEf]);
                battle.emit('mech', { side: owner.side, name: f.name, title: d.banner || '⚔️ CONQUISTA',
                    sub: `${t.name} dominado (${m.data.count}/${max}) · +${atkGain} ATK · cura ${healed} · pressa ${hasteS}s`, tone: 'good' });
                battle.emit('conquest', { side: owner.side, name: f.name, target: t.name,
                    count: m.data.count, atk: atkGain, healed, haste: hasteS });
            }
        } });
    return { self };
} });

// ---------- SACO DE PRESENTES: distribui pilhas de +ATK aos aliados vivos ----------
// Presente é um buff PESSOAL por aliado (`team:false`) com key `mech:${i}:gift`: empilha até `max`
// (+`atk` cada) e renova a duração. `noBuffs` bloqueia; Dispel remove (tag 'buff').
// Como todo mod `mech:`, some quando o chefe cai ou troca (syncMechanics limpa `mech:`).
defineMechanic('giftbag', { build(d, i, f) {
    const every = sec(d.every, 10);
    const first = Math.max(0, Number(d.first ?? 4));
    let acc = first > 0 ? Math.max(0, every - first * 1000) : 0;
    const atk = Math.max(1, Number(d.atk ?? 2));
    const max = Math.max(1, Number(d.max ?? 4));
    const durationMs = sec(d.duration, 12);
    const giftKey = `mech:${i}:gift`;
    const self = new Modifier({ key: `mech:${i}`, tag: 'mech', data: { mech: 'giftbag' },
        onTick(dt, m, owner, b) {
            if (b.winner || !f.alive || owner.fighter !== f) return;
            acc += dt;
            if (acc < every) return;
            acc -= every;
            const allies = owner.team.map((fighter, idx) => ({ fighter, idx }))
                .filter(({ fighter }) => fighter && fighter.alive && fighter !== f && !owner.isInLimbo?.(fighter));
            if (!allies.length) return;
            const prev = owner.active;
            const targets = [], blocked = [];
            let stacksSeen = 0;
            try {
                for (const { fighter, idx } of allies) {
                    owner.active = idx;
                    const old = owner.mods.find(x => x.key === giftKey && x.owner === idx);
                    const stacks = Math.min(max, (Number(old?.data?.stacks) || 0) + 1);
                    const added = owner.addMod(new Modifier({ key: giftKey, tag: 'buff', team: false, replace: true,
                        durationMs, stats: { atk: atk * stacks },
                        data: { mech: 'giftbag', stacks, from: f.name } }));
                    if (!added) { blocked.push(fighter.name); continue; }
                    targets.push(fighter.name);
                    stacksSeen = Math.max(stacksSeen, stacks);
                }
            } finally { owner.active = prev; }
            const sub = targets.length
                ? `+${atk} ATK por presente (até ${max}x) para ${targets.length} aliado(s)${blocked.length ? ` · ${blocked.length} bloqueado(s)` : ''}`
                : `presentes bloqueados para ${blocked.length} aliado(s)`;
            b.emit('mech', { side: owner.side, name: f.name, title: d.banner || '🎁 SACO DE PRESENTES', sub, tone: d.tone || 'buff' });
            b.emit('giftbag', { side: owner.side, name: f.name, targets, blocked, atk, max,
                duration: durationMs / 1000, stacks: stacksSeen });
        } });
    return { self };
} });

// ---------- GUARDA DO TRENÓ: protegido pelos aliados vivos; sozinho fica exposto ----------
// A proteção vale só para o próprio chefe (`onIncoming` checa hit.target === f): cada aliado vivo
// reduz `perAlly`% do dano recebido, até `maxReduction`%. Sem nenhum aliado vivo, leva `aloneTaken`x.
defineMechanic('sleighGuard', { build(d, i, f) {
    const perAlly = Math.max(0, Number(d.perAlly ?? 10));
    const maxReduction = Math.max(0, Math.min(95, Number(d.maxReduction ?? 30)));
    const aloneTaken = Math.max(1, Number(d.aloneTaken ?? 1.25));
    const self = new Modifier({ key: `mech:${i}`, tag: 'mech', data: { mech: 'sleighGuard' },
        onIncoming(hit, m, owner, b) {
            if (hit.target !== f || !f.alive || hit.amount <= 0) return;
            const allies = owner.team.filter(t => t && t !== f && t.alive && !owner.isInLimbo?.(t)).length;
            if (!allies) {
                if (aloneTaken !== 1) hit.amount = Math.max(1, Math.floor(hit.amount * aloneTaken));
                return;
            }
            const cut = Math.min(maxReduction, perAlly * allies);
            if (cut > 0) hit.amount = Math.max(1, Math.floor(hit.amount * (1 - cut / 100)));
        } });
    return { self, announceOnInstall: false };
} });

// ---------- instalação ----------
// Chame sempre que o lutador da frente de P mudar (início, troca, queda).
export function syncMechanics(b, P) {
    P.removeMods(m => m.key && m.key.startsWith('mech:'));
    const F = b.foe(P.side);
    F.removeMods(m => m.key && m.key.startsWith(`mechfoe:${P.side}:`));
    const f = P.fighter;
    if (!f.alive) return;
    if (isBossFighter(f)) {
        // Todo chefe/minichefe é imune a atordoamento e controle mental desde o 1º segundo — não depende de fase.
        P.addMod(new Modifier({ key: 'mech:boss-immunity', tag: 'mech', persist: true,
            flags: ['immune:stunned', 'immune:charmed'],
            data: { mech: 'boss', immune: ['stunned', 'charmed'] } }));
        P.removeMods(x => (x.key === 'stun' || x.key === 'controle') && (x.owner == null || x.owner === P.active));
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
            if ((d.foeFlags || []).includes('noBuffs')) bits.push('você não pode receber buffs');
            if ((d.foeFlags || []).includes('noHeal')) bits.push('você não pode ser curado');
            if ((d.foeFlags || []).includes('noSwitch')) bits.push('você não pode trocar de lutador');
            for (const [stat, label] of [['atk', 'ATK'], ['crit', 'crítico'], ['eva', 'esquiva']]) {
                const v = Number(d.foeStats?.[stat]) || 0;
                if (v) bits.push(`${v > 0 ? '+' : ''}${v} ${label} para você`);
            }
            for (const [stat, label] of [['atk', 'ATK'], ['crit', 'crítico'], ['eva', 'esquiva'], ['heal', 'cura'], ['regen', 'energia']]) {
                const m = d.foeMult?.[stat];
                if (m != null && Number(m) !== 1) bits.push(`${label} ${Number(m) > 1 ? '×' : '÷'}${Math.round((Number(m) > 1 ? Number(m) : 1 / Number(m)) * 100) / 100} para você`);
            }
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
        case 'opening': {
            const every = Number(d.every) || 16;
            const first = Number(d.first) > 0 ? Number(d.first) : 0;
            const openS = Number(d.openS ?? d.open ?? 5);
            const keep = Math.round((Number(d.keep ?? 0.45)) * 100);
            const openMult = Number(d.openMult ?? 1.6);
            const regen = Number(d.regenMult) > 0 && Number(d.regenMult) !== 1 ? ` Energia ×${d.regenMult}.` : '';
            const when = first > 0 ? `Aos ${first}s e depois a cada ${every}s` : `A cada ${every}s`;
            return `${d.banner || '🗿 Guarda aberta'}: recebe ${100 - keep}% menos dano normalmente, mas ${when} abre a guarda por ${openS}s e leva ${openMult}x de dano.${regen}`;
        }
        case 'legion': {
            const dur = Number(d.duration ?? 12);
            const atkPct = Number(d.atkPercent ?? 35);
            const attacks = Number(d.attacks ?? 3);
            const buff = Number(d.buff?.stats?.atk ?? d.buffAtk ?? 2);
            return `${d.banner || '🦅 Legião'}: a cada ${d.every || 18}s invoca ${attacks} ${d.summonName || 'legionário(s)'} (cada golpe ${atkPct}% do ATK) por ${dur}s. Enquanto algum estiver vivo, ganha +${buff} ATK.`;
        }
        case 'wildfire': {
            const every = Number(d.every) || 14;
            const pct = Number(d.atkPercent ?? 12);
            const step = Number(d.atkStep ?? 6);
            const maxLevel = Number(d.maxLevel ?? 4);
            const tick = Number(d.tick ?? 1);
            return `${d.banner || '🔥 Incêndio'}: a cada ${every}s incendeia quem está na frente (${pct}% do ATK/s por ${tick}s). Se o alvo já estiver em chamas, espalha para o time todo e sobe de nível (+${step}% do ATK/s, até ${maxLevel} níveis).`;
        }
        case 'rage': {
            const step = Number(d.atk) > 0 ? Number(d.atk) : 1;
            const max = Math.max(1, Number(d.max ?? 8));
            return `${d.banner || '🦁 Fúria'}: cada golpe recebido (não-direto) acumula +${step} ATK permanente, até +${step * max} (${max} acúmulos).`;
        }
        case 'uprising': {
            const ths = (Array.isArray(d.thresholds) && d.thresholds.length ? d.thresholds : [d.hpBelow ?? 0.66, 0.33])
                .map(Number).filter(v => v > 0 && v < 1).sort((a, b) => b - a);
            const dur = Number(d.duration ?? 10);
            const attacks = Number(d.attacks ?? 3);
            const atkPct = Number(d.atkPercent ?? 38);
            const hasteS = Number(d.hasteS ?? 5);
            return `${d.banner || '⛓️ Levante'}: ao cair abaixo de ${ths.map(t => `${Math.round(t * 100)}%`).join(' e ')} de vida, invoca ${attacks} ${d.summonName || 'gladiador(es) rebelde(s)'} (${atkPct}% do ATK cada, por ${dur}s) e ganha pressa por ${hasteS}s.`;
        }
        case 'stampede': {
            const atkPct = Number(d.atkPercent ?? 55);
            const weak = Math.max(1, Math.abs(Number(d.weak ?? 3)));
            const weakS = Number(d.weakDuration ?? 4);
            return `${d.banner || '🐘 Carga'}: a cada ${d.every || 18}s atropela o time inimigo em área com ${atkPct}% do ATK, ignorando escudo, e aplica −${weak} ATK por ${weakS}s.`;
        }
        case 'tactician': {
            const per = Number(d.atkPerBuff ?? 1);
            const max = Number(d.max ?? 6);
            const weak = Math.max(1, Math.abs(Number(d.weak ?? 3)));
            const weakS = Number(d.weakDuration ?? 4);
            return `${d.banner || '🎯 Estratega'}: a cada ${d.every || 15}s dispela os buffs de quem está na frente, aplica −${weak} ATK por ${weakS}s e ganha +${per} ATK permanente por buff removido (até +${per * max}).`;
        }
        case 'charm': {
            const stunS = Number(d.stunS ?? 2);
            const drain = Number(d.drainEnergy ?? 18);
            const heal = Number(d.heal ?? 8);
            return `${d.banner || '🐍 Beijo'}: a cada ${d.every || 16}s atordoa quem está na frente por ${stunS}s, drena ${drain} de energia${heal > 0 ? ` e cura ${heal} HP` : ''}.`;
        }
        case 'guerrilla': {
            const bleedS = Number(d.bleedDuration ?? 6);
            const atkPct = Number(d.atkPercent ?? 10);
            const selfPct = Number(d.selfPct ?? 20);
            const hasteS = Number(d.hasteS ?? 3);
            return `${d.banner || '🌿 Emboscada'}: a cada ${d.every || 15}s causa sangramento de ${bleedS}s em quem está na frente (${atkPct}% do ATK/s + ${selfPct}% do dano sofrido nele) e ganha pressa por ${hasteS}s.`;
        }
        case 'mirage': {
            const eva = Number(d.eva ?? 35);
            const evaS = Number(d.evaS ?? 4);
            const counterS = Number(d.counterS ?? 3.5);
            return `${d.banner || '🌪️ Miragem'}: a cada ${d.every || 15}s ganha +${eva} de esquiva por ${evaS}s e postura de contra-ataque por ${counterS}s.`;
        }
        case 'scourge': {
            const bleedS = Number(d.bleedDuration ?? 5);
            const atkPct = Number(d.atkPercent ?? 10);
            const selfPct = Number(d.selfPct ?? 20);
            return `${d.banner || '☠️ Flagelo'}: enquanto ele estiver em campo, você NÃO pode ser curado. Os golpes dele aplicam sangramento por ${bleedS}s (${atkPct}% do ATK/s + ${selfPct}% do dano sofrido nele).`;
        }
        case 'testudo': {
            const windowS = Number(d.window ?? d.duration ?? 4);
            const keep = Math.round((Number(d.keep ?? 0.45)) * 100);
            const per = Number(d.atkPercent ?? 35);
            const maxHits = Number(d.maxHits ?? 5);
            return `${d.banner || '🛡️ Testudo'}: a cada ${d.every || 16}s fecha a guarda por ${windowS}s (recebe ${100 - keep}% menos dano) e acumula os golpes recebidos (até ${maxHits}). Ao abrir, devolve em área ${per}% do ATK por golpe acumulado.`;
        }
        case 'conquest': {
            const hpBelow = Math.round((d.hpBelow != null ? Number(d.hpBelow) : 0.5) * 100);
            const max = Number(d.max ?? 3);
            const atk = Number(d.atk ?? 2);
            const heal = Number(d.heal ?? 6);
            const hasteS = Number(d.hasteS ?? 4);
            return `${d.banner || '⚔️ Conquista'}: cada inimigo que cair a ≤${hpBelow}% de vida ou for derrotado (até ${max}x) dá +${atk} ATK permanente, cura ${heal} HP e pressa por ${hasteS}s.`;
        }
        case 'giftbag': {
            const every = Number(d.every) || 10;
            const first = Number(d.first) > 0 ? Number(d.first) : 0;
            const atk = Math.max(1, Number(d.atk ?? 2));
            const max = Math.max(1, Number(d.max ?? 4));
            const dur = Number(d.duration ?? 12);
            const when = first > 0 ? ` (primeiro em ${first}s)` : '';
            return `${d.banner || '🎁 Saco de Presentes'}: a cada ${every}s${when} distribui presentes aos aliados vivos — +${atk} ATK por presente, acumulando até ${max}x (+${atk * max} ATK) por ${dur}s. Sem Buffs bloqueia; Dispel remove.`;
        }
        case 'sleighGuard': {
            const per = Number(d.perAlly ?? 10);
            const max = Number(d.maxReduction ?? 30);
            const alone = Number(d.aloneTaken ?? 1.25);
            return `${d.banner || '🛷 Guarda do Trenó'}: recebe ${per}% menos dano por aliado vivo (máx. ${max}%). Sem aliados vivos fica exposto e recebe ${alone}x de dano.`;
        }
        default: return `Mecânica: ${d.type}`;
    }
}