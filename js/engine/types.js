export const TYPE_ADVANTAGE = {
    heroi: ['selvagem', 'magico'], magico: ['selvagem', 'fofo'], selvagem: ['fofo', 'lutador'],
    fofo: ['mecanico', 'lutador'], lutador: ['heroi', 'mecanico'], mecanico: ['magico', 'heroi'],
    fogo: ['planta', 'vento'], agua: ['fogo', 'terra'], planta: ['agua', 'eletrico'],
    eletrico: ['agua', 'vento'], vento: ['terra', 'planta'], terra: ['fogo', 'eletrico'],
    trevas: ['luz'], luz: ['neutro'], neutro: ['trevas']
};

export const typesOf = (f) => [f.role, ...(f.types || [])];

export function typeMult(atkTypes, defTypes) {
    let adv = 0, dis = 0;
    for (const a of atkTypes) for (const d of defTypes) {
        const al = String(a).toLowerCase().trim(), dl = String(d).toLowerCase().trim();
        if (TYPE_ADVANTAGE[al]?.includes(dl)) adv++;
        if (TYPE_ADVANTAGE[dl]?.includes(al)) dis++;
    }
    return Math.max(0, 1 + adv * 0.5 - dis * 0.25);
}
