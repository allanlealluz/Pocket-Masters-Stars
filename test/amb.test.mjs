// node test/amb.test.mjs — chances de captura na emboscada com personagem
import assert from 'node:assert/strict';

globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.sessionStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };

const mod = await import('../js/modes/events.js');
const { ambCaptureChance } = mod;

const t = (name, fn) => { fn(); console.log('ok -', name); };

t('captura na emboscada: normal = 45%', () => assert.equal(ambCaptureChance({ rarity: 'normal' }), 0.45));
t('captura na emboscada: raro = 25%', () => assert.equal(ambCaptureChance({ rarity: 'rare' }), 0.25));
t('captura na emboscada: épico = 10%', () => assert.equal(ambCaptureChance({ rarity: 'epic' }), 0.10));
t('captura na emboscada: lendário = 10%', () => assert.equal(ambCaptureChance({ rarity: 'legendary' }), 0.10));

console.log('\nEmboscada com personagem: chances ok');
