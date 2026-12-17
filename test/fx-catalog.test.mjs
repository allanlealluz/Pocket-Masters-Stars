// node test/fx-catalog.test.mjs
// O catálogo compartilhado (js/pages/fx-catalog.js) precisa ser idêntico ao catálogo
// do criador principal e conseguir montar/validar/recarregar todos os efeitos,
// inclusive os aninhados (`fxlist`) e a Invocação completa (`invoke`).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
    FX, GROUPS, FX_OPTIONS, SKILL_TYPES, SKILL_WHENS, SKILL_PARAMS,
    toEffect, toInvokeEffect, fxFromEffectRaw, newFx, newSkillCard, skillCardFromRaw,
    skillCardToEngine, defaultVals, descOf, isSelfDmg, isParamVisible,
    skillSummary, ownerSkillSummary, invokePreviewHtml,
    resolveFxCard, resolveFxList, resolveFxParent
} from '../js/pages/fx-catalog.js';
import { normalize } from '../js/engine/effects.js';

const t = (name, fn) => { fn(); console.log('ok -', name); };
const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');

// Lê o literal `const FX = { ... }` do criador principal sem executar a página.
const fonte = read('js/pages/criador.js');
const bloco = fonte.slice(fonte.indexOf('const FX = {'), fonte.indexOf('const GROUPS ='));
const prelude = `
const N = (key, label, def, o = {}) => ({ key, label, t: 'num', def, ...o });
const S = (key, label, options, def) => ({ key, label, t: 'sel', options, def });
const X = (key, label, def, o = {}) => ({ key, label, t: 'txt', def, ...o });
const C = (key, label) => ({ key, label, t: 'chk', def: false });
const DUR = (def) => N('duration', 'Duração (s)', def, { req: true });
const TG = S('target', 'Alvo', [['self', 'Em si'], ['enemy', 'No inimigo']], 'self');
const TGE = S('target', 'Alvo', [['self', 'Em si'], ['enemy', 'No inimigo']], 'enemy');
const A = (key, label, def = '') => ({ key, label, t: 'area', def });
const CURA_BASE = [['atk', 'ATK de quem usa'], ['self', 'Vida máxima de quem usa'], ['target', 'Vida máxima de quem recebe']];
`;
const FX_MAIN = new Function(prelude + bloco + '\nreturn FX;')();
// O criador principal guarda alguns acentos antigos como "?" (mojibake). Ignora
// acentos/símbolos na comparação: a estrutura (chaves, tipos, opções) é o que importa.
const plain = (v) => {
    if (typeof v === 'string') return v.replace(/[^\x20-\x7E]/g, '').replace(/\?+/g, '');
    if (Array.isArray(v)) return v.map(plain);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)]));
    return v;
};

t('fx-catalog tem exatamente os mesmos efeitos/parâmetros do criador principal', () => {
    assert.deepEqual(Object.keys(FX), Object.keys(FX_MAIN));
    for (const type of Object.keys(FX_MAIN)) {
        assert.deepEqual(plain(FX[type]), plain(FX_MAIN[type]), `catálogo difere em "${type}"`);
    }
    assert.ok(FX.invoke, 'invocação completa disponível');
    assert.ok(FX.transform_form.p.some(p => p.t === 'fxlist'), 'transformação parcial aceita listas aninhadas');
    assert.equal(GROUPS.length > 0, true);
    assert.match(FX_OPTIONS, /value="invoke"/);
    assert.doesNotMatch(FX_OPTIONS, /value="heal_team"/, 'legados continuam fora da lista de adição');
});

t('todos os efeitos normais montam, normalizam, descrevem e voltam para cartão', () => {
    for (const [type, d] of Object.entries(FX)) {
        if (['transform', 'transform_form', 'revert', 'summon', 'controle', 'invoke'].includes(type)) continue;
        const vals = defaultVals(type);
        if (type === 'damage' || type === 'flames' || type === 'bleed' || type === 'drain') vals.atkPercent = 20;
        if (type === 'heal_scaled') vals.percent = 20;
        if (type === 'weak' || type === 'stat' || type === 'stat_pct') vals.value = 5;
        const e = toEffect(type, vals);
        assert.doesNotThrow(() => normalize(e), `${type}: ${JSON.stringify(e)}`);
        const card = fxFromEffectRaw(e);
        assert.ok(card, `sem cartão de volta para "${type}"`);
        // "drain" sem dano fixo/% do ATK vira roubo de vida no normalize (alias legado).
        assert.equal(card.type, type === 'drain' ? 'lifesteal' : type);
        assert.doesNotMatch(descOf(card), /^⚠️/, `${type} deveria descrever sem erro`);
    }
});

t('novo cartão começa com os valores padrão e sem referência compartilhada', () => {
    const a = newFx('transform_form');
    const b = newFx('transform_form');
    a.vals.tick_effects.push(newFx('vulnerable'));
    assert.equal(b.vals.tick_effects.length, 0, 'lista aninhada não pode ser compartilhada');
    assert.equal(a.vals.duration, 10);
    const inv = newFx('invoke');
    assert.equal(inv.type, 'invoke');
    assert.equal(inv.vals.skillsMode, 'clone');
    assert.equal(inv.vals.energyMode, 'own');
    assert.ok(Array.isArray(inv.vals.skills));
    assert.ok(!('skillsJson' in inv.vals), 'invocação não usa mais JSON de habilidades');
    const inv2 = newFx('invoke');
    inv.vals.skills.push(newSkillCard());
    assert.equal(inv2.vals.skills.length, 0, 'slots de habilidade não podem ser compartilhados');
    assert.equal(inv.vals.skills[0].isSkill, true);
});

t('só dano em si mesmo é marcado como self-dmg', () => {
    const self = { type: 'damage', vals: { ...defaultVals('damage'), target: 'self' } };
    const foe = { type: 'damage', vals: { ...defaultVals('damage'), target: 'enemy' } };
    assert.equal(isSelfDmg(self), true);
    assert.equal(isSelfDmg(foe), false);
});

t('transform total, parcial e reverter', () => {
    const total = toEffect('transform', { duration: 8, intoMode: 'fixed', into: 'char_08' });
    assert.equal(total.type, 'transform');
    assert.equal(total.into, 'char_08');
    assert.throws(() => toEffect('transform', { duration: 8, intoMode: 'fixed', into: '' }), /into/);
    assert.equal(toEffect('transform', { duration: 8, intoMode: 'front' }).intoMode, 'front');
    assert.deepEqual(toEffect('revert', {}), { type: 'revert', target: 'self' });

    const vals = defaultVals('transform_form');
    vals.duration = 10;
    vals.name = 'Oni';
    vals.atk = 5;
    vals.mult_dealt = '1.5';
    vals.types = 'Trevas, Fogo';
    vals.tick_every = '2';
    vals.tick_effects = [{ type: 'damage', vals: { ...defaultVals('damage'), target: 'enemy', atkPercent: 10 } }];
    vals.swap_slot = '1';
    vals.swap_name = 'Garra';
    vals.swap_type = 'dmg';
    vals.swap_mult = '0.5';
    vals.swap_hits = '2';
    vals.swap_effects = [{ type: 'vulnerable', vals: { ...defaultVals('vulnerable'), duration: 4 } }];
    const parcial = toEffect('transform_form', vals);
    assert.equal(parcial.type, 'transform');
    assert.equal(parcial.form.name, 'Oni');
    assert.equal(parcial.form.stats.atk, 5);
    assert.equal(parcial.form.mult.dealt, 1.5);
    assert.deepEqual(parcial.form.types, ['Trevas', 'Fogo']);
    assert.equal(parcial.tickEveryMs, 2000);
    assert.equal(parcial.tickEffects[0].type, 'damage');
    assert.equal(parcial.form.skills['1'].name, 'Garra');
    assert.equal(parcial.form.skills['1'].effects[0].type, 'vulnerable');
    assert.doesNotThrow(() => normalize(parcial));

    const card = fxFromEffectRaw(parcial);
    assert.equal(card.type, 'transform_form');
    assert.equal(card.vals.tick_effects.length, 1);
    assert.equal(card.vals.tick_effects[0].type, 'damage');
    assert.equal(card.vals.tick_effects[0].vals.atkPercent, 10);
    assert.equal(card.vals.swap_effects.length, 1);
    assert.equal(card.vals.swap_effects[0].type, 'vulnerable');
    assert.equal(card.vals.swap_effects[0].vals.duration, 4);
    const refeito = toEffect(card.type, card.vals);
    assert.equal(refeito.tickEveryMs, 2000);
    assert.equal(refeito.tickEffects[0].atkPercent, 10);
    assert.equal(refeito.form.skills['1'].effects[0].type, 'vulnerable');
    assert.doesNotThrow(() => normalize(refeito));
});

t('todos os modos de boneco', () => {
    for (const mode of ['assist', 'retaliate', 'volley', 'buff', 'shared']) {
        const vals = defaultVals('summon');
        vals.mode = mode;
        if (mode === 'shared') vals.hp = 20;
        if (mode === 'buff') { vals.buff_stat = 'atk'; vals.buff_value = 4; }
        const e = toEffect('summon', vals);
        assert.equal(e.mode, mode);
        assert.doesNotThrow(() => normalize(e), mode);
    }
    assert.throws(() => toEffect('summon', { ...defaultVals('summon'), mode: 'shared', hp: '' }), /Vida do boneco/);
    assert.throws(() => toEffect('summon', { ...defaultVals('summon'), mode: 'buff' }), /Concede buff/);
});

t('invocação: clone, custom com slots e golpe básico com critérios e energia', () => {
    const clone = toEffect('invoke', { ...defaultVals('invoke'), assist: true, retaliate: true });
    assert.equal(clone.type, 'invoke');
    assert.equal(clone.skillsMode, 'clone');
    assert.deepEqual(clone.criteria, { assist: true, retaliate: true, autonomous: false, support: false });
    assert.equal(clone.energyMode, 'own');
    assert.equal(clone.cloneUses, 1);
    assert.doesNotThrow(() => normalize(clone));
    const cCard = fxFromEffectRaw(clone);
    assert.equal(cCard.type, 'invoke');
    assert.equal(cCard.vals.assist, true);
    assert.equal(cCard.vals.retaliate, true);
    assert.equal(cCard.vals.support, false);
    assert.equal(cCard.vals.skillsMode, 'clone');
    assert.doesNotMatch(descOf(cCard), /^⚠️/);
    assert.match(descOf(cCard), /60% do multiplicador/);
    assert.match(descOf(cCard), /1 uso\(s\) por habilidade/);

    const sk = newSkillCard();
    sk.vals.name = 'Golpe';
    sk.vals.cost = 10;
    sk.vals.mult = 1.5;
    sk.vals.hits = 2;
    sk.vals.critBonus = 10;
    sk.vals.aoe = true;
    sk.vals.bruto = true;
    sk.vals.brutoAtk = 35;
    sk.vals.uses = 2;
    sk.vals.when = 'assist';
    sk.vals.desc = 'Rajada';
    sk.vals.effects.push({ type: 'vulnerable', vals: { ...defaultVals('vulnerable'), duration: 4 } });
    const custom = toEffect('invoke', {
        ...defaultVals('invoke'), skillsMode: 'custom', skills: [sk],
        autonomous: true, energyMode: 'owner', energyMax: 80, energyRegen: 4, energyStart: 30,
        cloneMult: 0.5, cloneUses: 0
    });
    assert.equal(custom.skillsMode, 'custom');
    assert.equal(custom.skills.length, 1);
    assert.equal(custom.skills[0].name, 'Golpe');
    assert.equal(custom.skills[0].mult, 1.5);
    assert.equal(custom.skills[0].hits, 2);
    assert.equal(custom.skills[0].critBonus, 10);
    assert.equal(custom.skills[0].aoe, true);
    assert.equal(custom.skills[0].bruto, true);
    assert.equal(custom.skills[0].brutoAtk, 0.35);
    assert.equal(custom.skills[0].uses, 2);
    assert.equal(custom.skills[0].when, 'assist');
    assert.equal(custom.skills[0].effects[0].type, 'vulnerable');
    assert.equal(custom.autonomous, undefined);
    assert.equal(custom.criteria.autonomous, true);
    assert.equal(custom.energyMode, 'owner');
    assert.equal(custom.energyStart, 30);
    assert.equal(custom.cloneUses, 0);
    assert.doesNotThrow(() => normalize(custom));
    const xCard = fxFromEffectRaw(normalize(custom));
    assert.equal(xCard.vals.skillsMode, 'custom');
    assert.equal(xCard.vals.skills.length, 1);
    assert.equal(xCard.vals.skills[0].isSkill, true);
    assert.equal(xCard.vals.skills[0].vals.name, 'Golpe');
    assert.equal(xCard.vals.skills[0].vals.cost, 10);
    assert.equal(xCard.vals.skills[0].vals.mult, 1.5);
    assert.equal(xCard.vals.skills[0].vals.bruto, true);
    assert.equal(xCard.vals.skills[0].vals.brutoAtk, 35);
    assert.equal(xCard.vals.skills[0].vals.uses, 2);
    assert.equal(xCard.vals.skills[0].vals.when, 'assist');
    assert.equal(xCard.vals.skills[0].vals.effects.length, 1);
    assert.equal(xCard.vals.skills[0].vals.effects[0].type, 'vulnerable');
    assert.equal(xCard.vals.skills[0].vals.effects[0].vals.duration, 4);
    assert.equal(xCard.vals.autonomous, true);
    assert.equal(xCard.vals.energyMode, 'owner');
    assert.equal(xCard.vals.cloneUses, 0);
    assert.doesNotMatch(descOf(xCard), /^⚠️/);
    assert.match(descOf(xCard), /Golpe/);
    assert.ok(skillSummary(xCard.vals.skills[0]).includes('Golpe'));
    assert.ok(ownerSkillSummary({ name: 'Raio', type: 'dmg', cost: 15, mult: 1.2, hits: 2, effects: [] }).includes('Raio'));
    // O cartão recarregado remonta o mesmo efeito de motor.
    const recarregado = toEffect('invoke', xCard.vals);
    assert.equal(recarregado.skills[0].name, 'Golpe');
    assert.equal(recarregado.skills[0].effects[0].type, 'vulnerable');
    assert.equal(skillCardFromRaw(skillCardToEngine(sk)).vals.name, 'Golpe');

    const basic = toEffect('invoke', { ...defaultVals('invoke'), skillsMode: 'basic', support: true });
    assert.equal(basic.skillsMode, 'basic');
    assert.equal(basic.criteria.support, true);
    assert.doesNotThrow(() => normalize(basic));
    assert.match(descOf(fxFromEffectRaw(basic)), /golpe básico/);

    // Custom sem nenhuma habilidade cai no golpe básico (sem erro).
    const vazio = toEffect('invoke', { ...defaultVals('invoke'), skillsMode: 'custom' });
    assert.equal(vazio.skills, undefined);
    assert.doesNotThrow(() => normalize(vazio));
    assert.match(descOf(fxFromEffectRaw(vazio)), /golpe básico/);
    assert.throws(() => toEffect('invoke', { ...defaultVals('invoke'), skillsMode: 'custom', skills: [newSkillCard()] }), /nome da habilidade/);

    // Compatibilidade: dados antigos ainda podem trazer skills em JSON.
    const legado = toEffect('invoke', {
        ...defaultVals('invoke'), skillsMode: 'custom',
        skillsJson: JSON.stringify([{ name: 'Golpe', cost: 10, type: 'dmg', mult: 1, hits: 1, effects: [] }])
    });
    assert.equal(legado.skills.length, 1);
    assert.equal(legado.skills[0].name, 'Golpe');
    assert.throws(() => toEffect('invoke', { ...defaultVals('invoke'), skillsMode: 'custom', skillsJson: '{nope' }), /JSON/);
    assert.throws(() => toEffect('invoke', { ...defaultVals('invoke'), hp: '' }), /Vida da invocação/);
});

t('invocação: campos condicionais, prévia e caminhos genéricos', () => {
    const p = Object.fromEntries(FX.invoke.p.map(x => [x.key, x]));
    assert.equal(p.skills.t, 'skills');
    assert.ok(!('skillsJson' in p), 'menu de invocação não pede JSON');
    const find = (key) => SKILL_PARAMS.find(x => x.key === key);
    const vals = { ...defaultVals('invoke') };
    assert.equal(isParamVisible(p.skills, vals), false);
    assert.equal(isParamVisible(p.skills, { ...vals, skillsMode: 'custom' }), true);
    assert.equal(isParamVisible(p.cloneMult, vals), true);
    assert.equal(isParamVisible(p.cloneMult, { ...vals, skillsMode: 'custom' }), false);
    assert.equal(isParamVisible(p.energyMax, vals), true);
    assert.equal(isParamVisible(p.energyMax, { ...vals, energyMode: 'owner' }), false);
    assert.equal(isParamVisible(p.every, vals), false);
    assert.equal(isParamVisible(p.every, { ...vals, autonomous: true }), true);
    assert.equal(isParamVisible(p.every, { ...vals, support: true }), true);
    assert.equal(isParamVisible(find('uses'), {}), true);
    assert.equal(isParamVisible(find('hits'), { type: 'dmg' }), true);
    assert.equal(isParamVisible(find('hits'), { type: 'heal' }), false);
    assert.equal(SKILL_TYPES.length, 4);
    assert.equal(SKILL_WHENS.length, 5);

    const owner = [
        { name: 'Bola de Fogo', type: 'dmg', cost: 10, mult: 1.5, hits: 2, effects: [] },
        { name: 'Cura', type: 'heal', cost: 8, mult: 1, effects: [] }
    ];
    const previewClone = invokePreviewHtml({ ...vals, skillsMode: 'clone', cloneMult: 0.6, cloneUses: 2 }, owner);
    assert.match(previewClone, /Bola de Fogo/);
    assert.match(previewClone, /Cura/);
    assert.match(previewClone, /60%/);
    assert.match(previewClone, /2 uso/);
    assert.match(invokePreviewHtml({ ...vals, skillsMode: 'clone' }, null), /sem Despertar\/Transcendência/);
    assert.match(invokePreviewHtml({ ...vals, skillsMode: 'basic' }, owner), /Só golpe básico/);
    const sk = newSkillCard(); sk.vals.name = 'Lança';
    assert.match(invokePreviewHtml({ ...vals, skillsMode: 'custom', skills: [sk] }, owner), /Habilidades próprias \(1\)/);

    const root = [newFx('invoke')];
    root[0].vals.skillsMode = 'custom';
    root[0].vals.skills = [newSkillCard()];
    root[0].vals.skills[0].vals.effects = [newFx('vulnerable')];
    assert.equal(resolveFxCard(root, '0'), root[0]);
    assert.equal(resolveFxCard(root, '0/skills/0/effects/0').type, 'vulnerable');
    assert.equal(resolveFxList(root, '0/skills').length, 1);
    assert.equal(resolveFxList(root, '0/skills/0/effects').length, 1);
    const parent = resolveFxParent(root, '0/skills/0/effects/0');
    assert.equal(parent.index, 0);
    parent.list.splice(0, 1);
    assert.equal(root[0].vals.skills[0].vals.effects.length, 0);
});

t('criadores usam slots de habilidade com prévia (sem JSON de habilidades na invocação)', () => {
    const js = read('js/pages/criador.js');
    const aux = read('js/pages/criador-aux.js');
    const transc = read('js/pages/criador-transcendencia.js');
    const tela = read('pages/criador-transcendencia.html');
    for (const [nome, src] of [['principal', js], ['auxiliar', aux], ['Transcendência', transc]]) {
        assert.match(src, /newSkillCard/, `${nome}: sem cartão estruturado de habilidade`);
        assert.match(src, /invokePreviewHtml/, `${nome}: sem prévia do que a invocação faz`);
        assert.match(src, /data-fxaddskill/, `${nome}: sem botão de adicionar habilidade`);
        assert.match(src, /data-fxpath/, `${nome}: sem caminho genérico de edição`);
        assert.match(src, /data-fxkey/, `${nome}: sem chave genérica de edição`);
        assert.match(src, /isParamVisible/, `${nome}: sem campos condicionais`);
        assert.doesNotMatch(src, /Skills próprias \(JSON\)/, `${nome}: invocação não deve pedir JSON de habilidades`);
    }
    assert.match(aux, /from '\.\/fx-catalog\.js'/);
    assert.match(transc, /SKILL_PARAMS/);
    assert.match(tela, /\.fx-preview/);
    assert.match(tela, /\.fx-skill-card/);
});

t('criador de Transcendência usa o catálogo completo e aceita efeitos aninhados', () => {
    const js = read('js/pages/criador-transcendencia.js');
    assert.match(js, /FX_TYPES\s*=\s*FX/);
    assert.match(js, /from '\.\/fx-catalog\.js'/);
    assert.match(js, /toEffect\(card\.type, card\.vals/);
    assert.match(js, /fxFromEffectRaw/);
    assert.match(js, /data-fxadd/);
    assert.match(js, /fx-sublist/);
    assert.doesNotMatch(js, /const FX_TYPES = \{/, 'não usa mais a lista reduzida de efeitos');
    assert.doesNotMatch(js, /fx-list \.fx-row\)\]\.map\(buildFx\)/, 'não lê mais os efeitos do DOM');
});

console.log('fx-catalog: tudo ok');
