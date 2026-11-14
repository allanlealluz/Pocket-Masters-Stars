import { rarityKey } from './progression.js';

// Chances (%) já ajustadas ao que existe no catálogo: se ainda não há lendários,
// a chance deles é redistribuída entre as outras raridades.
export function availableOdds(chest, catalog) {
    const have = new Set(catalog.map(c => rarityKey(c.rarity)));
    const entries = Object.entries(chest.odds || {}).filter(([k, w]) => w > 0 && have.has(k));
    const total = entries.reduce((a, [, w]) => a + w, 0);
    return entries.map(([rarity, w]) => ({ rarity, pct: (w / total) * 100 }));
}

// rand: função que devolve 0 <= x < 1 (troque nos testes)
export function rollChest(chest, catalog, rand = Math.random) {
    const odds = availableOdds(chest, catalog);
    if (!odds.length) throw new Error(`O baú "${chest.id}" não tem personagens possíveis no catálogo.`);

    let r = rand() * 100, pick = odds[odds.length - 1];
    for (const o of odds) {
        r -= o.pct;
        if (r <= 0) { pick = o; break; }
    }
    const pool = catalog.filter(c => rarityKey(c.rarity) === pick.rarity);
    return pool[Math.floor(rand() * pool.length)];
}