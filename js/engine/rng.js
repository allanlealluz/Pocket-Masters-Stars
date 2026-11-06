// engine/rng.js — aleatoriedade com semente: a mesma semente gera a mesma partida (essencial pra testar e balancear).
export function makeRng(seed = 1) {
    let a = seed >>> 0;
    const next = () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    return { next, chance: (p) => next() < p, pick: (arr) => arr[Math.floor(next() * arr.length)] };
}
