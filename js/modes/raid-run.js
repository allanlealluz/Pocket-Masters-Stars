// js/raid-run.js — Fortaleza: atacar a base de outro jogador.
// A luta roda com os guardiões da vítima pelo lado 'b' via IA; o atacante joga pela seleção de time (seletor).
// Na vitória, o atacante leva 30% do cofre dela e um artefato desprotegido (aleatório).
// O engate com a vítima é assimétrico: o atacante assina só o que leva; a vítima debita a própria conta quando abrir a Fortaleza.
import { getProfile, ownedAuxIds, adoptAux, saveProfile } from '../core/save.js';
import { applyProgress } from '../core/progression.js';

export const NOW = 'pocketRaidTarget';                  // sessionStorage: a luta lê daqui
export const isRaid = () => sessionStorage.getItem('pocketMode') === 'raid';

export const getRaidTarget = () => { try { return JSON.parse(sessionStorage.getItem(NOW) || 'null'); } catch { return null; } };
export const setRaidTarget = (t) => sessionStorage.setItem(NOW, JSON.stringify(t));

export const getRaidRun = () => { try { return JSON.parse(sessionStorage.getItem('pocketRaidRun') || 'null'); } catch { return null; } };
const setRaidRun = (r) => sessionStorage.setItem('pocketRaidRun', JSON.stringify(r));

// ---------- loot ----------
// Coins que o vencedor leva do cofre da vítima: 30% do que tinha (mínimo 20 se >= 80)
export const lootCoins = (vault) => {
    const v = Math.max(0, Math.floor(Number(vault) || 0));
    return v >= 80 ? Math.max(20, Math.floor(v * 0.3)) : Math.floor(v * 0.3);
};

// Artefato desprotegido aleatório (se houver)
export const lootAuxId = (exposed, rand = Math.random) => {
    const ids = (exposed || []).filter(Boolean);
    return ids.length ? ids[Math.floor(rand() * ids.length)] : null;
};

// Artefato que a defesa vai usar: o escolhido pelo dono (se ainda estiver desprotegido)
// ou um sorteado entre os desprotegidos.
export const pickDefenseAux = (target, rand = Math.random) => {
    const ids = (target?.exposed || []).filter(Boolean);
    if (!ids.length) return null;
    if (target.defenseAux && ids.includes(target.defenseAux)) return target.defenseAux;
    return ids[Math.floor(rand() * ids.length)];
};

// ---------- montar o time rival ----------
export function buildRaidEnemy(target, catalog) {
    const guards = (target?.guards || []).map(g => ({ id: g.id, lv: g.lv || 1, spent: g.spent || {} }));
    if (!guards.length) return [];
    return guards.map(g => {
        const ficha = catalog.find(x => x.id === g.id) || {
            id: g.id, name: '???', image: '', rarity: 'normal', role: 'Neutro', types: [],
            hp: 8, maxHp: 8, atk: 5, crit: 0, eva: 0,
            skills: [{ name: 'Golpe', cost: 10, type: 'dmg', mult: 0.4, hits: 1, critBonus: 0, critMult: 1, effects: [] }]
        };
        return applyProgress(ficha, { lv: g.lv, spent: g.spent, xp: 0 });
    });
}

// ---------- chamada pelo seletor: grava a luta em andamento ----------
export function startRaidRun(target) {
    setRaidRun({
        at: Date.now(),
        victimUid: target.uid,
        victimName: target.username,
        guards: (target.guards || []).map(g => ({ id: g.id, lv: g.lv, spent: g.spent })),
        vault: target.vault,
        exposed: [...(target.exposed || [])],
        defenseAux: pickDefenseAux(target)   // fixado agora: a luta e o resultado usam o mesmo
    });
}

// ---------- resultado da luta (o hook de fim de luta chama isto) ----------
export async function settleRaid(win) {
    if (!isRaid()) return null;
    const target = getRaidTarget();
    const run = getRaidRun();
    if (!target || !run) return null;
    if (run.result) return run.result;                       // já processada

    const p = getProfile();
    const out = { win, coins: 0, auxId: null, victim: target.username };

    if (win) {
        const coins = lootCoins(target.vault);
        // prefere um artefato que o invasor ainda não tenha (senão o roubo vira só prejuízo para a vítima)
        const owned = new Set(ownedAuxIds());
        const fresh = (run.exposed || []).filter(id => !owned.has(id));
        const auxId = lootAuxId(fresh.length ? fresh : run.exposed);
        out.coins = coins;
        out.auxId = auxId;
        p.coins += coins;                                    // sem addCoins: o perfil inteiro é salvo de uma vez
        p.base.raids.won += 1;
        p.base.raids.coinsLoot += coins;
        if (auxId) adoptAux(p, auxId);                       // mochila → cofre → desprotegido
        try {
            const { claimRaidOnVictim } = await import('../data/base-public.js');
            await claimRaidOnVictim(target, { coins, auxId });     // a vítima debita ao abrir
        } catch (e) { console.warn('[raid] não consegui registrar a fatura na base da vítima', e); }
    } else {
        p.base.raids.lost += 1;
    }
    saveProfile(p);

    run.result = true;
    run.win = win;
    run.coins = out.coins;
    run.auxId = out.auxId;
    setRaidRun(run);
    return out;
}
