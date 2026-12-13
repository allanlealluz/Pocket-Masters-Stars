// js/data/imgbb.js — envio de imagens para o imgbb (https://api.imgbb.com/).
// O imgbb é gratuito e aceita hotlink público; o Firestore/ficha guarda só o link resultante.
//
// A chave é resolvida em runtime, nesta ordem:
//   1) window.POCKET_IMGBB_KEY  (definida antes de carregar este módulo)
//   2) localStorage['pocketImgbKey']  (ex.: localStorage.setItem('pocketImgbKey', 'SUA_CHAVE'))
//   3) js/data/imgbb-config.js        (arquivo de deploy; use quando a hospedagem não tem secrets)
//   4) js/data/imgbb-config.local.js  (gitignored; só local)
//
// Sem chave, o envio automático falha com uma mensagem clara — o modo "link direto"
// continua funcionando normalmente.
//
// IMPORTANTE: uma chave usada no navegador é PÚBLICA por natureza (qualquer pessoa
// pode vê-la no Network/DevTools). Não existe segredo em site estático. Se a chave
// vazar/abusar, revogue e gere outra. Para esconder de verdade, seria preciso um
// proxy/server-side (Cloudflare Worker/Function) com a chave guardada no servidor.

export const IMGBB_LIMIT = 32 * 1024 * 1024;   // limite da conta grátis do imgbb (só de segurança; projetos costumam usar MB)

export let IMGBB_KEY = '';

async function resolveKey() {
    if (IMGBB_KEY) return IMGBB_KEY;
    if (typeof window !== 'undefined' && typeof window.POCKET_IMGBB_KEY === 'string') {
        IMGBB_KEY = window.POCKET_IMGBB_KEY.trim();
    }
    if (!IMGBB_KEY) {
        try { IMGBB_KEY = String(localStorage.getItem('pocketImgbKey') || '').trim(); } catch { /* modo privado */ }
    }
    if (!IMGBB_KEY) {
        try {
            const cfg = await import('./imgbb-config.js');
            IMGBB_KEY = String(cfg?.IMGBB_KEY || '').trim();
        } catch { /* arquivo de deploy opcional */ }
    }
    if (!IMGBB_KEY) {
        try {
            const local = await import('./imgbb-config.local.js');
            IMGBB_KEY = String(local?.IMGBB_KEY || '').trim();
        } catch { /* arquivo local opcional */ }
    }
    return IMGBB_KEY;
}

// O upload pode demorar (imagem grande + internet lenta). O limite cresce com o
// tamanho do arquivo: o imgbb recebia a imagem, mas o cliente desistia antes da
// resposta e mostrava timeout. Ainda existe um teto para não travar para sempre.
export function uploadTimeoutFor(bytes = 0) {
    const extra = Math.ceil((Number(bytes) || 0) / 1024) * 120;   // +120ms por KB enviado
    return Math.min(180000, 30000 + extra);
}

const withTimeout = (p, ms) => {
    let timer;
    const timeout = new Promise((_, rej) => {
        timer = setTimeout(() => rej(new Error(`timeout: o imgbb não respondeu em ${Math.round(ms / 1000)}s. A imagem pode ter sido enviada mesmo assim; verifique a conta do imgbb antes de tentar de novo.`)), ms);
    });
    return Promise.race([p, timeout]).finally(() => clearTimeout(timer));
};

export async function uploadToImgbb(file) {
    const key = await resolveKey();
    if (!key) throw new Error('Chave do imgbb não configurada. Configure window.POCKET_IMGBB_KEY, localStorage.pocketImgbKey ou js/data/imgbb-config.js. Veja js/data/imgbb-config.example.js.');
    if (!/^image\//.test(file.type || '')) throw new Error('O arquivo precisa ser uma imagem.');
    if (file.size > IMGBB_LIMIT) throw new Error('O arquivo tem mais de 32 MB — use uma imagem menor.');
    const dataUrl = await new Promise((res, rej) => {
        const r = new FileReader();
        r.onload = () => res(r.result);
        r.onerror = () => rej(new Error('Não consegui ler a imagem.'));
        r.readAsDataURL(file);
    });
    const base64 = String(dataUrl).split(',')[1] || '';
    const res = await withTimeout(fetch('https://api.imgbb.com/1/upload', {
        method: 'POST',
        body: new URLSearchParams({ key, image: base64 })
    }), uploadTimeoutFor(file.size));
    const j = await res.json().catch(() => ({}));
    if (!res.ok || !j?.success) {
        const msg = j?.error?.message || j?.error || (j?.success === false ? 'resposta inválida' : `HTTP ${res.status}`);
        throw new Error(String(msg));
    }
    return j.data.url || j.data.display_url;
}
