// js/progression.js — regras de evolução do Modo História. Funções puras: sem DOM e sem localStorage.
// Todo o balanceamento (XP, moedas, força dos inimigos) está nas constantes abaixo.
import { RULES, PER_PT, EVA_CAP, CRIT_CAP, easeFighter, isBossFighter } from './balance.js';
import { WORLDS, STAGES_PER_WORLD } from '../data/story-data.js';
import { applyAwake } from './awaken.js';
import { applyTranscendence } from './transcendence.js';
import { maxBuildSpent } from './build-allocation.js';

// ----- raridade -----
// O catálogo mistura "comum"/"normal" e "raro"/"rare"; aqui tudo vira normal | rare | epic | legendary
export function rarityKey(r) {
    const v = String(r || 'normal').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (v === 'comum') return 'normal';
    if (v === 'raro') return 'rare';
    if (v === 'epico') return 'epic';
    if (v === 'lendario') return 'legendary';
    return v;
}
export const isCommon = (c) => rarityKey(c.rarity) === 'normal';
export const RARITY_LABEL = { normal: 'Comum', rare: 'Raro', epic: 'Épico', legendary: 'Lendário' };

const MAX_LV = Object.fromEntries(Object.values(RULES).map(r => [r.db, r.maxLv]));
export const maxLevel = (rk) => MAX_LV[rk] || 20;

// Nível "efetivo" na escala do comum (teto 20). Cada raridade tem um teto próprio:
// comum 20, raro 15, épico 10, lendário 5. Um lendário nível 5 já está no MÁXIMO —
// não pode ser tratado como "nível baixo" só porque 5 < 10.
// O progresso dentro da raridade (0..1) é convertido para a escala comum.
// Aceita { level|lv, rarity } ou (level, rarity).
export function effectiveLevel(entry, rarity) {
    const obj = (entry && typeof entry === 'object') ? entry : { lv: entry, rarity };
    const rk = rarityKey(obj.rarity ?? rarity);
    const lv = Math.max(1, Number(obj.level ?? obj.lv ?? 1) || 1);
    const max = Math.max(1, maxLevel(rk));
    const commonMax = maxLevel('normal');
    if (max >= commonMax) return Math.min(commonMax, lv);
    const progress = max <= 1 ? 1 : Math.min(1, Math.max(0, (lv - 1) / (max - 1)));
    return Math.max(1, Math.round(1 + progress * (commonMax - 1)));
}

// Média de níveis efetivos de um time (arredondada, mínimo 1).
export const effectiveAvgLevel = (team) => Math.max(1, Math.round(
    (team || []).reduce((a, c) => a + effectiveLevel(c), 0) / Math.max(1, (team || []).length)
));

// Inverso de effectiveLevel: dado o nível EFETIVO na escala do comum, devolve o nível real
// dentro da raridade. Comum (teto 20) é identidade — a rampa da fase continua inteira.
// Nas outras raridades a mesma fração de progresso volta ao teto da raridade e pode passá-lo
// quando o efetivo passa de 20 (Capítulo 2): no fim do capítulo um inimigo "nível 40" vira
// raro 30, épico 19 e lendário ~9 — proporcional, nunca 40 cravado para todo mundo.
export function levelForEffective(eff, rk) {
    const commonMax = maxLevel('normal');
    const max = Math.max(1, maxLevel(rarityKey(rk)));
    const e = Math.max(1, Number(eff) || 1);
    if (max >= commonMax) return Math.max(1, Math.round(e));
    const progress = (e - 1) / (commonMax - 1);
    return Math.max(1, Math.round(1 + progress * (max - 1)));
}

// ----- atributos e pontos -----
export const STATS = ['vida', 'atq', 'esq', 'crit'];
export const STAT_INFO = {
    vida: { label: 'Vida',    icon: '❤️' },
    atq:  { label: 'Ataque',  icon: '⚔️' },
    esq:  { label: 'Esquiva', icon: '💨' },
    crit: { label: 'Crítico', icon: '💥' }
};

// Cada nível acima do 1 dá 1 ponto (mesma regra do criador de fichas)
export const spentTotal = (e) => STATS.reduce((a, k) => a + (e?.spent?.[k] || 0), 0);
export const freePoints = (e) => Math.max(0, (e?.lv || 1) - 1 - spentTotal(e));

// Atributo final = atributo do catálogo + pontos gastos x valor por ponto (balance.js).
// Partimos do catálogo (e não da fórmula) porque alguns personagens têm atributos "fora da regra".
// entry pode trazer `awake` (despertar do Treinador): nesse caso as habilidades ganham o efeito extra.
export function applyProgress(char, entry) {
    const c = JSON.parse(JSON.stringify(char));
    const sp = entry?.spent || {};
    const hp = (c.maxHp ?? c.hp) + (sp.vida || 0) * PER_PT.vida;
    const eva = c.eva + (sp.esq || 0) * PER_PT.esq;
    const crit = c.crit + (sp.crit || 0) * PER_PT.crit;
    const fighter = {
        ...c,
        level: entry?.lv || 1,
        hp, maxHp: hp,
        atk: c.atk + (sp.atq || 0) * PER_PT.atq,
        // o teto de crítico/esquiva só limita o que veio dos pontos; quem já nasce acima dele não é reduzido
        crit: sp.crit ? Math.min(crit, Math.max(CRIT_CAP, c.crit)) : c.crit,
        eva: sp.esq ? Math.min(eva, Math.max(EVA_CAP, c.eva)) : c.eva
    };
    // Guarda os atributos CRUS e os pontos já aplicados. A transformação total (front/escolha) copia
    // lutadores que já vieram progressados do catálogo; sem isto ela somava os pontos outra vez.
    fighter._progressBase = {
        lv: entry?.lv || 1,
        spent: { ...sp },
        base: { maxHp: c.maxHp ?? c.hp, atk: c.atk, crit: c.crit, eva: c.eva }
    };
    // Habilidades PADRÃO da ficha (antes de Despertar/Transcendência): a invocação completa
    // clona só estas, nunca os efeitos ganhos por Despertar ou Transcendência.
    fighter._baseSkills = JSON.parse(JSON.stringify(c.skills || []));
    // Despertar do Treinador: aplica nas habilidades ANTES da Transcendência, para o
    // pool ser o mesmo que o jogador viu ao escolher o despertar.
    // Aplica despertar salvo. (UI de catálogo não puxa profile por padrão; ver ui-info.withAwakenings)
    if (entry?.awake && Object.keys(entry.awake).length) applyAwake(entry, fighter);
    // O perfil é ressincronizado do localStorage a cada leitura: comparar identidade não funciona.
    // Marcamos as entradas de p.chars como "suas" no prepareProfile (save.js).
    if (fighter && char?.id && entry?._owned && !entry?.noTranscendence) applyTranscendence(fighter, char.id);
    return fighter;
}

// Atributos com teto (em %): esquiva e crítico param em 75. O jogador não consegue passar disso.
export const STAT_CAP = { esq: EVA_CAP, crit: CRIT_CAP };
const STAT_FIELD = { esq: 'eva', crit: 'crit' };

// true se o atributo já está no teto (mais pontos nele não rendem nada). Vida e ataque nunca têm teto.
export function atCap(char, entry, stat) {
    const cap = STAT_CAP[stat];
    if (!cap || !char) return false;
    return applyProgress(char, entry)[STAT_FIELD[stat]] >= cap;
}

// ----- XP -----
export const XP_BASE = 40;     // XP para sair do nível 1
export const XP_STEP = 20;     // cada nível seguinte pede isto a mais
export const xpToNext = (lv) => XP_BASE + XP_STEP * (lv - 1);

// ----- recompensas por vitória -----
export const REPLAY_FACTOR = 0.3;   // fase já vencida paga 30%
export const BOSS_COINS_MULT = 3;
export const BOSS_XP_MULT = 2;

// g = número global da fase: 1..120 no Capítulo 1, 121..240 no Capítulo 2.
// Quanto mais longe, mais paga e mais forte é o inimigo.
export function globalStage(worldId, n, chapter = 1) {
    const i = WORLDS.findIndex(w => w.id === worldId);
    const offset = chapter === 2 ? WORLDS.length * STAGES_PER_WORLD : 0;
    return Math.max(0, i) * STAGES_PER_WORLD + n + offset;
}
const scale = (v, replay) => Math.max(1, Math.round(v * (replay ? REPLAY_FACTOR : 1)));
export const coinsFor = (g, boss, replay) => scale((10 + 2 * g) * (boss ? BOSS_COINS_MULT : 1), replay);
export const xpFor    = (g, boss, replay) => scale((12 + g) * (boss ? BOSS_XP_MULT : 1), replay);

// ----- inimigos ganham pontos extras conforme a fase -----
export const ENEMY_PTS_PER_STAGE = 0.15;   // fase 120 = 18 pontos
export const ENEMY_BOSS_BONUS = 3;
export const enemyPoints = (g, boss) => Math.floor(g * ENEMY_PTS_PER_STAGE) + (boss ? ENEMY_BOSS_BONUS : 0);

const SPEND_PATTERN = ['atq', 'vida', 'vida', 'atq', 'esq', 'vida', 'atq', 'crit'];
export function enemySpent(pts) {
    const s = { vida: 0, atq: 0, esq: 0, crit: 0 };
    for (let i = 0; i < pts; i++) s[SPEND_PATTERN[i % SPEND_PATTERN.length]]++;
    return s;
}

// extra: { [idDoInimigo]: pontosExtras } — usado pelos minichefes (events.js) para reforçar o personagem da frente.
// bonusPts: pontos extras somados à fase (a Dominação usa para acompanhar o nível do time do jogador).
// bossFirst: minichefe (evento/chefe de fase sem flag de boss no cartão) — escalado e marcado como chefe
// sem receber o bônus de pontos de chefe.
export function buildEnemyTeam(catalog, ids, g, boss, extra = {}, bonusPts = 0, bossFirst = false) {
    const base = enemyPoints(g, boss) + Math.max(0, Math.floor(Number(bonusPts) || 0));
    return ids.map((id, i) => {
        const c = catalog.find(x => x.id === id);
        if (!c) throw new Error(`Modo História: o personagem "${id}" não existe no catálogo.`);
        const pts = base + (extra[id] || 0);
        // Os pontos da fase são um nível EFETIVO na escala do comum (lendário 5 ≡ comum 20).
        // Antes todo inimigo recebia o número cru: um lendário chegava ao "nível 40", muito
        // acima do próprio teto. Convertendo de volta, cada raridade fica no nível proporcional.
        const lv = levelForEffective(pts + 1, rarityKey(c.rarity));
        // Inimigos da História/Dominação seguem o arquétipo de cada personagem
        // (tanque em vida, evasivo em esquiva, crítico em crítico, dano em ataque).
        const f = applyProgress(c, { lv, spent: maxBuildSpent(c, lv - 1) });
        const isBoss = ((boss || bossFirst) && i === 0) || isBossFighter(c);
        return easeFighter(f, isBoss ? 'boss' : 'npc');
    });
}