// node test/mundos.test.mjs
// Página dos 12 mundos/planetas da Incursão, aviso de colisão na página principal e
// integração com o topbar. Usa datas fixas (a 1ª edição é 10–24/01/2027).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
    INCURSION_EVENT_ID, getIncursionPreview, worldsWithCollision
} from '../js/data/incursion-preview.js';
import { homeIncursionHtml, fmtHomeRange } from '../js/pages/home-incursion.js';

const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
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

t('página principal traz o card da Incursão e link para os mundos', () => {
    const html = read('index.html');
    assert.match(html, /id="home-incursion"/);
    assert.match(html, /js\/pages\/home-incursion\.js/);
    assert.match(html, /js\/ui\/ui-gamepad\.js/);
    assert.match(html, /pages\/mundos\.html/);
    const css = read('CSS/index.css');
    assert.match(css, /\.home-incursion\s*\{/);
    assert.match(css, /\.hi-card/);
    assert.match(css, /\.hi-planets/);
    // index.html não carrega meta.css: o card usa cores literais, não variáveis --surface etc.
    const start = css.indexOf('.home-incursion');
    assert.ok(start > 0, 'estilos do card na home');
    assert.doesNotMatch(css.slice(start), /var\(--(surface|border|cyan|text|dim)\)/, 'home não depende de variáveis do meta.css');
});

t('topbar ganha aba de Mundos', () => {
    const js = read('js/ui/meta-ui.js');
    assert.match(js, /href="pages\/mundos\.html"/);
    assert.match(js, /active === 'mundos'/);
    assert.match(js, /🪐/);
});

t('homeIncursionHtml mostra os 3 planetas e links da edição', () => {
    assert.equal(fmtHomeRange(new Date(2027, 0, 10).getTime(), new Date(2027, 0, 24).getTime()), '10/01 a 24/01/2027');
    assert.equal(fmtHomeRange(new Date(2026, 11, 28).getTime(), new Date(2027, 0, 5).getTime()), '28/12/2026 a 05/01/2027');

    const preview = getIncursionPreview(BEFORE);
    const html = homeIncursionHtml(preview);
    assert.match(html, /Incursão/);
    assert.match(html, /Próxima colisão/);
    assert.match(html, /10\/01 a 24\/01\/2027/);
    for (const name of ['Nívargar Congelado', 'Forja de Azaroth', 'Neon do Condor']) {
        assert.ok(html.includes(name), `planeta ${name} no card`);
    }
    assert.match(html, /href="pages\/mundos\.html"/);
    assert.match(html, /href="pages\/eventos\.html\?evento=incursao&amp;edicao=inc1"/);
    assert.match(html, /planeta=inc1_gelo/);
    assert.match(html, /Midgard/);

    const activeHtml = homeIncursionHtml(getIncursionPreview(ACTIVE));
    assert.match(activeHtml, /Colisão em andamento/);
    assert.match(activeHtml, /is-active/);

    // aceita Date direto
    assert.match(homeIncursionHtml(BEFORE), /Nívargar Congelado/);
});

t('homeIncursionHtml trata ausência de edição e escapa HTML', () => {
    const empty = homeIncursionHtml(getIncursionPreview(AFTER));
    assert.match(empty, /Sem edição agendada/);
    assert.match(empty, /Nenhum planeta/);
    assert.match(empty, /pages\/mundos\.html/);

    const evil = {
        hasSchedule: true, active: false, start: 0, end: 0,
        editionKey: 'inc1', editionId: 'inc1',
        edition: { name: '<img src=x>' },
        planets: [{
            id: 'x" onmouseover="alert(1)', name: '<script>alert(1)</script>', icon: '<b>',
            color: 'red" onclick="x', worldInfo: { name: '<i>M</i>', icon: '&' }
        }]
    };
    const out = homeIncursionHtml(evil);
    assert.doesNotMatch(out, /<script>/);
    assert.doesNotMatch(out, /<img src=x>/);
    assert.doesNotMatch(out, /onmouseover="/);
    assert.doesNotMatch(out, /onclick="/);
    assert.match(out, /&lt;script&gt;/);
    assert.match(out, /&lt;img src=x&gt;/);
});
