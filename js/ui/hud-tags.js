// js/ui/hud-tags.js — selos de papel/elemento do HUD (lógica pura, sem DOM).
// Catálogos remotos podem devolver fichas sem `role`/`types`. Isso não pode derrubar a luta:
// um metadado faltando simplesmente não vira selo; os demais continuam aparecendo igual.
export function hudTags(fighter) {
    const values = [fighter?.role];
    const types = fighter?.types;
    if (Array.isArray(types)) values.push(...types);
    else if (types != null) values.push(types);          // catálogo com types em texto: um selo, não um por letra

    return values
        .map(v => (typeof v === 'string' ? v : String(v ?? '')).trim())
        .filter(Boolean)
        .map(t => `<span class="tag">${t.toUpperCase()}</span>`)
        .join('');
}
