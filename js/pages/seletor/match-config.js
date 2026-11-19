// js/pages/seletor/match-config.js
// Configuração de ficha da partida: "Meu perfil" ou "Personalizar" (o antigo modo Tudo no Máximo).
//
// A fonte da verdade é `pocketMatchConfig`. Também espelhamos as chaves antigas
// (`pocketMaxConfig`, `pocketMaxOpponent`, `pocketCustomBuild`) porque o game.js
// ainda as lê para saber se deve usar as fichas já transformadas na seleção.

const KEY = 'pocketMatchConfig';

export const MATCH_DEFAULTS = {
    build: 'profile',   // 'profile' | 'custom'
    level: 'max',       // '1' | 'max'
    awake: true,
    artifact: true,
    opponent: 'ia'      // 'ia' | 'pvp'
};

const readJSON = (key) => {
    try { return JSON.parse(sessionStorage.getItem(key) || '{}') || {}; } catch { return {}; }
};

export function readMatchConfig() {
    const saved = readJSON(KEY);
    const legacy = readJSON('pocketMaxConfig');
    const cfg = {
        build: saved.build || (sessionStorage.getItem('pocketCustomBuild') === '1' ? 'custom' : MATCH_DEFAULTS.build),
        level: saved.level || legacy.level || MATCH_DEFAULTS.level,
        awake: saved.awake !== undefined ? saved.awake !== false : legacy.awake !== false,
        artifact: saved.artifact !== undefined ? saved.artifact !== false : legacy.artifact !== false,
        opponent: saved.opponent || sessionStorage.getItem('pocketMaxOpponent') || MATCH_DEFAULTS.opponent
    };
    if (cfg.build !== 'custom') cfg.build = 'profile';
    if (cfg.level !== '1') cfg.level = 'max';
    if (cfg.opponent !== 'pvp') cfg.opponent = 'ia';
    return cfg;
}

export function writeMatchConfig(cfg) {
    sessionStorage.setItem(KEY, JSON.stringify(cfg));
    // Espelho para o motor da batalha continuar funcionando sem mudanças de contrato.
    sessionStorage.setItem('pocketMaxConfig', JSON.stringify({
        level: cfg.level, awake: cfg.awake, artifact: cfg.artifact
    }));
    sessionStorage.setItem('pocketMaxOpponent', cfg.opponent);
    sessionStorage.setItem('pocketCustomBuild', cfg.build === 'custom' ? '1' : '0');
}

export const isCustomBuild = (cfg) => cfg.build === 'custom';
