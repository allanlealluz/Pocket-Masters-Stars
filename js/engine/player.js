// js/engine/player.js — Fighter (dados de um lutador) e Player (equipe + energia + modificadores + auxiliar).
// TODA regra sobre "um jogador" mora aqui. Ninguém mais mexe em status direto.
import { normalize } from './effects.js';
import { Aux } from './auxiliares.js';
import { materializeSkill } from './steal.js';

export const BASE_REGEN = 6;   // energia por segundo
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export class Fighter {
    constructor(data) {
        Object.assign(this, structuredClone(data));            // inclui "mechanics" (chefes)
        this.maxHp = data.maxHp ?? data.hp;
        this.hp = data.hp ?? this.maxHp;
        this.skills = (data.skills || []).map(s => materializeSkill({ ...s, effects: (s.effects || []).map(normalize) }));
        this.toxic = null;     // { dmg, ticks, acc } — o veneno fica no LUTADOR (continua no banco e contagia na troca)
        this.form = null;      // { base } enquanto transformado (ver form.js)
        this.woundPct = 0;     // ferida: fração da vida máxima cortada (0 a 0.5), dura a batalha inteira
    }
    get alive() { return this.hp > 0; }
}

export class Player {
    constructor(teamData, side, auxData = null, structData = null) {
        this.side = side;
        this.team = teamData.map(d => new Fighter(d));
        this.active = 0;
        this.energy = 0;
        this.switchCd = 0;
        this.skillCd = {};     // recarga por habilidade: chave lutador/slot -> ms em que volta a estar pronta
        this.cast = null;      // skill roxa em conjuração: { idx, prog, need, speed }
        this.charges = 0;      // cargas de skills com chargeRequired
        this.mods = [];
        this.aux = Aux.from(auxData);
        const structList = Array.isArray(structData) ? structData : (structData ? [structData] : []);
        this.structs = structList.map(d => Aux.from(d)).filter(Boolean).slice(0, 2);
    }
    get struct() { return this.structs[0] || null; }

    get fighter() { return this.team[this.active]; }
    get alive() { return this.team.some(f => f.alive); }

    // ---- atributos efetivos (base do lutador + modificadores) ----
    activeMods() { return this.mods.filter(m => m.owner == null || m.owner === this.active); }
    // Laços diretos (sem array intermediário): chamados várias vezes por tique e por snapshot.
    sum(group, name) {
        let total = 0;
        const active = this.active;
        for (const m of this.mods) {
            if (m.owner != null && m.owner !== active) continue;
            const g = m[group];
            if (g) total += g[name] || 0;
        }
        return total;
    }
    stat(name) { return (this.fighter[name] || 0) + this.sum('stats', name); }
    mult(name) {
        let total = 1;
        const active = this.active;
        for (const m of this.mods) {
            if (m.owner != null && m.owner !== active) continue;
            const mm = m.mult;
            if (!mm) continue;
            const v = mm[name];
            if (v != null) total *= v;
        }
        return total;
    }
    has(flag) { return this.mods.some(m => (m.owner == null || m.owner === this.active) && ((m.flags instanceof Set ? m.flags.has(flag) : (m.flags || []).includes(flag)) || m.key === flag)); }

    // Intangível é um buff PESSOAL: o modificador fica preso ao lutador que o recebeu (owner).
    // `has('intangible')` só vê o da frente, então dano em área / na reserva precisa desta checagem
    // por lutador para não atravessar um intangível que saiu de campo.
    isIntangible(f = this.fighter) {
        const owner = this.team.indexOf(f);
        return this.mods.some(m => (m.owner == null || m.owner === owner)
            && (m.key === 'intangible' || (m.flags instanceof Set ? m.flags.has('intangible') : (m.flags || []).includes('intangible'))));
    }

    // LIMBO (Nidere, o demônio do Limbo): o lutador fica FORA da luta. Não pode ser
    // escolhido, atacado, curado nem receber efeitos. A marca é pessoal (owner), então vale
    // mesmo depois de a frente ser trocada.
    isInLimbo(f = this.fighter) {
        const owner = this.team.indexOf(f);
        return this.mods.some(m => (m.owner == null || m.owner === owner)
            && (m.key === 'limbo' || (m.flags instanceof Set ? m.flags.has('limbo') : (m.flags || []).includes('limbo'))));
    }

    // CONTROLE MENTAL já ativo (trancado após a janela de 2s) no lutador da frente.
    // Diferente de has('charmed'), que também vale durante a janela "pending".
    activeControle() {
        return this.mods.find(m => m.key === 'controle' && !m.data?.pending
            && (m.owner == null || m.owner === this.active)) || null;
    }

    // ---- modificadores ----
    addMod(m) {
        if (m.tag === 'buff' && this.has('noBuffs')) return false;          // bloqueio de buff: UM lugar só
        const flags = m.flags instanceof Set ? [...m.flags] : (m.flags || []);
        for (const fl of flags) if (this.has(`immune:${fl}`)) return false;   // imunidade (chefes): "immune:stunned" etc.
        // mesma chave: substitui (escopo EQUIPA só substitui escopo EQUIPA; pessoal só substitui o MESMO lutador).
        // O dono tem de ser resolvido ANTES da busca: o Modifier sempre chega com owner == null.
        // Sem isso, a segunda marca de Renascimento de um companheiro apagava a do primeiro.
        const owner = m.team ? null : (m.owner ?? this.active);
        const i = m.key ? this.mods.findIndex(x => {
            if (x.key !== m.key) return false;
            if (!!x.team !== !!m.team) return false;
            return m.team ? true : (x.owner == null || x.owner === owner);
        }) : -1;
        m.owner = owner;                                                   // escopo EQUIPA: null; pessoal: índice do lutador
        if (i < 0) this.mods.push(m);
        else if (m.replace) this.mods[i] = m;
        else {
            // Mesma chave: o VALOR novo vale (stats/mult/flags/data/hooks), mas o tempo não encurta.
            // Antes só o relógio era renovado e o resto da reaplicação era descartado.
            const antigo = this.mods[i];
            const left = Math.max(antigo.left, m.left);
            const total = Math.max(antigo.total, m.total);
            Object.assign(antigo, m);
            antigo.remaining = left;
            antigo.total = total;   // refresh (ex.: muralha) não ressuscita tempo menor
        }
        return m;
    }
    removeMods(pred) {
        const keep = [], gone = [];
        for (const m of this.mods) (pred(m) ? gone : keep).push(m);
        if (!gone.length) return 0;
        this.mods = keep;
        for (const m of gone) { try { m.onRemove?.(m, this); } catch (e) { console.warn('[removeMods onRemove]', e); } }
        return gone.length;
    }
    tickMods(dt, battle) {
        for (const m of [...this.mods]) { m.onTick?.(dt, m, this, battle); if (typeof m.tick === 'function') m.tick(dt); else m.left -= dt; }
        const gone = this.mods.filter(m => m.expired ?? m.left <= 0);
        if (gone.length) {
            this.mods = this.mods.filter(m => !(m.expired ?? m.left <= 0));
            gone.forEach(m => { if (m.onExpire) m.onExpire(m, this, battle); else battle.emit('expire', { side: this.side, key: m.key, tag: m.tag }); });
        }
    }

    // ---- energia ----
    // Maldição, pressa, contra-ataque e auxiliar são só modificadores com mult.regen: sem if especial.
    regenPerSec(battle) {
        const foe = battle?.players?.[this.side === 'a' ? 'b' : 'a'];
        const slowed = !!foe && foe.mods.some(m => m.key === 'controle' && m.data?.controller === this.side && m.data?.paid !== false);
        const mult = this.mult('regen') * (slowed ? 0.5 : 1);
        return this.has('stunned') || this.has('energyLock') || this.isInLimbo() ? 0 : BASE_REGEN * mult;
    }
    gain(v) { this.energy = clamp(this.energy + v, 0, 100); }

    // ---- recarga de habilidades (em segundos na ficha, ms na luta) ----
    // A chave inclui o lutador: os índices de skill se repetem entre os membros da equipe.
    skillKey(f, idx) { return `${f?.name ?? this.active}:${idx}`; }
    skillCdLeft(f, idx, time = 0) { return Math.max(0, (this.skillCd[this.skillKey(f, idx)] || 0) - time); }
    setSkillCd(f, idx, ms) { this.skillCd[this.skillKey(f, idx)] = ms; }

    // Lutador da frente caiu: zera o que era "da equipe". Auxiliar e boneco (persist) continuam, assim como os de escopo equipe.
    // (a forma é desfeita pelo Battle antes de chamar aqui, para que os mods de "forma" não persistam)
    onFighterDown() {
        const fallen = this.active;   // lido ANTES da troca: é o índice que acabou de cair
        // Modos pessoais da RESERVA continuam (muralha/protetor/marca de renascimento no banco);
        // só os pessoais de quem cai é que se vão.
        const keep = [], gone = [];
        for (const m of this.mods) (m.persist || m.team || (m.owner != null && m.owner !== fallen) ? keep : gone).push(m);
        this.mods = keep;
        for (const m of gone) { try { m.onRemove?.(m, this); } catch (e) { console.warn('[onFighterDown onRemove]', e); } }
        this.energy = 0; this.cast = null; this.charges = 0; this.skillCd = {};
    }
}