// node test/mundos.test.mjs
// Página dos 12 mundos/planetas da Incursão, acesso pelo evento Incursão e
// integração com o topbar. Usa datas fixas (a 1ª edição é 10–24/01/2027).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
    INCURSION_EVENT_ID, getIncursionPreview, worldsWithCollision
} from '../js/data/incursion-preview.js';

const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const exists = (p) => fs.existsSync(new URL('../' + p, import.meta.url));
const t = (name, fn) => { fn(); console.log('ok -', name); };

const BEFORE = new Date(2026, 11, 31, 12, 0, 0); // 31/12/2026 (prévia)
const ACTIVE = new Date(2027, 0, 15, 12, 0, 0); // 15/01/2027 (janela ativa)
const AFTER = new Date(2027, 1, 1, 12, 0, 0);    // 01/02/2027 (passou a janela fixa)

t('prévia da Incursão resolve a 1ª edição e os 3 mundos que vão colidir', () => {
    assert.equal(INCURSION_EVENT_ID, 'incursao');
    for (const date of [BEFORE, ACTIVE]) {
        const info = getIncursionPreview(date);
        assert.ok(info, 'prévia encontrada');
        assert.equal(info.hasSchedule, true);
        assert.equal(info.editionKey, 'inc1');
        assert.equal(info.editionId, 'inc1');
        assert.equal(info.active, date === ACTIVE, `active em ${date.toISOString()}`);
        assert.deepEqual(info.planets.map(p => p.id), ['inc1_gelo', 'inc1_forja', 'inc1_neon']);
        assert.deepEqual(info.planets.map(p => p.world), ['midgard', 'azaroth', 'condor']);
        assert.deepEqual(info.collidingWorldIds.sort(), ['azaroth', 'condor', 'midgard']);
        assert.equal(info.planets[0].worldInfo.name, 'Midgard');
    }
});

t('worldsWithCollision lista os 12 mundos e marca só os 3 em colisão', () => {
    for (const date of [BEFORE, ACTIVE]) {
        const { info, worlds } = worldsWithCollision(date);
        assert.equal(info.hasSchedule, true);
        assert.equal(worlds.length, 12);
        assert.equal(worlds.filter(w => !w.alternate).length, 6, '6 mundos da história');
        assert.equal(worlds.filter(w => w.alternate).length, 6, '6 alternativos');
        const colliding = worlds.filter(w => w.colliding);
        assert.deepEqual(colliding.map(w => w.id).sort(), ['azaroth', 'condor', 'midgard']);
        for (const w of colliding) {
            assert.ok(w.collidingPlanets.length >= 1, `${w.id} deve apontar o planeta da edição`);
        }
        assert.equal(worlds.find(w => w.id === 'midgard').collidingPlanets[0].id, 'inc1_gelo');
        assert.equal(worlds.find(w => w.id === 'midgard_alt').colliding, false, 'alternativo não é o mundo da edição');
        assert.equal(worlds.find(w => w.id === 'condor').collidingPlanets[0].id, 'inc1_neon');
    }
});

t('depois de 24/01/2027 não há colisão agendada', () => {
    const info = getIncursionPreview(AFTER);
    assert.equal(info.hasSchedule, false);
    assert.equal(info.active, false);
    assert.equal(info.planets.length, 0);
    assert.equal(info.collidingWorldIds.length, 0);
    const { worlds } = worldsWithCollision(AFTER);
    assert.equal(worlds.length, 12);
    assert.equal(worlds.filter(w => w.colliding).length, 0);
});

t('página dos mundos carrega CSS/JS, base e módulo de controle', () => {
    const html = read('pages/mundos.html');
    assert.match(html, /<base href="\.\.\/">/);
    assert.match(html, /CSS\/meta\.css/);
    assert.match(html, /CSS\/mundos\.css/);
    assert.match(html, /js\/pages\/mundos\.js/);
    assert.match(html, /js\/ui\/ui-gamepad\.js/);
    assert.match(html, /id="colisao"/);
    assert.match(html, /id="grid-historia"/);
    assert.match(html, /id="grid-alternativos"/);
    const css = read('CSS/mundos.css');
    assert.match(css, /\.world-card\.is-colliding/);
    assert.match(css, /\.collapse-ribbon/);
    const js = read('js/pages/mundos.js');
    assert.match(js, /worldsWithCollision/);
    assert.match(js, /renderWorldsHtml/);
    assert.match(js, /topbar\('mundos'\)/);
});

t('tela inicial não mostra Incursão nem planetas', () => {
    const html = read('index.html');
    assert.doesNotMatch(html, /home-incursion/i, 'sem card da Incursão na home');
    assert.doesNotMatch(html, /pages\/mundos\.html/, 'sem link/atalho de planetas na home');
    assert.doesNotMatch(html, /pages\/eventos\.html\?evento=incursao/, 'sem link de Incursão na home');
    assert.doesNotMatch(html, /Mundos e Planetas/i);
    assert.match(html, /js\/ui\/ui-gamepad\.js/);
    assert.equal(exists('js/pages/home-incursion.js'), false, 'módulo do card da home removido');
    const css = read('CSS/index.css');
    assert.doesNotMatch(css, /\.home-incursion|\.hi-card|\.hi-planets/);
});

t('topbar tem aba de Mundos (visível também no evento Incursão)', () => {
    const js = read('js/ui/meta-ui.js');
    assert.match(js, /href="pages\/mundos\.html"/);
    assert.match(js, /active === 'mundos'/);
    assert.match(js, /🪐/);
    assert.match(read('pages/eventos.html'), /topbar\('eventos'\)/);
});

t('evento Incursão linka para a página dos 12 mundos', () => {
    const html = read('pages/eventos.html');
    assert.match(html, /class="inc-worlds-bar"/);
    assert.match(html, /<a class="ghost" href="pages\/mundos\.html">🌌 Ver os 12 mundos e planetas<\/a>/);
    const css = read('CSS/eventos.css');
    assert.match(css, /\.inc-worlds-bar/);
});
