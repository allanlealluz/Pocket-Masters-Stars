// node test/story-boss-start.test.mjs — regressão: a boss fight da Crônica precisa iniciar
// (o game.js passava uma variável `team` inexistente para bossMatch; o erro só aparecia em runtime).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';

const html = fs.readFileSync(new URL('../pages/luta.html', import.meta.url), 'utf8').replace(/<script[\s\S]*?<\/script>/g, '');
const dom = new JSDOM(html, { url: 'http://localhost/pages/luta.html', pretendToBeVisual: true });
const { window } = dom;
Object.assign(globalThis, {
    window, document: window.document,
    sessionStorage: window.sessionStorage, localStorage: window.localStorage,
    alert: (m) => { throw new Error('alert: ' + m); }
});
window.Element.prototype.animate = () => ({ cancel() {}, set onfinish(f) { setTimeout(f, 0); } });
window.alert = globalThis.alert;

const S = (name) => ({ name, cost: 10, type: 'dmg', mult: 0.5, hits: 1, critBonus: 0, critMult: 1, effects: [] });
const F = (id, name) => ({
    id, name, rarity: 'normal', level: 1, role: 'Heroi', types: ['Fogo'], image: '',
    hp: 40, maxHp: 40, atk: 10, crit: 10, eva: 5, skills: [S('Golpe')]
});
const mine = [F('c1', 'Alfa'), F('c2', 'Beta'), F('c3', 'Gama')];
const aux = { id: 'x', name: 'Reator', icon: '⚡', desc: 'teste', chargeTime: 2, duration: 5, passive: { energyRegenMult: 2 } };
const npcs = JSON.parse(fs.readFileSync(new URL('../json/npcs.json', import.meta.url), 'utf8'));

sessionStorage.setItem('myPocketTeam', JSON.stringify(mine));
sessionStorage.setItem('myPocketAux', JSON.stringify(aux));
sessionStorage.setItem('pocketStageNow', JSON.stringify({
    worldId: 'azaroth', n: 20, chapter: 2, bossId: 'true_behemoth', bossName: 'Behemoth'
}));

globalThis.fetch = async (u) => {
    const url = String(u);
    const list = /aux/.test(url) ? [aux]
        : /npcs/.test(url) ? npcs
        : /skins/.test(url) ? []
        : /personagens/.test(url) ? mine
        : [];
    return { ok: true, json: async () => list };
};

const game = await import('../js/game/game.js');
await game.startAIMatch();
await new Promise((r) => setTimeout(r, 150));   // o HUD é pintado no 1º tick do loop

const foe = document.getElementById('hud-foe').textContent.replace(/\s+/g, ' ').trim();
assert.match(foe, /Behemoth/i, 'o HUD inimigo deve mostrar o chefe da Crônica');
assert.doesNotMatch(foe, /Inimigo1/, 'a boss fight tem um inimigo só, não o time comum');
assert.match(document.title, /Behemoth/i, 'o título deve ser da boss fight');

// O chefe precisa ter sprite maior que um lutador comum (classe + regra no CSS da arena).
const foeFighter = document.querySelector('#stage .fighter.foe');
assert.ok(foeFighter?.classList.contains('is-boss'), 'o chefe deve receber a classe is-boss');
const arenaCss = fs.readFileSync(new URL('../CSS/arena.css', import.meta.url), 'utf8');
assert.match(arenaCss, /\.fighter\.is-boss \.f-sprite img\s*\{[^}]*scale:/, 'CSS deve ampliar o sprite do chefe');
console.log('story-boss-start ok:', foe.slice(0, 120));
process.exit(0);
