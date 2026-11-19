// js/pages/seletor/filters.js — chips de papel/elemento/raridade + ordenação do catálogo.

import { state } from './state.js';
import { rarityClass } from './util.js';

const FILTER_KEY = 'pocketRosterFilter';

export const ROLES = ['Fofo', 'Heroi', 'Magico', 'Selvagem', 'Lutador', 'Mecanico'];
export const ELEMENTS = ['Eletrico', 'Fogo', 'Agua', 'Planta', 'Vento', 'Terra', 'Trevas', 'Luz', 'Neutro'];
export const RARITIES = ['normal', 'rare', 'epic', 'legendary'];

const ROLE_LABELS = { Fofo: 'Fofo', Heroi: 'Herói', Magico: 'Mágico', Selvagem: 'Selvagem', Lutador: 'Lutador', Mecanico: 'Mecânico' };
const ELEMENT_LABELS = {
    Eletrico: '⚡ Elétrico', Fogo: '🔥 Fogo', Agua: '💧 Água', Planta: '🌿 Planta',
    Vento: '🌪️ Vento', Terra: '🪨 Terra', Trevas: '🌑 Trevas', Luz: '✨ Luz', Neutro: '⚪ Neutro'
};
const RARITY_LABELS = { normal: 'Comum', rare: 'Raro', epic: 'Épico', legendary: 'Lendário' };

const filterState = (() => {
    try {
        const saved = JSON.parse(sessionStorage.getItem(FILTER_KEY) || '{}') || {};
        return {
            roles: new Set(saved.roles || []),
            eles: new Set(saved.eles || []),
            rar: new Set(saved.rar || []),
            sortBy: saved.sortBy || 'level',
            sortAsc: !!saved.sortAsc
        };
    } catch {
        return { roles: new Set(), eles: new Set(), rar: new Set(), sortBy: 'level', sortAsc: false };
    }
})();

function saveFilterState() {
    sessionStorage.setItem(FILTER_KEY, JSON.stringify({
        roles: [...filterState.roles],
        eles: [...filterState.eles],
        rar: [...filterState.rar],
        sortBy: filterState.sortBy,
        sortAsc: filterState.sortAsc
    }));
}

const matches = (c) => {
    if (!c) return false;
    if (filterState.roles.size && !filterState.roles.has(c.role)) return false;
    if (filterState.eles.size && !(c.types || []).some(t => filterState.eles.has(t))) return false;
    if (filterState.rar.size && !filterState.rar.has(rarityClass(c.rarity))) return false;
    return true;
};

const compare = (a, b, dir) => {
    if (filterState.sortBy === 'name') return String(a?.name ?? '').localeCompare(String(b?.name ?? '')) * dir;
    return (Number(a?.[filterState.sortBy] ?? 0) - Number(b?.[filterState.sortBy] ?? 0)) * dir;
};

export function applyFilterSort() {
    const roster = document.getElementById('character-roster');
    if (!roster) return;

    const byId = new Map(state.allCharacters.map(c => [c.id, c]));
    const items = Array.from(roster.children).map(node => ({
        node,
        char: byId.get(node.id.replace('card-', '')) || null
    }));

    const dir = filterState.sortAsc ? 1 : -1;
    items.sort((a, b) => compare(a.char, b.char, dir));
    for (const item of items) roster.appendChild(item.node);

    let visible = 0;
    for (const { node, char } of items) {
        const ok = matches(char);
        // mostra só quem bate com o filtro (quem não bate sai de cena)
        node.style.display = ok ? '' : 'none';
        if (ok) visible++;
    }

    const stats = document.getElementById('filter-stats');
    if (stats) stats.textContent = `${visible} / ${items.length} fichas`;

    const asc = document.getElementById('sort-asc');
    if (asc) asc.textContent = filterState.sortAsc ? '↑ menor' : '↓ maior';
}

function chipGroup(elId, keys, labels, set) {
    const box = document.getElementById(elId);
    if (!box) return;
    box.innerHTML = '';
    for (const key of keys) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'chip' + (set.has(key) ? ' active' : '');
        btn.textContent = labels[key] || key;
        btn.onclick = () => {
            if (set.has(key)) { set.delete(key); btn.classList.remove('active'); }
            else { set.add(key); btn.classList.add('active'); }
            applyFilterSort();
            saveFilterState();
        };
        box.appendChild(btn);
    }
}

export function renderFilters() {
    // Wire up filter toggle
    const toggleBtn = document.getElementById('filter-toggle-btn');
    const content = document.getElementById('filter-content');
    if (toggleBtn && content) {
        toggleBtn.onclick = () => {
            const isHidden = content.hidden;
            content.hidden = !isHidden;
            toggleBtn.textContent = isHidden ? '🔍 Ocultar filtros' : '🔍 Filtros';
        };
    }
    
    chipGroup('chip-role', ROLES, ROLE_LABELS, filterState.roles);
    chipGroup('chip-element', ELEMENTS, ELEMENT_LABELS, filterState.eles);
    chipGroup('chip-rarity', RARITIES, RARITY_LABELS, filterState.rar);

    const sort = document.getElementById('sort-by');
    if (sort) {
        sort.value = filterState.sortBy;
        sort.onchange = () => { filterState.sortBy = sort.value; applyFilterSort(); saveFilterState(); };
    }

    const asc = document.getElementById('sort-asc');
    if (asc) {
        asc.onclick = () => { filterState.sortAsc = !filterState.sortAsc; applyFilterSort(); saveFilterState(); };
    }

    const reset = document.getElementById('reset-filters');
    if (reset) {
        reset.onclick = () => {
            filterState.roles.clear();
            filterState.eles.clear();
            filterState.rar.clear();
            filterState.sortBy = 'level';
            filterState.sortAsc = false;
            renderFilters();
            applyFilterSort();
            saveFilterState();
        };
    }

    applyFilterSort();
}
