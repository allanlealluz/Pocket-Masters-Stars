// js/core/availability.js — regras shared de disponibilidade de personagens por modo.
//
// Protetores de Dominação (guarnição) NÃO ocupam o personagem para:
//   - Modo História
//   - Coliseu
//   - Boss Hunt
//   - PvP / PvP Coleção
// Só ficam indisponíveis em invasões (raid/Fortaleza) e expedições/conquistas da Dominação.
// Treinador e guardiões da Fortaleza continuam com as regras próprias (fora daqui).

import { isGarrisoned } from './save.js';

const GARRISON_BLOCKING_MODES = new Set([
    'raid', 'dominacao', 'invasion', 'expedition', 'invasao', 'expedicao',
]);

export function garrisonBlocks(kind) {
    return GARRISON_BLOCKING_MODES.has(String(kind || '').toLowerCase());
}

export function assertGarrisonAvailable(kind, team = []) {
    if (!garrisonBlocks(kind)) return;
    const blocked = (team || []).find(m => isGarrisoned(m?.id));
    if (blocked) {
        throw new Error(`${blocked.name || blocked.id} está defendendo um território na Dominação e não pode participar desta invasão/expedição.`);
    }
}
