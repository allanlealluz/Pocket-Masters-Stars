// js/engine/effects/transform.js — transformação, bonecos, renascimento.
import { defineEffect } from './registry.js';
import { ms, give, frac, grant, scaleDuration, dur } from './helpers.js';
import { enterForm, leaveForm, applyFormSkillBonus } from '../form.js';
import { normalize, runEffects } from '../effects.js';
import { Player } from '../player.js';
import { resolveSkill } from '../skill.js';

// Skills que vêm da própria ficha (formas parciais e transformação total) precisam passar pelo mesmo
// normalize dos efeitos do Fighter. Ficha antiga pode trazer efeito vazio/inválido (ex.: {}) — é lixo,
// então sai da lista; os demais são validados normalmente (tipo desconhecido continua estourando).
const normalizeSkillEntries = (skills) => {
    if (!skills) return skills;
    const one = (s) => (s && typeof s === 'object'
        ? { ...s, effects: (s.effects || []).filter(e => e && typeof e === 'object' && e.type).map(normalize) }
        : undefined);
    if (Array.isArray(skills)) return skills.map(one);
    return Object.fromEntries(Object.entries(skills).map(([slot, s]) => [slot, one(s)]).filter(([, s]) => s));
};
// Copia a FICHA BASE de quem está na frente, não o corpo transformado dela. Sem isso, um lutador
// transformado (total) tem atk/vida já escalados; copiá-lo e aplicar applyProgress de novo soma os
// pontos outra vez. Dois transformadores de frente trocando forma acumulavam status sem limite.
function cloneAlt(f) {
    const base = f.form?.base || null;                 // KEYS salvos ao entrar na forma (atk, maxHp, skills...)
    const clean = base ? { ...f, ...base } : f;
    return JSON.parse(JSON.stringify(clean, (k, v) => (k === 'form' || k === 'toxic' || k === 'charges' ? undefined : v)));
}
// "escolha": acha o personagem pelo id pedido pela UI, priorizando o lado indicado em { side } (ou qualquer um se não vier).
function resolveTransformChoice(b, src, pick) {
    if (!pick || pick.into == null) return null;
    const fmt = (v) => String(v ?? '');
    const sides = pick.intoSide ? [pick.intoSide] : ['a', 'b'];
    for (const s of sides) {
        const P = b.player(s);
        const found = P.team.find(f => fmt(f.id) === fmt(pick.into));
        if (found) return found;
    }
    return null;
}

defineEffect('transform', {
    target: 'self',
    prep(ef) {
        if (ef.form?.skills) ef.form = { ...ef.form, skills: normalizeSkillEntries(ef.form.skills) };
        if (ef.intoData?.skills) ef.intoData = { ...ef.intoData, skills: normalizeSkillEntries(ef.intoData.skills) };
    },
    apply({ b, src, ef, aux }) {
    ef = { ...ef };
    const mode = ef.intoMode || 'fixed';               // criadores sem intoMode (ou com into fixo) ficam no padrão
    if (mode === 'front') {
        const foe = b.foe(src.side)?.fighter;
        if (!foe?.alive) return;
        ef.into = foe.id;
        ef.intoData = cloneAlt(foe);
    } else if (mode === 'choice') {
        const pick = b.pendingInto;
        const alt = resolveTransformChoice(b, src, pick);
        if (!alt) return;
        ef.into = alt.id;
        ef.intoData = cloneAlt(alt);
    }
    b.pendingInto = null;
    if (mode !== 'fixed') applyFormSkillBonus(ef);   // front/choice resolvem a ficha aqui, não no attachForms
    const tickEveryMs = Math.max(0, Number(ef.tickEveryMs) || 0);
    const tickEffects = Array.isArray(ef.tickEffects) ? ef.tickEffects.slice().map(normalize) : [];
    if (tickEveryMs > 0 && tickEffects.length)
        ef._runTick = (battle, owner) => runEffects(battle, owner, battle.foe(owner.side), tickEffects);
    else ef._runTick = null;
    ef._auxId = aux?.id || null;                       // artefato: só ele pode encerrar esta forma com Reverter
    enterForm(b, src, src.fighter, ef);
} });

// Pacto da Máscara (Asmodeus): transformação total sorteada do catálogo. Pode recair sobre o
// próprio chefe ou sobre o lutador da frente — nunca os dois ao mesmo tempo (o mecanismo usa trava).
// `hpBonusPercent` e `inheritAwake` são exclusivos desta forma: as demais transformações seguem iguais.
defineEffect('mirrorForm', { target: 'self', apply({ b, src, ef }) {
    if (!ef.intoData) return;
    const victim = ef.onFoe ? b.foe(src.side) : src;
    if (!victim?.fighter?.alive) return;
    enterForm(b, victim, victim.fighter, {
        type: 'transform', target: 'self', duration: ef.duration,
        intoData: JSON.parse(JSON.stringify(ef.intoData)),
        hpBonusPercent: ef.hpBonusPercent, inheritAwake: ef.inheritAwake !== false
    });
} });

defineEffect('revert', { target: 'self', apply({ b, src, aux }) {
    // Reverter de HABILIDADE encerra qualquer forma (como antes). De ARTEFATO, só a forma
    // criada por aquele mesmo artefato — senão um auxiliar aleatório rasgaria a forma de outrem.
    if (aux && src.fighter.form?.auxId !== aux.id) {
        b.emit('buffBlocked', { side: src.side, name: src.fighter.name });
        return;
    }
    leaveForm(b, src, src.fighter);
} });

// Boneco: assist (ataca junto), retaliate (revida), volley (drones que disparam sozinhos),
// buff (concede buff à equipe enquanto vive) e shared (tem HP e comparte dano nos dois sentidos).
// Cada invocação ganha uma chave própria: vários bonecos convivem ao mesmo tempo, até o teto
// de 6 por lado; quando passa disso, o mais antigo é substituído pelo novo (vale até para o Aleph).
const MAX_ACTIVE_SUMMONS = 6;
let summonSeq = 0;
const DEFAULT_SUMMON_HP = 30;   // todo invocado tem barra: o HP da ficha (ex.: escudo 14) pode sobrescrever
defineEffect('summon', { target: 'self', apply({ b, src, ef }) {
    const mode = ['assist', 'retaliate', 'volley', 'buff', 'shared'].includes(ef.mode) ? ef.mode
        : (ef.mode === 'retaliate' ? 'retaliate' : 'assist');
    const hp = Math.max(0, Math.floor(Number(ef.hp) || 0)) || DEFAULT_SUMMON_HP;
    const d = {
        name: ef.name || 'Boneco', icon: ef.icon || '🪆', mode,
        atkPercent: ef.atkPercent ?? (ef.value === undefined ? 50 : 0), value: ef.value ?? 0,
        attacksLeft: Number(ef.attacks) > 0 ? Number(ef.attacks) : null,
        hp, maxHp: hp,
        redirect: frac(ef.redirect ?? (mode === 'shared' ? 0.2 : 0), mode === 'shared' ? 0.2 : 0), share: frac(ef.share ?? 0.5, 0.5),
        // Corrompido: o tipo original foi trocado por Trevas (rupturas do Mefyst).
        types: Array.isArray(ef.corruptedTypes) ? [...ef.corruptedTypes] : null,
        world: ef.world || null,
        every: Math.max(1, Number(ef.every) || 3) * 1000
    };
    const dur = (Number(ef.duration) > 0 ? Number(ef.duration) : 15) * 1000;
    const buffSpec = ef.buff && typeof ef.buff === 'object' ? ef.buff : null;
    let m = null, buffMod = null, acc = 0, ended = false;
    const seq = ++summonSeq;

    const drop = (P) => {
        if (buffMod) { P.removeMods(x => x === buffMod); buffMod = null; }
        if (m) { P.removeMods(x => x === m); m = null; }
    };
    const finish = (P, battle, reason = 'end', extra = {}) => {
        if (ended) return;
        ended = true;
        battle.emit('summonEnd', { side: P.side, name: d.name, icon: d.icon, reason, ...extra });
        drop(P);
    };
    const grantBuff = (P) => {
        if (!buffSpec) return;
        // O onTick chama isto a cada tick para reaplicar o buff se o lutador da frente cair.
        // Se o modifier ainda está vivo, NÃO recriar: senão o tempo nunca avança e hooks
        // internos (contadores, onAttack, onTick do buff) reiniciam 30x por segundo.
        if (buffMod && P.mods.includes(buffMod)) return;
        buffMod = give(P, {
            ...buffSpec, key: `summonBuff:${seq}`, tag: 'buff', replace: true, durationMs: dur,
            data: { summon: d.name }
        });
    };
    const breakPuppet = (P, battle) => {
        finish(P, battle, 'broken', { broken: true });
    };

    const strike = (P, foe, battle, why) => {
        if (battle.winner || !P.fighter.alive || !foe.fighter.alive) return;
        const raw = Math.max(1, Math.floor(P.stat('atk') * d.atkPercent / 100) + d.value);
        battle.direct(P, foe, raw, { source: `${d.icon} ${d.name} ${why}`, dealt: false });
    };

    // Teto de 6 bonecos ativos por lado: ao passar disso, o mais antigo dá lugar ao novo.
    // Fica no motor (e não em uma skill específica) para valer também para os drones do Aleph.
    while (src.mods.filter(x => x.tag === 'summon').length >= MAX_ACTIVE_SUMMONS) {
        const old = src.mods.find(x => x.tag === 'summon');
        if (typeof old._summonEnd === 'function') old._summonEnd('replaced');
        else src.removeMods(x => x === old);
    }

    m = give(src, {
        key: `summon:${seq}`, durationMs: dur, tag: 'summon', persist: true, replace: true,
        flags: ['summon'], data: d,
        onTick(dt, mod, owner, battle) {
            if (ended || battle.winner || !owner.fighter.alive) return;
            if (buffSpec) grantBuff(owner);                      // enquanto o boneco vive, o buff fica
            if (mode !== 'volley') return;
            acc += dt;
            while (acc >= d.every && !battle.winner) {
                acc -= d.every;
                const foe = battle.foe(owner.side);
                if (!owner.fighter.alive || !foe.fighter.alive) break;
                strike(owner, foe, battle, 'dispara');
                if (d.attacksLeft !== null && --d.attacksLeft <= 0) { breakPuppet(owner, battle); break; }
            }
        },
        // TODO invocado leva dano: o HP é combatido no funil comum (damageFighter), então veneno,
        // arena, mecânicas, recuo e golpes redirecionados também atingem o boneco.
        onTeamDamage(hit, mod, owner, battle) {
            if (ended || d.hp <= 0 || hit.amount <= 0) return;
            const area = !!hit.aoe;
            // Escudo compartilhado em área leva o golpe inteiro SEM tirar o dano do invocador (regra legada).
            // Os demais — e qualquer golpe isolado — absorvem a fatia de redirect normal (padrão 0,2).
            const full = mode === 'shared' && area;
            if (!full && d.redirect <= 0) return;
            const absorbed = full ? hit.amount : Math.min(d.hp, Math.floor(hit.amount * d.redirect));
            if (absorbed <= 0) return;
            if (!full) hit.amount -= absorbed;
            d.hp -= absorbed;
            battle.emit('summonHit', { side: owner.side, name: d.name, icon: d.icon, amount: absorbed, area });
            if (mode === 'shared' && !full) {
                const echo = Math.floor(absorbed * d.share);
                if (echo > 0 && hit.target?.alive) {
                    battle.damageFighter(hit.defender, hit.target, echo, {
                        source: `${d.icon} ${d.name} compartilha o dano`, applyTeamDamage: false
                    });
                }
            }
            if (d.hp <= 0) breakPuppet(owner, battle);
        },
        afterSkill(ctx, mod, P, battle) {
            if (ended) return;
            const triggered = mode === 'assist' ? ctx.attacker === P
                : mode === 'retaliate' ? (ctx.defender === P && ctx.dealt > 0) : false;
            if (!triggered) return;
            strike(P, mode === 'assist' ? ctx.defender : ctx.attacker, battle, mode === 'assist' ? 'ataca junto' : 'revida');
            if (d.attacksLeft !== null && --d.attacksLeft <= 0) {
                finish(P, battle, 'attacks');
            }
        },
        onExpire(mod, owner) { ended = true; if (buffMod) { owner.removeMods(x => x === buffMod); buffMod = null; } }
    });
    if (m) m._summonEnd = (reason = 'replaced') => finish(src, b, reason);
    if (buffSpec) grantBuff(src);
    b.emit('summon', { side: src.side, name: d.name, icon: d.icon, mode: d.mode, hp: d.hp,
        types: d.types, world: d.world });
} });

// Invocação completa: um aliado à parte (slot próprio no HUD, com HP e energia), que NÃO é alvo
// de habilidade de alvo único, mas leva dano inteiro em ataques em área (uma vez por golpe em área).
// Critérios configuráveis e combináveis: assist (após skill ofensiva do dono), retaliate (após o dono
// levar dano), autonomous (tick a cada `every`s) e support (tick escolhendo skill de cura/buff/suporte).
// Energia: own (barra própria: energyMax/energyRegen/energyStart), owner (a do dono) ou free (sem custo).
// As skills podem ser um clone das habilidades PADRÃO do dono (sem Despertar/Transcendência e sem efeitos
// `invoke`) ou skills próprias; sem lista, usa um golpe básico.
const DEFAULT_INVOKE_HP = 60;
const DEFAULT_INVOKE_ATK = 60;
const DEFAULT_INVOKE_DURATION = 20;
const DEFAULT_INVOKE_EVERY = 4;
const BASIC_INVOKE_SKILL = { name: 'Golpe básico', cost: 0, type: 'dmg', mult: 1, hits: 1, critBonus: 0, critMult: 1, effects: [] };

function invokeCriteria(ef) {
    const c = ef.criteria && typeof ef.criteria === 'object' ? ef.criteria : {};
    const pick = (k) => (ef[k] !== undefined ? !!ef[k] : !!c[k]);
    const out = { assist: pick('assist'), retaliate: pick('retaliate'), autonomous: pick('autonomous'), support: pick('support') };
    if (!out.assist && !out.retaliate && !out.autonomous && !out.support) out.assist = true;
    return out;
}
// Skills de suporte: cura/buff/alvo em si-aliado-time; ou skills sem dano que não sejam debuff/controle.
function invokeIsSupport(s) {
    const t = String(s?.type || '').toLowerCase();
    if (['self', 'ally', 'team'].includes(String(s?.target || '').toLowerCase())) return true;
    if (t === 'heal' || t === 'buff') return true;
    if (t === 'dmg' || t === 'debuff') return false;      // dano via efeito (mult 0) continua sendo ataque
    return !(Number(s?.mult) > 0);
}
function stripInvokeEffects(list) {
    return (list || []).filter(e => e && typeof e === 'object' && e.type !== 'invoke').map(e => {
        if (Array.isArray(e.tickEffects)) return { ...e, tickEffects: stripInvokeEffects(e.tickEffects) };
        return e;
    });
}
// cloneMult também vale para os efeitos que escalam pelo ATK de quem usa (dano direto, dreno, DoT, cura),
// senão um clone de skill que causa dano só por efeito sairia com 100% do multiplicador do dono.
const CLONE_SCALE_EFFECTS = new Set(['damage', 'drain', 'flames', 'bleed', 'heal']);
function scaleCloneEffects(list, mult) {
    if (list == null || !Number.isFinite(mult) || mult === 1) return;
    for (const e of list || []) {
        if (!e || typeof e !== 'object') continue;
        if (CLONE_SCALE_EFFECTS.has(e.type) && Number(e.atkPercent) > 0) e.atkPercent = Number(e.atkPercent) * mult;
        else if (e.type === 'heal_scaled' && String(e.base || 'atk') === 'atk' && Number(e.percent) > 0) e.percent = Number(e.percent) * mult;
        if (Array.isArray(e.tickEffects)) scaleCloneEffects(e.tickEffects, mult);
    }
}
let invokeSeq = 0;
defineEffect('invoke', {
    target: 'self',
    prep(ef) {
        if (Array.isArray(ef.skills)) ef.skills = normalizeSkillEntries(ef.skills);
    },
    apply({ b, src, ef }) {
        const ownerIdx = src.active;
        const ownerStart = src.team[ownerIdx];
        if (!ownerStart?.alive) return;

        // 1 invocação completa por lado: a nova substitui a existente.
        for (const old of [...src.mods]) {
            if (old.tag !== 'invoke') continue;
            if (typeof old._invokeEnd === 'function') old._invokeEnd('replaced');
            else src.removeMods(x => x === old);
        }

        const criteria = invokeCriteria(ef);
        const hp = Math.max(1, Math.floor(Number(ef.hp) > 0 ? Number(ef.hp) : DEFAULT_INVOKE_HP));
        const atkPercent = Number.isFinite(Number(ef.atkPercent)) ? Math.max(0, Number(ef.atkPercent)) : DEFAULT_INVOKE_ATK;
        const durMs = (Number(ef.duration) > 0 ? Number(ef.duration) : DEFAULT_INVOKE_DURATION) * 1000;
        const everyMs = Math.max(100, (Number(ef.every) > 0 ? Number(ef.every) : DEFAULT_INVOKE_EVERY) * 1000);
        const energyMode = ['own', 'owner', 'free'].includes(ef.energyMode) ? ef.energyMode : 'own';
        const energyMax = Math.max(1, Math.floor(Number(ef.energyMax) > 0 ? Number(ef.energyMax) : 100));
        const energyRegen = Math.max(0, Number.isFinite(Number(ef.energyRegen)) ? Number(ef.energyRegen) : 6);
        const energyStart = Math.max(0, Math.min(energyMax, Number.isFinite(Number(ef.energyStart)) ? Number(ef.energyStart) : 0));
        const cloneMult = Math.max(0, Number.isFinite(Number(ef.cloneMult)) ? Number(ef.cloneMult) : 0.6);
        const cloneUsesRaw = ef.cloneUses;
        const cloneUsesNum = Number(cloneUsesRaw);
        const cloneUses = cloneUsesRaw === undefined || cloneUsesRaw === null || cloneUsesRaw === '' || !Number.isFinite(cloneUsesNum)
            ? 1
            : cloneUsesNum > 0 ? Math.floor(cloneUsesNum) : null;   // 0, '0' ou negativo = usos ilimitados
        const name = ef.name || 'Invocação';
        const icon = ef.icon || '✨';

        // ---- skills (clone das padrão do dono, próprias ou golpe básico) ----
        const skillsMode = ef.skillsMode === 'custom' ? 'custom'
            : ef.skillsMode === 'basic' ? 'basic'
            : ef.skillsMode === 'clone' ? 'clone'
            : (Array.isArray(ef.skills) && ef.skills.length ? 'custom' : 'clone');
        let rawSkills = [];
        if (skillsMode === 'custom') {
            rawSkills = JSON.parse(JSON.stringify(Array.isArray(ef.skills) ? ef.skills : []));
        } else if (skillsMode === 'clone') {
            const base = Array.isArray(ownerStart._baseSkills) ? ownerStart._baseSkills : (ownerStart.skills || []);
            rawSkills = base.map(s => {
                if (!s || typeof s !== 'object') return null;
                const sk = JSON.parse(JSON.stringify(s));
                const hadEffects = (sk.effects || []).length > 0;
                sk.effects = stripInvokeEffects(sk.effects);
                if (hadEffects && !sk.effects.length && !(Number(sk.mult) > 0)) return null;
                if (Number(sk.mult) > 0) sk.mult = Number(sk.mult) * cloneMult;
                scaleCloneEffects(sk.effects, cloneMult);
                return sk;
            }).filter(Boolean);
        }
        if (!rawSkills.length) rawSkills = [JSON.parse(JSON.stringify(BASIC_INVOKE_SKILL))];

        const miniData = {
            name, icon, image: ef.image || '', role: 'Invocação',
            types: Array.isArray(ef.types) && ef.types.length ? [...ef.types] : [...(ownerStart.types || [])],
            hp, maxHp: hp, atk: 1, crit: 0, eva: 0,
            skills: rawSkills
        };
        const mini = new Player([miniData], src.side);
        mini.active = 0;
        mini.isInvocation = true;
        const mf = mini.fighter;
        mf.isInvocation = true;
        const skills = mf.skills;
        const usesLeft = skills.map(s => {
            if (skillsMode === 'clone') return cloneUses;
            const u = Number(s.uses);
            return Number.isFinite(u) && u > 0 ? Math.floor(u) : null;
        });

        const d = {
            name, icon, image: ef.image || '',
            hp, maxHp: hp, atkPercent,
            duration: durMs / 1000, every: everyMs / 1000,
            criteria, energyMode,
            energy: energyMode === 'own' ? energyStart : energyMode === 'free' ? energyMax : 0,
            energyMax, energyRegen, energyStart,
            skillsMode, cloneMult, cloneUses,
            skills: skills.map(s => ({
                name: s.name || 'Habilidade', cost: Math.max(0, Number(s.cost) || 0), type: s.type || 'dmg',
                mult: Number(s.mult) || 0, hits: s.hits || 1, when: String(s.when || 'always').toLowerCase(),
                support: invokeIsSupport(s)
            })),
            usesLeft: usesLeft.slice()
        };

        let m = null, ended = false, acc = 0, pendingRetaliate = false, acting = false;
        const seenAoe = new WeakSet();
        const ownerFighter = () => src.team[ownerIdx] || null;

        const finish = (reason = 'end') => {
            if (ended) return;
            ended = true;
            if (m && src.mods.includes(m)) src.removeMods(x => x === m);
            b.emit('invokeEnd', { side: src.side, name: d.name, icon: d.icon, reason, hp: d.hp, maxHp: d.maxHp });
        };

        const costOf = (s) => Math.max(0, Number(s.cost) || 0);
        const canPay = (s) => {
            const cost = costOf(s);
            if (energyMode === 'free') return true;
            if (energyMode === 'owner') return src.energy >= cost * (src.mult?.('cost') ?? 1);
            return d.energy >= cost;
        };
        const pay = (s) => {
            const cost = costOf(s);
            if (energyMode === 'free') return;
            if (energyMode === 'owner') {
                src.energy = Math.max(0, src.energy - cost * (src.mult?.('cost') ?? 1));
                d.energy = src.energy;
                return;
            }
            d.energy = Math.max(0, d.energy - cost);
        };
        const syncMiniStats = () => {
            const f = mini.fighter;
            const of = ownerFighter();
            // Lê atributos/mults/tipos do DONO original: se ele for para a reserva, o clone não pode
            // herdar os atributos nem o tipo de quem entrou na frente.
            const prevActive = src.active;
            if (prevActive !== ownerIdx) src.active = ownerIdx;
            try {
                f.atk = Math.max(0, (src.stat('atk') || 0) * (src.mult('atk') ?? 1) * atkPercent / 100);
                f.crit = Math.max(0, (src.stat('crit') || 0) * (src.mult('crit') ?? 1));
                f.eva = Math.max(0, (src.stat('eva') || 0) * (src.mult('eva') ?? 1));
                f.types = [...(Array.isArray(ef.types) && ef.types.length ? ef.types : (of?.types || ownerStart.types || []))];
            } finally {
                src.active = prevActive;
            }
            f.maxHp = d.maxHp;
            f.hp = d.hp;
        };
        const eligible = (why) => {
            const out = [];
            for (let i = 0; i < skills.length; i++) {
                const s = skills[i];
                if (usesLeft[i] !== null && usesLeft[i] <= 0) continue;
                if (!canPay(s)) continue;
                const w = String(s.when || 'always').toLowerCase();
                const sup = invokeIsSupport(s);
                if (why === 'support') {
                    if (!(sup || w === 'support')) continue;
                    if (w !== 'always' && w !== 'support') continue;
                } else {
                    if (w === 'support') continue;
                    if (w !== 'always' && w !== why) continue;
                }
                out.push({ idx: i, skill: s, support: sup });
            }
            if (why === 'support') return out.filter(x => x.support || String(x.skill.when || '').toLowerCase() === 'support');
            const non = out.filter(x => !x.support);
            return non.length ? non : out;
        };
        // Escolha da habilidade: em vez de sempre a primeira da lista, pontua as elegíveis.
        // Suporte prioriza cura quando o lutador ativo está ferido (e evita curar com vida cheia);
        // no ataque, vale o maior dano esperado (multiplicador × golpes), com efeitos extras de desempate.
        const activeHurt = () => {
            const f = src.fighter;
            return !!f && f.alive && f.hp < f.maxHp;
        };
        const scoreOf = ({ skill: s, support }, why) => {
            const mult = Number(s.mult) || 0;
            const hits = Math.max(1, Number(s.hits) || 1);
            const fx = (s.effects || []).length;
            if (why === 'support') {
                let v = 10 + mult * hits + fx * 2;
                if (/heal/i.test(String(s.type))) v += activeHurt() ? 80 : -80;
                return v;
            }
            let v = mult * hits * 10 + fx * 2;
            if (support) v -= 40;                      // cura não gasta a ação de ataque
            return v;
        };
        const act = (why) => {
            if (ended || b.winner) return false;
            const of = ownerFighter();
            if (!of?.alive || d.hp <= 0) { finish('broken'); return false; }
            const list = eligible(why);
            if (!list.length) return false;
            const pick = list.reduce((best, x) => (scoreOf(x, why) > scoreOf(best, why) ? x : best), list[0]);
            const idx = pick.idx;
            const skill = mini.fighter.skills[idx];
            if (!skill) return false;
            pay(skill);
            if (usesLeft[idx] !== null) {
                usesLeft[idx] = Math.max(0, usesLeft[idx] - 1);
                d.usesLeft = usesLeft.slice();
            }
            syncMiniStats();
            b.emit('invokeAct', { side: src.side, name: d.name, icon: d.icon, skill: skill.name, why, owner: of.name, support: pick.support });
            acting = true;                          // a própria ação do clone não dispara outro assist em cascata
            try {
                if (pick.support) {
                    // Cura/buff/suporte saem pelo Player do dono (o efeito usa os aliados certos).
                    resolveSkill(b, src.side, skill);
                } else {
                    // Ofensiva/controle: mini-lutador temporário no lugar do lado do dono.
                    const prev = b.players[src.side];
                    b.players[src.side] = mini;
                    try { resolveSkill(b, src.side, skill); }
                    finally { b.players[src.side] = prev; }
                    d.hp = Math.max(0, Math.floor(mini.fighter.hp));
                }
            } finally {
                acting = false;
            }
            if (b.winner) return true;
            if (d.hp <= 0) { finish('broken'); return true; }
            if (!ownerFighter()?.alive) { finish('ownerDown'); return true; }
            return true;
        };

        const seq = ++invokeSeq;
        m = give(src, {
            key: `invoke:${seq}`, durationMs: durMs, tag: 'invoke', persist: false, replace: false, team: false,
            flags: ['invoke'], data: d,
            onTick(dt, mod, P, battle) {
                if (ended || battle.winner) return;
                const of = P.team[mod.owner ?? ownerIdx];
                if (!of?.alive) { finish('ownerDown'); return; }
                if (energyMode === 'own') d.energy = Math.min(d.energyMax, d.energy + d.energyRegen * dt / 1000);
                else if (energyMode === 'owner') d.energy = P.energy;
                else if (energyMode === 'free') d.energy = d.energyMax;
                if (pendingRetaliate) {
                    pendingRetaliate = false;
                    if (criteria.retaliate) act('retaliate');
                    if (ended || battle.winner) return;
                }
                acc += dt;
                let guard = 0;
                while (acc >= everyMs && !ended && !battle.winner && guard++ < 60) {
                    acc -= everyMs;
                    if (criteria.support) { act('support'); if (ended || battle.winner) return; }
                    if (criteria.autonomous) { act('autonomous'); if (ended || battle.winner) return; }
                }
            },
            onTeamDamage(hit, mod, P, battle) {
                if (ended || battle.winner) return;
                const of = P.team[mod.owner ?? ownerIdx];
                if (criteria.retaliate && hit.amount > 0 && of && hit.target === of) pendingRetaliate = true;
                if (!hit.aoe || hit.amount <= 0 || d.hp <= 0) return;
                const token = hit.batch || hit.ctx || null;
                if (token) {
                    if (seenAoe.has(token)) return;
                    seenAoe.add(token);
                }
                const dmg = Math.max(0, Math.floor(hit.amount));
                if (dmg <= 0) return;
                d.hp = Math.max(0, d.hp - dmg);
                battle.emit('invokeHit', { side: P.side, name: d.name, icon: d.icon, amount: dmg, hp: d.hp, maxHp: d.maxHp, area: true });
                if (d.hp <= 0) finish('broken');
            },
            afterSkill(ctx, mod, P, battle) {
                if (ended || battle.winner || acting || !criteria.assist) return;
                if (ctx.attacker !== P) return;
                // "ataca junto após a habilidade ofensiva do dono": com o dono na reserva, a skill
                // de outro aliado não pode acionar o clone.
                if (P.fighter !== ownerFighter()) return;
                act('assist');
            },
            onExpire() { finish('expire'); }
        });
        if (!m) return;
        m.onRemove = () => finish((src.team[ownerIdx]?.hp ?? 1) <= 0 ? 'ownerDown' : 'removed');
        m._invokeEnd = (reason) => finish(reason || 'end');
        b.emit('invoke', {
            side: src.side, name: d.name, icon: d.icon, hp: d.hp, maxHp: d.maxHp,
            criteria, energyMode, owner: ownerStart.name
        });
    }
});

// Renascimento (marca pessoal): quando o lutador marcado cai — front ou reserva, mesmo num golpe que
// zere o time — ele volta com `value`% da vida máxima. Uma vez por batalha (a marca é consumida).
// É um buff comum: o nerf é que o Dispel inimigo REMOVE a marca antes da morte. Fica só com quem usou.
defineEffect('revive', { target: 'self', apply({ b, dst, ef, aux }) {
    // O texto promete "1x por batalha": barra a marca de quem já voltou, mesmo que a skill seja reutilizada.
    if (b.revived?.has(dst.fighter)) {
        b.emit('buffBlocked', { side: dst.side, name: dst.fighter.name });
        return;
    }
    const percent = Math.max(1, Math.min(100, Number(ef.value) || 30));
    // Na skill a marca dura a batalha inteira; no artefato ela some quando ele expirar (regulação).
    const durationMs = aux && Number(aux.def?.durationMs) > 0 ? aux.def.durationMs : Infinity;
    grant(b, dst, { key: 'revive', durationMs, tag: 'buff', persist: true, replace: true,
        data: { percent } });
    b.emit('reviveMark', { side: dst.side, name: dst.fighter.name, percent });
} });
