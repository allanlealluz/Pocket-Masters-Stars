import { state, ctx, myLocalTeam, myLocalAux } from './state.js';
import { log, render, showGameOver } from './ui.js';
import { makeAux, tickAux, getEnergyMult, activateAux } from './auxiliares.js';
import { tickStatuses } from './combat-status.js';
import { releaseChannel } from './combat.js';

export function initNet(role) {
    let room = document.getElementById('room-id').value;
    if(!room) return alert("Digite o nome da sala!");
    ctx.myRole = role;
    let id = role === 'host' ? `host-${room}` : `p2-${room}-${Date.now()}`;
    
    ctx.peer = new Peer(id, { debug: 1, config: { 'iceServers': [{ urls: 'stun:stun.l.google.com:19302' }] }});
    
    ctx.peer.on('open', uid => {
        document.getElementById('status').innerText = "Aguardando Oponente...";
        if(role === 'host') { 
            state.p1.team = myLocalTeam;
            state.p1.aux = makeAux(myLocalAux);
            state.p1.ready = true;
            ctx.peer.on('connection', c => { ctx.conn = c; setupConnection(); }); 
        } else { 
            ctx.conn = ctx.peer.connect(`host-${room}`, { serialization: 'json', reliable: true }); 
            ctx.conn.on('open', () => {
                setupConnection();
                ctx.conn.send({ type: 'TEAM_SYNC', team: myLocalTeam, aux: makeAux(myLocalAux) });
            }); 
        }
    });
}

export function setupConnection() {
    ctx.conn.on('data', d => {
        if(d.type === 'TEAM_SYNC') {
            state.p2.team = d.team; state.p2.aux = d.aux || null; state.p2.ready = true;
            if(state.p1.ready && state.p2.ready) {
                state.running = true;
                document.getElementById('screen-connect').style.display = 'none';
                document.getElementById('screen-arena').style.display = 'flex';
                log("A Batalha Começou!", 'text-energy');
                sendSync(); startLoop(); render();
            }
        }
        if(d.type === 'SYNC') {
            if (state.winner) return;                       // partida já acabou: ignora sync atrasado
            Object.assign(state, d.state);
            if (!state.running && state.winner) {           // o outro jogador terminou a partida
                showGameOver(state.winner);                 // -> tela de vitória OU derrota para este lado
                return;
            }
            if(state.running) {
                document.getElementById('screen-connect').style.display = 'none';
                document.getElementById('screen-arena').style.display = 'flex';
                render();
            }
        }
        if (d.type === 'USE_AUX') {
            if (ctx.myRole === 'host' && d.pKey === 'p2') {
                activateAux('p2');
            }
        }
    });
}

export function sendSync() { if(ctx.conn && ctx.conn.open) ctx.conn.send({ type: 'SYNC', state: state }); }

export function startLoop() {
    if(ctx.loop) clearInterval(ctx.loop);
    ctx.loop = setInterval(() => {
        if(!state.running) return;
        let energyChanged = false;
        
        const regenEnergy = (player) => {
            if (player.team.every(c => c.hp <= 0)) return false;
            if (player.status.shockLock > 0) {                 // choque: barra travada
                player.status.shockLock = Math.max(0, player.status.shockLock - 33);
                return false;
            }
            if (player.energy >= 100 || player.status.stunned) return false;
            let amount = 0.2;
            if (player.status.cursed) amount /= 2;
            if (player.status.haste) amount *= 2;
            if (player.status.counter) amount /= 4;
            const ch = player.status.channel;
            if (ch) amount *= ch.mult;                         // skill roxa: recarrega mais rápido
            amount *= getEnergyMult(player);
            player.energy = Math.min(100, player.energy + amount);
            return true;
        };

        // Skill roxa: quando a barra volta ao nível de antes, dispara na hora (sem novo clique)
        const checkChannel = (key) => {
            const player = state[key];
            const ch = player.status.channel;
            if (ch && player.energy >= ch.target - 0.01) {
                releaseChannel(key);
                energyChanged = true;
            }
        };

        if(state.p1.switchCooldown > 0) state.p1.switchCooldown = Math.max(0, state.p1.switchCooldown - 33);
        if(state.p2.switchCooldown > 0) state.p2.switchCooldown = Math.max(0, state.p2.switchCooldown - 33);
        if(regenEnergy(state.p1)) energyChanged = true;
        if(regenEnergy(state.p2)) energyChanged = true;

        if (ctx.myRole === 'host') {
            checkChannel('p1');
            checkChannel('p2');
        }

        tickAux();
        tickStatuses(33);  
        render();
        if(ctx.myRole === 'host') {
            ctx.tickCount++;
            if(energyChanged || ctx.tickCount % 3 === 0) sendSync();
        }
        
        if (state.boxes && state.boxes.length > 0) {
            let changed = false;
            for (let i = state.boxes.length - 1; i >= 0; i--) {
                state.boxes[i].timer -= 33;
                if (state.boxes[i].timer <= 0) { state.boxes.splice(i, 1); changed = true; }
            }
            if (changed) { render(); sendSync(); }
        }
    }, 33);
}

window.initNet = initNet;