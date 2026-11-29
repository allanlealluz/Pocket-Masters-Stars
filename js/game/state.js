// js/state.js — só o que a UI precisa: a equipe escolhida e o "espelho" do estado da batalha.
// As regras de combate moraram em js/engine/. O game.js preenche `state` a cada snapshot.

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

const _mode = sessionStorage.getItem('pocketMode');
// Coliseu, Boss Hunt, Fortaleza e Dominação aceitam de 1 a 3 lutadores (o seletor usa a mesma regra).
const _minTeam = (_mode === 'coliseu' || _mode === 'bosshunt' || _mode === 'raid' || _mode === 'dominacao') ? 1 : 3;
if (!myLocalTeam || myLocalTeam.length < _minTeam || myLocalTeam.length > 3) {
    alert("Nenhuma equipe encontrada! Redirecionando para a seleção...");
    window.location.href = 'pages/seletor.html';
}

export let state = { running: false, logs: [], boxes: [], p1: null, p2: null };

export let ctx = { myRole: null, peer: null, conn: null };
