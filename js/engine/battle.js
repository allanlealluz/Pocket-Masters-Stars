// js/engine/battle.js — O MOTOR. Sem DOM, sem rede, sem setInterval: só estado + comandos + tick(dt).
//
//   const b = new Battle(timeA, timeB, { seed: 42, auxA, auxB });
//   b.on(evt => ...)                       // log/UI/som assinam os eventos (o motor não conhece a tela)
//   b.useSkill('a', 1); b.switchTo('b', 2); b.useAux('a'); b.claimDrop('a', id);   // ÚNICA porta de entrada
//   b.tick(33);                            // quem chama decide o ritmo (setInterval no host, for-loop nos testes)
//   b.snapshot()                           // objeto serializável pra rede / desenhar
import { makeRng } from './rng.js';
import { Player } from './player.js';
import { resolveSkill } from './skill.js';
import { narrate, cueOf } from './narrator.js';
import { spawnDrop, rollDrops, claimDrop, tickDrops } from './drops.js';
import { Arena } from './arena.js';
import { syncMechanics } from './mechanics.js';
import { drawWild } from './wild.js';
import { resolveSteal, applySteal, restoreAllSteals, skillLocked } from './steal.js';
import { formView, leaveForm } from './form.js';
import { runEffects } from './effects.js';

const clock = (ms) => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

// A escolha da transformação é validada ANTES de debitar energia: um id velho da UI não pode cobrar
// a skill e não transformar ninguém (o efeito já descartava a escolha em silêncio).
const validTransformChoice = (b, pick) => {
    if (!pick || pick.into == null) return false;
    const fmt = (v) => String(v ?? '');
    const sides = pick.intoSide ? [pick.intoSide] : ['a', 'b'];
    return sides.some(s => {
        const P = b.player(s);
        return !!P && P.team.some(f => f.alive && fmt(f.id) === fmt(pick.into));
    });
};

// Buffs de time que o Ceifador pode conceder ao derrubar um alvo (campo configurável no Criador).
const REAP_BUFFS = {
    haste: { duration: 4 },
    focus: { duration: 4 },
    efficiency: { value: 25, duration: 6 },
    regen: { value: 3, every: 2, duration: 6 }
};

export class Battle {
    constructor(teamA, teamB, { seed = 1, auxA = null, auxB = null, structA = null, structB = null, arena = null, bg = null } = {}) {
        this.rng = makeRng(seed);
        this.players = { a: new Player(teamA, 'a', auxA, structA), b: new Player(teamB, 'b', auxB, structB) };
        this.bg = bg;                                          // fundo da arena (id em js/arena-bg.js); null = padrão
        // efeitos (effects.js) precisam trocar de lutador (ex.: repel) e reinstalar as mecânicas do que entrou —
        // exposto aqui para evitar import circular com mechanics.js.
        this.syncMechanics = (P) => syncMechanics(this, P);
        this.listeners = [];
        this.time = 0;
        this.winner = null;
        this.drops = [];
        this.dropSeq = 0;
        this.logs = [];
        this.cues = [];        // avisos rápidos para a UI (banner de skill, "CONTRA-ATAQUE!", "CRÍTICO!"...)
        this.cueSeq = 0;
        this.revived = new Set();   // lutadores que já renasceram: "1x por batalha" vale mesmo se a skill for reusada
        this.immortalUsed = new Set(); // lutadores que já usaram Imortalidade nesta batalha (1x por batalha)
        this.on(e => { for (const c of cueOf(e)) this.pushCue(c); });
        this.on(e => {
            const l = narrate(e);
            if (!l) return;
            this.logs.unshift({ t: clock(this.time), m: l.m, c: l.c, ts: Date.now() });
            if (this.logs.length > 20) this.logs.pop();
        });
        this.arena = arena ? new Arena(this, arena) : null;     // Modo Coliseu: dinâmica da arena + campeão
        this.emit('start');
        // mecânicas de chefe: instala as do lutador que começa em campo (e do inimigo, por causa das auras)
        syncMechanics(this, this.players.a);
        syncMechanics(this, this.players.b);
        for (const side of ['a', 'b']) {
            const P = this.players[side];
            for (const st of (P.structs || (P.struct ? [P.struct] : []))) {
                st.charge = 100; st.activate(this, P);
            }
        }
    }

    // Mesmo aviso (mesmo lado e texto) em menos de 0,5s não repete: golpes múltiplos não enchem a tela.
    pushCue(c) {
        if (this.cues.some(x => x.side === c.side && x.text === c.text && this.time - x.t < 500)) return;
        this.cues.push({ id: ++this.cueSeq, t: this.time, ...c });
        if (this.cues.length > 12) this.cues.shift();
    }

    on(fn) { this.listeners.push(fn); return () => { this.listeners = this.listeners.filter(f => f !== fn); }; }
    emit(type, data = {}) { const e = { type, t: this.time, ...data }; this.listeners.forEach(fn => fn(e)); }

    resyncMechanics(P) { syncMechanics(this, P); }

    // ABISMO: troca só o lado inimigo e mantém o SEU time vivo no mesmo objeto (HP, feridas,
    // energia, recargas e modificadores continuam). O relógio NÃO zera: as recargas usam tempo
    // absoluto, então voltar a 0 deixaria as habilidades travadas. Marcas de renascimento/
    // imortalidade do seu time também ficam: são por run, não por onda.
    replaceEnemy(teamB, { auxB = null, structB = null, arena = null, bg = null, boss = null } = {}) {
        // O artefato/estrutura do inimigo anterior morre com ele. Sem isso, mods que ele aplicou
        // no SEU time (noBuffs, penalidade de ATK, controle) e os venenos continuavam valendo na
        // leva seguinte, mesmo com o inimigo novo. `uninstall` limpa os dois lados e os toxics.
        const old = this.players.b;
        if (old) {
            try { old.aux?.uninstall(this, old); } catch (e) { console.warn('[replaceEnemy aux]', e); }
            for (const st of (old.structs || (old.struct ? [old.struct] : []))) {
                try { st.uninstall(this, old); } catch (e) { console.warn('[replaceEnemy struct]', e); }
            }
        }
        this.players.a.removeMods(m => m.tag === 'arena');       // a dinâmica anterior acabou
        this.players.b = new Player(teamB, 'b', auxB, structB);
        this.arena = arena ? new Arena(this, arena) : null;
        this.bg = bg ?? this.bg;
        this.boss = boss ?? null;
        this.winner = null;
        this.drops = [];
        this.logs = [];
        this.cues = [];
        this.dropSeq = 0;
        this.cueSeq = 0;
        // As marcas do inimigo antigo não têm mais dono nesta luta; as suas ficam.
        for (const set of [this.revived, this.immortalUsed]) {
            for (const f of [...set]) if (!this.players.a.team.includes(f)) set.delete(f);
        }
        syncMechanics(this, this.players.a);
        syncMechanics(this, this.players.b);
        for (const P of [this.players.a, this.players.b]) {
            for (const st of (P.structs || (P.struct ? [P.struct] : []))) { st.charge = 100; st.activate(this, P); }
        }
        this.emit('waveStart', { level: this.level ?? null, boss: this.boss?.name || null });
        return true;
    }

    player(side) { return this.players[side]; }
    foe(side) { return this.players[side === 'a' ? 'b' : 'a']; }

    // LIMBO (Nidere): se a frente entrou no limbo, outro lutador vivo e jogável assume na hora.
    // Se não sobrar ninguém, libera a marca mais antiga para a luta não travar.
    ensureAvailable(P) {
        if (this.winner || !P?.fighter) return false;
        if (P.fighter.alive && !P.isInLimbo?.(P.fighter)) return false;
        let idx = P.team.findIndex(f => f.alive && !P.isInLimbo?.(f));
        if (idx === -1) {
            // Só sobraram lutadores no limbo: libera a marca mais antiga para a luta não travar.
            const m = P.mods.find(x => x.key === 'limbo');
            if (!m) return false;
            const freed = P.team[m.data?.fighter ?? P.active];
            P.removeMods(x => x === m);
            this.emit('limboEnd', { side: P.side, name: freed?.name || P.fighter.name });
            idx = P.team.findIndex(f => f === freed && f.alive);
            if (idx === -1) return false;
        }
        // Limbo troca a frente sem passar por switchTo(): desfaz a forma aqui também, senão o
        // lutador sai de campo transformado e o relógio da forma continua preso ao índice antigo.
        if (P.fighter.form) leaveForm(this, P, P.fighter, { silent: true, sync: false });
        if (P.cast) this.interrupt(P, 'lutador em limbo');
        P.active = idx;
        syncMechanics(this, P);
        this.emit('switch', { side: P.side, name: P.fighter.name, forced: true, limbo: true });
        return true;
    }

    // ---------- COMANDOS ----------
    useSkill(side, idx, opts = {}) {
        const P = this.player(side), f = P.fighter, own = f.skills[idx];
        const ownCost = Math.max(1, Math.round((Number(own.cost) || 0) * P.mult('cost')));
        if (this.winner || !own || !f.alive || P.isInLimbo?.(f) || P.has('stunned') || P.has('counterStance') || P.cast || skillLocked(own) || P.energy < ownCost) return false;
        if (this.time < P.skillCdLeft(f, idx, this.time)) return false;               // habilidade ainda recarregando
        // CONTROLE MENTAL: quem controla paga — enquanto houver um controle ATIVO (pagou o contrato) cujo controlador é este lado, ele NÃO USA HABILIDADES. (Artefato não cobra.)
        const payerCharm = this.foe(side).mods.some(m => m.key === 'controle' && m.data?.controller === side && m.data?.paid !== false);
        if (payerCharm) {
            this.emit('controleLocked', { side, name: f.name, skill: own.name });
            return false;
        }
        // CONTROLE MENTAL (inimigo): só conjura habilidades de custo ≤ ao do charme que tomou — e só DEPOIS da janela de 2s.
        const charm = P.mods.find(m => m.key === 'controle' && !m.data?.pending);
        if (charm && ownCost > Number(charm.data?.maxCost ?? 40)) {
            this.emit('controleBlocked', { side, name: f.name, cost: ownCost, max: Number(charm.data?.maxCost ?? 40), skill: own.name });
            return false;
        }
        this.pendingInto = opts.into != null ? opts : null;   // escolha da transformação total com opção de escolher participante
        // Transformação com "escolha": sem o participante escolhido, não gasta energia nem inicia a skill.
        const needsChoice = (own.effects || []).some(e => e && e.type === 'transform' && e.intoMode === 'choice');
        if (needsChoice && !validTransformChoice(this, opts)) { this.pendingInto = null; return false; }
        // Skill de ROUBO: paga o custo e coloca a skill escolhida no lugar dela por alguns segundos (engine/steal.js).
        // Sem escolha (ou nada para roubar) = não gasta energia.
        if (own.steal) {
            const pick = resolveSteal(this, P, own, opts.steal);
            if (!pick) return false;
            P.energy -= ownCost;
            const cdSteal = Math.max(0, Number(own.cooldown) || 0) * 1000;
            if (cdSteal > 0) P.setSkillCd(f, idx, this.time + cdSteal);
            const ok = applySteal(this, P, own, idx, pick);
            // Roubo/cópia não castam "habilidades" de verdade: o slot é trocado na hora e os efeitos da ficha
            // nunca passam pelo resolveSkill. Rodamos os efeitos aqui para que o Despertar (e futuros
            // efeitos colados em skills de roubo) realmente funcionem.
            if (ok) resolveSkill(this, side, own);
            return ok;
        }
        // Skill CORINGA: paga o custo dela e usa uma skill sorteada (engine/wild.js). Sem nada para sortear = não gasta nada.
        let skill = own, via = {};
        if (own.wild) {
            const d = drawWild(this, P, own);
            if (!d) return false;
            skill = d.skill;
            via = { wild: own.name, from: d.from };
        }
        P.energy -= ownCost;
        const cdMs = Math.max(Number(own.cooldown) || 0, Number(skill.cooldown) || 0) * 1000;
        if (cdMs > 0) P.setSkillCd(f, idx, this.time + cdMs);
        if (skill.channel) {
            // Skill roxa: a energia SAI da barra na hora e não volta — nem ao disparar nem ao ser interrompida.
            // Enquanto carrega, o personagem não gera energia; a barra roxa é só o progresso da conjuração.
            P.cast = { idx, prog: 0, need: Math.min(100, ownCost), speed: skill.channelMult || 3, from: P.energy };
            this.emit('cast', { side, name: f.name, skill: skill.name, aoe: !!skill.aoe, hits: skill.hits || 1, types: f.types || [] });
        } else {
            this.emit('skill', { side, name: f.name, skill: skill.name, aoe: !!skill.aoe, hits: skill.hits || 1, stype: skill.type, types: f.types || [], ...via });
            resolveSkill(this, side, skill);
        }
        return true;
    }

    switchTo(side, idx) {
        const P = this.player(side), target = P.team[idx], from = P.fighter;
        if (this.winner || !target?.alive || P.isInLimbo?.(target) || idx === P.active || P.switchCd > 0 || P.has('stunned') || P.has('noSwitch')) return false;
        this.endControle(P);                                   // o controlador rasgou o contrato ao trocar
        this.interrupt(P, 'troca de lutador');
        if (from.toxic && !target.toxic) this.infect(P, target, from.toxic.dmg, from.toxic.ticks);   // contágio
        if (from.form) leaveForm(this, P, from, { silent: true, sync: false });
        P.active = idx;
        P.switchCd = 3000;
        syncMechanics(this, P);                                  // mecânicas do chefe que saiu somem, as do que entrou começam
        this.emit('switch', { side, name: target.name });
        return true;
    }

    useAux(side) { return this.player(side).aux?.activate(this, this.player(side)) ?? false; }
    claimDrop(side, id) { return claimDrop(this, side, id); }

    interrupt(P, why) {
        if (!P.cast) return false;
        const skill = P.fighter.skills[P.cast.idx];
        // A energia gasta na conjuração também se perde — a skill roxa nunca devolve energia.
        P.cast = null;
        this.emit('interrupted', { side: P.side, name: P.fighter.name, skill: skill.name, why });
        return true;
    }

    // ---------- DANO / CURA (todo HP muda por aqui) ----------
    // Um golpe passa por deliver: interrupção -> defesas dos modificadores do alvo (escudo, contra-ataque, guarda) -> aplica.
    deliver(hit) {
        const D = hit.defender;
        // INTANGÍVEL: o golpe atravessa sem causar dano nem interromper (também não consome escudo/guarda).
        if (D.isIntangible(hit.target)) {
            hit.dealt = 0;
            hit.amount = 0;
            hit.intangible = true;
            const first = !hit.ctx || !hit.ctx.intangibleSeen;
            if (hit.ctx) hit.ctx.intangibleSeen = true;
            if (first) this.emit('intangible', { side: D.side, name: hit.target.name });
            return 0;
        }
        // LIMBO: o lutador está fora da luta — o golpe não encosta, não interrompe e não consome defesas.
        if (D.isInLimbo?.(hit.target)) {
            hit.dealt = 0;
            hit.amount = 0;
            hit.limbo = true;
            this.emit('limboAvoid', { side: D.side, name: hit.target.name });
            return 0;
        }
        this.interrupt(D, 'atingido');
        // Artefato "ignora escudo": o golpe atravessa o escudo (hit.pierce) antes das defesas do alvo.
        if (hit.attacker && !hit.pierce && hit.attacker.has?.('shieldPierce')) hit.pierce = true;
        // Defesas (escudo, guarda, contra-ataque...) são PESSOAIS: só o mod de quem está sendo
        // atingido vale. O golpe pode vir de um redirecionamento para a reserva, então o índice
        // certo é o de hit.target — não o da frente.
        const ti = D.team.indexOf(hit.target);
        for (const m of [...D.mods].sort((x, y) => x.order - y.order)) {
            if (m.owner != null && ti >= 0 && m.owner !== ti) continue;
            m.onIncoming?.(hit, m, D, this);
            if (hit.blocked) break;
        }
        if (hit.blocked) { hit.dealt = 0; this.emit('blocked', { side: D.side, name: hit.target.name }); return 0; }

        // PROTETOR / REFLEXÃO: depois das defesas do alvo, a equipe ainda pode dividir ou desviar o dano.
        // O hit continua valendo para o alvo; os pedaços redirecionados viram golpes novos em flushRedirects().
        if (hit.amount > 0 && !hit.redirected) {
            for (const m of [...D.mods].sort((x, y) => x.order - y.order)) {
                m.onTeamIncoming?.(hit, m, D, this);
                if (hit.amount <= 0) break;
            }
        }

        // Quem ATACA também pode mexer no golpe antes de ele ser aplicado (ex.: chefe que causa
        // menos dano em personagens de uma certa afinidade).
        if (hit.amount > 0 && hit.attacker) {
            const ai = hit.attacker.team.indexOf(hit.attacker.fighter);
            for (const m of [...hit.attacker.mods].sort((x, y) => x.order - y.order)) {
                if (m.owner != null && ai >= 0 && m.owner !== ai) continue;
                m.onOutgoing?.(hit, m, hit.attacker, this);
                if (hit.amount <= 0) break;
            }
        }

        if (hit.amount > 0) hit.dealt = this.damageFighter(D, hit.target, hit.amount, hit);
        else hit.dealt = 0;
        if (hit.after) for (const fn of hit.after) fn(hit, this); 
        if (hit.reflect > 0) {
            if (hit.ctx) hit.ctx.backlash(hit.reflect, '⚔️ contra-ataque');
            else this.damageFighter(hit.attacker, hit.attacker.fighter, hit.reflect, { source: '⚔️ contra-ataque' });
        }
        this.flushRedirects(hit);
        return hit.dealt;
    }

    // Aplica os pedaços de dano desviados por protetor/inverso. Cada um é um golpe novo (sem esquiva/crítico),
    // então escudo, guarda, muralha e intangível do destino continuam valendo. redirected=true evita loop.
    flushRedirects(hit) {
        const list = hit.redirects;
        if (!list || !list.length) return;
        hit.redirects = null;
        for (const r of list) {
            if (this.winner) break;
            const P = r.player;
            const target = r.fighter?.alive ? r.fighter : null;
            if (!P || !target || r.amount <= 0) continue;
            const h = {
                amount: r.amount, crit: false, blocked: false, direct: true, redirected: true,
                attacker: r.attacker || hit.attacker, defender: P, target, source: r.source
            };
            this.deliver(h);
            this.checkDeaths(P);
        }
    }

    // Um crítico em QUALQUER lado avisa todos os modificadores das duas equipes.
    // É o gancho comum da mecânica de chefe "crit_react" e do evento de artefato "any_crit".
    // Cópia da lista: uma reação pode adicionar/remover mods enquanto os outros reagem.
    notifyCrit(defender, f, amount, info) {
        const e = { side: defender.side, name: f.name, amount, attacker: info.attacker || null,
            defender, target: f, source: info.source || null, hit: info };
        for (const side of ['a', 'b']) {
            const P = this.players[side];
            for (const m of [...P.mods]) {
                if (this.winner) break;
                m.onCrit?.(e, m, P, this);
            }
        }
    }

    // CEIFADOR: ao derrotar um alvo com uma habilidade marcada, quem atacou ganha energia,
    // estende TODOS os seus buffs ativos (incluindo os de equipe) e ainda pode CURAR o time
    // e/ou CONCEDER um buff de time. O gatilho fica aqui porque toda queda passa por
    // damageFighter — golpe comum, bruto, dreno e dano de efeito.
    // Dano em si mesmo/recuo não tem `skill`/`attacker` de golpe, então não dispara.
    reap(P, victim, skill) {
        if (!P?.team || P.isInvocation || P.team.includes(victim) || !skill) return;
        const energy = Math.max(0, Number(skill.reaperEnergy) || 0);
        const extra = Math.max(0, Number(skill.reaperDuration) || 0) * 1000;
        const heal = Math.max(0, Number(skill.reaperHeal) || 0);
        const buff = REAP_BUFFS[skill.reaperBuff] ? skill.reaperBuff : '';
        const buffDur = Math.max(1, Number(skill.reaperBuffDur) || 0);
        if (!energy && !extra && !heal && !buff) return;
        let buffs = 0;
        if (extra) {
            for (const m of P.mods) {
                if (m.tag !== 'buff' || !Number.isFinite(m.left)) continue;
                if (Number.isFinite(m.total)) m.total += extra;
                m.left += extra;                       // renova sem zerar o progresso da barra
                buffs++;
            }
        }
        // Cura por aliado vivo: passa por heal(), então respeita Sem Cura e quem está queimando.
        let healed = 0;
        if (heal) for (const f of P.team) if (f?.alive) healed += this.heal(P, f, heal, '💀 ceifa');
        // Buff de time: um único modificador com team:true passa a valer para a equipe inteira.
        // runEffects cuida de noBuffs, avisos e da regulação de artefato.
        if (buff) {
            const ef = { type: buff, target: 'self', ...REAP_BUFFS[buff], ...(buffDur ? { duration: buffDur } : {}) };
            runEffects(this, P, this.foe(P.side), [ef], { skill });
        }
        if (energy) P.gain(energy);
        this.emit('reaper', { side: P.side, name: P.fighter.name, target: victim.name,
            energy, duration: extra / 1000, buffs, heal: healed, buff });
    }

    // Todo dano que chega ao HP passa por aqui: golpes, veneno, arena, mecânicas, recuo e
    // redirecionamentos. É o funil dos INVOCÁVEIS — não depende de deliver(), então todos os
    // bonecos com HP reagem a qualquer fonte de dano.
    teamDamage(P, hit) {
        if (!(hit.amount > 0) || hit.selfDamage || hit.applyTeamDamage === false) return hit.amount;
        for (const m of [...P.mods].sort((x, y) => x.order - y.order)) {
            m.onTeamDamage?.(hit, m, P, this);
            if (hit.amount <= 0) break;
        }
        return hit.amount;
    }

    damageFighter(P, f, amount, info = {}) {
        // INTANGÍVEL: última linha de defesa do HP. Cobre tudo que não passa por deliver()
        // (veneno, chamas, choque, arena, mecânicas de chefe, dano compartilhado...).
        // Custos/dano em si mesmo seguem valendo (info.selfDamage); só o Dispel remove o buff.
        // LIMBO: fora da luta, o dano não encosta — exceto o próprio dano contínuo do Limbo (throughLimbo).
        if (!info.selfDamage && (P.isIntangible?.(f) || (P.isInLimbo?.(f) && !info.throughLimbo))) return 0;
        let left = amount;
        if (left > 0 && !info.selfDamage && info.applyTeamDamage !== false) {
            left = this.teamDamage(P, {
                amount: left, defender: P, target: f, attacker: info.attacker || null,
                skill: info.skill || null, aoe: !!info.aoe || !!info.skill?.aoe,
                redirected: !!info.redirected, source: info.source || null,
                batch: info.batch || null
            });
        }
        if (left <= 0) return 0;
        const was = f.hp > 0;
        let newHp = f.hp - left;
        let immortalSave = false;
        if (was && newHp <= 0) {
            const idx = P.team.indexOf(f);
            const hasImmortal = idx >= 0 && P.mods.some(m => m.key === 'immortal' && m.owner === idx);
            if (hasImmortal) { newHp = 1; immortalSave = true; }
            else newHp = 0;
        } else {
            newHp = Math.max(0, newHp);
        }
        f.hp = newHp;
        this.emit('damage', { side: P.side, name: f.name, amount: left, crit: !!info.crit, source: info.source || null, eff: info.typeMult });
        if (immortalSave) this.emit('immortal', { side: P.side, name: f.name, hp: f.hp });
        if (was && f.hp <= 0) {
            f.toxic = null;
            this.emit('down', { side: P.side, name: f.name });
            this.reap(info.attacker, f, info.skill);
        }
        if (info.crit) this.notifyCrit(P, f, left, info);
        return left;
    }

    heal(P, f, v, source = null) {
        if (P.isInLimbo?.(f)) return 0;                                                                       // em limbo está fora da luta
        if (P.has('noHeal')) { this.emit('healBlocked', { side: P.side, name: f.name, source }); return 0; }   // quem está queimando não se cura
        const add = Math.max(0, Math.min(f.maxHp - f.hp, Math.floor(v * (this.arena?.healMult ?? 1) * (P.mult('heal') || 1))));
        f.hp += add;
        this.emit('heal', { side: P.side, name: f.name, amount: add, source });
        return add;
    }

    // Dano direto (auxiliar, boneco, dreno): sem esquiva/crítico. Devolve o dano total causado.
    direct(A, D, raw, o = {}) {
        if (this.winner) return 0;
        const targets = o.aoe ? D.team.filter(f => f.alive && !D.isInLimbo?.(f)) : (D.fighter.alive && !D.isInLimbo?.(D.fighter) ? [D.fighter] : []);
        if (!targets.length) return 0;
        const amount = Math.max(o.min ?? 1, Math.floor(raw * (o.dealt === false ? 1 : A.mult('dealt')) * D.mult('taken')));
        const batch = o.aoe ? {} : null;          // um golpe em área: o invocável leva o dano UMA vez, não por alvo
        let total = 0;
        for (const t of targets) {
            const hit = { amount, crit: false, blocked: false, attacker: A, defender: D, target: t, direct: true, pierce: !!o.pierce, source: o.source, skill: o.skill, aoe: !!o.aoe, batch };
            total += this.deliver(hit);
            if (hit.blocked) break;                                  // escudo bloqueia a rajada inteira
        }
        this.checkDeaths(D);
        return total;
    }

    // ---------- VENENO (fica no lutador; os despertares de veneno SOMAM, a duração fica a maior) ----------
    infect(P, f, dmg, ticks, selfDamage = false) {
        if (!f.alive || (!selfDamage && (P.isIntangible?.(f) || P.isInLimbo?.(f)))) return;
        if (f.toxic) {
            const add = Math.max(1, Math.floor(dmg) || 1);
            f.toxic.dmg = (Number(f.toxic.dmg) || 0) + add;       // somam
            f.toxic.ticks = Math.max(f.toxic.ticks, ticks);         // duração passa a ser a maior
            this.emit('toxic', { side: P.side, name: f.name, dmg: f.toxic.dmg, renewed: true, accumulated: true });
        } else {
            f.toxic = { dmg: Math.max(1, Math.floor(dmg) || 1), ticks, acc: 0 };
            this.emit('toxic', { side: P.side, name: f.name, dmg: f.toxic.dmg });
        }
    }

    tickToxic(P, dt) {
        for (const f of P.team) {
            const t = f.toxic;
            if (!t) continue;
            t.acc += dt;
            while (t.acc >= 1000 && f.toxic === t) {
                t.acc -= 1000;
                this.damageFighter(P, f, t.dmg, { source: '🦠 TOXIC' });
                if (f.toxic === t && --t.ticks <= 0) { f.toxic = null; this.emit('toxicEnd', { side: P.side, name: f.name }); }
            }
        }
        this.checkDeaths(P);
    }

    // ---------- DROPS ----------
    spawnDrop(side, kind) { spawnDrop(this, side, kind); }
    rollDrops(side, crits, noBoxes = false) { rollDrops(this, side, crits, noBoxes); }

    // ---------- TEMPO ----------
    tick(dt) {
        if (this.winner) return;
        this.time += dt;
        for (const side of ['a', 'b']) {
            const P = this.players[side];
            P.switchCd = Math.max(0, P.switchCd - dt);
            this.ensureAvailable(P);
            const rate = P.regenPerSec(this);
            if (P.cast) {
                // conjurando: a energia NÃO regenera; a barra roxa só mostra o progresso da skill (a energia já foi gasta e não volta)
                P.cast.prog += rate * P.cast.speed * dt / 1000;
                if (P.cast.prog >= P.cast.need) {
                    const { idx } = P.cast;
                    P.cast = null;
                    const sk = P.fighter.skills[idx];
                    this.emit('release', { side, name: P.fighter.name, skill: sk.name, aoe: !!sk.aoe, hits: sk.hits || 1, stype: sk.type, types: P.fighter.types || [] });
                    resolveSkill(this, side, sk);
                    if (this.winner) return;
                }
            } else {
                P.gain(rate * dt / 1000);
            }
            P.tickMods(dt, this);
            if (this.winner) return;
            this.tickToxic(P, dt);
            if (this.winner) return;
            P.aux?.tick(dt, this, P);
            if (this.winner) return;
            for (const st of (P.structs || (P.struct ? [P.struct] : []))) { st.tick(dt, this, P); if (this.winner) return; }
        }
        this.arena?.tick(dt);
        tickDrops(this, dt);
    }

    // ---------- MORTE / VITÓRIA ----------
    // CONTROLE: o controlador rasga o contrato — trocar de lutador (voluntário ou forçado por morte) encerra o controle.
    endControle(P) {
        for (const s of ['a', 'b']) {
            const Q = this.player(s);
            const before = Q.mods.length;
            Q.mods = Q.mods.filter(m => !(m.key === 'controle' && m.data?.controller === P.side));
            if (Q.mods.length !== before && s !== P.side) this.emit('controleEnd', { side: s, name: Q.fighter.name, by: P.side });
        }
    }

    // Marca de RENASCIMENTO: quem a carrega volta ao cair (inclusive a retaguarda e golpes que zerem o time).
    // skip = índice de equipe ignorado nesta passada (a frente é tratada depois da limpeza de queda).
    checkRevives(P, skip = -1) {
        if (this.winner) return;
        for (const [i, f] of P.team.entries()) {
            if (i === skip || f.alive) continue;
            if (this.revived.has(f)) continue;              // limite por batalha, não por marca
            const idx = P.mods.findIndex(m => m.key === 'revive' && m.owner === i);
            if (idx === -1) continue;
            const marca = P.mods[idx];
            const percent = Math.max(1, Math.min(100, Number(marca.data?.percent) || 30));
            P.mods.splice(idx, 1);
            this.revived.add(f);
            f.hp = Math.max(1, Math.floor(f.maxHp * percent / 100));
            f.toxic = null;
            this.emit('revive', { side: P.side, name: f.name, percent, amount: f.hp });
        }
    }

    checkDeaths(P) {
        if (this.winner) return;
        if (P?.isInvocation) return;                             // mini-lutador da invocação: quem decide o fim é o efeito invoke
        this.checkRevives(P, P.active);                           // retaguarda marcada renasce antes de qualquer decisão
        if (P.fighter.alive) return;
        if (P.fighter.form) leaveForm(this, P, P.fighter, { silent: true, sync: false, dead: true });
        restoreAllSteals(this, P);                                // o slot roubado volta antes de o Player limpar os mods
        P.onFighterDown();                                        // zera energia e mods não persistentes; a marca (persist) fica
        this.checkRevives(P);                                     // a frente também renasce (com a barra zerada e sem a forma)
        if (P.fighter.alive) return;                              // reviveu: a luta continua a partir daqui
        const next = P.team.findIndex(f => f.alive && !P.isInLimbo?.(f));
        if (next === -1 && P.team.some(f => f.alive)) {
            this.ensureAvailable(P);                               // só sobraram lutadores no limbo: libera o mais antigo
            this.endControle(P);
            return;
        }
        if (next === -1) {
            this.winner = this.foe(P.side).side;
            this.emit('winner', { side: this.winner });
        } else {
            P.active = next;
            this.endControle(P);                                  // a queda do controlador também rasga o contrato
            syncMechanics(this, P);                                  // chefe que caiu leva a aura embora; o que entra instala as dele
            this.emit('switch', { side: P.side, name: P.fighter.name, forced: true });
        }
    }

    // ---------- FOTO DO ESTADO (serializável) ----------
    snapshot() {
        const snap = (P) => ({
            active: P.active, energy: P.energy, switchCd: P.switchCd, cast: P.cast, charges: P.charges,
            stats: { atk: P.sum('stats', 'atk'), crit: P.sum('stats', 'crit'), eva: P.sum('stats', 'eva') },
            // Multiplicadores (stat_pct e passivos) também precisam chegar à UI: sem eles o
            // selo do buff percentual não aparece e o atributo mostrado fica defasado.
            mult: { atk: P.mult('atk'), crit: P.mult('crit'), eva: P.mult('eva'), cost: P.mult('cost') },
            // stats/mult viajam junto para a UI saber QUEM deu o buff e há quanto tempo ele acaba.
            mods: P.mods.map(m => ({ key: m.key, tag: m.tag, left: Number.isFinite(m.left) ? m.left : null, flags: [...m.flags], data: m.data,
                stats: m.stats ? { ...m.stats } : null, mult: m.mult ? { ...m.mult } : null,
                owner: m.owner, team: !!m.team })),
            aux: P.aux ? P.aux.snapshot() : null,
            struct: P.struct ? P.struct.snapshot() : null,
            structs: (P.structs || (P.struct ? [P.struct] : [])).map(s => s.snapshot()),
            team: P.team.map(f => ({
                name: f.name, image: f.image, rarity: f.rarity, role: f.role, types: f.types,
                atk: f.atk, crit: f.crit, eva: f.eva, skills: f.skills,
                hp: f.hp, maxHp: f.maxHp,
                toxic: f.toxic ? { dmg: f.toxic.dmg, ticks: f.toxic.ticks } : null,
                form: !!f.form, limbo: P.isInLimbo?.(f),
                charges: f.skills.map(s => s.charges || 0)
            }))
        });
        return {
            time: this.time, winner: this.winner, a: snap(this.players.a), b: snap(this.players.b),
            bg: this.bg,
            fx: { engulf: ['a', 'b'].some(s => this.players[s].mods.some(m => m.data?.mech === 'engulf' && m.data.active)) },
            drops: this.drops.map(d => ({ id: d.id, owner: d.owner, kind: d.kind, x: d.x, y: d.y, left: d.left })),
            logs: this.logs, cues: this.cues, arena: this.arena ? this.arena.snapshot() : null,
            level: this.level ?? null
        };
    }
}