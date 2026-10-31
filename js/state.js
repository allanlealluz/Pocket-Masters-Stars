// js/state.js

export let myLocalTeam = [];
try {
    let stored = sessionStorage.getItem('myPocketTeam');
    if (stored) myLocalTeam = JSON.parse(stored);
} catch(e) { console.error(e); }

export let myLocalAux = null;
try {
    let storedAux = sessionStorage.getItem('myPocketAux');
    if (storedAux) myLocalAux = JSON.parse(storedAux);
} catch(e) { console.error(e); }

if (!myLocalTeam || myLocalTeam.length !== 3) {
    alert("Nenhuma equipe encontrada! Redirecionando para a seleção...");
    window.location.href = 'seletor.html';
}

export const TYPE_ADVANTAGE = {
    'heroi': ['selvagem', 'magico'],
    'magico': ['selvagem', 'fofo'],
    'selvagem': ['fofo', 'lutador'],
    'fofo': ['mecanico', 'lutador'],
    'lutador': ['heroi', 'mecanico'],
    'mecanico': ['magico', 'heroi'],
    'fogo': ['planta', 'vento'],
    'agua': ['fogo', 'terra'],
    'planta': ['agua', 'eletrico'],
    'eletrico': ['agua', 'vento'],
    'vento': ['terra', 'planta'],
    'terra': ['fogo', 'eletrico'],
    'trevas': ['luz'],
    'luz': ['neutro'],
    'neutro': ['trevas']
};

export const freshStatus = () => ({
    stunned: false, cursed: false, vulnerable: false, weak: 0, healBlock: 0,
    shield: false, haste: false, buffBlock: false, switchBlock: false, counter: false,
    toxic: false, frozen: false, charges: 0,
    guard: false,    
    shock: null,     
    shockLock: 0,     
    channel: null     
});

export function guardDmg(player, dmg) {
    const g = player?.status?.guard;
    if (!g) return dmg;
    const keep = (typeof g === 'number' && g > 0 && g < 1) ? g : 0.5;
    return Math.max(1, Math.floor(dmg * keep));
}

// Zera TUDO que é "da equipe" quando o lutador da frente cai:
// buffs, modificadores agendados (mods), status, consumíveis e energia.
// Limpar `mods` junto com `buffs` é o que impede o timer de expiração
// de subtrair um buff que já foi zerado (deixava o ataque negativo).
export function resetPlayerEffects(player) {
    if (!player) return;
    player.buffs = { atk: 0, crit: 0, eva: 0 };
    player.mods = [];
    player.status = freshStatus();
    player.consumables = [];
    player.energy = 0;
}

const newPlayer = () => ({
    ready: false, team: [], activeIdx: 0, energy: 0, switchCooldown: 0, buffs: { atk: 0, crit: 0, eva: 0 },
    mods: [],        // [{ id, stat, val }] buffs/debuffs com duração ainda ativos
    status: freshStatus(),
    consumables: [],
    aux: null,
    summon: null   // { name, icon, mode, atkPercent, value, timeLeft, attacksLeft, summoner }
});

export let state = {
    running: false, logs: [], boxes: [],
    p1: newPlayer(),
    p2: newPlayer()
};

export let ctx = {
    myRole: null,
    peer: null,
    conn: null,
    loop: null,
    tickCount: 0
};