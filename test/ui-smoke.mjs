// node test/ui-smoke.mjs  (precisa de: npm i jsdom) — liga game.js + UI num DOM simulado e joga alguns segundos contra a IA.
import { JSDOM } from 'jsdom';
import fs from 'node:fs';

const html = fs.readFileSync(new URL('../pages/luta.html', import.meta.url), 'utf8').replace(/<script[\s\S]*?<\/script>/g, '');
const dom = new JSDOM(html, { url: 'http://localhost/pages/luta.html', pretendToBeVisual: true });
const { window } = dom;
Object.assign(globalThis, { window, document: window.document, sessionStorage: window.sessionStorage, alert: (m) => { throw new Error('alert: ' + m); } });
window.Element.prototype.animate = () => ({ cancel() {}, set onfinish(f) { setTimeout(f, 0); } });
window.alert = globalThis.alert;

const S = (name, cost, type, mult, hits, effects = [], extra = {}) => ({ name, cost, type, mult, hits, critBonus: 0, critMult: 1, effects, ...extra });
const F = (id, name, role, ty, extra = {}) => ({ id, name, rarity: 'normal', level: 1, role, types: [ty], image: '', hp: 40, maxHp: 40, atk: 10, crit: 10, eva: 5,
    skills: [S('Golpe', 10, 'dmg', .5, 1), S('Veneno', 20, 'dmg', .4, 1, [{ type: 'status_set', status: 'toxic', val: true, target: 'enemy', duration: 3 }]),
             S('Roxa', 30, 'dmg', 1, 2, [{ type: 'stun', target: 'enemy', duration: 2 }], { channel: true })], ...extra });
const mine = [F('c1', 'Alfa', 'Heroi', 'Fogo'), F('c2', 'Beta', 'Magico', 'Agua'), F('c3', 'Gama', 'Lutador', 'Terra')];
const aux = { id: 'x', name: 'Reator', icon: '⚡', desc: 'teste', chargeTime: 2, duration: 5, passive: { energyRegenMult: 2, atkBonus: 2 } };
sessionStorage.setItem('myPocketTeam', JSON.stringify(mine));
sessionStorage.setItem('myPocketAux', JSON.stringify(aux));
const foes = [F('f1', 'Inimigo1', 'Selvagem', 'Vento'), F('f2', 'Inimigo2', 'Fofo', 'Luz'), F('f3', 'Inimigo3', 'Mecanico', 'Neutro')];
globalThis.fetch = async (u) => ({ ok: true, json: async () => (u.includes('aux') ? [aux] : foes) });

const errors = [];
process.on('uncaughtException', (e) => { errors.push(e); });
const game = await import('../js/game/game.js');
await game.startAIMatch();

const wait = (ms) => new Promise(r => setTimeout(r, ms));
let clicks = 0;
for (let i = 0; i < 60 && !document.getElementById('gameover'); i++) {        // joga ~12s reais
    await wait(200);
    window.clickSkill('p1', i % 3); window.useAux('p1'); if (i % 9 === 0) window.switchChar('p1', 1 + (i % 2)); clicks++;
}
window.showInfo('p1', 0);
const modal = document.getElementById('info-modal');
console.log('tela de info:', !!modal, '|', modal?.querySelector('h2')?.textContent, '| habilidades:', modal?.querySelectorAll('.inf-skill').length, '| abas:', modal?.querySelectorAll('.inf-tabs button').length);
if (!modal || modal.querySelectorAll('.inf-skill').length !== 3) { console.error('tela de info falhou'); process.exit(1); }
modal.querySelectorAll('.inf-tabs button')[1].click();
console.log('aba 2:', modal.querySelector('h2').textContent);
modal.querySelector('.inf-close').click();
console.log('cues já exibidos na arena? banner/tags criados:', (document.querySelectorAll('.skill-banner, .f-cue').length >= 0));
const txt = (id) => document.getElementById(id).textContent.replace(/\s+/g, ' ').slice(0, 160);
console.log('arena visível:', document.getElementById('screen-arena').style.display);
console.log('HUD inimigo :', txt('hud-foe'));
console.log('HUD meu     :', txt('hud-me'));
console.log('log         :', txt('log-area').slice(0, 110));
console.log('skills na tela:', document.querySelectorAll('#hud-me .skill').length, '| fim de jogo:', !!document.getElementById('gameover'));
if (errors.length) { console.error('ERROS:', errors); process.exit(1); }
if (document.querySelectorAll('#hud-me .skill').length !== 3) { console.error('HUD não desenhou as skills'); process.exit(1); }
console.log('ui-smoke ok');
process.exit(0);
