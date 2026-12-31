// js/core/incursao.js — regras PURAS da Incursão (sem DOM, sem localStorage, sem rede).
//
// A Incursão é um evento sazonal de 3 planetas que colidem entre si. O jogador escolhe
// UM planeta para proteger e só pode atacar os outros dois. Vitórias nos planetas atacados
// causam dano de integridade GLOBAL (compartilhado pelo Firestore) — quando um planeta
// chega a 0 ele é destruído e sai do evento. O evento termina quando sobra 1 planeta
// (sobrevivente) ou no prazo (se restarem 2–3, todos colidem e sobram 0).
//
// A idempotência vem do histórico por `hitId`: o mesmo golpe enviado duas vezes (retry de
// rede, fila offline, transação repetida) só é aplicado uma vez.

export const DEFAULT_INCURSION_DAMAGE = Object.freeze({ normal: 1, boss: 4, final: 8 });

const clone = (o) => JSON.parse(JSON.stringify(o));
const toNum = (v) => (v === null || v === undefined || v === '' ? null : (Number.isFinite(Number(v)) ? Number(v) : null));

// Aceita um número (vale para os três tipos) ou { normal, boss, final }.
export function normalizeDamage(value) {
    if (value === null || value === undefined) return null;
    if (typeof value === 'number' && Number.isFinite(value)) return { normal: value, boss: value, final: value };
    if (typeof value === 'object' && !Array.isArray(value)) {
        const out = {};
        for (const k of ['normal', 'boss', 'final']) {
            const n = toNum(value[k]);
            if (n !== null) out[k] = n;
        }
        return Object.keys(out).length ? out : null;
    }
    return null;
}

const damageKind = (stage) => (stage?.final ? 'final' : (stage?.boss ? 'boss' : 'normal'));

function planetConfigFor(ev, edition, planetId) {
    const list = edition?.planets || ev?.planets || [];
    return list.find(p => p && p.id === planetId) || { id: planetId };
}

// Dano de uma vitória. Hierarquia (o mais específico vence):
//   1) stage.damage (fase/chefe)
//   2) mapa por fase: planet.phaseDamage[n], planet.damage.phases[n],
//      edition.phaseDamage[planetId][n], edition.damage.phases[planetId][n]
//   3) evento → edição → edição.damage[planetId] → planeta, cada um podendo ser
//      um número ou { normal, boss, final }
//   4) padrão: normal 1, chefe 4, chefe final 8
export function incursionDamageFor(ev, edition, planet, stage) {
    const kind = damageKind(stage);
    const direct = toNum(stage?.damage);
    if (direct !== null) return Math.max(0, direct);

    const n = Number(stage?.n);
    const planetId = typeof planet === 'string' ? planet : planet?.id;
    const phaseMaps = [
        planet?.phaseDamage,
        planet?.damage?.phases,
        edition?.phaseDamage?.[planetId],
        edition?.damage?.phases?.[planetId]
    ];
    for (const map of phaseMaps) {
        if (!map || typeof map !== 'object') continue;
        const v = toNum(map[String(n)]);
        if (v !== null) return Math.max(0, v);
    }

    let value = DEFAULT_INCURSION_DAMAGE[kind];
    const chain = [
        ev?.damage,
        edition?.damage,
        typeof edition?.damage === 'object' ? edition.damage?.[planetId] : null,
        planet?.damage
    ];
    for (const candidate of chain) {
        const norm = normalizeDamage(candidate);
        if (norm && norm[kind] !== undefined) value = norm[kind];
    }
    return Math.max(0, value);
}

export function createIncursionState(ev, edition, opts = {}) {
    const planets = {};
    const list = edition?.planets || ev?.planets || [];
    const now = Number.isFinite(Number(opts.now)) ? Number(opts.now) : Date.now();
    const defaultHp = toNum(edition?.planetHp) ?? toNum(ev?.planetHp) ?? 1000;
    for (const p of list) {
        if (!p?.id) continue;
        const override = toNum(opts.hp?.[p.id]);
        const maxHp = Math.max(1, Math.floor(override ?? toNum(p.maxHp) ?? toNum(p.hp) ?? defaultHp));
        const destroyed = !!opts.destroyed?.[p.id];
        planets[p.id] = {
            id: p.id,
            name: p.name || p.id,
            icon: p.icon || '',
            hp: destroyed ? 0 : maxHp,
            maxHp,
            destroyed,
            destroyedAt: destroyed ? now : 0
        };
    }
    return {
        editionId: opts.editionId || edition?.id || edition?.editionId || '',
        planets,
        status: 'active',
        survivor: null,
        collapsed: false,
        endedAt: null,
        endReason: null,
        history: {},
        hits: 0,
        updatedAt: now,
        endsAt: Number.isFinite(Number(opts.endsAt)) ? Number(opts.endsAt) : 0
    };
}

// Normaliza o documento vindo do Firestore/localStorage contra a definição atual da edição:
// planetas novos ganham vida cheia, planetas que sumiram da edição são descartados.
export function normalizeIncursionState(raw, ev, edition, opts = {}) {
    const base = createIncursionState(ev, edition, {
        ...opts,
        editionId: raw?.editionId || opts.editionId || edition?.id
    });
    if (!raw || typeof raw !== 'object') return base;

    const out = { ...base };
    out.status = raw.status === 'ended' ? 'ended' : 'active';
    out.survivor = raw.survivor || null;
    out.collapsed = !!raw.collapsed;
    out.endedAt = toNum(raw.endedAt) || null;
    out.endReason = raw.endReason || null;
    out.history = (raw.history && typeof raw.history === 'object' && !Array.isArray(raw.history)) ? clone(raw.history) : {};
    out.hits = Math.max(0, Math.floor(toNum(raw.hits) ?? Object.keys(out.history).length));
    out.updatedAt = toNum(raw.updatedAt) ?? base.updatedAt;
    out.endsAt = toNum(raw.endsAt) ?? base.endsAt;

    const rawPlanets = (raw.planets && typeof raw.planets === 'object') ? raw.planets : {};
    for (const p of Object.values(out.planets)) {
        const rp = rawPlanets[p.id];
        if (!rp || typeof rp !== 'object') continue;
        const maxHp = Math.max(1, Math.floor(toNum(rp.maxHp) ?? toNum(rp.hp) ?? p.maxHp));
        const destroyed = !!rp.destroyed;
        p.maxHp = maxHp;
        p.hp = destroyed ? 0 : Math.max(0, Math.min(maxHp, Math.floor(toNum(rp.hp) ?? maxHp)));
        p.destroyed = destroyed || p.hp <= 0;
        p.destroyedAt = p.destroyed ? (toNum(rp.destroyedAt) || out.updatedAt || Date.now()) : 0;
    }
    // Consistência: se o doc veio sem status mas já tem <= 1 planeta vivo, resolve o estado.
    if (out.status !== 'ended') {
        const alive = Object.values(out.planets).filter(p => !p.destroyed);
        if (alive.length <= 1) {
            out.status = 'ended';
            out.survivor = alive[0]?.id || null;
            out.collapsed = alive.length === 0;
            out.endedAt = out.endedAt || out.updatedAt;
            out.endReason = out.endReason || 'destroyed';
        }
    }
    return out;
}

export const alivePlanets = (state) =>
    Object.values(state?.planets || {}).filter(p => p && !p.destroyed);

export const alivePlanetIds = (state) => alivePlanets(state).map(p => p.id);

export const isPlanetDestroyed = (state, planetId) => !!state?.planets?.[planetId]?.destroyed;

export const incursionOver = (state) => state?.status === 'ended';

// "Resolvido" = planeta destruído OU evento já encerrado (todas as fases ficam bloqueadas).
export const isPlanetResolved = (state, planetId) =>
    incursionOver(state) || isPlanetDestroyed(state, planetId);

export const planetIntegrityPct = (planet) => {
    const max = Math.max(1, Number(planet?.maxHp) || 1);
    return Math.max(0, Math.min(100, Math.round((Math.max(0, Number(planet?.hp) || 0) / max) * 100)));
};

// Aplica um golpe de dano. `hit` = { hitId, planetId, stage? (n ou objeto), damage?, uid?, at? }.
// Devolve { state, applied, reason?, damage?, destroyed?, newlyDestroyed?, ended?, survivor?, collapsed? }.
export function applyIncursionHit(state, hit, ev = null, edition = null) {
    const s = clone(state);
    const at = toNum(hit?.at) ?? Date.now();
    const hitId = hit?.hitId ? String(hit.hitId) : '';
    if (!hitId) return { state: s, applied: false, reason: 'invalid' };
    s.history ||= {};
    if (incursionOver(s)) return { state: s, applied: false, reason: 'ended' };
    if (s.history[hitId]) return { state: s, applied: false, reason: 'duplicate' };

    const planetId = hit?.planetId || hit?.planet;
    const planet = s.planets?.[planetId];
    if (!planet) return { state: s, applied: false, reason: 'unknown_planet' };
    if (planet.destroyed) return { state: s, applied: false, reason: 'destroyed' };

    const stageObj = hit?.stage && typeof hit.stage === 'object'
        ? hit.stage
        : {
            n: toNum(hit?.n ?? hit?.stage) ?? 0,
            boss: !!hit?.boss,
            final: !!hit?.final
        };
    const planetDef = planetConfigFor(ev, edition, planetId);
    const explicit = toNum(hit?.damage);
    const damage = explicit !== null
        ? Math.max(0, explicit)
        : incursionDamageFor(ev, edition, planetDef, stageObj);

    const wasDestroyed = planet.destroyed;
    planet.hp = Math.max(0, (Number(planet.hp) || 0) - damage);
    if (planet.hp <= 0) {
        planet.hp = 0;
        planet.destroyed = true;
        planet.destroyedAt = planet.destroyedAt || at;
    }
    const newlyDestroyed = planet.destroyed && !wasDestroyed;

    s.history[hitId] = {
        at,
        planetId,
        n: toNum(stageObj.n) ?? null,
        damage,
        uid: hit?.uid || null
    };
    s.hits = Math.max(0, Math.floor(Number(s.hits) || 0)) + 1;

    const alive = alivePlanets(s);
    let ended = false;
    if (alive.length <= 1) {
        s.status = 'ended';
        s.survivor = alive[0]?.id || null;
        s.collapsed = alive.length === 0;
        s.endedAt = at;
        s.endReason = 'destroyed';
        ended = true;
    }
    s.updatedAt = at;

    return {
        state: s,
        applied: true,
        damage,
        destroyed: !!planet.destroyed,
        newlyDestroyed,
        ended,
        survivor: s.survivor,
        collapsed: s.collapsed,
        reason: null
    };
}

// Resolve o prazo do evento. Com 1 planeta vivo, ele é o sobrevivente; com 2–3 vivos
// (ou nenhum), todos colidem e sobram 0 (colapso). Idempotente: se já acabou, não muda.
export function resolveIncursionDeadline(state, now = Date.now(), ev = null, edition = null) {
    const s = clone(state);
    if (incursionOver(s)) return s;
    const alive = alivePlanets(s);
    if (alive.length <= 1) {
        s.status = 'ended';
        s.survivor = alive[0]?.id || null;
        s.collapsed = alive.length === 0;
        s.endedAt = now;
        s.endReason = 'deadline';
    } else {
        for (const p of alive) {
            p.hp = 0;
            p.destroyed = true;
            p.destroyedAt = p.destroyedAt || now;
        }
        s.status = 'ended';
        s.survivor = null;
        s.collapsed = true;
        s.endedAt = now;
        s.endReason = 'deadline';
    }
    s.updatedAt = now;
    return s;
}
