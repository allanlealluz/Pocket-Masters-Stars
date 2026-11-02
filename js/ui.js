// js/ui.js
import { state, ctx } from './state.js';
import { auxAtkDelta } from './auxiliares.js';

const ph = (ms) => `--ph:-${((Date.now() % ms) / 1000).toFixed(3)}s;`;
const tagSpan = (color, txt) => `<span style="color:${color}; font-weight:bold; font-size:0.7rem; margin-left:4px;">${txt}</span>`;

// Raiozinho (SVG) usado como textura repetida em cima da barra de energia durante o choque
const BOLT = "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 16'%3E%3Cpath fill='%23e8f6ff' stroke='%23ffffff' stroke-width='.4' d='M6.5 0 1.5 9h3.2L3 16l6-10H5.8z'/%3E%3C/svg%3E\")";

function setupFXStyles() {
    if (document.getElementById('ui-fx-styles')) return;
    let style = document.createElement('style');
    style.id = 'ui-fx-styles';
    style.innerHTML = `
        @keyframes iceShatter {
            0% { opacity: 1; transform: scale(1); filter: brightness(1.5); }
            20% { opacity: 1; transform: scale(1.02); filter: brightness(2); }
            100% { opacity: 0; transform: scale(1.05) translateY(15px) rotateX(10deg); clip-path: polygon(0 0, 10% 20%, 25% 5%, 40% 30%, 60% 10%, 75% 40%, 100% 0, 100% 100%, 85% 70%, 70% 90%, 50% 60%, 35% 100%, 15% 80%, 0 100%); }
        }
        @keyframes toxicPulse {
            0% { filter: brightness(1); }
            50% { filter: brightness(1.3) contrast(1.2); }
            100% { filter: brightness(1); }
        }
        @keyframes hasteSlide { from { background-position: 0 0; } to { background-position: 14px 0; } }

        /* CHOQUE: raiozinhos que "pulam" de lugar (steps) e piscam em cima da barra azulada */
        @keyframes shockCrackle {
            0%   { background-position: 0px 0px, 9px 2px;   opacity: 1; }
            25%  { background-position: 13px 0px, 21px 2px; opacity: .45; }
            50%  { background-position: 5px 0px, 3px 2px;   opacity: 1; }
            75%  { background-position: 17px 0px, 14px 2px; opacity: .55; }
            100% { background-position: 0px 0px, 9px 2px;   opacity: 1; }
        }
        @keyframes shockCrackleLock {
            0%   { background-position: 0px 0px, 9px 1px, 4px 3px;   opacity: 1; }
            25%  { background-position: 11px 0px, 2px 1px, 15px 3px; opacity: .6; }
            50%  { background-position: 6px 0px, 16px 1px, 9px 3px;  opacity: 1; }
            75%  { background-position: 15px 0px, 7px 1px, 1px 3px;  opacity: .7; }
            100% { background-position: 0px 0px, 9px 1px, 4px 3px;   opacity: 1; }
        }
        .fx-shock-bar {
            position: absolute; inset: 0; z-index: 3; pointer-events: none;
            background-image: ${BOLT}, ${BOLT};
            background-size: 22px 100%, 31px 75%;
            background-repeat: repeat-x, repeat-x;
            animation: shockCrackle .36s steps(1, end) infinite; animation-delay: var(--ph, 0s);
        }
        .fx-shock-bar.locked {
            background-image: ${BOLT}, ${BOLT}, ${BOLT};
            background-size: 17px 100%, 23px 85%, 29px 65%;
            background-repeat: repeat-x, repeat-x, repeat-x;
            box-shadow: inset 0 0 8px rgba(120,200,255,.9);
            animation: shockCrackleLock .18s steps(1, end) infinite; animation-delay: var(--ph, 0s);
        }

        .toxic-bar {
            background: linear-gradient(90deg, #27ae60, #2ecc71) !important;
            animation: toxicPulse 2s infinite ease-in-out;
            animation-delay: var(--ph, 0s);
            box-shadow: inset 0 0 10px rgba(0,0,0,0.5);
        }
        .fx-haste { position: relative; overflow: hidden; }
        .fx-haste::after {
            content: ''; position: absolute; inset: 0;
            background: repeating-linear-gradient(90deg, rgba(255,255,255,.55) 0 7px, transparent 7px 14px);
            background-size: 14px 100%;
            animation: hasteSlide .35s linear infinite; animation-delay: var(--ph, 0s);
        }
    `;
    document.head.appendChild(style);
}

export function log(msg, cls) {
    let c = cls === 'l-dmg' ? '#ff7675' : cls === 'l-heal' ? '#55efc4' : cls === 'l-buff' ? '#f6b93b' : '#aaa';
    // ADICIONADO: 'ts' grava o milissegundo exato da ação para guiar as animações!
    state.logs.unshift({ t: new Date().toLocaleTimeString().slice(0,5), m: msg, c: c, ts: Date.now() });
    if(state.logs.length > 20) state.logs.pop();
}

const dropEls = new Map();

export function renderBoxes() {
    let arena = document.getElementById('screen-arena');
    let container = document.getElementById('box-container');
    
    if (!document.getElementById('box-animation-style')) {
        let style = document.createElement('style');
        style.id = 'box-animation-style';
        style.innerHTML = `@keyframes boxMove { 0%, 100% { transform: translate(-50%, -50%) translate(0, 0) rotate(0deg); } 25% { transform: translate(-50%, -50%) translate(20px, -30px) rotate(-10deg); } 50% { transform: translate(-50%, -50%) translate(-25px, 15px) rotate(10deg); } 75% { transform: translate(-50%, -50%) translate(15px, 20px) rotate(-5deg); } }`;
        document.head.appendChild(style);
    }
    if (!container) {
        container = document.createElement('div'); container.id = 'box-container';
        container.style.cssText = 'position:absolute; top:0; left:0; width:100%; height:100%; pointer-events:none; z-index: 9999; overflow:hidden;';
        arena.appendChild(container);
        dropEls.clear();
    }

    let myKey = ctx.myRole === 'host' ? 'p1' : 'p2';
    let seen = new Set();

    (state.boxes || []).forEach(box => {
        seen.add(box.id);
        if (dropEls.has(box.id)) return;

        let isMine = box.owner === myKey;
        let isBattery = box.kind === 'battery';
        let glow = isBattery ? '#00d2d3' : 'gold';
        let boxEl = document.createElement('div');
        boxEl.innerHTML = isBattery ? '🔋' : '🎁';
        boxEl.style.cssText = `position: absolute; left: ${box.x}%; top: ${box.y}%; font-size: ${isBattery ? '3rem' : '3.5rem'}; cursor: ${isMine ? 'pointer' : 'default'}; pointer-events: ${isMine ? 'auto' : 'none'}; opacity: ${isMine ? '1' : '0.2'}; animation: boxMove 2s infinite ease-in-out; filter: drop-shadow(0px 0px 10px ${isMine ? glow : 'transparent'});`;
        if (isMine) boxEl.onpointerdown = (e) => { e.preventDefault(); window.clickBox(box.id); };
        container.appendChild(boxEl);
        dropEls.set(box.id, boxEl);
    });

    for (let [id, el] of dropEls) {
        if (!seen.has(id)) { el.remove(); dropEls.delete(id); }
    }
}

export function renderCard(elId, key, playerState) {
    let el = document.getElementById(elId); let activeChar = playerState.team[playerState.activeIdx];
    if(!activeChar) return;
    let isMyTeam = (key === (ctx.myRole === 'host' ? 'p1' : 'p2'));

    let rosterHtml = playerState.team.map((c, i) => {
        let cl = `team-icon ${i === playerState.activeIdx ? 'active' : ''} ${c.hp <= 0 ? 'dead' : ''}`;
        let clickAttr = isMyTeam && i !== playerState.activeIdx && c.hp > 0 ? `onmousedown="switchChar('${key}', ${i})" ontouchstart="switchChar('${key}', ${i})"` : "";
        let extraStyle = isMyTeam && i !== playerState.activeIdx && c.hp > 0 && playerState.switchCooldown > 0 ? "filter: brightness(0.4); cursor: wait;" : "cursor: pointer;";
        return `<img src="${c.image || 'https://via.placeholder.com/45'}" class="${cl}" style="${extraStyle}" ${clickAttr} title="${c.name}">`;
    }).join('');

    let allTypesToDisplay = [activeChar.role];
    if (activeChar.types) allTypesToDisplay.push(...activeChar.types);
    
    let tags = allTypesToDisplay.map(t => `<span style="background:#333; padding:2px 6px; border-radius:4px; font-size:0.7rem; color:#ccc; margin-right:4px;">${t.toUpperCase()}</span>`).join('');

    // Ajuste de ATK dos auxiliares (ex.: Chifre do Rei Demônio), calculado ao vivo a partir do state
    const foeState = state[key === 'p1' ? 'p2' : 'p1'];
    const atkAuxDelta = auxAtkDelta(playerState, foeState);
    
    let buffTags = "";
    ['atk', 'crit', 'eva'].forEach(st => {
        let val = (playerState.buffs[st] || 0) + (st === 'atk' ? atkAuxDelta : 0);
        if(val !== 0) buffTags += `<span style="color:${val > 0 ? (st==='atk'?'#f6b93b':st==='crit'?'#f1c40f':'#a55eea') : '#ff5e57'}; font-weight:bold; font-size:0.7rem; margin-left:4px;">${st==='atk'?'⚔️':st==='crit'?'🎯':'💨'}${val>0?'+':''}${val}</span>`;
    });

    if(playerState.status.stunned) buffTags += `<span style="color:#b2bec3; font-weight:bold; font-size:0.7rem; margin-left:4px;">⛔STUN</span>`;
    if(playerState.status.cursed) buffTags += `<span style="color:#a29bfe; font-weight:bold; font-size:0.7rem; margin-left:4px;">☠️CURSE</span>`;
    if(playerState.status.vulnerable) buffTags += `<span style="color:#ff7675; font-weight:bold; font-size:0.7rem; margin-left:4px;">💔VULN</span>`;
    if(playerState.status.weak > 0) buffTags += `<span style="color:#fab1a0; font-weight:bold; font-size:0.7rem; margin-left:4px;">📉WEAK</span>`;
    if(activeChar.isToxic) buffTags += `<span style="color:#2ecc71; font-weight:bold; font-size:0.7rem; margin-left:4px;">🦠TOXIC</span>`;
    const st = playerState.status;
    if (st.guard) buffTags += tagSpan('#74b9ff', '🛡️GUARD');
    if (st.shield) buffTags += tagSpan('#55efc4', '🔰SHIELD');
    if (st.haste) buffTags += tagSpan('#f1c40f', '⚡HASTE');
    if (st.shock) buffTags += tagSpan('#f9ca24', '🔌SHOCK');
    let isMyTurn = key === (ctx.myRole === 'host' ? 'p1' : 'p2');
    
    const ch = playerState.status.channel;

    let skills = activeChar.skills.map((s, i) => {
        const isChan = !!s.channel;
        const chThis = !!ch && ch.idx === i;

        // Pode clicar: vivo, sem stun, com energia e sem outra skill roxa carregando
        const rdy = activeChar.hp > 0 && !playerState.status.stunned && !ch && playerState.energy >= s.cost;

        let effIcon = s.effects && s.effects.length > 0 ? `<div style="position:absolute; top:2px; right:2px; font-size:0.6rem;">${s.effects[0].status ? '📜' : s.effects[0].target === 'self' ? '🆙' : '💀'}</div>` : "";

        let chargeText = "";
        if (s.chargeRequired) {
            let currentCharges = playerState.status.charges || 0;
            let circlesHtml = "";
            for (let c = 0; c < s.chargeRequired; c++) {
                let isFilled = c < currentCharges;
                let bgCor = isFilled ? '#f39c12' : 'transparent';
                circlesHtml += `<div style="width:8px; height:8px; border-radius:50%; border:1px solid #f39c12; background-color:${bgCor}; margin: 0 2px; transition: background-color 0.3s;"></div>`;
            }
            chargeText = `<div style="display:flex; justify-content:center; align-items:center; margin-top:4px;">${circlesHtml}</div>`;
        }

        let chanHtml = '';
        if (chThis) {
            const prog = Math.max(0, Math.min(100, ((playerState.energy - ch.from) / Math.max(0.01, ch.target - ch.from)) * 100));
            chanHtml = `<div style="height:4px; background:#111; border-radius:2px; margin-top:4px; overflow:hidden; pointer-events:none;"><div style="height:100%; width:${prog}%; background:#a55eea;"></div></div><div style="font-size:0.55rem; color:#c9a0ff; pointer-events:none;">CARREGANDO...</div>`;
        } else if (isChan) {
            chanHtml = `<div style="font-size:0.55rem; color:#a55eea; pointer-events:none;">🟣 AUTO-DISPARO</div>`;
        }

        const border = isChan ? (chThis ? '#e0b3ff' : (rdy ? '#a55eea' : '#5b3a8a'))
                              : (rdy ? '#00d2d3' : '#333');
        const bg = isChan ? ((rdy || chThis) ? 'rgba(165,94,234,0.15)' : '#2d3436')
                          : (rdy ? 'rgba(0, 210, 211, 0.1)' : '#2d3436');
        const color = isChan ? ((rdy || chThis) ? '#d2a8ff' : '#636e72')
                             : (rdy ? '#00d2d3' : '#636e72');

        return `<div ${isMyTurn ? `onmousedown="clickSkill('${key}', ${i})" ontouchstart="clickSkill('${key}', ${i})"` : ""} style="background:${bg}; border:${isChan ? 2 : 1}px solid ${border}; color:${color}; border-radius:6px; padding:5px; min-height:60px; text-align:center; ${isMyTurn ? 'cursor:pointer;' : 'cursor:not-allowed; opacity:0.7;'} display:flex; flex-direction:column; justify-content:center; position:relative;">
            <div style="font-size:0.65rem; font-weight:bold; pointer-events:none;">${s.name}</div>
            <div style="font-size:0.6rem; pointer-events:none;">${s.cost} E.</div>
            ${chargeText}
            ${chanHtml}
            ${effIcon}
        </div>`;
    }).join('');

    // ===== BONECO INVOCADO =====
    const sm = playerState.summon;
    const summonHtml = sm
        ? `<div style="margin-bottom:6px; padding:4px 8px; border-radius:6px; background:rgba(108,92,231,0.15); border:1px dashed #a29bfe; font-size:0.7rem; color:#d6d1ff;">${sm.icon} <b>${sm.name}</b> — ${sm.mode === 'assist' ? 'ataca junto' : 'revida ao ser atacado'} · ${Math.ceil(sm.timeLeft / 1000)}s${sm.attacksLeft != null ? ` · ${sm.attacksLeft} atq` : ''}</div>`
        : '';
    // ===== BARRA DE ENERGIA =====
    const shocked = !!st.shock;            // choque ativo (dura alguns segundos)
    const locked = st.shockLock > 0;       // barra travada neste instante (pulso do choque)

    const eFill = shocked ? (locked ? 'linear-gradient(90deg, #2d6bff, #9ddcff)' : 'linear-gradient(90deg, #0a58ff, #4aa8ff)')
                : st.stunned ? '#636e72'
                : st.cursed ? 'linear-gradient(90deg, #6c5ce7, #a29bfe)'
                : st.haste ? 'linear-gradient(90deg, #f39c12, #f1c40f)'
                : 'linear-gradient(90deg, #00cec9, #00d2d3)';
    const eFx = (!shocked && st.haste) ? 'fx-haste' : '';
    const barBg = shocked ? '#071533' : '#111';
    const barBorder = shocked ? '#4aa8ff' : '#333';
    const barGlow = shocked ? `box-shadow:0 0 ${locked ? 10 : 5}px rgba(74,168,255,${locked ? 1 : .7});` : '';

    const shockFx = shocked ? `<div class="fx-shock-bar ${locked ? 'locked' : ''}" style="${ph(locked ? 180 : 360)}"></div>` : '';
    const chZone = ch
        ? `<div style="position:absolute; top:0; bottom:0; left:${ch.from}%; width:${Math.max(0, ch.target - ch.from)}%; background:rgba(165,94,234,.28); z-index:1;"></div>` : '';
    const chMark = ch
        ? `<div style="position:absolute; top:0; bottom:0; width:3px; left:${ch.target}%; background:#a55eea; box-shadow:0 0 6px #a55eea; z-index:4;"></div>` : '';
    const lockLbl = locked
        ? `<div style="position:absolute; inset:0; display:flex; align-items:center; justify-content:center; font-size:0.65rem; font-weight:900; color:#fff; text-shadow:0 0 4px #0a58ff, 1px 1px 2px #000; z-index:6; pointer-events:none;">⚡ TRAVADA</div>` : '';

    // ===== AUXILIAR =====
    let auxHtml = "";
    const aux = playerState.aux;
    if (aux) {
        const pct = Math.max(0, Math.min(100, aux.charge));
        const ready = !aux.active && pct >= 100;
        const canUse = ready && isMyTurn;
        const fill = aux.active ? 'linear-gradient(90deg, #e67e22, #f1c40f)'
                   : ready ? 'linear-gradient(90deg, #27ae60, #55efc4)'
                   : 'linear-gradient(90deg, #6c5ce7, #a29bfe)';
        const border = aux.active ? '#f1c40f' : ready ? '#55efc4' : '#333';
        const label = aux.active ? `ATIVO ${Math.ceil(pct)}%`
                    : ready ? (isMyTurn ? 'TOQUE PARA USAR' : 'PRONTO')
                    : `${Math.floor(pct)}%`;
        auxHtml = `
        <div ${canUse ? `onmousedown="useAux('${key}')" ontouchstart="useAux('${key}')"` : ''} title="${aux.desc || ''}" style="margin-top:6px; display:flex; align-items:center; gap:8px; padding:5px 8px; border-radius:6px; background:rgba(0,0,0,0.3); border:1px solid ${border}; ${canUse ? 'cursor:pointer;' : ''}">
            <div style="font-size:1.3rem; pointer-events:none;">${aux.icon || '🔧'}</div>
            <div style="flex:1; pointer-events:none;">
                <div style="display:flex; justify-content:space-between; font-size:0.65rem; font-weight:bold; color:#ddd;"><span>${aux.name}</span><span>${label}</span></div>
                <div style="height:8px; background:#111; border-radius:3px; overflow:hidden; margin-top:3px; border:1px solid #333;">
                    <div style="height:100%; width:${pct}%; background:${fill};"></div>
                </div>
            </div>
        </div>`;
    }

    // ADICIONADO: Lógica de Estilhaço de Gelo na Energia
    // Procura se esse personagem foi congelado nos últimos 800ms
    let latestFreeze = state.logs.find(l => l.ts && (Date.now() - l.ts < 800) && l.m.includes('Congelamento') && l.m.includes(activeChar.name));
    let shatterHtml = "";
    if (latestFreeze) {
        let elapsed = (Date.now() - latestFreeze.ts) / 1000;
        // O delay negativo (-X s) garante que se a UI for redesenhada, a animação continua de onde parou sem piscar/reiniciar!
        shatterHtml = `<div style="position:absolute; top:0; left:0; width:100%; height:100%; background: linear-gradient(90deg, #74b9ff, #00d2d3); animation: iceShatter 0.8s ease-out forwards; animation-delay: -${elapsed}s; z-index:5; pointer-events:none;"></div>`;
    }

    el.innerHTML = `
        <div class="team-roster">${rosterHtml}</div>
        <div style="display:flex; justify-content:space-between; margin-bottom:5px;">
            <div><div style="font-size:1.1rem; font-weight:bold; color:white;">${activeChar.name}</div><div style="margin-top:2px;">${tags}${buffTags}</div></div>
            <div style="text-align:right;"><div style="font-size:1.1rem; font-weight:bold; color:#ff7675;">${Math.ceil(activeChar.hp)}</div><small style="color:#777">/${activeChar.maxHp}</small></div>
        </div>
        <div style="display:flex; gap:10px; font-size:0.8rem; background:rgba(0,0,0,0.3); padding:5px; border-radius:4px; margin-bottom:5px; color:#aaa;">
            <div>⚔️ <span style="color:white; font-weight:bold;">${activeChar.atk + (playerState.buffs.atk||0) + atkAuxDelta}</span></div>
            <div>🎯 <span style="color:white; font-weight:bold;">${activeChar.crit + (playerState.buffs.crit||0)}</span></div>
            <div>💨 <span style="color:white; font-weight:bold;">${activeChar.eva + (playerState.buffs.eva||0)}</span></div>
        </div>
        <div style="height:16px; background:#111; border-radius:3px; margin-bottom:6px; border:1px solid #333; overflow:hidden;">
            <div class="${activeChar.isToxic ? 'toxic-bar' : ''}" style="height:100%; width:${(activeChar.hp/activeChar.maxHp)*100}%; background:linear-gradient(90deg, #c0392b, #e74c3c); transition:width 0.2s; ${ph(2000)}"></div>
        </div>
        <div style="height:16px; background:${barBg}; border-radius:3px; margin-bottom:6px; border:1px solid ${barBorder}; ${barGlow} overflow:hidden; position:relative;">
            ${[20,40,60,80].map(p => `<div style="position:absolute; top:0; bottom:0; width:1px; background:rgba(255,255,255,0.3); left:${p}%; z-index:2;"></div>`).join('')}
            ${chZone}
            <div class="${eFx}" style="height:100%; width:${playerState.energy}%; background:${eFill}; transition:width 0.2s; ${ph(350)}"></div>
            ${shockFx}${chMark}${lockLbl}${shatterHtml}
        </div>
        <div style="display:grid; grid-template-columns:repeat(3, 1fr); gap:5px;">${skills}</div>
        ${auxHtml}
    `;
}

export function render() {
    if(!state.running) return;
    setupFXStyles(); 
    renderCard('card-p1', 'p1', state.p1);
    renderCard('card-p2', 'p2', state.p2);
    renderBoxes();
    document.getElementById('log-area').innerHTML = state.logs.map(l => `<div style="border-bottom:1px solid #222; padding:2px 0; color:${l.c}">[${l.t}] ${l.m}</div>`).join('');
}

export function showGameOver(winnerKey) {
    let isWinner = (ctx.myRole === 'host' ? 'p1' : 'p2') === winnerKey;
    let overlay = document.createElement('div');
    overlay.style.cssText = `position: absolute; top:0; left:0; width:100%; height:100%; background: rgba(0,0,0,0.85); z-index: 10000; display:flex; flex-direction:column; justify-content:center; align-items:center; text-align:center;`;
    overlay.innerHTML = `<h1 style="color:${isWinner ? '#f1c40f' : '#e74c3c'}; font-size: 3rem; margin-bottom: 20px; text-shadow: 2px 2px 10px black;">${isWinner ? '🏆 VOCÊ VENCEU!' : '💀 VOCÊ PERDEU!'}</h1><button onclick="location.reload()" style="padding: 15px 30px; font-size: 1.2rem; background: #333; color: white; border: 2px solid ${isWinner ? '#f1c40f' : '#e74c3c'}; border-radius: 10px; cursor: pointer;">Voltar ao Menu</button>`;
    document.getElementById('screen-arena').appendChild(overlay);
}