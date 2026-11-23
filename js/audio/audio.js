// js/audio/audio.js — áudio 100% sintetizado (Web Audio API), sem arquivos.
// O host toca os eventos estruturados do Battle; o convidado toca os mesmos fatos
// reconstruídos dos `cues`/deltas de HP (o snapshot não carrega os eventos brutos).
// Nada aqui mexe em regra, RNG da partida, progressão ou recompensas.
// Em Node (sem window/AudioContext) o módulo é no-op: importar não quebra testes.

const VOL_KEY = 'pocketAudioVolume';
const MUTE_KEY = 'pocketAudioMuted';

let ctx = null;
let master = null, sfxBus = null, musicBus = null, noiseBuf = null;
let volume = 0.7, muted = false;
let gestureInstalled = false, controlsInstalled = false, paintControls = null;
let unlocked = false, musicWanted = false, musicTimer = null, step = 0, endPlayed = false;
let battleOff = null;
const lastAt = {};

const MIN_GAP = {
    hit: 45, heavy: 70, crit: 90, fire: 180, wind: 150, ice: 150,
    heal: 150, buff: 120, shield: 140, summon: 240, corrupt: 220,
    dispel: 160, channel: 120, phase: 220, reaper: 300, down: 200,
    win: 500, lose: 500, select: 60
};

const THEMES = {
    battle:     { root: 45, scale: [0, 2, 3, 5, 7, 8, 10], tempo: 215, wave: 'square',   bass: [0, null, 0, null, 3, null, 4, null], lead: [0, 2, 4, 2, 5, 4, 2, 0, 4, 5, 7, 5, 4, 2, 0, null], drum: true },
    azaroth:    { root: 40, scale: [0, 2, 3, 5, 7, 8, 10], tempo: 235, wave: 'sawtooth', bass: [0, null, 0, 0, 3, null, 1, null], lead: [0, null, 2, 1, 0, 3, 2, null, 4, 3, 2, 1, 0, null, 1, null], drum: true },
    silversword:{ root: 48, scale: [0, 2, 3, 5, 7, 8, 11], tempo: 195, wave: 'triangle', bass: [0, null, 4, null, 5, null, 3, null], lead: [0, 2, 4, 7, 6, 4, 2, 4, 5, 4, 2, 1, 0, 2, 4, null], drum: true },
    midgard:    { root: 43, scale: [0, 2, 3, 5, 7, 8, 10], tempo: 225, wave: 'square',   bass: [0, null, 3, null, 4, null, 2, null], lead: [0, 3, 5, 4, 2, 5, 4, 3, 0, 2, 4, 6, 5, 3, 2, null], drum: true },
    sabath:     { root: 41, scale: [0, 1, 3, 5, 6, 8, 10], tempo: 205, wave: 'sawtooth', bass: [0, null, 0, 1, 3, null, 2, null], lead: [0, 1, 3, 2, 0, 4, 3, 1, 5, 4, 3, 1, 0, 1, 2, null], drum: true },
    condor:     { root: 47, scale: [0, 2, 4, 5, 7, 9, 11], tempo: 185, wave: 'triangle', bass: [0, null, 4, null, 5, null, 4, null], lead: [0, 4, 7, 4, 2, 5, 4, 2, 0, 2, 4, 7, 6, 4, 2, null], drum: true },
    tellus:     { root: 50, scale: [0, 2, 4, 7, 9, 11, 12], tempo: 245, wave: 'sine',    bass: [0, null, 4, null, 2, null, 4, null], lead: [0, 2, 4, 6, 5, 4, 2, null, 4, 5, 6, 4, 2, 1, 0, null], drum: false },
    boss:       { root: 38, scale: [0, 1, 3, 5, 6, 8, 10], tempo: 175, wave: 'sawtooth', bass: [0, 0, null, 1, 0, null, 3, null], lead: [0, 1, 0, 3, 2, 1, 0, 4, 3, 2, 1, 0, 5, 4, 2, 1], drum: true },
    arena:      { root: 45, scale: [0, 2, 4, 5, 7, 9, 11], tempo: 190, wave: 'square',   bass: [0, null, 4, null, 0, null, 5, null], lead: [0, 4, 2, 5, 4, 7, 5, 4, 0, 2, 4, 7, 5, 4, 2, null], drum: true },
    pvp:        { root: 43, scale: [0, 2, 4, 5, 7, 9, 11], tempo: 200, wave: 'square',   bass: [0, null, 5, null, 4, null, 2, null], lead: [0, 2, 4, 5, 7, 5, 4, 2, 4, 5, 7, 9, 7, 5, 4, null], drum: true }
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
    if (!ctx || !master) return;
    master.gain.setTargetAtTime(muted ? 0 : volume, ctx.currentTime, 0.02);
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
    sfxBus.connect(master);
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

function tone({ freq, to = 0, dur = 0.15, wave = 'sine', gain = 0.15, bus = null, when = 0, attack = 0.005 }) {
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
    o.connect(g);
    g.connect(bus || sfxBus || c.destination);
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
    hit(mag = 0.5) {
        tone({ freq: 150, to: 60, dur: 0.12, wave: 'sine', gain: 0.1 + mag * 0.12 });
        hiss({ dur: 0.08, gain: 0.06 + mag * 0.06, freq: 900 });
    },
    heavy(mag = 1) {
        tone({ freq: 95, to: 35, dur: 0.26, wave: 'sine', gain: 0.18 + mag * 0.05 });
        hiss({ dur: 0.2, gain: 0.14, type: 'bandpass', freq: 260, Q: 0.8 });
        tone({ freq: 220, to: 110, dur: 0.16, wave: 'square', gain: 0.05 });
    },
    crit() {
        tone({ freq: 90, to: 40, dur: 0.2, wave: 'sine', gain: 0.2 });
        tone({ freq: 880, to: 1320, dur: 0.22, wave: 'triangle', gain: 0.15, when: 0.02 });
        tone({ freq: 1320, to: 1760, dur: 0.16, wave: 'sine', gain: 0.07, when: 0.06 });
        hiss({ dur: 0.14, gain: 0.09, type: 'highpass', freq: 2200, when: 0.02 });
    },
    fire() {
        hiss({ dur: 0.55, gain: 0.13, type: 'bandpass', freq: 700, Q: 0.6 });
        for (let i = 0; i < 5; i++) hiss({ dur: 0.06, gain: 0.05, type: 'highpass', freq: 2600 + Math.random() * 1600, when: 0.05 + i * 0.09 });
        tone({ freq: 180, to: 90, dur: 0.35, wave: 'sawtooth', gain: 0.04 });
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
    buff() {
        tone({ freq: 330, to: 660, dur: 0.28, wave: 'triangle', gain: 0.1 });
        hiss({ dur: 0.2, gain: 0.04, type: 'highpass', freq: 3000, when: 0.05 });
    },
    shield() {
        tone({ freq: 520, to: 780, dur: 0.18, wave: 'square', gain: 0.06 });
        tone({ freq: 1040, dur: 0.26, wave: 'sine', gain: 0.05, when: 0.02 });
    },
    summon() {
        tone({ freq: 55, to: 150, dur: 0.6, wave: 'sawtooth', gain: 0.11 });
        tone({ freq: 220, to: 440, dur: 0.5, wave: 'triangle', gain: 0.07, when: 0.1 });
        hiss({ dur: 0.5, gain: 0.07, type: 'bandpass', freq: 500, Q: 0.5 });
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
        tone({ freq: 300, to: 420, dur: 0.16, wave: 'sine', gain: 0.07 });
    },
    phase() {
        tone({ freq: 70, to: 45, dur: 0.5, wave: 'sine', gain: 0.18 });
        [220, 261.6, 329.6].forEach((f, i) => tone({ freq: f, dur: 0.5, wave: 'sawtooth', gain: 0.045, when: i * 0.02 }));
        hiss({ dur: 0.4, gain: 0.09, type: 'lowpass', freq: 1200 });
    },
    reaper() {
        tone({ freq: 400, to: 60, dur: 0.8, wave: 'sawtooth', gain: 0.09 });
        hiss({ dur: 0.7, gain: 0.06, type: 'bandpass', freq: 300, Q: 2 });
    },
    down() {
        tone({ freq: 300, to: 80, dur: 0.45, wave: 'triangle', gain: 0.11 });
    },
    win() {
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone({ freq: f, dur: 0.45, wave: 'triangle', gain: 0.12, when: i * 0.12 }));
    },
    lose() {
        [440, 349.23, 293.66, 220].forEach((f, i) => tone({ freq: f, dur: 0.5, wave: 'sawtooth', gain: 0.08, when: i * 0.14 }));
    },
    select() {
        tone({ freq: 700, to: 900, dur: 0.07, wave: 'square', gain: 0.05 });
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

function scheduleStep() {
    if (!musicTimer || !ctx || endPlayed) return;
    const i = step % theme.lead.length;
    const n = theme.lead[i];
    if (n != null) tone({ freq: midi(theme.root + 12 + theme.scale[n]), dur: theme.tempo / 1000 * 0.82, wave: theme.wave, gain: 0.1, bus: musicBus });
    const b = step % theme.bass.length;
    const bn = theme.bass[b];
    if (bn != null) tone({ freq: midi(theme.root + theme.scale[bn]), dur: theme.tempo / 1000 * 0.9, wave: 'triangle', gain: 0.16, bus: musicBus });
    if (theme.drum && step % 4 === 0) {
        tone({ freq: 90, to: 45, dur: 0.12, wave: 'sine', gain: 0.14, bus: musicBus });
        hiss({ dur: 0.05, gain: 0.035, type: 'lowpass', freq: 900, bus: musicBus });
    }
    if (theme.drum && step % 8 === 4) hiss({ dur: 0.09, gain: 0.05, type: 'bandpass', freq: 1800, Q: 0.7, bus: musicBus });
    step++;
}

function startMusic() {
    if (!musicWanted || endPlayed || !unlocked || musicTimer) return;
    const c = ensure();
    if (!c) return;
    if (c.state === 'suspended') c.resume().catch(() => {});
    step = 0;
    musicTimer = setInterval(scheduleStep, theme.tempo);
    scheduleStep();                              // começa no compasso 1, sem esperar o 1º intervalo
}

export function stopMusic() {
    musicWanted = false;
    if (musicTimer) { clearInterval(musicTimer); musicTimer = null; }
}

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
    const playing = !!musicTimer;
    themeName = THEMES[name] ? name : 'battle';
    theme = THEMES[themeName];
    if (playing) { clearInterval(musicTimer); musicTimer = null; startMusic(); }
}

export function getTheme() { return themeName; }

// ---------- eventos do host ----------

const BUFF_KINDS = new Set(['shield', 'guard', 'haste', 'counter', 'regen', 'bulwark', 'protector', 'protector_inverse', 'focus', 'efficiency', 'crit_resist']);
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
        case 'status':
            if (e.kind === 'flames') play('fire');
            else if (e.kind === 'shock' || e.kind === 'freeze') play('ice');
            else if (BUFF_KINDS.has(e.kind)) play('buff');
            break;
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
        case 'heal': play('heal'); break;
        case 'summon':
            play('summon');
            if ((e.types || []).length) play('corrupt');
            break;
        case 'dispel': play('dispel'); break;
        case 'blocked': case 'protector': case 'protectorInverse': play('shield'); break;
        case 'reaper': play('reaper'); break;
        case 'down': play('down'); break;
        case 'controle': case 'toxic': play('corrupt'); break;
        case 'transform': play('phase'); break;
        case 'wardBreak': play('heavy', [0.7]); break;
        case 'mech': {
            const t = String(e.title || '');
            if (/RUPTURA|FISSURA|CORROMP|☠️|TREVAS|ESCURO/i.test(t)) play('corrupt');
            else if (/CABEÇADA|CARGA|GOLPE PESADO|IMPACTO|ERUÇÃO|MURALHA/i.test(t)) play('heavy', [1]);
            else if (/LUZ|BARRA|ENDURECIDA|FASE/i.test(t)) play('phase');
            break;
        }
        case 'winner': onBattleEnd(e.side); break;
        default: break;
    }
}

export function attachBattleAudio(battle, opts = {}) {
    if (!battle || typeof battle.on !== 'function') return;
    if (battleOff) { try { battleOff(); } catch {} }
    setTheme(themeFrom(opts));
    endPlayed = false;
    musicWanted = true;
    battleOff = battle.on(onBattleEvent);
    startMusic();                                // se já houve gesto, começa agora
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
    if (/INTANGÍVEL DISSIPADO|SEM CURA|BUFF BLOQUEADO|CONTROLE|MALDIÇÃO|INFECTADO|VENENO|FERIDA|ENDURECIDA/.test(text)) play('corrupt');
    else if (/CHAMAS|PEGANDO FOGO/.test(text)) play('fire');
    else if (/CONGELADA|CHOQUE/.test(text)) play('ice');
    else if (/ESQUIVOU|EMPURROU|EMPURRADO/.test(text)) play('wind');
    else if (/BLOQUEOU|ESCUDO|GUARDA|MURALHA|PROTETOR|ABSORVEU/.test(text)) play('shield');
    else if (/INVOCADO|☠️/.test(text)) { play('summon'); if (/☠️/.test(text)) play('corrupt'); }
    else if (/BARRA QUEBRADA|BARRAS DE LUZ/.test(text)) play('phase');
    else if (/INTANGÍVEL|BUFFS REMOVIDOS|PURIFICADO|IMORTAL|RENASCEU|MARCA DO RENASCIMENTO|CEIFADOR/.test(text)) play('buff');
}

export function playHit({ crit = false, mag = 0.5 } = {}) { play(crit ? 'crit' : mag > 0.55 ? 'heavy' : 'hit', [mag]); }
export function playHeal() { play('heal'); }
export function playFaint() { play('down'); }

export function onBattleEnd(side) {
    if (endPlayed) return;
    endPlayed = true;
    play(side === 'a' ? 'win' : 'lose');
    stopMusic();
}

// ---------- gesto do usuário e controles ----------

export function unlock() {
    const c = ensure();
    if (!c) return;
    if (c.state === 'suspended') c.resume().catch(() => {});
    unlocked = true;
    startMusic();
}

function installGesture() {
    if (gestureInstalled || typeof document === 'undefined') return;
    gestureInstalled = true;
    const go = () => unlock();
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

function initControls() {
    if (controlsInstalled || typeof document === 'undefined') return;
    const btn = document.getElementById('audio-toggle');
    const slider = document.getElementById('audio-volume');
    if (!btn || !slider) return;
    controlsInstalled = true;
    const paint = () => {
        btn.textContent = muted || volume === 0 ? '🔇' : '🔊';
        btn.title = muted ? 'Ativar áudio' : 'Silenciar áudio';
        btn.setAttribute('aria-label', btn.title);
        btn.setAttribute('aria-pressed', String(!muted));
        slider.value = String(Math.round(volume * 100));
    };
    paintControls = paint;
    paint();
    btn.addEventListener('click', (ev) => {
        ev.preventDefault();
        if (!unlocked) { unlock(); return; }   // 1º clique só libera o áudio (o navegador exige gesto)
        toggleMute();
    });
    slider.addEventListener('input', () => { setVolume(Number(slider.value) / 100); unlock(); });
}

export function initAudio() {
    installGesture();
    initControls();
    return audio;
}

export const audio = {
    init: initAudio, unlock, setTheme, getTheme, setVolume, toggleMute,
    isMuted, getVolume, attachBattleAudio, onBattleEvent, onBattleEnd,
    playCue, playHit, playHeal, playFaint, stopMusic
};

export default audio;
