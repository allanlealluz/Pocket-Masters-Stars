// js/pages/seletor/mode.js — lê a URL e diz qual é o modo da seleção.
// "Tudo no Máximo" deixou de ser um modo: virou a opção "Personalizar" dentro dos modos normais.

export const GENERIC_KINDS = new Set(['ia', 'pvp', 'batalha']);

const KINDS = new Set(['ia', 'pvp', 'batalha', 'historia', 'coliseu', 'bosshunt', 'pvpcolecao', 'raid', 'dominacao', 'abismo']);

export function readMode() {
    const params = new URLSearchParams(location.search);
    const raw = params.get('modo');
    const legacyMax = raw === 'tudomaximo';      // links antigos continuam válidos
    const kind = legacyMax ? 'ia' : (KINDS.has(raw) ? raw : 'pvp');
    return {
        kind,
        legacyMax,
        boss: kind === 'bosshunt' ? params.get('boss') : null,
        world: kind === 'dominacao' ? params.get('world') : null,
        territory: kind === 'dominacao' ? params.get('territory') : null,
        ambush: kind === 'dominacao' && params.get('ambush') === '1', // emboscada pendente (base já conquistada)
        build: params.get('build'),              // profile | custom (opcional)
        opponent: params.get('op'),              // ia | pvp (opcional)
        generic: GENERIC_KINDS.has(kind)
    };
}

export function applyModeOverrides(mode, cfg) {
    // Fichas personalizadas só existem nos modos genéricos (IA/PvP).
    if (!mode.generic) {
        cfg.build = 'profile';
        cfg.opponent = 'ia';
        return cfg;
    }
    if (mode.legacyMax || mode.build === 'custom') cfg.build = 'custom';
    else if (mode.build === 'profile') cfg.build = 'profile';
    // sem parâmetro: mantém a última escolha da sessão (recarregar a página não perde a configuração)
    if (mode.opponent === 'pvp' || mode.opponent === 'ia') cfg.opponent = mode.opponent;
    else if (mode.kind === 'pvp') cfg.opponent = 'pvp';
    else if (mode.kind === 'ia') cfg.opponent = 'ia';   // entrar por "Contra a IA" começa contra a IA
    // 'batalha' (entrada única do hub): não força oponente, mantém a última escolha da sessão.
    return cfg;
}

export function flagsFor(kind) {
    const owned = kind === 'historia' || kind === 'coliseu' || kind === 'bosshunt' || kind === 'pvpcolecao' || kind === 'raid' || kind === 'dominacao' || kind === 'abismo';
    const generic = GENERIC_KINDS.has(kind);
    return {
        kind,
        owned,
        generic,
        minTeam: (kind === 'coliseu' || kind === 'bosshunt' || kind === 'raid' || kind === 'dominacao' || kind === 'abismo') ? 1 : 3,
        maxTeam: 3,
        opponentSwitch: kind === 'ia' || kind === 'batalha'
    };
}

// pocketMode que o motor da batalha entende.
export function pocketModeFor({ kind, cfg }) {
    if (kind === 'pvp') return 'pvp';
    if (kind === 'historia') return 'ia';
    if (kind === 'ia' || kind === 'batalha') return cfg.opponent === 'pvp' ? 'pvp' : 'ia';
    return kind;
}

// Os parâmetros `build`/`op` são instruções de entrada (o hub manda "comece no padrão").
// Depois de aplicados, saem da URL para recarregar a página não desfazer a escolha do jogador.
export function consumeModeParams() {
    const url = new URL(location.href);
    let changed = false;
    for (const key of ['build', 'op']) {
        if (url.searchParams.has(key)) {
            url.searchParams.delete(key);
            changed = true;
        }
    }
    if (changed) {
        try { history.replaceState(null, '', url.pathname + url.search + url.hash); }
        catch (error) { console.warn('[seletor] não consegui limpar os parâmetros da URL', error); }
    }
}
