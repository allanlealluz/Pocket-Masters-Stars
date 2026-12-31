// js/pages/criador-skin.js — script da página pages/criador-skin.html.
// Cadastra skins na coleção "skins" do Firestore. Sem eventId: poeira estelar na página Skins.
// Com eventId: exclusiva da loja daquele evento, comprada com Cristal Dimensional.
import { topbar, esc } from '../ui/meta-ui.js';
import { getCharacters } from '../data/catalog.js';
import { SEASONAL_EVENTS, getSeasonalEvent, seasonalExtraCatalog } from '../data/seasonal-events.js';
import { jogaveis } from '../core/acquisition.js';
import { requireAdmin } from '../data/cloud.js';
import { uploadToImgbb, IMGBB_LIMIT } from '../data/imgbb.js';
import { safeImageUrl } from '../ui/img.js';

const $ = (id) => document.getElementById(id);

await requireAdmin();   // escrita no catálogo exige login + claim admin
$('top').innerHTML = topbar('criador-skin');

// ---------- id automático pelo nome ----------
const slug = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
let idManual = false;
$('nome').addEventListener('input', () => { if (!idManual) $('id').value = slug($('nome').value); });
$('id').addEventListener('input', () => { idManual = $('id').value.trim().length > 0; });

// ---------- personagens ----------
getCharacters().then(r => {
    const catalog = jogaveis(r?.list);
    // Personagens especiais dos eventos (ex.: Papai Noel) vivem no código do evento, não no banco.
    const seen = new Set(catalog.map(c => c.id));
    for (const ev of SEASONAL_EVENTS) {
        for (const c of seasonalExtraCatalog(ev)) {
            if (!c?.id || c.noReward || seen.has(c.id)) continue;
            seen.add(c.id); catalog.push(c);
        }
    }
    $('charId').innerHTML = '<option value="">— escolha o personagem —</option>'
        + catalog.map(c => `<option value="${esc(c.id)}">${esc(c.name)} (${esc(c.id)})</option>`).join('');
}).catch(err => {
    console.error('[criador-skin] catálogo', err);
    $('charId').innerHTML = '<option value="">— não consegui carregar o catálogo —</option>';
});

$('eventoId').innerHTML = '<option value="">— Nenhuma (loja comum) —</option>'
    + SEASONAL_EVENTS.map(e => `<option value="${e.id}">${e.icon} ${e.name}</option>`).join('');

// ---------- imagem: enviar arquivo para o imgbb ou caminho no projeto ----------
const preview = $('preview');
// Prévia local (blob:) é permitida só antes de salvar; links http/data inválidos não aparecem.
const safePreview = (s) => {
    const v = String(s || '').trim();
    if (!v) return '';
    return v.startsWith('blob:') ? v : safeImageUrl(v);
};
const setPreview = (src) => {
    const v = safePreview(src);
    if (v) preview.src = v; else preview.removeAttribute('src');
    preview.style.display = v ? 'block' : 'none';
};
const pathMode = () => document.querySelector('input[name="imgmode"]:checked')?.value === 'path';
const usePath = pathMode;
const looksLikeImage = (s) => /\.(png|jpe?g|webp|gif|avif|svg)$/i.test(s || '') || (s || '').startsWith('data:') || (s || '').startsWith('blob:') || /^https?:\/\//.test(s || '');
let uploading = false, uploadSeq = 0;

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
    if (v && !/^img\/|^https:\/\/|^data:/.test(v) && !v.startsWith('blob:')) $('imagePath').value = v.startsWith('/') ? v.slice(1) : v;
});

// envio imediato para o imgbb quando escolher o arquivo (a URL pública vai para o Firestore)
$('imageFile').addEventListener('change', async (ev) => {
    const f = ev.target.files?.[0];
    const seq = ++uploadSeq;
    window._imgUrl = ''; window._objectUrl = ''; uploading = false;
    if (!f) { syncImageUi(); return; }
    if (f.size > IMGBB_LIMIT) { alert('Essa imagem tem mais de 32 MB. Use uma menor.'); ev.target.value = ''; syncImageUi(); return; }
    if (!/^image\//.test(f.type || '')) { alert('O arquivo precisa ser uma imagem.'); ev.target.value = ''; syncImageUi(); return; }
    window._objectUrl = URL.createObjectURL(f);
    setPreview(window._objectUrl);
    const st = $('status');
    uploading = true;
    st.textContent = 'Enviando imagem para o imgbb…'; st.className = '';
    try {
        const url = await uploadToImgbb(f);
        if (seq !== uploadSeq) return;
        window._imgUrl = url;
        setPreview(url);
        st.textContent = '✅ Imagem salva no imgbb.'; st.className = 'ok';
    } catch (err) {
        if (seq !== uploadSeq) return;
        console.error('[criador-skin] upload', err);
        window._imgUrl = '';
        st.textContent = '❌ Não consegui enviar a imagem para o imgbb: ' + (err.message || err); st.className = 'bad';
    } finally {
        if (seq === uploadSeq) uploading = false;
    }
    syncImageUi();
});

// ---------- montar / validar ----------
const imageValue = () => {
    if (!usePath()) return window._imgUrl || '';
    const v = $('imagePath').value.trim();
    return v.startsWith('/') && !v.startsWith('//') ? v.slice(1) : v;
};
const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== ''));

function montar() {
    const s = {
        id: $('id').value.trim(),
        name: $('nome').value.trim(),
        charId: $('charId').value,
        price: Math.max(0, Math.floor(Number($('price').value) || 0)),
        eventId: $('eventoId').value,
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
    else if (!safeImageUrl(img)) {
        // A exibição do jogo usa a mesma allowlist de js/ui/img.js; nada fora dela apareceria.
        if (/^http:\/\//i.test(img)) e.push('A imagem precisa usar https:// (links http:// não aparecem no jogo).');
        else if (/^blob:/i.test(img)) e.push('Esse link é temporário (blob:) e não funciona depois de salvar. Use "Enviar arquivo" ou um link https://.');
        else e.push('Link de imagem inválido. Use https://, um caminho "img/..." do projeto ou uma imagem em base64.');
    } else if (!usePath() && !/^https:\/\/(i\.ibb\.co|ibb\.co|[^/]*freeimage\.)/.test(img)) {
        w.push('A imagem não parece vir do imgbb/freeimage; confira se o envio terminou.');
    } else if (usePath() && !img.startsWith('data:') && !/^img\/|^https:\/\//.test(img)) {
        w.push('O caminho não começa com "img/" nem https:// — confira se está no projeto.');
    }
    if (s.eventId) {
        const ev = getSeasonalEvent(s.eventId);
        if (!ev) e.push('O evento selecionado não existe mais no catálogo.');
        else w.push(`Exclusiva de ${ev.icon} ${ev.name}: não aparece na loja comum; preço de ${s.price} 💎 na loja do evento.`);
    }
    return { e, w };
}

function mostrar(s, v) {
    $('out').textContent = s ? JSON.stringify(s, null, 2) : '—';
    const ev = s?.eventId && getSeasonalEvent(s.eventId);
    const ok = v.e.length ? '' : ev
        ? `✅ Pronto para salvar. Vai aparecer <b>só na loja de ${esc(ev.icon)} ${esc(ev.name)}</b>, por 💎.`
        : '✅ Pronto para salvar. Vai aparecer na página Skins para todos (o jogador compra com poeira estelar).';
    $('problems').innerHTML = [
        ...v.e.map(x => `<div class="e">❌ ${esc(x)}</div>`),
        ...v.w.map(x => `<div class="w">⚠️ ${esc(x)}</div>`),
        ok ? `<div class="o">${ok}</div>` : ''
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
    const st0 = $('status');
    if (uploading) { st0.textContent = 'Aguarde o envio da imagem terminar…'; st0.className = ''; return; }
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
async function carregarLista({ force = false } = {}) {
    try {
        const d = await import('../data/db.js');
        const list = force ? await d.loadSkins({ force: true }) : await d.loadSkins();
        $('count').textContent = `— ${list.length}`;
        $('vazio').hidden = list.length > 0;
        $('lista').innerHTML = list.map(s => {
            const ev = s.eventId && getSeasonalEvent(s.eventId);
            const cur = ev ? `🎁 ${esc(ev.name)} · 💎` : '✨';
            return `<div><b>${esc(s.name)}</b> — ${esc(s.charId)} — ${cur} ${Math.max(0, Math.floor(Number(s.price) || 0))} <small style="color:var(--dim)">(${esc(s.id)})</small></div>`;
        }).join('');
    } catch (err) {
        console.warn('[criador-skin] não consegui listar', err);
        $('lista').innerHTML = '<span style="color:#ff7675">Não consegui ler o banco (a página Skins mostra o mesmo).</span>';
    }
}
$('btnReload').onclick = () => carregarLista({ force: true });
carregarLista();
