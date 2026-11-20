// js/pages/seletor/state.js — estado compartilhado entre os módulos da seleção.
// Nada aqui toca no DOM: só guarda catálogo, time e configuração da partida.

export const state = {
    flags: {
        kind: 'pvp',        // batalha | ia | pvp | historia | coliseu | bosshunt | pvpcolecao | raid
        owned: false,       // mostra só o que o jogador tem (modos com conta)
        generic: false,     // modos com painel de ajustes (batalha/ia/pvp)
        minTeam: 3,
        maxTeam: 3,
        opponentSwitch: false
    },
    cfg: null,              // config da partida (match-config.js)
    story: null,
    raidTarget: null,
    dominationTarget: null,
    catalogChars: [],       // catálogo cru (banco/JSON)
    allCharacters: [],      // catálogo já no escopo do modo (perfil/custom)
    allAux: [],
    team: [],
    aux: null,
    sources: {}
};

export const findChar = (id) => state.allCharacters.find(c => c.id === id) || null;

export const selectedIds = () => state.team.map(c => c.id);

// Mantém o time atual quando as fichas são recalculadas (ex.: trocar nível/desperto).
export function remapTeamByIds(ids = selectedIds()) {
    state.team = ids.map(id => findChar(id)).filter(Boolean);
    return state.team;
}
