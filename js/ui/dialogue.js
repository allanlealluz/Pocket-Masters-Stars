/**
 * Sistema de diálogo estilo visual novel (reutilizável).
 * Uso:
 *   await playDialogue([{ name:'Miro', side:'right', image:'img/...png', text:'...' }], { bg:'img/...' });
 * Mostra retratos nas laterais e legenda embaixo. Clique/Enter/Espaço avança.
 */
const SEEN_KEY = 'pocket_dialogue_seen';
const STYLE_ID = 'vn-dialogue-style';

// O estilo vai junto com o módulo: qualquer modo que importe playDialogue ganha a cena
// sem precisar lembrar de um <link> no HTML (mesmo padrão do wild-style.js).
export function dialogueStyle() {
    if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
    const st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = `
.vn-overlay{position:fixed;inset:0;z-index:12000;background:rgba(0,0,0,.72);display:flex;align-items:center;justify-content:center;padding:16px}
.vn-scene{position:relative;width:min(1100px,100%);min-height:min(720px,92vh);border-radius:18px;overflow:hidden;border:1px solid rgba(255,255,255,.12);box-shadow:0 20px 70px rgba(0,0,0,.55);background:radial-gradient(ellipse at top,#2a3550 0%,#101522 60%,#090b12 100%) center/cover no-repeat;display:flex;flex-direction:column;justify-content:flex-end}
.vn-skip{position:absolute;top:14px;right:14px;z-index:3;background:rgba(0,0,0,.45);color:#fff;border:1px solid rgba(255,255,255,.2);border-radius:999px;padding:8px 14px;font:inherit;cursor:pointer}
.vn-skip:hover{background:rgba(255,255,255,.12)}
.vn-stage{flex:1;display:flex;align-items:flex-end;justify-content:space-between;gap:12px;padding:24px 24px 0;min-height:340px}
.vn-actor{flex:0 1 38%;max-width:420px;display:flex;flex-direction:column;align-items:center;transition:transform .25s ease,filter .25s ease,opacity .25s ease;opacity:.95}
.vn-actor img{width:100%;max-height:58vh;object-fit:contain;object-position:bottom center;filter:drop-shadow(0 10px 24px rgba(0,0,0,.55));user-select:none;-webkit-user-drag:none}
.vn-actor.left{align-items:flex-start}
.vn-actor.right{align-items:flex-end}
.vn-actor.dim{filter:brightness(.55) saturate(.7);transform:translateY(10px) scale(.97);opacity:.72}
.vn-actor.active{filter:brightness(1);transform:translateY(0) scale(1);opacity:1}
.vn-nameplate{margin-top:8px;padding:6px 14px;border-radius:999px;background:rgba(0,0,0,.55);color:#ffe08a;font-weight:800;font-size:.9rem;border:1px solid rgba(255,224,138,.25);max-width:100%}
.vn-box{margin:0 18px 18px;background:linear-gradient(180deg,rgba(14,18,30,.94),rgba(8,10,18,.96));border:1px solid rgba(255,255,255,.14);border-radius:16px;padding:18px 20px 16px;box-shadow:0 10px 30px rgba(0,0,0,.35);cursor:pointer;outline:none}
.vn-box:focus-visible{box-shadow:0 0 0 3px rgba(255,224,138,.35),0 10px 30px rgba(0,0,0,.35)}
.vn-speaker{color:#ffe08a;font-weight:900;font-size:1.05rem;margin-bottom:8px;min-height:1.2em;text-transform:uppercase;letter-spacing:.04em}
.vn-text{color:#f3f4f8;font-size:1.08rem;line-height:1.6;min-height:3.2em;white-space:pre-wrap}
.vn-hint{margin-top:10px;color:rgba(255,255,255,.45);font-size:.78rem;text-align:right}
@media (max-width:700px){
  .vn-scene{min-height:86vh}
  .vn-stage{padding:14px 8px 0;min-height:40vh}
  .vn-actor{max-width:48%}
  .vn-actor img{max-height:44vh}
  .vn-box{margin:0 10px 10px;padding:14px 14px 12px}
  .vn-text{font-size:.98rem}
}`;
    document.head.appendChild(st);
}

function seenSet() {
    try { return new Set(JSON.parse(localStorage.getItem(SEEN_KEY) || '[]')); }
    catch { return new Set(); }
}
export function hasSeenDialogue(key) {
    return !!key && seenSet().has(key);
}
export function markDialogueSeen(key) {
    if (!key) return;
    const s = seenSet(); s.add(key);
    try { localStorage.setItem(SEEN_KEY, JSON.stringify([...s])); } catch {}
}
export function resetDialogueSeen(key) {
    if (!key) return;
    const s = seenSet(); s.delete(key);
    try { localStorage.setItem(SEEN_KEY, JSON.stringify([...s])); } catch {}
}

function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
}

export function playDialogue(lines, { bg = '', seenKey = '', force = false } = {}) {
    const list = Array.isArray(lines) ? lines.filter(l => l && l.text) : [];
    if (!list.length) return Promise.resolve();
    if (seenKey && !force && hasSeenDialogue(seenKey)) return Promise.resolve();
    dialogueStyle();

    return new Promise((resolve) => {
        let i = 0;
        const root = document.createElement('div');
        root.className = 'vn-overlay';
        root.innerHTML = `
            <div class="vn-scene" ${bg ? `style="background-image:linear-gradient(rgba(5,8,20,.35),rgba(5,8,20,.72)),url('${esc(bg)}')"` : ''}>
                <button class="vn-skip" type="button">Pular</button>
                <div class="vn-stage">
                    <div class="vn-actor left" data-side="left"><img alt=""><div class="vn-nameplate"></div></div>
                    <div class="vn-actor right" data-side="right"><img alt=""><div class="vn-nameplate"></div></div>
                </div>
                <div class="vn-box" role="button" tabindex="0" aria-label="Avançar diálogo">
                    <div class="vn-speaker"></div>
                    <div class="vn-text"></div>
                    <div class="vn-hint">Clique ou pressione Enter ▸</div>
                </div>
            </div>`;

        const left = root.querySelector('.vn-actor.left');
        const right = root.querySelector('.vn-actor.right');
        const leftImg = left.querySelector('img');
        const rightImg = right.querySelector('img');
        const leftName = left.querySelector('.vn-nameplate');
        const rightName = right.querySelector('.vn-nameplate');
        const speaker = root.querySelector('.vn-speaker');
        const text = root.querySelector('.vn-text');
        const box = root.querySelector('.vn-box');
        const skip = root.querySelector('.vn-skip');

        function setActor(el, img, nameEl, line, active) {
            const src = line?.image || '';
            const name = line?.name || '';
            if (src) { img.src = src; img.style.display = ''; nameEl.textContent = name; nameEl.style.display = name ? '' : 'none'; }
            else { img.removeAttribute('src'); img.style.display = 'none'; nameEl.textContent = ''; nameEl.style.display = 'none'; }
            el.classList.toggle('active', !!active);
            el.classList.toggle('dim', !active && !!src);
            el.style.visibility = src ? 'visible' : 'hidden';
        }

        function render() {
            const line = list[i];
            const side = line.side === 'left' ? 'left' : 'right';
            const other = side === 'left' ? 'right' : 'left';
            // keep last known image/name per side
            const last = { left: null, right: null };
            for (let k = 0; k <= i; k++) { const s = list[k].side === 'left' ? 'left' : 'right'; last[s] = list[k]; }
            setActor(left, leftImg, leftName, last.left, side === 'left');
            setActor(right, rightImg, rightName, last.right, side === 'right');
            speaker.textContent = line.name || '';
            text.textContent = line.text || '';
        }

        function close() {
            root.remove();
            document.removeEventListener('keydown', onKey);
            if (seenKey) markDialogueSeen(seenKey);
            resolve();
        }
        function next() {
            i += 1;
            if (i >= list.length) close(); else render();
        }
        function onKey(e) {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); next(); }
            if (e.key === 'Escape') { e.preventDefault(); close(); }
        }

        box.addEventListener('click', next);
        skip.addEventListener('click', (e) => { e.stopPropagation(); close(); });
        document.addEventListener('keydown', onKey);
        document.body.appendChild(root);
        render();
        box.focus();
    });
}
