// node test/team-info.test.mjs (precisa jsdom) — a inspeção de uma base rival mostra TODOS os defensores.
import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' });
Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    sessionStorage: dom.window.sessionStorage,
    localStorage: dom.window.localStorage
});

const { showCharInfo, showTeamInfo } = await import('../js/ui/ui-info.js');

const F = (id, name) => ({
    id, name, rarity: 'normal', role: 'Lutador', types: ['Fogo'], image: '', level: 5,
    hp: 40, maxHp: 40, atk: 10, crit: 5, eva: 5,
    skills: [{ name: `${name} Golpe`, cost: 10, type: 'dmg', mult: .5, hits: 1, critBonus: 0, critMult: 1, effects: [] }]
});
const team = [F('a', 'A'), F('b', 'B'), F('c', 'C')];
const modal = () => document.getElementById('info-modal');

test('ficha individual continua mostrando só o escolhido e sem abas', () => {
    showCharInfo(team, 1);
    assert.deepEqual([...modal().querySelectorAll('h2')].map(h => h.textContent), ['B']);
    assert.equal(modal().querySelectorAll('.inf-tabs').length, 0);
    modal().querySelector('.inf-close').click();
    assert.equal(modal(), null);
});

test('ficha de equipe mostra todos lado a lado, com rótulo e habilidades de cada um', () => {
    showTeamInfo(team, { banner: '🏰 Base rival', label: 'Defensor' });
    assert.ok(modal().classList.contains('inf-wide'), 'a janela precisa ser larga');
    assert.equal(modal().querySelectorAll('.inf-team').length, 1);
    assert.deepEqual([...modal().querySelectorAll('.inf-team > .inf-member')].map(x => x.querySelector('h2').textContent),
        ['A', 'B', 'C']);
    assert.deepEqual([...modal().querySelectorAll('.inf-member-label')].map(x => x.textContent),
        ['Defensor 1/3', 'Defensor 2/3', 'Defensor 3/3']);
    assert.equal(modal().querySelectorAll('.inf-skill').length, 3);
    assert.deepEqual([...modal().querySelectorAll('.inf-skill b')].map(x => x.textContent),
        ['A Golpe', 'B Golpe', 'C Golpe']);
    assert.match(modal().querySelector('.inf-banner').textContent, /Base rival/);
    modal().querySelector('.inf-close').click();
});

test('um único lutador na ficha de equipe não ganha rótulo redundante', () => {
    showTeamInfo([team[0]]);
    assert.deepEqual([...modal().querySelectorAll('h2')].map(h => h.textContent), ['A']);
    assert.equal(modal().querySelectorAll('.inf-member-label').length, 0);
    modal().querySelector('.inf-close').click();
});
