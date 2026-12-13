// js/data/imgbb.js — envio de imagens para o imgbb (https://api.imgbb.com/).
// O imgbb é gratuito e aceita hotlink público; o Firestore/ficha guarda só o link resultante.
//
// A chave NÃO fica no repositório. Ela é resolvida em runtime, nesta ordem:
//   1) window.POCKET_IMGBB_KEY  (definida antes de carregar este módulo)
//   2) localStorage['pocketImgbKey']  (ex.: localStorage.setItem('pocketImgbKey', 'SUA_CHAVE'))
//   3) js/data/imgbb-config.local.js  (arquivo gitignored; veja imgbb-config.example.js)
//
// Sem chave, o envio automático falha com uma mensagem clara — o modo "link direto"
// continua funcionando normalmente.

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
            const local = await import('./imgbb-config.local.js');
            IMGBB_KEY = String(local?.IMGBB_KEY || '').trim();
        } catch { /* arquivo local opcional */ }
    }
    return IMGBB_KEY;
}

const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) =>
    setTimeout(() => rej(new Error('timeout: o imgbb não respondeu em 15s. Verifique a internet e a sua chave.')), ms))]);

export async function uploadToImgbb(file) {
    const key = await resolveKey();
    if (!key) throw new Error('Chave do imgbb não configurada. Veja js/data/imgbb-config.example.js (o repositório não guarda a chave).');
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
    }), 15000);
    const j = await res.json().catch(() => ({}));
    if (!res.ok || !j?.success) {
        const msg = j?.error?.message || j?.error || (j?.success === false ? 'resposta inválida' : `HTTP ${res.status}`);
        throw new Error(String(msg));
    }
    return j.data.url || j.data.display_url;
}
