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
    const guards = (target?.guards || []).map(g => ({ id: g.id, lv: g.lv || 1, spent: g.spent || {}, awake: g.awake || {} }));
    if (!guards.length) return [];
    return guards.map(g => {
        const ficha = catalog.find(x => x.id === g.id) || {
            id: g.id, name: '???', image: '', rarity: 'normal', role: 'Neutro', types: [],
            hp: 8, maxHp: 8, atk: 5, crit: 0, eva: 0,
            skills: [{ name: 'Golpe', cost: 10, type: 'dmg', mult: 0.4, hits: 1, critBonus: 0, critMult: 1, effects: [] }]
        };
        return applyProgress(ficha, { lv: g.lv, spent: g.spent, awake: g.awake || {}, xp: 0 });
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
    const out = { win, coins: 0, auxId: null, victim: target.username, duplicate: false };

    if (win) {
        const vaultCoins = lootCoins(target.vault);          // a vítima debita só o que sair do cofre dela
        // Sempre dá para roubar um artefato desprotegido:
        //   • se houver um que você AINDA NÃO tem, leva ele (normal);
        //   • se todos que ela tem você já tem, o dela some e vira 400 moedas para você (duplicata).
        const owned = new Set(ownedAuxIds());
        const fresh = (run.exposed || []).filter(id => !owned.has(id));
        let auxId = null, duplicate = false;
        if (fresh.length) {
            auxId = lootAuxId(fresh);
        } else if (run.exposed && run.exposed.length) {
            auxId = lootAuxId(run.exposed);
            duplicate = !!auxId;
        }
        const coins = vaultCoins + (duplicate ? 400 : 0);     // duplicata vira 400 🪙
        out.coins = coins;
        out.auxId = auxId;
        out.duplicate = duplicate;
        p.coins += coins;                                    // sem addCoins: o perfil inteiro é salvo de uma vez
        p.base.raids.won += 1;
        p.base.raids.coinsLoot += coins;
        if (auxId && !duplicate) adoptAux(p, auxId);         // duplicata: o dela some, o seu fica com você
        try {
            const { claimRaidOnVictim } = await import('../data/base-public.js');
            await claimRaidOnVictim(target, { coins: vaultCoins, auxId, win: true, duplicate });     // a vítima debita só o cofre
        } catch (e) { console.warn('[raid] não consegui registrar a fatura na base da vítima', e); }
    } else {
        p.base.raids.lost += 1;
        try {
            const { claimRaidOnVictim } = await import('../data/base-public.js');
            // até quem falha deixa um rastro: a dona da base vê a tentativa (sem loot)
            await claimRaidOnVictim(target, { coins: 0, auxId: null, win: false });
        } catch (e) { console.warn('[raid] não consegui registrar a tentativa na base da vítima', e); }
    }
    saveProfile(p);

    run.result = true;
    run.win = win;
    run.coins = out.coins;
    run.auxId = out.auxId;
    run.duplicate = out.duplicate;
    setRaidRun(run);
    return out;
}
