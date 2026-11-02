// js/ai-mode.js — monta a partida contra a IA (sem rede): você é o host (p1), a IA é o p2.
import { state, ctx, myLocalTeam, myLocalAux } from './state.js';
import { log, render } from './ui.js';
import { makeAux } from './auxiliares.js';
import { startLoop } from './network.js';
import { startAI } from './ai-brain.js';

const COMMON = ['normal', 'comum'];   // as duas grafias aparecem no personagens.json
const clone = (o) => JSON.parse(JSON.stringify(o));
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const shuffle = (a) => {
    a = [...a];
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
};

export async function startAIMatch() {
    ctx.myRole = 'host';
    document.getElementById('screen-connect').style.display = 'none';

    try {
        const [chars, auxes] = await Promise.all(
            ['json/personagens.json', 'json/auxiliares.json'].map(u => fetch(u).then(r => r.json()))
        );
        const commons = chars.filter(c => COMMON.includes(String(c.rarity).toLowerCase()));
        const aiTeam = shuffle(commons.length >= 3 ? commons : chars).slice(0, 3).map(clone);
        const aiAux = auxes.length ? pick(auxes) : null;

        state.p1.team = myLocalTeam;
        state.p1.aux = makeAux(myLocalAux);
        state.p1.ready = true;
        state.p2.team = aiTeam;
        state.p2.aux = makeAux(aiAux ? clone(aiAux) : null);
        state.p2.ready = true;
        state.running = true;

        document.getElementById('screen-arena').style.display = 'flex';
        log(`🤖 A IA entrou com ${aiTeam.map(c => c.name).join(', ')}${aiAux ? ` e o auxiliar ${aiAux.name}` : ''}!`, 'l-buff');
        log('A Batalha Começou!', 'text-energy');
        startLoop();
        render();
        startAI();
    } catch (e) {
        console.error(e);
        alert('Não foi possível iniciar a partida contra a IA. Você está rodando via servidor local?');
        location.href = 'index.html';
    }
}