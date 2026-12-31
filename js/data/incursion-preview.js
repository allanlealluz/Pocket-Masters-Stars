// js/data/incursion-preview.js — resolve quais planetas vão se chocar na Incursão.
//
// Fonte da verdade: o evento sazonal "incursao" (js/data/seasonal-events.js). A janela
// ativa/próxima (activeEventWindow) aponta a edição da vez; cada planeta da edição pode
// referenciar um dos 12 mundos/planetas possíveis pelo campo `world`.
//
// Usado pela página principal (avisar a colisão) e pela página de mundos (marcar quais
// dos 12 mundos estão na edição). Módulo puro: sem DOM/rede/localStorage.
import { SEASONAL_EVENTS, activeEventWindow, seasonalEdition } from './seasonal-events.js';
import { POSSIBLE_PLANETS, possiblePlanetById } from './planets.js';

export const INCURSION_EVENT_ID = 'incursao';

// Próxima/atual ocorrência da Incursão e os planetas que colidem nela.
export function getIncursionPreview(now = new Date()) {
    const date = now instanceof Date ? now : new Date(now ?? Date.now());
    const event = SEASONAL_EVENTS.find(e => e.id === INCURSION_EVENT_ID) || null;
    if (!event) return null;
    const occurrence = activeEventWindow(event, date);
    if (!occurrence) {
        return {
            event, edition: null, editionId: '', editionKey: null,
            occurrence: null, active: false, hasSchedule: false,
            start: 0, end: 0, planets: [], collidingWorldIds: []
        };
    }
    const edition = seasonalEdition(event, occurrence.editionId) || null;
    const planets = (edition?.planets || []).filter(Boolean).map(p => {
        const world = p.world ? possiblePlanetById(p.world) : null;
        return {
            ...p,
            worldId: world?.world || null,
            worldInfo: world ? {
                id: world.id, world: world.world, name: world.name,
                icon: world.icon, color: world.color, alternate: world.alternate
            } : null
        };
    });
    const collidingWorldIds = [...new Set(planets.map(p => p.worldId).filter(Boolean))];
    return {
        event,
        edition,
        editionId: occurrence.editionId || edition?.id || '',
        editionKey: edition?.id || occurrence.editionKey || null,
        occurrence: {
            id: occurrence.editionId,
            editionId: occurrence.editionId,
            start: occurrence.start,
            end: occurrence.end,
            active: !!occurrence.active
        },
        active: !!occurrence.active,
        hasSchedule: true,
        start: Number(occurrence.start) || 0,
        end: Number(occurrence.end) || 0,
        planets,
        collidingWorldIds
    };
}

// Os 12 mundos possíveis com a marcação de quais vão colidir e em qual planeta da edição.
export function worldsWithCollision(now = new Date()) {
    const info = getIncursionPreview(now);
    const byWorld = new Map();
    for (const p of info?.planets || []) {
        if (!p.worldId) continue;
        if (!byWorld.has(p.worldId)) byWorld.set(p.worldId, []);
        byWorld.get(p.worldId).push(p);
    }
    return {
        info,
        worlds: POSSIBLE_PLANETS.map(p => ({
            ...p,
            colliding: byWorld.has(p.world),
            collidingPlanets: byWorld.get(p.world) || []
        }))
    };
}
