// js/core/maxbuild.js — montagem "Personalizar": todos os atributos distribuídos,
// nível escolhido e despertar aplicado (igual pros dois lados, quem quiser mexer põe o de casa).
//
// config = { level: '1' | 'max', awake: boolean, picks: { [slot]: awakeId } }
//  level '1'   -> tudo no 1 (zero gasto, zero despertares)
//  level 'max' -> nível máximo da raridade; pontos distribuídos pelos atributos que o kit
//                 realmente usa (vida em tanques/cura, esquiva em evasivos, crítico em
//                 multi-golpe/bônus de crítico, ataque em dano), respeitando os tetos.
//  awake       -> aplica despertar por habilidade:
//                 • picks[slot] presente e válido no pool -> usa o escolhido pelo jogador
//                 • caso contrário -> melhor encaixe pelo kit do personagem (tipo + papel + elemento)
//  picks       -> escolhas manuais (do seu time no Personalizar). Sem picks, a montagem é automática.
import { maxLevel, rarityKey, applyProgress } from '../core/progression.js';
import { PER_PT, EVA_CAP, CRIT_CAP } from './balance.js';
import { AWAKENINGS, awakePool } from './awaken.js';

// A distribuição do "Personalizar" não é mais um padrão único para todo mundo
// (o antigo ATQ, VIDA, VIDA, ATQ, ESQ, VIDA, ATQ, CRIT deixava todos iguais).
// Cada personagem tem pesos por atributo derivados do papel, dos atributos-base e das
// habilidades (cura/escudo, esquiva, crítico, escalas por vida/esquiva etc.).
// Os pontos são repartidos na proporção dos pesos, sem desperdiçar em teto.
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

function buildWeights(char) {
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

// Como cada despertar "encaixa" no kit do personagem. Quanto maior, melhor encaixa.
// Ordem de peso usada pela montagem automática (a IA e o seu time no Personalizar).
const AWAKEN_FIT = {
    // UNIVERSAL — Foco e Eficiência são buffs de utilidade; não competem com dano bruto.
    universal_eficiencia: 14, universal_foco: 28, universal_eficiencia_team: 18, universal_ceifador: 20,

    // TRANSFORMAÇÃO
    desperta_vigor: 74, desperta_veia: 70, desperta_cascalho: 64, desperta_sangue: 60,
    desperta_evasivo: 62, desperta_aura: 66, desperta_raiva: 50,

    // ROUBO (steal)
    roubo_estendido: 84, predador: 74, copia_tentadora: 60, steal_razao: 56, casamento_mental: 46,
    steal_abssurdo: 46, steal_desperto: 50,

    // ATAQUE (dmg) — Golpe Pesado e dreno de energia caem; dano percentual com rider fica no meio.
    golpe_pesado: 44, sangria: 72, marca_predador: 72, golpe_toxico: 70, golpe_presas: 70,
    golpe_atonal: 74, golpe_relâmpago: 64, golpe_maindrico: 72, golpe_fiador: 56, golpe_ruptura: 62,
    golpe_execucao: 66, golpe_recuo: 80, golpe_juizo: 74, golpe_bruto: 76,

    // CURA (heal) — Renascimento perde prioridade; cura e proteção sobem.
    mao_abençoada: 94, guarda_sagrada: 86, protetor: 88, cura_perseveranca: 78, espirito_suporte: 72,
    cura_sombra: 62, cura_zelo: 72, cura_guerreiro: 62, cura_dispersao: 58,
    cura_renascimento: 72, cura_dron: 80,

    // BUFF — duração maior e utilidade de equipe valem mais que um golpe extra.
    aura_estendida: 92, aura_sabia: 90, purificacao: 80, ruptura: 76, solidez: 78,
    aura_vital: 52, aura_antidote: 74, muralha_viva: 74, aura_reflete: 68, aura_velo: 72,
    aura_reflexo: 70, aura_guardiao: 74, alento: 66, aura_persa: 60, barreira: 62,
    buff_caixa: 56, buff_drone: 76,

    // DEBUFF — controle e atordoamento lideram.
    maldicao_ruptura: 84, maldicao_profunda: 80, selo_ferro: 84, maldicao_aturdente: 88,
    debilidade: 76, maldicao_anatema: 68, maldicao_ignorancia: 62, maldicao_bloqueio: 82,
    maldicao_hibernacao: 72, maldicao_exilio: 74,
    debuff_controle: 86, debuff_caixa_armadilha: 60,

    // PAPEL — HERÓI (tank)
    heroi_muralha: 86, heroi_protetor: 80, heroi_vingador: 70, heroi_nova: 72, heroi_fantasma: 58,
    heroi_evasivo: 74, heroi_escudo_impacto: 78, heroi_gravame: 74,

    // PAPEL — MÁGICO (debuff/controle)
    magico_mente: 84, magico_alquimia: 78, magico_pressa: 82, magico_congelar: 80, magico_pular: 72,
    magico_impecapa: 76, magico_raio: 74, magico_ampulo: 66, magico_bencao: 74,

    // PAPEL — SELVAGEM (DPS/assassino)
    selvagem_ferocidade: 72, selvagem_mordida: 70, selvagem_fome: 74, selvagem_astuto: 72, selvagem_vigor: 80,
    selvagem_vivo: 74, selvagem_fervura: 76,

    // PAPEL — FOFO (healer/DPS)
    fofo_coracao: 84, fofo_carinho: 78, fofo_regeneracao: 86, fofo_fumaça: 70, fofo_refletia: 68,
    fofo_peqeno: 78, fofo_beijo: 76, fofo_tristeza: 72,

    // PAPEL — LUTADOR (bruiser/tank)
    lutador_punho: 72, lutador_crit: 64, lutador_pressa: 82, lutador_vingador: 66, lutador_muralha: 84,
    lutador_desarme: 86, lutador_respiro: 82,

    // PAPEL — MECÂNICO (versátil)
    mecanico_nanopots: 80, mecanico_overclock: 60, mecanico_escudo: 80, mecanico_pulso: 74,
    mecanico_relê: 80, mecanico_clareza: 62, mecanico_reparo: 82,

    // ELEMENTO — ÁGUA (limpeza: remove debuffs e buffs)
    agua_nevoa: 80, agua_corredeira: 78, agua_tufao: 80, agua_bruto: 78, agua_sublime: 80,
    agua_onda: 76, agua_escudo: 74,

    // ELEMENTO — FOGO (chamas)
    fogo_chamas: 82, fogo_furia: 66, fogo_catastrofe: 68, fogo_depois: 66, fogo_turbulento: 74,
    fogo_fervura: 80, fogo_calor: 68,

    // ELEMENTO — ELÉTRICO (choque)
    eletrico_choque: 86, eletrico_carga: 48, eletrico_colapso: 84, eletrico_limpador: 80,
    eletrico_fade: 72, eletrico_pulso: 76,

    // ELEMENTO — PLANTA (veneno)
    planta_semente: 78, planta_esporas: 76, planta_folhas: 76, planta_ocorrendo: 82, planta_absorto: 76,
    planta_casca: 72,

    // ELEMENTO — VENTO (empurrão/repel)
    vento_rajada: 80, vento_velo: 72, vento_typhoon: 76, vento_alcance: 74, vento_sobrecarga: 56,
    vento_brisa: 72,

    // ELEMENTO — TERRA (atordoamento)
    terra_pedra: 80, terra_fraqueza: 74, terra_impacto: 90, terra_pedregosa: 80, terra_convergente: 86,
    terra_seiva: 82,

    // ELEMENTO — TREVAS (maldição)
    trevas_maldicao: 78, trevas_nevoa: 74, trevas_fractal: 86, trevas_silencioso: 88, trevas_abyssal: 70,
    trevas_imortal: 66, trevas_veu: 70, trevas_sombra: 70,

    // ELEMENTO — LUZ (purificação)
    luz_atena: 88, luz_imagem: 80, luz_final: 46, luz_fidelidade: 84, luz_absoluta: 72, luz_sagrado: 76,
    luz_julgamento: 80, luz_anatema: 78,

    // ELEMENTO — NEUTRO (adaptação/cópia)
    neutro_absorto: 78, neutro_rastro: 72, neutro_fluxo: 72, neutro_pressao: 80, neutro_muralha: 76,
    neutro_eco: 76
}

// Despertar automático que melhor encaixa no kit (o kit já passou pelo pool: tipo + papel + elemento)
export function bestAwake(pool) {
    if (!pool || !pool.length) return null;
    let best = pool[0], bestScore = -1;
    for (const a of pool) {
        const s = a.fit ?? AWAKEN_FIT[a.id] ?? 10;
        if (s > bestScore) { bestScore = s; best = a; }
    }
    return best;
}

export function maxBuild(char, { level = 'max', awake = true, picks } = {}) {
    const c = JSON.parse(JSON.stringify(char));
    if (level === '1' || !level) return applyProgress(c, { lv: 1, spent: {} });
    const lv = maxLevel(rarityKey(c.rarity));
    // pontos: distribuição pelo kit do personagem (não mais um padrão único e equilibrado)
    const entry = { lv, spent: maxBuildSpent(c, Math.max(0, lv - 1)) };
    if (awake) {
        // aplica um despertar por habilidade: o escolhido pelo jogador (picks) ou o que melhor encaixa no kit
        const f = applyProgress(c, entry);
        for (let i = 0; i < f.skills.length; i++) {
            const pool = awakePool(f.skills[i], f);
            if (!pool.length) continue;
            const want = picks ? picks[String(i)] : null;
            const pick = (want ? pool.find(a => a.id === want) : null) ?? bestAwake(pool);
            if (pick) entry.awake = { ...(entry.awake || {}), [String(i)]: pick.id };
        }
        return applyProgress(c, entry);                   // applyAwake roda aqui dentro via entry.awake
    }
    return applyProgress(c, entry);
}

// aplicar a aux carregada no início da luta (tudo no máximo = artefato com 100% de carga)
export function auxFullCharge(aux) {
    if (!aux) return aux;
    const a = { ...aux };
    try { a.charge = 100; } catch {}
    return a;
}
