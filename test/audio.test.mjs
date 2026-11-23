// node test/audio.test.mjs — módulo de áudio: seguro em Node, temas e mapeamento de eventos.
import assert from 'node:assert/strict';
import { Battle } from '../js/engine/battle.js';
import audio, {
    initAudio, attachBattleAudio, onBattleEvent, onBattleEnd, playCue,
    playHit, playHeal, playFaint, setTheme, getTheme, setVolume, getVolume,
    toggleMute, isMuted, stopMusic
} from '../js/audio/audio.js';

const sk = (name, cost = 20) => ({ name, cost, type: 'dmg', mult: 0.2, hits: 1, critBonus: 0, critMult: 1, effects: [] });
const fighter = (name, types = []) => ({ id: name, name, rarity: 'normal', level: 1, role: 'Neutro', types,
    hp: 200, maxHp: 200, atk: 10, crit: 0, eva: 0, skills: [sk('Golpe')] });
const mk = () => new Battle([fighter('A', ['Fogo'])], [fighter('B')], { seed: 1 });

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok -', name); };

t('importa e funciona como no-op sem Web Audio', () => {
    assert.equal(typeof audio.init, 'function');
    assert.equal(typeof audio.attachBattleAudio, 'function');
    initAudio();
    setVolume(0.35);
    assert.equal(getVolume(), 0.35);
    toggleMute();
    assert.equal(isMuted(), true);
    toggleMute();
    assert.equal(isMuted(), false);
    setTheme('azaroth');
    assert.equal(getTheme(), 'azaroth');
    setTheme('battle');
});

t('eventos estruturados do host não quebram', () => {
    const b = mk();
    attachBattleAudio(b, { bg: 'world-azaroth', mode: 'ia' });
    assert.equal(getTheme(), 'azaroth');
    b.player('a').energy = 100;
    b.useSkill('a', 0);
    b.tick(100);
    const events = [
        ['damage', { amount: 12, crit: false }], ['damage', { amount: 30, crit: true }],
        ['flamesStart', {}], ['status', { kind: 'flames' }], ['status', { kind: 'shield' }],
        ['status', { kind: 'shock' }], ['freeze', {}], ['dodge', {}], ['graze', {}],
        ['skill', { skill: 'Chamas', types: ['Fogo'] }], ['skill', { skill: 'Gelo', types: ['Gelo'] }],
        ['skill', { skill: 'Vento', types: ['Vento'], aoe: true }], ['cast', {}], ['charging', {}],
        ['heal', { amount: 10 }], ['summon', { types: ['Trevas'] }], ['dispel', { count: 1 }],
        ['cleanse', { count: 1 }], ['blocked', {}], ['protector', {}], ['protectorInverse', {}],
        ['reaper', {}], ['down', {}], ['controle', {}], ['toxic', {}], ['transform', {}],
        ['wardBreak', {}], ['intangible', {}], ['revive', {}], ['immortal', {}],
        ['auxOn', {}], ['battery', {}],
        ['mech', { title: '🌀 RUPTURA INTERDIMENSIONAL' }],
        ['mech', { title: '💥 CABEÇADA TITÂNICA' }],
        ['mech', { title: '🔆 BARRAS DE LUZ' }]
    ];
    for (const [type, data] of events) onBattleEvent({ type, ...data });
    stopMusic();
});

t('cues e deltas do convidado não quebram', () => {
    const cues = [
        { kind: 'banner', text: 'Chama da Vida', sub: '🌪️ GOLPE EM ÁREA' },
        { kind: 'banner', text: 'Canalizar', sub: '🟣 CANALIZANDO...' },
        { kind: 'banner', text: '🌀 RUPTURA' },
        { kind: 'banner', text: 'CABEÇADA TITÂNICA' },
        { kind: 'tag', text: '🔥 CHAMAS' },
        { kind: 'tag', text: '❄️ ENERGIA CONGELADA' },
        { kind: 'tag', text: '💨 ESQUIVOU!' },
        { kind: 'tag', text: '🛡️ BLOQUEOU!' },
        { kind: 'tag', text: '☠️ CORROMPIDO' },
        { kind: 'tag', text: '👻 INTANGÍVEL DISSIPADO' },
        { kind: 'tag', text: '👻 INTANGÍVEL' },
        { kind: 'tag', text: '💥 BARRA QUEBRADA (2)' },
        { kind: 'tag', text: '💥 CRÍTICO!' }
    ];
    for (const c of cues) playCue(c);
    playHit({ crit: false, mag: 0.8 });
    playHit({ crit: true, mag: 0.4 });
    playHeal();
    playFaint();
    onBattleEnd('a');
    onBattleEnd('b');                 // dedup: não toca duas vezes
});

t('tema é escolhido pelo fundo ou pelo modo', () => {
    const b = mk();
    const cases = [
        [{ bg: 'world-midgard', mode: 'ia' }, 'midgard'],
        [{ bg: 'area-silversword-castelo', mode: 'ia' }, 'silversword'],
        [{ bg: 'world-sabath', mode: 'ia' }, 'sabath'],
        [{ bg: 'world-condor', mode: 'ia' }, 'condor'],
        [{ bg: 'world-tellus', mode: 'ia' }, 'tellus'],
        [{ mode: 'bosshunt' }, 'boss'],
        [{ mode: 'coliseu' }, 'arena'],
        [{ mode: 'pvp' }, 'pvp'],
        [{ mode: 'ia' }, 'battle']
    ];
    for (const [opts, expected] of cases) {
        attachBattleAudio(b, opts);
        assert.equal(getTheme(), expected, JSON.stringify(opts));
    }
});

console.log(`\n${n} testes de áudio OK`);
