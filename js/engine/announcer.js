// js/engine/announcer.js — evento do motor -> aviso visual na arena.
//   { side, title, tags, kind }   banner grande ao lado de quem agiu (golpe em área, contra-ataque, auxiliar...)
//   { side, pop, color }          texto flutuante curto em cima do lutador (esquiva, bloqueio, crítico)
// O motor só emite fatos; a UI desenha. Assim o convidado vê os mesmos avisos (vão dentro do snapshot).
import { skillBadges, skillKind } from './describe.js';

const other = (s) => (s === 'a' ? 'b' : 'a');
const skillOf = (b, side, name) => b.player(side).fighter.skills.find(s => s.name === name);

// de onde veio o dano devolvido -> título do banner (aparece do lado de QUEM devolveu)
const REACT = { '⚔️ contra-ataque': '⚔️ CONTRA-ATAQUE!', '🗡️ contra-ataque': '🗡️ CONTRA-ATAQUE!', '🔁 INVERSO': '🔁 REFLEXÃO!', '🔁 REFLEXÃO': '🔁 REFLEXÃO!', '🪞 reflexo': '🔁 REFLEXÃO!', '🪞 reflexão': '🔁 REFLEXÃO!' };

const A = {
    skill: (e, b) => {
        const s = skillOf(b, e.side, e.skill);
        return s && { side: e.side, title: e.skill, tags: skillBadges(s), kind: skillKind(s) };
    },
    cast:    (e) => ({ side: e.side, title: e.skill, tags: ['🟣 CANALIZANDO...'], kind: 'channel' }),
    release: (e, b) => ({ side: e.side, title: e.skill, tags: ['🟣 LIBERADA', ...skillBadges(skillOf(b, e.side, e.skill) || {})], kind: 'channel' }),
    fullCharge:  (e) => ({ side: e.side, title: '🔥 CARGA MÁXIMA!', tags: [], kind: 'dmg' }),
    interrupted: (e) => ({ side: e.side, title: '💢 INTERROMPIDA!', tags: [e.skill], kind: 'debuff' }),
    auxOn:  (e) => ({ side: e.side, title: `${e.icon} ${e.name}`, tags: ['AUXILIAR ATIVADO'], kind: 'aux' }),
    auxUse: (e) => ({ side: e.side, title: `${e.icon} ${e.name}`, tags: ['AUXILIAR USADO'], kind: 'aux' }),
    summon: (e) => ({ side: e.side, title: `${e.icon} ${e.name}`, tags: ['🪆 INVOCADO', e.mode === 'assist' ? 'ATACA JUNTO' : 'REVIDA'], kind: 'buff' }),
    invoke: (e) => ({ side: e.side, title: `${e.icon || '✨'} ${e.name}`, tags: ['✨ INVOCAÇÃO', `${e.hp} HP`], kind: 'buff' }),
    invokeAct: (e) => ({ side: e.side, title: e.skill, tags: [`${e.icon || '✨'} ${e.name}`], kind: 'buff' }),
    dodge:   (e) => ({ side: e.side, pop: '💨 ESQUIVOU', color: '#a29bfe' }),
    graze:   (e) => ({ side: e.side, pop: `💥 ${e.amount}`, color: '#f1c40f' }),   // golpe bruto: esquivou, mas o impacto chegou
    critReact: (e) => ({ side: e.side, pop: '💢 REAÇÃO!', color: '#f6b93b' }),
    blocked: (e) => ({ side: e.side, pop: '🔰 BLOQUEADO', color: '#55efc4' }),
    damage: (e) => {
        if (REACT[e.source]) return { side: other(e.side), title: REACT[e.source], tags: [`devolveu ${e.amount}`], kind: 'counter' };
        if (e.crit) return { side: e.side, pop: '💥 CRÍTICO!', color: '#f1c40f' };
        return null;
    }
};

export function announce(e, b) {
    try { return A[e.type]?.(e, b) || null; } catch { return null; }
}
