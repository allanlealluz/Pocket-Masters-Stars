// js/modes/abismo.js — regras do Modo Abismo. Funções puras: sem DOM, sem storage, sem rede.
// Sequência infinita de ondas com desgaste persistente: 1-4 normais, 5 elite, 6-9 normais,
// 10 chefe (que SUBSTITUI o elite) + tesouro. O ciclo recomeça em 11, 21, 31...
import { applyProgress, enemySpent, maxLevel, rarityKey } from '../core/progression.js';
import { easeFighter } from '../core/balance.js';

// ----- ritmo -----
export const CYCLE_LEN = 10;            // a cada 10 ondas: chefe + tesouro
export const ELITE_EVERY = 5;           // a cada 5 ondas: inimigo mais forte (menos no 10)
export const TREASURE_EVERY = CYCLE_LEN;

// ----- dificuldade -----
// O Abismo tem nível PRÓPRIO. Ele não olha o nível do seu time: a onda 1 é nível base 1 e a
// dificuldade sobe com o nível da onda (nível dos inimigos, raridade, atributos e IA).
export const RAMP = {
    baseLevel: 1,
    levelEvery: 2,          // +1 nível de inimigo a cada 2 ondas, desde a primeira
    levelCap: 30,
    statPerLevel: 0.012,    // +1,2% de vida/ataque POR ONDA (a dificuldade muda toda fase)
    statPerBand: 0.05,
    statCap: 2.2,
    critEvaShare: 0.5,
    critEvaMax: 60
};

// Raridade também é do Abismo, não do seu time. O teto de nível de cada raridade vem de progression.js.
export const RARITY_STEPS = [
    { from: 1, key: 'normal' },
    { from: 5, key: 'rare' },
    { from: 10, key: 'epic' },
    { from: 18, key: 'legendary' }
];

// Aquecimento do começo da run: o desgaste é persistente, então as primeiras ondas entram leves.
export const WARMUP = {
    levels: 3,
    aiLevel: 1,             // IA Fácil só nos dois primeiros
    aiEasyUntil: 2
};

export const rarityForWave = (level) => {
    const n = Math.max(1, Math.floor(Number(level)) || 1);
    let key = RARITY_STEPS[0].key;
    for (const step of RARITY_STEPS) if (n >= step.from) key = step.key;
    return key;
};

const ORDER = ['normal', 'rare', 'epic', 'legendary'];
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const aliveOf = (f) => (f && typeof f === 'object' && 'alive' in f ? !!f.alive : true);

export function waveKind(level) {
    const n = Math.max(1, Math.floor(Number(level)) || 1);
    if (n % TREASURE_EVERY === 0) return 'boss';   // o chefe substitui o elite no múltiplo de 10
    if (n % ELITE_EVERY === 0) return 'elite';
    return 'normal';
}

export function difficulty(level) {
    const n = Math.max(1, Math.floor(Number(level)) || 1);
    const band = Math.floor((n - 1) / CYCLE_LEN);
    const warming = n <= WARMUP.levels;
    // Nível base 1, +1 a cada 2 ondas. Nunca olha o nível do time do jogador.
    const baseLevel = clamp(RAMP.baseLevel + Math.floor((n - 1) / RAMP.levelEvery), 1, RAMP.levelCap);
    const mult = Math.min(RAMP.statCap, 1 + (n - 1) * RAMP.statPerLevel + band * RAMP.statPerBand);
    const kind = waveKind(n);
    const aiLevel = clamp(
        (warming && n <= WARMUP.aiEasyUntil ? WARMUP.aiLevel : 2)
            + Math.floor((n - 1) / 15) + (kind === 'normal' ? 0 : 1),
        1, 4
    );
    // Quantos adversários chamar no aquecimento: 1 na onda 1, 2 na onda 2, time inteiro depois.
    const warmupCount = warming ? Math.min(3, n) : null;
    const rarity = rarityForWave(n);
    return { level: n, band, baseLevel, mult, aiLevel, kind, warmupCount, rarity, rarityIndex: Math.max(0, ORDER.indexOf(rarity)) };
}

// Mesma ideia da rampa do Coliseu: vida/ataque crescem cheio; crítico/esquiva, pela metade e com teto.
export function rampFighter(c, mult) {
    if (!(mult > 1)) return c;
    const hp = Math.max(1, Math.round((c.maxHp ?? c.hp) * mult));
    const soft = 1 + (mult - 1) * RAMP.critEvaShare;
    const lift = (v) => Math.min(Math.round(v * soft), Math.max(v, RAMP.critEvaMax));
    return { ...c, hp, maxHp: hp, atk: Math.max(1, Math.round(c.atk * mult)), crit: lift(c.crit), eva: lift(c.eva) };
}

export const avgLevel = (team) => Math.max(1, Math.round(team.reduce((a, c) => a + (c.level || 1), 0) / Math.max(1, team.length)));

// Número de lutadores que ainda podem lutar. Quem caiu não conta como "time cheio" no saque:
// a recompensa por onda é por adversário enfrentado, não pelo tamanho original da equipe.
export const aliveTeamSize = (team = []) => Math.max(1, (team || []).filter(aliveOf).length);

// Um adversário por lutador seu QUE AINDA ESTÁ VIVO — mas com nível/raridade do Abismo, não do time.
// O aliado caído fica fora da próxima onda e também não "chama" um inimigo extra: o desgaste já é
// castigo suficiente. Elite leva +1 adversário.
export function buildOpponents({ pool, team, rng, level, D = null, avoidIds = [] }) {
    const d = D || difficulty(level);
    const alive = team.filter(aliveOf);
    const size = Math.max(1, alive.length);
    // Elite continua chamando +1; no aquecimento o n?mero de advers?rios cresce 1 -> 2 -> time inteiro.
    const count = d.kind === 'elite' ? size + 1 : Math.max(1, Math.min(size, d.warmupCount ?? size));
    const mine = new Set(alive.map(c => c.id)), used = new Set();
    const avoid = new Set((avoidIds || []).filter(Boolean));

    return Array.from({ length: count }, (_, i) => {
        // Raridade e n?vel v?m da onda, nunca do time que o jogador trouxe.
        const bump = d.band > 0 && rng.chance(Math.min(0.5, d.band * 0.1)) ? 1 : 0;
        const want = Math.min(ORDER.length - 1, d.rarityIndex + bump);
        const byDistance = [...ORDER].sort((x, y) => Math.abs(ORDER.indexOf(x) - want) - Math.abs(ORDER.indexOf(y) - want));

        const pickFrom = (list) => {
            if (!list.length) return null;
            // Prefere n?o repetir a onda anterior quando h? variedade.
            const fresh = list.filter(p => !avoid.has(p.id));
            return rng.pick(fresh.length ? fresh : list);
        };

        let cands = [];
        // Tenta primeiro raridades bem pr?ximas (dist?ncia 0..1), depois amplia.
        for (const maxDist of [0, 1, 2, 99]) {
            const allowed = new Set(byDistance.filter(r => Math.abs(ORDER.indexOf(r) - want) <= maxDist));
            cands = pool.filter(p => !p.champion && !used.has(p.id) && !mine.has(p.id) && allowed.has(rarityKey(p.rarity)));
            if (cands.length) break;
        }
        if (!cands.length) cands = pool.filter(p => !p.champion && !used.has(p.id) && !mine.has(p.id));
        if (!cands.length) cands = pool.filter(p => p && !used.has(p.id));
        const pick = pickFrom(cands);
        used.add(pick?.id);

        let lv = clamp(d.baseLevel + rng.pick([-1, 0, 0, 1]) + (d.kind === 'elite' && i === count - 1 ? 1 : 0), 1, maxLevel(rarityKey(pick?.rarity)));
        const f = applyProgress(pick, { lv, spent: enemySpent(lv - 1) });
        let out = rampFighter(pick.npc ? easeFighter(f, 'npc') : f, d.mult);
        if (d.kind === 'elite') {
            const hp = Math.round(out.maxHp * 1.25);
            out = { ...out, hp, maxHp: hp, atk: Math.max(1, Math.round(out.atk * 1.12)) };
        }
        return out;
    });
}

// ----- chefes -----
// Nível 10 = primeiro chefe do Boss Hunt; 20 = um chefe da História; 30 = próximo do Boss Hunt...
export function pickBoss(level, pool = [], rng = null) {
    const n = Math.max(1, Math.floor(Number(level)) || 1);
    const cycle = Math.floor(n / CYCLE_LEN) - 1;
    const hunt = pool.filter(b => b?.source !== 'historia');
    const story = pool.filter(b => b?.source === 'historia');
    const useStory = cycle % 2 === 1;
    const list = useStory && story.length ? story : (hunt.length ? hunt : (story.length ? story : pool));
    if (!list.length) return null;
    const slot = Math.floor(Math.max(0, cycle) / 2) % list.length;
    // rng é opcional: o rodízio é determinístico; a semente só embaralha quando o chamador quer.
    return rng && rng.chance(0.25) ? list[(slot + 1) % list.length] : list[slot];
}

// ----- recompensa -----
// Moedas, XP (por personagem) e poeira são acumulados na run e pagos uma única vez no saque.
// A poeira vem dos marcos: elite (a cada 5 ondas) e chefe (a cada 10).
export const REWARD = {
    base: 30, perLevel: 7, perBand: 20,
    eliteMult: 2.5, bossMult: 6,
    xpBase: 18, xpPerLevel: 5, xpPerBand: 10,
    xpEliteMult: 2, xpBossMult: 4,
    dustElite: 1, dustBoss: 2,
    size: { 1: 1.2, 2: 1.1, 3: 1 }
};

export function coinsForWave({ level, kind = 'normal', teamSize = 3, boosts = [] }) {
    const n = Math.max(1, Math.floor(Number(level)) || 1);
    const band = Math.floor((n - 1) / CYCLE_LEN);
    const mult = (kind === 'boss' ? REWARD.bossMult : kind === 'elite' ? REWARD.eliteMult : 1)
        * (REWARD.size[teamSize] ?? 1);
    const treasureCoins = boostCounts(boosts).tesouro || 0;
    return Math.max(1, Math.round((REWARD.base + REWARD.perLevel * n + REWARD.perBand * band) * mult * (1 + 0.2 * treasureCoins)));
}

// XP de CADA personagem do time por concluir a onda (mesma curva das moedas, com multiplicadores
// próprios mais contidos). O total acumulado é pago no saque via addXp.
export function xpForWave({ level, kind = 'normal', teamSize = 3 }) {
    const n = Math.max(1, Math.floor(Number(level)) || 1);
    const band = Math.floor((n - 1) / CYCLE_LEN);
    const mult = (kind === 'boss' ? REWARD.xpBossMult : kind === 'elite' ? REWARD.xpEliteMult : 1)
        * (REWARD.size[teamSize] ?? 1);
    return Math.max(1, Math.round((REWARD.xpBase + REWARD.xpPerLevel * n + REWARD.xpPerBand * band) * mult));
}

// Poeira estelar guardada pela onda: 0 em ondas normais, 1 na elite (5) e 2 no chefe (10).
export function dustForWave({ kind = 'normal' }) {
    if (kind === 'boss') return REWARD.dustBoss;
    if (kind === 'elite') return REWARD.dustElite;
    return 0;
}

// ----- tesouros -----
// Descritores simples. Bônus PASSIVOS são aplicados ao montar cada onda; os IMEDIATOS agem no
// instante da escolha (só o tesouro pode curar ou tirar alguém do estado de caído).
export const BOOSTS = {
    vitalidade: { id: 'vitalidade', icon: '❤️', name: 'Vitalidade', desc: '+15% de vida máxima, com cura da mesma quantia.', max: 4, kind: 'passive' },
    furia: { id: 'furia', icon: '⚔️', name: 'Fúria', desc: '+12% de ataque para todo o time.', max: 4, kind: 'passive' },
    precisao: { id: 'precisao', icon: '🎯', name: 'Precisão', desc: '+8 pontos de crítico.', max: 4, kind: 'passive' },
    agilidade: { id: 'agilidade', icon: '💨', name: 'Agilidade', desc: '+8 pontos de esquiva.', max: 4, kind: 'passive' },
    energia: { id: 'energia', icon: '⚡', name: 'Surto', desc: '+25 de energia no começo de cada onda.', max: 3, kind: 'passive' },
    recarga: { id: 'recarga', icon: '⏱️', name: 'Recarga', desc: '−10% no tempo de recarga das habilidades.', max: 3, kind: 'passive' },
    tesouro: { id: 'tesouro', icon: '🪙', name: 'Cofre', desc: '+20% de moedas ao sacar a run.', max: 3, kind: 'passive' },
    remediar: { id: 'remediar', icon: '✨', name: 'Remédio', desc: 'Cura 35% da vida máxima de quem está vivo.', max: 0, kind: 'immediate' },
    ressurreicao: { id: 'ressurreicao', icon: '🕊️', name: 'Renascimento', desc: 'Levanta um aliado caído com 50% de vida.', max: 2, kind: 'immediate', needsFallen: true }
};

export function boostCounts(boosts = []) {
    const c = {};
    for (const id of boosts) if (BOOSTS[id]) c[id] = (c[id] || 0) + 1;
    return c;
}

export function treasureOptions(boosts = [], team = [], rng = null) {
    const counts = boostCounts(boosts);
    const hasFallen = team.some(f => f && typeof f === 'object' && 'alive' in f ? !f.alive : (f?.hp ?? 1) <= 0);
    const eligible = Object.values(BOOSTS).filter(b => {
        if (b.needsFallen && !hasFallen) return false;
        return !b.max || (counts[b.id] || 0) < b.max;
    });
    // Remédio é ilimitado: sempre fecha a lista de 3, mesmo depois de todos os tetos.
    if (!eligible.some(b => b.id === 'remediar')) eligible.push(BOOSTS.remediar);
    const pool = [...eligible];
    for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor((rng ? rng.next() : Math.random()) * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool.slice(0, 3).map(b => ({ id: b.id, icon: b.icon, name: b.name, desc: b.desc, kind: b.kind }));
}

// Aplica só a DIFERENÇA de stacks desde a última vez: o mesmo lutador sobrevive a várias ondas,
// então reaplicar todos os stacks em cada onda faria o poder crescer sem controle.
export function applyPassiveBoosts(team = [], boosts = []) {
    const counts = boostCounts(boosts);
    for (const f of team) {
        const g = f?.fighter || f;
        if (!g || typeof g !== 'object') continue;
        const applied = (g._abismoApplied ||= {});
        const delta = (id) => Math.max(0, (counts[id] || 0) - (applied[id] || 0));

        const hp = delta('vitalidade');
        if (hp) {
            const maxHp = Math.max(1, g.maxHp ?? g.hp ?? 1);
            const inc = Math.max(1, Math.round(maxHp * 0.15 * hp));
            g.maxHp = maxHp + inc;
            if (g.hp > 0) g.hp = Math.min(g.maxHp, g.hp + inc);
        }
        const atk = delta('furia');
        if (atk) g.atk = Math.max(1, Math.round((g.atk ?? 10) * Math.pow(1.12, atk)));
        const crit = delta('precisao');
        if (crit) g.crit = (g.crit || 0) + 8 * crit;
        const eva = delta('agilidade');
        if (eva) g.eva = (g.eva || 0) + 8 * eva;
        const cd = delta('recarga');
        if (cd && Array.isArray(g.skills)) {
            for (const s of g.skills) s.cooldown = Math.max(0, Math.round((Number(s.cooldown) || 0) * Math.pow(0.9, cd) * 10) / 10);
        }
        for (const id of ['vitalidade', 'furia', 'precisao', 'agilidade', 'recarga']) applied[id] = counts[id] || 0;
        g._abismoApplied = applied;
    }
    return team;
}

// Aplica o tesouro ESCOLHIDO no mesmo instante da escolha, para o jogador ver o número mudar.
// Os passivos já marcam `_abismoApplied`, então a próxima onda não reaplica (sem duplo stack).
const PASSIVE_STAT = {
    vitalidade: { key: 'maxHp', label: 'Vida máxima' },
    furia: { key: 'atk', label: 'Ataque' },
    precisao: { key: 'crit', label: 'Crítico' },
    agilidade: { key: 'eva', label: 'Esquiva' },
    recarga: { key: 'cooldown', label: 'Recarga das habilidades' }
};

// `boosts` são os stacks JÁ escolhidos (antes deste). Passar a lista completa é essencial:
// applyPassiveBoosts.zera o contador de quem não aparece nela, então usar só [id] faria a
// próxima onda reaplicar todos os tesouros antigos.
export function applyTreasureBoost(team = [], id, boosts = []) {
    const boost = BOOSTS[id];
    if (!boost) return null;
    if (boost.kind !== 'passive') return applyImmediateBoost(team, id);

    // Energia e Cofre não alteram atributo do lutador: entram na montagem/saque da próxima onda.
    const spec = PASSIVE_STAT[id];
    const read = (f) => {
        const g = f?.fighter || f;
        return spec?.key === 'cooldown'
            ? Math.round((g?.skills?.[0]?.cooldown ?? 0) * 10) / 10
            : Math.round(g?.[spec?.key] ?? 0);
    };
    const nameOf = (f) => (f?.fighter || f)?.name || 'Lutador';
    const before = team.filter(Boolean).map(f => ({ name: nameOf(f), value: read(f) }));
    applyPassiveBoosts(team, [...boosts, id]);
    const after = team.filter(Boolean).map(f => ({ name: nameOf(f), value: read(f) }));
    if (!spec) return { id, kind: 'passive', applied: false, before, after };
    return { id, kind: 'passive', applied: true, stat: spec.key, label: spec.label, before, after };
}

export function applyImmediateBoost(team = [], id) {
    if (id === 'remediar') {
        let healed = 0;
        for (const f of team) {
            const g = f?.fighter || f;
            if (!g || typeof g !== 'object' || (g.hp ?? 1) <= 0) continue;
            const before = g.hp;
            g.hp = Math.min(g.maxHp ?? g.hp, g.hp + Math.max(1, Math.round((g.maxHp ?? g.hp) * 0.35)));
            healed += g.hp - before;
        }
        return { id, healed };
    }
    if (id === 'ressurreicao') {
        const fallen = team.map(f => f?.fighter || f).find(f => f && typeof f === 'object' && (f.hp ?? 1) <= 0);
        if (!fallen) return { id, revived: null };
        fallen.maxHp = fallen.maxHp ?? fallen.hp ?? 1;
        fallen.hp = Math.max(1, Math.round(fallen.maxHp * 0.5));
        fallen.toxic = null;
        fallen.form = null;
        return { id, revived: fallen };
    }
    return { id };
}

export const startingEnergy = (boosts = []) => 25 * (boostCounts(boosts).energia || 0);
