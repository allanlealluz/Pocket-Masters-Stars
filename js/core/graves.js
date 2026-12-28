// js/core/graves.js — lápides (tombstones) do perfil.
// Uma lápide marca algo que foi perdido, consumido ou destruído (mundo, variante, artefato...).
// Elas só crescem: o merge é uma união por chave (fica sempre o maior horário) e nunca remove
// uma lápide. Assim um cache/aparelho antigo não ressuscita aquilo que já foi enterrado.
const positive = (v) => {
    const n = Math.floor(Number(v));
    return Number.isFinite(n) && n > 0 ? n : 0;
};

export const isPlain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

// "tipo" + "id" viram uma chave única ("tipo:id"); o id é opcional.
export const graveKey = (kind, id) =>
    id == null || id === '' ? String(kind) : `${kind}:${id}`;

export function normalizeGraves(raw) {
    if (!isPlain(raw)) return {};
    const out = {};
    for (const [k, v] of Object.entries(raw)) {
        const at = positive(v);
        if (k && at) out[String(k)] = at;
    }
    return out;
}

// Marca a lápide no perfil (muta e devolve o perfil). Nunca volta no tempo.
export function bury(profile, kind, id, at = Date.now()) {
    if (!isPlain(profile)) return profile;
    const key = graveKey(kind, id);
    const when = positive(at) || positive(Date.now());
    const graves = normalizeGraves(profile.graves);
    graves[key] = Math.max(graves[key] || 0, when);
    profile.graves = graves;
    return profile;
}

export const buriedAt = (profile, kind, id) =>
    normalizeGraves(profile?.graves)[graveKey(kind, id)] || 0;

// Com `at`: a lápide só vale se foi enterrada depois (ou no mesmo instante) de `at`.
// Sem `at`: basta existir lápide.
export function isBuried(profile, kind, id, at = 0) {
    const g = buriedAt(profile, kind, id);
    if (!g) return false;
    const when = positive(at);
    return !when || when <= g;
}

// União monotônica de lápides: o maior horário vence por chave.
// `changed` diz se `other` acrescentou/avançou alguma lápide em relação a `base`.
export function mergeGraves(base, other) {
    const a = normalizeGraves(base), b = normalizeGraves(other);
    if (!Object.keys(a).length && !Object.keys(b).length) return { graves: null, changed: false };
    const graves = { ...a };
    let changed = false;
    for (const [k, at] of Object.entries(b)) {
        if (at > (graves[k] || 0)) { graves[k] = at; changed = true; }
    }
    return { graves, changed };
}
