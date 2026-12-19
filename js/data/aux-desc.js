// Descrições dos artefatos aplicadas na carga.
// O catálogo agora é a fonte da verdade (descrições gravadas no Firestore/JSON junto com os efeitos),
// então este mapa fica vazio de propósito: só use quando o texto do banco estiver claramente errado
// e não valer a pena ressincronizar o catálogo inteiro.
export const AUX_DESC = {};

export function applyAuxDesc(aux) {
  if (!aux || !aux.id) return aux;
  const desc = AUX_DESC[aux.id];
  return desc ? { ...aux, desc } : aux;
}
