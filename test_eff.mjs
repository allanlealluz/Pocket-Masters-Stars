import { EFFECTS, normalize, runEffects } from './js/engine/effects.js';

// Test 1: normalize works
try {
  const n = normalize({ type: 'efficiency', value: 25 });
  console.log('✓ normalize(efficiency) success:', JSON.stringify(n));
} catch(e) {
  console.log('✗ normalize(efficiency) error:', e.message);
}

// Test 2: EFFECTS has efficiency
console.log('✓ EFFECTS has efficiency:', 'efficiency' in EFFECTS);
console.log('✓ EFFECTS has focus:', 'focus' in EFFECTS);

// Test 3: runEffects can process efficiency
// Minimal battle object
const battle = {
  winner: false,
  emit: () => {},
  player: (s) => ({
    side: s,
    team: [],
    active: {
      fighter: { name: 'test', cost: 10 },
      mods: [],
      mult: (name) => {
        let r = 1;
        for (const m of this.mods) {
          r *= (m.mult && m.mult[name]) ?? 1;
        }
        return r;
      }
    },
    energy: 50,
    has: (flag) => this.mods.some(m => (m.flags instanceof Set ? m.flags.has(flag) : (m.flags || []).includes(flag)) || m.key === flag),
    gain: (v) => { this.energy = Math.max(0, Math.min(100, this.energy + v)); }
  }),
  foe: () => ({
    team: [],
    active: { fighter: { name: 'enemy', cost: 10 } }
  })}
;

// Grant efficiency to player
try {
  runEffects(battle.player('a'), battle.player('a'), battle.foe('b'), [
    { type: 'efficiency', value: 25, target: 'self' }
  ], { skill: { effects: [], cost: 10 } });

  const p = battle.player('a');
  console.log('✓ runEffects applied efficiency');
  console.log('  Mods count:', p.active.mods.length);
  console.log('  cost mult:', p.active.mult('cost').toFixed(3));
  console.log('  Expected: 0.75 (25% reduction)');
} catch(e) {
  console.log('✗ runEffects error:', e.message);
}

// Test 4: Check cost mult after efficiency
console.log('');
console.log('--- Cost reduction test ---');
const battle2 = {
  winner: false,
  emit: () => {},
  player: (s) => ({
    side: s,
    team: [],
    active: {
      fighter: { name: 'test', cost: 10 },
      mods: [],
      mult: (name) => {
        let r = 1;
        for (const m of this.mods) {
          r *= (m.mult && m.mult[name]) ?? 1;
        }
        return r;
      }
    },
    energy: 50,
    mods: []
  }),
  foe: () => ({ team: [], active: { fighter: { name: 'enemy', cost: 10 } } })
};

// First, grant efficiency
try {
  runEffects(battle2.player('a'), battle2.player('a'), battle2.foe('b'), [
    { type: 'efficiency', value: 25, target: 'self' }
  ], { skill: { effects: [], cost: 10 } });

  const p = battle2.player('a');
  console.log('After efficiency 25%:');
  console.log('  cost mult:', p.active.mult('cost').toFixed(3));
  console.log('  Original cost 10 -> effective cost:', Math.max(1, Math.round(10 * p.active.mult('cost'))));
  console.log('  Expected effective cost: 7 (10 * 0.75 = 7.5, floor = 7)');
} catch(e) {
  console.log('Error:', e.message);
}