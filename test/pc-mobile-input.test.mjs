// node test/pc-mobile-input.test.mjs
// A interface de batalha precisa tratar mouse (PC) e toque (mobile) pelo mesmo
// evento sem disparar duas vezes, e só desligar animações de :hover em toque de verdade
// (hover: none + pointer: coarse) — notebook com touchscreen continua com hover de mouse.
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const t = (name, fn) => { fn(); console.log('ok -', name); };

t('habilidades e HUD usam pointerdown único (sem mousedown + touchstart duplicados)', () => {
    const skills = read('js/ui/ui-skills.js');
    const hud = read('js/ui/ui-hud.js');
    assert.match(skills, /onpointerdown=/);
    assert.doesNotMatch(skills, /ontouchstart=|onmousedown=/);
    assert.match(hud, /onpointerdown="switchChar/);
    assert.doesNotMatch(hud, /ontouchstart="switchChar|onmousedown="switchChar/);
    // teclado aciona a mesma porta das habilidades
    const kb = read('js/ui/ui-keyboard.js');
    assert.match(kb, /new Event\('pointerdown'/);
    assert.doesNotMatch(kb, /new MouseEvent\('mousedown'/);
});

t('media queries de hover exigem ponteiro grosso além de hover: none', () => {
    for (const p of ['pages/batalha.html', 'pages/colecao.html', 'pages/conta.html', 'pages/historia.html', 'pages/loja.html', 'CSS/meta.css', 'CSS/eventos.css']) {
        const src = read(p);
        assert.match(src, /@media \(hover: none\) and \(pointer: coarse\)/, `${p} deveria exigir pointer:coarse`);
        assert.doesNotMatch(src, /@media \(hover: none\)\s*\{/, `${p} ainda usa hover:none sozinho`);
    }
    const battle = read('CSS/battle-ux.css');
    assert.match(battle, /@media \(hover: none\) and \(pointer: coarse\)\s*\{[^}]*#screen-connect button:hover/s,
        'tela de batalha não deve animar hover no toque');
});

t('slot da invocação tem estilo próprio no HUD da batalha', () => {
    const css = read('CSS/battle-ux.css');
    assert.match(css, /\.team-slot\.invoke-slot/);
    assert.match(css, /\.invoke-icon/);
    const hud = read('js/ui/ui-hud.js');
    assert.match(hud, /function invocationSlotHtml/);
    assert.match(hud, /class="team-slot invoke-slot"/);
    assert.match(hud, /class="hp-mini invoke-hp"/);
});

console.log('pc-mobile-input: tudo ok');
