// js/state.js

// Carregamento da equipe local
export let myLocalTeam = [];
try {
    let stored = sessionStorage.getItem('myPocketTeam');
    if (stored) myLocalTeam = JSON.parse(stored);
} catch(e) { console.error(e); }

// Carregamento do auxiliar escolhido no seletor (opcional)
export let myLocalAux = null;
try {
    let storedAux = sessionStorage.getItem('myPocketAux');
    if (storedAux) myLocalAux = JSON.parse(storedAux);
} catch(e) { console.error(e); }

if (!myLocalTeam || myLocalTeam.length !== 3) {
    alert("Nenhuma equipe encontrada! Redirecionando para a seleção...");
    window.location.href = 'seletor.html';
}

// Fraquezas e Vantagens
export const TYPE_ADVANTAGE = {
    'herói': ['selvagem', 'lutador'], 'mágico': ['herói', 'fofo'], 'selvagem': ['mágico', 'mecânico'],
    'fofo': ['selvagem', 'herói'], 'lutador': ['fofo', 'mecânico'], 'mecânico': ['herói', 'mágico'],
    'fogo': ['planta', 'vento'], 'água': ['fogo', 'terra'], 'planta': ['água', 'elétrico'],    
    'elétrico': ['água', 'vento'], 'vento': ['terra', 'planta'], 'terra': ['fogo', 'elétrico'],
    'trevas': ['luz'], 'luz': ['neutro'], 'neutro': ['trevas']
};

const newPlayer = () => ({
    ready: false, team: [], activeIdx: 0, energy: 0, switchCooldown: 0, buffs: { atk: 0, crit: 0, eva: 0 },
    status: {
        stunned: false, cursed: false, vulnerable: false, weak: 0, healBlock: 0,
        shield: false, haste: false, buffBlock: false, switchBlock: false, counter: false,
        toxic: false, frozen: false
    },
    consumables: [],
    aux: null   // { id, name, icon, desc, charge (0-100), active }
});

// Estado Global do Jogo
export let state = { 
    running: false, logs: [], boxes: [],
    p1: newPlayer(),
    p2: newPlayer()
};

// Contexto de Rede compartilhado (Agrupados em objeto para manter a referência entre os arquivos)
export let ctx = {
    myRole: null,
    peer: null,
    conn: null,
    loop: null,
    tickCount: 0
};