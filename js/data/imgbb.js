// js/data/imgbb.js — envio de imagens para o imgbb (https://api.imgbb.com/).
// O imgbb é gratuito e aceita hotlink público; o Firestore/ficha guarda só o link resultante.
//
// Ativar (uma vez):
//   1) Crie uma conta grátis em https://imgbb.com/
//   2) Acesse https://api.imgbb.com/ e faça login
//   3) Copie a sua API key e cole em IMGBB_KEY abaixo
//
export const IMGBB_KEY = 'REDACTED_IMGBB_KEY';   // cole a sua chave do imgbb aqui
export const IMGBB_LIMIT = 32 * 1024 * 1024;   // limite da conta grátis do imgbb (só de segurança; projetos costumam usar MB)

const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) =>
    setTimeout(() => rej(new Error('timeout: o imgbb não respondeu em 15s. Verifique a internet e a sua chave.')), ms))]);

export async function uploadToImgbb(file) {
    if (!IMGBB_KEY) throw new Error('IMGBB_KEY vazia: pegue uma chave grátis em https://api.imgbb.com/ e cole em js/data/imgbb.js');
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
        body: new URLSearchParams({ key: IMGBB_KEY, image: base64 })
    }), 15000);
    const j = await res.json().catch(() => ({}));
    if (!res.ok || !j?.success) {
        const msg = j?.error?.message || j?.error || (j?.success === false ? 'resposta inválida' : `HTTP ${res.status}`);
        throw new Error(String(msg));
    }
    return j.data.url || j.data.display_url;
}
