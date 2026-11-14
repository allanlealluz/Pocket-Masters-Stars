// node test/view-state.test.mjs — o snapshot passa pela rede (JSON) e vira o state que a UI espera.
import assert from 'node:assert/strict';
import { Battle } from '../js/engine/battle.js';
import { toLegacyState } from '../js/game/view-state.js';
const S = (name, cost, type, mult, hits, effects = [], extra = {}) => ({ name, cost, type, mult, hits, critBonus: 0, critMult: 1, effects, ...extra });
const F = (name, skills) => ({ name, role: 'X', types: ['Y'], hp: 50, maxHp: 50, atk: 10, crit: 0, eva: 0, image: '', skills });
const A = [F('A', [S('sum', 10, 'buff', 0, 0, [{ type: 'summon', mode: 'assist', name: 'Bob', icon: '🪆', duration: 9 }]), S('roxa', 30, 'dmg', 1, 1, [], { channel: true })])];
const B = [F('B', [S('stun', 10, 'debuff', 0, 0, [{ type: 'stun', duration: 3 }, { type: 'shock', duration: 6 }])])];
const b = new Battle(A, B, { auxA: { id: 'x', name: 'X', duration: 5, chargeTime: 10, passive: { atkBonus: 2 } } });
b.player('a').energy = b.player('b').energy = 100;
b.useSkill('a', 0); b.useSkill('b', 0); b.useSkill('a', 1);          // A está atordoado: não conjura
b.player('a').mods = b.player('a').mods.filter(m => m.key !== 'stun'); b.useSkill('a', 1);
const st = toLegacyState(JSON.parse(JSON.stringify(b.snapshot())), { a: { team: A }, b: { team: B } });
assert.equal(st.running, true);
assert.equal(st.p1.summon.name, 'Bob');
assert.ok(st.p1.status.channel && st.p1.status.channel.prog >= 0, 'canalização chegou na UI');
assert.ok(st.p1.status.shock, 'choque aparece');
assert.equal(st.p1.team[0].maxHp, 50);
assert.ok(Array.isArray(st.logs) && st.logs.length > 0);
console.log('view-state ok:', Object.keys(st.p1.status).join(','));
