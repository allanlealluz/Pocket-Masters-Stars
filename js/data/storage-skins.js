// js/data/storage-skins.js — envio das imagens de skin para o Storage (pasta skins/).
// O criador de skins usa isso para não precisar publicar arquivos no projeto.
import { ref, uploadBytes, getDownloadURL } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-storage.js';
import { storage } from './firebase.js';

// Enviamos cada skin para skins/<id>.<ext> (sobrescreve se existir). Devolve a URL pública.
export async function uploadSkinImage(file, id) {
    if (!file) throw new Error('Escolha o arquivo da imagem.');
    if (file.size > 1024 * 1024) throw new Error(`A imagem tem ${(file.size / 1024).toFixed(0)} KB. O limite é 1024 KB.`);
    if (!/^image\//.test(file.type || '')) throw new Error('O arquivo precisa ser uma imagem (png, jpg, webp…).');
    if (!id) throw new Error('Informe o id da skin antes de escolher a imagem.');
    const safeId = String(id).toLowerCase().replace(/[^a-z0-9_-]/g, '_');
    const ext = (file.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
    const r = ref(storage, `skins/${safeId}.${ext}`);
    await uploadBytes(r, file);
    return getDownloadURL(r);
}
