// js/pages/seletor/match-panel.js — o painel único de ajustes da partida.
// "Tudo no Máximo" não é mais um modo separado: é a opção "Personalizar" daqui.

import { state } from './state.js';
import { writeMatchConfig } from './match-config.js';
import { renderAiButtons, currentAILevel } from './ai-level.js';
import { AI_LEVELS } from '../../core/ai-levels.js';
import { refreshCharacters, renderAux } from './roster.js';

const $ = (id) => document.getElementById(id);

export function effectiveOpponent() {
    if (state.flags.kind === 'pvp') return 'pvp';
    return state.cfg.opponent === 'pvp' ? 'pvp' : 'ia';
}

function setPanelOpen(open) {
    const panel = $('match-panel');
    const body = $('match-body');
    const toggle = $('match-toggle');
    panel?.classList.toggle('open', open);
    if (body) body.hidden = !open;
    if (toggle) toggle.setAttribute('aria-expanded', String(open));
}

function updateSummary(custom, opponent) {
    const summary = $('match-summary');
    if (!summary) return;

    const parts = [custom ? 'Fichas personalizadas' : 'Fichas padrão'];
    if (custom) {
        parts.push(state.cfg.level === '1' ? 'Nível 1' : 'Nível máximo');
        parts.push(state.cfg.awake ? 'com despertar' : 'sem despertar');
        parts.push(state.cfg.artifact ? 'com artefato' : 'sem artefato');
    }
    parts.push(opponent === 'pvp' ? 'PvP' : 'vs IA');
    if (opponent === 'ia') {
        const level = AI_LEVELS[currentAILevel()];
        if (level) parts.push(`${level.icon} ${level.name}`);
    }
    summary.textContent = parts.join(' · ');
}

export function refreshMatchPanel() {
    const panel = $('match-panel');
    if (!panel) return;
    panel.hidden = !state.flags.generic;
    if (!state.flags.generic) return;

    const custom = state.cfg.build === 'custom';
    const opponent = effectiveOpponent();
    panel.classList.toggle('is-custom', custom);

    const title = $('titulo');
    if (title) {
        title.textContent = custom
            ? '🔥 Fichas personalizadas — monte seu time'
            : state.flags.kind === 'batalha'
                ? '⚔️ Batalha — monte seu time'
                : opponent === 'pvp'
                    ? '⚔️ PvP Clássico — monte seu time'
                    : '🤖 Contra a IA — monte seu time';
    }

    updateSummary(custom, opponent);

    const badge = $('match-badge');
    if (badge) badge.hidden = !custom;

    for (const btn of panel.querySelectorAll('[data-build]')) {
        btn.classList.toggle('active', btn.dataset.build === state.cfg.build);
    }

    const customRows = $('custom-rows');
    if (customRows) customRows.hidden = !custom;

    for (const btn of panel.querySelectorAll('#level-seg [data-lv]')) {
        btn.classList.toggle('active', btn.dataset.lv === state.cfg.level);
    }
    for (const btn of panel.querySelectorAll('#awake-seg [data-aw]')) {
        btn.classList.toggle('active', (btn.dataset.aw === '1') === (state.cfg.awake !== false));
    }
    for (const btn of panel.querySelectorAll('#artifact-seg [data-art]')) {
        btn.classList.toggle('active', (btn.dataset.art === '1') === (state.cfg.artifact !== false));
    }

    const buildNote = $('build-note');
    if (buildNote) {
        buildNote.textContent = custom
            ? 'Fichas montadas do zero: você escolhe nível, despertar (automático ou manual) e artefato.'
            : 'Catálogo no nível 1, sem pontos gastos nem despertar.';
    }

    const opponentRow = $('opponent-row');
    if (opponentRow) opponentRow.hidden = !state.flags.opponentSwitch;
    for (const btn of panel.querySelectorAll('#opponent-seg [data-op]')) {
        btn.classList.toggle('active', btn.dataset.op === opponent);
    }

    const difficultyRow = $('difficulty-row');
    if (difficultyRow) difficultyRow.hidden = opponent !== 'ia';
    if (opponent === 'ia') renderAiButtons($('match-ai-level'), { onChange: refreshMatchPanel });

    const hint = $('match-hint');
    if (hint) {
        hint.textContent = custom
            ? (opponent === 'pvp'
                ? 'O rival joga com a montagem automática (Auto: o que encaixa). As escolhas manuais de despertar valem só para o seu time. A partida abre uma sala PvP.'
                : 'A IA também entra com fichas automáticas (Auto: o que encaixa). As escolhas manuais de despertar valem só para o seu time. Escolha a dificuldade acima.')
            : (opponent === 'pvp'
                ? 'Partida PvP com as fichas padrão do catálogo.'
                : 'Partida contra a IA com as fichas padrão do catálogo.');
    }

    const icon = $('match-icon');
    if (icon) icon.textContent = custom ? '🔥' : state.flags.kind === 'batalha' ? '⚔️' : '🎛️';
}

function persistAndRefresh({ characters = false, aux = false } = {}) {
    writeMatchConfig(state.cfg);
    if (characters) refreshCharacters();
    if (aux) renderAux();
    refreshMatchPanel();
}

export function initMatchPanel() {
    const panel = $('match-panel');
    if (!panel) return;

    // Resumo compacto por padrão: o resumo já mostra fichas/oponente/dificuldade.
    $('match-toggle')?.addEventListener('click', () => setPanelOpen($('match-body')?.hidden));
    setPanelOpen(false);

    for (const btn of panel.querySelectorAll('[data-build]')) {
        btn.onclick = () => {
            state.cfg.build = btn.dataset.build === 'custom' ? 'custom' : 'profile';
            persistAndRefresh({ characters: true, aux: true });
        };
    }

    for (const btn of panel.querySelectorAll('#level-seg [data-lv]')) {
        btn.onclick = () => {
            state.cfg.level = btn.dataset.lv === '1' ? '1' : 'max';
            persistAndRefresh({ characters: true });
        };
    }

    for (const btn of panel.querySelectorAll('#awake-seg [data-aw]')) {
        btn.onclick = () => {
            state.cfg.awake = btn.dataset.aw === '1';
            persistAndRefresh({ characters: true });
        };
    }

    for (const btn of panel.querySelectorAll('#artifact-seg [data-art]')) {
        btn.onclick = () => {
            state.cfg.artifact = btn.dataset.art === '1';
            persistAndRefresh({ aux: true });
        };
    }

    for (const btn of panel.querySelectorAll('#opponent-seg [data-op]')) {
        btn.onclick = () => {
            state.cfg.opponent = btn.dataset.op === 'pvp' ? 'pvp' : 'ia';
            persistAndRefresh();
        };
    }

    refreshMatchPanel();
}
