// js/ai-brain.js — o "cérebro" da IA: controla o p2 usando as mesmas funções que um jogador usa.
import { state } from './state.js';
import { clickSkill, switchChar } from './combat.js';
import { activateAux } from './auxiliares.js';
import { clickBox } from './combat-drops.js';

const AI = 'p2', FOE = 'p1';
const REACTION_MS = [600, 1200];   // tempo de reação (menor = IA mais difícil)

let plan = null, planChar = null, lastUsed = -1, timer = null;
const rnd = (a, b) => a + Math.random() * (b - a);

// Peso de cada skill na hora de decidir o que fazer
function weight(s, i, c, foeAlive) {
    const hpR = c.hp / c.maxHp;
    let w;
    if (s.type === 'heal') w = hpR < 0.5 ? 7 : 0;                         // só cura quando precisa
    else if (s.mult > 0) {                                                // dano
        w = 3 + s.mult * (s.hits || 1) * 2;
        if (s.aoe && foeAlive > 1) w *= 1.3;
    } else w = 1.8;                                                       // buff / debuff
    return i === lastUsed ? w * 0.5 : w;                                  // evita repetir a mesma skill
}

function choosePlan(c, foe) {
    const alive = foe.team.filter(x => x.hp > 0).length;
    const ws = c.skills.map((s, i) => weight(s, i, c, alive));
    let r = Math.random() * ws.reduce((a, b) => a + b, 0);
    for (let i = 0; i < ws.length; i++) { r -= ws[i]; if (r <= 0) return i; }
    return 0;
}

// Se a vida está muito baixa, troca por um reserva saudável
function trySwitch(p, c) {
    if (c.hp / c.maxHp >= 0.3 || p.switchCooldown > 0 || p.status.switchBlock) return false;
    let idx = -1, best = 0.5;
    p.team.forEach((t, i) => {
        const r = t.hp / t.maxHp;
        if (i !== p.activeIdx && t.hp > 0 && r > best) { best = r; idx = i; }
    });
    if (idx === -1 || Math.random() > 0.6) return false;
    switchChar(AI, idx, true);
    return true;
}

function think() {
    const p = state[AI], foe = state[FOE];
    const c = p.team[p.activeIdx];
    if (!c || c.hp <= 0) return;

    const box = (state.boxes || []).find(b => b.owner === AI);       // pega caixas/baterias
    if (box && Math.random() < 0.7) clickBox(box.id, AI);

    if (p.aux && !p.aux.active && p.aux.charge >= 100 && Math.random() < 0.8) activateAux(AI);

    const st = p.status;
    if (st.stunned || st.channel || st.counter) return;              // sem ação possível agora

    if (trySwitch(p, c)) { plan = null; return; }

    if (planChar !== c.name || plan === null || (c.skills[plan].type === 'heal' && c.hp / c.maxHp > 0.7)) {
        plan = choosePlan(c, foe);
        planChar = c.name;
    }
    const s = c.skills[plan];
    if (p.energy >= s.cost) {                                         // espera juntar energia pra skill planejada
        const idx = plan;
        lastUsed = idx; plan = null;
        clickSkill(AI, idx, true);
    }
}

function loop() {
    if (!state.running) return;
    try { think(); } catch (e) { console.error('IA:', e); }
    timer = setTimeout(loop, rnd(...REACTION_MS));
}

export function startAI() {
    clearTimeout(timer);
    plan = null; planChar = null; lastUsed = -1;
    timer = setTimeout(loop, 1500);
}