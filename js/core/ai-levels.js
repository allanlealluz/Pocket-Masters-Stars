// js/ai-levels.js — níveis de dificuldade da IA (única fonte).
// A IA lê estes números em vez de ter valores soltos no código.
//
//  reaction     [min, max] ms entre uma decisão e outra (menor = mais rápida)
//  smart        chance de, a cada decisão, PENSAR (avaliar todas as skills); senão joga uma skill aleatória
//  noise        "erro" na avaliação (0 = sempre a melhor jogada, 1 = quase um sorteio)
//  types        0-1: o quanto leva em conta vantagem de tipo (quem entra em campo, quando trocar)
//  combo        0-1: o quanto planeja combos (debuff/buff só vale se der tempo de aproveitar com dano)
//  finish       0-1: o quanto percebe quando dá para derrubar o inimigo agora
//  interrupt    0-1: o quanto reage a uma skill roxa do inimigo carregando (acerta para interromper)
//  defend       0-1: o quanto acerta o momento de escudo/guarda/esquiva (quando o inimigo vai atacar)
//  healBelow    cura quando a vida do lutador fica abaixo desta fração
//  switchBelow  considera trocar de lutador abaixo desta fração de vida
//  switchChance chance de realmente trocar quando está abaixo do limite
//  auxChance    chance de usar o auxiliar assim que ele fica pronto
//  boxChance    chance de pegar caixa/bateria que apareceu para ela
//  rarities     raridades permitidas no time da IA (null = qualquer uma)
//

export const AI_LEVELS = {
    1: { name: 'Fácil',   icon: '🟢', reaction: [1500, 2600], smart: 0.20, noise: 0.90, types: 0.0, combo: 0.0, finish: 0.2, interrupt: 0.0,  defend: 0.2,  healBelow: 0.30, switchBelow: 0.15, switchChance: 0.30, auxChance: 0.40, boxChance: 0.35, rarities: ['normal', 'comum'] },
    2: { name: 'Normal',  icon: '🟡', reaction: [1000, 1800], smart: 0.65, noise: 0.45, types: 0.5, combo: 0.4, finish: 0.6, interrupt: 0.4,  defend: 0.5,  healBelow: 0.40, switchBelow: 0.25, switchChance: 0.45, auxChance: 0.60, boxChance: 0.55, rarities: ['normal', 'comum', 'rare'] },
    3: { name: 'Difícil', icon: '🟠', reaction: [600, 1200],  smart: 0.85, noise: 0.30, types: 0.8, combo: 0.70, finish: 0.9, interrupt: 0.70, defend: 0.70, healBelow: 0.50, switchBelow: 0.30, switchChance: 0.60, auxChance: 0.80, boxChance: 0.70, rarities: ['normal', 'comum', 'rare', 'epic'] },
    4: { name: 'Mestre',  icon: '🔴', reaction: [300, 700],   smart: 1.00, noise: 0.05, types: 1.0, combo: 1.0, finish: 1.0, interrupt: 1.0,  defend: 1.0,  healBelow: 0.55, switchBelow: 0.35, switchChance: 0.80, auxChance: 1.00, boxChance: 0.95, rarities: null }
};

export const DEFAULT_AI_LEVEL = 2;

export const clampLevel = (n) => (AI_LEVELS[Number(n)] ? Number(n) : DEFAULT_AI_LEVEL);

// Chefões (Boss Hunt e chefes da Crônica) usam a mesma escala, mas com um perfil mais calmo:
// reagem mais devagar, pensam menos e erram um pouco mais. Não mexe na IA dos combates normais.
export function bossAiLevel(level) {
    const base = AI_LEVELS[clampLevel(level)];
    return {
        ...base,
        name: `${base.name} (Chefe)`,
        reaction: [Math.round(base.reaction[0] * 1.8), Math.round(base.reaction[1] * 1.8)],
        smart: Math.min(base.smart, 0.75),
        noise: Math.max(base.noise + 0.08, 0.32),
        combo: Math.min(base.combo, 0.7),
        finish: Math.min(base.finish, 0.7),
        interrupt: Math.min(base.interrupt, 0.55),
        defend: Math.min(base.defend, 0.55),
        healBelow: Math.max(0.25, base.healBelow - 0.1),
        switchChance: Math.min(base.switchChance, 0.5)
    };
}

// Nível escolhido para a partida atual (o seletor grava em sessionStorage)
export function getAILevelId() {
    return clampLevel(sessionStorage.getItem('pocketAILevel'));
}
export const getAILevel = () => AI_LEVELS[getAILevelId()];

// true se a raridade pode entrar no time da IA neste nível
export function rarityAllowed(level, rarity) {
    if (!level.rarities) return true;
    return level.rarities.includes(String(rarity || 'normal').toLowerCase());
}