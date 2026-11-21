// js/core/acquisition.js — de onde cada personagem pode ser obtido.
// Campo opcional na ficha: `obtencao: ['baul', 'evento', 'coliseu', 'historia', 'base']`.
// Fichas antigas (sem o campo) continuam valendo para os métodos que já existiam:
// baú, evento e time inicial. Os métodos NOVOS (chefe da História e campeão do Coliseu)
// só sortam personagens marcados explicitamente, para não mudar o drop atual de ninguém.

export const SOURCES = [
    { key: 'baul',     label: 'Baú' },
    { key: 'evento',   label: 'Evento / emboscada' },
    { key: 'historia', label: 'Chefe da História' },
    { key: 'coliseu',  label: 'Coliseu (campeão)' },
    { key: 'base',     label: 'Time inicial' }
];

const ALL = SOURCES.map(s => s.key);
const LEGACY_DEFAULT = { baul: true, evento: true, base: true, historia: false, coliseu: false };
const has = (k) => ALL.includes(k);

// Normaliza o campo para uma lista de chaves válidas. Aceita array (usado pelo criador)
// e objeto de booleans (compatibility com fichas escritas à mão / ferramentas externas).
export function obtencaoDe(c) {
    const raw = c?.obtencao;
    if (Array.isArray(raw)) return raw.filter(has);
    if (raw && typeof raw === 'object') {
        return ALL.filter(k => raw[k] === true || (raw[k] !== false && LEGACY_DEFAULT[k]));
    }
    return ALL.filter(k => LEGACY_DEFAULT[k]);   // ficha legada: comportamento antigo
}

export const podeObter = (c, origem) => obtencaoDe(c).includes(origem);
export const personagensPor = (list, origem) => (Array.isArray(list) ? list : []).filter(c => podeObter(c, origem));

// Eventos aleatórios da História (emboscada/minichefe) também usam a marcação "evento", mas não
// podem sortear fichas amarradas a um evento sazonal: `eventId` é exclusivo daquele evento.
export const personagensDeEventoGenerico = (list) => personagensPor(list, 'evento').filter(c => !c?.eventId);
