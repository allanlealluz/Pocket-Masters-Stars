// js/pages/criador-transcendencia.js — gerador da ficha manual de Transcendência.
// Não salva nada no Firestore: lê o catálogo e monta o objeto para colar em
// js/data/transcendence-data.js. O upload de imagem, quando usado, vai para o imgbb.
import { topbar, esc } from '../ui/meta-ui.js';
import { getCharacters } from '../data/catalog.js';
import { jogaveis } from '../core/acquisition.js';
import { requireAdmin } from '../data/cloud.js';
import { uploadToImgbb, IMGBB_LIMIT } from '../data/imgbb.js';

const $ = (id) => document.getElementById(id);
const MAX_UPS = 10;

await requireAdmin();   // ferramenta de cadastro: mesma regra dos outros criadores
$('top').innerHTML = topbar('criador-transcendencia');

const setStatus = (msg, cls = '') => {
    $('status').textContent = msg;
    $('status').className = cls;
};

// ---------- personagens ----------
let catalog = [];
getCharacters().then(r => {
    catalog = jogaveis(r?.list);
    const atual = $('charId').value;
    $('charId').innerHTML = '<option value="">— escolha o personagem —</option>'
        + catalog.map(c => `<option value="${esc(c.id)}">${esc(c.name)} (${esc(c.id)})</option>`).join('');
    if (atual) $('charId').value = atual;
}).catch(err => {
    console.error('[criador-transcendencia] catálogo', err);
    $('charId').innerHTML = '<option value="">— não consegui carregar o catálogo —</option>';
});

$('charId').addEventListener('change', () => {
    if ($('title').value.trim()) return;
    const c = catalog.find(x => x.id === $('charId').value);
    if (c) $('title').value = `Transcendência do ${c.name}`;
});

// ---------- melhorias ----------
const slug = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
const intVal = (el) => Math.max(0, Math.floor(Number(el?.value) || 0));

let seq = 0;
function addUpgrade() {
    const box = $('upgrades');
    if (box.children.length >= MAX_UPS) {
        setStatus(`Máximo de ${MAX_UPS} melhorias. Remova uma para adicionar outra.`, 'bad');
        return;
    }
    const i = ++seq;
    const el = document.createElement('div');
    el.className = 'up-item';
    el.dataset.i = String(i);
    el.innerHTML = `
        <div class="up-head"><b class="up-title">Melhoria</b>
            <button type="button" class="danger rm" title="Remover melhoria">remover</button></div>
        <label>Nome da melhoria</label>
        <input class="u-label" placeholder="Ex.: Agulhas Aprimoradas">
        <div class="row">
            <div class="block"><label>Tipo</label>
                <select class="u-type">
                    <option value="stat">Buff de atributo</option>
                    <option value="skill">Mudar habilidade</option>
                </select></div>
            <div class="block"><label>Poeira estelar ✨</label><input class="u-dust" type="number" min="0" step="1" value="0"></div>
            <div class="block"><label>Cristal elemental 💠</label><input class="u-crystal" type="number" min="0" step="1" value="0"></div>
        </div>
        <div class="u-buffs-wrap">
            <label>Buffs (JSON)</label>
            <textarea class="u-buffs" placeholder='{"atkPct":5,"critPct":10}'>{}</textarea>
        </div>
        <div class="u-skill" hidden>
            <label>Habilidade (JSON)</label>
            <textarea class="u-skilljson" placeholder='{"match":{"name":"Vórtice Mercúrio"},"set":{"hits":5,"mult":0.32},"addEffects":[{"type":"bleed","target":"enemy","value":3,"duration":5}]}'>{}</textarea>
            <small class="hint">Use <code>match.name</code> para achar a skill pelo nome. <code>set</code> troca campos; <code>addEffects</code> acrescenta efeitos como bleed/efficiency.</small>
        </div>
        <label>Descrição (opcional)</label>
        <input class="u-desc" placeholder="Ex.: +5% de ataque.">
    `;
    box.appendChild(el);
    syncUps();
}

function syncUps() {
    const rows = [...$('upgrades').children];
    rows.forEach((r, idx) => {
        r.querySelector('.up-title').textContent = `Melhoria ${idx + 1}`;
        const skill = r.querySelector('.u-type').value === 'skill';
        r.querySelector('.u-buffs-wrap').hidden = skill;
        r.querySelector('.u-skill').hidden = !skill;
    });
    $('upCount').textContent = `${rows.length}/${MAX_UPS}`;
    $('addUp').disabled = rows.length >= MAX_UPS;
}

$('addUp').addEventListener('click', addUpgrade);
$('upgrades').addEventListener('change', (ev) => {
    if (ev.target.matches('.u-type')) syncUps();
});
$('upgrades').addEventListener('click', (ev) => {
    const btn = ev.target.closest('.rm');
    if (!btn) return;
    btn.closest('.up-item')?.remove();
    syncUps();
});

for (let i = 0; i < MAX_UPS; i++) addUpgrade();

// ---------- imagem do despertar ----------
const preview = $('preview');
const setPreview = (src) => {
    preview.src = src || '';
    preview.style.display = src ? 'block' : 'none';
};
$('awImage').addEventListener('input', () => setPreview($('awImage').value.trim()));

$('awFile').addEventListener('change', async (ev) => {
    const f = ev.target.files?.[0];
    if (!f) return;
    if (f.size > IMGBB_LIMIT) {
        setStatus('Essa imagem tem mais de 32 MB. Use uma menor.', 'bad');
        ev.target.value = '';
        return;
    }
    if (!/^image\//.test(f.type || '')) {
        setStatus('O arquivo precisa ser uma imagem.', 'bad');
        ev.target.value = '';
        return;
    }
    const local = URL.createObjectURL(f);
    setPreview(local);
    setStatus('Enviando imagem para o imgbb…');
    try {
        const url = await uploadToImgbb(f);
        $('awImage').value = url;
        setPreview(url);
        setStatus('✅ Imagem enviada. O link foi preenchido no campo.', 'ok');
    } catch (err) {
        console.error('[criador-transcendencia] upload', err);
        setPreview($('awImage').value.trim());
        setStatus('❌ ' + (err.message || err), 'bad');
    } finally {
        URL.revokeObjectURL(local);
        ev.target.value = '';
    }
});

// ---------- montar / validar / gerar ----------
function parseObj(value, field, errs) {
    const s = String(value || '').trim();
    if (!s) return {};
    try {
        const o = JSON.parse(s);
        if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error('precisa ser um objeto JSON');
        return o;
    } catch (err) {
        errs.push(`${field}: JSON inválido (${err.message})`);
        return {};
    }
}

function montar() {
    const errs = [];
    const charId = $('charId').value;
    if (!charId) errs.push('Escolha o personagem.');
    const c = catalog.find(x => x.id === charId);

    const rows = [...$('upgrades').children];
    if (rows.length !== MAX_UPS) errs.push(`Cadastre exatamente ${MAX_UPS} melhorias (agora há ${rows.length}).`);
    const seen = new Set();
    const upgrades = rows.map((r, idx) => {
        const label = r.querySelector('.u-label').value.trim();
        if (!label) errs.push(`Melhoria ${idx + 1}: falta o nome.`);
        let id = slug(label) || `t${idx + 1}`;
        if (seen.has(id)) id = `${id}_${idx + 1}`;
        seen.add(id);

        const type = r.querySelector('.u-type').value;
        const up = {
            id,
            label: label || `Melhoria ${idx + 1}`,
            type,
            cost: { stardust: intVal(r.querySelector('.u-dust')), crystals: intVal(r.querySelector('.u-crystal')) }
        };
        const desc = r.querySelector('.u-desc').value.trim();
        if (desc) up.desc = desc;

        if (type === 'skill') {
            const skill = parseObj(r.querySelector('.u-skilljson').value, `Melhoria ${idx + 1} (skill)`, errs);
            if (!skill.match || (skill.match.name === undefined && skill.match.index === undefined)) {
                errs.push(`Melhoria ${idx + 1}: a skill precisa de match.name ou match.index.`);
            }
            up.skill = skill;
        } else {
            const buffs = parseObj(r.querySelector('.u-buffs').value, `Melhoria ${idx + 1} (buffs)`, errs);
            if (!Object.keys(buffs).length) errs.push(`Melhoria ${idx + 1}: informe ao menos um buff.`);
            up.buffs = buffs;
        }
        return up;
    });

    const awBuffs = parseObj($('awBuffs').value, 'Despertar (buffs)', errs);
    const image = $('awImage').value.trim();
    if (!image) errs.push('Informe a imagem do Despertar Total (ou envie o arquivo).');
    const awaken = {
        id: 'despertar',
        label: 'Despertar Total',
        cost: { stardust: intVal($('awDust')), crystals: intVal($('awCrystal')) },
        buffs: awBuffs
    };
    const awName = $('awName').value.trim();
    if (awName) awaken.displayName = awName;
    if (image) awaken.image = image;

    const def = {
        id: charId,
        name: $('title').value.trim() || (c ? `Transcendência do ${c.name}` : 'Transcendência'),
        upgrades,
        awaken
    };
    return { def, errs };
}

let generated = null;
$('btnGenerate').addEventListener('click', () => {
    generated = null;
    const { def, errs } = montar();
    if (errs.length) {
        $('out').textContent = '—';
        setStatus('❌ ' + errs.join(' · '), 'bad');
        return;
    }
    generated = def;
    $('out').textContent = '// Cole este objeto dentro de TRANSCENDENCE_DEFS em js/data/transcendence-data.js\n'
        + JSON.stringify(def, null, 2) + ',';
    setStatus('✅ Código gerado. Nada foi salvo no Firestore.', 'ok');
});

$('btnCopy').addEventListener('click', async () => {
    $('btnGenerate').click();
    if (!generated) return;
    try {
        await navigator.clipboard.writeText($('out').textContent);
        setStatus('✅ Código copiado.', 'ok');
    } catch {
        setStatus('Não consegui copiar; selecione o texto abaixo.', 'bad');
    }
});
