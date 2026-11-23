// node test/status-timer.test.mjs — contagem de segundos dos efeitos nos selos do battle.
import assert from 'node:assert/strict';

// state.js lê sessionStorage no import; um minimo stub basta para testar só a formatação.
const store = {
    getItem: (k) => k === 'myPocketTeam' ? JSON.stringify([{}, {}, {}]) : null,
    setItem() {}, removeItem() {}
};
globalThis.sessionStorage = store;
globalThis.localStorage = store;
globalThis.alert = () => {};
globalThis.window = { location: { href: '' } };

const { toLegacyState } = await import('../js/game/view-state.js');
const { badgeHtml } = await import('../js/ui/ui-stage.js');

const mod = (key, left, extra = {}) => ({ key, tag: 'buff', left, flags: [], data: {}, ...extra });
const side = (mods) => ({
    active: 0, energy: 0, switchCd: 0, cast: null, charges: [], stats: { atk: 0, crit: 0, eva: 0 },
    mods, aux: null, struct: null, structs: [],
    team: [{ name: 'X', image: '', rarity: 'normal', role: 'X', types: ['Y'], atk: 10, crit: 0, eva: 0,
        skills: [], hp: 10, maxHp: 10, toxic: false, form: false, charges: [] }]
});
const snap = {
    time: 1, winner: null, bg: null, arena: null, fx: null, logs: [], cues: [], drops: [],
    a: side([
        mod('immortal', 6200), mod('haste', 4300), mod('guard', 2800),
        mod('protector', 1500, { data: { share: 0.5, reduce: 0.3 } }),
        mod('intangible', 900), mod('stun', 1200, { flags: ['stunned'] }), mod('revive', null)
    ]),
    b: side([])
};
const st = toLegacyState(JSON.parse(JSON.stringify(snap)), { a: { team: snap.a.team }, b: { team: snap.b.team } }).p1.status;

assert.equal(st.timers.immortal, 6200);
assert.equal(st.timers.haste, 4300);
assert.equal(st.timers.guard, 2800);
assert.equal(st.timers.protector, 1500);
assert.equal(st.timers.stunned, 1200, 'stunned usa o tempo do mod stun');
assert.equal(st.timers.revive, 0, 'duração infinita não vira contador');

const html = badgeHtml(st, {});
const has = (s) => assert.ok(html.includes(s), `falta: ${s} em ${html}`);
has('✨ IMORTAL <b class="cd">7s</b>');
has('⚡ PRESSA <b class="cd">5s</b>');
has('🛡️ GUARDA <b class="cd">3s</b>');
has('🛡️ PROTETOR 50% <b class="cd">2s</b>');
has('👻 INTANGÍVEL <b class="cd">1s</b>');
has('⛔ ATORDOADO <b class="cd">2s</b>');
assert.ok(html.includes('🔥 RENASCIMENTO') && !html.includes('RENASCIMENTO <b'), 'sem número no revive');

// o número acompanha o relógio da luta
snap.a.mods[0].left = 5100;
const st2 = toLegacyState(JSON.parse(JSON.stringify(snap)), { a: { team: snap.a.team }, b: { team: snap.b.team } }).p1.status;
assert.ok(badgeHtml(st2, {}).includes('✨ IMORTAL <b class="cd">6s</b>'));
console.log('status-timer ok:', html.replace(/<[^>]+>/g, '').trim());
