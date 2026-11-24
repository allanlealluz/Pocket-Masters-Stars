// js/pages/seletor/roster.js — desenha as fichas de personagem e os artefatos.

import { state, remapTeamByIds } from './state.js';
import { esc, rarityClass } from './util.js';
import { maxBuild } from '../../core/maxbuild.js';
import { awakePicksFor } from './custom-awake.js';
import { effectiveList } from '../../ui/skin.js';
import { getProfile, getAuxLocations } from '../../core/save.js';
import { jogaveis } from '../../core/acquisition.js';
import { garrisonBlocks } from '../../core/availability.js';
import { applyProgress, freePoints } from '../../core/progression.js';
import { showCharInfo, showAuxInfo } from '../../ui/ui-info.js';
import { auxSource } from '../../data/story-data.js';
import { imgSrc } from '../../ui/img.js';
import { applyFilterSort } from './filters.js';
import { renderTeamBar, toggleSelect, toggleAux, clearAux } from './team.js';

const artifactEnabled = () => state.cfg.build !== 'custom' || state.cfg.artifact !== false;

// Modos com conta: só os personagens que o jogador TEM e que não estão presos
// no Treinador ou guardando a Fortaleza. Protetores de Dominação só ficam de fora
// em invasões/expedições (raid e dominação); História, Coliseu, Boss Hunt e PvP usam todos.
function ownedCharacters(list) {
    const profile = getProfile();
    const locked = new Set([...(profile.training || []).map(t => t.id), ...(profile.base?.guards || [])]);
    const kind = state.flags.kind;
    if (garrisonBlocks(kind)) {
        const dom = profile.domination;
        if (dom?.territories) {
            for (const t of Object.values(dom.territories)) for (const id of (t.garrison || [])) locked.add(id);
        }
    }
    // Fadiga pós-batalha: raids, Coliseu e Dominação deixam os personagens cansados até o dia seguinte.
    const fatigueBlocked = (kind === 'raid' || kind === 'coliseu' || kind === 'dominacao');
    const d = new Date();
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    return list
        .filter(c => {
            if (!profile.chars[c.id]) return false;
            if (locked.has(c.id)) return false;
            return true;
        })
        .map(c => {
            const out = applyProgress(c, profile.chars[c.id]);
            out.__fatigued = fatigueBlocked && (profile.raidFatigue?.[c.id] || null) === today;
            return out;
        });
}

export function scopedCatalog() {
    // Fichas `formOnly` existem só como destino de transformação: nunca vão para a equipe,
    // nem nos modos onde todas as fichas do catálogo podem ser escolhidas.
    const playable = jogaveis(state.catalogChars);
    return state.flags.owned ? ownedCharacters(playable) : playable;
}

// Recalcula o catálogo visível (perfil ou fichas personalizadas) sem recarregar a página.
export function refreshCharacters({ keepTeam = true } = {}) {
    const scoped = scopedCatalog();
    const cfg = state.cfg;
    const prepared = cfg.build === 'custom'
        ? scoped.map(c => maxBuild(c, { level: cfg.level, awake: cfg.awake, picks: awakePicksFor(c.id) }))
        : scoped;

    state.allCharacters = effectiveList(prepared);
    if (keepTeam) remapTeamByIds();
    else state.team = [];

    renderCharacters();
    renderTeamBar();
}

export function renderCharacters() {
    const roster = document.getElementById('character-roster');
    if (!roster) return;
    roster.innerHTML = '';

    const hasFatigued = state.allCharacters.some(c => c.__fatigued);
    if (hasFatigued) {
        const note = document.createElement('p');
        note.style.cssText = 'width:100%;margin:0 0 8px;padding:10px 12px;border-radius:10px;background:rgba(127,140,141,.18);border:1px solid rgba(127,140,141,.45);color:#ecf0f1;font-weight:700;text-align:center';
        note.textContent = '😴 Personagens em cinza estão cansados e só voltam a participar de raids/Coliseu/Dominação amanhã.';
        roster.appendChild(note);
    }

    if (state.flags.owned && !state.allCharacters.length) {
        roster.innerHTML = "<p style='color:#f1c40f; text-align:center;'>Nenhum personagem disponível no momento. Personagens no Treinador, guardando a Fortaleza ou (em invasões/expedições) em guarnição de Dominação não podem ser usados. <a href='pages/fortaleza.html' style='color:#00d2d3; text-decoration:underline;'>Abrir Fortaleza</a></p>";
        return;
    }

    const profile = getProfile();
    for (const char of state.allCharacters) {
        const fatigued = !!char.__fatigued;
        const card = document.createElement('div');
        card.className = `char-card rarity-${rarityClass(char.rarity)}${fatigued ? ' is-fatigued' : ''}`;
        card.id = `card-${char.id}`;
        if (fatigued) {
            card.title = `${char.name} está cansado e só pode participar de raids/Coliseu/Dominação novamente amanhã.`;
            card.setAttribute('aria-disabled', 'true');
        } else {
            card.onclick = () => toggleSelect(char.id);
        }

        card.innerHTML = `
            <div class="check-mark">✓</div>
            ${fatigued ? '<div class="fatigue-badge">😴 Cansado</div>' : ''}
            <button class="card-info" title="Ver detalhes">ℹ️</button>
            <img src="${imgSrc(char)}" alt="${esc(char.name)}">
            <h3>${esc(char.name)}</h3>
            <div class="role">${esc(char.role)}</div>
            <div class="types">${esc((char.types || []).join(' / '))}</div>
            ${state.flags.owned ? `<div class="role" style="color:#00d2d3;font-weight:bold">Nv ${char.level}${freePoints(profile.chars[char.id]) > 0 ? ' · ⭐' : ''}</div>` : ''}
            ${fatigued ? '<div class="fatigue-note">Volta amanhã</div>' : ''}
        `;
        card.querySelector('.card-info').onclick = (event) => {
            event.stopPropagation();
            showCharInfo(state.allCharacters, state.allCharacters.indexOf(char));
        };
        roster.appendChild(card);
    }

    applyFilterSort();
}

export function renderAux() {
    const roster = document.getElementById('aux-roster');
    if (!roster) return;
    roster.innerHTML = '';

    if (!artifactEnabled()) {
        clearAux();
        roster.innerHTML = '<p style="color:#f1c40f;text-align:center">Esta partida está configurada sem artefato — ative "Com artefato" nos ajustes para levar um.</p>';
        const note = document.getElementById('aux-note');
        if (note) note.style.display = 'none';
        return;
    }

    // Modos com conta: só os artefatos COM VOCÊ (mochila) podem ser levados.
    const locations = state.flags.owned ? getAuxLocations() : null;
    const carried = locations ? new Set(locations.carry) : null;
    const note = document.getElementById('aux-note');
    if (note) {
        if (locations) {
            note.style.display = 'block';
            note.innerHTML = `🎒 Você só pode levar os artefatos <b>com você</b> (${locations.carry.length}/4). Cofre e desprotegidos ficam na <a href="pages/fortaleza.html" style="color:#00d2d3">Fortaleza</a> — troque lá para usar.`;
        } else {
            note.style.display = 'none';
        }
    }

    for (const aux of state.allAux) {
        const owned = !locations || locations.owned.includes(aux.id);
        const inVault = !!locations && locations.vaultAux.includes(aux.id);
        const blocked = state.flags.owned && !carried.has(aux.id);
        const source = !owned ? auxSource(aux, state.allAux) : null;
        const modeHint = (s) => {
            if (s.mode === 'domination') return `Conquiste ${s.regionName} na Dominação`;
            if (s.mode === 'coliseu') return `Conclua o ${s.cycle}º ciclo do Coliseu`;
            if (s.mode === 'bosshunt') return `Derrote ${s.name} no Boss Hunt`;
            return s.random ? `Pode ser obtido ao vencer chefes em ${s.world.name}` : `Derrote ${s.boss} (${s.world.name}, fase ${s.stage})`;
        };
        const hint = !owned
            ? (source ? modeHint(source) : 'Ainda não disponível')
            : inVault
                ? 'Está no cofre da Fortaleza: seguro, mas não pode ser usado em lutas. Abra a Fortaleza para trazer com você.'
                : 'Está desprotegido na Fortaleza (pode ser roubado e pode defender a base). Abra a Fortaleza para trazer com você.';

        const card = document.createElement('div');
        card.className = 'aux-card';
        card.id = `aux-${aux.id}`;
        if (blocked) card.style.cssText = 'opacity:.45; filter:grayscale(1);';
        card.onclick = () => blocked ? alert(`🔒 ${aux.name}\n${hint}`) : toggleAux(aux.id);

        const warning = !owned
            ? `🔒 ${esc(hint)}`
            : inVault ? '🔐 No cofre — abra a Fortaleza para levar' : '⚠️ Desprotegido — abra a Fortaleza para levar';

        card.innerHTML = `
            <div class="check-mark">✓</div>
            <button class="card-info" title="Ver detalhes">ℹ️</button>
            <div class="aux-icon">${esc(aux.icon)}</div>
            <h3>${esc(aux.name)}</h3>
            <p>${esc(aux.desc)}</p>
            ${blocked ? `<p style="color:#f1c40f; margin-top:6px">${warning}</p>` : ''}
        `;
        card.querySelector('.card-info').onclick = (event) => {
            event.stopPropagation();
            showAuxInfo(aux);
        };
        roster.appendChild(card);
    }

    // Se o artefato escolhido não existe mais no catálogo, limpa a seleção.
    if (state.aux && !state.allAux.some(a => a.id === state.aux.id)) clearAux();
    renderTeamBar();
}
