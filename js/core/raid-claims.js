// js/core/raid-claims.js — lógica pura de agrupamento/consolidação das claims da Fortaleza.
//
// Uma claim é o registro que o invasor escreve no doc público da vítima:
//   { at, attackerUid, attackerName, coins, auxId, win, duplicate, attempted,
//     territoryId, kind, capture, team, raidId? }
//
// O MESMO ataque escreve até DUAS claims: a tentativa (ao clicar em Atacar) e o
// resultado (no fim da luta). `raidId` amarra as duas. Claims antigas (sem raidId)
// ainda agrupam por invasor + janela de 5 minutos, como antes.
//
// Regras:
//   • um grupo com claim de vitória é vitória (a tentativa não conta);
//   • um grupo com claim de derrota é derrota (rebatido);
//   • só tentativa recente fica PENDENTE (a luta pode estar rolando);
//   • só tentativa antiga vira "fugiu" e pode ser consolidada.

export const CLAIM_GROUP_MS = 5 * 60 * 1000;    // janela do agrupamento legado
export const CLAIM_PENDING_MS = 15 * 60 * 1000; // tentativa isolada: espera antes de virar fuga

const claimAt = (c) => Math.max(0, Number(c?.at) || 0);
const hasResult = (g) => g.items.some(c => c.win === true || (c.win === false && !c.attempted));

export function groupRaidClaims(claims = []) {
    const ordered = [...(Array.isArray(claims) ? claims : [])]
        .filter(c => c && typeof c === 'object')
        .sort((a, b) => claimAt(a) - claimAt(b));
    const groups = [];
    const byRaidId = new Map();
    for (const c of ordered) {
        const raidId = typeof c.raidId === 'string' && c.raidId ? c.raidId : null;
        if (raidId) {
            let g = byRaidId.get(raidId);
            if (!g) {
                g = { raidId, attackerUid: c.attackerUid || '', at: claimAt(c), who: c.attackerName || 'Invasor', items: [] };
                byRaidId.set(raidId, g);
                groups.push(g);
            }
            g.items.push(c);
            g.at = Math.max(g.at, claimAt(c));
            continue;
        }
        const last = groups[groups.length - 1];
        // Legado (sem raidId): agrupa só enquanto o ataque anterior ainda não fechou.
        // Antes, um novo ataque do mesmo invasor dentro de 5 min era colado no anterior.
        if (last && !last.raidId && !hasResult(last)
            && last.attackerUid === (c.attackerUid || '')
            && claimAt(c) - last.at < CLAIM_GROUP_MS) {
            last.items.push(c);
            last.at = claimAt(c);
        } else {
            groups.push({ raidId: null, attackerUid: c.attackerUid || '', at: claimAt(c), who: c.attackerName || 'Invasor', items: [c] });
        }
    }
    return groups;
}

function pickSource(g) {
    return g.items.find(x => x.win === true)
        || g.items.find(x => x.win === false && !x.attempted)
        || g.items[g.items.length - 1]
        || {};
}

// Separa o que já pode ser aplicado (settled) do que fica pendente no doc (pending).
export function summarizeRaidClaims(claims = [], { now = Date.now(), pendingMs = CLAIM_PENDING_MS } = {}) {
    const settled = [];
    const pending = [];
    for (const g of groupRaidClaims(claims)) {
        const win = g.items.find(x => x.win === true);
        const loss = g.items.find(x => x.win === false && !x.attempted);
        const src = pickSource(g);
        const common = {
            raidId: g.raidId,
            at: Number(src.at) || g.at,
            who: src.attackerName || g.who || 'Invasor',
            attackerUid: src.attackerUid || g.attackerUid || '',
            territoryId: src.territoryId || null,
            kind: src.kind === 'territory' ? 'territory' : 'base',
            capture: src.kind === 'territory' && !!src.capture,
            team: Array.isArray(src.team) ? src.team : (Array.isArray(g.items[0]?.team) ? g.items[0].team : [])
        };
        if (win) {
            settled.push({
                ...common, outcome: 'win',
                coins: Math.max(0, Math.floor(Number(win.coins) || 0)),
                auxId: win.auxId || null,
                duplicate: !!win.duplicate
            });
        } else if (loss) {
            settled.push({ ...common, outcome: 'loss', coins: 0, auxId: null, duplicate: false });
        } else if (now - g.at < pendingMs) {
            pending.push(...g.items);
        } else {
            settled.push({ ...common, outcome: 'fled', coins: 0, auxId: null, duplicate: false });
        }
    }
    return { settled, pending };
}
