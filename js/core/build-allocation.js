// js/core/build-allocation.js — distribuição de pontos por arquétipo do personagem.
// Usada tanto pela montagem "Personalizar" (maxbuild.js) quanto pelos inimigos montados
// pelo Modo História e pela Dominação (progression.js / boss-hunt.js).
// Fica num módulo próprio para não criar import circular entre progression.js e maxbuild.js.
import { PER_PT, EVA_CAP, CRIT_CAP } from './balance.js';

// A distribuição não é um padrão único para todo mundo: cada personagem tem pesos por
// atributo derivados do papel, dos atributos-base e das habilidades (cura/escudo, esquiva,
// crítico, escalas por vida/esquiva etc.). Os pontos são repartidos na proporção dos pesos,
// sem desperdiçar no teto.
const BUILD_STATS = ['vida', 'atq', 'esq', 'crit'];
const FOLD = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

const ROLE_WEIGHTS = {
    heroi:    { vida: 30, atq: 6,  esq: 0, crit: 0 },
    lutador:  { vida: 18, atq: 16, esq: 0, crit: 2 },
    selvagem: { vida: -6, atq: 24, esq: 8, crit: 12 },
    magico:   { vida: 0,  atq: 22, esq: 0, crit: 4 },
    fofo:     { vida: 16, atq: 10, esq: 0, crit: 0 },
    mecanico: { vida: 8,  atq: 16, esq: 0, crit: 2 }
};
const ROLE_KEYS = new Set(Object.keys(ROLE_WEIGHTS));

const addRoleWeights = (w, role, mult = 1) => {
    const r = ROLE_WEIGHTS[FOLD(role)];
    if (!r) return;
    for (const s of BUILD_STATS) w[s] += r[s] * mult;
};

const addBuffWeights = (w, stat, value) => {
    const v = Number(value) || 0;
    if (v <= 0) return;
    const amt = Math.min(30, v);
    if (stat === 'atk') w.atq += 5 + amt * 0.5;
    else if (stat === 'eva') w.esq += 10 + amt * 0.6;
    else if (stat === 'crit') w.crit += 10 + amt * 0.6;
};

export function buildWeights(char) {
    const c = char || {};
    const w = { vida: 24, atq: 28, esq: 0, crit: 0 };
    const hp = Number(c.maxHp ?? c.hp) || 0;
    const eva = Number(c.eva) || 0;
    const crit = Number(c.crit) || 0;
    const atk = Number(c.atk) || 0;

    addRoleWeights(w, c.role);
    // Alguns personagens antigos guardam um segundo papel em `types` (ex.: Herói + Lutador).
    for (const t of Array.isArray(c.types) ? c.types : []) {
        if (FOLD(t) !== FOLD(c.role) && ROLE_KEYS.has(FOLD(t))) addRoleWeights(w, t, 0.5);
    }

    if (hp >= 45) w.vida += (hp - 40) * 1.2;
    else if (hp <= 20) w.vida *= 0.55;
    if (atk >= 13) w.atq += (atk - 12) * 2.5;
    if (eva > 12) w.esq += (eva - 12) * 2;
    else if (eva <= 0) w.esq *= 0.2;
    if (crit > 6) w.crit += (crit - 6) * 3;
    else if (crit <= 0) w.crit *= 0.1;
    else if (crit <= 2) w.crit *= 0.35;

    for (const s of Array.isArray(c.skills) ? c.skills : []) {
        if (!s) continue;
        const mult = Number(s.mult) || 0;
        if (mult > 0) {
            w.atq += 4 + Math.min(2, mult) * 8;
            if (mult >= 1) w.atq += 4;
            const hits = Number(s.hits) || 1;
            if (hits > 1) w.crit += Math.min(12, (hits - 1) * 2.5);
            if (Number(s.critBonus) > 0) w.crit += Number(s.critBonus) * 0.9;
            if (Number(s.critMult) > 1) w.crit += 10;
        }
        if (Number(s.hpScale) > 0) { w.vida += 18 + Number(s.hpScale) * 100; w.atq += 4; }
        if (Number(s.evaScale) > 0) { w.esq += 22 + Number(s.evaScale) * 100; w.atq += 3; }

        let healed = false, tanked = false;
        for (const e of Array.isArray(s.effects) ? s.effects : []) {
            if (!e) continue;
            const type = e.type;
            if (/^(heal|heal_max|heal_target_max|heal_scaled|heal_team)$/.test(String(type))) {
                if (!healed) { w.vida += /heal_(max|target_max|scaled)/.test(String(type)) ? 10 : 5; healed = true; }
            } else if (type === 'regen') w.vida += 8;
            else if (['shield', 'guard', 'bulwark', 'protector', 'protector_inverse', 'counter',
                'revive', 'immortal', 'crit_resist', 'intangible'].includes(type)) {
                if (!tanked) { w.vida += 8; tanked = true; }
            } else if (type === 'lifesteal' || type === 'drain') {
                w.atq += 4; w.vida += 4;
            }
            if (type === 'atk_boost') addBuffWeights(w, 'atk', e.value);
            else if (type === 'eva_boost') addBuffWeights(w, 'eva', e.value);
            else if (type === 'crit_boost') addBuffWeights(w, 'crit', e.value);
            else if ((type === 'stat' || type === 'stat_pct') && e.target !== 'enemy' && Number(e.value) > 0) {
                addBuffWeights(w, e.stat, e.value);
            } else if (type === 'status_set') {
                const st = FOLD(e.status);
                if (/counter|bulwark|guard|shield|protect/.test(st)) w.vida += 8;
                else if (/crit/.test(st)) w.crit += 8;
                else if (/eva|dodge/.test(st)) w.esq += 10;
                else if (/haste|rage|fury|atk/.test(st)) w.atq += 5;
            }
        }
    }
    for (const m of Array.isArray(c.mechanics) ? c.mechanics : []) {
        if (!m) continue;
        if (Number(m.eva) > 0 || Number(m.evaBonus) > 0 || FOLD(m.type) === 'mirage') w.esq += 16;
        if (Number(m.critBonus) > 0) w.crit += 10;
    }
    for (const s of BUILD_STATS) if (w[s] < 0) w[s] = 0;
    return w;
}

const CAP_FIELD = { esq: 'eva', crit: 'crit' };
const CAP_VALUE = { esq: EVA_CAP, crit: CRIT_CAP };

// Quantos pontos ainda rendem algo antes de bater no teto (esquiva/crítico).
function usefulPointsUntilCap(char, stat) {
    const cap = CAP_VALUE[stat];
    if (!cap) return Infinity;
    const base = Number(char?.[CAP_FIELD[stat]]) || 0;
    if (base >= cap) return 0;
    return Math.ceil((cap - base) / PER_PT[stat]);
}

// Distribui `pts` pontos na proporção dos pesos do personagem (método D'Hondt),
// pulando atributos no teto/zerados. O resto sempre vai para vida/ataque.
export function maxBuildSpent(char, pts) {
    const c = char || {};
    const total = Math.max(0, Math.floor(Number(pts) || 0));
    const w = buildWeights(c);
    const cap = {
        vida: Infinity,
        atq: Infinity,
        esq: usefulPointsUntilCap(c, 'esq'),
        crit: usefulPointsUntilCap(c, 'crit')
    };
    for (const s of ['esq', 'crit']) if (cap[s] <= 0) w[s] = 0;

    const spent = { vida: 0, atq: 0, esq: 0, crit: 0 };
    for (let n = 0; n < total; n++) {
        let best = null;
        for (const s of BUILD_STATS) {
            if (w[s] <= 0 || spent[s] >= cap[s]) continue;
            const priority = w[s] / (spent[s] + 1);
            if (!best || priority > best.priority) best = { stat: s, priority };
        }
        if (!best) break;
        spent[best.stat]++;
    }
    return spent;
}
