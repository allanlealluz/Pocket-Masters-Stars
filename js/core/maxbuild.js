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
import { AWAKENINGS, awakePool } from './awaken.js';
import { maxBuildSpent } from './build-allocation.js';
export { maxBuildSpent };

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
