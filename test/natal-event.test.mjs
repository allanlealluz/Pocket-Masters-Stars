// node test/natal-event.test.mjs
// Evento de Natal: NPCs próprios (com sprite PNG alpha), chefe final, história
// introdutória (Mr Pocket + Miro) e o sistema de diálogo reutilizável.
import assert from 'node:assert/strict';
import fs from 'node:fs';

globalThis.localStorage = {
    _d: {},
    getItem(k) { return this._d[k] ?? null; },
    setItem(k, v) { this._d[k] = String(v); },
    removeItem(k) { delete this._d[k]; }
};

const { getSeasonalEvent, buildSeasonalStages, seasonalExtraCatalog } = await import('../js/data/seasonal-events.js');
const { describeSkill } = await import('../js/engine/describe.js');
const { EFFECTS, normalize } = await import('../js/engine/effects.js');
const { MECHANICS, describeMechanic } = await import('../js/engine/mechanics.js');
const { ELEMENTS } = await import('../js/core/elements.js');
const { hasSeenDialogue, markDialogueSeen, resetDialogueSeen, playDialogue } = await import('../js/ui/dialogue.js');
const { Battle } = await import('../js/engine/battle.js');
const { seasonalPool } = await import('../js/modes/seasonal.js');

const ev = getSeasonalEvent('natal');
assert.ok(ev, 'evento natal existe');

// ---------- NPCs e chefe do evento ----------
const extras = seasonalExtraCatalog(ev);
const byId = new Map(extras.map(c => [c.id, c]));
for (const id of ['npc_natal_goblin', 'npc_natal_elfo_miro', 'npc_natal_maquina_brinquedos', 'npc_natal_rena', 'papai_noel']) {
    assert.ok(byId.has(id), `${id} faz parte do evento`);
}
for (const c of extras) {
    assert.ok(c.image, `${c.id}: tem sprite`);
    const png = new URL(`../${c.image}`, import.meta.url);
    assert.ok(fs.existsSync(png), `${c.id}: sprite faltando (${c.image})`);
    const buf = fs.readFileSync(png);
    assert.equal(buf.readUInt32BE(0), 0x89504e47, `${c.id}: PNG inválido`);
    assert.equal(buf[25], 6, `${c.id}: PNG precisa ter canal alpha`);
    assert.ok((c.skills || []).length >= 3, `${c.id}: tem pelo menos 3 habilidades`);
    // Tipos e efeitos precisam existir no motor: um "Metal" ou um "poison" só quebra na batalha.
    assert.equal((c.types || []).length, 1, `${c.id}: um único tipo (nada de "Terra + Neutro")`);
    for (const tp of c.types || []) assert.ok(ELEMENTS.includes(tp), `${c.id}: tipo inválido "${tp}"`);
    for (const s of c.skills) {
        assert.doesNotThrow(() => describeSkill(s, c), `${c.id}/${s.name}: describe não quebra`);
        for (const ef of s.effects || []) {
            assert.ok(EFFECTS[ef.type], `${c.id}/${s.name}: efeito inexistente "${ef.type}"`);
            assert.doesNotThrow(() => normalize({ ...ef }), `${c.id}/${s.name}: normalize rejeita "${ef.type}"`);
        }
    }
    for (const m of c.mechanics || []) {
        assert.ok(MECHANICS[m.type], `${c.id}: mecânica inexistente "${m.type}"`);
        assert.equal(typeof describeMechanic(m), 'string', `${c.id}/${m.type}: describe`);
        for (const ef of m.effects || []) {
            assert.ok(EFFECTS[ef.type], `${c.id}/${m.type}: efeito inexistente "${ef.type}"`);
            assert.doesNotThrow(() => normalize({ ...ef }), `${c.id}/${m.type}: normalize rejeita "${ef.type}"`);
        }
    }
}
assert.match(byId.get('papai_noel').image, /^img\/bosses\/boss_papai_noel\.png$/);
// Inimigos do evento entram nas fases, mas não são prêmio de baú/chefe.
// Exceção: o Papai Noel é colecionável (baú/prêmio); os demais NPCs têm noReward.
assert.deepEqual(seasonalPool(ev, extras).map(c => c.id), ['papai_noel'], 'só o Papai Noel entra na coleção');

// ---------- cada habilidade roda de verdade no motor ----------
// Pega efeitos que existem mas quebram na execução (invocação, controle, inversão, contra-ataque...).
const dummy = { id: 'dummy', name: 'Dummy', hp: 999, maxHp: 999, atk: 2, crit: 0, eva: 0,
    rarity: 'normal', role: 'lutador', types: ['Neutro'], skills: [] };
for (const c of extras) {
    const b = new Battle([JSON.parse(JSON.stringify(c))], [JSON.parse(JSON.stringify(dummy))], { seed: 1 });
    for (let i = 0; i < c.skills.length; i++) {
        b.player('a').energy = 100;
        assert.equal(b.useSkill('a', i), true, `${c.id}: não conseguiu usar ${c.skills[i].name}`);
        for (let t = 0; t < 6; t++) b.tick(1000);
    }
}

// ---------- fases ----------
const stages = buildSeasonalStages(ev, []);
assert.equal(stages.length, 60);
for (const st of stages) assert.ok(st.enemies.length, `fase ${st.n}: tem inimigos`);
assert.ok(stages[59].enemies.includes('papai_noel'), 'fase 60 traz o Papai Noel');
assert.ok(stages.some(st => st.enemies.some(id => id.startsWith('npc_natal_'))), 'os NPCs do evento aparecem nas fases');

// ---------- história de abertura ----------
assert.ok(Array.isArray(ev.intro) && ev.intro.length >= 4, 'o evento tem história de abertura');
const speakers = new Set(ev.intro.map(l => l.name));
assert.ok(speakers.has('Mr Pocket') && speakers.has('Miro'), 'Mr Pocket conversa com Miro');
for (const l of ev.intro) {
    assert.ok(l.text && l.image, 'cada fala tem texto e retrato');
    assert.ok(l.side === 'left' || l.side === 'right', 'cada fala escolhe um lado');
    if (/^img\//.test(l.image)) {
        assert.ok(fs.existsSync(new URL(`../${l.image}`, import.meta.url)), `retrato de ${l.name} existe (${l.image})`);
    }
}

// ---------- sistema de diálogo (base para outros modos) ----------
const key = 'teste_intro';
assert.equal(hasSeenDialogue(key), false);
markDialogueSeen(key);
assert.equal(hasSeenDialogue(key), true);
resetDialogueSeen(key);
assert.equal(hasSeenDialogue(key), false);
assert.equal(typeof playDialogue, 'function');
// Sem falas, resolve na hora (não depende de DOM).
await playDialogue([], { seenKey: key });

console.log('natal-event: OK');
