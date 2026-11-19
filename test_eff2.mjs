import { applyProgress } from './js/core/progression.js';
import { AWAKENING } from './js/core/awaken.js';

// Create a character with a skill
const char = {
  id: 'test_char',
  name: 'Test',
  role: 'Heroi',
  types: ['Fogo'],
  rarity: 'Comum',
  hp: 100,
  atk: 10,
  crit: 5,
  eva: 5,
  skills: [
    { name: 'Skill1', cost: 40, mult: 0.3, type: 'dmg', effects: [] }
  ]
};

// Create an entry with the efficiency awakening
const entry = {
  r: 'Comum',
  lv: 1,
  xp: 0,
  spent: { vida: 0, atq: 0, esq: 0, crit: 0 },
  awake: { '0': 'universal_eficiencia' }
};

// Apply progress (which calls applyAwake)
const fighter = applyProgress(char, entry);

console.log('Skill cost after applyAwake:', fighter.skills[0].cost);
console.log('Expected: 30 (40 * 0.75 = 30)');
console.log('Awakening ID:', fighter.skills[0].awake);

// Also test efficiency team effect
const entry2 = {
  r: 'Comum',
  lv: 1,
  xp: 0,
  spent: { vida: 0, atq: 0, esq: 0, crit: 0 },
  awake: { '0': 'universal_eficiencia_team' }
};

const fighter2 = applyProgress(char, entry2);
console.log('\nSkill effects after efficiency_team:', JSON.stringify(fighter2.skills[0].effects));
console.log('Expected: includes efficiency effect type');