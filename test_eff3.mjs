import { Battle } from './js/engine/battle.js';
import { applyProgress } from './js/core/progression.js';

// Create two simple characters
const charA = {
  id: 'charA', name: 'Alpha', role: 'Heroi', types: ['Fogo'], rarity: 'Comum',
  hp: 100, atk: 10, crit: 5, eva: 5,
  skills: [
    { name: 'Skill1', cost: 40, mult: 0.3, type: 'dmg', effects: [{ type: 'efficiency', target: 'self', value: 25, duration: 6 }] }
  ]
};

const charB = {
  id: 'charB', name: 'Beta', role: 'Magico', types: ['Agua'], rarity: 'Comum',
  hp: 100, atk: 10, crit: 5, eva: 5,
  skills: [
    { name: 'Skill1', cost: 30, mult: 0.3, type: 'dmg', effects: [] }
  ]
};

const entryA = { r: 'Comum', lv: 1, xp: 0, spent: { vida: 0, atq: 0, esq: 0, crit: 0 } };
const entryB = { r: 'Comum', lv: 1, xp: 0, spent: { vida: 0, atq: 0, esq: 0, crit: 0 } };

const fighterA = applyProgress(charA, entryA);
const fighterB = applyProgress(charB, entryB);

console.log('Fighter A skill cost:', fighterA.skills[0].cost);
console.log('Fighter A skill effects:', JSON.stringify(fighterA.skills[0].effects));

const battle = new Battle([fighterA], [fighterB], { seed: 42 });

// Give player A enough energy
battle.player('a').energy = 100;

// Check initial mods
console.log('Initial mods A:', battle.player('a').mods.length);
console.log('Initial cost mult A:', battle.player('a').mult('cost'));

// Use skill 0 (which has efficiency effect)
const result = battle.useSkill('a', 0);
console.log('useSkill result:', result);
console.log('Mods after skill A:', battle.player('a').mods.length);
console.log('Cost mult after skill A:', battle.player('a').mult('cost'));

// Check if efficiency mod exists
const effMod = battle.player('a').mods.find(m => m.key === 'efficiency');
console.log('Efficiency mod found:', !!effMod);
if (effMod) {
  console.log('Efficiency mod mult:', JSON.stringify(effMod.mult));
  console.log('Efficiency mod owner:', effMod.owner);
  console.log('Efficiency mod team:', effMod.team);
  console.log('Efficiency mod left:', effMod.left);
}

// Now check cost of next skill
const ownCost = Math.max(1, Math.round((Number(fighterA.skills[0].cost) || 0) * battle.player('a').mult('cost')));
console.log('Next skill cost (with efficiency):', ownCost);
console.log('Original skill cost:', fighterA.skills[0].cost);
console.log('Expected with 25% reduction:', Math.max(1, Math.round(fighterA.skills[0].cost * 0.75)));