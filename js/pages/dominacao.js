// js/pages/dominacao.js — UI da Dominação (tela de mundos + mapa do mundo escolhido)
import { requireLogin } from '../data/cloud.js';
import { getProfile, saveProfile, ownsAux, FORTRESS_DEFENSE_MAX, touchVault } from '../core/save.js';
import { getCharacters } from '../data/catalog.js';
import { applyProgress } from '../core/progression.js';
import { imgSrc } from '../ui/img.js';
import { DOMINATION_WORLDS, DOMINATION_WORLD_ORDER, TERRITORY_TYPES, territoryIncome, territoryArtifact } from '../data/domination-data.js';
import {
    activeDomination, startDomination, abandonDomination, switchDominationWorld, isConquered,
    requirementsMet, pendingIncome, collectAll, collectTerritory, getPendingAmbush, fleeAmbush,
    addToGarrison, removeFromGarrison, storyWorldCleared, agiotaOffer, buyAgiotaProtection,
    academyInfo, upgradeAcademy, effectiveAmbushChance, canConquer, rivalHeldTerritories,
    activeAcademyInRegion, holdsAsStates, dedupeRivalHolds, touchTerritoryState
} from '../core/domination.js';
import { topbar, refreshCoins } from '../ui/meta-ui.js';
import { buildTerritoryDefense } from '../modes/domination-run.js';
import { FORTRESS_DEFENSES, fortressDefenseById } from '../data/fortress-defenses.js';
import { neutralTerritoryDefense } from '../modes/domination-run.js';
import { baseDefenseEntries } from '../modes/raid-run.js';
import { threatLevel, isTooWeak, isRaidTooWeak, TOO_WEAK_MSG } from '../core/threat.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n) => Number(n || 0).toLocaleString('pt-BR');

let catalog = [];
let selectedId = null;
let rivals = [];
let selectedRivalUid = null;
let screen = 'worlds';                                      // 'worlds' = tela de escolha; 'world' = mapa/start
let viewWorldId = activeDomination()?.worldId || 'azaroth';
let selectedRegion = 'all';                                 // filtro do mapa (região da Dominação)

const toast = (msg, erro = false) => {
    const t = $('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.toggle('erro', erro);
    t.style.display = 'block';
    clearTimeout(toast._tm);
    toast._tm = setTimeout(() => { t.style.display = 'none'; t.classList.remove('erro'); }, 4200);
};

function myThreat() {
    const p = getProfile();
    const guards = (p.base?.guards || []).map(id => {
        const e = p.chars[id];
        return e ? { id, lv: e.lv, spent: e.spent, awake: e.awake } : null;
    }).filter(Boolean);
    return threatLevel(guards, catalog, {
        fortressDefenses: p.base?.fortressDefenses || (p.base?.fortressDefense ? [p.base.fortressDefense] : []),
        defenseAux: p.base?.defenseAux || null
    });
}

function defenseThreatFor(target) {
    const entries = target.defenders?.length ? target.defenders
        : (target.guards?.length ? target.guards : baseDefenseEntries(target, catalog));
    return threatLevel(entries, catalog, {
        fortressDefenses: target.fortressDefenses || (target.fortressDefense ? [target.fortressDefense] : []),
        defenseAux: target.defenseAux || null,
        trainingLevel: target.trainingLevel || 0
    });
}

function findChar(id) { return catalog.find(c => c.id === id) || null; }

function charName(id) {
    const c = findChar(id);
    return c ? c.name : id;
}

// Posse pública: todos os rivais que dominam este território. O mapa mostra sempre,
// sem precisar selecionar ninguém — a base assentada no mundo é visível para todos.
function holdOf(rival, territoryId) {
    const holds = rival?.domination?.holds;
    if (Array.isArray(holds)) return holds.find(h => h?.id === territoryId) || null;
    return (rival?.domination?.conquered || []).includes(territoryId)
        ? { id: territoryId, garrison: [] }
        : null;
}

function rivalHolders(territoryId) {
    // Base já dominada por você: nunca mostra rival/ataque aqui, só protetores e mecânicas da base.
    if (isConquered(territoryId)) return [];
    return rivals
        .map(rival => ({ rival, hold: holdOf(rival, territoryId) }))
        .filter(x => x.hold);
}

// Territórios rival não travam o desbloqueio: viram requisito satisfeito nas vilas seguintes.
const rivalIds = () => rivalHeldTerritories(rivals);

// Inicia um raid (Fortaleza ou território) e deixa a tentativa registrada na base da vítima.
async function startRaidAgainst(target, label) {
    try {
        if (isRaidTooWeak(target, defenseThreatFor(target).total, myThreat().total)) { toast(TOO_WEAK_MSG); return; }
        const raid = await import('../modes/raid-run.js');
        raid.setRaidTarget(target);
        raid.startRaidRun(target);
        const raidId = raid.getRaidRun()?.raidId || null;
        try {
            const bp = await import('../data/base-public.js');
            await bp.claimRaidOnVictim(target, {
                coins: 0, auxId: null, win: false, attempted: true,
                territoryId: target.territoryId || null,
                kind: target.kind || 'base',
                capture: !!target.capture,
                team: raid.raidAttackerTeam(), raidId
            });
        } catch (e) { console.warn('[dominação] tentativa não registrada', e); }
        location.href = 'pages/seletor.html?modo=raid';
    } catch (e) {
        console.warn('[dominação] falha ao iniciar ataque', e);
        toast(`Não foi possível iniciar o ataque ${label} agora.`);
    }
}

// Ataca uma vila/castelo de um rival. Protetores defendem; sem eles, NPCs do mundo defendem.
async function attackRivalTerritory(rival, t, world) {
    const hold = holdOf(rival, t.id);
    const garrison = (hold?.garrison || []).filter(Boolean);
    // A defesa não vem só do território atacado: a academia ativa da REGIÃO treina os NPCs
    // que defendem qualquer base dessa área. Acampamento destruído = nível zero.
    const camp = activeAcademyInRegion(world.id, t.regionId, holdsAsStates(rival));
    const academyLevel = camp?.level || 0;
    let soldiers = [];
    if (!garrison.length || academyLevel > 0) {
        try {
            // Mesmo com protetores, uma academia aprimorada acrescenta soldados automáticos.
            soldiers = await buildTerritoryDefense({ worldId: world.id, territory: t, catalog, seed: Date.now(), trainingLevel: academyLevel });
        } catch (e) { console.warn('[dominação] não consegui montar a defesa do território', e); }
    }
    // buildRaidEnemy prioriza `defenders` e espera fichas completas, não só {id,lv}.
    const garrisonDefs = garrison.map(g => {
        const ficha = catalog.find(c => c.id === g.id);
        return ficha ? applyProgress(ficha, { lv: g.lv || 1, spent: g.spent || {}, awake: g.awake || {}, xp: 0 }) : null;
    }).filter(Boolean);
    const defenders = [...garrisonDefs, ...soldiers];
    if (!defenders.length) {
        toast('Não há defensores disponíveis neste território.');
        return;
    }
    await startRaidAgainst({
        ...rival,
        kind: 'territory', territoryId: t.id, territoryName: t.name,
        worldId: world.id, bg: `world-${world.id}`,
        guards: [], defenders, exposed: [], defenseAux: null, capture: true,
        trainingLevel: academyLevel,
        fortressDefenses: hold?.fortressDefenses || (hold?.fortressDefense ? [hold.fortressDefense] : []),
        fortressDefense: (hold?.fortressDefenses || (hold?.fortressDefense ? [hold.fortressDefense] : []))[0] || null
    }, `à ${t.name}`);
}

function render() {
    refreshCoins();
    const dom = activeDomination();
    const inPicker = screen === 'worlds';
    $('worlds-box').style.display = inPicker ? '' : 'none';
    $('start-box').style.display = (!inPicker && !dom) ? '' : 'none';
    $('active-box').style.display = (!inPicker && dom) ? '' : 'none';
    const rivalsSec = $('rivals-sec');
    if (rivalsSec) rivalsSec.style.display = inPicker ? 'none' : '';

    if (inPicker) { renderWorldPicker(); return; }

    const worldId = dom?.worldId || viewWorldId;
    const world = DOMINATION_WORLDS[worldId] || DOMINATION_WORLDS['azaroth'];
    if (!world) return;
    viewWorldId = world.id;

    $('world-sub').textContent = world.mapHint || 'Conquiste territórios e colete renda.';
    if ($('start-box')) $('start-box').dataset.world = world.id;
    if ($('rivals-title')) $('rivals-title').textContent = `Rivais em ${world.name}`;
    if ($('rivals-hint')) $('rivals-hint').textContent = `Jogadores com dominação em ${world.name} ficam visíveis para todos. Veja onde dominaram e ataque a fortaleza/base assentada no mundo.`;
    const rules = $('rules-list');
    if (rules) {
        rules.innerHTML = `• <b>Requisito:</b> conclua todas as fases de ${esc(world.name)} no Modo História para iniciar a dominação deste mundo.<br>
        • <b>Mapa:</b> ${world.territories.length} bases em ${(world.regions || []).length} regiões, divididas em locais e áreas (Acesso → Interior → Reduto). Dificuldade cresce de Fácil a Chefe.<br>
        • <b>Artefatos:</b> cada região guarda um artefato exclusivo, que só pode ser encontrado ao conquistar bases daqui (o castelo final tem o seu próprio).<br>
        • <b>Emboscadas:</b> ao conquistar uma base (além da luta contra a equipe local), outros grupos podem atacar logo em seguida. Enfrente os atacantes para ganhar moedas extras; recuar não custa nada além da recompensa.<br>
        • <b>Academias e acampamentos:</b> cada academia protege a região inteira: rivais e NPCs que atacam qualquer base da área enfrentam seus soldados automáticos mais fortes. O nível é da academia (até 3). Se o acampamento for destruído, a região fica sem essa defesa — a base continua sua.<br>
        • <b>Guarnição exclusiva:</b> personagens alocados em um território não podem ser usados em mais nada enquanto estiverem lá.<br>
        • <b>Fadiga de invasão:</b> personagens usados para conquistar/invadir ficam cansados e não podem participar de <b>raids/Coliseu até o dia seguinte</b> (Modo História continua normal).<br>
        • <b>Renda:</b> territórios conquistados geram moedas por dia (acumula até 3 dias). Colete aqui.<br>
        • <b>Rivais:</b> todas as bases dominadas aparecem no mapa, suas e dos outros. Clique numa vila/castelo marcado para ver os protetores e atacar — os protetores defendem e, se você vencer, o dono perde o território. Bases podem ser atacadas mesmo que a defesa seja menor que a sua; só a fortaleza do rival respeita o limite de alvo muito fraco. Você não é obrigado a atacar rival: uma base rival ocupada não trava as vilas seguintes, então sempre há rota neutra para continuar.<br>
        • <b>Castelo final:</b> ${esc(world.mapLabels?.castle || `o último castelo de ${world.name}`)} — conquista muito difícil com batalha de chefe.`;
    }
    if ($('label-north')) $('label-north').textContent = world.mapLabels?.north || `${world.name} — norte`;
    if ($('label-roads')) $('label-roads').textContent = world.mapLabels?.roads || `Rotas de ${world.name}`;
    if ($('label-forest')) $('label-forest').textContent = world.mapLabels?.forest || `Regiões de ${world.name}`;
    if ($('label-castle')) $('label-castle').textContent = world.mapLabels?.castle || `🏰 ${world.name}`;
    renderRivals(world, !!dom);

    if (!dom) { renderStartState(world); return; }
    if (!DOMINATION_WORLDS[dom.worldId]) return;

    $('active-title').textContent = `Dominação — ${world.name}`;
    $('active-hint').textContent = world.mapHint || '';

    const territories = world.territories;
    let owned = 0, perDay = 0, pending = 0;
    for (const t of territories) {
        if (isConquered(t.id)) {
            owned++;
            perDay += territoryIncome(t);
            pending += pendingIncome(t.id);
        }
    }
    $('stat-owned').textContent = `Territórios: ${owned}/${territories.length}`;
    $('stat-income').textContent = `Renda/dia: ${fmt(perDay)} 🪙`;
    $('stat-pending').textContent = `Pendente: ${fmt(pending)} 🪙`;
    if ($('stat-ambush')) $('stat-ambush').textContent = `Emboscadas: ${dom.ambushesWon || 0}✅ / ${dom.ambushesLost || 0}❌`;

    renderRegionFilter(world);
    renderAmbush(world);
    renderAgiota(dom);
    renderTerrain(world);
    renderMap(world);
    renderPanel(world);
}

function renderRegionFilter(world) {
    const box = $('region-filter');
    if (!box) return;
    if (selectedRegion !== 'all' && !(world.regions || []).some(r => r.id === selectedRegion)) selectedRegion = 'all';
    const item = (id, icon, name, count, artifact) => `<button type="button" class="region-btn ${selectedRegion === id ? 'on' : ''}" data-region="${esc(id)}">
        <b>${icon || '📍'} ${esc(name)}</b><small>${count} base(s)${artifact ? ` · 🧩 ${esc(artifact.name)}` : ''}</small>
    </button>`;
    box.innerHTML = item('all', '🗺️', 'Todas as regiões', world.territories.length, null)
        + (world.regions || []).map(r => item(r.id, r.icon, r.name,
            world.territories.filter(t => t.regionId === r.id).length, r.artifact)).join('');
    box.querySelectorAll('[data-region]').forEach(btn => btn.addEventListener('click', () => {
        selectedRegion = btn.dataset.region;
        selectedId = null;
        render();
    }));
}

function renderAmbush(world) {
    const box = $('ambush-box');
    if (!box) return;
    const a = getPendingAmbush();
    if (!a) { box.style.display = 'none'; box.innerHTML = ''; return; }
    box.style.display = '';
    const t = world.territories.find(x => x.id === a.territoryId);
    box.innerHTML = `
        <h2 style="margin:0 0 6px;color:#ff7675">⚠️ Emboscada pendente</h2>
        <p class="hint" style="margin:0 0 10px"><b style="color:#ff9b9b">${esc(a.attackerName || 'Outros atacantes')}</b> armou uma emboscada em <b style="color:#fff">${esc(t?.name || a.name || a.territoryId)}</b> logo após a conquista: além da equipe local, você vai enfrentar quem tentou te surpreender. Enfrente os atacantes para garantir <b style="color:#f1c40f">${fmt(a.rewardCoins)} 🪙</b>; se perder, até <b style="color:#ff7675">${fmt(a.penaltyCoins)} 🪙</b> podem ser tomados. O território continua seu de qualquer forma.</p>
        <div class="row">
            <button id="btn-ambush-fight" class="btn primary" type="button">⚔️ Enfrentar emboscada</button>
            <button id="btn-ambush-flee" class="btn ghost" type="button">Recuar (sem recompensa)</button>
        </div>`;
    box.querySelector('#btn-ambush-fight')?.addEventListener('click', () => {
        location.href = `pages/seletor.html?modo=dominacao&world=${encodeURIComponent(world.id)}&territory=${encodeURIComponent(a.territoryId)}&ambush=1`;
    });
    box.querySelector('#btn-ambush-flee')?.addEventListener('click', () => {
        if (!confirm('Recuar da emboscada? Você não recebe a recompensa extra.')) return;
        fleeAmbush();
        toast('Você recuou da emboscada.');
        render();
    });
}

function renderAgiota(dom) {
    const status = $('agiota-status');
    const btn = $('btn-agiota');
    if (!status || !btn) return;
    const offer = agiotaOffer();
    if (!offer) { status.textContent = 'Sem dominação ativa.'; btn.disabled = true; return; }
    const active = offer.active;
    const until = offer.protectedUntil ? new Date(offer.protectedUntil).toLocaleString('pt-BR') : '';
    status.innerHTML = active
        ? `✅ Proteção ativa em <b>${esc(offer.worldName)}</b> até <b>${esc(until)}</b>. Ataques NPC não serão gerados enquanto durar.`
        : `Sem proteção. Pague <b>${fmt(offer.price)} 🪙</b> por 24h para não ser atacado por NPCs em <b>${esc(offer.worldName)}</b>.`;
    btn.disabled = false;
    btn.textContent = active ? `Renovar (+24h) — ${fmt(offer.price)} 🪙` : `Pagar proteção — ${fmt(offer.price)} 🪙`;
}

function renderWorldPicker() {
    const grid = $('worlds-grid');
    if (!grid) return;
    const dom = activeDomination();
    const activeWorld = dom ? DOMINATION_WORLDS[dom.worldId] : null;
    grid.innerHTML = DOMINATION_WORLD_ORDER.map(id => DOMINATION_WORLDS[id]).filter(Boolean).map(w => {
        const isActive = dom?.worldId === w.id;
        const cleared = storyWorldCleared(w.id);
        const switching = !!dom && !isActive;
        const blocked = switching && !cleared;
        const status = isActive ? '✅ Dominação ativa'
            : !cleared ? '🔒 História pendente'
            : '✅ Disponível';
        const color = isActive ? '#f1c40f' : !cleared ? '#ff7675' : '#55efc4';
        return `<button type="button" class="world-card ${isActive ? 'on' : ''}" data-world="${esc(w.id)}" ${blocked ? 'disabled' : ''} style="${isActive ? `border-color:${color}` : ''}">
            <span class="wico" style="color:${esc(w.color || '#fff')}">${esc(w.icon || '🌍')}</span>
            <b>${esc(w.name)}</b>
            <small>${esc(w.tagline || '')}</small>
            <small>${esc(w.mapHint || '')}</small>
            <span class="status" style="color:${color}">${status}${switching && !blocked ? ` · troca abandona ${esc(activeWorld?.name || 'o mundo atual')}` : ''}</span>
        </button>`;
    }).join('');
    grid.querySelectorAll('[data-world]').forEach(btn => btn.addEventListener('click', () => chooseWorld(btn.dataset.world)));
}

function chooseWorld(worldId) {
    const w = DOMINATION_WORLDS[worldId];
    if (!w) return;
    const dom = activeDomination();
    const enter = () => {
        viewWorldId = worldId;
        screen = 'world';
        selectedId = null;
        selectedRivalUid = null;
        selectedRegion = 'all';
        rivals = [];
        render();
        loadRivals(worldId).then(() => render());
    };
    if (!dom || dom.worldId === worldId) { enter(); return; }

    const oldWorld = DOMINATION_WORLDS[dom.worldId];
    if (!storyWorldCleared(worldId)) { toast(`Conclua todas as fases de ${w.name} na História antes de trocar.`); return; }
    if (!confirm(`Trocar a dominação para ${w.name}?\n\nTodas as bases, rendas pendentes e guarnições em ${oldWorld?.name || dom.worldId} serão abandonadas automaticamente.`)) return;
    const r = switchDominationWorld(worldId);
    if (!r.ok) {
        toast(r.reason === 'story'
            ? `Conclua todas as fases de ${w.name} na História antes de trocar.`
            : 'Não foi possível trocar de mundo.');
        return;
    }
    enter();
    toast(r.started
        ? `${oldWorld?.name || 'Mundo anterior'} abandonado. Dominação iniciada em ${w.name}!`
        : `${oldWorld?.name || 'Mundo anterior'} abandonado. Escolha como começar em ${w.name}.`);
    import('../data/base-public.js').then(bp => bp.syncMyBase?.()).catch(e => console.warn('[dominação] falha ao publicar troca de mundo', e));
}

function renderStartState(world) {
    const btn = $('btn-start');
    const note = $('start-req');
    const title = $('start-box')?.querySelector('h2');
    const hint = $('start-box')?.querySelector('.hint');
    const cleared = storyWorldCleared(world.id);
    if (title) title.textContent = `Iniciar Dominação em ${world.name}`;
    if (hint) hint.innerHTML = `${esc(world.name)}: ${esc(world.mapHint || 'conquiste territórios, guarneça e colete renda.')} Você pode ter apenas <b>1 dominação ativa por vez</b>.`;
    if (btn) {
        btn.disabled = !cleared;
        btn.title = cleared ? '' : `Conclua todas as fases de ${world.name} no Modo História.`;
        btn.textContent = `⚔️ Iniciar em ${world.name}`;
    }
    if (note) {
        note.innerHTML = cleared
            ? `✅ Requisito cumprido: todas as fases de ${esc(world.name)} foram concluídas no Modo História.`
            : `🔒 Requisito pendente: conclua todas as fases de ${esc(world.name)} no Modo História para iniciar.`;
        note.style.color = cleared ? '#55efc4' : '#ffeaa7';
    }
}

function nodeClass(t, worldId, held = []) {
    const conquered = isConquered(t.id);
    const ok = requirementsMet(worldId, t.id, { rivalTerritories: held });
    if (conquered) return 'node conquered' + (selectedId === t.id ? ' selected' : '');
    if (ok) return 'node available' + (selectedId === t.id ? ' selected' : '');
    return 'node locked' + (selectedId === t.id ? ' selected' : '');
}

function renderTerrain(world) {
    const map = $('map');
    if (!map) return;
    map.dataset.world = world.id;
    const box = $('map-terrain');
    if (!box) return;
    const W = 1000, H = 625; // viewBox 16:10
    const common = `<defs>
      <filter id="noise"><feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="2" stitchTiles="stitch" result="n"/><feColorMatrix type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 .08 0"/><feBlend in="SourceGraphic" mode="overlay"/></filter>
      <linearGradient id="river" x1="0" x2="1"><stop offset="0" stop-color="var(--map-path)" stop-opacity=".0"/><stop offset=".5" stop-color="var(--map-path)" stop-opacity=".35"/><stop offset="1" stop-color="var(--map-path)" stop-opacity=".0"/></linearGradient>
    </defs>`;

    const themes = {
        azaroth: `
          <rect width="${W}" height="${H}" fill="transparent"/>
          <g filter="url(#noise)" opacity=".95">
            <ellipse cx="760" cy="430" rx="250" ry="170" fill="var(--map-land)" opacity=".35"/>
            <ellipse cx="790" cy="470" rx="190" ry="130" fill="var(--map-land2)" opacity=".28"/>
            <ellipse cx="220" cy="170" rx="210" ry="120" fill="#7a8b97" opacity=".18"/>
            <ellipse cx="280" cy="500" rx="180" ry="120" fill="#8a7653" opacity=".16"/>
          </g>
          <g fill="none" stroke="var(--map-path)" stroke-linecap="round">
            <path d="M70,300 C210,250 320,360 470,320 C620,280 720,220 920,280" stroke-width="18" opacity=".18"/>
            <path d="M70,300 C210,250 320,360 470,320 C620,280 720,220 920,280" stroke-width="4" opacity=".45" stroke-dasharray="2 10"/>
            <path d="M260,80 C280,180 240,250 300,330 C360,410 340,490 280,570" stroke-width="12" opacity=".12"/>
            <path d="M520,60 C500,170 560,240 520,330 C480,420 540,500 500,590" stroke-width="12" opacity=".10"/>
          </g>
          <g fill="var(--map-land2)" opacity=".35">
            ${[ [690,360],[740,390],[820,350],[860,410],[720,460],[800,470],[650,420],[900,450],[760,520],[840,530],[680,510],[610,450] ].map(([x,y],i)=>`<circle cx="${x}" cy="${y}" r="${10+(i%3)*5}"/>`).join('')}
          </g>
          <g stroke="rgba(80,60,35,.25)" stroke-width="2" fill="none" opacity=".6">
            <path d="M500,0 L500,625 M0,312 L1000,312"/>
          </g>`,
        silversword: `
          <rect width="${W}" height="${H}" fill="transparent"/>
          <g filter="url(#noise)">
            <ellipse cx="250" cy="190" rx="220" ry="140" fill="var(--map-land)" opacity=".22"/>
            <ellipse cx="760" cy="440" rx="230" ry="150" fill="var(--map-land)" opacity=".20"/>
            <ellipse cx="510" cy="320" rx="140" ry="100" fill="#6a5f72" opacity=".10"/>
          </g>
          <g fill="none" stroke="var(--map-path)" stroke-linecap="round">
            <path d="M40,315 C200,290 350,350 500,315 C650,280 800,330 960,300" stroke-width="16" opacity=".16"/>
            <path d="M40,315 C200,290 350,350 500,315 C650,280 800,330 960,300" stroke-width="3" opacity=".35"/>
            <path d="M500,40 C480,160 530,240 500,315 C470,390 520,470 500,585" stroke-width="14" opacity=".12"/>
            <path d="M500,40 C480,160 530,240 500,315 C470,390 520,470 500,585" stroke-width="2.5" opacity=".3"/>
          </g>
          <g fill="rgba(255,255,255,.06)" stroke="rgba(255,255,255,.09)" stroke-width="2">
            ${[[120,120,70,40],[300,220,55,35],[640,110,80,45],[760,230,60,40],[180,430,65,38],[350,500,75,42],[670,410,70,40],[820,520,60,35]].map(([x,y,w,h])=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="4"/>`).join('')}
          </g>
          <g stroke="rgba(180,160,200,.18)" stroke-width="2" fill="none"><path d="M500,0 L500,625 M0,312 L1000,312"/></g>`,
        midgard: `
          <rect width="${W}" height="${H}" fill="transparent"/>
          <g filter="url(#noise)">
            <path d="M0,360 C120,330 180,390 280,360 C360,335 420,280 520,320 C620,360 700,420 820,390 C900,365 940,330 1000,350 L1000,625 L0,625 Z" fill="var(--map-land)" opacity=".28"/>
            <ellipse cx="210" cy="150" rx="170" ry="90" fill="#dceef8" opacity=".18"/>
            <ellipse cx="740" cy="170" rx="190" ry="100" fill="#dceef8" opacity=".14"/>
          </g>
          <g fill="none" stroke="#dceef8" stroke-linecap="round" opacity=".35">
            <path d="M80,250 C160,210 220,260 300,230" stroke-width="8"/>
            <path d="M600,240 C680,200 760,250 860,220" stroke-width="8"/>
            <path d="M420,520 C500,470 560,540 650,500" stroke-width="10"/>
          </g>
          <g fill="none" stroke="var(--map-path)" stroke-width="3" stroke-dasharray="3 12" opacity=".4">
            <path d="M90,320 C250,280 360,360 500,330 C650,300 760,360 920,320"/>
            <path d="M500,70 C470,180 540,250 500,330 C460,410 530,500 500,590"/>
          </g>
          <g fill="#cfe5f2" opacity=".22">${[[160,110],[230,140],[700,120],[780,150],[120,470],[860,500]].map(([x,y])=>`<path d="M${x} ${y} l18 -28 l18 28 z"/>`).join('')}</g>
          <g stroke="rgba(200,230,255,.14)" stroke-width="2" fill="none"><path d="M500,0 L500,625 M0,312 L1000,312"/></g>`,
        sabath: `
          <rect width="${W}" height="${H}" fill="transparent"/>
          <g filter="url(#noise)">
            <ellipse cx="760" cy="460" rx="250" ry="160" fill="#2b1418" opacity=".35"/>
            <ellipse cx="250" cy="180" rx="220" ry="130" fill="var(--map-land)" opacity=".18"/>
            <ellipse cx="500" cy="320" rx="90" ry="70" fill="#51181f" opacity=".12"/>
          </g>
          <g fill="none" stroke="#7a3a40" stroke-linecap="round" opacity=".35">
            <path d="M60,312 C180,280 320,360 500,312 C680,264 820,350 940,300" stroke-width="14"/>
            <path d="M500,50 C460,170 540,240 500,312 C460,384 540,470 500,580" stroke-width="12"/>
          </g>
          <g fill="none" stroke="rgba(255,120,120,.12)" stroke-width="2">
            <path d="M120,420 l40 20 l-30 35 M740,120 l35 30 l-45 15 M820,500 l30 -25 l20 35 M220,520 l50 -10 l-20 40"/>
          </g>
          <g fill="rgba(255,90,90,.06)">${[[760,450],[810,490],[700,500],[850,420],[730,530]].map(([x,y],i)=>`<circle cx="${x}" cy="${y}" r="${26+i*8}"/>`).join('')}</g>
          <g stroke="rgba(255,120,120,.12)" stroke-width="2" fill="none"><path d="M500,0 L500,625 M0,312 L1000,312"/></g>`,
        tellus: `
          <rect width="${W}" height="${H}" fill="transparent"/>
          <g filter="url(#noise)">
            <ellipse cx="260" cy="430" rx="230" ry="150" fill="#d1b06b" opacity=".22"/>
            <ellipse cx="740" cy="200" rx="210" ry="130" fill="var(--map-land)" opacity=".24"/>
            <ellipse cx="720" cy="470" rx="190" ry="120" fill="var(--map-land2)" opacity=".18"/>
          </g>
          <g fill="none" stroke="var(--map-path)" stroke-linecap="round">
            <path d="M70,310 C220,260 340,360 500,310 C660,260 780,360 930,300" stroke-width="14" opacity=".22"/>
            <path d="M500,60 C470,170 540,240 500,310 C460,380 530,470 500,580" stroke-width="12" opacity=".18"/>
          </g>
          <g fill="rgba(255,255,255,.16)">
            ${[[150,120],[220,90],[760,80],[830,110],[600,560],[680,530]].map(([x,y],i)=>`<g opacity="${.45-i%3*.08}"><circle cx="${x}" cy="${y}" r="2"/><circle cx="${x+16}" cy="${y+8}" r="1.5"/><circle cx="${x-12}" cy="${y+14}" r="1.8"/></g>`).join('')}
          </g>
          <g stroke="rgba(255,245,180,.3)" stroke-width="2" fill="none" opacity=".7">
            <path d="M470,285 l30 -50 l30 50 z" />
            <circle cx="500" cy="300" r="22" opacity=".35"/>
          </g>
          <g stroke="rgba(255,255,255,.12)" stroke-width="2" fill="none"><path d="M500,0 L500,625 M0,312 L1000,312"/></g>`,
        condor: `
          <rect width="${W}" height="${H}" fill="transparent"/>
          <g filter="url(#noise)" opacity=".9">
            <rect x="40" y="40" width="420" height="230" rx="18" fill="var(--map-land)" opacity=".18"/>
            <rect x="540" y="40" width="420" height="230" rx="18" fill="var(--map-land2)" opacity=".14"/>
            <rect x="40" y="355" width="420" height="230" rx="18" fill="var(--map-land2)" opacity=".14"/>
            <rect x="540" y="355" width="420" height="230" rx="18" fill="var(--map-land)" opacity=".16"/>
          </g>
          <g stroke="rgba(255,255,255,.08)" stroke-width="2">
            ${[120,200,280,360,620,700,780,860].map(x=>`<path d="M${x},40 L${x},270 M${x},355 L${x},585"/>`).join('')}
            ${[100,160,220,415,475,535].map(y=>`<path d="M40,${y} L460,${y} M540,${y} L960,${y}"/>`).join('')}
          </g>
          <g fill="none" stroke="var(--map-path)" stroke-linecap="round">
            <path d="M30,312 C220,312 350,312 500,312 C650,312 780,312 970,312" stroke-width="18" opacity=".22"/>
            <path d="M30,312 C220,312 350,312 500,312 C650,312 780,312 970,312" stroke-width="3" opacity=".7" stroke-dasharray="18 14"/>
            <path d="M500,30 C500,150 500,230 500,312 C500,394 500,470 500,595" stroke-width="16" opacity=".18"/>
            <path d="M500,30 C500,150 500,230 500,312 C500,394 500,470 500,595" stroke-width="3" opacity=".65" stroke-dasharray="18 14"/>
          </g>
          <g fill="rgba(88,182,255,.10)" stroke="rgba(88,182,255,.2)" stroke-width="1.5">
            ${[[90,90,40,26],[170,150,55,30],[320,190,50,34],[610,95,65,30],[760,170,45,38],[130,430,52,30],[290,500,60,34],[670,420,58,32],[810,510,48,28]].map(([x,y,w,h])=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3"/>`).join('')}
          </g>
          <g stroke="rgba(255,209,102,.16)" stroke-width="2" fill="none"><path d="M500,0 L500,625 M0,312 L1000,312"/></g>`,
    };

    const body = themes[world.id] || themes.azaroth;
    box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true" focusable="false">${common}${body}</svg>`;
}

function renderMap(world) {
    const map = $('map');
    // preserva labels
    map.querySelectorAll('.node').forEach(n => n.remove());
    const shown = selectedRegion === 'all'
        ? world.territories
        : world.territories.filter(t => t.regionId === selectedRegion);
    const held = rivalIds();
    for (const t of shown) {
        const btn = document.createElement('button');
        btn.type = 'button';
        let cls = nodeClass(t, world.id, held);
        const holders = rivalHolders(t.id);
        const mine = isConquered(t.id);
        if (holders.length) cls += ' rival-owned';
        if (selectedRivalUid && holders.some(h => h.rival.uid === selectedRivalUid)) cls += ' rival-focus';
        btn.className = cls;
        btn.style.left = `${t.x}%`;
        btn.style.top = `${t.y}%`;
        const income = territoryIncome(t);
        const status = mine ? '✅' : (requirementsMet(world.id, t.id, { rivalTerritories: held }) ? '⚔️' : '🔒');
        const owners = [];
        if (mine) owners.push('<span class="owner mine">⚑ Sua base</span>');
        for (const { rival, hold } of holders) {
            const protectors = (hold.garrison || []).length;
            owners.push(`<span class="owner rival">⚑ ${esc(rival.username || 'Rival')}${protectors ? ` 🛡️${protectors}` : ''}</span>`);
        }
        const place = [t.region, t.locale, t.area].filter(Boolean).join(' · ');
        btn.innerHTML = `<b>${status} ${esc(t.name)}</b><small>${income ? `${fmt(income)}🪙/dia` : (t.bossFight ? 'Chefe' : 'Especial')}</small>${place ? `<small class="place">${esc(place)}</small>` : ''}${owners.length ? `<small class="owners">${owners.join(' ')}</small>` : ''}`;
        let title = `${t.desc || t.name}\n📍 ${place}${t.difficultyLabel ? `\nDificuldade: ${t.difficultyLabel}` : ''}${t.ambushChance ? `\n⚠️ Emboscada: ${Math.round(t.ambushChance * 100)}%` : ''}${t.artifactName ? `\n🧩 ${t.artifactName}` : ''}`;
        if (mine) title += '\nSua base (guarnição visível no painel)';
        for (const { rival, hold } of holders) {
            const names = (hold.garrison || []).map(g => g.id).join(', ');
            title += `\nDominado por: ${rival.username || 'Rival'}${names ? ` · protetores: ${names}` : ' · sem protetores'}`;
        }
        btn.title = title;
        btn.onclick = () => { selectedId = t.id; render(); };
        map.appendChild(btn);
    }
    renderMapList(world);
}

// Lista de territórios (celular): substitui os pinos absolutos, que se sobrepõem em telas estreitas.
function renderMapList(world) {
    const box = $('map-list');
    if (!box) return;
    const shown = selectedRegion === 'all'
        ? world.territories
        : world.territories.filter(t => t.regionId === selectedRegion);
    const held = rivalIds();
    const regionIds = [...new Set(shown.map(t => t.regionId || 'none'))];

    const item = (t) => {
        const mine = isConquered(t.id);
        const open = requirementsMet(world.id, t.id, { rivalTerritories: held });
        const holders = rivalHolders(t.id);
        const status = mine ? '✅' : open ? '⚔️' : '🔒';
        const income = territoryIncome(t);
        const typeLabel = TERRITORY_TYPES[t.type]?.label || t.type || 'Base';
        const diff = Math.max(1, Math.min(5, Number(t.difficulty) || 1));
        const owners = [];
        if (mine) owners.push('<span class="owner mine">⚑ Sua</span>');
        for (const { rival, hold } of holders) {
            const n = (hold.garrison || []).length;
            owners.push(`<span class="owner rival">⚑ ${esc(rival.username || 'Rival')}${n ? ` 🛡️${n}` : ''}</span>`);
        }
        return `<button type="button" class="ml-item${selectedId === t.id ? ' on' : ''}" data-terr="${esc(t.id)}">
            <span class="ml-ico" aria-hidden="true">${status}</span>
            <span class="ml-body">
                <b>${esc(t.name)}</b>
                <small>${esc(typeLabel)} · ${income ? `${fmt(income)} 🪙/dia` : (t.bossFight ? 'Chefe' : 'Especial')} · Dif. ${diff}/5</small>
                ${owners.length ? `<span class="ml-owners">${owners.join('')}</span>` : ''}
            </span>
            <span class="ml-go" aria-hidden="true">›</span>
        </button>`;
    };

    box.innerHTML = regionIds.map(rid => {
        const region = (world.regions || []).find(r => r.id === rid);
        const items = shown.filter(t => (t.regionId || 'none') === rid).map(item).join('');
        return `<div class="ml-group">
            ${region ? `<div class="ml-head">${esc(region.icon || '📍')} ${esc(region.name)}</div>` : ''}
            <div class="ml-items">${items || '<p class="hint" style="padding:10px 12px;margin:0">Nenhum território nesta região.</p>'}</div>
        </div>`;
    }).join('') || '<p class="hint">Nenhum território nesta região.</p>';

    box.querySelectorAll('[data-terr]').forEach(btn => btn.addEventListener('click', () => {
        selectedId = btn.dataset.terr;
        render();
        setTimeout(() => $('panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 30);
    }));
}

async function loadRivals(worldId) {
    try {
        const mod = await import('../data/base-public.js');
        if (!mod?.listDominationRivals) { rivals = []; return; }
        // Mesmo vindo de outro caminho, uma vila tem no máximo um dono público.
        rivals = dedupeRivalHolds(await mod.listDominationRivals(worldId, 20) || []);
    } catch (e) {
        console.warn('[dominação] rivais indisponíveis', e);
        rivals = [];
    }
    if (selectedRivalUid && !rivals.some(r => r.uid === selectedRivalUid)) selectedRivalUid = null;
}

function renderRivals(world, canViewMap = false) {
    const list = $('rivals-list');
    const hint = $('rivals-hint');
    if (!list) return;
    const worldName = world?.name || 'Azaroth';
    if (!rivals.length) {
        list.innerHTML = '';
        if (hint) hint.textContent = `Nenhum outro jogador com dominação visível em ${worldName} agora (ou sem conexão). A fortaleza/base assentada no mundo fica visível e pode ser atacada quando houver rivais.`;
        return;
    }
    if (hint) hint.textContent = `Todas as bases dominadas em ${worldName} aparecem no mapa. Clique numa vila/castelo marcado para ver os protetores e atacar — bases são atacáveis mesmo sendo mais fracas; o limite de alvo muito fraco vale só para a fortaleza do rival.`;
    list.innerHTML = rivals.map(r => {
        const conquered = r.domination?.conquered || [];
        const selected = selectedRivalUid === r.uid;
        const def = defenseThreatFor(r);
        const weak = isTooWeak(def.total, myThreat().total);
        const chips = conquered.map(id => {
            const t = world?.territories?.find(x => x.id === id);
            if (!t) return '';
            const hold = holdOf(r, id);
            const protectors = (hold?.garrison || []).length;
            return `<button type="button" class="chip" data-territory="${esc(id)}" data-owner="${esc(r.uid)}" title="Ver no mapa">${esc(t.name)}${protectors ? ` 🛡️${protectors}` : ''}</button>`;
        }).join('');
        return `<div class="rival" data-rival="${esc(r.uid)}" style="${selected ? 'border-color:#ff7675;box-shadow:0 0 0 1px rgba(255,118,117,.25) inset' : ''}">
            <h4>${esc(r.username || 'Sem nome')}</h4>
            <p>${conquered.length} território(s) dominado(s)</p>
            <p style="color:${def.color};font-weight:700;font-size:.82rem">⚡ Ameaça: ${def.total} — ${def.label}${weak ? ` <span style="color:#ff7675">· ${esc(TOO_WEAK_MSG)}</span>` : ''}</p>
            <div class="chips">${chips || '<span class="hint">Sem territórios públicos.</span>'}</div>
            <div class="row" style="margin-top:8px">
                ${canViewMap ? `<button class="btn ghost" type="button" data-view="${esc(r.uid)}">${selected ? 'Tirar destaque' : 'Destacar no mapa'}</button>` : ''}
                <button class="btn primary" type="button" data-attack="${esc(r.uid)}">⚔️ Atacar fortaleza</button>
            </div>
        </div>`;
    }).join('');

    list.querySelectorAll('[data-view]').forEach(btn => btn.addEventListener('click', () => {
        selectedRivalUid = selectedRivalUid === btn.dataset.view ? null : btn.dataset.view;
        render();
    }));
    list.querySelectorAll('[data-territory]').forEach(btn => btn.addEventListener('click', () => {
        selectedId = btn.dataset.territory;
        const t = world?.territories?.find(x => x.id === selectedId);
        if (t?.regionId) selectedRegion = t.regionId;
        selectedRivalUid = btn.dataset.owner;
        render();
        $('map')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }));
    list.querySelectorAll('[data-attack]').forEach(btn => btn.addEventListener('click', async () => {
        const r = rivals.find(x => x.uid === btn.dataset.attack);
        if (!r) return;
        await startRaidAgainst(r, 'à fortaleza');
    }));
}

function garrisonedChars(tid) {
    const st = activeDomination()?.territories?.[tid];
    return st?.garrison ? [...st.garrison] : [];
}

function availableForGarrison(tid) {
    const p = getProfile();
    const inGuard = new Set(p.base?.guards || []);
    const inTrain = new Set((p.training || []).map(x => x.id));
    const inGarrison = new Set();
    const dom = p.domination;
    if (dom?.territories) for (const st of Object.values(dom.territories)) for (const id of (st.garrison || [])) inGarrison.add(id);
    return Object.keys(p.chars || {}).filter(id => !inGuard.has(id) && !inTrain.has(id) && !inGarrison.has(id));
}

function renderPanel(world) {
    const panel = $('panel');
    const t = world.territories.find(x => x.id === selectedId);
    if (!t) {
        const narrow = typeof matchMedia === 'function' && matchMedia('(max-width: 760px)').matches;
        panel.innerHTML = `<h3>Selecione um território</h3><p class="desc">${narrow
            ? 'Toque em um território da lista para ver status, renda, guarnição e a opção de conquista.'
            : 'Toque em um ponto do mapa para ver status, renda, guarnição e a opção de conquista.'}</p>`;
        return;
    }
    const conquered = isConquered(t.id);
    const holders = rivalHolders(t.id);
    const heldBy = holders.map(x => x.rival.uid);
    const heldTerritories = rivalIds();
    const canTake = canConquer(t.id, { heldBy, rivalTerritories: heldTerritories }).ok;
    const open = requirementsMet(world.id, t.id, { rivalTerritories: heldTerritories });
    const myCamp = activeAcademyInRegion(world.id, t.regionId, activeDomination()?.territories || {});
    const income = territoryIncome(t);
    const pend = conquered ? pendingIncome(t.id) : 0;
    const typeLabel = TERRITORY_TYPES[t.type]?.label || t.type;

    const region = (world.regions || []).find(r => r.id === t.regionId);
    const diff = Math.max(1, Math.min(5, Number(t.difficulty) || 1));
    const diffCls = diff >= 4 ? 'bad' : diff >= 3 ? 'warn' : 'ok';
    let statusTags = `<span class="tag">${esc(typeLabel)}</span>`;
    if (region) statusTags += `<span class="tag">${esc(region.icon || '📍')} ${esc(region.name)}</span>`;
    if (t.locale || t.area) statusTags += `<span class="tag">📍 ${esc([t.locale, t.area].filter(Boolean).join(' · '))}</span>`;
    statusTags += `<span class="tag ${diffCls}">Dificuldade ${diff}/5 · ${esc(t.difficultyLabel || '—')}</span>`;
    statusTags += `<span class="tag ${conquered ? 'ok' : heldBy.length ? 'bad' : open ? 'warn' : 'bad'}">${conquered ? 'Conquistado' : heldBy.length ? 'Território rival — ataque a base' : open ? 'Disponível para conquista' : 'Bloqueado (conquiste os anteriores)'}</span>`;
    if (myCamp) statusTags += `<span class="tag ok">🎓 ${esc((world.regions || []).find(r => r.id === t.regionId)?.name || 'Região')} defendida — acad. nível ${myCamp.level}/3</span>`;
    if (income) statusTags += `<span class="tag">Renda: ${fmt(income)} 🪙/dia</span>`;
    if (conquered && income) statusTags += `<span class="tag ${pend ? 'warn' : ''}">Pendente: ${fmt(pend)} 🪙</span>`;
    const ambushChance = effectiveAmbushChance(t);
    if (ambushChance) statusTags += `<span class="tag warn">⚠️ Emboscada: ${Math.round(ambushChance * 100)}%</span>`;
    if (holders.length) statusTags += `<span class="tag bad">⚑ ${holders.length} rival(is)</span>`;
    if (t.bossFight) statusTags += `<span class="tag bad">Boss fight</span>`;
    const art = territoryArtifact(t);
    if (art) statusTags += `<span class="tag ${ownsAux(art.id) ? 'ok' : 'warn'}" title="${esc(art.desc || '')}">🧩 ${esc(art.icon || '')} ${esc(art.name)}${ownsAux(art.id) ? ' (obtido)' : ' (exclusivo)'}</span>`;

    let actions = '';
    if (conquered) {
        actions += `<p class="hint">Esta base já é sua: use os protetores, a academia e as defesas abaixo. Não há nova conquista.</p>`;
    } else if (canTake) {
        actions += `<div class="row" style="margin:10px 0"><button class="btn primary" id="act-conquer">⚔️ Conquistar</button></div>`;
    } else if (!conquered && heldBy.length) {
        actions += `<p class="hint">Território ocupado por rival. Use <b>Atacar</b> na base dele: a defesa da academia/região entra na luta.</p>`;
    } else if (!conquered && !open) {
        const reqNames = (t.requires || []).map(id => world.territories.find(x => x.id === id)?.name || id);
        actions += `<p class="hint">Requer: ${esc(reqNames.join(', ') || '—')}</p>`;
    }
    if (conquered && income) {
        actions += `<div class="row" style="margin:10px 0"><button class="btn primary" id="act-collect" ${pend <= 0 ? 'disabled' : ''}>💰 Coletar ${fmt(pend)} 🪙</button></div>`;
    }

    let garrisonHtml = '';
    let structHtml = '';
    if (conquered) {
        const g = garrisonedChars(t.id);
        const gItems = g.map(id => {
            const c = findChar(id);
            return `<span class="gchar"><img src="${esc(imgSrc(c))}" alt=""><span>${esc(c?.name || id)}</span><button class="btn ghost" data-ung="${esc(id)}" style="padding:4px 8px">Remover</button></span>`;
        }).join('');
        const avail = availableForGarrison(t.id);
        const picks = avail.map(id => {
            const c = findChar(id);
            const prog = c ? applyProgress(c, getProfile().chars[id]) : null;
            return `<button type="button" class="pick" data-gar="${esc(id)}"><img src="${esc(imgSrc(c))}" alt=""><b>${esc(c?.name || id)}</b><small>Nv ${prog?.level ?? getProfile().chars[id]?.lv ?? 1}</small></button>`;
        }).join('');
        garrisonHtml = `
            <hr style="border:none;border-top:1px solid rgba(255,255,255,.08);margin:12px 0">
            <h4 style="margin:0 0 4px;color:#ffeaa7">Protetores (guarnição exclusiva)</h4>
            <p class="hint" style="margin-bottom:6px">Eles defendem esta vila/castelo se um rival atacar. Estão indisponíveis em invasões/expedições e na própria Dominação; em História, Coliseu, Boss Hunt e PvP você pode usá-los normalmente. Não podem treinar nem defender a Fortaleza.</p>
            <div class="garrison-list">${gItems || '<span class="hint">Nenhum protetor: a defesa fica com monstros locais.</span>'}</div>
            <details>
                <summary style="cursor:pointer;color:#00d2d3;font-weight:700">Adicionar protetor</summary>
                <div class="picker">${picks || '<p class="hint" style="grid-column:1/-1">Nenhum personagem disponível (livres, fora de treino/Fortaleza/guarnição).</p>'}</div>
            </details>`;

        const dom = activeDomination();
        const tState = dom?.territories?.[t.id];
        const defs = Array.isArray(tState?.fortressDefenses) ? tState.fortressDefenses : (tState?.fortressDefense ? [tState.fortressDefense] : []);
        const strong = ['castle', 'large_village', 'city', 'fortress'].includes(t.type) || !!t.bossFight;
        if (strong) {
            const slotCard = (slot) => {
                const cur = defs[slot];
                const curDef = cur ? fortressDefenseById(cur.id) : null;
                if (!cur || !curDef) return `<div class="fd-empty">Slot ${slot + 1}: vazio.</div>`;
                const broken = (cur.durability || 0) <= 0;
                const pct = Math.max(0, Math.min(100, (cur.durability / cur.maxDurability) * 100));
                const state = broken ? 'bad' : pct <= 35 ? 'warn' : 'ok';
                const status = broken ? 'Quebrada' : pct <= 35 ? 'Danificada' : 'Ativa';
                const badgeCls = broken ? 'bad' : pct <= 35 ? 'warn' : 'ok';
                const repairAmt = Math.min(25, Math.max(0, cur.maxDurability - cur.durability));
                const repairCost = Math.max(1, Math.floor((curDef.repairCost || 200) * 0.25));
                return `
                    <div class="fd-card ${broken ? 'is-broken' : 'is-active'}" style="margin-bottom:10px">
                        <div class="fd-icon" aria-hidden="true">${esc(curDef.icon || '🏗️')}</div>
                        <div class="fd-body">
                            <div class="fd-title">
                                <span>${esc(curDef.name)} <small style="color:#8b8b99;font-weight:400">Slot ${slot + 1}</small></span>
                                <span class="fd-badge ${badgeCls}">${broken ? '⚠️' : pct <= 35 ? '🛠️' : '✅'} ${status}</span>
                            </div>
                            <div class="fd-desc">${esc(curDef.desc)}</div>
                            <div class="fd-bar" role="progressbar" aria-label="Durabilidade da defesa" aria-valuemin="0" aria-valuemax="${cur.maxDurability}" aria-valuenow="${cur.durability}">
                                <i class="${state}" style="width:${pct}%"></i>
                            </div>
                            <div class="fd-meta">
                                <span>Durabilidade: <b>${cur.durability}/${cur.maxDurability}</b></span>
                                <span>Reparo: <b>+25</b> por ${fmt(repairCost)} 🪙</span>
                                ${broken ? '<span style="color:#ff7675">Inativa até ser reparada</span>' : ''}
                            </div>
                        </div>
                        <div class="fd-actions">
                            <button class="btn deposit" data-ter-repair="${esc(t.id)}:${slot}" ${repairAmt <= 0 ? 'disabled' : ''}>🔧 Reparar +${repairAmt} (${fmt(repairCost)} 🪙)</button>
                            <button class="btn ghost" data-ter-remove="${esc(t.id)}:${slot}">Remover</button>
                        </div>
                    </div>`;
            };
            const curHtml = Array.from({ length: FORTRESS_DEFENSE_MAX }, (_, i) => slotCard(i)).join('');
            const shop = FORTRESS_DEFENSES.map(def => {
                const installed = defs.find(d => d.id === def.id);
                const broken = installed && (installed.durability || 0) <= 0;
                const active = installed && !broken;
                const full = defs.length >= FORTRESS_DEFENSE_MAX && !broken;
                const canBuy = !active && (!full || broken);
                const label = active ? 'Instalada' : broken ? 'Reinstalar' : full ? 'Slots cheios' : 'Comprar e instalar';
                const status = active ? '<span class="fd-badge ok">✅ Instalada</span>' : broken ? '<span class="fd-badge bad">⚠️ Quebrada</span>' : '';
                return `<article class="fd-shop-card ${active ? 'is-installed' : ''} ${broken ? 'is-broken' : ''}">
                    <div class="fd-shop-head">
                        <div class="fd-shop-icon" aria-hidden="true">${esc(def.icon)}</div>
                        <div style="min-width:0;flex:1">
                            <div class="fd-title"><span class="fd-shop-name">${esc(def.name)}</span>${status}</div>
                            <div class="fd-shop-desc">${esc(def.desc)}</div>
                        </div>
                    </div>
                    <div class="fd-shop-stats">
                        <span>🛡️ Durabilidade ${def.maxDurability}</span>
                        <span>🔧 Reparo ${fmt(def.repairCost)} 🪙</span>
                    </div>
                    <div class="fd-shop-foot">
                        <div class="fd-price">${fmt(def.cost)} 🪙 <small>${active ? 'em uso' : broken ? 'reinstalar' : 'instalação'}</small></div>
                        <button class="btn ${canBuy ? 'primary' : 'ghost'}" data-ter-buy="${esc(def.id)}" data-ter-id="${esc(t.id)}" ${canBuy ? '' : 'disabled'}>${label}</button>
                    </div>
                </article>`;
            }).join('');
            structHtml = `
                <hr style="border:none;border-top:1px solid rgba(255,255,255,.08);margin:12px 0">
                <h4 style="margin:0 0 4px;color:#55efc4">🏗️ Defesas Estruturais (máx. ${FORTRESS_DEFENSE_MAX})</h4>
                <p class="hint" style="margin-bottom:8px">Estruturas defendem automaticamente este território forte e precisam de reparo após danos. Compras e reparos usam o <b>cofre da Fortaleza</b>.</p>
                ${curHtml}
                <div class="fd-shop" style="margin-top:8px">${shop}</div>`;
        }
    } else if (!holders.length) {
        const strong = ['castle', 'large_village', 'city', 'fortress'].includes(t.type) || !!t.bossFight;
        if (strong) {
            const nDefs = neutralTerritoryDefense(world.id, t);
            if (nDefs.length) {
                const cards = nDefs.map(nDef => {
                    const def = fortressDefenseById(nDef.id);
                    if (!def) return '';
                    const pct = Math.max(0, Math.min(100, (nDef.durability / nDef.maxDurability) * 100));
                    const state = pct <= 35 ? 'warn' : 'ok';
                    const status = pct <= 35 ? 'Danificada' : 'Ativa';
                    const badgeCls = pct <= 35 ? 'warn' : 'ok';
                    return `<div class="fd-card is-active" style="margin-bottom:10px">
                        <div class="fd-icon" aria-hidden="true">${esc(def.icon || '🏗️')}</div>
                        <div class="fd-body">
                            <div class="fd-title">
                                <span>${esc(def.name)}</span>
                                <span class="fd-badge ${badgeCls}">${pct <= 35 ? '🛠️' : '✅'} ${status}</span>
                            </div>
                            <div class="fd-desc">${esc(def.desc)}</div>
                            <div class="fd-bar" role="progressbar" aria-label="Durabilidade da defesa" aria-valuemin="0" aria-valuemax="${nDef.maxDurability}" aria-valuenow="${nDef.durability}">
                                <i class="${state}" style="width:${pct}%"></i>
                            </div>
                            <div class="fd-meta"><span>Durabilidade: <b>${nDef.durability}/${nDef.maxDurability}</b></span></div>
                        </div>
                    </div>`;
                }).join('');
                structHtml = `
                    <hr style="border:none;border-top:1px solid rgba(255,255,255,.08);margin:12px 0">
                    <h4 style="margin:0 0 4px;color:#55efc4">🏗️ Defesas Estruturais</h4>
                    <p class="hint" style="margin-bottom:8px">Esta fortificação já possui defesa(s) estrutural(is) ativa(s). Elas ajudarão os defensores durante a conquista.</p>
                    ${cards}`;
            }
        }
    }

    let facilityHtml = '';
    const academy = conquered ? academyInfo(t.id) : null;
    if (academy) {
        const b = academy.bonus;
        const costTxt = academy.cost === null ? 'Nível máximo' : `${fmt(academy.cost)} 🪙`;
        const perks = [`+${b.level} de nível`, `+${b.points} pontos`];
        if (b.soldiers) perks.push(`+${b.soldiers} soldado(s)`);
        const regionName = esc((world.regions || []).find(r => r.id === t.regionId)?.name || 'região');
        facilityHtml = `
            <hr style="border:none;border-top:1px solid rgba(255,255,255,.08);margin:12px 0">
            <h4 style="margin:0 0 4px;color:#9be0a0">🎓 ${esc(academy.name)} — acampamento de ${regionName}</h4>
            ${academy.campDestroyed
                ? `<p class="hint" style="margin-bottom:6px;color:#ff7675">⛺ Acampamento destruído: esta academia <b>não defende mais</b> ${regionName}. Os soldados reforçados não entram nas lutas da região.</p>`
                : `<p class="hint" style="margin-bottom:6px">Este acampamento protege <b>todas as bases de ${regionName}</b>: rivais e NPCs enfrentam seus soldados automáticos, sem precisar usar seus personagens como protetores.</p>
            <p class="hint" style="margin-bottom:6px">Nível <b>${academy.level}/${academy.maxLevel}</b> · defesa atual: ${esc(perks.join(' · '))}</p>`}
            <div class="row" style="margin:10px 0"><button class="btn primary" id="act-academy" ${academy.canUpgrade ? '' : 'disabled'}>⬆️ Aprimorar (${costTxt})</button></div>`;
    }

    let rivalHtml = '';
    if (holders.length) {
        rivalHtml = `<hr style="border:none;border-top:1px solid rgba(255,255,255,.08);margin:12px 0">
            <h4 style="margin:0 0 6px;color:#ff7675">⚑ Base(s) rival(is) aqui</h4>` + holders.map(({ rival, hold }) => {
            const camp = activeAcademyInRegion(world.id, t.regionId, holdsAsStates(rival));
            const protectors = hold.garrison || [];
            const names = protectors.map(g => charName(g.id)).join(', ');
            const defs = (Array.isArray(hold.fortressDefenses) ? hold.fortressDefenses : (hold.fortressDefense ? [hold.fortressDefense] : [])).filter(d => d && d.id);
            const defTxt = defs.length
                ? `🏗️ ${defs.map(d => { const df = fortressDefenseById(d.id); const broken = (Number(d.durability) || 0) <= 0; const pct = d.maxDurability ? Math.round((Math.max(0, d.durability) / d.maxDurability) * 100) : 0; return `${df?.icon || '🏗️'} ${df?.name || d.id} (${broken ? 'quebrada' : pct + '%'})`; }).join(', ')}`
                : '🏗️ Sem defesa estrutural';
            return `<div class="rival-hold">
                <b>${esc(rival.username || 'Rival')}</b>
                <small>${protectors.length ? `🛡️ Protetores: ${esc(names)}` : 'Sem protetores — soldados/autómatos locais defendem.'}</small>
                ${camp ? `<small>🎓 Academia da região: nível ${camp.level}/3 — NPCs reforçados defendem esta área.</small>` : `<small>⛺ Sem academia ativa nesta região — defesa sem reforço.</small>`}
                <small>${esc(defTxt)}</small>
                <small>Base atacável mesmo com defesa menor que a sua.</small>
                <button class="btn danger" type="button" data-attack-territory="${esc(rival.uid)}">⚔️ Atacar ${t.bossFight ? 'castelo' : 'vila'}</button>
            </div>`;
        }).join('');
    }

    panel.innerHTML = `
        <h3>${esc(t.name)}</h3>
        <div class="meta">${statusTags}</div>
        <p class="desc">${esc(t.desc || '')}</p>
        ${actions}
        ${t.rewards?.coins && !conquered ? `<p class="hint">Recompensa ao conquistar: <b>${fmt(t.rewards.coins)} 🪙</b></p>` : ''}
        ${art ? `<p class="hint">🧩 <b>Artefato exclusivo daqui:</b> ${esc(art.name)} — ${esc(art.desc || '')} ${ownsAux(art.id) ? '✅ Você já possui.' : 'Conquiste uma base desta região para encontrá-lo.'}</p>` : ''}
        ${garrisonHtml}
        ${facilityHtml}
        ${structHtml}
        ${rivalHtml}
    `;

    panel.querySelector('#act-conquer')?.addEventListener('click', () => {
        // o seletor monta o alvo a partir da URL (world/territory) e valida de novo
        location.href = `pages/seletor.html?modo=dominacao&world=${encodeURIComponent(world.id)}&territory=${encodeURIComponent(t.id)}`;
    });
    panel.querySelector('#act-collect')?.addEventListener('click', () => {
        const r = collectTerritory(t.id);
        if (r.ok) { toast(`Coletado ${fmt(r.amount)} 🪙.`); render(); }
        else toast('Nada para coletar agora.');
    });
    panel.querySelector('#act-academy')?.addEventListener('click', () => {
        const r = upgradeAcademy(t.id);
        if (!r.ok) {
            const msg = { max: 'Esta academia já está no nível máximo.', coins: `Faltam moedas (${fmt(r.cost || 0)} 🪙).`, facility: 'Esta base não tem academia.', destroyed: 'Acampamento destruído: a região ficou sem defesa reforçada.' };
            toast(msg[r.reason] || 'Não foi possível aprimorar.');
            return;
        }
        toast(`🎓 ${academy.name} agora é nível ${r.level}! Soldados automáticos mais fortes defendem ${t.name}.`);
        render();
    });
    panel.querySelectorAll('[data-ung]').forEach(btn => btn.addEventListener('click', () => {
        removeFromGarrison(btn.dataset.ung, t.id);
        toast(`${charName(btn.dataset.ung)} removido da guarnição.`);
        render();
    }));
    panel.querySelectorAll('[data-gar]').forEach(btn => btn.addEventListener('click', () => {
        const id = btn.dataset.gar;
        const r = addToGarrison(id, t.id);
        if (r.ok) toast(`${charName(id)} agora protege ${t.name}.`);
        else {
            const msg = { training: 'Está em treino.', guard: 'Está defendendo a Fortaleza.', garrisoned: 'Já está em outra guarnição.', owned: 'Você não possui esse personagem.', territory: 'Território inválido.' };
            toast(msg[r.reason] || 'Não foi possível adicionar à guarnição.');
        }
        render();
    }));
    panel.querySelectorAll('[data-attack-territory]').forEach(btn => btn.addEventListener('click', () => {
        const rival = rivals.find(x => x.uid === btn.dataset.attackTerritory);
        if (rival) attackRivalTerritory(rival, t, world);
    }));

    panel.querySelectorAll('[data-ter-buy]').forEach(btn => btn.addEventListener('click', () => {
        const def = fortressDefenseById(btn.dataset.terBuy);
        const tid = btn.dataset.terId;
        if (!def || !tid) return;
        const p = getProfile();
        const st = p.domination?.territories?.[tid];
        if (!st?.conquered) { toast('Território não conquistado.'); return; }
        const list = st.fortressDefenses = Array.isArray(st.fortressDefenses) ? st.fortressDefenses : (st.fortressDefense ? [st.fortressDefense] : []);
        if (list.find(d => d.id === def.id && (d.durability || 0) > 0)) return;
        if (list.length >= FORTRESS_DEFENSE_MAX && !list.some(d => (d.durability || 0) <= 0 || d.id === def.id)) {
            toast(`Você já tem ${FORTRESS_DEFENSE_MAX} defesas instaladas neste território.`, true); return;
        }
        if ((p.base?.vault || 0) < def.cost) { toast(`Sem dinheiro suficiente no cofre da Fortaleza. Deposite moedas no cofre (faltam ${fmt(def.cost - (p.base?.vault || 0))} 🪙).`, true); return; }
        p.base.vault -= def.cost;
        touchVault(p.base);
        const entry = { id: def.id, durability: def.maxDurability, maxDurability: def.maxDurability };
        const sameBroken = list.findIndex(d => d.id === def.id && (d.durability || 0) <= 0);
        if (sameBroken >= 0) list[sameBroken] = entry;
        else if (list.length < FORTRESS_DEFENSE_MAX) list.push(entry);
        else {
            const brokenIdx = list.findIndex(d => (d.durability || 0) <= 0);
            if (brokenIdx >= 0) list[brokenIdx] = entry;
            else { p.base.vault += def.cost; touchVault(p.base); saveProfile(p); toast('Slots cheios.', true); return; }
        }
        st.fortressDefense = list[0] || null;
        touchTerritoryState(st);
        saveProfile(p);
        toast(`🏗️ ${def.name} instalada em ${t.name}.`);
        render();
    }));

    panel.querySelectorAll('[data-ter-repair]').forEach(btn => btn.addEventListener('click', () => {
        const [tid, slotStr] = String(btn.dataset.terRepair || '').split(':');
        const slot = Number(slotStr);
        const p = getProfile();
        const st = p.domination?.territories?.[tid];
        if (!st) return;
        const list = st.fortressDefenses = Array.isArray(st.fortressDefenses) ? st.fortressDefenses : (st.fortressDefense ? [st.fortressDefense] : []);
        const d = list[slot];
        const def = d ? fortressDefenseById(d.id) : null;
        if (!d || !def) return;
        const amt = Math.min(25, Math.max(0, d.maxDurability - d.durability));
        const cost = Math.max(1, Math.floor((def.repairCost || 200) * 0.25));
        if (amt <= 0) return;
        if ((p.base?.vault || 0) < cost) { toast(`Sem dinheiro suficiente no cofre da Fortaleza. Deposite moedas no cofre (faltam ${fmt(cost - (p.base?.vault || 0))} 🪙).`, true); return; }
        p.base.vault -= cost;
        touchVault(p.base);
        d.durability = Math.min(d.maxDurability, d.durability + amt);
        st.fortressDefense = list[0] || null;
        touchTerritoryState(st);
        saveProfile(p);
        toast(`🔧 ${def.name} reparada (+${amt}).`);
        render();
    }));

    panel.querySelectorAll('[data-ter-remove]').forEach(btn => btn.addEventListener('click', () => {
        const [tid, slotStr] = String(btn.dataset.terRemove || '').split(':');
        const slot = Number(slotStr);
        const p = getProfile();
        const st = p.domination?.territories?.[tid];
        if (!st) return;
        const list = st.fortressDefenses = Array.isArray(st.fortressDefenses) ? st.fortressDefenses : (st.fortressDefense ? [st.fortressDefense] : []);
        const d = list[slot];
        if (!d) return;
        const name = fortressDefenseById(d.id)?.name || d.id;
        if (!confirm(`Remover ${name}? Você não recebe reembolso.`)) return;
        list.splice(slot, 1);
        st.fortressDefense = list[0] || null;
        touchTerritoryState(st);
        saveProfile(p);
        toast(`🗑️ ${name} removida.`);
        render();
    }));
}

async function boot() {
    await requireLogin();
    $('top').innerHTML = topbar('dominacao');
    if (!getProfile().baseDone) return location.replace('pages/historia.html');

    document.querySelectorAll('[data-worlds]').forEach(btn => btn.addEventListener('click', () => {
        screen = 'worlds';
        selectedId = null;
        selectedRivalUid = null;
        selectedRegion = 'all';
        render();
    }));

    $('btn-start')?.addEventListener('click', () => {
        const world = DOMINATION_WORLDS[viewWorldId] || DOMINATION_WORLDS['azaroth'];
        const r = startDomination(world.id);
        if (r.ok) {
            viewWorldId = world.id;
            toast(`Dominação iniciada em ${world.name}!`);
            render();
            import('../data/base-public.js')
                .then(bp => bp.syncMyBase?.())
                .catch(e => console.warn('[dominação] falha ao publicar início de dominação', e));
        } else {
            const msg = {
                active: 'Você já tem uma dominação ativa.',
                story: `Conclua todas as fases de ${world.name} no Modo História para iniciar a dominação deste mundo.`,
                world: 'Mundo inválido.'
            };
            toast(msg[r.reason] || 'Não foi possível iniciar.');
            renderStartState(world);
        }
    });

    $('btn-collect-all')?.addEventListener('click', () => {
        const r = collectAll();
        if (r.ok) toast(r.amount ? `Coletado ${fmt(r.amount)} 🪙 no total.` : 'Nada pendente para coletar.');
        else toast('Sem dominação ativa.');
        render();
    });

    $('btn-abandon')?.addEventListener('click', () => {
        if (!confirm('Abandonar a dominação atual? Todo o progresso de territórios e guarnições deste mundo será perdido.')) return;
        abandonDomination();
        selectedId = null;
        selectedRivalUid = null;
        toast('Dominação abandonada.');
        render();
        import('../data/base-public.js')
            .then(bp => bp.syncMyBase?.())
            .catch(e => console.warn('[dominação] falha ao publicar abandono', e));
    });

    $('btn-agiota')?.addEventListener('click', () => {
        const r = buyAgiotaProtection();
        if (!r.ok) {
            const msg = { no_domination: 'Você não tem dominação ativa.', coins: `Moedas insuficientes (${fmt(r.price)} 🪙).` };
            toast(msg[r.reason] || 'Não foi possível pagar o agiota.');
            return;
        }
        toast(`🕴️ Proteção comprada por ${fmt(r.price)} 🪙. NPCs não vão atacar até ${new Date(r.until).toLocaleString('pt-BR')}.`);
        render();
    });

    $('btn-rivals')?.addEventListener('click', async () => {
        const dom = activeDomination();
        const worldId = dom?.worldId || viewWorldId || 'azaroth';
        const btn = $('btn-rivals');
        if (btn) { btn.disabled = true; btn.textContent = 'Buscando...'; }
        await loadRivals(worldId);
        if (btn) { btn.disabled = false; btn.textContent = 'Atualizar rivais'; }
        render();
    });

    // desenha o mapa/estado local imediatamente (não espera rede)
    render();

    // publica o resumo da dominação na base pública (rivalidade/visibilidade) — melhor esforço
    import('../data/base-public.js')
        .then(bp => bp.syncMyBase?.())
        .catch(e => console.warn('[dominação] não consegui publicar a base agora', e));

    // catálogo e rivais chegam depois (cada um re-renderiza quando terminar)
    getCharacters()
        .then(res => { catalog = res.list || []; render(); })
        .catch(e => console.warn('[dominação] falha ao carregar personagens', e));

    // carrega rivais mesmo sem dominação ativa: a fortaleza do mundo é visível para todos
    loadRivals(activeDomination()?.worldId || 'azaroth').then(() => render());
}

boot();
