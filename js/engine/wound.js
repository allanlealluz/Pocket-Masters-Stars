// js/engine/wound.js — Ferida: reduz a vida máxima do alvo de forma permanente na batalha (até 50%), sem afetar chefes.

export function isBossFighter(f) {
    if (!f) return false;
    return f.tier === 'boss' || f.rarity === 'boss' || f.boss === true || f.role === 'boss';
}

// Aplica o percentual de ferida atual sobre f.maxHp assumindo que f.maxHp está no valor "sem ferida" deste estado/form.
// Ajusta hp para não ultrapassar o novo máximo.
export function applyWoundToMaxHp(f) {
    const pct = Number(f?.woundPct) || 0;
    if (pct <= 0) return;
    const max = Math.max(1, Math.floor(f.maxHp * (1 - pct)));
    f.maxHp = max;
    if (f.hp > f.maxHp) f.hp = f.maxHp;
}

// Aumenta a ferida (percentual 0-100 por aplicação, ex.: 5, 10, 20), até 50% no total.
// f.maxHp deve refletir o estado atual (já ferido, se houver ferida anterior). Retorna o HP máximo cortado nesta aplicação.
export function addWound(f, percent) {
    if (!f || isBossFighter(f)) return 0;
    const old = Math.max(0, Math.min(0.5, Number(f.woundPct) || 0));
    const add = Math.max(0, Number(percent) || 0) / 100;
    const next = Math.min(0.5, old + add);
    const deltaPct = next - old;
    if (deltaPct <= 0) {
        f.woundPct = old;
        return 0;
    }
    const unwounded = f.maxHp / Math.max(0.0001, 1 - old);
    f.woundPct = next;
    const newMax = Math.max(1, Math.floor(unwounded * (1 - next)));
    const cut = Math.max(0, f.maxHp - newMax);
    f.maxHp = newMax;
    if (f.hp > f.maxHp) f.hp = f.maxHp;
    return cut;
}
