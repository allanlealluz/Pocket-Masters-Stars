// js/game.js — a "cola": host roda o Battle, convidado só manda comandos e desenha snapshots.
// Substitui network.js, combat.js, combat-status.js, combat-drops.js, combat-summon.js, auxiliares.js, ai-brain.js e ai-mode.js.
import { state, ctx, myLocalTeam, myLocalAux } from './state.js';
import { Battle } from '../engine/battle.js';
import { AI } from '../engine/ai.js';
import { AutoControle } from '../engine/auto-controle.js';
import { attachForms } from '../engine/form.js';
import { toLegacyState } from './view-state.js';
import { render, showGameOver, markHudDirty } from '../ui/ui.js';
import { preloadSkins, effectiveList } from '../ui/skin.js';
import { getCharacters, getAux, resolveTeam, resolveAux } from '../data/catalog.js';
import { withNpcs } from '../data/npcs.js';
import { preloadStoryBossOverrides } from '../data/story-boss-overrides.js';
import { applyProgress } from '../core/progression.js';
import { maxBuild } from '../core/maxbuild.js';
import { getProfile, isTraining, isRaidFatigued, setRaidFatigued, carriedAuxIds } from '../core/save.js';
import { assertGarrisonAvailable } from '../core/availability.js';
import { getStageSetup, getCurrentStage, getStoryGauntlet, setStoryGauntlet, storyGauntletKey, storyGauntletTotal, buildStoryGauntletWaveTeam, clearStoryGauntlet } from '../modes/story.js';
import { AI_LEVELS, bossAiLevel, clampLevel, getAILevel, rarityAllowed } from '../core/ai-levels.js';
import { isColiseu, buildColiseuMatch } from '../modes/coliseu-run.js';
import { isBossHunt, buildBossMatch } from '../modes/boss-hunt-run.js';
import { bossMatch } from '../modes/boss-hunt.js';
import { isRaid, buildRaidEnemy, startRaidRun, getRaidTarget, getRaidRun } from '../modes/raid-run.js';
import { isDomination, buildDominationMatch, getDominationTarget } from '../modes/domination-run.js';
import { isAbismo, beginAbismoRun, buildAbismoWave, markAbismoWave, getRun as getAbismoRun, writeRun as writeAbismoRun } from '../modes/abismo-run.js';
import { resolveSynergy, applySynergyToBattle } from '../modes/synergy.js';
import { resolveFortressDefenseAux, resolveFortressDefenseAuxes } from '../data/fortress-defenses.js';
import { updateMissionProgress } from '../core/missions.js';
import { attachBattleAudio, onBattleEnd } from '../audio/audio.js';

const STEP = 33, SYNC_EVERY = 2;                       // simula a 30/s, manda snapshot a ~15/s
const $ = (id) => document.getElementById(id);

let battle = null, ai = null, statics = null, loop = null, ticks = 0, abismoCtx = null, storyCtx = null;
let autoControle = new Map();   // lados controlados pelo jogador: piloto automático só sob Controle Mental

// ---------- tela ----------
function paint(snap) {
    Object.assign(state, toLegacyState(snap, statics));
    $('screen-connect').style.display = 'none';
    $('screen-arena').style.display = 'flex';
    render();
    if (snap.winner) {
        onBattleEnd(snap.winner);   // host e convidado: toca o resultado e para a música (dedup no módulo)
        // Atualiza progresso de missões quando o jogador vence (apenas uma vez por batalha)
        if (snap.winner === 'a' && !window._missionUpdated) {
            window._missionUpdated = true;
            const mode = sessionStorage.getItem('pocketMode');
            // Vitória genérica
            updateMissionProgress('wins');
            // Boss hunt
            if (isBossHunt()) updateMissionProgress('boss');
            // Raid
            if (isRaid()) updateMissionProgress('raid');
            // Coliseu
            if (mode === 'coliseu') updateMissionProgress('coliseu');
            // IA (batalhas normais contra IA, incluindo história/dominação quando aplicável)
            const isAiBattle = !isRaid() && !isBossHunt() && !isDomination() && mode !== 'coliseu' && mode !== 'pvp' && mode !== 'pvpcolecao';
            if (isAiBattle) updateMissionProgress('ai');
            // Elementos: checa se algum personagem da equipe tem o elemento da missão
            try {
                const team = myLocalTeam || [];
                const elements = new Set();
                for (const c of team) {
                    for (const t of (c.types || [])) elements.add(t);
                }
                for (const el of elements) {
                    updateMissionProgress('element', { element: el });
                }
            } catch {}
        }
        showGameOver(snap.winner === 'a' ? 'p1' : 'p2');
    }
}

// ---------- host: roda a partida ----------
// Nos modos contra IA só o lado 'a' é do jogador; no PvP os dois lados são humanos.
// Os pilotos automáticos só agem enquanto o lutador estiver sob Controle Mental ativo.
function setupAutoControle(sides, seed) {
    autoControle = new Map(sides.map((side, i) => [side, new AutoControle(battle, side, { seed: seed + 17 + i * 131 })]));
}

function startHost() {
    window._missionUpdated = false;
    let last = performance.now(), acc = 0;
    clearInterval(loop);
    loop = setInterval(() => {
        const now = performance.now();
        acc += Math.min(now - last, 250); last = now;           // aba em segundo plano não gera "salto" de tempo
        while (acc >= STEP) {
            battle.tick(STEP); ai?.update(STEP);
            for (const auto of autoControle.values()) auto.update(STEP);
            acc -= STEP;
        }
        const send = ++ticks % SYNC_EVERY === 0 || !!battle.winner;
        if (!document.hidden || send) publish(send);
        if (battle.winner) clearInterval(loop);
    }, STEP);
}

function publish(send) {
    const snap = battle.snapshot();
    if (!document.hidden || snap.winner) paint(snap);
    if (send && ctx.conn?.open) ctx.conn.send({ type: 'SNAP', snap });
}
if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden && battle && state.running) publish(true);
    });
}

// ---------- comandos: jogador, convidado e IA usam a mesma porta ----------
const CMD = {
    // arg de skill: número (slot) ou { idx, steal?: { side, char, slot }, into?: id, intoSide?: 'a'|'b' }
    skill:  (b, s, a) => b.useSkill(s, (a && typeof a === 'object') ? a.idx : a, a && typeof a === 'object' ? a : undefined),
    switch: (b, s, i) => b.switchTo(s, i),
    aux:    (b, s) => b.useAux(s),
    drop:   (b, s, id) => b.claimDrop(s, id)
};

function command(cmd, arg) {
    markHudDirty();
    if (ctx.myRole === 'host') {
        if (!battle) return;
        CMD[cmd](battle, 'a', arg);
        publish(true);
    } else if (ctx.conn?.open) ctx.conn.send({ type: 'CMD', cmd, arg });
}
// a UI chama estes nomes nos onpointerdown / onclick (o 1º argumento, a chave do jogador, não importa mais)
window.clickSkill = (_k, i, arg) => command('skill', (arg && typeof arg === 'object') ? { idx: i, ...arg } : i);
window.switchChar = (_k, i) => command('switch', i);
window.useAux = () => command('aux');
window.clickBox = (id) => command('drop', id);

// ---------- rede (PeerJS) ----------
export function initNet(role) {
    const room = $('room-id').value;
    if (!room) return alert('Digite o nome da sala!');
    ctx.myRole = role;
    const id = role === 'host' ? `host-${room}` : `p2-${room}-${Date.now()}`;
    ctx.peer = new Peer(id, { debug: 1, config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] } });
    ctx.peer.on('open', () => {
        $('status').innerText = 'Aguardando Oponente...';
        if (role === 'host') ctx.peer.on('connection', c => { ctx.conn = c; wire(); });
        else {
            ctx.conn = ctx.peer.connect(`host-${room}`, { serialization: 'json', reliable: true });
            ctx.conn.on('open', () => { wire(); ctx.conn.send({ type: 'TEAM', team: myLocalTeam, aux: myLocalAux, synergy: sessionStorage.getItem('pocketSynergy') || '' }); });
        }
    });
}

function wire() {
    ctx.conn.on('data', async d => {
        if (d.type === 'TEAM' && ctx.myRole === 'host') await startPvp(d);
        else if (d.type === 'START') {
            statics = d.statics;
            const sy = d.statics?.synergies || {};
            window._pocketSynergiesUI = { me: sy.b || null, foe: sy.a || null };
        }
        else if (d.type === 'SNAP' && statics) paint(d.snap);
        else if (d.type === 'CMD' && ctx.myRole === 'host' && battle && CMD[d.cmd]) { CMD[d.cmd](battle, 'b', d.arg); publish(true); }
    });
}

// Troca os dois times pelos dados do catálogo (banco primeiro), pelo id — salvo no PvP de Coleção,
// onde os times já vêm com o nível/pontos que cada jogador distribuiu.
// Assim os dois lados lutam com os mesmos números, mesmo que cada um tenha escolhido de uma fonte diferente.
async function catalog() {
    try {
        const [c, a] = await Promise.all([getCharacters(), getAux()]);
        return { chars: c.list, auxes: a.list, source: c.source === 'json' || a.source === 'json' ? 'json' : 'database' };
    } catch (e) { console.warn('[game] catálogo indisponível, usando os dados enviados pelos jogadores', e); return null; }
}

async function startPvp(d) {
    const skinsReady = preloadSkins();                             // skins em paralelo com o catálogo
    const cat = await catalog();
    const collect = sessionStorage.getItem('pocketMode') === 'pvpcolecao' || isMaxMode();
    let teamA = (collect || !cat) ? myLocalTeam : resolveTeam(myLocalTeam, cat.chars);
    let teamB = (collect || !cat) ? d.team : resolveTeam(d.team, cat.chars);
    const auxA = cat ? resolveAux(myLocalAux, cat.auxes) : myLocalAux;
    const auxB = cat ? resolveAux(d.aux, cat.auxes) : d.aux;
    // modo Tudo no Máximo: artefatos entram com a carga cheia (quando o jogador escolhe "com artefato")
    let auxA2 = auxA, auxB2 = auxB;
    if (isMaxMode()) {
        const cfg = maxConfig();
        if (cfg.artifact === false) { auxA2 = null; auxB2 = null; }
        else {
            if (auxA2) auxA2 = { ...auxA2, charge: 100 };
            if (auxB2) auxB2 = { ...auxB2, charge: 100 };
        }
    }
    // Skins ativas na luta (o catálogo com skin do seletor não vem na sessionStorage)
    const all = cat ? await withNpcs(cat.chars) : [...teamA, ...teamB];
    await skinsReady;
    try {
        teamA = effectiveList(teamA);                               // só o SEU time: skin é sua, não do adversário
        teamA = attachForms(teamA, all);
        teamB = attachForms(teamB, all);
    } catch (e) { console.error(e); return alert('Ficha inválida: ' + e.message); }
    statics = { a: { team: teamA }, b: { team: teamB } };
    const seed = Date.now();
    try { battle = new Battle(teamA, teamB, { seed, auxA: auxA2, auxB: auxB2, bg: 'pvp' }); sessionStorage.setItem('pocketBattle', '1'); }
    catch (e) { console.error(e); return alert('Ficha inválida: ' + e.message); }
    let synA = null, synB = null;
    try {
        synA = resolveSynergy(teamA, sessionStorage.getItem('pocketSynergy') || '');
        if (synA) applySynergyToBattle(battle, 'a', synA);
        synB = resolveSynergy(teamB, d.synergy || '');
        if (synB) applySynergyToBattle(battle, 'b', synB);
        window._pocketSynergies = { a: synA, b: synB };
        window._pocketSynergiesUI = { me: synA || null, foe: synB || null };
    } catch (e) { console.warn('[synergy]', e); }
    attachBattleAudio(battle, { bg: 'pvp', mode: sessionStorage.getItem('pocketMode') });
    statics.synergies = { a: synA || null, b: synB || null };
    ctx.conn.send({ type: 'START', statics });
    ai = null;                                  // PvP: os dois lados são controlados por jogadores
    setupAutoControle(['a', 'b'], seed);
    startHost();
}

// ---------- modo contra a IA ----------
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// Nos modos em que você usa o que é seu, só os artefatos COM VOCÊ (mochila) entram na luta.
// Cofre e desprotegidos ficam na Fortaleza.
const ownAux = (aux, list) => (aux && carriedAuxIds().includes(aux.id) ? resolveAux(aux, list) : null);

// Fase do Modo História em andamento (ou null). O seletor já apaga a fase salva quando a partida
// não é da história, então aqui basta perguntar ao story.js.
const storySetup = (auxCatalog, charCatalog) => getStageSetup(auxCatalog, charCatalog);

// Fichas personalizadas: a seleção grava `pocketCustomBuild` (antigo "Tudo no Máximo").
// Os modos legados `tudomaximo_*` continuam aceitos para links antigos.
function isMaxMode() {
    const mode = sessionStorage.getItem('pocketMode') || '';
    if (sessionStorage.getItem('pocketCustomBuild') === '1' && (mode === 'ia' || mode === 'pvp')) return true;
    return mode === 'tudomaximo_ia' || mode === 'tudomaximo_pvp' || mode === 'tudomaximo';
}
function maxConfig() { try { return JSON.parse(sessionStorage.getItem('pocketMaxConfig') || '{}'); } catch { return {}; } }

export async function startAIMatch() {
    ctx.myRole = 'host';
    ['room-id', 'room-buttons'].forEach(id => { const el = $(id); if (el) el.style.display = 'none'; });
    $('status').innerText = 'Carregando dados...';
    let story = storySetup();
    try {
        // Mesmo catálogo do seletor (banco primeiro) + skins ativas na luta em paralelo:
        // os modos História/Raid/etc. remontam o time pelo catálogo cru e precisam da skin antes do effectiveList.
        const [c, a] = await Promise.all([
            getCharacters(), getAux(), preloadSkins(),
            story ? preloadStoryBossOverrides() : Promise.resolve()
        ]);
        if (story) story = storySetup(a.list, c.list);   // o chefe do Cap. 2 e versões editadas vêm do banco
        const seed = Date.now();
        let teamA, auxA, teamB, auxB, structA = null, structB = null, lvl, arena = null, bg = null, boss = null, abismoEnergyBonus = 0;

        if (isColiseu() && !story) {
            // MODO COLISEU: rival de nível/raridade parecidos + dinâmica de arena (ou campeão a cada 5 lutas)
            const busy = myLocalTeam.find(m => isTraining(m.id));
            if (busy) throw new Error(`${busy.name} está em treino com o Treinador.`);
            const fatigued = myLocalTeam.find(m => isRaidFatigued(m.id));
            if (fatigued) throw new Error(`${fatigued.name} está cansado e só pode participar de raids/Coliseu/Dominação novamente amanhã.`);
            const m = await buildColiseuMatch({ team: myLocalTeam, catalog: c.list, seed });
            teamA = m.teamA; teamB = m.teamB; arena = m.arena;
            bg = m.bg || 'coliseu';
            auxA = ownAux(myLocalAux, a.list);                               // só artefatos COM VOCÊ (mochila)
            auxB = null;
            lvl = AI_LEVELS[m.aiLevel];
            document.title = m.title;
        } else if (isBossHunt() && !story) {
            // MODO BOSS HUNT: um time (1 a 3) contra UM chefe com vida enorme, fases e mecânicas próprias
            const busy = myLocalTeam.find(m => isTraining(m.id));
            if (busy) throw new Error(`${busy.name} está em treino com o Treinador.`);
            const owned = getProfile().chars;
            const team = myLocalTeam.map(m => applyProgress(c.list.find(x => x.id === m.id) || m, owned[m.id]));
            const m = await buildBossMatch({ team });
            teamA = m.teamA; teamB = m.teamB;
            auxA = ownAux(myLocalAux, a.list);                               // só artefatos COM VOCÊ (mochila)
            auxB = null;
            lvl = bossAiLevel(m.aiLevel);                                    // chefes especiais: IA mais calma, sem mexer nos combates normais
            bg = m.bg;                                                       // mundo do chefe (world-sabath, world-silversword...)
            boss = m.boss;                                                   // nome/ícone/fases para a UI
            document.title = m.title;
        } else if (isRaid()) {
            // MODO FORTALEZA: atacar a base de outro jogador — os guardiões dele jogam pela IA
            const target = getRaidTarget();
            if (!target) throw new Error('Alvo da Fortaleza não selecionado (abra o seletor pela Fortaleza).');
            const busy = myLocalTeam.find(m => isTraining(m.id));
            if (busy) throw new Error(`${busy.name} está em treino com o Treinador.`);
            assertGarrisonAvailable('raid', myLocalTeam);
            const fatigued = myLocalTeam.find(m => isRaidFatigued(m.id));
            if (fatigued) throw new Error(`${fatigued.name} está cansado e só pode participar de raids/Coliseu/Dominação novamente amanhã.`);
            const npcRaid = target.kind === 'npc' || target.kind === 'npc_territory' || target.npcRaid;
            const enemy = buildRaidEnemy(target, c.list);
            if (!enemy.length) throw new Error(npcRaid ? 'Não foi possível montar os invasores NPC agora.' : 'Não foi possível montar a defesa deste alvo agora.');
            // Seu time: catálogo + nível/pontos salvos no perfil (mesmo padrão do Coliseu/Boss Hunt —
            // antes o raid usava as fichas do catálogo cruas, ou seja, nível 1)
            const owned = getProfile().chars;
            teamA = myLocalTeam.map(m => applyProgress(c.list.find(x => x.id === m.id) || m, owned[m.id]));
            teamB = enemy;
            auxA = ownAux(myLocalAux, a.list);                               // só artefatos COM VOCÊ (mochila)
            if (npcRaid) {
                setRaidFatigued(myLocalTeam.map(x => x.id));
                auxB = null;
                const pNow = getProfile();
                const terrState = target.territoryId ? pNow.domination?.territories?.[target.territoryId] : null;
                const defList = target.territoryId
                    ? (terrState?.fortressDefenses || (terrState?.fortressDefense ? [terrState.fortressDefense] : []))
                    : (pNow.base.fortressDefenses || (pNow.base.fortressDefense ? [pNow.base.fortressDefense] : []));
                structA = resolveFortressDefenseAuxes(defList);
                lvl = AI_LEVELS[4];
                bg = target.worldId ? `world-${target.worldId}` : (target.bg || null);
                document.title = target.kind === 'npc_territory'
                    ? `🛡️ Defesa: ${target.territoryName || target.territoryId}`
                    : '🛡️ Defesa da Fortaleza: Invasores NPC';
            } else {
                // A defesa usa 1 artefato desprotegido: o escolhido pelo dono ou um sorteado.
                // A Fortaleza já fixou isso em startRaidRun ao mandar o jogador para o seletor.
                let run = getRaidRun();
                if (!run || run.victimUid !== target.uid || run.at < Date.now() - 3600000) {
                    startRaidRun(target);
                    run = getRaidRun();
                }
                setRaidFatigued(myLocalTeam.map(x => x.id));
                const defId = run?.defenseAux || null;
                auxB = defId ? (a.list.find(x => x.id === defId) || null) : null;
                const tDefs = target.fortressDefenses || (target.fortressDefense ? [target.fortressDefense] : []);
                const rDefs = run?.fortressDefenses || (run?.fortressDefense ? [run.fortressDefense] : []);
                structB = resolveFortressDefenseAuxes(tDefs.length ? tDefs : rDefs);
                lvl = AI_LEVELS[4];                                              // Mestre: por enquanto os guardiões sempre jogam no máximo
                bg = target.bg || null;                                          // territórios usam o fundo do mundo da Dominação
                document.title = target.kind === 'territory'
                    ? `⚔️ ${target.territoryName || target.territoryId}: ${target.username}`
                    : `🏰 Fortaleza: ${target.username}`;
            }
        } else if (isDomination() && !story) {
            // MODO DOMINAÇÃO: conquistar um território (PvE / boss fight)
            const target = getDominationTarget();
            if (!target) throw new Error('Território da Dominação não selecionado (abra pelo mapa de Dominação).');
            const busy = myLocalTeam.find(m => isTraining(m.id));
            if (busy) throw new Error(`${busy.name} está em treino com o Treinador.`);
            assertGarrisonAvailable('dominacao', myLocalTeam);
            const fatigued = myLocalTeam.find(m => isRaidFatigued(m.id));
            if (fatigued) throw new Error(`${fatigued.name} está cansado e só pode participar de raids/Coliseu/Dominação novamente amanhã.`);
            const m = await buildDominationMatch({ team: myLocalTeam, catalog: c.list, worldId: target.worldId, territoryId: target.territoryId, seed });
            setRaidFatigued(myLocalTeam.map(x => x.id));
            teamA = m.teamA; teamB = m.teamB; arena = m.arena || null; bg = m.bg || `world-${target.worldId}`; boss = m.boss || null;
            auxA = ownAux(myLocalAux, a.list);
            auxB = null;
            structB = resolveFortressDefenseAuxes(m.structBs || m.structB || []);
            lvl = AI_LEVELS[m.aiLevel ?? 2];
            document.title = m.title;
        } else if (isAbismo() && !story) {
            // MODO ABISMO: mesma Battle entre ondas. A run guarda só nível/moedas/tesouros;
            // o time continua com o HP, as feridas e os aliados caídos da onda anterior.
            const busy = myLocalTeam.find(m => isTraining(m.id));
            if (busy) throw new Error(`${busy.name} está em treino com o Treinador.`);
            const owned = getProfile().chars;
            const progressed = myLocalTeam.map(m => applyProgress(c.list.find(x => x.id === m.id) || m, owned[m.id]));
            const m = await beginAbismoRun({ team: progressed, catalog: c.list, seed });
            abismoCtx = { run: m.run, bossPool: m.bossPool, catalog: c.list, seed: m.seed, all: null };
            teamA = m.teamA; teamB = m.teamB; arena = m.arena; bg = m.bg; boss = m.boss;
            auxA = ownAux(myLocalAux, a.list);                               // só artefatos COM VOCÊ
            auxB = null;
            lvl = m.aiLevel;
            abismoEnergyBonus = m.energyBonus || 0;                          // Surto também vale na 1ª luta da sessão
            document.title = m.title;
        } else if (story) {
            // MODO HISTÓRIA
            // Quem está com o Treinador não pode lutar (o time pode estar desatualizado no sessionStorage).
            const busy = myLocalTeam.find(m => isTraining(m.id));
            if (busy) throw new Error(`${busy.name} está em treino com o Treinador.`);
            // Protetores de Dominação podem lutar normalmente no Modo História.
            // Seu time: catálogo + nível/pontos salvos no perfil (a evolução entra aqui).
            const owned = getProfile().chars;
            teamA = myLocalTeam.map(m => applyProgress(c.list.find(x => x.id === m.id) || m, owned[m.id]));
            auxA = ownAux(myLocalAux, a.list);                               // só artefatos COM VOCÊ (mochila)
            if (story.bossFight) {
                // BOSS FIGHT DA CRÔNICA: um chefe só, fases e mecânicas próprias (mesmo motor do Boss Hunt),
                // mas com progressão/recompensas do Modo História. Cap. 1 = arauto; Cap. 2 = criatura real.
                const card = story.bossCard(await withNpcs(c.list));   // NPC do Cap. 1 / criatura do Cap. 2
                const m = bossMatch({ boss: card, team: teamA, aiLevel: story.bossAiLevel });
                teamA = m.teamA; teamB = m.teamB;
                auxB = null;                                                 // chefe não leva artefato
                boss = m.boss;                                               // nome/fases para a arena e o HUD
                bg = m.bg || story.bg;
                lvl = bossAiLevel(m.aiLevel);                                // arautos e formas verdadeiras também ficaram menos agressivos
                document.title = m.title + (story.bossInfo ? ` — ${story.bossInfo.title}` : '');
            } else {
                // Inimigos: catálogo + NPCs, já com os pontos extras da fase.
                const allChars = await withNpcs(c.list);
                teamB = story.enemyTeam(allChars);
                auxB = story.auxId ? a.list.find(x => x.id === story.auxId) || null : null;
                if (story.auxId && !auxB) console.warn(`[game] auxiliar da fase "${story.auxId}" n?o existe em auxiliares`);
                lvl = AI_LEVELS[clampLevel(story.level)];
                bg = story.bg;                                               // fundo do mundo/?rea
                document.title = story.title;
                // Gauntlet: 1-2 equipes (fases 1-10) ou 2-3 (demais), mantendo estado entre ondas.
                // No Cap. 2 e no evento sazonal (que reaproveita o mesmo fluxo de levas).
                const curStage = getCurrentStage();
                if (curStage && !curStage.stage?.kind && (curStage.chapter === 2 || curStage.seasonal)) {
                    const ch = curStage.chapter || 1;
                    const key = storyGauntletKey(curStage.world?.id, curStage.stage?.n, ch);
                    // Mantém o total já mostrado no preview; só sorteia se ainda não existir para esta fase.
                    let g = getStoryGauntlet();
                    if (!g || g.key !== key) {
                        g = { key, total: storyGauntletTotal(curStage.stage, ch), current: 1 };
                        setStoryGauntlet(g);
                    }
                    storyCtx = { allChars, auxCatalog: a.list, stageKey: key, total: g.total };
                    if (g.total > 1) document.title = `${story.title} (1/${g.total})`;
                } else {
                    clearStoryGauntlet();
                    storyCtx = null;
                }
            }
        } else {
            // CONTRA A IA (aleatório) — no modo Tudo no Máximo, time inimigo vem maximizado e o seu já vem transformado da seleção
            const isMax = isMaxMode();
            lvl = getAILevel();                                                  // nível escolhido no seletor
            bg = 'ia';
            const allowed = c.list.filter(x => rarityAllowed(lvl, x.rarity));    // raridades que o nível permite
            let foeTeam = shuffle(allowed.length >= 3 ? allowed : c.list).slice(0, 3);
            if (isMax) {
                const cfg = maxConfig();
                const level = cfg.level === '1' ? '1' : 'max';
                foeTeam = foeTeam.map(m => maxBuild(m, { level, awake: cfg.awake !== false }));
            }
            teamB = foeTeam;
            auxB = a.list.length ? pick(a.list) : null;
            teamA = isMax ? myLocalTeam : resolveTeam(myLocalTeam, c.list);   // no máximo: já transformado na seleção
            auxA = isMax ? myLocalAux : resolveAux(myLocalAux, a.list);
        }

        // Tudo no Máximo: artefatos (se ativos) entram com a carga cheia; se "Sem Artefato", nenhum dos dois lados leva
        if (isMaxMode()) {
            const cfg = maxConfig();
            if (cfg.artifact === false) { auxA = null; auxB = null; }
            else {
                if (auxA) auxA = { ...auxA, charge: 100 };
                if (auxB) auxB = { ...auxB, charge: 100 };
            }
        }

        const all = story ? await withNpcs(c.list) : c.list;
        if (abismoCtx) abismoCtx.all = all;
        teamA = effectiveList(teamA);       // skin ativa também nos modos que remontam o time (História, Raid, Coliseu, Dominação, Boss Hunt, IA)
        teamA = attachForms(teamA, all);
        teamB = attachForms(teamB, all);
        statics = { a: { team: teamA }, b: { team: teamB }, boss };
        battle = new Battle(teamA, teamB, { seed, auxA, auxB, structA, structB, arena, bg }); sessionStorage.setItem('pocketBattle', '1');
        if (isAbismo() && abismoCtx?.run) battle.level = abismoCtx.run.level;
        if (abismoEnergyBonus) battle.player('a').gain(abismoEnergyBonus);
        const synergyId = sessionStorage.getItem('pocketSynergy') || '';
        const synA = resolveSynergy(teamA, synergyId);
        if (synA) applySynergyToBattle(battle, 'a', synA);
        const synB = resolveSynergy(teamB, '');
        if (synB) applySynergyToBattle(battle, 'b', synB);
        window._pocketSynergies = { a: synA, b: synB };
        window._pocketSynergiesUI = { me: synA || null, foe: synB || null };
        attachBattleAudio(battle, { bg, boss, mode: sessionStorage.getItem('pocketMode') });
        // Aleph continua sendo o chefe técnico (usa dispel/invocação com inteligência), mas sem a
        // reação relâmpago que fazia o combate virar uma sequência ininterrupta de golpes.
        const aiLevel = (teamB || []).some(f => f.id === 'boss_aleph')
            ? { ...lvl, predict: 0.8, smartDispel: 0.8, smartSummon: 0.8 }
            : lvl;
        ai = new AI(battle, 'b', { seed, level: aiLevel });                         // reação, esperteza, trocas... vêm do nível
        setupAutoControle(['a'], seed);                                             // jogador sob Controle Mental joga sozinho
        startHost();
    } catch (e) {
        console.error(e);
        alert('Não foi possível iniciar a partida' + (story ? ' da fase' : isBossHunt() ? ' do Boss Hunt' : isDomination() ? ' da Dominação' : isAbismo() ? ' do Abismo' : ' contra a IA') + ': ' + e.message);
        const raidTarget = isRaid() ? getRaidTarget() : null;
        const raidFromDomination = !!raidTarget && (raidTarget.kind === 'territory' || !!raidTarget.capture);
        location.href = raidFromDomination ? 'pages/dominacao.html'
            : isRaid() ? 'pages/fortaleza.html'
            : isColiseu() ? 'pages/coliseu.html'
            : isBossHunt() ? 'pages/boss-hunt.html'
            : isDomination() ? 'pages/dominacao.html'
            : isAbismo() ? 'pages/abismo.html'
            : story ? 'pages/historia.html' : 'index.html';
    }
}

// Próxima onda do Abismo: troca só o adversário dentro da Battle já existente. Não há reload,
// não há new Battle() e, portanto, o time do jogador mantém HP, feridas, energia e recargas.
export function getStoryGauntletState() { return getStoryGauntlet(); }

export async function advanceStoryGauntletWave() {
    if (!battle || !storyCtx || state.running) return null;
    const g = getStoryGauntlet();
    if (!g || !g.total || g.current >= g.total) return null;
    const overlay = $('gameover');
    if (overlay) overlay.remove();
    state.running = true;
    sessionStorage.setItem('pocketBattle', '1');

    const next = g.current + 1;
    const m = buildStoryGauntletWaveTeam(storyCtx.auxCatalog, storyCtx.allChars, next);
    if (!m || !m.team?.length) return null;
    const teamB = attachForms(m.team, storyCtx.allChars || []);
    // Cada leva usa o PRÓPRIO artefato (o auxId vem da onda). O artefato da leva anterior é
    // desinstalado por replaceEnemy antes de trocar o inimigo.
    const auxB = m.auxId ? (storyCtx.auxCatalog || []).find(a => a.id === m.auxId) || null : null;
    if (m.auxId && !auxB) console.warn(`[game] artefato da leva "${m.auxId}" não existe em auxiliares`);
    battle.level = null;   // História não é Abismo: não mostrar "Andar"
    battle.replaceEnemy(teamB, { auxB, bg: m.bg, boss: null, arena: null });
    statics = { a: statics.a, b: { team: teamB }, boss: null };
    ai = new AI(battle, 'b', { seed: Date.now() + next * 131, level: clampLevel(m.level) });
    ai.wait = 1000;
    try {
        const synB = resolveSynergy(teamB, '');
        if (synB) { applySynergyToBattle(battle, 'b', synB, { listeners: false }); window._pocketSynergies = { ...(window._pocketSynergies || {}), b: synB }; window._pocketSynergiesUI = { ...(window._pocketSynergiesUI || {}), foe: synB }; }
    } catch (e) { console.warn('[synergy story wave]', e); }
    setStoryGauntlet({ ...g, current: next });
    document.title = m.title + ` (${next}/${g.total})`;

    clearInterval(loop);
    startHost();
    publish(true);
    return m;
}

export function getAbismoTeam() { return battle?.players?.a?.team || []; }

export async function advanceAbismoWave() {
    if (!isAbismo() || !battle || !abismoCtx || state.running) return null;
    const run = getAbismoRun();
    if (!run) return null;
    const overlay = $('gameover');
    if (overlay) overlay.remove();
    state.running = true;
    sessionStorage.setItem('pocketBattle', '1');

    const m = await buildAbismoWave({
        run, team: battle.players.a.team, catalog: abismoCtx.catalog,
        bossPool: abismoCtx.bossPool, seed: abismoCtx.seed
    });
    run.lastEnemyIds = (m.teamB || []).map(c => c?.id).filter(Boolean);
    writeAbismoRun(run);
    markAbismoWave({ run, seed: abismoCtx.seed, kind: m.kind, team: battle.players.a.team });
    m.teamB = attachForms(m.teamB, abismoCtx.all || []);
    battle.level = m.level;
    battle.replaceEnemy(m.teamB, { bg: m.bg, boss: m.boss, arena: m.arena });
    statics = { a: statics.a, b: { team: m.teamB, boss: m.boss }, boss: m.boss };
    ai = new AI(battle, 'b', { seed: (abismoCtx.seed || Date.now()) + m.level * 131, level: m.aiLevel });
    ai.wait = 1000;
    if (m.energyBonus) battle.player('a').gain(m.energyBonus);
    try {
        const synB = resolveSynergy(m.teamB, '');
        if (synB) { applySynergyToBattle(battle, 'b', synB, { listeners: false }); window._pocketSynergies = { ...(window._pocketSynergies || {}), b: synB }; window._pocketSynergiesUI = { ...(window._pocketSynergiesUI || {}), foe: synB }; }
    } catch (e) { console.warn('[synergy wave]', e); }
    document.title = m.title;

    clearInterval(loop);
    startHost();
    publish(true);
    return m;
}