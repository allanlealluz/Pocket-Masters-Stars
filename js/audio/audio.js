// js/audio/audio.js — efeitos sintetizados (Web Audio API) + trilhas reais em MP3.
// As músicas de batalha/chefe/menu/vitória vêm de audio/music/ (Pixabay Content License);
// os temas de THEMES continuam como fallback quando não há HTMLAudioElement ou o arquivo falha.
// O host toca os eventos estruturados do Battle; o convidado toca os mesmos fatos
// reconstruídos dos `cues`/deltas de HP (o snapshot não carrega os eventos brutos).
// Nada aqui mexe em regra, RNG da partida, progressão ou recompensas.
// Em Node (sem window/AudioContext) o módulo é no-op: importar não quebra testes.

const VOL_KEY = 'pocketAudioVolume';
const MUTE_KEY = 'pocketAudioMuted';

let ctx = null;
let master = null, sfxBus = null, musicBus = null, noiseBuf = null, driveCurves = null;
let volume = 0.7, muted = false;
let gestureInstalled = false, controlsInstalled = false, paintControls = null;
let unlocked = false, musicWanted = false, musicTimer = null, step = 0, nextNoteTime = 0, endPlayed = false;
let battleOff = null, bossVoice = null, pendingRoar = false;
let trackId = null, trackEl = null, trackFailed = false, trackWatchdog = null, trackSeq = 0;
const lastAt = {};

// Trilhas em arquivo (Pixabay Content License — uso comercial, sem atribuição).
// Os temas sintetizados de THEMES abaixo continuam existindo como fallback.
export const TRACKS = Object.freeze({
    'boss-multi': 'audio/music/boss-multi.mp3',
    'boss-dark-fight': 'audio/music/boss-dark-fight.mp3',
    'boss-to-the-death': 'audio/music/boss-to-the-death.mp3',
    'battle-heroic-orchestra': 'audio/music/battle-heroic-orchestra.mp3',
    'battle-epic': 'audio/music/battle-epic.mp3',
    'battle-heroic': 'audio/music/battle-heroic.mp3',
    'battle-apalon': 'audio/music/battle-apalon.mp3',
    'menu-pixel-art': 'audio/music/menu-pixel-art.mp3',
    'victory-pixel': 'audio/music/victory-pixel.mp3',
    'menu-8bit-warriors': 'audio/music/menu-8bit-warriors.mp3'
});
const BATTLE_TRACKS = ['battle-heroic-orchestra', 'battle-apalon', 'battle-epic', 'battle-heroic'];
const BOSS_TRACKS = ['boss-multi', 'boss-dark-fight', 'boss-to-the-death'];
const THEME_TRACKS = {
    azaroth: 'battle-heroic-orchestra',
    silversword: 'battle-apalon',
    midgard: 'battle-epic',
    sabath: 'battle-heroic',
    condor: 'battle-heroic-orchestra',
    tellus: 'battle-epic',
    arena: 'battle-apalon',
    pvp: 'battle-heroic',
    battle: 'battle-heroic-orchestra'
};
const BOSS_TRACK_BY_ID = {
    boss_cthulhu: 'boss-dark-fight',
    boss_ganesha: 'boss-multi',
    boss_mefyst: 'boss-dark-fight',
    boss_rei_demonio: 'boss-to-the-death',
    boss_mandragora: 'boss-multi',
    boss_aleph: 'boss-to-the-death'
};
const VICTORY_TRACK = 'victory-pixel';
const TRACK_LEVEL = 0.55;                        // volume relativo da música em relação aos SFX

const MIN_GAP = {
    hit: 45, heavy: 70, crit: 90, fire: 180, wind: 150, ice: 150,
    heal: 600, trickle: 1200, buff: 120, shield: 140, summon: 240, corrupt: 220,
    dispel: 160, channel: 120, phase: 220, reaper: 300, down: 200,
    win: 500, lose: 500, select: 60, roar: 2500,
    blind: 400, debuff: 150, pickup: 150
};

// Cada tema é um compasso de 16 semi-tempos. `tempo` é ms por semi-tempo (quanto menor, mais animado).
// `bass`/`lead`/`chords` são índices da escala; null = silêncio. `kick`/`snare` marcam os passos.
const THEMES = {
    battle: {
        root: 45, scale: [0, 2, 4, 5, 7, 9, 11], tempo: 138, wave: 'square', swing: 0.014, hat: 'even',
        bass:   [0, 0, null, 3, 4, 4, null, 3, 0, 0, null, 4, 3, 3, 2, null],
        lead:   [0, 2, 4, 6, 5, 4, 2, 4, 4, 5, 6, 5, 3, 2, 0, 2],
        chords: [0, null, null, 3, 4, null, null, 5, 0, null, null, 4, 3, null, 2, null],
        kick: [0, 6, 8, 14], snare: [4, 12]
    },
    azaroth: {
        root: 40, scale: [0, 2, 3, 5, 7, 8, 10], tempo: 145, wave: 'sawtooth', swing: 0.012, hat: 'even',
        bass:   [0, 0, 0, null, 3, 3, null, 1, 0, 0, 4, null, 3, 2, 1, 0],
        lead:   [0, 3, 2, 1, 0, 4, 3, 2, 5, 4, 3, 1, 2, 1, 0, null],
        chords: [0, null, 3, null, 4, null, 1, null, 0, null, 5, null, 3, null, 1, null],
        kick: [0, 7, 8, 14], snare: [4, 12]
    },
    silversword: {
        root: 48, scale: [0, 2, 3, 5, 7, 8, 11], tempo: 150, wave: 'square', swing: 0.016, hat: 'even',
        bass:   [0, 0, 4, null, 5, 5, null, 3, 0, 0, 5, null, 4, 3, 2, null],
        lead:   [0, 2, 4, 6, 5, 4, 2, 4, 5, 6, 4, 2, 3, 2, 0, 2],
        chords: [0, null, 3, null, 4, null, 5, null, 0, null, 3, null, 5, null, 2, null],
        kick: [0, 6, 8, 12], snare: [4, 12]
    },
    midgard: {
        root: 43, scale: [0, 2, 3, 5, 7, 8, 10], tempo: 155, wave: 'sawtooth', swing: 0.018, hat: 'even',
        bass:   [0, 0, 3, null, 4, 4, null, 2, 0, 0, 4, null, 3, 2, 1, 0],
        lead:   [0, 3, 5, 4, 2, 5, 4, 3, 0, 2, 4, 6, 5, 3, 2, null],
        chords: [0, null, 3, null, 4, null, 2, null, 0, null, 5, null, 3, null, 1, null],
        kick: [0, 6, 8, 14], snare: [4, 12]
    },
    sabath: {
        root: 41, scale: [0, 1, 3, 5, 7, 8, 10], tempo: 142, wave: 'sawtooth', swing: 0.01, hat: 'even',
        bass:   [0, 0, 1, null, 3, 3, null, 2, 0, 0, 4, null, 3, 2, 1, 0],
        lead:   [0, 1, 3, 2, 0, 4, 3, 1, 5, 4, 3, 1, 2, 1, 0, null],
        chords: [0, null, 1, null, 3, null, 2, null, 0, null, 4, null, 3, null, 1, null],
        kick: [0, 3, 8, 11, 14], snare: [4, 12]
    },
    condor: {
        root: 47, scale: [0, 2, 4, 5, 7, 9, 11], tempo: 160, wave: 'square', swing: 0.012, hat: 'even',
        bass:   [0, 0, 4, null, 5, 5, null, 4, 0, 0, 5, null, 4, 4, 2, null],
        lead:   [0, 4, 6, 4, 2, 5, 4, 2, 0, 2, 4, 6, 5, 4, 2, null],
        chords: [0, null, 4, null, 5, null, 2, null, 0, null, 5, null, 4, null, 2, null],
        kick: [0, 6, 8, 14], snare: [4, 12]
    },
    tellus: {
        root: 50, scale: [0, 2, 4, 7, 9, 11, 12], tempo: 150, wave: 'triangle', swing: 0.016, hat: 'even',
        bass:   [0, 0, 4, null, 2, 2, null, 4, 0, 0, 5, null, 4, 4, 2, null],
        lead:   [0, 2, 4, 6, 5, 4, 2, null, 4, 5, 6, 4, 2, 1, 0, null],
        chords: [0, null, 4, null, 2, null, 5, null, 0, null, 4, null, 5, null, 2, null],
        kick: [0, 8], snare: [4, 12]
    },
    boss: {
        root: 38, scale: [0, 1, 3, 5, 7, 8, 10], tempo: 130, wave: 'sawtooth', swing: 0.008, hat: 'all',
        bass:   [0, 0, 0, 1, 0, 0, 3, null, 0, 0, 4, 1, 3, 2, 1, 0],
        lead:   [0, 1, 0, 3, 2, 1, 0, 4, 3, 2, 1, 0, 5, 4, 2, 1],
        chords: [0, null, 1, null, 0, null, 3, null, 0, null, 4, null, 3, null, 1, null],
        kick: [0, 3, 6, 8, 11, 14], snare: [4, 12]
    },
    arena: {
        root: 45, scale: [0, 2, 4, 5, 7, 9, 11], tempo: 145, wave: 'square', swing: 0.012, hat: 'even',
        bass:   [0, 0, 4, null, 0, 0, 5, null, 0, 0, 4, null, 5, 5, 2, null],
        lead:   [0, 4, 2, 5, 4, 6, 5, 4, 0, 2, 4, 6, 5, 4, 2, null],
        chords: [0, null, 4, null, 0, null, 5, null, 0, null, 4, null, 5, null, 2, null],
        kick: [0, 6, 8, 14], snare: [4, 12]
    },
    pvp: {
        root: 43, scale: [0, 2, 4, 5, 7, 9, 11], tempo: 150, wave: 'square', swing: 0.014, hat: 'even',
        bass:   [0, 0, 5, null, 4, 4, null, 2, 0, 0, 5, null, 4, 4, 2, null],
        lead:   [0, 2, 4, 5, 6, 5, 4, 2, 4, 5, 6, 4, 2, 4, 2, null],
        chords: [0, null, 5, null, 4, null, 2, null, 0, null, 5, null, 4, null, 2, null],
        kick: [0, 6, 8, 14], snare: [4, 12]
    }
};

let themeName = 'battle';
let theme = THEMES.battle;

// ---------- preferências ----------

const clamp01 = (v) => Math.max(0, Math.min(1, Number(v) || 0));

try {
    if (typeof localStorage !== 'undefined') {
        const v = localStorage.getItem(VOL_KEY);
        if (v !== null) volume = clamp01(Number(v) / 100);
        muted = localStorage.getItem(MUTE_KEY) === '1';
    }
} catch {}

function savePrefs() {
    try {
        if (typeof localStorage === 'undefined') return;
        localStorage.setItem(VOL_KEY, String(Math.round(volume * 100)));
        localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
    } catch {}
}

function applyGain() {
    applyTrackPrefs();
    if (!ctx || !master) return;
    master.gain.setTargetAtTime(muted ? 0 : volume, ctx.currentTime, 0.02);
}

function applyTrackPrefs() {
    if (!trackEl) return;
    try {
        trackEl.muted = !!muted;
        trackEl.volume = clamp01(volume * TRACK_LEVEL);
    } catch {}
}

// ---------- núcleo Web Audio ----------

const available = () => typeof window !== 'undefined' && !!(window.AudioContext || window.webkitAudioContext);

function ensure() {
    if (!available()) return null;
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC();
    master = ctx.createGain();
    sfxBus = ctx.createGain();
    musicBus = ctx.createGain();
    sfxBus.gain.value = 0.9;
    musicBus.gain.value = 0.22;                 // música acompanha, não tampa os efeitos
    // Compressor no barramento de efeitos: o transiente dos golpes passa, o conjunto não estoura o volume.
    if (ctx.createDynamicsCompressor) {
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -16;
        comp.knee.value = 12;
        comp.ratio.value = 6;
        comp.attack.value = 0.003;
        comp.release.value = 0.12;
        sfxBus.connect(comp);
        comp.connect(master);
    } else sfxBus.connect(master);
    musicBus.connect(master);
    master.connect(ctx.destination);
    applyGain();
    return ctx;
}

function noise() {
    if (!ctx || noiseBuf) return noiseBuf;
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return noiseBuf;
}

// Curva de saturação em cache: dá "corpo" ao golpe sem depender de arquivos de áudio.
function driveCurve(amount = 12) {
    if (!ctx) return null;
    driveCurves ||= new Map();
    const key = Math.max(1, Math.round(amount));
    if (driveCurves.has(key)) return driveCurves.get(key);
    const n = 1024, curve = new Float32Array(n), k = key;
    for (let i = 0; i < n; i++) {
        const x = (i * 2) / n - 1;
        curve[i] = ((1 + k) * x) / (1 + k * Math.abs(x));
    }
    driveCurves.set(key, curve);
    return curve;
}

function tone({ freq, to = 0, dur = 0.15, wave = 'sine', gain = 0.15, bus = null, when = 0, attack = 0.005, drive = 0, tremolo = 0 }) {
    const c = ensure();
    if (!c) return;
    const t0 = c.currentTime + when;
    const o = c.createOscillator(), g = c.createGain();
    o.type = wave;
    o.frequency.setValueAtTime(Math.max(1, freq), t0);
    if (to) o.frequency.exponentialRampToValueAtTime(Math.max(1, to), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    let tail = g;
    if (drive > 0 && c.createWaveShaper) {
        const ws = c.createWaveShaper();
        ws.curve = driveCurve(drive);
        if ('oversample' in ws) ws.oversample = '2x';
        g.connect(ws);
        tail = ws;
    }
    if (tremolo > 0) {
        const lfo = c.createOscillator(), lg = c.createGain();
        lfo.type = 'sine';
        lfo.frequency.value = 26 + tremolo * 40;
        lg.gain.value = Math.min(0.12, tremolo);
        lfo.connect(lg);
        lg.connect(g.gain);
        lfo.start(t0);
        lfo.stop(t0 + dur + 0.02);
    }
    o.connect(g);
    tail.connect(bus || sfxBus || c.destination);
    o.start(t0);
    o.stop(t0 + dur + 0.02);
}

function hiss({ dur = 0.1, gain = 0.1, type = 'lowpass', freq = 1200, toFreq = 0, Q = 1, bus = null, when = 0 }) {
    const c = ensure();
    if (!c) return;
    const buf = noise();
    if (!buf) return;
    const t0 = c.currentTime + when;
    const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    src.buffer = buf;
    f.type = type;
    f.frequency.setValueAtTime(Math.max(20, freq), t0);
    if (toFreq) f.frequency.exponentialRampToValueAtTime(Math.max(20, toFreq), t0 + dur);
    f.Q.value = Q;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f);
    f.connect(g);
    g.connect(bus || sfxBus || c.destination);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
}

// ---------- receitas ----------

const SFX = {
    // Golpes: transiente curto + sub-grave + corpo saturado. Sem sweep ascendente (isso soa como "power-up").
    hit(mag = 0.5) {
        const g = 0.26 + mag * 0.22;
        tone({ freq: 150, to: 46, dur: 0.19, wave: 'sine', gain: g, attack: 0.001 });
        tone({ freq: 210, to: 62, dur: 0.11, wave: 'triangle', gain: g * 0.42, drive: 8, attack: 0.001 });
        hiss({ dur: 0.055, gain: 0.12 + mag * 0.09, type: 'bandpass', freq: 2200, Q: 0.8 });
        hiss({ dur: 0.14, gain: 0.14 + mag * 0.1, type: 'lowpass', freq: 900, toFreq: 180 });
    },
    heavy(mag = 1) {
        const g = 0.34 + mag * 0.08;
        tone({ freq: 105, to: 30, dur: 0.34, wave: 'sine', gain: g, attack: 0.001 });
        tone({ freq: 165, to: 44, dur: 0.24, wave: 'sawtooth', gain: g * 0.34, drive: 18, tremolo: 0.05, attack: 0.001 });
        tone({ freq: 320, to: 90, dur: 0.09, wave: 'square', gain: g * 0.16, drive: 10, attack: 0.001 });
        hiss({ dur: 0.075, gain: 0.18, type: 'bandpass', freq: 2600, Q: 0.7 });
        hiss({ dur: 0.3, gain: 0.22, type: 'lowpass', freq: 1100, toFreq: 150 });
    },
    crit() {
        tone({ freq: 92, to: 28, dur: 0.42, wave: 'sine', gain: 0.4, attack: 0.001 });
        tone({ freq: 190, to: 52, dur: 0.28, wave: 'sawtooth', gain: 0.2, drive: 22, tremolo: 0.07, attack: 0.001 });
        [180, 233, 293].forEach((f, i) => tone({ freq: f * 1.7, to: f * 0.6, dur: 0.2, wave: 'square', gain: 0.08, drive: 12, when: i * 0.006, attack: 0.001 }));
        hiss({ dur: 0.09, gain: 0.16, type: 'highpass', freq: 3800 });
        hiss({ dur: 0.24, gain: 0.16, type: 'bandpass', freq: 1800, Q: 0.5 });
    },
    fire() {
        hiss({ dur: 0.55, gain: 0.13, type: 'bandpass', freq: 700, Q: 0.6 });
        for (let i = 0; i < 5; i++) hiss({ dur: 0.06, gain: 0.05, type: 'highpass', freq: 2600 + Math.random() * 1600, when: 0.05 + i * 0.09 });
        tone({ freq: 150, to: 70, dur: 0.4, wave: 'sawtooth', gain: 0.06 });
    },
    wind() {
        hiss({ dur: 0.5, gain: 0.12, type: 'bandpass', freq: 400, toFreq: 1800, Q: 0.7 });
        hiss({ dur: 0.35, gain: 0.05, type: 'highpass', freq: 1400, when: 0.12 });
    },
    ice() {
        tone({ freq: 2100, to: 900, dur: 0.3, wave: 'sine', gain: 0.1 });
        tone({ freq: 2600, to: 1300, dur: 0.24, wave: 'triangle', gain: 0.06, when: 0.03 });
        hiss({ dur: 0.3, gain: 0.07, type: 'highpass', freq: 4000 });
    },
    heal() {
        [523.25, 659.25, 783.99].forEach((f, i) => tone({ freq: f, dur: 0.28, wave: 'sine', gain: 0.09, when: i * 0.09 }));
        tone({ freq: 1046.5, dur: 0.34, wave: 'sine', gain: 0.05, when: 0.27 });
    },
    // Regen/dreno: um fio curto e baixo, sem acorde — não "enche" a cada tick.
    trickle() {
        tone({ freq: 620, to: 720, dur: 0.14, wave: 'sine', gain: 0.032 });
        tone({ freq: 940, dur: 0.09, wave: 'sine', gain: 0.014, when: 0.04 });
    },
    // Voz do chefe: cada id tem frequência/timbre próprios; `short` é o grunido de banco de fase.
    roar(v = {}, short = false) {
        const base = v.base || 70, dur = (v.dur || 0.9) * (short ? 0.45 : 1), sweep = v.sweep || 1;
        tone({ freq: base, to: base * 0.45, dur, wave: v.wave || 'sawtooth', gain: 0.22, drive: 16, tremolo: 0.06, attack: 0.02 });
        tone({ freq: base * 1.5, to: base * 0.6 * sweep, dur: dur * 0.8, wave: 'square', gain: 0.09, drive: 10, attack: 0.02 });
        tone({ freq: base * 0.5, to: base * 0.3, dur: dur * 1.1, wave: 'sine', gain: 0.16, attack: 0.02 });
        hiss({ dur: dur * 0.7, gain: 0.1, type: 'bandpass', freq: v.hiss || 600, Q: 0.8, toFreq: (v.hiss || 600) * 0.5 });
        hiss({ dur: dur * 0.35, gain: 0.06, type: 'highpass', freq: 2200, when: 0.04 });
    },
    buff() {
        [196, 246.9, 293.7].forEach((f, i) => tone({ freq: f, dur: 0.3, wave: 'triangle', gain: 0.06, when: i * 0.01 }));
        hiss({ dur: 0.22, gain: 0.05, type: 'bandpass', freq: 600, toFreq: 1400 });
    },
    shield() {
        tone({ freq: 700, to: 280, dur: 0.22, wave: 'square', gain: 0.06 });
        tone({ freq: 350, to: 175, dur: 0.28, wave: 'triangle', gain: 0.05, when: 0.01 });
        hiss({ dur: 0.14, gain: 0.05, type: 'bandpass', freq: 2200, Q: 1 });
    },
    summon() {
        tone({ freq: 120, to: 42, dur: 0.6, wave: 'sawtooth', gain: 0.14 });
        tone({ freq: 90, to: 60, dur: 0.5, wave: 'sine', gain: 0.12, when: 0.05 });
        hiss({ dur: 0.55, gain: 0.09, type: 'lowpass', freq: 600, toFreq: 180 });
    },
    corrupt() {
        tone({ freq: 110, dur: 0.7, wave: 'sawtooth', gain: 0.08 });
        tone({ freq: 116.5, dur: 0.7, wave: 'sawtooth', gain: 0.08 });
        tone({ freq: 155, to: 80, dur: 0.6, wave: 'square', gain: 0.04 });
        hiss({ dur: 0.6, gain: 0.06, type: 'lowpass', freq: 700 });
    },
    dispel() {
        tone({ freq: 1800, to: 400, dur: 0.4, wave: 'sine', gain: 0.11 });
        hiss({ dur: 0.35, gain: 0.08, type: 'highpass', freq: 3200 });
    },
    channel() {
        tone({ freq: 240, to: 180, dur: 0.16, wave: 'triangle', gain: 0.07 });
    },
    phase() {
        tone({ freq: 70, to: 40, dur: 0.55, wave: 'sine', gain: 0.24 });
        [220, 261.6, 329.6].forEach((f, i) => tone({ freq: f, to: f * 0.9, dur: 0.5, wave: 'sawtooth', gain: 0.045, when: i * 0.02 }));
        hiss({ dur: 0.4, gain: 0.09, type: 'lowpass', freq: 1200 });
    },
    reaper() {
        tone({ freq: 400, to: 60, dur: 0.8, wave: 'sawtooth', gain: 0.09 });
        hiss({ dur: 0.7, gain: 0.06, type: 'bandpass', freq: 300, Q: 2 });
    },
    // Debuffs em geral: queda curta e seca (não confundir com o drone longo de `corrupt`).
    debuff() {
        tone({ freq: 340, to: 190, dur: 0.18, wave: 'triangle', gain: 0.07 });
        tone({ freq: 230, to: 120, dur: 0.22, wave: 'square', gain: 0.03, when: 0.03 });
        hiss({ dur: 0.12, gain: 0.03, type: 'lowpass', freq: 700 });
    },
    // Cegueira: tom que "apaga" com abafamento (mais grave e arrastado que o debuff comum).
    blind() {
        tone({ freq: 520, to: 160, dur: 0.42, wave: 'sine', gain: 0.09 });
        tone({ freq: 260, to: 130, dur: 0.36, wave: 'triangle', gain: 0.05, when: 0.05, tremolo: 0.04 });
        hiss({ dur: 0.32, gain: 0.05, type: 'bandpass', freq: 1100, toFreq: 350, Q: 0.9 });
    },
    // Caixa/entrega: arpejo curto de coleta.
    pickup() {
        [659.25, 880, 1046.5].forEach((f, i) => tone({ freq: f, dur: 0.12, wave: 'sine', gain: 0.05, when: i * 0.06 }));
    },
    down() {
        tone({ freq: 180, to: 45, dur: 0.5, wave: 'sawtooth', gain: 0.13 });
        hiss({ dur: 0.3, gain: 0.06, type: 'lowpass', freq: 500 });
    },
    win() {
        tone({ freq: 65, to: 45, dur: 0.4, wave: 'sine', gain: 0.22 });
        [261.6, 329.6, 392, 523.25].forEach((f, i) => tone({ freq: f, dur: 0.55, wave: 'square', gain: 0.07, when: i * 0.02 }));
        hiss({ dur: 0.3, gain: 0.06, type: 'bandpass', freq: 1800, Q: 0.6 });
    },
    lose() {
        tone({ freq: 80, to: 35, dur: 0.6, wave: 'sine', gain: 0.22 });
        [220, 207.65, 174.61, 130.81].forEach((f, i) => tone({ freq: f, to: f * 0.85, dur: 0.55, wave: 'sawtooth', gain: 0.06, when: i * 0.05 }));
    },
    select() {
        tone({ freq: 520, to: 360, dur: 0.06, wave: 'square', gain: 0.04 });
    }
};

function play(name, args = []) {
    // Antes do 1º gesto o AudioContext fica suspenso: sons agendados sairiam todos de uma vez ao destravar.
    if (!unlocked || !available() || !SFX[name] || muted) return;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - (lastAt[name] || 0) < (MIN_GAP[name] || 0)) return;
    lastAt[name] = now;
    try { SFX[name](...args); } catch {}
}

// ---------- música ----------

const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);
const LOOKAHEAD_MS = 25;                         // relógio do agendador
const SCHEDULE_AHEAD = 0.12;                     // segundos de música agendados à frente

function drumKick(when) {
    tone({ freq: 120, to: 45, dur: 0.14, wave: 'sine', gain: 0.24, bus: musicBus, when });
    hiss({ dur: 0.03, gain: 0.05, type: 'lowpass', freq: 800, bus: musicBus, when });
}
function drumSnare(when) {
    hiss({ dur: 0.13, gain: 0.1, type: 'highpass', freq: 1600, bus: musicBus, when });
    tone({ freq: 190, to: 120, dur: 0.09, wave: 'triangle', gain: 0.05, bus: musicBus, when });
}
function drumHat(when, accent) {
    hiss({ dur: 0.035, gain: accent ? 0.045 : 0.025, type: 'highpass', freq: 7000, bus: musicBus, when });
}

function scheduleStepAt(i, time) {
    const when = Math.max(0, time - ctx.currentTime);
    const pos = i % 16;
    const beat = theme.tempo / 1000;
    const lead = theme.lead[pos];
    if (lead != null) tone({ freq: midi(theme.root + 12 + theme.scale[lead]), dur: beat * 0.72, wave: theme.wave, gain: 0.085, bus: musicBus, when });
    const chord = theme.chords[pos];
    if (chord != null) {
        const triad = [chord, (chord + 2) % theme.scale.length, (chord + 4) % theme.scale.length];
        triad.forEach((d, k) => tone({ freq: midi(theme.root + 12 + theme.scale[d]), dur: beat * 1.6, wave: 'triangle', gain: 0.028, bus: musicBus, when: when + k * 0.006 }));
    }
    const bass = theme.bass[pos];
    if (bass != null) tone({ freq: midi(theme.root + theme.scale[bass]), dur: beat * 0.85, wave: 'triangle', gain: 0.17, bus: musicBus, when });
    if (theme.kick.includes(pos)) drumKick(when);
    if (theme.snare.includes(pos)) drumSnare(when);
    if (theme.hat === 'all' || (theme.hat === 'even' && pos % 2 === 0)) drumHat(when, pos % 4 === 2);
}

function scheduleAhead() {
    if (!musicTimer || !ctx || endPlayed) return;
    // aba em segundo plano: não despeja todos os compassos perdidos de uma vez ao voltar
    if (nextNoteTime < ctx.currentTime - 0.2) nextNoteTime = ctx.currentTime + 0.04;
    while (nextNoteTime < ctx.currentTime + SCHEDULE_AHEAD) {
        scheduleStepAt(step, nextNoteTime + (step % 2 ? theme.swing || 0 : 0));
        nextNoteTime += theme.tempo / 1000;
        step++;
    }
}

// ---------- reprodução das trilhas em arquivo ----------

const trackSupported = () => typeof Audio === 'function';
const hashStr = (s) => { let h = 0; for (const ch of String(s || '')) h = (h * 31 + ch.codePointAt(0)) >>> 0; return h; };

function trackUrl(id) {
    const rel = TRACKS[id];
    if (!rel) return '';
    try { return new URL('../../' + rel, import.meta.url).href; } catch { return rel; }
}

function bossTrackFor(opts = {}) {
    const raw = opts.boss;
    const id = String(raw?.id || raw?.name || (typeof raw === 'string' ? raw : '')).toLowerCase();
    if (BOSS_TRACK_BY_ID[id]) return BOSS_TRACK_BY_ID[id];
    const norm = id.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const found = Object.keys(BOSS_TRACK_BY_ID).find(k => {
        const part = k.slice(5).replace(/_/g, ' ');
        return norm === part || norm.includes(part);
    });
    if (found) return BOSS_TRACK_BY_ID[found];
    return BOSS_TRACKS[hashStr(norm || 'boss') % BOSS_TRACKS.length];
}

// Trilha de arquivo associada ao contexto da batalha (modo/fundo/chefe).
// Não altera o tema sintetizado: serve só para escolher o MP3 quando houver áudio em arquivo.
export function trackFor(opts = {}) {
    if (opts.track && TRACKS[opts.track]) return opts.track;
    const mode = opts.mode || (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('pocketMode') : '') || '';
    const boss = opts.boss;
    const hasBoss = typeof boss === 'string' ? boss.length > 0 : !!(boss && (boss.id || boss.name));
    if (String(mode).toLowerCase() === 'bosshunt' || hasBoss) return bossTrackFor(opts);
    const name = themeFrom(opts);
    if (name === 'boss') return bossTrackFor(opts);
    return THEME_TRACKS[name] || BATTLE_TRACKS[0];
}

function stopSynth() {
    if (musicTimer) { clearInterval(musicTimer); musicTimer = null; }
}

function clearTrackWatch() {
    if (trackWatchdog) { clearTimeout(trackWatchdog); trackWatchdog = null; }
}

function stopTrack(reset = false) {
    clearTrackWatch();
    if (!trackEl) return;
    try {
        trackEl.pause();
        if (reset) trackEl.currentTime = 0;
    } catch {}
}

function resetTrack(id) {
    clearTrackWatch();
    trackSeq++;
    if (trackEl) {
        try { trackEl.pause(); trackEl.currentTime = 0; } catch {}
    }
    trackId = id && TRACKS[id] ? id : null;
    trackFailed = false;
}

function ensureTrackEl(id) {
    if (!trackSupported() || !TRACKS[id]) return null;
    if (!trackEl) {
        trackEl = new Audio();
        trackEl.loop = true;
        trackEl.preload = 'auto';
        if ('playsInline' in trackEl) trackEl.playsInline = true;
        trackEl.addEventListener('playing', () => {
            clearTrackWatch();
            stopSynth();
        });
        trackEl.addEventListener('error', () => {
            if (!trackId || trackId !== trackEl.dataset.track || trackEl.src !== trackUrl(trackId)) return;
            trackFailed = true;
            clearTrackWatch();
            if (musicWanted && unlocked && !endPlayed) startSynthMusic();
        });
    }
    const url = trackUrl(id);
    if (trackEl.src !== url) {
        trackEl.dataset.track = id;
        trackEl.src = url;
        try { trackEl.load(); } catch {}
    } else if (trackEl.dataset.track !== id) {
        trackEl.dataset.track = id;
    }
    return trackEl;
}

function playTrack() {
    if (!trackId || trackFailed || !trackSupported() || !musicWanted || !unlocked) return false;
    const el = ensureTrackEl(trackId);
    if (!el) return false;
    applyTrackPrefs();
    clearTrackWatch();
    const seq = trackSeq;
    let p = null;
    try { p = el.play(); } catch { p = null; }
    if (p && typeof p.then === 'function') {
        p.catch(() => {
            if (seq !== trackSeq || !trackId || trackFailed) return;
            trackFailed = true;
            stopTrack(false);
            if (musicWanted && unlocked && !endPlayed) startSynthMusic();
        });
    }
    trackWatchdog = setTimeout(() => {
        trackWatchdog = null;
        if (seq !== trackSeq || !trackId || trackFailed) return;
        if (trackEl && (trackEl.paused || (trackEl.readyState ?? 4) < 2)) {
            trackFailed = true;
            stopTrack(false);
            if (musicWanted && unlocked && !endPlayed) startSynthMusic();
        }
    }, 5000);
    return true;
}

function startSynthMusic() {
    if (!musicWanted || endPlayed || !unlocked || musicTimer) return;
    const c = ensure();
    if (!c) return;
    if (c.state === 'suspended') c.resume().catch(() => {});
    step = 0;
    nextNoteTime = c.currentTime + 0.04;
    musicTimer = setInterval(scheduleAhead, LOOKAHEAD_MS);
    scheduleAhead();                             // começa no compasso 1, sem esperar o 1º intervalo
}

function startMusic() {
    if (!musicWanted || !unlocked) return;
    if (trackId && !trackFailed && trackSupported()) {
        if (trackEl && !trackEl.paused && trackEl.dataset?.track === trackId) return;
        stopSynth();
        playTrack();
        return;
    }
    startSynthMusic();
}

export function stopMusic() {
    musicWanted = false;
    stopSynth();
    stopTrack(true);
}

// Define a trilha em arquivo desejada (ex.: tela inicial, menus). Com o áudio já destravado,
// troca na hora; antes do 1º gesto fica agendada para o unlock().
export function setTrack(id) {
    const next = id && TRACKS[id] ? id : null;
    const playing = !!musicTimer || !!(trackEl && !trackEl.paused);
    resetTrack(next);
    endPlayed = false;
    musicWanted = !!next;
    if (!next) { stopSynth(); stopTrack(true); return; }
    if (playing && unlocked) { stopSynth(); startMusic(); }
}

export function getTrack() { return trackId; }

function themeFrom(opts = {}) {
    const mode = opts.mode || (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('pocketMode') : '') || '';
    const bg = String(opts.bg || '');
    const boss = String(opts.boss?.id || opts.boss?.name || '');
    if (/true_behemoth|rei_demonio|azaroth/i.test(bg + ' ' + boss)) return 'azaroth';
    if (/asmod|silversword|conselho/i.test(bg + ' ' + boss)) return 'silversword';
    if (/mefyst|midgard|umbra/i.test(bg + ' ' + boss)) return 'midgard';
    if (/cthullu|sabath/i.test(bg + ' ' + boss)) return 'sabath';
    if (/belzebu|condor/i.test(bg + ' ' + boss)) return 'condor';
    if (/tellus/i.test(bg + ' ' + boss)) return 'tellus';
    if (mode === 'bosshunt') return 'boss';
    if (mode === 'coliseu') return 'arena';
    if (mode === 'pvp' || mode === 'pvpcolecao') return 'pvp';
    return 'battle';
}

export function setTheme(name) {
    const playing = !!musicTimer || !!(trackEl && !trackEl.paused);
    const next = THEMES[name] ? name : 'battle';
    themeName = next;
    theme = THEMES[themeName];
    resetTrack(themeName === 'boss' ? null : (THEME_TRACKS[themeName] || null));
    if (playing && unlocked) { stopSynth(); startMusic(); }
}

export function getTheme() { return themeName; }

// ---------- vozes da Boss Hunt ----------

// Parâmetros de cada chefe de json/bosses.json. Nada aqui altera regra: é só timbre do rugido sintetizado.
const BOSS_VOICES = {
    boss_cthulhu:     { base: 58, sweep: 0.55, wave: 'sawtooth', hiss: 420,  dur: 1.0 },
    boss_ganesha:     { base: 96, sweep: 1.25, wave: 'square',   hiss: 900,  dur: 0.85 },
    boss_mefyst:      { base: 74, sweep: 0.8,  wave: 'sawtooth', hiss: 600,  dur: 0.95 },
    boss_rei_demonio: { base: 66, sweep: 1.4,  wave: 'sawtooth', hiss: 700,  dur: 1.1 },
    boss_mandragora:  { base: 82, sweep: 0.65, wave: 'triangle', hiss: 350,  dur: 0.9 },
    boss_aleph:       { base: 52, sweep: 1.6,  wave: 'square',   hiss: 1100, dur: 1.2 }
};

function voiceFor(opts = {}) {
    const id = String(opts.id || opts.boss?.id || (typeof opts.boss === 'string' ? opts.boss : '') || '');
    if (BOSS_VOICES[id]) return { id, ...BOSS_VOICES[id] };
    const text = String(opts.name || opts.boss?.name || '') + ' ' + String(opts.bg || '');
    const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const hay = norm(text);
    const key = Object.keys(BOSS_VOICES).find(k => k.slice(5).split('_')
        .some(part => part.length > 3 && hay.includes(norm(part))));
    return key ? { id: key, ...BOSS_VOICES[key] }
               : { id: 'generic', base: 70, sweep: 1, wave: 'sawtooth', hiss: 600, dur: 0.9 };
}

const TRICKLE_SOURCES = new Set(['regeneração', 'dreno', 'roubo de vida', 'sangue quente', 'ceifa']);

// ---------- eventos do host ----------

const BUFF_KINDS = new Set(['shield', 'guard', 'haste', 'counter', 'regen', 'bulwark', 'protector', 'protector_inverse', 'focus', 'efficiency', 'crit_resist']);
const DEBUFF_KINDS = new Set(['stun', 'curse', 'vulnerable', 'weak', 'frostbite', 'incuravel', 'nobuffs', 'noswitch', 'energylock', 'bleed']);
const STATUS_SOUND = {
    flames: 'fire', shock: 'ice', freeze: 'ice',
    blind: 'blind'
};
for (const k of BUFF_KINDS) STATUS_SOUND[k] = 'buff';
for (const k of DEBUFF_KINDS) STATUS_SOUND[k] = 'debuff';
const hasFire = (s) => /fogo|flama|chama|fire/i.test(s);
const hasIce = (s) => /gelo|congel|ice|frost/i.test(s);
const hasWind = (s) => /vento|ar\b|wind|aéreo/i.test(s);

export function onBattleEvent(e) {
    if (!e) return;
    switch (e.type) {
        case 'damage': {
            const mag = Math.min(1, Math.max(0.1, (Number(e.amount) || 1) / 40));
            if (e.crit) play('crit');
            else if (mag > 0.55 || e.eff >= 2) play('heavy', [mag]);
            else play('hit', [mag]);
            break;
        }
        case 'flamesStart': play('fire'); break;
        case 'bleedStart': play('debuff'); break;
        case 'shockStart': play('ice'); break;
        case 'status': {
            const s = STATUS_SOUND[e.kind];
            if (s) play(s);
            break;
        }
        case 'intangible': case 'cleanse': case 'revive': case 'immortal':
        case 'auxOn': case 'auxUse': case 'battery': play('buff'); break;
        case 'freeze': play('ice'); break;
        case 'dodge': case 'graze': play('wind'); break;
        case 'skill': case 'release': {
            const types = (e.types || []).join(' ');
            if (hasFire(types)) play('fire');
            else if (hasIce(types)) play('ice');
            else if (hasWind(types) || e.aoe) play('wind');
            break;
        }
        case 'cast': case 'charging': play('channel'); break;
        case 'heal': {
            const amount = Number(e.amount) || 0;
            const source = String(e.source || '').toLowerCase();
            if (amount <= 3 || TRICKLE_SOURCES.has(source)) play('trickle');
            else play('heal');
            break;
        }
        case 'summon':
            play('summon');
            if ((e.types || []).length) play('corrupt');
            break;
        case 'dispel': case 'buffBlocked': case 'healBlocked': case 'interrupted': play('dispel'); break;
        case 'steal': case 'energyDrain': play('dispel'); break;
        case 'skillSteal': case 'skillSwap': play('buff'); break;
        case 'blocked': case 'protector': case 'protectorInverse': play('shield'); break;
        case 'reaper': play('reaper'); break;
        case 'down': play('down'); break;
        case 'controle': case 'toxic': play('corrupt'); break;
        case 'repel': play('wind'); break;
        case 'limbo': play('phase'); break;
        case 'limboEnd': play('buff'); break;
        case 'wound': play('debuff'); break;
        case 'drop': case 'giftbag': play('select'); break;
        case 'boxOpen': play(e.good ? 'pickup' : 'debuff'); break;
        case 'reviveMark': case 'immortalMark': play('buff'); break;
        case 'fullCharge': play('phase'); break;
        case 'transform':
            play('phase');
            if (bossVoice) play('roar', [bossVoice, true]);
            break;
        case 'wardBreak': play('heavy', [0.7]); break;
        case 'mech': {
            const t = String(e.title || '');
            if (/RUPTURA|FISSURA|CORROMP|☠️|TREVAS|ESCURO/i.test(t)) play('corrupt');
            else if (/CABEÇADA|CARGA|GOLPE PESADO|IMPACTO|ERUÇÃO|MURALHA/i.test(t)) play('heavy', [1]);
            else if (/LUZ|BARRA|ENDURECIDA|FASE/i.test(t)) play('phase');
            if (bossVoice && /FASE|TRANSFORMA|RUPTURA|CABEÇADA|ERUÇÃO|DESPERTAR/i.test(t)) play('roar', [bossVoice, true]);
            break;
        }
        case 'winner': onBattleEnd(e.side); break;
        default: break;
    }
}

export function attachBattleAudio(battle, opts = {}) {
    if (!battle || typeof battle.on !== 'function') return;
    if (battleOff) { try { battleOff(); } catch {} }
    const name = themeFrom(opts);
    themeName = THEMES[name] ? name : 'battle';
    theme = THEMES[themeName];
    resetTrack(trackFor(opts));
    endPlayed = false;
    musicWanted = true;
    bossVoice = opts.mode === 'bosshunt' ? voiceFor(opts) : null;
    pendingRoar = !!bossVoice;                   // toca no 1º gesto se a música ainda não destravou
    battleOff = battle.on(onBattleEvent);
    stopSynth();
    startMusic();                                // se já houve gesto, começa agora
    if (bossVoice && unlocked) { play('roar', [bossVoice]); pendingRoar = false; }
}

// ---------- convidado: reconstrói os fatos pelos cues ----------

export function playCue(c) {
    if (!c) return;
    const text = String(c.text || ''), sub = String(c.sub || ''), all = `${text} ${sub}`;
    if (c.kind === 'banner') {
        if (/CANALIZANDO/.test(sub)) play('channel');
        else if (/RUPTURA|FISSURA|CORROMP|☠️|TREVAS/i.test(all)) play('corrupt');
        else if (/CABEÇADA|CARGA MÁXIMA|TRANSFORMA|GOLPE EM ÁREA|🌪️/.test(all)) play('phase');
        else if (hasFire(all) || /🔥/.test(text) && !/RENASCEU/.test(text)) play('fire');
        else if (hasIce(all) || /❄️/.test(text)) play('ice');
        else if (hasWind(all) || /💨/.test(text)) play('wind');
        else play('select');
        return;
    }
    if (/CRÍTICO/.test(text)) return;            // sideEffects já toca o crítico com o delta de HP
    if (/CEGUEIRA/.test(text)) play('blind');
    else if (/ATORDOADO|MALDIÇÃO|VULNERÁVEL|WEAK|GELO|INCURÁVEL|SEM BUFFS|SEM TROCA|BARRA TRAVADA|SANGRAMENTO|FERIDA/.test(text)) play('debuff');
    else if (/INTANGÍVEL DISSIPADO|SEM CURA|BUFF BLOQUEADO|CONTROLE|INFECTADO|VENENO|TOXIC|ENDURECIDA/.test(text)) play('corrupt');
    else if (/CHAMAS|PEGANDO FOGO/.test(text)) play('fire');
    else if (/CONGELADA|CHOQUE|SHOCK/.test(text)) play('ice');
    else if (/ESQUIVOU|EMPURROU|EMPURRADO/.test(text)) play('wind');
    else if (/BLOQUEOU|ESCUDO|GUARDA|MURALHA|PROTETOR|ABSORVEU/.test(text)) play('shield');
    else if (/INVOCADO|☠️/.test(text)) { play('summon'); if (/☠️/.test(text)) play('corrupt'); }
    else if (/BARRA QUEBRADA|BARRAS DE LUZ|LUZ ENDURECIDA|LIMBO|CARGA MÁXIMA/.test(text)) play('phase');
    else if (/ENERGIA -|ENERGIA ROUBADA/.test(text)) play('dispel');
    else if (/INTANGÍVEL|BUFFS REMOVIDOS|PURIFICADO|IMORTAL|RENASCEU|MARCA DO RENASCIMENTO|CEIFADOR|HABILIDADE COPIADA|HABILIDADE ROUBADA|TROCOU DE HABILIDADES/.test(text)) play('buff');
}

export function playHit({ crit = false, mag = 0.5 } = {}) { play(crit ? 'crit' : mag > 0.55 ? 'heavy' : 'hit', [mag]); }
export function playHeal(amount = 999) { play(Number(amount) > 0 && Number(amount) <= 3 ? 'trickle' : 'heal'); }
export function playFaint() { play('down'); }

export function onBattleEnd(side) {
    if (endPlayed) return;
    endPlayed = true;
    play(side === 'a' ? 'win' : 'lose');
    stopSynth();
    if (side === 'a') {
        // vitória: trilha própria em loop no lugar do tema de batalha
        resetTrack(VICTORY_TRACK);
        musicWanted = true;
        if (unlocked && trackSupported()) playTrack();
    } else {
        stopMusic();
    }
}

// ---------- gesto do usuário e controles ----------

export function unlock() {
    const c = ensure();
    if (c && c.state === 'suspended') c.resume().catch(() => {});
    unlocked = true;
    paintControls?.();
    startMusic();
    if (pendingRoar && bossVoice) {
        play('roar', [bossVoice]);
        pendingRoar = false;
    }
}

function installGesture() {
    if (gestureInstalled || typeof document === 'undefined') return;
    gestureInstalled = true;
    const go = (ev) => {
        // O clique no próprio controle de áudio é tratado pelo botão (1º clique só destrava,
        // sem alternar o mute); a barra de volume destrava no evento `input`.
        const t = ev?.target;
        if (t && typeof t.closest === 'function' && t.closest('#audio-controls')) return;
        unlock();
    };
    document.addEventListener('pointerdown', go, { passive: true });
    document.addEventListener('keydown', go, { passive: true });
}

export function setVolume(v) {
    volume = clamp01(v);
    if (volume > 0) muted = false;
    savePrefs();
    applyGain();
    paintControls?.();
}

export function toggleMute() {
    muted = !muted;
    savePrefs();
    applyGain();
    paintControls?.();
}

export function isMuted() { return muted; }
export function getVolume() { return volume; }

function injectAudioControls() {
    if (typeof document === 'undefined' || !document.head || !document.body) return;
    const cssHref = (() => { try { return new URL('../../CSS/audio.css', import.meta.url).href; } catch { return ''; } })();
    const hasCss = [...document.querySelectorAll('link[rel="stylesheet"]')].some(l => {
        const href = l.getAttribute('href') || '';
        return /audio\.css(\?|$)/.test(href) || (cssHref && l.href === cssHref);
    });
    if (!hasCss && cssHref) {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = cssHref;
        document.head.appendChild(link);
    }
    const wrap = document.createElement('div');
    wrap.id = 'audio-controls';
    wrap.className = 'audio-dock';
    wrap.setAttribute('role', 'group');
    wrap.setAttribute('aria-label', 'Controles de áudio');
    wrap.innerHTML = `<button id="audio-toggle" type="button" title="Ativar áudio" aria-label="Ativar áudio" aria-pressed="false">🔇</button>
        <input id="audio-volume" type="range" min="0" max="100" value="70" aria-label="Volume da música">`;
    document.body.appendChild(wrap);
}

function initControls(opts = {}) {
    if (controlsInstalled || typeof document === 'undefined') return;
    let btn = document.getElementById('audio-toggle');
    let slider = document.getElementById('audio-volume');
    if ((!btn || !slider) && opts.controls !== false) {
        injectAudioControls();
        btn = document.getElementById('audio-toggle');
        slider = document.getElementById('audio-volume');
    }
    if (!btn || !slider) return;
    controlsInstalled = true;
    const paint = () => {
        const on = unlocked && !muted && volume > 0;
        btn.textContent = on ? '🔊' : '🔇';
        btn.title = on ? 'Silenciar áudio' : 'Ativar áudio';
        btn.setAttribute('aria-label', btn.title);
        btn.setAttribute('aria-pressed', String(on));
        slider.value = String(Math.round(volume * 100));
    };
    paintControls = paint;
    paint();
    btn.addEventListener('click', (ev) => {
        ev.preventDefault();
        if (!unlocked) { unlock(); return; }   // 1º clique só libera o áudio (o navegador exige gesto)
        if (!muted && volume === 0) { setVolume(0.7); return; }   // barra no zero: restaura um volume audível
        toggleMute();
    });
    slider.addEventListener('input', () => { setVolume(Number(slider.value) / 100); unlock(); });
}

export function initAudio(opts = {}) {
    if (opts.track) setTrack(opts.track);
    installGesture();
    initControls(opts);
    return audio;
}

export const audio = {
    init: initAudio, unlock, setTheme, getTheme, setVolume, toggleMute,
    isMuted, getVolume, attachBattleAudio, onBattleEvent, onBattleEnd,
    playCue, playHit, playHeal, playFaint, stopMusic,
    setTrack, getTrack, trackFor
};

export default audio;
