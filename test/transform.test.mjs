// node test/transform.test.mjs — Transformação total: fixo, escolha de participante, inimigo da frente,
// e nivelamento do personagem na forma (mesmo nível do seu, pontos distribuídos pela build).
import assert from 'node:assert/strict';
import fs from 'node:fs';

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), clear: () => store.clear() };
globalThis.sessionStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };

const { Battle } = await import('../js/engine/battle.js');
const { applyProgress } = await import('../js/core/progression.js');
const { PER_PT } = await import('../js/core/balance.js');
const { attachForms, enterForm, leaveForm } = await import('../js/engine/form.js');

const S = (name, cost, type, mult, hits, effects = [], extra = {}) => ({ name, cost, type, mult, hits, critBonus: 0, critMult: 1, effects, ...extra });
const F = (id, name, role, type, hp, atk, crit, eva, skills) => ({ id, name, rarity: 'normal', role, types: [type], image: '', hp, maxHp: hp, atk, crit, eva, skills });
const fill = (b, side) => { b.player(side).energy = 100; };
const fx = (type, o = {}) => ({ type, target: 'self', ...o });

// perfil: a dona de 'cBig' tem 9 pontos em ATK → aplicar na forma
store.set('pocketProfile', JSON.stringify({
    v: 1, coins: 0, baseDone: true, chars: { cBig: { r: 'normal', lv: 1, xp: 0, spent: { atq: 9, vida: 0, esq: 0, crit: 0 } } },
    aux: [], training: [], stardust: 0, skins: [], activeSkins: {}, base: {}
}));

const SPLIT = [S('Forma', 0, 'buff', 0, 0, [fx('transform', { duration: 10, intoMode: 'choice' })])];
const FRONT = [S('Forma', 0, 'buff', 0, 0, [fx('transform', { duration: 10, intoMode: 'front' })])];
const FIXED = [S('Forma', 0, 'buff', 0, 0, [fx('transform', { duration: 10, into: 'cBig' })])];
const FIXED_ALIAS = [S('Forma', 0, 'buff', 0, 0, [fx('transform', { duration: 10, into: 'cAlias' })])];

const A = applyProgress(F('cA', 'Amado', 'Lutador', 'Neutro', 30, 10, 0, 0, FIXED), { lv: 10, spent: { atq: 2 } });
const B = applyProgress(F('cB', 'Fantasma', 'Mágico', 'Neutro', 40, 20, 0, 0, []), { lv: 3, spent: {} });
const C = applyProgress(F('cBig', 'Grande', 'Heroi', 'Neutro', 50, 30, 5, 5, []), { lv: 1, spent: {} });

const t = (name, fn) => { fn(); console.log('ok -', name); };

// --- 1) transformação fixa: nível, pontos (própria build de cBig) e atributos ---
{
    const me = applyProgress(F('me', 'Amado', 'Lutador', 'Neutro', 30, 10, 0, 0, FIXED), { lv: 10, spent: { atq: 2 } });
    const [resolvedMe] = attachForms([me], [me, B, C]);
    const b = new Battle([resolvedMe], [B]);
    fill(b, 'a');
    b.useSkill('a', 0);
    const f = b.player('a').fighter;
    assert.equal(f.name, 'Grande');
    assert.equal(f.level, 10);
    assert.equal(f.atk, 30 + 9 * PER_PT.atq);   // base ATK de cBig + 9 pontos da própria build
    console.log('ok - transformação total fixa: nível e pontos via build própria');
}

// --- 2) escolha de participante da partida ---
{
    const me = applyProgress(F('me', 'Amado', 'Lutador', 'Neutro', 30, 10, 0, 0, SPLIT), { lv: 7, spent: {} });
    const b = new Battle([me], [B]);
    fill(b, 'a');
    b.useSkill('a', 0);                     // sem escolha → não gasta
    assert.equal(b.player('a').energy, 100);

    b.useSkill('a', 0, { into: 'cB' });     // agora escolhe o adversário da partida
    const f = b.player('a').fighter;
    assert.equal(f.name, 'Fantasma');
    assert.equal(f.level, 7);
    console.log('ok - transformação total com escolha de participante');

    // vida proporcional à de antes
    assert.equal(f.hp, f.maxHp);
}

// --- 3) copia o inimigo à frente ---
{
    const me = applyProgress(F('me', 'Amado', 'Lutador', 'Neutro', 30, 10, 0, 0, FRONT), { lv: 9, spent: { atq: 1 } });
    const b = new Battle([me], [B]);
    fill(b, 'a');
    b.useSkill('a', 0);
    const f = b.player('a').fighter;
    assert.equal(f.name, 'Fantasma');
    assert.equal(f.level, 9);
    assert.equal(f.atk, 20 + 3 * PER_PT.atq);   // cB é inimigo: distribuição padrão de 8 pontos: 3 ATQ + 3 VIDA + 1 ESQ + 1 CRIT
    console.log('ok - transformação total copia o inimigo à frente');
}

// --- 4) vida proporcional à de antes (fixa) ---
{
    const me = applyProgress(F('me', 'Amado', 'Lutador', 'Neutro', 30, 10, 0, 0, FIXED), { lv: 10, spent: {} });
    me.hp = 12;                                                // 40% de vida
    const [resolvedMe] = attachForms([me], [me, B, C]);
    const b = new Battle([resolvedMe], [B]);
    fill(b, 'a');
    b.useSkill('a', 0);
    const f = b.player('a').fighter;
    assert.equal(f.hp, Math.round(f.maxHp * 0.4));
}

// --- 5) skills da forma passam pelo normalize (ficha do banco usa apelidos antigos) ---
{
    // skill com "status_set" + "val" (como o banco salva) e um efeito vazio de ficha antiga
    const ALIAS = S('Raio', 0, 'buff', 0, 0, [
        { type: 'status_set', status: 'haste', target: 'self', val: true, duration: 6 }
    ]);
    const cAlias = F('cAlias', 'Alias', 'Mágico', 'Neutro', 30, 10, 0, 0, [ALIAS]);
    const me = applyProgress(F('me', 'Amado', 'Lutador', 'Neutro', 30, 10, 0, 0, FIXED_ALIAS), { lv: 5, spent: {} });
    const [resolvedMe, resolvedAlias] = attachForms([me, cAlias], [me, cAlias, B]);
    const b = new Battle([resolvedMe], [resolvedAlias]);
    fill(b, 'a');
    b.useSkill('a', 0);
    const f = b.player('a').fighter;
    assert.equal(f.name, 'Alias');
    assert.equal(f.skills[0].effects[0].type, 'haste');    // apelido resolvido pelo normalize
    assert.equal(f.skills[0].effects.length, 1);
    fill(b, 'a');
    b.useSkill('a', 0);                                     // efeito normalizado roda sem estourar
    assert.equal(b.player('a').has('haste'), true);
    console.log('ok - skills da transformação total são normalizadas');
}

// --- 6) forma parcial: efeito vazio de ficha antiga não derruba a luta ---
{
    const PARTIAL = [S('Armadura', 0, 'buff', 0, 0, [fx('transform', {
        duration: 10,
        form: { name: 'Sem armadura', skills: { 0: S('Golpe', 0, 'buff', 0, 0, [{ type: 'drain', value: 0.5 }, {}]) } }
    })])];
    const me = F('me2', 'Amado', 'Lutador', 'Neutro', 30, 10, 0, 0, PARTIAL);
    const b = new Battle([me], [B]);
    fill(b, 'a');
    b.useSkill('a', 0);
    const f = b.player('a').fighter;
    assert.equal(f.name, 'Sem armadura');
    assert.deepEqual(f.skills[0].effects.map(e => e.type), ['drain']);   // o {} sai, o resto é normalizado
    console.log('ok - forma parcial descarta efeito vazio e normaliza o resto');
}

// --- 7) chefe: ao se transformar em um, entra com 30% da vida, 50% do ataque e SEM mecânicas dele ---
{
    const bossLike = { id: 'boss_teste', name: 'Chutulhu', rarity: 'legendary', level: 20, role: 'Magico', types: ['Trevas'], image: '', hp: 999, maxHp: 999, atk: 40, crit: 10, eva: 5,
        skills: [S('Dilatação', 10, 'dmg', 1, 1)], boss: true,
        mechanics: [{ type: 'pulse', every: 20, first: 10, effects: [{ type: 'energylock', target: 'enemy', duration: 2 }] }] };
    const me = F('mimic2', 'Mimico', 'Magico', 'Trevas', 30, 10, 0, 0, FRONT);
    const b = new Battle([me], [bossLike]);
    fill(b, 'a');
    b.useSkill('a', 0);                     // vira o inimigo à frente (o chefe)
    const f = b.player('a').fighter;
    assert.equal(f.name, 'Chutulhu');
    assert.deepEqual(f.mechanics, [], 'nenhuma mecânica do chefe veio junto');
    assert.equal(f.maxHp, Math.ceil(999 * 0.3), '30% da vida máxima');
    assert.equal(f.hp, f.maxHp, 'entra com a barra cheia (30% da vida máxima)');
    assert.equal(f.atk, 20, '50% do ataque do chefe');
    console.log('ok - chefe: 30% da vida, 50% do ataque e sem mecânicas');
}

// --- 8) dois transformadores de frente: copiar a forma do outro não pode somar pontos de novo ---
{
    const mirrorSkill = () => S('Forma', 0, 'buff', 0, 0, [fx('transform', { duration: 10, intoMode: 'front' })]);
    const me = applyProgress(F('mm', 'Espelho A', 'Lutador', 'Neutro', 30, 10, 0, 0, [mirrorSkill()]), { lv: 9, spent: {} });
    const foe = applyProgress(F('ff', 'Espelho B', 'Lutador', 'Neutro', 40, 20, 0, 0, [mirrorSkill()]), { lv: 3, spent: {} });
    const b = new Battle([me], [foe]);
    const turn = (side) => { b.player(side).energy = 100; b.useSkill(side, 0); };
    const snap = () => ['a', 'b'].map(s => {
        const f = b.player(s).fighter;
        return [f.name, f.atk, f.maxHp];
    });

    turn('a'); turn('b');
    const first = snap();                       // A virou B; B virou A (já transformado)
    for (let i = 0; i < 4; i++) { turn('a'); turn('b'); }
    assert.deepEqual(snap(), first, 'os status subiram a cada troca de forma');
    console.log('ok - transformação de frente não acumula status entre transformadores');
}

// --- 9) alvo de front/escolha já progressado: não somar os pontos outra vez ---
{
    const me = applyProgress(F('meP', 'Amado', 'Lutador', 'Neutro', 30, 10, 0, 0, FRONT), { lv: 9, spent: {} });
    const foe = applyProgress(F('cP', 'Fantasma', 'Mágico', 'Neutro', 40, 20, 0, 0, []), { lv: 20, spent: { atq: 5 } });
    const b = new Battle([me], [foe]);
    fill(b, 'a');
    b.useSkill('a', 0);
    const f = b.player('a').fighter;
    // o alvo já tinha 5 pontos de ATK; a forma aplica só os 8 pontos do nível 9 de quem transforma
    assert.equal(f.atk, 20 + 3 * PER_PT.atq, 'os pontos antigos não entram na conta duas vezes');
    console.log('ok - transformação não duplica a progressão do alvo');
}

// --- 10) escolha inválida não cobra energia ---
{
    const me = applyProgress(F('meI', 'Amado', 'Lutador', 'Neutro', 30, 10, 0, 0, SPLIT), { lv: 5, spent: {} });
    const b = new Battle([me], [B]);
    fill(b, 'a');
    assert.equal(b.useSkill('a', 0, { into: 'id_que_nao_existe' }), false);
    assert.equal(b.player('a').energy, 100, 'escolha inválida não gasta a barra');
    assert.equal(b.player('a').fighter.name, 'Amado', 'não transforma ninguém');
    console.log('ok - escolha inválida de transformação não debita energia');
}

// --- 11) limbo desfaz a forma ao trocar de frente ---
{
    const me = applyProgress(F('meL', 'Amado', 'Lutador', 'Neutro', 30, 10, 0, 0, FRONT), { lv: 9, spent: {} });
    const bench = F('benchL', 'Reserva', 'Lutador', 'Neutro', 35, 12, 0, 0, []);
    const b = new Battle([me, bench], [B]);
    fill(b, 'a');
    b.useSkill('a', 0);
    const P = b.player('a');
    assert.equal(P.fighter.name, 'Fantasma');
    P.mods.push({ key: 'limbo', left: Infinity, total: Infinity, owner: P.active, data: {} });
    assert.equal(b.ensureAvailable(P), true);
    assert.equal(P.fighter.name, 'Reserva', 'a reserva assumiu');
    assert.equal(P.team[0].form, null, 'a forma do lutador que saiu foi desfeita');
    assert.equal(P.team[0].name, 'Amado', 'o nome original voltou');
    assert.equal(P.mods.some(m => m.key === 'form'), false, 'o relógio da forma não ficou órfão');
    console.log('ok - limbo desfaz a forma antes de trocar o lutador da frente');
}

// --- 12) sair de uma forma não apaga o relógio de outra no mesmo time ---
{
    const b = new Battle([
        F('d1', 'Primeiro', 'Lutador', 'Neutro', 30, 10, 0, 0, []),
        F('d2', 'Segundo', 'Lutador', 'Neutro', 32, 11, 0, 0, [])
    ], [B]);
    const P = b.player('a');
    const alt1 = F('alt1', 'Forma Um', 'Lutador', 'Neutro', 40, 14, 0, 0, []);
    const alt2 = F('alt2', 'Forma Dois', 'Lutador', 'Neutro', 42, 15, 0, 0, []);
    enterForm(b, P, P.team[0], { into: 'alt1', intoData: alt1, duration: 10 });
    P.active = 1;
    enterForm(b, P, P.team[1], { into: 'alt2', intoData: alt2, duration: 10 });
    assert.equal(P.mods.filter(m => m.key === 'form').length, 2);
    leaveForm(b, P, P.team[1]);
    assert.equal(P.team[1].form, null);
    assert.ok(P.team[0].form, 'a forma do primeiro lutador continuou ativa');
    assert.equal(P.mods.filter(m => m.key === 'form').length, 1, 'só a forma que saiu foi removida');
    console.log('ok - fim de forma remove apenas o modificador do seu lutador');
}

console.log('\nTransformação total: tudo ok');