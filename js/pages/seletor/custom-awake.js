// js/pages/seletor/custom-awake.js — escolhas manuais de despertar no Personalizar (o seu time).
//
// Chave: pocketCustomAwake = { [idPersonagem]: { "0": awakeId, "1": ... } }
// Vale só para as fichas montadas do jogador; o inimigo usa a montagem automática (bestAwake).
const KEY = 'pocketCustomAwake';

export function readAwakePicks() {
    try { return JSON.parse(sessionStorage.getItem(KEY) || '{}') || {}; }
    catch { return {}; }
}

export function writeAwakePicks(picks) {
    try { sessionStorage.setItem(KEY, JSON.stringify(picks)); } catch {}
}

// escolhas de um personagem: { "0": awakeId, ... } ou null se não houver override
export function awakePicksFor(charId) {
    const all = readAwakePicks();
    const p = all[charId];
    return p && typeof p === 'object' ? { ...p } : null;
}

export function setAwakePick(charId, slot, awakeId) {
    const all = readAwakePicks();
    const mine = { ...(all[charId] || {}) };
    if (awakeId) mine[String(slot)] = awakeId;
    else delete mine[String(slot)];
    if (Object.keys(mine).length) all[charId] = mine;
    else delete all[charId];
    writeAwakePicks(all);
}

export function clearAllAwakePicks() {
    try { sessionStorage.removeItem(KEY); } catch {}
}

export function picksCount(picks) {
    let n = 0;
    if (!picks) return n;
    for (const mine of Object.values(picks)) n += Object.keys(mine || {}).length;
    return n;
}
