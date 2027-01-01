// js/engine/effects/stats.js — atributos, buffs, debuffs, defesas, foco e eficiência.
// Escopo: `give()`/`grant()` em helpers.js marcam todo mod como `team:true` por padrão.
// Aqui só muralha, protetor e reflexão continuam pessoais (ver PERSONAL_KEYS).
import { defineEffect } from './registry.js';
import { ms, give, frac, grant, scaleDuration, dur, eachTarget } from './helpers.js';
import { isBossFighter } from '../../core/balance.js';

// ================= ATRIBUTOS E STATUS =================
defineEffect('stat', { target: 'self', apply({ b, dst, ef }) {
    const v = Number(ef.value) || 0;
    if (!v) return;
    grant(b, dst, { durationMs: ms(ef, 8), tag: v > 0 ? 'buff' : 'debuff', stats: { [ef.stat]: v } });
} });

// Mesmo atributo, mas em PORCENTAGEM do valor base em vez de um número fixo.
// Vive em mult.atk / mult.crit / mult.eva e multiplica os bônus já existentes.
defineEffect('stat_pct', { target: 'self', apply({ b, dst, ef }) {
    const v = Number(ef.value) || 0;
    if (!v) return;
    const stat = ['atk', 'crit', 'eva'].includes(ef.stat) ? ef.stat : 'atk';
    grant(b, dst, { durationMs: ms(ef, 8), tag: v > 0 ? 'buff' : 'debuff', mult: { [stat]: 1 + v / 100 } });
} });

defineEffect('weak', { target: 'enemy', apply({ dst, ef }) {                    // -ATK fixo
    eachTarget(dst, ef, () => give(dst, { key: 'weak', durationMs: ms(ef, 5), tag: 'debuff', stats: { atk: -Math.abs(Number(ef.value ?? 10)) } }));
} });

defineEffect('frostbite', { target: 'enemy', apply({ dst, ef }) {                    // -ESQ fixo, permanente (acumula), teto 50% da ESQ base
    eachTarget(dst, ef, (t) => {
        const baseEVA = t.f?.eva || 0;
        const add = Math.max(0, Math.abs(Number(ef.value ?? 10) || 10));
        if (add <= 0) return;
        const cap = 0.5 * baseEVA;
        const existing = dst.mods.find(m => m.key === 'frostbite' && (m.owner == null || m.owner === dst.active));
        const cur = Math.abs(existing?.stats?.eva || 0);
        const total = Math.min(cap, cur + add);
        if (total <= 0) return;
        give(dst, { key: 'frostbite', replace: true, tag: 'debuff', stats: { eva: -total } });
    });
} });

// Incurável: bloqueia cura recebida por um tempo (debuff próprio).
defineEffect('incuravel', { target: 'enemy', apply({ dst, ef }) {
    eachTarget(dst, ef, () => give(dst, { key: 'incuravel', durationMs: ms(ef, 5), tag: 'debuff', flags: ['noHeal'] }));
} });

// Cegueira: o time inimigo erra metade dos golpes (acerto reduzido em 50%).
defineEffect('blind', { target: 'enemy', apply({ dst, ef }) {
    eachTarget(dst, ef, () => give(dst, { key: 'blind', durationMs: ms(ef, 5), tag: 'debuff', flags: ['blind'] }));
} });

defineEffect('stun',       { target: 'enemy', apply({ dst, ef }) {
    const bossInTeam = dst.team.some(f => f?.alive && isBossFighter(f));
    if (!bossInTeam) {
        eachTarget(dst, ef, () => give(dst, { key: 'stun', durationMs: ms(ef, 1), tag: 'debuff', flags: ['stunned'] }));
        return;
    }
    // Time com chefe/minichefe: o chefe é imune; os escoltas continuam atordoáveis (marcas pessoais
    // para uma marca de equipe não acabar atordoando o chefe junto).
    eachTarget(dst, ef, ({ f }) => {
        if (!f?.alive || isBossFighter(f)) return;
        give(dst, { key: 'stun', durationMs: ms(ef, 1), tag: 'debuff', flags: ['stunned'], team: false });
    });
} });
defineEffect('curse',      { target: 'enemy', apply({ dst, ef }) { give(dst, { key: 'curse', durationMs: ms(ef, 6), tag: 'debuff', mult: { regen: 0.5 } }); } });
defineEffect('vulnerable', { target: 'enemy', apply({ dst, ef }) { give(dst, { key: 'vulnerable', durationMs: ms(ef, 5), tag: 'debuff', mult: { taken: 1.5 } }); } });
defineEffect('nobuffs',    { target: 'enemy', apply({ dst, ef }) { give(dst, { key: 'nobuffs', durationMs: ms(ef, 5), tag: 'debuff', flags: ['noBuffs'] }); } });
defineEffect('noswitch',   { target: 'enemy', apply({ dst, ef }) { give(dst, { key: 'noswitch', durationMs: ms(ef, 5), tag: 'debuff', flags: ['noSwitch'] }); } });
// Pressa: a energia do TIME inteiro regenera 75% mais rápido (1,75x) — vale mesmo quando troca o lutador da frente
defineEffect('haste',      { target: 'self',  apply({ b, dst, ef }) { grant(b, dst, { key: 'haste', durationMs: ms(ef), tag: 'buff', team: true, mult: { regen: 1.75 } }); } });

// Foco: por alguns segundos, toda a equipe acerta com 100% de certeza (ignora esquiva).
defineEffect('focus',      { target: 'self',  apply({ b, dst, ef }) { grant(b, dst, { key: 'focus', durationMs: ms(ef, 4), tag: 'buff', team: true, flags: ['sureHit'] }); } });

// Eficiência: por alguns segundos, as habilidades dos aliados custam X% a menos de energia.
defineEffect('efficiency', { target: 'self',  apply({ b, dst, ef }) {
    const value = Math.max(1, Math.min(90, Number(ef.value) || 25));
    const mult = 1 - value / 100;
    grant(b, dst, { key: 'efficiency', durationMs: ms(ef, 6), tag: 'buff', team: true, mult: { cost: mult } });
} });

// Escudo de EQUIPE: bloqueia o próximo golpe recebido por qualquer lutador e some para todos.
defineEffect('shield', { target: 'self', apply({ b, dst, ef }) {
    grant(b, dst, { key: 'shield', durationMs: ms(ef), tag: 'buff', order: -10,
        onIncoming(hit, m, owner) { if (hit.blocked || hit.pierce) return; hit.blocked = true; owner.removeMods(x => x === m); } });
} });

// Guarda de EQUIPE: qualquer lutador do time leva a fração configurada do dano.
defineEffect('guard', { target: 'self', apply({ b, dst, ef }) {                 // dano pela metade (ou fração em value)
    const keep = (ef.value > 0 && ef.value < 1) ? ef.value : 0.5;
    grant(b, dst, { key: 'guard', durationMs: ms(ef), tag: 'buff', order: 10,
        onIncoming(hit) { hit.amount = Math.max(1, Math.floor(hit.amount * keep)); hit.guarded = true; } });
} });

// Resistência a crítico: corta X% do dano SÓ se o golpe for crítico (padrão 75% => leva 25%).
// Mexe no dano, não na chance: o RNG e a critChance() continuam iguais. Dano normal passa direto.
defineEffect('crit_resist', { target: 'self', apply({ b, dst, ef }) {
    const cut = Math.max(0, Math.min(95, Number(ef.value ?? 75)));
    if (!cut) return;
    const keep = 1 - cut / 100;
    grant(b, dst, { key: 'crit_resist', durationMs: ms(ef, 6), tag: 'buff', order: 15, data: { cut },
        onIncoming(hit) {
            if (!hit.crit || hit.critResisted || hit.amount <= 0) return;
            hit.amount = Math.max(1, Math.floor(hit.amount * keep));
            hit.critResisted = true;
        } });
} });

// Postura de contra-ataque: não usa skills, regen/4, leva 30% do golpe e devolve o resto; cada golpe dá energia (value).
// Agora é de equipe: a postura acompanha o time, inclusive quem entra no lugar.
defineEffect('counter', { target: 'self', apply({ b, dst, ef }) {
    const gain = Number(ef.value ?? 10);
    const reflectAtk = Math.max(0, Math.min(2, Number(ef.reflectAtk ?? 0.4)));
    grant(b, dst, { key: 'counter', durationMs: ms(ef, 1), tag: 'buff', flags: ['counterStance'], mult: { regen: 0.25 },
        onIncoming(hit, m, owner, battle) {
            if (hit.direct) return;
            const taken = Math.max(1, Math.floor(hit.amount * 0.3));
            const atkBonus = reflectAtk > 0 ? Math.floor(owner.stat('atk') * reflectAtk) : 0;
            const reflected = (hit.amount - taken) + atkBonus;
            hit.reflect = (hit.reflect || 0) + reflected;
            hit.amount = taken;
            hit.countered = true;
            battle.emit('countered', { side: owner.side, name: owner.fighter.name, taken, reflected });
            if (gain > 0) owner.gain(gain);
        } });
} });

// Postura de muralha: cada golpe que o lutador (o que usou a skill) recebe acumula 1 carga (até maxStacks).
// Cada carga dá -reducePerHit% de dano recebido (teto maxReduce) e, se dmgPerHit > 0, +dmgPerHit% de dano causado.
// O golpe que gera a carga JÁ recebe a redução; healPerHit cura depois do dano. Vale NA RESERVA: sair de campo não desativa.
// decayEvery > 0: perde 1 carga a cada X segundos sem levar golpe. refreshOnHit: renovar a duração a cada golpe.
// reflect/reflectAtk (0 a 2): a muralha também REVIDA — devolve fração do golpe já reduzido ao atacante,
// mais fração do ATK de quem muralha. Não vale para dano direto (veneno/dreno) para não loopar.
// energyPerHit (0 a 50): cada golpe de atacante também recarrega a barra de energia de quem muralha.
defineEffect('bulwark', { target: 'self', apply({ b, dst, ef }) {
    const f = dst.fighter;
    const per = Math.max(0, Number(ef.reducePerHit ?? 8));
    const maxReduce = Math.max(0, Number(ef.maxReduce ?? 60));
    const max = Math.max(1, Number(ef.maxStacks) || 5);
    const heal = Math.max(0, Number(ef.healPerHit ?? 3));
    const dmgPer = Math.max(0, Number(ef.dmgPerHit ?? 0));
    const decayMs = Math.max(0, Number(ef.decayEvery ?? 0)) * 1000;
    const refresh = !!ef.refreshOnHit;
    const reflect = Math.max(0, Math.min(2, Number(ef.reflect) || 0));
    const reflectAtk = Math.max(0, Math.min(2, Number(ef.reflectAtk) || 0));
    const energy = Math.max(0, Math.min(50, Math.floor(Number(ef.energyPerHit) || 0)));
    const data = { stacks: 0, max, per, maxReduce, reduce: 0, dmg: 0, idle: 0 };
    const sync = (m) => {
        data.reduce = Math.min(maxReduce, data.stacks * per);
        data.dmg = data.stacks * dmgPer;
        if (m) m.mult.dealt = 1 + data.dmg / 100;
    };
    grant(b, dst, { key: 'bulwark', durationMs: ms(ef, 8), tag: 'buff', replace: true, data,
        onTick(dt, m, owner, battle) {
            // (sem trava de frente: estando na reserva a muralha continua)
            if (decayMs <= 0 || data.stacks <= 0) return;
            data.idle += dt;
            const before = data.stacks;
            while (data.idle >= decayMs && data.stacks > 0) { data.idle -= decayMs; data.stacks--; }
            if (data.stacks !== before) {
                sync(m);
                battle.emit('bulwark', { side: owner.side, name: f.name, stacks: data.stacks, max, reduce: data.reduce, dmg: data.dmg, decayed: true });
            }
        },
        onIncoming(hit, m, owner, battle) {
            if (hit.target !== f || !f.alive) return;
            const before = data.stacks;
            data.idle = 0;
            if (data.stacks < max) data.stacks++;
            sync(m);
            if (refresh) m.left = m.total;
            if (data.reduce > 0) hit.amount = Math.max(1, Math.floor(hit.amount * (1 - data.reduce / 100)));
            if (heal > 0) (hit.after ||= []).push((h, battle) => { if (f.alive) battle.heal(owner, f, heal, 'muralha'); });
            // Barra: golpes de atacante recolocam energia; dano direto não conta (mesma regra do revide).
            if (energy > 0 && !hit.direct && hit.attacker) owner.gain(energy);
            // Revide: usa o dano JÁ reduzido pela muralha e exige um atacante de golpe.
            // hit.direct (veneno, dreno, arena, boneco) não devolve — evita reflexo em cadeia.
            if (reflect > 0 && !hit.direct && hit.attacker && !hit.blocked && hit.amount > 0) {
                const back = Math.max(1, Math.floor(hit.amount * reflect))
                    + (reflectAtk > 0 ? Math.floor(owner.stat('atk') * reflectAtk) : 0);
                if (back > 0) {
                    hit.reflect = (hit.reflect || 0) + back;
                    hit.countered = true;                 // quem revida também corta o roubo de vida do atacante
                    battle.emit('countered', { side: owner.side, name: f.name, taken: hit.amount, reflected: back });
                }
            }
            if (data.stacks !== before)
                battle.emit('bulwark', { side: owner.side, name: f.name, stacks: data.stacks, max, reduce: data.reduce, dmg: data.dmg });
        } });
} });

// Protetor: enquanto durar, uma fração (share) do dano que QUALQUER aliado levar é desviada para quem usou a skill.
// O protetor também recebe `reduce` menos dano (inclusive no pedaço desviado). Vale NA RESERVA: sair de campo não desativa — ele ainda absorve pelo time.
defineEffect('protector', { target: 'self', apply({ b, dst, ef }) {
    const f = dst.fighter;
    const share = frac(ef.share, 0.5);
    const reduce = frac(ef.reduce, 0.3);
    const data = { share, reduce };
    grant(b, dst, { key: 'protector', durationMs: ms(ef, 6), tag: 'buff', replace: true, flags: ['protector'], data,
        onIncoming(hit) {
            if (hit.target !== f || !f.alive || reduce <= 0) return;
            hit.amount = Math.max(1, Math.floor(hit.amount * (1 - reduce)));
        },
        onTeamIncoming(hit, m, owner, battle) {
            if (hit.target === f || !f.alive || share <= 0 || hit.amount <= 0) return;
            const moved = Math.min(hit.amount, Math.floor(hit.amount * share));
            if (moved <= 0) return;
            hit.amount -= moved;
            (hit.redirects ||= []).push({ player: owner, fighter: f, amount: moved, source: '🛡️ protetor' });
            battle.emit('protector', { side: owner.side, name: f.name, from: hit.target.name, amount: moved });
        } });
} });

// Reflexão: desvia parte do dano que a sua equipe sofreria para o oponente, mas reduz o dano causado pelo usuário enquanto ativo.
// A redução escala com a reflexão: quem reflete X% causa (100-X)% do dano, com mínimo de 10% do dano ao refletir tudo.
// É um buff de quem usa. dispel remove; noBuffs bloqueia.
defineEffect('protector_inverse', { target: 'self', apply({ b, dst, ef }) {
    const f = dst.fighter;
    const share = frac(ef.share, 1);
    const dealtMult = Math.max(0.1, 1 - share);
    const data = { share, dealtMult };
    grant(b, dst, { key: 'protector_inverse', durationMs: ms(ef, 5), tag: 'buff', replace: true, flags: ['protectorInverse'], data,
        mult: { dealt: dealtMult },
        onTick(dt, m, owner) { if (owner.fighter !== f) m.left = 0; },
        onTeamIncoming(hit, m, owner, battle) {
            if (!f.alive || share <= 0 || hit.amount <= 0) return;
            const foe = battle.foe(owner.side);
            const target = foe.fighter;
            if (!target?.alive) return;
            const moved = Math.min(hit.amount, Math.floor(hit.amount * share));
            if (moved <= 0) return;
            hit.amount -= moved;
            (hit.redirects ||= []).push({ player: foe, fighter: target, amount: moved, source: '🔁 REFLEXÃO', attacker: foe });
            battle.emit('protectorInverse', { side: owner.side, name: f.name, to: target.name, amount: moved });
        } });
} });

// Intangível: durante a duração não pode ser atingido por golpes, dano contínuo, dano da arena
// nem por efeitos hostis. Em troca, a energia regenera mais devagar (regenMult, padrão 0,5 = metade).
// Ainda pode ser removido por "dispel" (é um buff) e não impede custos/dano em si mesmo.
defineEffect('intangible', { target: 'self', apply({ b, dst, ef }) {
    const regen = ef.regenMult === undefined ? 0.5 : Math.max(0, Number(ef.regenMult) || 0);
    grant(b, dst, { key: 'intangible', durationMs: ms(ef, 5), tag: 'buff', flags: ['intangible'],
        mult: { regen } });
} });

// LIMBO (Nidere): diferente de atordoar/travar troca, o lutador sai do jogo por um tempo.
// Não pode ser selecionado, atacado, curado nem receber efeitos; outro aliado vivo assume na hora.
// Enquanto está lá dentro, sofre um dano fixo pequeno por pulso (`value`, padrão 1; `every`, padrão 1s).
// Nunca manda o último lutador jogável para o limbo — se o time todo estivesse lá, a luta travaria.
defineEffect('limbo', { target: 'enemy', apply({ b, dst, ef }) {
    const idx = dst.active;
    const jogaveis = dst.team.filter(f => f.alive && !dst.isInLimbo?.(f));
    if (jogaveis.length <= 1) return;
    const dmg = ef.value === undefined || ef.value === null || ef.value === '' ? 1
        : Math.max(0, Math.floor(Number(ef.value) || 0));
    const every = Math.max(0.5, Number(ef.every) || 1) * 1000;
    let acc = 0;
    const m = give(dst, { key: 'limbo', owner: idx, durationMs: ms(ef, 4), tag: 'debuff',
        flags: ['limbo'], data: { fighter: idx, dmg, every: every / 1000 },
        onTick(dt, mod, owner, battle) {
            if (battle.winner || dmg <= 0) return;
            acc += dt;
            while (acc >= every) {
                acc -= every;
                const f = owner.team[mod.owner ?? owner.active];   // DoT pessoal: atinge quem está no limbo
                if (!f?.alive) break;
                battle.damageFighter(owner, f, dmg, { source: '🌑 Limbo', throughLimbo: true });
                if (f.hp <= 0) {                                     // morreu no limbo: a marca não segura mais ninguém
                    owner.removeMods(x => x === mod);
                    break;
                }
                battle.checkDeaths(owner);
            }
        } });
    if (!m) return;
    b.emit('limbo', { side: dst.side, name: dst.fighter.name, duration: ef.duration || 4 });
    b.ensureAvailable?.(dst);
} });

// Imortalidade (1x por batalha): por alguns segundos, o HP não cai abaixo de 1.
// Ainda toma dano e interrupção normalmente. Buff removível por Dispel; noBuffs bloqueia a aplicação.
defineEffect('immortal', { target: 'self', apply({ b, dst, ef }) {
    if (b.immortalUsed?.has(dst.fighter)) {
        b.emit('buffBlocked', { side: dst.side, name: dst.fighter.name });
        return;
    }
    const ok = grant(b, dst, { key: 'immortal', durationMs: ms(ef, 10), tag: 'buff', replace: true });
    if (ok) {
        b.immortalUsed?.add(dst.fighter);
        b.emit('immortalMark', { side: dst.side, name: dst.fighter.name, duration: ms(ef, 10) / 1000 });
    }
} });

defineEffect('dispel', { target: 'enemy', apply({ b, dst, ef }) {
    // Aviso explícito: Dispel é a contra-jogada do intangível. Sem isto, o jogador vê o
    // buff sumir e leva a cabeçada em seguida sem entender por que o "intangível não funcionou".
    // `aoe: true` limpa cada lutador vivo do time inimigo (Investida da Luz do Ganesha);
    // sem a flag, mantém o comportamento antigo de limpar os buffs do alvo atual.
    eachTarget(dst, ef, ({ f, i }) => {
        const hadIntangible = dst.isIntangible?.(f) === true;
        // Mesmo sem aoe, só os buffs do lutador alvo (e os de equipe) saem — não os da reserva.
        const n = dst.removeMods(m => m.tag === 'buff' && (m.owner == null || m.owner === i));
        b.emit('dispel', { side: dst.side, name: f.name, count: n,
            lostIntangible: hadIntangible && dst.isIntangible?.(f) !== true });
    });
} });

// Move um modificador de uma equipe para outra preservando o ÍNDICE do lutador (o `owner`).
// Não pode zerar o owner: addMod() interpretaria null como "quem está na frente" e um debuff da
// reserva passaria a valer para o lutador errado. `replace` garante que o valor transferido
// sobrescreva um mod de mesma chave em vez de só renovar o antigo.
function transferMod(b, dst, m) {
    // Chefes/minichefes continuam imunes a atordoamento e controle mesmo na reserva (a imunidade
    // só fica instalada no lutador ativo, então a transferência precisa respeitar a marca aqui).
    const flags = m.flags instanceof Set ? [...m.flags] : (m.flags || []);
    if (flags.some(fl => fl === 'stunned' || fl === 'charmed')) {
        const targets = m.team ? dst.team : [dst.team[m.owner ?? dst.active]];
        if (targets.some(f => f?.alive && isBossFighter(f))) return false;
    }
    m.replace = true;
    const added = dst.addMod(m);
    if (added && m.key === 'immortal') b.immortalUsed?.add(dst.team[m.owner ?? dst.active] || dst.fighter);
    return added;
}

// INVERSÃO (Espiral Temporal do Cthulhu): troca TODOS os buffs e debuffs entre quem lança e o
// alvo — os buffs e debuffs do inimigo vêm para quem lança, e os buffs e debuffs de quem lança
// vão para o inimigo. Tempo restante é preservado; mods de mecânica/arena/forma (tag diferente
// de buff/debuff) não viajam.
defineEffect('invert_buffs', { target: 'enemy', apply({ b, src, dst }) {
    if (!src || !dst || src === dst) return;
    const meus = src.mods.filter(m => m.tag === 'buff' || m.tag === 'debuff');
    const dele = dst.mods.filter(m => m.tag === 'buff' || m.tag === 'debuff');
    if (meus.length) src.removeMods(m => meus.includes(m));
    if (dele.length) dst.removeMods(m => dele.includes(m));
    // Buffs antes de debuffs: um `nobuffs` que viaja junto não deve impedir os buffs que já
    // coexistiam com ele no lado de origem.
    const mover = (origem, destino, lista) => {
        const ordenados = [...lista.filter(m => m.tag === 'buff'), ...lista.filter(m => m.tag === 'debuff')];
        for (const m of ordenados) {
            // Controle mental troca de dono: quem paga a barra agora é o lado que o recebeu.
            if (m.key === 'controle' && m.data) m.data.controller = origem;
            transferMod(b, destino, m);
        }
    };
    mover(dst.side, src, dele);
    mover(src.side, dst, meus);
    b.emit('invert', { by: src.fighter.name, side: dst.side, toMe: dele.length, toYou: meus.length });
} });

const CURE_KEYS = { cursed: 'curse', stunned: 'stun', buffBlock: 'nobuffs', switchBlock: 'noswitch', shocked: 'shock' };
defineEffect('cleanse', { target: 'self', apply({ b, dst, ef }) {
    // com `team: true`, runEffects já chama uma vez por lutador (cada um com seu índice em active).
    // Sem a flag, vale só para quem está na frente — inclusive o veneno.
    const i = dst.active;
    const mine = (m) => m.owner == null || m.owner === i;
    const keys = Array.isArray(ef.statuses) ? new Set(ef.statuses.map(s => CURE_KEYS[s] || s)) : null;
    let n = 0;
    if (keys) {                                                                 // lista explícita (auxiliares)
        n += dst.removeMods(m => m.tag === 'debuff' && mine(m) && keys.has(m.key));
    } else {                                                                    // padrão: tudo que é debuff + veneno
        n += dst.removeMods(m => m.tag === 'debuff' && mine(m));
    }
    const f = dst.fighter;
    if (f.toxic && (!keys || keys.has('toxic'))) { f.toxic = null; n++; }
    b.emit('cleanse', { side: dst.side, name: dst.fighter.name, count: n });
} });
