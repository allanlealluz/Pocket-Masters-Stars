// js/core/seasonal-progress.js — progresso dos eventos sazonais.
// Vive dentro do MESMO pocketStory (em `eventos.<id>`), então a nuvem já sincroniza sem regra nova.
// Nada aqui toca nas chaves dos mundos (azaroth, ch2, ch2Bosses...), então Capítulo 1 e 2 ficam intactos.
import { STORY_KEY } from './save.js';

const read = () => { try { return JSON.parse(localStorage.getItem(STORY_KEY)) || {}; } catch { return {}; } };
const write = (d) => { try { localStorage.setItem(STORY_KEY, JSON.stringify(d)); } catch (e) { console.warn('[eventos] não consegui salvar', e); } };

function recordIn(d, eventId, create = true) {
    const all = (d.eventos ||= {});
    if (!all[eventId] && create) all[eventId] = { cleared: 0, bosses: {}, opened: 0 };
    return all[eventId] || { cleared: 0, bosses: {}, opened: 0 };
}

export function seasonalRecord(eventId, create = true) {
    const d = read(), r = recordIn(d, eventId, create);
    if (create) write(d);
    return r;
}

export const seasonalCleared = (eventId) => Number(seasonalRecord(eventId, false).cleared) || 0;
export const seasonalStageUnlocked = (eventId, n) => n <= seasonalCleared(eventId) + 1;
export const seasonalBossPaid = (eventId, n) => !!seasonalRecord(eventId, false).bosses?.[n];

export function markSeasonalCleared(eventId, n) {
    const d = read(), r = recordIn(d, eventId);
    if (n > (Number(r.cleared) || 0)) { r.cleared = n; write(d); }
    return r.cleared;
}

// Devolve true só na primeira vitória do chefe (evita prêmio repetido).
export function markSeasonalBoss(eventId, n) {
    const d = read(), r = recordIn(d, eventId);
    r.bosses ||= {};
    if (r.bosses[n]) return false;
    r.bosses[n] = true; write(d);
    return true;
}

export function countSeasonalChest(eventId) {
    const d = read(), r = recordIn(d, eventId);
    r.opened = (Number(r.opened) || 0) + 1;
    write(d);
    return r.opened;
}

export function resetSeasonal(eventId) {
    const d = read();
    if (d.eventos?.[eventId]) { delete d.eventos[eventId]; write(d); }
}
