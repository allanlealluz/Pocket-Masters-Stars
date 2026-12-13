// js/img.js — imagem com fallback. Sem imagem, ou imagem que deu erro, vira um boneco em branco (data URI: não faz request).
// Uma imagem que falhou é lembrada na sessão e NUNCA mais é pedida de novo (acabam os 404 repetidos a cada redesenho).
// Basta importar este arquivo: o ouvinte global de "error" troca qualquer <img> quebrada pelo BLANK.

export const BLANK = 'data:image/svg+xml;utf8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="10" fill="#2b2b3a"/>'
    + '<circle cx="32" cy="24" r="10" fill="#4a4a60"/><path d="M12 58c2-14 14-18 20-18s18 4 20 18z" fill="#4a4a60"/></svg>');

const KEY = 'pocketBadImgs';
const bad = new Set();
try { JSON.parse(sessionStorage.getItem(KEY) || '[]').forEach(s => bad.add(s)); } catch {}

export function markBad(src) {
    if (!src || src.startsWith('data:') || bad.has(src)) return;
    bad.add(src);
    try { sessionStorage.setItem(KEY, JSON.stringify([...bad])); } catch {}
}

// Allowlist de URLs de imagem. O catálogo usa `img/...`; skins podem vir do imgbb
// (https) ou de um data URL base64. Tudo o mais (javascript:, data:text/html,
// http:, caracteres que quebram atributo) vira o boneco em branco.
const RELATIVE_IMG = /^\/?img\/[A-Za-z0-9._~!$&()*+,;=:@%/-]+$/;
const HTTPS_IMG = /^https:\/\/[^\s"'<>\\]+$/i;
const DATA_IMG = /^data:image\/(?:png|jpe?g|gif|webp|avif|svg\+xml);base64,[A-Za-z0-9+/=]+$/i;
const UNSAFE_CHARS = /[\u0000-\u001f\u007f"'<>\\]/;

export function safeImageUrl(s) {
    const v = String(s ?? '').trim();
    if (!v || UNSAFE_CHARS.test(v)) return '';
    if (RELATIVE_IMG.test(v) || HTTPS_IMG.test(v) || DATA_IMG.test(v)) return v;
    return '';
}

// Aceita o personagem/NPC (usa sprite ou image) ou direto o caminho.
// O retorno já é seguro para ir em `src`; ainda assim, escape ao montar HTML.
export function imgSrc(x) {
    const s = typeof x === 'string' ? x : (x?.sprite || x?.image);
    const safe = safeImageUrl(s);
    return !safe || bad.has(safe) ? BLANK : safe;
}

if (typeof document !== 'undefined') {
    document.addEventListener('error', (e) => {
        const el = e.target;
        if (!el || el.tagName !== 'IMG') return;
        const orig = el.getAttribute('src') || '';
        if (orig.startsWith('data:')) return;          // o próprio BLANK nunca entra em loop
        markBad(orig);
        el.src = BLANK;
    }, true);                                           // captura: erro de <img> não "borbulha"
}