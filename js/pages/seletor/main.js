// js/pages/seletor/main.js — bootstrap da tela de seleção de equipe.
// O HTML só tem marcação: modo, catálogo, filtros, time e ajustes vivem aqui.

import { getCharacters, getAux } from '../../data/catalog.js';
import { preloadSkins } from '../../ui/skin.js';
import { getProfile } from '../../core/save.js';
import { getCurrentStage, clearCurrentStage } from '../../modes/story.js';
import { preloadStoryBossOverrides } from '../../data/story-boss-overrides.js';
import { readMode, applyModeOverrides, flagsFor, pocketModeFor, consumeModeParams } from './mode.js';
import { readMatchConfig, writeMatchConfig } from './match-config.js';
import { state } from './state.js';
import { renderFilters } from './filters.js';
import { refreshCharacters, renderAux } from './roster.js';
import { initTeamBar, canStart, renderTeamBar } from './team.js';
import { initMatchPanel, refreshMatchPanel } from './match-panel.js';
import { initAwakePicker } from './awake-picker.js';
import { renderIntro } from './intro.js';
import { initTabelas } from './tabelas.js';

const $ = (id) => document.getElementById(id);

// Posse pública: um rival pode publicar holds[] (atual) ou conquered[] (legado).
function holdOfRival(rival, territoryId) {
    const holds = rival?.domination?.holds;
    if (Array.isArray(holds)) return holds.some(h => h?.id === territoryId);
    return (rival?.domination?.conquered || []).includes(territoryId);
}

function showSource() {
    const badge = $('data-badge');
    if (!badge) return;
    const usedJson = Object.values(state.sources).includes('json');
    badge.className = `data-badge ${usedJson ? 'json' : 'database'}`;
    badge.textContent = usedJson
        ? '⚠️ Não consegui falar com o banco de dados: estou usando os dados locais (JSON). Os atributos podem estar diferentes do banco.'
        : '';
}

async function loadCharacters() {
    const skinsReady = preloadSkins();   // skins e catálogo em paralelo; aplica a skin antes de desenhar
    try {
        const result = await getCharacters();
        await skinsReady;
        state.catalogChars = result.list;
        state.sources.chars = result.source;
        refreshCharacters({ keepTeam: false });
        showSource();
    } catch (error) {
        console.error('Erro ao carregar personagens:', error);
        $('character-roster').innerHTML = "<p style='color:red; text-align:center;'>Erro ao carregar personagens.<br>Nem o banco de dados nem o JSON local responderam.</p>";
    }
}

async function loadAux() {
    try {
        const result = await getAux();
        state.allAux = result.list;
        state.sources.aux = result.source;
        renderAux();
        showSource();
    } catch (error) {
        console.error('Erro ao carregar auxiliares:', error);
        $('aux-roster').innerHTML = "<p style='color:#f1c40f; text-align:center;'>Não foi possível carregar os artefatos. Você ainda pode jogar sem um.</p>";
    }
}

async function sendTeam() {
    if (!canStart()) return;

    sessionStorage.setItem('myPocketTeam', JSON.stringify(state.team));
    if (state.aux) sessionStorage.setItem('myPocketAux', JSON.stringify(state.aux));
    else sessionStorage.removeItem('myPocketAux');

    if (state.flags.kind === 'raid' && state.raidTarget?.uid && state.raidTarget.uid !== 'npc') {
        try {
            const [bp, raid] = await Promise.all([
                import('../../data/base-public.js'),
                import('../../modes/raid-run.js')
            ]);
            const run = raid.getRaidRun();
            const recorded = await bp.claimRaidOnVictim(state.raidTarget, {
                coins: 0, auxId: null, win: false, attempted: true,
                territoryId: state.raidTarget.territoryId || null,
                kind: state.raidTarget.kind === 'territory' ? 'territory' : 'base',
                capture: !!state.raidTarget.capture,
                team: state.team,
                raidId: run?.raidId || null
            });
            if (!recorded) console.warn('[seletor] tentativa de invasão não registrada');
        } catch (e) { console.warn('[seletor] tentativa de invasão não registrada', e); }
    }

    writeMatchConfig(state.cfg);
    sessionStorage.setItem('pocketMode', pocketModeFor({ kind: state.flags.kind, cfg: state.cfg }));

    if (state.story) sessionStorage.setItem('pocketAILevel', String(state.story.stage.level));
    else clearCurrentStage();

    window.location.href = 'pages/luta.html';
}

async function boot() {
    const mode = readMode();
    if (mode.boss) sessionStorage.setItem('pocketBoss', mode.boss);

    state.story = mode.kind === 'historia' ? getCurrentStage() : null;

    // Modos com conta exigem login antes de ler o perfil.
    const needsLogin = mode.kind === 'historia' || mode.kind === 'coliseu' || mode.kind === 'bosshunt' || mode.kind === 'pvpcolecao' || mode.kind === 'raid' || mode.kind === 'dominacao' || mode.kind === 'abismo';
    if (needsLogin) await (await import('../../data/cloud.js')).requireLogin();

    if (mode.kind === 'historia' && (!state.story || !getProfile().baseDone)) return location.replace('pages/historia.html');
    if (needsLogin && mode.kind !== 'historia' && !getProfile().baseDone) return location.replace('pages/historia.html');
    if (mode.kind === 'bosshunt' && !mode.boss) return location.replace('pages/boss-hunt.html');

    if (mode.kind === 'raid') {
        state.raidTarget = await import('../../modes/raid-run.js').then(m => m.getRaidTarget());
        if (!state.raidTarget) return location.replace('pages/fortaleza.html');
    }

    if (mode.kind === 'dominacao') {
        const mod = await import('../../modes/domination-run.js');
        const { getDominationWorld, getTerritory } = await import('../../data/domination-data.js');
        const { canConquer, activeDomination, rivalHeldTerritories } = await import('../../core/domination.js');
        const worldId = mode.world || activeDomination()?.worldId || 'azaroth';
        const territoryId = mode.territory || mod.getDominationTarget()?.territoryId;
        const t = territoryId ? getTerritory(worldId, territoryId) : null;
        if (!getDominationWorld(worldId) || !t) return location.replace('pages/dominacao.html');
        if (mode.ambush) {
            const r = mod.beginAmbush(territoryId);
            if (!r.ok) return location.replace('pages/dominacao.html');
            state.dominationTarget = { worldId, territoryId, territory: t, ambush: r.ambush };
        } else {
            // Um território já tomado por rival se ataca (com a defesa do dono), nunca se
            // conquista como neutro — senão o atalho PvE burla a guarnição/academia.
            const { listDominationRivals } = await import('../../data/base-public.js');
            const rivals = await listDominationRivals(worldId, 50);
            const heldBy = rivals
                .filter(r => holdOfRival(r, territoryId))
                .map(r => r.uid);
            // Base rival não é passo obrigatório: ela não trava as vilas seguintes.
            const rivalTerritories = rivalHeldTerritories(rivals);
            mod.setDominationTarget({ worldId, territoryId, name: t.name, kind: 'conquest', bossFight: !!t.bossFight, heldBy, rivalTerritories, at: Date.now(), result: null });
            const chk = canConquer(territoryId, { heldBy, rivalTerritories });
            if (!chk.ok) return location.replace('pages/dominacao.html');
            state.dominationTarget = { worldId, territoryId, territory: t };
        }
    }

    state.flags = flagsFor(mode.kind);
    state.cfg = applyModeOverrides(mode, readMatchConfig());
    writeMatchConfig(state.cfg);
    consumeModeParams();

    renderFilters();
    initMatchPanel();
    initAwakePicker();
    initTeamBar(sendTeam);
    renderTeamBar();
    initTabelas();

    // Catálogo, artefatos, skins e versões personalizadas dos chefes da História disparam juntos.
    await Promise.all([
        loadCharacters(), loadAux(),
        mode.kind === 'historia' ? preloadStoryBossOverrides() : Promise.resolve()
    ]);

    refreshMatchPanel();
    await renderIntro(mode);
}

window.enviarEquipe = sendTeam;     // compatibilidade com links/atalhos antigos
boot();
