// tools/balance-report.mjs — Gera tabela completa de balanceamento do Modo História
// Uso: node tools/balance-report.mjs > balance-report.txt
// Mostra: fase, inimigos (HP/ATK/CRIT/EVA escalados), chefe, IA level, mecânicas principais

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const ROOT_URL = new URL('file://' + ROOT.replace(/\\/g, '/') + '/');

// Carrega JSONs direto (sem Firebase)
const npcs = JSON.parse(readFileSync(path.join(ROOT, 'json/npcs.json'), 'utf8'));
const characters = JSON.parse(readFileSync(path.join(ROOT, 'json/personagens.json'), 'utf8'));
const auxiliares = JSON.parse(readFileSync(path.join(ROOT, 'json/auxiliares.json'), 'utf8'));

// levelFor não é exportado — replicamos a lógica aqui
function levelFor(n, chapter = 1) {
    const base = n <= 5 ? 1 : n <= 10 ? 2 : n <= 15 ? 3 : 4;
    return chapter === 2 ? Math.min(4, base + 1) : base;
}

// Importa módulos ES do jogo usando file:// URLs
async function main() {
    const storyDataUrl = new URL('js/data/story-data.js', ROOT_URL).href;
    const storyBossesUrl = new URL('js/data/story-bosses.js', ROOT_URL).href;
    const { WORLDS, STAGES_PER_WORLD, CHAPTER2, buildStages, resolveChapter2Boss, isStoryBossFight } =
        await import(storyDataUrl);
    const { ARCO_BOSS_FIGHTS, storyBossFightInfo, STORY_BOSS_AI, TRUE_FORMS } = await import(storyBossesUrl);

    // Catálogo unificado para lookups
    const catalog = [...characters, ...npcs, ...auxiliares];

    // Helpers
    const fmt = (n) => n.toLocaleString('pt-BR');
    const pad = (s, n = 2) => String(s).padStart(n, ' ');
    const trunc = (s, n = 50) => s.length > n ? s.slice(0, n - 1) + '…' : s;

    // Escala de stats de NPC comum por fase (aproximação da fórmula do jogo)
    function scaleNPC(base, stage, chapter) {
        const hpMult = 1 + (stage - 1) * 0.08;
        const atkMult = 1 + (stage - 1) * 0.05;
        const critMult = 1 + (stage - 1) * 0.02;
        const evaMult = 1 + (stage - 1) * 0.015;
        return {
            hp: Math.round(base.maxHp * hpMult),
            atk: Math.round(base.atk * atkMult),
            crit: Math.min(75, Math.round(base.crit * critMult)),
            eva: Math.min(75, Math.round(base.eva * evaMult))
        };
    }

    // Pega inimigos de uma fase comum
    function getCommonEnemies(world, stage, chapter) {
        const stages = buildStages(world, chapter, catalog);
        const s = stages[stage - 1];
        if (!s || s.boss) return [];
        return (s.enemies || []).map(id => {
            const base = npcs.find(n => n.id === id);
            if (!base) return { id, hp: '?', atk: '?', crit: '?', eva: '?', role: '?', types: '?' };
            const sc = scaleNPC(base, stage, chapter);
            return { id: base.id, ...sc, role: base.role, types: (base.types || []).join('/') };
        });
    }

    // Pega info do chefe (Cap 1 ou 2)
    function getBossInfo(world, stage, chapter) {
        if (chapter === 1) {
            const bf = ARCO_BOSS_FIGHTS[world.id]?.[String(stage)];
            if (!bf) return null;
            const base = npcs.find(n => n.id === bf.npcId);
            return {
                name: bf.title || bf.herald,
                herald: bf.herald,
                hp: Math.round((base?.maxHp || 100) * bf.hpScale),
                atk: Math.round((base?.atk || 10) * bf.atkScale),
                aiLevel: bf.aiLevel,
                mechanics: (bf.mechanics || []).map(m => m.desc || m.banner || m.type).filter(Boolean).join(' | '),
                aux: bf.aux
            };
        }
        if (stage !== 20) {
            // Chefes dinâmicos Cap 2 (fases 5,10,15) - não têm entry em storyBossFightInfo
            const template = CHAPTER2.worlds[world.id]?.bosses[Math.floor((stage - 1) / 5)];
            if (!template) return null;
            return {
                name: template.title,
                herald: null,
                hp: `≈base×${template.hpMult}`,
                atk: `≈base×${CHAPTER2.bossHpMult}`,
                aiLevel: levelFor(stage, 2),
                mechanics: '(dinâmico: pool de personagens do mundo)',
                aux: template.aux
            };
        }
        // Fase 20 = TRUE_FORM
        const tf = TRUE_FORMS[world.id];
        if (!tf) return null;
        return {
            name: tf.name,
            herald: null,
            hp: tf.hp,
            atk: tf.atk,
            aiLevel: 4,
            mechanics: (tf.mechanics || []).map(m => m.desc || m.banner || m.type).filter(Boolean).join(' | '),
            aux: '—',
            skills: (tf.skills || []).map(s => s.name).join(', ')
        };
    }

    // Cabeçalho
    console.log('═'.repeat(140));
    console.log('BALANCEAMENTO MODO HISTÓRIA — 6 MUNDOS × 20 FASES × 2 CAPÍTULOS = 240 FASES');
    console.log('═'.repeat(140));

    for (const world of WORLDS) {
        for (const chapter of [1, 2]) {
            const label = chapter === 1 ? 'CAPÍTULO 1' : 'CAPÍTULO 2';
            console.log(`\n┌─ ${world.icon} ${world.name} (${world.id}) — ${label} ─${'─'.repeat(140 - world.name.length - label.length - 8)}┐`);
            console.log(`│ Fase │ Inimigos (HP/ATK/CRIT/EVA) — Role/Types                                                                              │ Chefe / IA / Mecânicas / Aux`);
            console.log(`├${'─'.repeat(138)}┤`);

            for (let n = 1; n <= STAGES_PER_WORLD; n++) {
                const isBoss = n % 5 === 0;
                if (isBoss) {
                    const bi = getBossInfo(world, n, chapter);
                    if (bi) {
                        const chefe = `${bi.name} ${bi.herald ? `(${bi.herald})` : ''}`;
                        const hpAtk = `${fmt(bi.hp)} HP / ${fmt(bi.atk)} ATK`;
                        const mec = bi.mechanics ? trunc(bi.mechanics, 55) : '';
                        const skills = bi.skills ? ` Skills: ${trunc(bi.skills, 40)}` : '';
                        console.log(`│ ${pad(n)}   │ ${'BOSS FIGHT'.padEnd(90)} │ ${chefe.padEnd(30)} IA${bi.aiLevel} ${hpAtk.padEnd(22)} ${mec}${skills}`);
                    } else {
                        console.log(`│ ${pad(n)}   │ ${'BOSS FIGHT (sem dados)'.padEnd(90)} │ —`);
                    }
                } else {
                    const enemies = getCommonEnemies(world, n, chapter);
                    const line = enemies.map(e => `${e.id.split('_').slice(-1)[0]}:${e.hp}/${e.atk}/${e.crit}/${e.eva}(${e.role[0]})`).join(' | ');
                    console.log(`│ ${pad(n)}   │ ${trunc(line, 90).padEnd(90)} │ ${'comum'.padEnd(30)} IA${levelFor(n, chapter)}`);
                }
            }
            console.log(`└${'─'.repeat(138)}┘`);
        }
    }

    // Resumo global
    console.log('\n\n═'.repeat(140));
    console.log('RESUMO DE ESCALONAMENTO');
    console.log('═'.repeat(140));
    console.log('\nCapítulo 1: hpScale 1.6→2.1 | atkScale 1.05→1.09 | aiLevel 2→3');
    console.log('Capítulo 2: globalStage 121-240 + enemyBonusPts:6 + bossHpMult:2.6 | aiLevel piso+1 (Normal→Mestre)');
    console.log('\nTRUE_FORMS (Cap 2 Fase 20):');
    for (const [wid, tf] of Object.entries(TRUE_FORMS)) {
        console.log(`  ${wid}: ${tf.name} — HP ${tf.hp} ATK ${tf.atk} CRIT ${tf.crit} EVA ${tf.eva} | ${(tf.mechanics||[]).length} mecânicas | Skills: ${(tf.skills||[]).map(s=>s.name).join(', ')}`);
    }
}

main().catch(e => { console.error(e); process.exit(1); });