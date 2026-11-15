// js/pages/criador-skin.js — script da página pages/criador-skin.html.
// Cadastra skins na coleção "skins" do Firestore. O jogador compra com poeira estelar na página Skins.
import { topbar, esc } from '../ui/meta-ui.js';
import { getCharacters } from '../data/catalog.js';
import { requireLogin } from '../data/cloud.js';

// =====================================================================
// Chave da API do imgbb (https://api.imgbb.com/) — grátis, sem cartão.
// 1) Crie uma conta grátis em https://imgbb.com/
// 2) Acesse https://api.imgbb.com/ e faça login
// 3) Copie a sua API key e cole AQUI dentro das aspas:
// =====================================================================
const IMGBB_KEY = 'REDACTED_IMGBB_KEY';                 // ← cole a sua chave aqui
const IMGBB_LIMIT = 32 * 1024 * 1024; // imgbb aceita arquivos grandes; limite só de segurança

const $ = (id) => document.getElementById(id);

async function withTimeout(p, ms) {
    const tm = new Promise((_, rej) => setTimeout(() =>
        rej(new Error('timeout: o imgbb não respondeu em 15s. Verifique a internet e a chave.')), ms));
    return Promise.race([p, tm]);
}

// Upload para o imgbb via API; devolve a URL pública direta da imagem
async function uploadToImgbb(file) {
    if (!IMGBB_KEY) throw new Error('IMGBB_KEY vazia: pegue uma chave grátis em https://api.imgbb.com/ e cole no topo de js/pages/criador-skin.js');
    const dataUrl = await new Promise((res, rej) => {
        const r = new FileReader();
        r.onload = () => res(r.result);
        r.onerror = rej;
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

await requireLogin();   // o Firestore só aceita escrita de contas logadas
$('top').innerHTML = topbar('criador-skin');

// ---------- id automático pelo nome ----------
const slug = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
let idManual = false;
$('nome').addEventListener('input', () => { if (!idManual) $('id').value = slug($('nome').value); });
$('id').addEventListener('input', () => { idManual = $('id').value.trim().length > 0; });

// ---------- personagens ----------
getCharacters().then(r => {
    const catalog = r?.list || [];
    $('charId').innerHTML = '<option value="">— escolha o personagem —</option>'
        + catalog.map(c => `<option value="${esc(c.id)}">${esc(c.name)} (${esc(c.id)})</option>`).join('');
}).catch(err => {
    console.error('[criador-skin] catálogo', err);
    $('charId').innerHTML = '<option value="">— não consegui carregar o catálogo —</option>';
});

// ---------- imagem: enviar arquivo para o imgbb ou caminho no projeto ----------
const preview = $('preview');
const setPreview = (src) => { preview.src = src; preview.style.display = src ? 'block' : 'none'; };
const pathMode = () => document.querySelector('input[name="imgmode"]:checked')?.value === 'path';
const usePath = pathMode;
const looksLikeImage = (s) => /\.(png|jpe?g|webp|gif|avif|svg)$/i.test(s || '') || (s || '').startsWith('data:') || (s || '').startsWith('blob:') || /^https?:\/\//.test(s || '');

const syncImageUi = () => {
    const p = pathMode();
    $('imagePath').hidden = !p;
    $('imageFile').hidden = p;
    const src = p ? $('imagePath').value.trim() : (window._imgUrl || window._objectUrl || '');
    setPreview(looksLikeImage(src) ? src : '');
};
document.querySelectorAll('input[name="imgmode"]').forEach(r => r.addEventListener('change', syncImageUi));
$('imagePath').addEventListener('input', syncImageUi);
$('imagePath').addEventListener('blur', () => {
    const v = $('imagePath').value.trim();
    if (v && !/^img\/|^https?:|^data:|^blob:/.test(v)) $('imagePath').value = v.startsWith('/') ? v.slice(1) : v;
});

// envio imediato para o imgbb quando escolher o arquivo (a URL pública vai para o Firestore)
$('imageFile').addEventListener('change', async (ev) => {
    const f = ev.target.files?.[0];
    window._imgUrl = ''; window._objectUrl = '';
    if (!f) { syncImageUi(); return; }
    if (f.size > IMGBB_LIMIT) { alert('Essa imagem tem mais de 32 MB. Use uma menor.'); ev.target.value = ''; syncImageUi(); return; }
    if (!/^image\//.test(f.type || '')) { alert('O arquivo precisa ser uma imagem.'); ev.target.value = ''; syncImageUi(); return; }
    window._objectUrl = URL.createObjectURL(f);
    setPreview(window._objectUrl);
    const st = $('status');
    st.textContent = 'Enviando imagem para o imgbb…'; st.className = '';
    try {
        const url = await uploadToImgbb(f);
        window._imgUrl = url;
        setPreview(url);
        st.textContent = '✅ Imagem salva no imgbb.'; st.className = 'ok';
    } catch (err) {
        console.error('[criador-skin] upload', err);
        window._imgUrl = '';
        st.textContent = '❌ Não consegui enviar a imagem para o imgbb: ' + (err.message || err); st.className = 'bad';
    }
    syncImageUi();
});

// ---------- montar / validar ----------
const imageValue = () => (usePath() ? $('imagePath').value.trim() : (window._imgUrl || ''));
const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== ''));

function montar() {
    const s = {
        id: $('id').value.trim(),
        name: $('nome').value.trim(),
        charId: $('charId').value,
        price: Math.max(0, Math.floor(Number($('price').value) || 0)),
        image: imageValue() || undefined
    };
    const d = $('desc').value.trim();
    if (d) s.desc = d;
    return clean(s);
}

function validar(s) {
    const e = [], w = [];
    if (!s.name) e.push('Falta o nome da skin.');
    if (!s.id) e.push('Falta o id.');
    else if (!/^[a-z0-9_]+$/.test(s.id)) e.push('O id só pode ter letras minúsculas, números e _.');
    if (!s.charId) e.push('Escolha o personagem dono da skin.');
    if (!Number.isInteger(s.price) || s.price < 0) e.push('O preço precisa ser um número inteiro ≥ 0.');
    else if (s.price === 0) w.push('Preço 0: qualquer jogador libera a skin na hora.');
    const img = s.image || '';
    if (!img) e.push(usePath() ? 'Informe o caminho da imagem (ex.: img/skins/nome.png).' : 'Envie o arquivo da imagem — ele vai para o imgbb.');
    else if (!usePath() && !/^https?:\/\/(i\.ibb\.co|ibb\.co|[^/]*freeimage\.)/.test(img)) w.push('A imagem não parece vir do imgbb/freeimage; confira se o envio terminou.');
    else if (!img.startsWith('data:') && !/^(img\/|https?:\/\/|blob:)/.test(img)) w.push('O caminho não começa com "img/" nem http(s):// — confira se está no projeto.');
    return { e, w };
}

function mostrar(s, v) {
    $('out').textContent = s ? JSON.stringify(s, null, 2) : '—';
    $('problems').innerHTML = [
        ...v.e.map(x => `<div class="e">❌ ${esc(x)}</div>`),
        ...v.w.map(x => `<div class="w">⚠️ ${esc(x)}</div>`),
        v.e.length ? '' : '<div class="o">✅ Pronto para salvar. Vai aparecer no catálogo da página Skins para todos (o jogador decide se compra).</div>'
    ].join('');
}

function tentar() {
    let s;
    try { s = montar(); } catch (err) { mostrar(null, { e: [err.message], w: [] }); return null; }
    const v = validar(s);
    mostrar(s, v);
    return v.e.length ? null : s;
}
$('btnValidar').onclick = tentar;

$('btnCopiar').onclick = async () => {
    const s = tentar(); if (!s) return;
    try { await navigator.clipboard.writeText(JSON.stringify(s, null, 2)); $('status').textContent = 'JSON copiado.'; $('status').className = 'ok'; }
    catch { $('status').textContent = 'Não consegui copiar; selecione o texto abaixo.'; $('status').className = 'bad'; }
};

$('btnSalvar').onclick = async () => {
    const s = tentar(); if (!s) return;
    const st = $('status'), btn = $('btnSalvar');
    btn.disabled = true; st.textContent = 'Salvando no Firebase…'; st.className = '';
    try {
        const d = await import('../data/db.js');
        if (await d.skinExists(s.id) && !confirm(`Já existe "${s.id}" no banco. Sobrescrever?`)) { st.textContent = 'Não salvo (já existia).'; return; }
        await d.saveSkin(s);
        st.textContent = `✅ ${s.name} salvo no banco (id: ${s.id}).`; st.className = 'ok';
        carregarLista();
    } catch (err) {
        console.error('[criador-skin]', err);
        st.textContent = '❌ ' + (err.message || err); st.className = 'bad';
    } finally { btn.disabled = false; }
};

// ---------- lista o que já existe ----------
async function carregarLista() {
    try {
        const d = await import('../data/db.js');
        const list = await d.loadSkins();
        $('count').textContent = `— ${list.length}`;
        $('vazio').hidden = list.length > 0;
        $('lista').innerHTML = list.map(s =>
            `<div><b>${esc(s.name)}</b> — ${esc(s.charId)} — ✨ ${Math.max(0, Math.floor(Number(s.price) || 0))} <small style="color:var(--dim)">(${esc(s.id)})</small></div>`
        ).join('');
    } catch (err) {
        console.warn('[criador-skin] não consegui listar', err);
        $('lista').innerHTML = '<span style="color:#ff7675">Não consegui ler o banco (a página Skins mostra o mesmo).</span>';
    }
}
$('btnReload').onclick = carregarLista;
carregarLista();
