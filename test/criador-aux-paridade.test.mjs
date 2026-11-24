// node test/criador-aux-paridade.test.mjs
// O criador de artefatos precisa oferecer TODOS os efeitos do criador de fichas,
// com casos especiais de serialização para funcionarem dentro de um auxiliar.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// DOM mínimo: só o que o script da página usa no carregamento.
const el = () => ({
    innerHTML: '', textContent: '', value: '', checked: false, hidden: false, disabled: false,
    selectedOptions: [{ textContent: 'Teste — algo' }],
    closest: () => ({ hidden: false }), insertAdjacentHTML() {}, addEventListener() {}, querySelector: () => el()
});
const cache = new Map();
globalThis.document = {
    getElementById(id) { if (!cache.has(id)) cache.set(id, el()); return cache.get(id); },
    querySelector() { return el(); }, addEventListener() {},
};
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {}, clear() {} };
globalThis.sessionStorage = globalThis.localStorage;

const { FX, toEffect, lerEfeitos, montar, lists } = await import('../js/pages/criador-aux.js');
const { normalize } = await import('../js/engine/effects.js');

const t = (name, fn) => { fn(); console.log('ok -', name); };

// Catálogo do criador de fichas lido direto do arquivo (ele mexe em muito mais DOM).
const fonte = readFileSync(new URL('../js/pages/criador.js', import.meta.url), 'utf8');
const bloco = fonte.slice(fonte.indexOf('const FX = {'), fonte.indexOf('const GROUPS ='));
const tiposFicha = new Set([...bloco.matchAll(/^    ([a-z_]+):\s*\{/gm)].map(m => m[1]));
const tiposAux = new Set(Object.keys(FX));
const faltam = [...tiposFicha].filter(x => !tiposAux.has(x));

t('criador-aux cobre todos os efeitos do criador de fichas', () => {
    assert.deepEqual(faltam, [], `faltam no aux: ${faltam.join(', ')}`);
    for (const extra of ['focus', 'efficiency', 'crit_resist', 'repel', 'flames', 'lifesteal', 'transform', 'transform_form', 'revert', 'revive']) {
        assert.ok(tiposAux.has(extra), `${extra} precisa estar no catálogo do aux`);
    }
});

t('efeitos básicos serializados pelo aux passam pelo normalize do motor', () => {
    for (const [type, d] of Object.entries(FX)) {
        if (['transform', 'transform_form', 'revert', 'summon', 'controle'].includes(type)) continue;
        const vals = Object.fromEntries(d.p.filter(p => !p.group).map(p => [
            p.key, p.t === 'chk' ? (p.def || false) : (p.def ?? (p.req ? 1 : ''))
        ]));
        if (type === 'damage' || type === 'flames' || type === 'bleed' || type === 'drain') vals.atkPercent = 20;
        if (type === 'heal_scaled') vals.percent = 20;
        if (type === 'weak' || type === 'stat' || type === 'stat_pct') vals.value = 5;
        if (type === 'lifesteal') vals.percent = 25;
        const e = toEffect(type, vals);
        assert.doesNotThrow(() => normalize(e), `${type}: ${JSON.stringify(e)}`);
    }
});

t('casos especiais: transformação total, parcial e reverter', () => {
    const total = toEffect('transform', { duration: 8, intoMode: 'fixed', into: 'char_08' });
    assert.equal(total.type, 'transform');
    assert.equal(total.into, 'char_08');
    assert.throws(() => toEffect('transform', { duration: 8, intoMode: 'fixed', into: '' }), /into/);
    assert.equal(toEffect('transform', { duration: 8, intoMode: 'front' }).intoMode, 'front');
    const parcial = toEffect('transform_form', {
        duration: 10, name: 'Oni', atk: 5, crit: '', mult_dealt: '1.5', types: 'Trevas, Fogo',
        tick_every: '2', tick_effects: JSON.stringify([{ type: 'damage', target: 'enemy', atkPercent: 10 }]),
        swap_slot: '1', swap_name: 'Garra', swap_type: 'dmg', swap_mult: '0.5', swap_hits: '2',
        swap_effects: JSON.stringify([{ type: 'vulnerable', target: 'enemy', duration: 4 }]),
        skillsJson: '', image: '', role: '', eva: '', mult_taken: '', mult_regen: '', flags: '',
        swap_cost: '', swap_critBonus: '', swap_aoe: false, swap_bruto: false, swap_brutoAtk: 25, swap_desc: ''
    });
    assert.equal(parcial.type, 'transform');
    assert.equal(parcial.form.name, 'Oni');
    assert.equal(parcial.form.stats.atk, 5);
    assert.equal(parcial.form.mult.dealt, 1.5);
    assert.deepEqual(parcial.form.types, ['Trevas', 'Fogo']);
    assert.equal(parcial.tickEveryMs, 2000);
    assert.equal(parcial.form.skills['1'].name, 'Garra');
    assert.equal(parcial.form.skills['1'].effects.length, 1);
    assert.deepEqual(toEffect('revert', {}), { type: 'revert', target: 'self' });
});

t('casos especiais: todos os modos de boneco', () => {
    for (const mode of ['assist', 'retaliate', 'volley', 'buff', 'shared']) {
        const base = { mode, name: 'Boneco', icon: '🪆', atkPercent: 50, value: 0, duration: 15, attacks: '',
            hp: mode === 'shared' ? 20 : '', every: 3, redirect: 0.5, share: 0.5,
            buff_stat: mode === 'buff' ? 'atk' : '', buff_value: mode === 'buff' ? 4 : '',
            buff_dealt: '', buff_taken: '', buff_regen: '' };
        const e = toEffect('summon', base);
        assert.equal(e.mode, mode, mode);
        assert.doesNotThrow(() => normalize(e), mode);
    }
    assert.throws(() => toEffect('summon', { mode: 'shared', hp: '' }), /Vida do boneco/);
    assert.throws(() => toEffect('summon', { mode: 'buff' }), /Concede buff/);
});

t('casos especiais: controle com janela/teto, dano não letal e veneno vazio', () => {
    const c = toEffect('controle', { pending: 0, maxCost: 60 });
    assert.equal(c.pending, 0);
    assert.equal(c.maxCost, 60);
    const d = toEffect('damage', { target: 'self', atkPercent: 20, value: '', min: '', aoe: false, nonlethal: true, pierce: false });
    assert.equal(d.nonlethal, true);
    const tox = toEffect('toxic', { value: '', duration: 5 });
    assert.equal('value' in tox, false, 'vazio não vira dano fixo 1');
    assert.equal(toEffect('lifesteal', { percent: 30 }).percent, 30);
});

t('round-trip: carregar efeitos e montar devolve os mesmos efeitos', () => {
    const originais = [
        { type: 'transform', target: 'self', duration: 8, intoMode: 'fixed', into: 'char_08' },
        { type: 'transform', target: 'self', duration: 10, form: {
            name: 'Oni', types: ['Trevas', 'Fogo'], stats: { atk: 5 }, mult: { dealt: 1.5 },
            skills: { '1': { name: 'Garra', cost: 20, type: 'dmg', mult: 0.5, hits: 2, critBonus: 0, critMult: 1,
                effects: [{ type: 'vulnerable', target: 'enemy', duration: 4 }], desc: '' } }
        }, tickEveryMs: 2000, tickEffects: [{ type: 'damage', target: 'enemy', atkPercent: 10 }] },
        { type: 'revert', target: 'self' },
        { type: 'revive', target: 'self', value: 30 },
        { type: 'summon', target: 'self', mode: 'buff', name: 'Boneco', icon: '🪆', atkPercent: 50,
            value: 0, duration: 15, every: 3, redirect: 0.5, share: 0.5, buff: { stats: { atk: 4 } } },
        { type: 'controle', target: 'enemy', pending: 0, maxCost: 60 },
        { type: 'flames', target: 'enemy', value: 3, atkPercent: 8, every: 1, duration: 6 },
        { type: 'repel', target: 'enemy', swapLock: 4 },
        { type: 'lifesteal', target: 'self', percent: 25 },
    ];
    const pulados = [];
    lerEfeitos('onUse', originais, pulados);
    assert.deepEqual(pulados, [], 'nenhum efeito foi ignorado ao carregar');
    assert.equal(lists.onUse.length, originais.length);
    const doc = globalThis.document;
    doc.getElementById('nome').value = 'Round Trip';
    doc.getElementById('id').value = 'round_trip';
    doc.getElementById('duracao').value = '18';
    doc.getElementById('carga').value = '50';
    const montado = montar();
    assert.equal(montado.passive.lifestealPercent, 25, 'roubo de vida virou passivo');
    assert.deepEqual(montado.onUse, originais.slice(0, -1), 'efeitos reconstruídos sem perda');
});

console.log('\nParidade do criador de auxiliares ok');
