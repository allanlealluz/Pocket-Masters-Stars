// node test/team-buffs.test.mjs — efeitos "self" marcados com `team: true` valem para TODO o time,
// inclusive a reserva (correção da skill do Astral Clérigo, que gravou tudo como "self" no banco).
import assert from 'node:assert/strict';
import { Battle } from '../js/engine/battle.js';
import { normalize } from '../js/engine/effects.js';
import { describeEffect } from '../js/engine/describe.js';

const S = (name, cost, type, mult, hits, effects = [], extra = {}) =>
    ({ name, cost, type, mult, hits, critBonus: 0, critMult: 1, effects, ...extra });
const F = (id, name, hp, atk, skills) =>
    ({ id, name, rarity: 'normal', role: 'Lutador', types: ['Neutro'], image: '', hp, maxHp: hp, atk, crit: 0, eva: 0, skills });
const fx = (type, o = {}) => normalize({ type, target: 'self', ...o });
const fill = (b, side) => { b.player(side).energy = 100; };
const t = (name, fn) => { fn(); console.log('ok -', name); };

// --- 1) revive de time: marca pessoal em TODOS os lutadores, inclusive a reserva ---
t('revive de time marca a reserva e devolve cada um ao cair', () => {
    const A1 = F('a1', 'Papaco', 80, 10, [S('Renascimento de equipe', 0, 'buff', 0, 0, [fx('revive', { team: true, value: 50 })])]);
    const A2 = F('a2', 'Sisori', 90, 10, []);
    const B = F('b', 'Carrasco', 999, 30, [S('Aniquilar', 10, 'dmg', 10, 1, [], { aoe: true })]);
    const b = new Battle([A1, A2], [B]);
    fill(b, 'a'); fill(b, 'b');
    b.useSkill('a', 0);                                    // frente marca o time inteiro
    const marks = b.player('a').mods.filter(m => m.key === 'revive');
    assert.equal(marks.length, 2, 'uma marca por lutador');
    assert.deepEqual(marks.map(m => m.owner).sort(), [0, 1]);
    assert.equal(b.player('a').active, 0, 'o lutador da frente continua na frente');

    b.useSkill('b', 0);                                    // área fatal nos dois
    assert.ok(b.player('a').team[0].alive && b.player('a').team[1].alive, 'os dois renascem');
    assert.equal(b.player('a').team[0].hp, 40);
    assert.equal(b.player('a').team[1].hp, 45);
    assert.equal(b.player('a').active, 0, 'front preservado após a aplicação');
});

// --- 2) revive sem `team` também marca o time inteiro (marca por lutador) ---
t('revive sem team marca todos os lutadores vivos', () => {
    const A1 = F('a1', 'Papaco', 80, 10, [S('Renascimento', 0, 'buff', 0, 0, [fx('revive', { value: 50 })])]);
    const A2 = F('a2', 'Sisori', 90, 10, []);
    const B = F('b', 'Carrasco', 999, 30, [S('Aniquilar', 10, 'dmg', 10, 1, [], { aoe: true })]);
    const b = new Battle([A1, A2], [B]);
    fill(b, 'a'); fill(b, 'b');
    b.useSkill('a', 0);
    const marks = b.player('a').mods.filter(m => m.key === 'revive');
    assert.equal(marks.length, 2, 'uma marca por lutador, mesmo sem team:true na ficha');
    assert.deepEqual(marks.map(m => m.owner).sort(), [0, 1]);
    assert.ok(marks.every(m => m.team === false), 'a marca é pessoal: checkRevives procura owner === índice');
    b.useSkill('b', 0);
    assert.ok(b.player('a').team[0].alive, 'o da frente renasce');
    assert.ok(b.player('a').team[1].alive, 'a reserva também renasce');
});

// --- 3) intangível de time: a reserva também não pode ser atingida ---
t('intangível de time cobre a reserva (dano direto e área)', () => {
    const A1 = F('a1', 'Papaco', 80, 10, [S('Fantasma de equipe', 0, 'buff', 0, 0, [fx('intangible', { team: true, duration: 10 })])]);
    const A2 = F('a2', 'Sisori', 90, 10, []);
    const B = F('b', 'Carrasco', 999, 30, [S('Aniquilar', 10, 'dmg', 10, 1, [], { aoe: true })]);
    const b = new Battle([A1, A2], [B]);
    fill(b, 'a'); fill(b, 'b');
    b.useSkill('a', 0);
    assert.ok(b.player('a').isIntangible(b.player('a').team[0]), 'frente intangível');
    assert.ok(b.player('a').isIntangible(b.player('a').team[1]), 'reserva intangível');

    b.useSkill('b', 0);
    assert.equal(b.player('a').team[0].hp, 80, 'frente intacta');
    assert.equal(b.player('a').team[1].hp, 90, 'reserva intacta');
    assert.equal(b.winner, null);
});

// --- 4) immortal de time: a reserva sobrevive a golpe fatal ---
t('imortalidade de time salva a reserva', () => {
    const A1 = F('a1', 'Papaco', 80, 10, [S('Imortalidade de equipe', 0, 'buff', 0, 0, [fx('immortal', { team: true, duration: 20 })])]);
    const A2 = F('a2', 'Sisori', 90, 10, []);
    const B = F('b', 'Carrasco', 999, 30, [S('Aniquilar', 10, 'dmg', 10, 1, [], { aoe: true })]);
    const b = new Battle([A1, A2], [B]);
    fill(b, 'a'); fill(b, 'b');
    b.useSkill('a', 0);
    assert.equal(b.player('a').mods.filter(m => m.key === 'immortal').length, 2);
    b.useSkill('b', 0);
    assert.equal(b.player('a').team[0].hp, 1);
    assert.equal(b.player('a').team[1].hp, 1);
});

// --- 5) o patinho do banco é corrigido na leitura, sem escrita no Firestore ---
t('catálogo marca team na skill do Astral Clérigo (sem escrever no banco)', async () => {
    const { readFile } = await import('node:fs/promises');
    const skill = {
        name: 'Para os que cairam eu estarei aqui', cost: 70, type: 'buff', mult: 0, hits: 0,
        effects: [
            { type: 'revive', target: 'self', value: 50 },
            { type: 'immortal', target: 'self', duration: 20 },
            { type: 'cleanse', target: 'self' },
            { type: 'protector_inverse', target: 'self', duration: 15, share: 0.75 },
        ],
    };
    const original = [{ id: 'astral_clerigo', name: 'Astral Clérigo', skills: [skill] }];
    const realFetch = globalThis.fetch;
    globalThis.fetch = async (url) => ({
        ok: true,
        json: async () => url.includes('personagens')
            ? [...JSON.parse(await readFile(url, 'utf8')), ...structuredClone(original)]
            : JSON.parse(await readFile(url, 'utf8')),
    });
    let list;
    try {
        const { getCharacters } = await import('../js/data/catalog.js');
        ({ list } = await getCharacters());
    } finally { globalThis.fetch = realFetch; }
    const clerigo = list.find(c => c.id === 'astral_clerigo');
    const fixed = clerigo.skills.find(s => s.name === skill.name);
    assert.ok(fixed.effects.every(e => e.team === true), 'todos os efeitos self viram team');
    assert.equal(skill.effects.some(e => e.team), false, 'o objeto original (como o do banco) não é alterado');
});

// --- 6) descrição e normalização preservam o sinalizador ---
t('team sobrevive à normalização e aparece na descrição', () => {
    assert.equal(normalize({ type: 'revive', target: 'self', team: true, value: 50 }).team, true);
    assert.match(describeEffect(fx('revive', { team: true, value: 50 })), /time todo|EQUIPE/);
    assert.match(describeEffect(fx('intangible', { team: true, duration: 5 })), /time todo|EQUIPE/);
    assert.match(describeEffect(fx('immortal', { team: true, duration: 5 })), /time todo|EQUIPE/);
});
