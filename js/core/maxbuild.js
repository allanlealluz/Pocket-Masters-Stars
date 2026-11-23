// js/core/maxbuild.js — montagem "Personalizar": todos os atributos distribuídos,
// nível escolhido e despertar aplicado (igual pros dois lados, quem quiser mexer põe o de casa).
//
// config = { level: '1' | 'max', awake: boolean, picks: { [slot]: awakeId } }
//  level '1'   -> tudo no 1 (zero gasto, zero despertares)
//  level 'max' -> nível máximo da raridade; pontos distribuídos pelo padrão despendido
//                 ATQ, VIDA, VIDA, ATQ, ESQ, VIDA, ATQ, CRIT
//  awake       -> aplica despertar por habilidade:
//                 • picks[slot] presente e válido no pool -> usa o escolhido pelo jogador
//                 • caso contrário -> melhor encaixe pelo kit do personagem (tipo + papel + elemento)
//  picks       -> escolhas manuais (do seu time no Personalizar). Sem picks, a montagem é automática.
import { maxLevel, rarityKey, applyProgress, enemySpent } from '../core/progression.js';
import { AWAKENINGS, awakePool } from './awaken.js';

// Como cada despertar "encaixa" no kit do personagem. Quanto maior, melhor encaixa.
// Ordem de peso usada pela montagem automática (a IA e o seu time no Personalizar).
const AWAKEN_FIT = {
    // UNIVERSAL
    universal_eficiencia: 22, universal_foco: 18, universal_eficiencia_team: 16, universal_ceifador: 24,

    // TRANSFORMAÇÃO
    desperta_vigor: 80, desperta_veia: 76, desperta_cascalho: 66, desperta_sangue: 62,
    desperta_evasivo: 58, desperta_aura: 60, desperta_raiva: 52,

    // ROUBO (steal)
    roubo_estendido: 84, predador: 74, copia_tentadora: 60, steal_razao: 56, casamento_mental: 54,
    steal_abssurdo: 46, steal_desperto: 50,

    // ATAQUE (dmg)
    golpe_pesado: 96, sangria: 88, marca_predador: 76, golpe_toxico: 66, golpe_presas: 64,
    golpe_atonal: 60, golpe_relâmpago: 62, golpe_maindrico: 54, golpe_fiador: 58, golpe_ruptura: 28,
    golpe_execucao: 70, golpe_recuo: 56,

    // CURA (heal)
    mao_abençoada: 94, guarda_sagrada: 84, protetor: 82, cura_perseveranca: 72, espirito_suporte: 66,
    cura_sombra: 56, cura_zelo: 52, cura_guerreiro: 48, cura_dispersao: 34,
    cura_renascimento: 82, cura_dron: 74,

    // BUFF
    aura_estendida: 90, aura_sabia: 84, purificacao: 72, ruptura: 64, solidez: 68,
    aura_vital: 64, aura_antidote: 60, muralha_viva: 60, aura_reflete: 56, aura_velo: 52,
    aura_reflexo: 52, aura_guardiao: 50, alento: 46, aura_persa: 44, barreira: 42,
    buff_caixa: 46, buff_drone: 62,

    // DEBUFF
    maldicao_ruptura: 82, maldicao_profunda: 78, selo_ferro: 64, maldicao_aturdente: 68,
    debilidade: 60, maldicao_anatema: 58, maldicao_ignorancia: 50, maldicao_bloqueio: 46,
    maldicao_hibernacao: 40, maldicao_exilio: 72,
    debuff_controle: 60, debuff_caixa_armadilha: 42,

    // PAPEL — HERÓI (tank)
    heroi_muralha: 82, heroi_protetor: 70, heroi_vingador: 78, heroi_nova: 72, heroi_fantasma: 58, heroi_evasivo: 68,

    // PAPEL — MÁGICO (debuff/controle)
    magico_mente: 74, magico_alquimia: 76, magico_pressa: 68, magico_congelar: 62, magico_pular: 70, magico_impecapa: 66,

    // PAPEL — SELVAGEM (DPS/assassino)
    selvagem_ferocidade: 76, selvagem_mordida: 78, selvagem_fome: 64, selvagem_astuto: 60, selvagem_vigor: 72, selvagem_vivo: 70,

    // PAPEL — FOFO (healer/DPS)
    fofo_coracao: 74, fofo_carinho: 72, fofo_regeneracao: 76, fofo_fumaça: 66, fofo_refletia: 58, fofo_peqeno: 70,

    // PAPEL — LUTADOR (bruiser/tank)
    lutador_punho: 76, lutador_crit: 72, lutador_pressa: 66, lutador_vingador: 70, lutador_muralha: 74, lutador_desarme: 62,

    // PAPEL — MECÂNICO (versátil)
    mecanico_nanopots: 72, mecanico_overclock: 66, mecanico_escudo: 74, mecanico_pulso: 70, mecanico_relê: 64, mecanico_clareza: 68,

    // ELEMENTO — ÁGUA (limpeza: remove debuffs e buffs)
    agua_nevoa: 78, agua_corredeira: 74, agua_tufao: 68, agua_bruto: 64, agua_sublime: 72,

    // ELEMENTO — FOGO (chamas)
    fogo_chamas: 80, fogo_furia: 62, fogo_catastrofe: 74, fogo_depois: 58, fogo_turbulento: 66,

    // ELEMENTO — ELÉTRICO (choque)
    eletrico_choque: 78, eletrico_carga: 60, eletrico_colapso: 72, eletrico_limpador: 66, eletrico_fade: 70,

    // ELEMENTO — PLANTA (veneno)
    planta_semente: 74, planta_esporas: 66, planta_folhas: 70, planta_ocorrendo: 62, planta_absorto: 72,

    // ELEMENTO — VENTO (empurrão/repel)
    vento_rajada: 76, vento_velo: 70, vento_typhoon: 68, vento_alcance: 60, vento_sobrecarga: 64,

    // ELEMENTO — TERRA (atordoamento)
    terra_pedra: 72, terra_fraqueza: 64, terra_impacto: 78, terra_pedregosa: 70, terra_convergente: 68,

    // ELEMENTO — TREVAS (maldição)
    trevas_maldicao: 74, trevas_nevoa: 70, trevas_fractal: 66, trevas_silencioso: 72, trevas_abyssal: 68,

    // ELEMENTO — LUZ (purificação)
    luz_atena: 84, luz_imagem: 72, luz_final: 78, luz_fidelidade: 76, luz_absoluta: 74,

    // ELEMENTO — NEUTRO (adaptação/cópia)
    neutro_absorto: 70, neutro_rastro: 66, neutro_fluxo: 76, neutro_pressao: 68, neutro_muralha: 72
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
    // pontos: gasta com o mesmo padrão que a IA usa (achando-se equilibrada)
    const entry = { lv, spent: enemySpent(Math.max(0, lv - 1)) };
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
