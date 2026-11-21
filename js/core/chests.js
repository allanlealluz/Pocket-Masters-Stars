import { rarityKey } from './progression.js';
import { personagensPor } from './acquisition.js';

// Chances (%) já ajustadas ao que existe no catálogo: se ainda não há lendários,
// a chance deles é redistribuída entre as outras raridades.
// Só conta quem pode sair do baú — personagens marcados como exclusivos não entram nem no cálculo.
export function availableOdds(chest, catalog, origem = 'baul') {
    const eligible = personagensPor(catalog, origem);
    const have = new Set(eligible.map(c => rarityKey(c.rarity)));
    const entries = Object.entries(chest.odds || {}).filter(([k, w]) => w > 0 && have.has(k));
    const total = entries.reduce((a, [, w]) => a + w, 0);
    return entries.map(([rarity, w]) => ({ rarity, pct: (w / total) * 100 }));
}

// Personagens que este baú pode entregar. É exatamente o conjunto usado por rollChest():
// só entra quem tem a marcação da origem e cuja raridade tem chance maior que zero no baú.
// A vitrine da loja usa esta função para mostrar a pool sem sortear nada.
export function chestPool(chest, catalog, origem = 'baul') {
    const rarities = new Set(availableOdds(chest, catalog, origem).map(o => o.rarity));
    return personagensPor(catalog, origem).filter(c => rarities.has(rarityKey(c.rarity)));
}

// rand: função que devolve 0 <= x < 1 (troque nos testes)
// origem: 'baul' (padrão) ou 'evento' — baús de evento usam a marcação de obtenção correspondente.
export function rollChest(chest, catalog, rand = Math.random, origem = 'baul') {
    const odds = availableOdds(chest, catalog, origem);
    if (!odds.length) throw new Error(`O baú "${chest.id}" não tem personagens possíveis no catálogo.`);

    let r = rand() * 100, pick = odds[odds.length - 1];
    for (const o of odds) {
        r -= o.pct;
        if (r <= 0) { pick = o; break; }
    }
    const pool = personagensPor(catalog, origem).filter(c => rarityKey(c.rarity) === pick.rarity);
    if (!pool.length) throw new Error(`O baú "${chest.id}" não tem personagens elegíveis na raridade ${pick.rarity}.`);
    return pool[Math.floor(rand() * pool.length)];
}