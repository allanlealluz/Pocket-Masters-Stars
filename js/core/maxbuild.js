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
    // ATAQUE (dmg)
    golpe_pesado: 96, sangria: 88, marca_predador: 74, golpe_toxico: 66, golpe_presas: 58,
    golpe_atonal: 56, golpe_relâmpago: 62, golpe_maindrico: 52, golpe_fiador: 30, golpe_ruptura: 24,
    // CURA (heal)
    mao_abençoada: 94, guarda_sagrada: 86, protetor: 84, espirito_suporte: 66, cura_perseveranca: 64,
    cura_guerreiro: 46, cura_zelo: 38, cura_sombra: 30, cura_dispersao: 20,
    // BUFF
    aura_estendida: 90, aura_sabia: 84, purificacao: 70, solidez: 68, aura_vital: 64,
    muralha_viva: 58, aura_antidote: 60, aura_velo: 54, aura_reflexo: 50, aura_guardiao: 48,
    aura_reflete: 52, aura_persa: 46, alento: 42, ruptura: 30,
    // DEBUFF
    maldicao_ruptura: 82, maldicao_profunda: 78, maldicao_aturdente: 66, selo_ferro: 66, debilidade: 60,
    maldicao_ignorancia: 48, maldicao_bloqueio: 42, maldicao_anatema: 34, maldicao_hibernacao: 26, maldicao_exilio: 24,
    // ROUBO (steal)
    roubo_estendido: 85, copia_tentadora: 52, casamento_mental: 66, steal_razao: 58, steal_desperto: 44,
    steal_abssurdo: 38, predador: 26,
    // TRANSFORMAÇÃO
    desperta_vigor: 80, desperta_veia: 74, desperta_cascalho: 66, desperta_aura: 58, desperta_sangue: 52,
    // PAPEL — HERÓI
    heroi_protetor: 82, heroi_muralha: 74, heroi_nova: 62, heroi_evasivo: 48, heroi_vingador: 44, heroi_fantasma: 36,
    // PAPEL — MÁGICO
    magico_mente: 80, magico_impecapa: 66, magico_pulso: 58, magico_congelar: 54, magico_alquimia: 50, magico_pressa: 42,
    // PAPEL — SELVAGEM
    selvagem_ferocidade: 78, selvagem_mordida: 72, selvagem_fome: 46, selvagem_astuto: 40, selvagem_vivo: 34, selvagem_vigor: 30,
    // PAPEL — FOFO
    fofo_refletia: 70, fofo_coracao: 60, fofo_carinho: 54, fofo_regeneracao: 40, fofo_fumaça: 36, fofo_peqeno: 28,
    // PAPEL — LUTADOR
    lutador_punho: 74, lutador_crit: 66, lutador_vingador: 52, lutador_muralha: 46, lutador_desarme: 32, lutador_pressa: 28,
    // PAPEL — MECÂNICO
    mecanico_escudo: 72, mecanico_pulso: 64, mecanico_overclock: 62, mecanico_nanopots: 54, mecanico_clareza: 44, mecanico_relê: 30,
    // ELEMENTO — ÁGUA
    agua_nevoa: 70, agua_corredeira: 58, agua_tufao: 50, agua_bruto: 44, agua_sublime: 38,
    // ELEMENTO — FOGO
    fogo_chamas: 76, fogo_catastrofe: 70, fogo_furia: 56, fogo_depois: 52, fogo_turbulento: 40,
    // ELEMENTO — ELÉTRICO
    eletrico_choque: 74, eletrico_limpador: 66, eletrico_carga: 58, eletrico_fade: 44, eletrico_colapso: 30,
    // ELEMENTO — PLANTA
    planta_esporas: 62, planta_semente: 54, planta_absorto: 48, planta_ocorrendo: 42, planta_folhas: 34,
    // ELEMENTO — VENTO
    vento_typhoon: 68, vento_alcance: 56, vento_rajada: 48, vento_velo: 46, vento_sobrecarga: 40,
    // ELEMENTO — TERRA
    terra_pedra: 74, terra_impacto: 60, terra_fraqueza: 56, terra_pedregosa: 50, terra_convergente: 34,
    // ELEMENTO — TREVAS
    trevas_maldicao: 66, trevas_nevoa: 60, trevas_silencioso: 48, trevas_fractal: 42, trevas_abyssal: 34,
    // ELEMENTO — LUZ
    luz_atena: 64, luz_imagem: 58, luz_fidelidade: 52, luz_absoluta: 38, luz_final: 32,
    // ELEMENTO — NEUTRO
    neutro_rastro: 60, neutro_fluxo: 56, neutro_muralha: 48, neutro_pressao: 42, neutro_absorto: 36,
    // UNIVERSAL
    universal_eficiencia: 12
};

// Despertar automático que melhor encaixa no kit (o kit já passou pelo pool: tipo + papel + elemento)
export function bestAwake(pool) {
    if (!pool || !pool.length) return null;
    let best = pool[0], bestScore = -1;
    for (const a of pool) {
        const s = AWAKEN_FIT[a.id] ?? 10;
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
