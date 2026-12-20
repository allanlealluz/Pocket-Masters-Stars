import { rarityKey } from './progression.js';
import { personagensPor } from './acquisition.js';

// Resultados especiais que um baú pode dar além de personagens (chave em `odds`):
// 'coal'  -> carvão (não serve para nada por enquanto)
// 'coins' -> moedas comuns
export const SPECIAL_REWARDS = ['coal', 'coins'];
const isSpecial = (k) => SPECIAL_REWARDS.includes(k);

// Entradas válidas do baú: raridades que existem no catálogo + especiais com peso > 0.
// É a base comum do sorteio (rollChest) e das vitrines (availableOdds / fullOdds).
function rollEntries(chest, catalog, origem) {
    const eligible = personagensPor(catalog, origem);
    const have = new Set(eligible.map(c => rarityKey(c.rarity)));
    return Object.entries(chest.odds || {})
        .filter(([k, w]) => w > 0 && (isSpecial(k) || have.has(k)))
        .map(([rarity, w]) => ({ rarity, w }));
}

// Chances (%) só de personagens, já ajustadas ao que existe no catálogo: se ainda não há
// lendários, a chance deles é redistribuída entre as outras raridades.
// Só conta quem pode sair do baú — personagens marcados como exclusivos não entram nem no cálculo.
export function availableOdds(chest, catalog, origem = 'baul') {
    const entries = rollEntries(chest, catalog, origem).filter(e => !isSpecial(e.rarity));
    const total = entries.reduce((a, e) => a + e.w, 0);
    return entries.map(e => ({ rarity: e.rarity, pct: (e.w / total) * 100 }));
}

// Chances completas: personagens + especiais (carvão/moedas), na mesma proporção do sorteio.
// A vitrine usa esta função para mostrar TUDO o que o baú pode entregar.
export function fullOdds(chest, catalog, origem = 'baul') {
    const entries = rollEntries(chest, catalog, origem);
    const total = entries.reduce((a, e) => a + e.w, 0);
    return entries.map(e => ({ rarity: e.rarity, pct: (e.w / total) * 100 }));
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
// Pode devolver um personagem ou um especial: { special: 'coal' | 'coins' }.
export function rollChest(chest, catalog, rand = Math.random, origem = 'baul') {
    const odds = fullOdds(chest, catalog, origem);
    if (!odds.length) throw new Error(`O baú "${chest.id}" não tem personagens possíveis no catálogo.`);

    let r = rand() * 100, pick = odds[odds.length - 1];
    for (const o of odds) {
        r -= o.pct;
        if (r <= 0) { pick = o; break; }
    }
    if (isSpecial(pick.rarity)) return { special: pick.rarity };
    const pool = personagensPor(catalog, origem).filter(c => rarityKey(c.rarity) === pick.rarity);
    if (!pool.length) throw new Error(`O baú "${chest.id}" não tem personagens elegíveis na raridade ${pick.rarity}.`);
    return pool[Math.floor(rand() * pool.length)];
}
