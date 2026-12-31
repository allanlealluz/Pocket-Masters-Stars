// js/abismo-hook.js — fim de onda do Abismo: acumula moedas, oferece o tesouro do 10 e troca de
// adversário SEM recarregar a página (o time do jogador continua na mesma Battle).
import { isAbismo, getNow, getRun, recordAbismoWin, chooseAbismoTreasure, settleAbismoRun } from './abismo-run.js';
import { difficulty, aliveTeamSize } from './abismo.js';
import { getAbismoTeam, advanceAbismoWave } from '../game/game.js';

if (isAbismo()) import('../data/cloud.js').then(m => m.requireLogin()).catch(e => console.warn('[cloud]', e));

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const crystalParts = (obj) => Object.entries(obj || {})
    .filter(([, n]) => Number(n) > 0)
    .map(([el, n]) => ({ el, n: Math.floor(Number(n)) }));
const crystalText = (obj) => crystalParts(obj).map(({ el, n }) => `${n} ${el}`).join(' · ');
const crystalPlus = (obj) => crystalParts(obj).map(({ el, n }) => `+${n} ${el}`).join(' · ');
const RARITIES = { normal: 'comum', rare: 'raro', epic: 'épico', legendary: 'lendário' };
const label = (n) => {
    const d = difficulty(n);
    const kind = d.kind === 'boss' ? '👑 chefe + tesouro' : d.kind === 'elite' ? '💀 inimigo mais forte' : '⚔️ onda normal';
    return `${kind} · inimigos nível ${d.baseLevel}, raridade ${RARITIES[d.rarity]}`;
};

function actions(btn) {
    window.abismoNext = async () => { try { await advanceAbismoWave(); } catch (e) { console.error(e); alert('Não foi possível iniciar a próxima onda: ' + e.message); } };
    window.abismoChoose = (id) => {
        const r = chooseAbismoTreasure(id, getAbismoTeam());
        const overlay = document.getElementById('gameover');
        if (!r || !overlay) return;
        const title = overlay.querySelector('h1');
        overlay.innerHTML = '';
        if (title) overlay.appendChild(title);
        const stats = r.applied ? r.before.map((b, i) => `${esc(b.name)} ${b.value} → ${r.after[i]?.value ?? b.value}`).join(' · ') : '';
        overlay.insertAdjacentHTML('beforeend', `
            <p style="margin:0;color:#55efc4;font-size:1.05rem">${esc(r.icon)} ${esc(r.name)} escolhido!</p>
            <p style="margin:0;color:#c9c9d3;font-size:.9rem">${esc(r.desc || '')}</p>
            ${stats ? `<p style="margin:0;color:#f1c40f;font-size:.95rem">${esc(r.label)}: ${stats}</p>` : ''}
            <p style="margin:0;color:#a29bfe;font-size:.85rem">${r.kind === 'passive' ? 'Reforço já aplicado ao time e mantido na próxima onda.' : 'Efeito aplicado ao time agora.'}</p>
            <div style="display:flex;gap:12px;flex-wrap:wrap;justify-content:center;">
                <button onclick="abismoNext()" style="${btn}">Continuar — onda ${esc(getNow()?.result?.nextLevel || '?')} · inimigos nível ${difficulty(getNow()?.result?.nextLevel || 1).baseLevel}</button>

            </div>`);
    };
    window.abismoExit = (dest) => {
        const run = getRun();
        const crystals = run ? crystalText(run.crystals) : '';
        const xpDust = run ? ` + ${run.xp || 0} XP${run.dust ? ` + ✨${run.dust} poeira` : ''}` : '';
        if (run && (run.coins || crystals || run.xp || run.dust)
            && !confirm(`Sacar a run? Você leva ${run.coins || 0} 🪙${xpDust}${crystals ? ` + ${crystals}` : ''}.`)) return;
        try { settleAbismoRun('saida'); } catch (e) { console.warn(e); }
        location.href = dest || 'pages/abismo.html';
    };
}

function winHtml(r, btn) {
    const head = `<p style="margin:0;color:#ccc">🕳️ Abismo — onda ${r.level} concluída</p>
        <p style="margin:0;color:#f1c40f;font-size:1.15rem">+${r.coins} 🪙 guardados para o fim da run (total: ${r.total} 🪙)</p>`;
    const xpLine = r.xp
        ? `<p style="margin:0;color:#74b9ff;font-size:1.02rem">+${r.xp} XP para cada lutador, guardado (total: ${r.xpTotal} XP)</p>`
        : '';
    const dustLine = r.dust
        ? `<p style="margin:0;color:#a29bfe;font-size:1.05rem">✨ +${r.dust} poeira estelar guardada (total: ${r.dustTotal})</p>`
        : '';
    const gained = crystalPlus(r.crystals);
    const crystalLine = (gained || r.crystalsTotal)
        ? `<p style="margin:0;color:#81ecec;font-size:1rem">💎 ${gained ? `${gained} · ` : ''}${r.crystalsTotal || 0} cristal(is) guardados para o saque</p>`
        : '';
    if (r.options) {
        return `${head}${xpLine}${dustLine}${crystalLine}<p style="margin:0;color:#c9c9d3;font-size:.95rem">🎁 Tesouro do Abismo! Escolha um reforço:</p>
            <div style="display:flex;gap:12px;flex-wrap:wrap;justify-content:center;max-width:760px">
                ${r.options.map(o => `<button onclick="abismoChoose('${esc(o.id)}')" style="${btn};border-color:#a29bfe;max-width:220px;text-align:left">
                    <b style="color:#fff">${esc(o.icon)} ${esc(o.name)}</b><br>
                    <small style="color:#c9c9d3;font-weight:normal">${esc(o.desc)}</small></button>`).join('')}
            </div>
            <p style="margin:0;color:#8b8b99;font-size:.85rem">Só o tesouro pode curar o time ou levantar quem caiu.</p>`;
    }
    return `${head}${xpLine}${dustLine}${crystalLine}<p style="margin:0;color:#55efc4;font-size:.95rem">Próxima: onda ${r.nextLevel} · ${esc(label(r.nextLevel))}</p>
        <div style="display:flex;gap:12px;flex-wrap:wrap;justify-content:center;">
            <button onclick="abismoNext()" style="${btn};border-color:#00d2d3">Continuar</button>

            <button onclick="abismoExit('pages/abismo.html')" style="${btn}">Sacar e sair</button>
        </div>`;
}

function lossHtml(r, btn, names = {}) {
    const crystalLine = r.crystalsTotal
        ? `<p style="margin:0;color:#81ecec;font-size:1rem">💎 ${crystalText(r.crystals)} pagos · ${r.crystalsTotal} cristal(is) no total</p>`
        : '';
    const ups = (r.ups || []).map(u =>
        `<p style="margin:0;color:#55efc4">⬆️ ${esc(names[u.id] || u.id)} subiu para o nível ${u.to}!</p>`).join('');
    return `<p style="margin:0;color:#ff9d9d">Fim de run na onda ${r.level}.</p>
        <p style="margin:0;color:#f1c40f;font-size:1.15rem">${r.coins} 🪙 · ${r.xp || 0} XP · ✨ ${r.dust || 0} poeira pagos · recorde: onda ${r.best}</p>
        ${ups}${crystalLine}
        <div style="display:flex;gap:12px;flex-wrap:wrap;justify-content:center;">
            <button onclick="abismoExit('pages/abismo.html')" style="${btn};border-color:#00d2d3">Sair do Abismo</button>
        </div>`;
}

function handle(overlay) {
    if (overlay.dataset.abismo || !isAbismo()) return;
    const now = getNow();
    if (!now || now.level == null) return;             // ainda não há onda registrada
    const win = /VENCEU/i.test(overlay.textContent);
    const btn = overlay.querySelector('button')?.getAttribute('style') || '';
    const team = getAbismoTeam();
    const names = Object.fromEntries((team || []).map(c => [c.id, c.name]));
    const r = win ? recordAbismoWin({ level: now.level, kind: now.kind, teamSize: aliveTeamSize(team), team })
                  : settleAbismoRun('derrota');
    if (!r) return;
    overlay.dataset.abismo = '1';
    actions(btn);
    const title = overlay.querySelector('h1');
    overlay.innerHTML = '';
    if (title) overlay.appendChild(title);
    overlay.insertAdjacentHTML('beforeend', win ? winHtml(r, btn) : lossHtml(r, btn, names));
}

document.addEventListener('pocket:gameover', () => {
    const overlay = document.getElementById('gameover');
    if (overlay) handle(overlay);
});
