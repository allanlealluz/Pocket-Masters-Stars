// js/core/keybinds.js — mapa de teclas do combate.
// Um módulo sozinho: ler, salvar e resetar. O resto do jogo importa daqui (nunca inventa tecla solta).
//
// Padrão:
//   1 / 2 / 3     -> habilidade 1 / 2 / 3
//   J / K / L     -> aliado da posição 1 / 2 / 3
//   U             -> usar o Artefato
// O jogador pode sobrescrever em localStorage (chave "pocketKeybinds").
export const KEY_ACTIONS = [
    { id: 'skill1', label: 'Habilidade 1', defaultKey: '1' },
    { id: 'skill2', label: 'Habilidade 2', defaultKey: '2' },
    { id: 'skill3', label: 'Habilidade 3', defaultKey: '3' },
    { id: 'char1',  label: 'Aliado 1',     defaultKey: 'j' },
    { id: 'char2',  label: 'Aliado 2',     defaultKey: 'k' },
    { id: 'char3',  label: 'Aliado 3',     defaultKey: 'l' },
    { id: 'aux',    label: 'Artefato',     defaultKey: 'u' }
];
const KEY = 'pocketKeybinds';
export const DEFAULT_KEYBINDS = Object.fromEntries(KEY_ACTIONS.map(a => [a.id, a.defaultKey]));

const lower = (s) => String(s || '').toLowerCase();

// Carrega o mapa atual (padrão ⊕ o que estiver salvo). Sempre volta com TODAS as ações presentes.
export function getKeybinds() {
    const out = { ...DEFAULT_KEYBINDS };
    try {
        const stored = JSON.parse(localStorage.getItem(KEY) || '{}');
        for (const a of KEY_ACTIONS) {
            const v = stored?.[a.id];
            if (typeof v === 'string' && v.trim()) out[a.id] = lower(v.trim());
        }
    } catch { /* projeto corrompido: fica no padrão */ }
    return out;
}

// Salva o mapa informado. Aceita chaves como String ("J") e normaliza para minúscula.
export function setKeybinds(map) {
    const next = {};
    for (const a of KEY_ACTIONS) {
        const v = map?.[a.id];
        if (typeof v === 'string' && v.trim()) next[a.id] = lower(v.trim());
    }
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch {}
    return getKeybinds();
}

export function resetKeybinds() {
    try { localStorage.removeItem(KEY); } catch {}
    return getKeybinds();
}

// Normaliza e devolve o e.key (ou string vazia se inválida/vazia).
export const parseKey = (k) => lower(String(k || '').trim()).slice(0, 12);

// Procura duplicatas num mapa. Devolve a lista de ações que dividem a mesma tecla ([] = sem colisão).
export const colliding = (map) => {
    const seen = new Map();
    for (const a of KEY_ACTIONS) {
        const v = map?.[a.id];
        if (!v) continue;
        if (!seen.has(v)) seen.set(v, []);
        seen.get(v).push(a.id);
    }
    return [...seen.values()].filter(v => v.length > 1).flat();
};

// Devolve a ação (id) atribuída a uma tecla, ou null.
export const actionForKey = (map, key) => {
    const k = parseKey(key);
    for (const a of KEY_ACTIONS) if (map?.[a.id] === k) return a.id;
    return null;
};
