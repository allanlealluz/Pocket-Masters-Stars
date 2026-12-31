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

// ---------- Incursão (eventos com edições e planetas) ----------
// Estrutura: eventos.incursao.editions[editionId] = {
//   protectedPlanet, bonusPaid: { protectedClear, protectedSurvive }, opened,
//   planets: { [planetId]: { cleared, bosses: {}, lost, lostAt } }
// }
// `protectedPlanet` é travado na primeira escolha (sem desbloqueio). `lost` é monotônico:
// quando o protegido é destruído, cleared/bosses são limpos e o bônus fica bloqueado.
const emptyIncursion = () => ({
    protectedPlanet: null,
    bonusPaid: { protectedClear: false, protectedSurvive: false },
    opened: 0,
    planets: {}
});
const emptyPlanet = () => ({ cleared: 0, bosses: {}, lost: false, lostAt: 0 });

function normalizeIncursion(raw) {
    const rec = raw && typeof raw === 'object' ? raw : {};
    const out = {
        ...emptyIncursion(),
        ...rec,
        bonusPaid: { protectedClear: false, protectedSurvive: false, ...(rec.bonusPaid || {}) },
        planets: {}
    };
    const planets = (rec.planets && typeof rec.planets === 'object') ? rec.planets : {};
    for (const [id, p] of Object.entries(planets)) {
        if (!p || typeof p !== 'object') continue;
        out.planets[id] = {
            ...emptyPlanet(),
            ...p,
            cleared: Math.max(0, Number(p.cleared) || 0),
            bosses: { ...(p.bosses || {}) },
            lost: !!p.lost,
            lostAt: Number(p.lostAt) || 0
        };
    }
    return out;
}

function incursionIn(d, eventId, editionId, create = true) {
    const all = (d.eventos ||= {});
    if (!all[eventId] && create) all[eventId] = { cleared: 0, bosses: {}, opened: 0 };
    if (!all[eventId]) return normalizeIncursion(null);
    const rec = all[eventId];
    if (create) {
        rec.editions ||= {};
        rec.editions[editionId] ||= emptyIncursion();
    }
    const raw = rec.editions?.[editionId] || null;
    return normalizeIncursion(raw);
}

function writeIncursionRecord(eventId, editionId, rec) {
    const d = read();
    const all = (d.eventos ||= {});
    all[eventId] ||= { cleared: 0, bosses: {}, opened: 0 };
    all[eventId].editions ||= {};
    all[eventId].editions[editionId] = rec;
    write(d);
}

export function incursionProgress(eventId, editionId, create = true) {
    const d = read();
    const rec = incursionIn(d, eventId, editionId, create);
    if (create && !d.eventos?.[eventId]?.editions?.[editionId]) writeIncursionRecord(eventId, editionId, rec);
    return rec;
}

function withPlanet(rec, planetId) {
    rec.planets ||= {};
    rec.planets[planetId] ||= emptyPlanet();
    return rec.planets[planetId];
}

export const incursionProtected = (eventId, editionId) =>
    incursionProgress(eventId, editionId, false).protectedPlanet || null;

// Trava a escolha do planeta protegido. Repetir o mesmo planeta é ok; outro é recusado.
export function setIncursionProtected(eventId, editionId, planetId) {
    const rec = incursionProgress(eventId, editionId, true);
    if (rec.protectedPlanet) {
        return { ok: rec.protectedPlanet === planetId, locked: true, protectedPlanet: rec.protectedPlanet };
    }
    rec.protectedPlanet = planetId || null;
    writeIncursionRecord(eventId, editionId, rec);
    return { ok: true, locked: false, protectedPlanet: rec.protectedPlanet };
}

export const incursionBonusPaid = (eventId, editionId, key) =>
    !!incursionProgress(eventId, editionId, false).bonusPaid?.[key];

// Devolve true só na primeira vez (evita pagar duas vezes o bônus).
export function markIncursionBonusPaid(eventId, editionId, key) {
    const rec = incursionProgress(eventId, editionId, true);
    rec.bonusPaid ||= {};
    if (rec.bonusPaid[key]) return false;
    rec.bonusPaid[key] = true;
    writeIncursionRecord(eventId, editionId, rec);
    return true;
}

export const incursionLost = (eventId, editionId, planetId) =>
    !!incursionProgress(eventId, editionId, false).planets?.[planetId]?.lost;

// Marca o planeta protegido como perdido (destruído) e limpa o progresso local dele.
// Devolve true só na primeira vez.
export function markIncursionLost(eventId, editionId, planetId, at = Date.now()) {
    const rec = incursionProgress(eventId, editionId, true);
    const p = withPlanet(rec, planetId);
    if (p.lost) return false;
    p.lost = true;
    p.lostAt = Number(at) || Date.now();
    p.cleared = 0;
    p.bosses = {};
    writeIncursionRecord(eventId, editionId, rec);
    return true;
}

export function incursionPlanetCleared(eventId, editionId, planetId) {
    const p = incursionProgress(eventId, editionId, false).planets?.[planetId];
    if (!p || p.lost) return 0;
    return Number(p.cleared) || 0;
}

export function markIncursionPlanetCleared(eventId, editionId, planetId, n) {
    const rec = incursionProgress(eventId, editionId, true);
    const p = withPlanet(rec, planetId);
    if (p.lost) return Number(p.cleared) || 0;
    if (n > (Number(p.cleared) || 0)) { p.cleared = n; writeIncursionRecord(eventId, editionId, rec); }
    return p.cleared;
}

export const incursionPlanetBossPaid = (eventId, editionId, planetId, n) => {
    const p = incursionProgress(eventId, editionId, false).planets?.[planetId];
    return !!p && !p.lost && !!p.bosses?.[n];
};

// Devolve true só na primeira vitória do chefe do planeta (e nunca depois de perdido).
export function markIncursionPlanetBoss(eventId, editionId, planetId, n) {
    const rec = incursionProgress(eventId, editionId, true);
    const p = withPlanet(rec, planetId);
    if (p.lost) return false;
    p.bosses ||= {};
    if (p.bosses[n]) return false;
    p.bosses[n] = true;
    writeIncursionRecord(eventId, editionId, rec);
    return true;
}

export function countIncursionChest(eventId, editionId) {
    const rec = incursionProgress(eventId, editionId, true);
    rec.opened = (Number(rec.opened) || 0) + 1;
    writeIncursionRecord(eventId, editionId, rec);
    return rec.opened;
}

export function resetIncursion(eventId, editionId) {
    const d = read();
    if (d.eventos?.[eventId]?.editions?.[editionId]) {
        delete d.eventos[eventId].editions[editionId];
        write(d);
    }
}
