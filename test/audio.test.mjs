// node test/audio.test.mjs — módulo de áudio: seguro em Node, temas, trilhas e mapeamento de eventos.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Battle } from '../js/engine/battle.js';
import audio, {
    initAudio, unlock, attachBattleAudio, onBattleEvent, onBattleEnd, playCue,
    playHit, playHeal, playFaint, setTheme, getTheme, setVolume, getVolume,
    toggleMute, isMuted, stopMusic, TRACKS, trackFor, setTrack, getTrack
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
        ['status', { kind: 'shock' }], ['freeze', {}], ['energyDrain', { amount: 10 }], ['dodge', {}], ['graze', {}],
        ['skill', { skill: 'Chamas', types: ['Fogo'] }], ['skill', { skill: 'Gelo', types: ['Gelo'] }],
        ['skill', { skill: 'Vento', types: ['Vento'], aoe: true }], ['cast', {}], ['charging', {}],
        ['heal', { amount: 10 }], ['heal', { amount: 2, source: 'regeneração' }],
        ['summon', { types: ['Trevas'] }], ['dispel', { count: 1 }],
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

t('trilhas em arquivo existem e são mapeadas por modo, chefe e tema', () => {
    const files = new Set();
    for (const [id, rel] of Object.entries(TRACKS)) {
        const p = new URL('../' + rel, import.meta.url);
        assert.ok(fs.existsSync(p), `${id} sem arquivo: ${rel}`);
        const buf = fs.readFileSync(p);
        assert.ok(buf.length > 100000, `${id} pequeno demais`);
        const h = buf.subarray(0, 3).toString('hex');
        assert.ok(h === '494433' || buf[0] === 0xff, `${id} não parece MP3`);
        files.add(rel);
    }
    assert.equal(files.size, Object.keys(TRACKS).length);

    const bossTracks = ['boss_cthulhu', 'boss_ganesha', 'boss_mefyst', 'boss_rei_demonio', 'boss_mandragora', 'boss_aleph']
        .map(id => trackFor({ mode: 'bosshunt', boss: id }));
    assert.deepEqual(new Set(bossTracks), new Set(['boss-multi', 'boss-dark-fight', 'boss-to-the-death']));
    assert.equal(trackFor({ mode: 'bosshunt', boss: { id: 'boss_rei_demonio' } }), 'boss-to-the-death');
    // chefe da História/Abismo/Dominação (mesmo sem modo bosshunt) também usa as trilhas de chefe
    assert.equal(trackFor({ mode: 'ia', bg: 'world-sabath', boss: { id: 'boss_cthulhu' } }), 'boss-dark-fight');

    const battleTracks = [
        trackFor({ mode: 'ia', bg: 'world-azaroth' }),
        trackFor({ mode: 'ia', bg: 'area-silversword-castelo' }),
        trackFor({ mode: 'ia', bg: 'world-midgard' }),
        trackFor({ mode: 'ia', bg: 'world-sabath' })
    ];
    assert.deepEqual(new Set(battleTracks), new Set(['battle-heroic-orchestra', 'battle-apalon', 'battle-epic', 'battle-heroic']));
    assert.equal(trackFor({ mode: 'coliseu' }), 'battle-apalon');
    assert.equal(trackFor({ mode: 'pvp' }), 'battle-heroic');
    assert.equal(trackFor({ mode: 'ia', bg: 'world-tellus' }), 'battle-epic');
    assert.equal(trackFor({ track: 'menu-pixel-art' }), 'menu-pixel-art');
    assert.equal(trackFor({ track: 'menu-8bit-warriors' }), 'menu-8bit-warriors');
    assert.equal(TRACKS['victory-pixel'], 'audio/music/victory-pixel.mp3');
});

t('batalha, menus e vitória atualizam a trilha escolhida', () => {
    attachBattleAudio({ on: () => {} }, { mode: 'bosshunt', boss: 'boss_cthulhu' });
    assert.equal(getTrack(), 'boss-dark-fight');
    attachBattleAudio({ on: () => {} }, { mode: 'coliseu' });
    assert.equal(getTrack(), 'battle-apalon');
    setTrack('menu-8bit-warriors');
    assert.equal(getTrack(), 'menu-8bit-warriors');
    stopMusic();
    setTrack('menu-pixel-art');
    assert.equal(getTrack(), 'menu-pixel-art');
    attachBattleAudio({ on: () => {} }, { mode: 'ia', bg: 'world-midgard' });
    assert.equal(getTrack(), 'battle-epic');
    onBattleEnd('a');
    assert.equal(getTrack(), 'victory-pixel');
    stopMusic();
});

const ta = async (name, fn) => { await fn(); n++; console.log('ok -', name); };

// Stub compartilhado pelos testes assíncronos: o áudio guarda o ctx entre eles.
const ramps = [], starts = [], waveshapers = [];
class Param {
    constructor(label) { this.label = label; }
    setValueAtTime() {}
    exponentialRampToValueAtTime(v) { if (this.label === 'osc') ramps.push(v); }
    setTargetAtTime() {}
}
const node = (extra = {}) => Object.assign({ connect() {} }, extra);
class FakeAudioContext {
    constructor() { this._start = Date.now(); this.state = 'running'; this.destination = node(); }
    get currentTime() { return (Date.now() - this._start) / 1000; }
    resume() { this.state = 'running'; return Promise.resolve(); }
    createGain() { return node({ gain: new Param('gain') }); }
    createOscillator() { return node({ frequency: new Param('osc'), start() { starts.push('osc'); }, stop() {} }); }
    createBufferSource() { return node({ buffer: null, start() {}, stop() {} }); }
    createBiquadFilter() { return node({ type: 'lowpass', frequency: new Param('filter'), Q: new Param('q') }); }
    createWaveShaper() { waveshapers.push('ws'); return node({ curve: null, oversample: 'none' }); }
    createDynamicsCompressor() { return node({ threshold: new Param('threshold'), knee: new Param('knee'),
        ratio: new Param('ratio'), attack: new Param('attack'), release: new Param('release') }); }
    createBuffer(_ch, len) { return { getChannelData: () => new Float32Array(len) }; }
}

const prevWindow = globalThis.window;
globalThis.window = { AudioContext: FakeAudioContext };

await ta('temas agendam groove e golpes continuam pesados', async () => {
    try {
        attachBattleAudio({ on: () => {} }, {});
        unlock();
        for (const name of ['battle', 'azaroth', 'silversword', 'midgard', 'sabath', 'condor', 'tellus', 'boss', 'arena', 'pvp']) {
            setTheme(name);
            assert.equal(getTheme(), name);
            const before = starts.length;
            await new Promise((r) => setTimeout(r, 220));  // lookahead de 120ms: deixa o agendador avançar
            assert.ok(starts.length > before, `${name} não agendou notas`);
        }
        stopMusic();

        ramps.length = 0;
        playHit({ mag: 0.9 });
        assert.ok(ramps.some((f) => f <= 40), 'golpe pesado precisa de sub-grave');
        ramps.length = 0;
        playHit({ crit: true, mag: 0.4 });
        assert.ok(ramps.some((f) => f <= 40), 'crítico precisa de sub-grave');
        assert.ok(!ramps.some((f) => f >= 800), 'crítico não pode subir como power-up');
    } finally {
        stopMusic();
    }
});

await ta('cura passiva é discreta e Boss Hunt ronca com a voz do chefe', async () => {
    const prevPerf = globalThis.performance;
    let fakeNow = 100000;                       // controla os MIN_GAP sem esperar de verdade
    globalThis.performance = { now: () => fakeNow };
    try {
        unlock();
        stopMusic();

        fakeNow += 5000; starts.length = 0;
        playHeal(2);
        assert.equal(starts.length, 2, 'cura pequena toca só um fio discreto');

        fakeNow += 5000; starts.length = 0;
        playHeal(25);
        assert.equal(starts.length, 4, 'cura grande toca o acorde completo');

        fakeNow += 5000; starts.length = 0;
        onBattleEvent({ type: 'heal', amount: 2, source: 'regeneração' });
        assert.equal(starts.length, 2, 'regen/dreno usam o som discreto');

        fakeNow += 5000; waveshapers.length = 0;
        attachBattleAudio({ on: () => {} }, { mode: 'bosshunt', boss: 'boss_cthulhu' });
        assert.ok(waveshapers.length > 0, 'Boss Hunt ronca com a voz do chefe ao entrar na luta');

        fakeNow += 5000; waveshapers.length = 0;
        onBattleEvent({ type: 'mech', title: '🌑 NOVA FASE' });
        assert.ok(waveshapers.length > 0, 'mudança de fase do chefe dá um grunido curto');
    } finally {
        stopMusic();
        attachBattleAudio({ on: () => {} }, { mode: 'ia' });  // limpa bossVoice para os próximos testes
        globalThis.performance = prevPerf;
    }
});

await ta('Cegueira, debuffs e eventos antes mudos tocam no host e no convidado', async () => {
    const prevPerf = globalThis.performance;
    let fakeNow = 200000;
    globalThis.performance = { now: () => fakeNow };
    try {
        attachBattleAudio({ on: () => {} }, { mode: 'ia' });
        unlock();
        stopMusic();
        const shouldPlay = (label, fn) => {
            fakeNow += 5000;
            starts.length = 0;
            fn();
            assert.ok(starts.length > 0, `${label} deveria tocar`);
        };
        shouldPlay('status blind no host', () => onBattleEvent({ type: 'status', kind: 'blind' }));
        shouldPlay('cue CEGUEIRA no convidado', () => playCue({ kind: 'tag', text: '🙈 CEGUEIRA' }));
        shouldPlay('debuff genérico no host', () => onBattleEvent({ type: 'status', kind: 'stun' }));
        shouldPlay('debuff no convidado', () => playCue({ kind: 'tag', text: '⛔ ATORDOADO' }));
        shouldPlay('caixa no host', () => onBattleEvent({ type: 'boxOpen', good: true }));
        shouldPlay('choque no host', () => onBattleEvent({ type: 'shockStart' }));
        shouldPlay('energia roubada no convidado', () => playCue({ kind: 'tag', text: '🌀 ENERGIA ROUBADA -5' }));
    } finally {
        stopMusic();
        globalThis.performance = prevPerf;
    }
});

await ta('com HTMLAudioElement a trilha toca e respeita volume/mute', async () => {
    const instances = [];
    class FakeAudio {
        constructor() {
            this.dataset = {};
            this.src = '';
            this.paused = true;
            this.volume = 1;
            this.muted = false;
            this.loop = false;
            this.preload = '';
            this.currentTime = 0;
            this.readyState = 4;
            this._listeners = {};
            this.plays = 0;
            this.loads = 0;
            instances.push(this);
        }
        addEventListener(type, fn) { (this._listeners[type] ||= []).push(fn); }
        emit(type) { for (const fn of this._listeners[type] || []) fn(); }
        play() { this.plays++; this.paused = false; this.emit('playing'); return Promise.resolve(); }
        pause() { this.paused = true; }
        load() { this.loads++; }
    }
    const prevAudio = globalThis.Audio;
    globalThis.Audio = FakeAudio;
    try {
        setVolume(0.8);
        setTrack('menu-pixel-art');
        unlock();
        const el = instances[0];
        assert.ok(el, 'deveria criar um elemento de áudio');
        assert.match(el.src, /audio\/music\/menu-pixel-art\.mp3$/);
        assert.equal(el.loop, true);
        assert.equal(el.plays, 1);
        assert.ok(Math.abs(el.volume - 0.8 * 0.55) < 1e-9);
        assert.equal(el.muted, false);

        attachBattleAudio({ on: () => {} }, { mode: 'bosshunt', boss: 'boss_cthulhu' });
        assert.match(el.src, /audio\/music\/boss-dark-fight\.mp3$/);
        assert.ok(el.plays >= 2);

        toggleMute();
        assert.equal(el.muted, true);
        toggleMute();
        assert.equal(el.muted, false);

        onBattleEnd('a');
        assert.match(el.src, /audio\/music\/victory-pixel\.mp3$/);
        assert.equal(getTrack(), 'victory-pixel');
        stopMusic();
        assert.equal(el.paused, true);
    } finally {
        stopMusic();
        if (prevAudio === undefined) delete globalThis.Audio;
        else globalThis.Audio = prevAudio;
        setVolume(0.7);
    }
});

stopMusic();
if (prevWindow === undefined) delete globalThis.window;
else globalThis.window = prevWindow;

console.log(`\n${n} testes de áudio OK`);
