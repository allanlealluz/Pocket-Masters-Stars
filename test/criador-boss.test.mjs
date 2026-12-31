// node test/criador-boss.test.mjs
// Garante que o editor do Criador de Chefes (js/pages/boss-mechanics.js) abre e salva
// mecânicas e habilidades sem perder campos do motor, que a importação de mecânicas
// funciona e que a página tem todos os elementos usados pelo script.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { MECHANICS } from '../js/engine/mechanics.js';
import {
    MECHANIC_META, MECHANIC_FIELDS, mechanicFields, mechanicMeta, hasMechanicEffects,
    mechanicOptionsHtml, newMechanicCard, mechanicCardFromRaw, mechanicCardToRaw,
    describeMechanicCard, skillCardFromBoss, skillCardToBoss,
    fxCardsFromRaw, fxCardsToRaw
} from '../js/pages/boss-mechanics.js';
import { FX } from '../js/pages/fx-catalog.js';
import { ARCO_BOSS_FIGHTS, TRUE_FORMS, listStoryBosses } from '../js/data/story-bosses.js';

const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const json = (p) => JSON.parse(read(p));
const canon = (v) => {
    if (v === null || typeof v !== 'object') return JSON.stringify(v);
    if (Array.isArray(v)) return `[${v.map(canon).join(',')}]`;
    return `{${Object.keys(v).filter(k => v[k] !== undefined).sort()
        .map(k => `${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}`;
};
const t = (name, fn) => { fn(); console.log('ok -', name); };

t('todo tipo de mecânica tem metadados, campos e cartão novo válido', () => {
    const keys = Object.keys(MECHANICS);
    assert.ok(keys.length >= 31);
    const html = mechanicOptionsHtml();
    for (const key of keys) {
        assert.ok(MECHANIC_META[key], `metadados de "${key}"`);
        assert.ok(Array.isArray(MECHANIC_FIELDS[key]), `campos de "${key}"`);
        assert.equal(mechanicMeta(key).label !== key, true, `rótulo de "${key}"`);
        assert.ok(html.includes(`value="${key}"`), `seletor lista "${key}"`);
        const card = newMechanicCard(key);
        const info = describeMechanicCard(card, `Mecânica ${key}`);
        assert.equal(info.error, undefined, `cartão novo de "${key}": ${info.error || ''}`);
        assert.equal(mechanicCardToRaw(card).type, key);
        const fields = mechanicFields(key);
        if (fields.some(f => f.def !== undefined)) {
            assert.equal(Object.keys(mechanicCardToRaw(card)).length > 1, true, `"${key}" deveria explicitar padrões`);
        }
    }
});

t('round-trip: mecânicas de bosses.json e campeoes.json não mudam ao abrir e salvar', () => {
    let total = 0;
    for (const file of ['json/bosses.json', 'json/campeoes.json']) {
        for (const b of json(file)) {
            for (const raw of b.mechanics || []) {
                total++;
                const card = mechanicCardFromRaw(raw);
                assert.ok(card, `${file} ${b.id}: mecânica inválida`);
                const out = mechanicCardToRaw(card, `${b.id}/${raw.type}`);
                assert.equal(canon(out), canon(raw), `${file} ${b.id}: mecânica "${raw.type}" mudou`);
            }
        }
    }
    assert.ok(total >= 75, `esperava ao menos 75 mecânicas, veio ${total}`);
});

t('round-trip: habilidades (incluindo efeitos sem editor) não mudam ao abrir e salvar', () => {
    let total = 0;
    for (const file of ['json/bosses.json', 'json/campeoes.json']) {
        for (const b of json(file)) {
            for (const raw of b.skills || []) {
                total++;
                const card = skillCardFromBoss(raw);
                const out = skillCardToBoss(card, `${b.id}/${raw.name}`);
                assert.equal(canon(out), canon(raw), `${file} ${b.id}: habilidade "${raw.name}" mudou`);
            }
        }
    }
    assert.ok(total >= 80, `esperava ao menos 80 habilidades, veio ${total}`);
});

t('efeitos sem editor ficam no plano, na posição original, e sobrevivem a reordenar', () => {
    const raw = {
        name: 'Teste', cost: 10, type: 'dmg', mult: 1, hits: 1, critBonus: 0, critMult: 1,
        effects: [
            { type: 'stun', duration: 2, target: 'enemy' },
            { type: 'energylock', duration: 3, target: 'enemy' },
            { type: 'vulnerable', mult: 1.5, duration: 4, target: 'enemy' }
        ]
    };
    const card = skillCardFromBoss(raw);
    assert.equal(card.vals.effects.length, 2, 'só os efeitos com cartão viram cartões');
    assert.equal(card.extra._effectPlan.length, 3, 'plano guarda os três espaços');
    assert.deepEqual(skillCardToBoss(card).effects.map(e => e.type), ['stun', 'energylock', 'vulnerable']);
    card.vals.effects = [card.vals.effects[1], card.vals.effects[0]];
    assert.deepEqual(skillCardToBoss(card).effects.map(e => e.type), ['vulnerable', 'energylock', 'stun']);
    assert.equal(card.extra._effectPlan.some(s => s.raw?.type === 'energylock'), true);
    // A mecânica também preserva efeitos crus que o catálogo não conhece.
    const mraw = {
        type: 'pulse', every: 10, effects: [
            { type: 'energylock', duration: 2, target: 'enemy' },
            { type: 'stun', duration: 1, target: 'enemy' }
        ]
    };
    const mcard = mechanicCardFromRaw(mraw);
    assert.equal(mcard.fx.length, 1);
    const mplan = fxCardsFromRaw(mraw.effects);
    assert.equal(fxCardsToRaw(mplan.cards, mplan.plan).length, 2);
    assert.equal(canon(mechanicCardToRaw(mcard)), canon(mraw));
});

t('campos avançados: extras são preservados e JSON inválido bloqueia salvar', () => {
    const rawSkill = {
        name: 'Canalizada', cost: 20, type: 'dmg', mult: 2, hits: 1, critBonus: 0, critMult: 1,
        cooldown: 3, channel: true, effects: [{ type: 'stun', duration: 1, target: 'enemy' }]
    };
    const card = skillCardFromBoss(rawSkill);
    assert.equal(card.extra.cooldown, 3);
    assert.equal(skillCardToBoss(card).cooldown, 3);
    assert.equal('_effectPlan' in skillCardToBoss(card), false, 'chaves internas não vazam para o chefe');
    card._extraError = 'JSON inválido';
    assert.throws(() => skillCardToBoss(card), /JSON inválido/);

    const rawMech = { type: 'armor', reduction: 40, customFlag: true, nested: { a: [1, 2] } };
    const mcard = mechanicCardFromRaw(rawMech);
    assert.equal(mcard.extra.customFlag, true);
    assert.equal(mcard.extra.nested.a[1], 2);
    assert.equal(canon(mechanicCardToRaw(mcard)), canon(rawMech));
    mcard._extraError = 'quebrado';
    assert.throws(() => mechanicCardToRaw(mcard), /quebrado/);
    assert.equal(describeMechanicCard(mcard).error.includes('quebrado'), true);
});

t('chefes do Modo História podem ser puxados: 29 fichas válidas e importáveis', () => {
    const catalog = [...json('json/personagens.json'), ...json('json/npcs.json')];
    const list = listStoryBosses(catalog);
    const cap1 = Object.values(ARCO_BOSS_FIGHTS).reduce((n, fights) => n + Object.keys(fights).length, 0);
    assert.equal(list.length, cap1 + Object.keys(TRUE_FORMS).length);
    assert.equal(list.filter(s => s.chapter === 1).length, cap1);
    assert.equal(list.filter(s => s.chapter === 2).length, Object.keys(TRUE_FORMS).length);
    assert.equal(new Set(list.map(s => s.key)).size, list.length, 'chaves únicas');
    assert.equal(new Set(list.map(s => s.card.id)).size, list.length, 'ids de ficha únicos');
    let mechCount = 0, skillCount = 0;
    for (const s of list) {
        assert.ok(s.title && s.worldId, `${s.key}: metadados`);
        assert.ok(s.card?.skills?.length, `${s.key}: habilidades`);
        assert.ok(s.card?.mechanics?.length, `${s.key}: mecânicas`);
        for (const raw of s.card.mechanics) {
            mechCount++;
            const card = mechanicCardFromRaw(raw);
            assert.ok(card, `${s.key}/${raw.type}: cartão`);
            assert.equal(describeMechanicCard(card, raw.type).error, undefined,
                `${s.key}/${raw.type}: ${describeMechanicCard(card, raw.type).error || ''}`);
            assert.equal(mechanicCardToRaw(card).type, raw.type);
        }
        for (const raw of s.card.skills) {
            skillCount++;
            const out = skillCardToBoss(skillCardFromBoss(raw));
            assert.equal(out.name, raw.name, `${s.key}/${raw.name}`);
        }
    }
    assert.ok(mechCount >= 100, `mecânicas do Modo História: ${mechCount}`);
    assert.ok(skillCount >= 80, `habilidades do Modo História: ${skillCount}`);
    const asmo = list.find(s => s.card.id === 'true_asmotheus');
    const pact = asmo?.card.mechanics.find(m => m.type === 'mirrorPact');
    assert.ok(Array.isArray(pact?.intoPool) && pact.intoPool.length > 0,
        'mirrorPact da forma verdadeira recebe o pool de personagens jogáveis');
});

t('página e script do Criador de Chefes estão coerentes', () => {
    const html = read('pages/criador-boss.html');
    const js = read('js/pages/criador-boss.js');
    const css = read('CSS/criador-boss.css');
    const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]));
    const used = new Set([...js.matchAll(/\$\('([^']+)'\)/g)].map(m => m[1]));
    for (const id of used) assert.ok(ids.has(id), `HTML não tem #${id} usado pelo script`);
    for (const id of ['existente', 'importBoss', 'importList', 'btnImportAll', 'mechanicsBox', 'lista', 'btnReload']) {
        assert.ok(ids.has(id), `faltou #${id}`);
    }
    assert.equal(/\$\('mechanics'\)/.test(js), false, 'não usa mais o campo antigo #mechanics');
    assert.match(html, /<script type="module" src="js\/pages\/criador-boss\.js"><\/script>/);
    assert.match(js, /await requireAdmin\(\)/, 'exige admin antes de carregar');
    assert.match(js, /carregarLista\(\);\s*$/, 'carrega a lista ao iniciar');
    assert.match(js, /loadChefes\(\)/, 'recarregar lista busca os chefes no banco');
    assert.match(js, /autoBossId/, 'gera id com prefixo');
    assert.match(js, /listStoryBosses/, 'puxa os chefes do Modo História');
    assert.match(js, /carregarStoryBoss\(/, 'carrega chefe do Modo História como base');
    assert.match(js, /storyRef\(/, 'agrupa chefes cadastrados e do Modo História nos seletores');
    assert.match(js, /findStoryBossOverride/, 'carrega a versão salva do chefe da História, se existir');
    assert.match(js, /storyBossDocId/, 'salva no id canônico story_<chave>');
    assert.match(js, /activeStoryKey/, 'mantém a chave da História ao editar/salvar');
    assert.match(js, /storyKey: activeStoryKey/, 'grava storyKey no documento do chefe da História');
    assert.match(js, /salvo e aplicado no Modo História/, 'avisa que a edição vale no Modo História');
    assert.match(html, /id="storyLock"/, 'mostra o aviso de id travado para chefe da História');
    assert.match(html, /Modo História/, 'interface avisa que aceita chefes do Modo História');
    assert.match(css, /\.import-chip\.is-added/);
    assert.match(css, /\.pv-list li\.pv-err/);
    assert.ok(FX && Object.keys(FX).length > 0);
});

console.log('criador-boss: tudo ok');
