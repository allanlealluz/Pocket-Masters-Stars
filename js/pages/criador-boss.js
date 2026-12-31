// js/pages/criador-boss.js — script da página pages/criador-boss.html.
// Cadastra chefes na coleção "chefes" do Firestore. Esses chefes entram no Boss Hunt
// e nas fases da Incursão via getBosses() (json/bosses.json + banco).
import { topbar, esc } from '../ui/meta-ui.js';
import { getBosses, mergeBosses, getCharacters, getNpcs } from '../data/catalog.js';
import { WORLDS } from '../data/story-data.js';
import { ALTERNATE_WORLDS, CREATOR_WORLDS } from '../data/planets.js';
import {
    listStoryBosses, findStoryBossOverride, storyBossDocId, storyKeyOfBoss, isStoryBossOverride
} from '../data/story-bosses.js';
import { requireAdmin } from '../data/cloud.js';
import { uploadToImgbb, IMGBB_LIMIT } from '../data/imgbb.js';
import { safeImageUrl } from '../ui/img.js';
import { MECHANICS, describeMechanic } from '../engine/mechanics.js';
import {
    FX, GROUPS, FX_OPTIONS, SKILL_PARAMS,
    isParamVisible, newFx, newSkillCard, skillSummary, descOf, parseJsonField
} from './fx-catalog.js';
import {
    mechanicMeta, mechanicFields, hasMechanicEffects, mechanicOptionsHtml,
    newMechanicCard, mechanicCardFromRaw, mechanicCardToRaw, describeMechanicCard,
    setMechanicField, skillCardFromBoss, skillCardToBoss
} from './boss-mechanics.js';

const $ = (id) => document.getElementById(id);

await requireAdmin();   // escrita no catálogo exige login + claim admin
$('top').innerHTML = topbar('criador-boss');

// ---------- estado da página ----------
let skills = [];
let mechanics = [];
let bossesList = [];
let storyBosses = [];
let storyLoaded = false;
let editingId = '';
let idManual = false;
let activeStoryKey = '';
let imgUrl = '';
let objectUrl = '';
let uploading = false;
let uploadSeq = 0;
let previewRaf = 0;
let uidSeq = 0;

const INTERNAL_EXTRA = new Set(['_effectPlan', '_rawEffects']);
const RARITY_LABELS = { normal: 'Comum', rare: 'Raro', epic: 'Épico', legendary: 'Lendário' };
const ROLE_OPTIONS = ['Heroi', 'Selvagem', 'Lutador', 'Magico', 'Mecanico'];

const cloneJson = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const nextUid = (prefix = 'x') => `${prefix}${Date.now().toString(36)}${(++uidSeq).toString(36)}`;
const setStatus = (msg, kind = '') => {
    const st = $('status');
    if (!st) return;
    st.textContent = msg || '';
    st.className = kind || '';
};

const slug = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
const autoBossId = (name) => {
    const base = slug(name);
    if (!base) return '';
    return base.startsWith('boss_') ? base : `boss_${base}`;
};
const normalizeSearch = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// JSON estável (ordem de chaves não importa) para comparar mecânicas importadas.
function stableStringify(v) {
    if (v === null || typeof v !== 'object') return JSON.stringify(v);
    if (Array.isArray(v)) return `[${v.map(x => {
        const s = stableStringify(x);
        return s === undefined ? 'null' : s;
    }).join(',')}]`;
    const keys = Object.keys(v).filter(k => v[k] !== undefined).sort();
    return `{${keys.map(k => `${JSON.stringify(k)}:${stableStringify(v[k])}`).join(',')}}`;
}

// ---------- fontes de chefe: cadastrados (Boss Hunt/Incursão) + Modo História ----------
const STORY_REF = 'story:';
const storyRef = (key) => `${STORY_REF}${key}`;
const isStoryRef = (ref) => String(ref || '').startsWith(STORY_REF);
const worldNameOf = (id) => CREATOR_WORLDS.find(w => w.id === id)?.name || id || '—';
function storyEntryByRef(ref) {
    if (!isStoryRef(ref)) return null;
    const key = String(ref).slice(STORY_REF.length);
    return storyBosses.find(s => s.key === key) || null;
}
function bossRefMeta(ref) {
    if (!ref) return null;
    if (isStoryRef(ref)) {
        const entry = storyEntryByRef(ref);
        return entry ? { card: entry.card, label: entry.title, story: entry } : null;
    }
    const b = bossesList.find(x => x.id === ref);
    return b ? { card: b, label: b.name || b.id, story: null } : null;
}
const storyOptionLabel = (s) => `${s.title} — ${worldNameOf(s.worldId)} · Cap. ${s.chapter} · fase ${s.n}`;
const storyEntryByKey = (key) => storyBosses.find(s => s.key === key) || null;
// Os chefes do Modo História têm documento próprio (story_<chave> com storyKey); não são
// chefes cadastrados do Boss Hunt e aparecem só no grupo "Modo História".
const registeredBosses = () => bossesList.filter(b => !isStoryBossOverride(b));
function syncStoryLock() {
    const lock = $('storyLock');
    const idInput = $('id');
    if (idInput) idInput.readOnly = !!activeStoryKey;
    if (!lock) return;
    if (activeStoryKey) {
        const entry = storyEntryByKey(activeStoryKey);
        const where = entry ? `${entry.title} · ${worldNameOf(entry.worldId)} · Cap. ${entry.chapter} · fase ${entry.n}` : activeStoryKey;
        lock.hidden = false;
        lock.style.color = '#f1c40f';
        lock.textContent = `Chefe do Modo História (${where}): o ID fica fixo e salvar atualiza a História.`;
    } else {
        lock.hidden = true;
        lock.textContent = '';
    }
}

// ---------- imagem: enviar arquivo para o imgbb ou usar link/caminho ----------
const pathMode = () => document.querySelector('input[name="imgmode"]:checked')?.value === 'path';
const usePath = pathMode;
const looksLikeImage = (s) => /\.(png|jpe?g|webp|gif|avif|svg)$/i.test(s || '')
    || (s || '').startsWith('data:') || (s || '').startsWith('blob:') || /^https?:\/\//.test(s || '');
const safePreview = (s) => {
    const v = String(s || '').trim();
    if (!v) return '';
    return v.startsWith('blob:') ? v : safeImageUrl(v);
};
const setPreview = (src) => {
    const el = $('preview');
    if (!el) return;
    const v = safePreview(src);
    if (v) el.src = v; else el.removeAttribute('src');
    el.style.display = v ? 'block' : 'none';
};
const currentPreviewImage = () => {
    if (!pathMode()) return imgUrl || objectUrl || '';
    return $('imagePath').value.trim();
};
const imageValue = () => {
    if (!pathMode()) return imgUrl || '';
    const v = $('imagePath').value.trim();
    return v.startsWith('/') && !v.startsWith('//') ? v.slice(1) : v;
};
function clearImageState() {
    uploadSeq++;
    uploading = false;
    imgUrl = '';
    if (objectUrl) {
        try { URL.revokeObjectURL(objectUrl); } catch { /* ignore */ }
        objectUrl = '';
    }
}
function syncImageUi() {
    const p = pathMode();
    $('imagePath').hidden = !p;
    $('imageFile').hidden = p;
    const src = p ? $('imagePath').value.trim() : (imgUrl || objectUrl || '');
    setPreview(looksLikeImage(src) ? src : '');
    renderPreview();
}

async function handleImageFile(ev) {
    const f = ev.target.files?.[0];
    const seq = ++uploadSeq;
    if (objectUrl) {
        try { URL.revokeObjectURL(objectUrl); } catch { /* ignore */ }
        objectUrl = '';
    }
    imgUrl = '';
    uploading = false;
    if (!f) { syncImageUi(); return; }
    if (f.size > IMGBB_LIMIT) {
        alert('Essa imagem tem mais de 32 MB. Use uma menor.');
        ev.target.value = '';
        syncImageUi();
        return;
    }
    if (!/^image\//.test(f.type || '')) {
        alert('O arquivo precisa ser uma imagem.');
        ev.target.value = '';
        syncImageUi();
        return;
    }
    objectUrl = URL.createObjectURL(f);
    setPreview(objectUrl);
    uploading = true;
    setStatus('Enviando imagem para o imgbb…', '');
    try {
        const url = await uploadToImgbb(f);
        if (seq !== uploadSeq) return;
        imgUrl = url;
        setPreview(url);
        setStatus('✅ Imagem salva no imgbb.', 'ok');
    } catch (err) {
        if (seq !== uploadSeq) return;
        console.error('[criador-boss] upload', err);
        imgUrl = '';
        setStatus('❌ Não consegui enviar a imagem para o imgbb: ' + (err?.message || err), 'bad');
    } finally {
        if (seq === uploadSeq) uploading = false;
    }
    if (seq === uploadSeq) syncImageUi();
}

// ---------- helpers de cartões / textos ----------
function schedulePreview() {
    if (previewRaf) return;
    previewRaf = requestAnimationFrame(() => {
        previewRaf = 0;
        renderPreview();
    });
}

function extraDisplayText(card) {
    if (typeof card?._extraText === 'string') return card._extraText;
    const extra = {};
    for (const [k, v] of Object.entries(card?.extra || {})) {
        if (!INTERNAL_EXTRA.has(k)) extra[k] = v;
    }
    return Object.keys(extra).length ? JSON.stringify(extra, null, 2) : '{}';
}

function setCardExtraText(card, text) {
    card._extraText = String(text ?? '');
    const trimmed = card._extraText.trim();
    const base = {};
    for (const k of INTERNAL_EXTRA) {
        if (card.extra && Object.prototype.hasOwnProperty.call(card.extra, k)) base[k] = card.extra[k];
    }
    if (!trimmed) {
        card.extra = base;
        delete card._extraError;
        return true;
    }
    try {
        const parsed = JSON.parse(trimmed);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            throw new Error('os campos avançados precisam ser um objeto JSON, ex.: { "cooldown": 9 }.');
        }
        for (const [k, v] of Object.entries(parsed)) {
            if (INTERNAL_EXTRA.has(k)) continue;
            base[k] = v;
        }
        card.extra = base;
        delete card._extraError;
        return true;
    } catch (err) {
        card._extraError = err?.message || String(err);
        return false;
    }
}

function skillSummaryText(card) {
    let sum = '';
    try { sum = skillSummary(card); } catch (err) { sum = '⚠️ ' + (err?.message || err); }
    if (card?._extraError) sum += ' ⚠️ JSON avançado inválido';
    return sum;
}

function readParamValue(p, el) {
    if (p.t === 'chk') return !!el.checked;
    if (p.t === 'num') {
        if (el.value === '') return '';
        const n = Number(el.value);
        return Number.isFinite(n) ? n : el.value;
    }
    return el.value;
}

function readMechFieldValue(f, el) {
    if (f.t === 'chk') return !!el.checked;
    return el.value;
}

function rawEffectsFromPlan(plan) {
    if (!Array.isArray(plan)) return [];
    return plan.filter(step => step && step.raw).map(step => step.raw);
}

function effectTypeOptionsHtml(selected) {
    return GROUPS.map(group => {
        const opts = Object.entries(FX)
            .filter(([, d]) => d.g === group)
            .map(([key, d]) => `<option value="${esc(key)}"${key === selected ? ' selected' : ''}>${esc(d.icon || '')} ${esc(d.label || key)}</option>`)
            .join('');
        return `<optgroup label="${esc(group)}">${opts}</optgroup>`;
    }).join('');
}

function newEffectCard(type) {
    const fx = newFx(type);
    fx._rawId = nextUid('fx');
    return fx;
}

function cloneMechanicCard(c) {
    const copy = {
        type: c.type,
        vals: cloneJson(c.vals || {}),
        extra: cloneJson(c.extra || {}),
        fx: cloneJson(c.fx || []),
        plan: cloneJson(c.plan ?? null),
        _present: new Set(c._present || []),
        _touched: new Set(c._touched || []),
        _hadEffects: !!c._hadEffects
    };
    if (c._effectsTouched) copy._effectsTouched = true;
    if (c._extraError) copy._extraError = c._extraError;
    if (typeof c._extraText === 'string') copy._extraText = c._extraText;
    return copy;
}

function flashCard(box, selector, index, scroll = false) {
    const el = box?.querySelectorAll(selector)?.[index];
    if (!el) return null;
    el.classList.remove('flash');
    void el.offsetWidth;
    el.classList.add('flash');
    if (scroll) el.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
    return el;
}

// ---------- HTML dos campos ----------
function skillParamFieldHtml(p, vals, si) {
    const v = vals?.[p.key];
    const attrs = `data-param="${esc(p.key)}" data-si="${si}"`;
    if (p.t === 'chk') {
        return `<div class="fld fld-chk"><label class="chk-line"><input type="checkbox" ${attrs}${v ? ' checked' : ''}> <span>${esc(p.label)}</span></label></div>`;
    }
    const id = `sk-${si}-${p.key}`;
    const label = `<label for="${id}">${esc(p.label)}</label>`;
    const val = v ?? p.def ?? '';
    const ph = p.placeholder ? ` placeholder="${esc(p.placeholder)}"` : '';
    if (p.t === 'sel') {
        const options = (p.options || []).map(([k, text]) =>
            `<option value="${esc(k)}"${String(val) === String(k) ? ' selected' : ''}>${esc(text)}</option>`).join('');
        return `<div class="fld">${label}<select id="${id}" ${attrs}>${options}</select></div>`;
    }
    if (p.t === 'area') {
        return `<div class="fld fld-wide">${label}<textarea id="${id}" ${attrs}${ph}>${esc(val)}</textarea></div>`;
    }
    if (p.t === 'num') {
        return `<div class="fld">${label}<input id="${id}" type="number" step="any" ${attrs} value="${esc(val)}"${ph}></div>`;
    }
    return `<div class="fld">${label}<input id="${id}" type="text" ${attrs} value="${esc(val)}"${ph}></div>`;
}

function mechFieldHtml(f, card, mi) {
    const v = card?.vals?.[f.key];
    const attrs = `data-mech-field="${esc(f.key)}" data-mi="${mi}"`;
    if (f.t === 'chk') {
        return `<div class="fld fld-chk"><label class="chk-line"><input type="checkbox" ${attrs}${v ? ' checked' : ''}> <span>${esc(f.label)}</span></label></div>`;
    }
    const id = `mf-${mi}-${f.key}`;
    const label = `<label for="${id}">${esc(f.label)}</label>`;
    const val = v === undefined || v === null ? '' : String(v);
    const ph = f.placeholder ? ` placeholder="${esc(f.placeholder)}"` : '';
    if (f.t === 'sel') {
        const options = (f.options || []).map(([k, text]) =>
            `<option value="${esc(k)}"${String(val) === String(k) ? ' selected' : ''}>${esc(text)}</option>`).join('');
        return `<div class="fld">${label}<select id="${id}" ${attrs}>${options}</select></div>`;
    }
    if (f.t === 'area') {
        return `<div class="fld fld-wide">${label}<textarea id="${id}" ${attrs}${ph}>${esc(val)}</textarea></div>`;
    }
    if (f.t === 'json') {
        return `<div class="fld fld-wide">${label}<textarea id="${id}" class="json" ${attrs} spellcheck="false"${ph}>${esc(val)}</textarea></div>`;
    }
    if (f.t === 'num') {
        return `<div class="fld">${label}<input id="${id}" type="number" step="any" ${attrs} value="${esc(val)}"${ph}></div>`;
    }
    return `<div class="fld">${label}<input id="${id}" type="text" ${attrs} value="${esc(val)}"${ph}></div>`;
}

function effectParamFieldHtml(p, vals, attrs, idBase) {
    const v = vals?.[p.key];
    if (p.t === 'chk') {
        return `<div class="fld fld-chk"><label class="chk-line"><input type="checkbox" ${attrs}${v ? ' checked' : ''}> <span>${esc(p.label)}</span></label></div>`;
    }
    const id = `${idBase}-${p.key}`;
    const label = `<label for="${id}">${esc(p.label)}</label>`;
    const val = v ?? p.def ?? '';
    const ph = p.placeholder ? ` placeholder="${esc(p.placeholder)}"` : '';
    if (p.t === 'sel') {
        const options = (p.options || []).map(([k, text]) =>
            `<option value="${esc(k)}"${String(val) === String(k) ? ' selected' : ''}>${esc(text)}</option>`).join('');
        return `<div class="fld">${label}<select id="${id}" ${attrs}>${options}</select></div>`;
    }
    if (p.t === 'area') {
        return `<div class="fld fld-wide">${label}<textarea id="${id}" ${attrs}${ph}>${esc(val)}</textarea></div>`;
    }
    if (p.t === 'num') {
        return `<div class="fld">${label}<input id="${id}" type="number" step="any" ${attrs} value="${esc(val)}"${ph}></div>`;
    }
    return `<div class="fld">${label}<input id="${id}" type="text" ${attrs} value="${esc(val)}"${ph}></div>`;
}

// ---------- HTML de efeitos (usado em habilidades e mecânicas) ----------
function ctxDataAttr(kind, index) {
    return kind === 'skill' ? `data-ctx="skill" data-si="${index}"` : `data-ctx="mech" data-mi="${index}"`;
}

function effectCardHtml(card, fi, total, ctx) {
    const kind = ctx.kind;
    const index = kind === 'skill' ? ctx.si : ctx.mi;
    const ctxData = ctxDataAttr(kind, index);
    const type = card?.type || 'vulnerable';
    const vals = card?.vals || {};
    const d = FX[type];
    const fields = d ? d.p
        .filter(p => !p.group && p.t !== 'fxlist' && p.t !== 'skills' && isParamVisible(p, vals))
        .map(p => effectParamFieldHtml(p, vals, `data-fx-param="${esc(p.key)}" ${ctxData} data-fi="${fi}"`, `fx-${kind}-${index}-${fi}`))
        .join('') : '';
    let prev = '';
    try { prev = descOf(card); } catch (err) { prev = '⚠️ ' + (err?.message || err); }
    return `<div class="fx-card" data-fi="${fi}">
        <div class="fx-head">
            <b><span class="fx-num">${fi + 1}</span> Efeito${d ? ' · ' + esc(d.label || type) : ''}</b>
            <div class="fx-tools">
                <button class="icon-btn" type="button" data-fx-act="up" ${ctxData} data-fi="${fi}" title="Mover para cima" aria-label="Mover efeito para cima"${fi === 0 ? ' disabled' : ''}>↑</button>
                <button class="icon-btn" type="button" data-fx-act="down" ${ctxData} data-fi="${fi}" title="Mover para baixo" aria-label="Mover efeito para baixo"${fi === total - 1 ? ' disabled' : ''}>↓</button>
                <button class="icon-btn" type="button" data-fx-act="dup" ${ctxData} data-fi="${fi}" title="Duplicar" aria-label="Duplicar efeito">⧉</button>
                <button class="icon-btn danger" type="button" data-fx-act="del" ${ctxData} data-fi="${fi}" title="Remover" aria-label="Remover efeito">✕</button>
            </div>
        </div>
        <div class="fld">
            <label for="fxt-${kind}-${index}-${fi}">Tipo do efeito</label>
            <select id="fxt-${kind}-${index}-${fi}" data-fx-type ${ctxData} data-fi="${fi}">${effectTypeOptionsHtml(type)}</select>
        </div>
        ${fields ? `<div class="fld-grid">${fields}</div>` : '<span class="fld-hint">Sem parâmetros extras para este tipo.</span>'}
        <div class="fx-preview">${esc(prev)}</div>
    </div>`;
}

function effectsBoxHtml(ctx, { effects, rawEffects = [] }) {
    const kind = ctx.kind;
    const index = kind === 'skill' ? ctx.si : ctx.mi;
    const ctxData = ctxDataAttr(kind, index);
    const label = kind === 'skill' ? 'Efeitos da habilidade' : 'Efeitos disparados pela mecânica';
    const rawTypes = [...new Set(rawEffects.map(e => e?.type).filter(Boolean))];
    const rawNote = rawEffects.length
        ? `<p class="fx-raw-note">♻️ ${rawEffects.length} efeito(s) sem editor serão preservados na ordem original${rawTypes.length ? ` (${esc(rawTypes.join(', '))})` : ''}.</p>`
        : '';
    return `<div class="fx-box">
        <div class="effects-head">
            <b>${esc(label)} (${effects.length})</b>
            <div class="fx-addbar">
                <select class="fx-add-sel" data-add-fx-sel aria-label="Tipo do novo efeito">${FX_OPTIONS}</select>
                <button class="ghost add-inline" type="button" data-add-fx ${ctxData}>➕ Adicionar efeito</button>
            </div>
        </div>
        ${rawNote}
        <div class="fx-list">${effects.length
            ? effects.map((fx, fi) => effectCardHtml(fx, fi, effects.length, ctx)).join('')
            : '<p class="fx-empty">Nenhum efeito adicionado.</p>'}</div>
    </div>`;
}

function advBoxHtml(kind, index, card, { title, small, hint }) {
    const attrName = kind === 'skill' ? 'skill-extra' : 'mech-extra';
    const text = extraDisplayText(card);
    const err = card?._extraError || '';
    const id = `${attrName}-${index}`;
    return `<details class="sk-adv"${err ? ' open' : ''}>
        <summary><b>${esc(title)}</b><small>${esc(small)}</small></summary>
        <div class="adv-body">
            <label class="fld-label" for="${id}">Objeto JSON</label>
            <textarea id="${id}" class="json" data-${attrName}="${index}" spellcheck="false" placeholder="{}">${esc(text)}</textarea>
            <div class="adv-err">${esc(err)}</div>
            <div class="fld-hint">${esc(hint)}</div>
        </div>
    </details>`;
}

// ---------- habilidades ----------
function skillCardHtml(card, si) {
    const vals = card?.vals || {};
    const effects = Array.isArray(vals.effects) ? vals.effects : [];
    const fields = SKILL_PARAMS
        .filter(p => p.key !== 'effects' && isParamVisible(p, vals))
        .map(p => skillParamFieldHtml(p, vals, si))
        .join('');
    const rawFx = rawEffectsFromPlan(card?.extra?._effectPlan);
    const summary = skillSummaryText(card);
    const title = String(vals.name || '').trim() || `Habilidade ${si + 1}`;
    return `<article class="sk" data-si="${si}">
        <div class="sk-head">
            <span class="sk-index">${si + 1}</span>
            <h3>${esc(title)}</h3>
            <div class="sk-tools">
                <button class="icon-btn" type="button" data-skill-act="up" data-si="${si}" title="Mover para cima" aria-label="Mover habilidade para cima"${si === 0 ? ' disabled' : ''}>↑</button>
                <button class="icon-btn" type="button" data-skill-act="down" data-si="${si}" title="Mover para baixo" aria-label="Mover habilidade para baixo"${si === skills.length - 1 ? ' disabled' : ''}>↓</button>
                <button class="icon-btn" type="button" data-skill-act="dup" data-si="${si}" title="Duplicar" aria-label="Duplicar habilidade">⧉</button>
                <button class="icon-btn danger" type="button" data-skill-act="del" data-si="${si}" title="Remover" aria-label="Remover habilidade">✕</button>
            </div>
        </div>
        <div class="skill-summary" data-skill-summary>${esc(summary)}</div>
        <div class="fld-grid">${fields}</div>
        ${effectsBoxHtml({ kind: 'skill', si }, { effects, rawEffects: rawFx })}
        ${advBoxHtml('skill', si, card, {
            title: 'Campos avançados (JSON)',
            small: 'cooldown, channel, critMult…',
            hint: 'Campos do motor que não aparecem no formulário (ex.: cooldown, channel, missingHp, vengeance). Efeitos sem editor são preservados automaticamente no lugar original.'
        })}
    </article>`;
}

function renderSkills() {
    const box = $('skills');
    if (!box) return;
    if (!skills.length) {
        box.innerHTML = '<div class="empty-state">Nenhuma habilidade ainda. Use “Adicionar habilidade” para começar.</div>';
        return;
    }
    box.innerHTML = skills.map((card, si) => skillCardHtml(card, si)).join('');
}

function refreshSkillCard(si) {
    const card = skills[si];
    if (!card) return;
    const cardEl = $('skills')?.querySelector(`.sk[data-si="${si}"]`);
    if (cardEl) {
        const h3 = cardEl.querySelector('.sk-head h3');
        if (h3) h3.textContent = String(card?.vals?.name || '').trim() || `Habilidade ${si + 1}`;
        const sum = cardEl.querySelector('[data-skill-summary]');
        if (sum) sum.textContent = skillSummaryText(card);
    }
    schedulePreview();
}

// ---------- mecânicas ----------
function mechCardHtml(card, mi) {
    const meta = mechanicMeta(card.type);
    const info = describeMechanicCard(card, `Mecânica ${mi + 1}`);
    const desc = info.error ? `⚠️ ${info.error}` : info.desc;
    const fields = mechanicFields(card.type).map(f => mechFieldHtml(f, card, mi)).join('');
    const effects = Array.isArray(card.fx) ? card.fx : [];
    const rawFx = hasMechanicEffects(card.type) ? rawEffectsFromPlan(card.plan) : [];
    return `<article class="mech-card" data-mi="${mi}">
        <div class="mech-head">
            <span class="mech-icon">${esc(meta.icon)}</span>
            <div class="mech-title"><b>${esc(meta.label)}</b><small>${esc(card.type)}</small></div>
            <div class="mech-tools">
                <button class="icon-btn" type="button" data-mech-act="up" data-mi="${mi}" title="Mover para cima" aria-label="Mover mecânica para cima"${mi === 0 ? ' disabled' : ''}>↑</button>
                <button class="icon-btn" type="button" data-mech-act="down" data-mi="${mi}" title="Mover para baixo" aria-label="Mover mecânica para baixo"${mi === mechanics.length - 1 ? ' disabled' : ''}>↓</button>
                <button class="icon-btn" type="button" data-mech-act="dup" data-mi="${mi}" title="Duplicar" aria-label="Duplicar mecânica">⧉</button>
                <button class="icon-btn danger" type="button" data-mech-act="del" data-mi="${mi}" title="Remover" aria-label="Remover mecânica">✕</button>
            </div>
        </div>
        ${meta.hint ? `<p class="mech-hint">${esc(meta.hint)}</p>` : ''}
        <p class="mech-desc${info.error ? ' err' : ''}">${esc(desc)}</p>
        ${fields ? `<div class="fld-grid">${fields}</div>` : ''}
        ${hasMechanicEffects(card.type) ? effectsBoxHtml({ kind: 'mech', mi }, { effects, rawEffects: rawFx }) : ''}
        ${advBoxHtml('mech', mi, card, {
            title: 'Campos avançados (JSON)',
            small: 'fora do formulário',
            hint: 'Campos do motor que o formulário desta mecânica não mostra. O que estiver aqui é preservado ao salvar; os campos do formulário acima têm prioridade.'
        })}
    </article>`;
}

function renderMechanics() {
    const box = $('mechanicsBox');
    if (!box) return;
    if (!mechanics.length) {
        box.innerHTML = '<div class="empty-state">Nenhuma mecânica ainda. Importe de um chefe existente acima ou adicione uma nova pelo seletor.</div>';
        return;
    }
    box.innerHTML = mechanics.map((card, mi) => mechCardHtml(card, mi)).join('');
}

function refreshMechanicDesc(mi) {
    const card = mechanics[mi];
    if (!card) return;
    const info = describeMechanicCard(card, `Mecânica ${mi + 1}`);
    const cardEl = $('mechanicsBox')?.querySelector(`.mech-card[data-mi="${mi}"]`);
    const descEl = cardEl?.querySelector('.mech-desc');
    if (descEl) {
        descEl.textContent = info.error ? `⚠️ ${info.error}` : info.desc;
        descEl.classList.toggle('err', !!info.error);
    }
    schedulePreview();
}

function cardRawKey(card) {
    try { return stableStringify(mechanicCardToRaw(card, 'Mecânica')); } catch { return ''; }
}

function rawCardKey(raw) {
    try {
        const card = mechanicCardFromRaw(cloneJson(raw));
        return card ? cardRawKey(card) : '';
    } catch { return ''; }
}

function findMechanicIndexByRaw(raw) {
    const key = rawCardKey(raw);
    if (!key) return -1;
    return mechanics.findIndex(card => cardRawKey(card) === key);
}

function rawMechanicDesc(raw) {
    try { return describeMechanic(raw) || raw?.type || 'Mecânica'; }
    catch (err) { return '⚠️ ' + (err?.message || err); }
}

function renderImportList() {
    const box = $('importList');
    const allBtn = $('btnImportAll');
    if (!box || !allBtn) return;
    const ref = $('importBoss').value;
    const src = bossRefMeta(ref);
    const b = src?.card;
    if (!b) {
        box.innerHTML = '<p class="hint">Escolha um chefe acima para ver as mecânicas dele.</p>';
        allBtn.disabled = true;
        allBtn.textContent = '⬇️ Importar todas';
        return;
    }
    const list = Array.isArray(b.mechanics) ? b.mechanics : [];
    if (!list.length) {
        box.innerHTML = '<p class="fx-empty">Esse chefe não tem mecânicas cadastradas.</p>';
        allBtn.disabled = true;
        allBtn.textContent = '⬇️ Importar todas';
        return;
    }
    const current = new Set(mechanics.map(cardRawKey).filter(Boolean));
    let added = 0;
    const entries = list.map((raw, idx) => {
        const key = rawCardKey(raw);
        const isAdded = !!key && current.has(key);
        if (isAdded) added++;
        const meta = mechanicMeta(raw?.type);
        return { raw, idx, isAdded, meta, desc: rawMechanicDesc(raw) };
    });
    const remaining = list.length - added;
    allBtn.disabled = remaining === 0;
    allBtn.textContent = remaining === 0
        ? '✓ Todas importadas'
        : (remaining === list.length ? '⬇️ Importar todas' : `⬇️ Importar restantes (${remaining})`);
    const chips = entries.map(e => `<button class="import-chip${e.isAdded ? ' is-added' : ''}" type="button" data-import-idx="${e.idx}" title="${esc(e.isAdded ? 'Essa mecânica já está no seu chefe' : `Importar ${e.meta.label}`)}">
        <span class="ic-icon">${esc(e.meta.icon)}</span>
        <span class="ic-text"><b>${esc(e.meta.label)}</b><small>${esc(e.desc)}</small></span>
        <span class="ic-add">${e.isAdded ? '✓' : '＋'}</span>
    </button>`).join('');
    const origem = src.story ? ' · Modo História' : '';
    box.innerHTML = `<div class="import-summary">${list.length} mecânica(s) em <b>${esc(src.label)}</b>${origem}${added ? ` · ${added} já no seu chefe` : ''}</div><div class="import-chips">${chips}</div>`;
}

// ---------- preview ao vivo ----------
function renderPreview() {
    const box = $('previewCard');
    if (!box) return;
    const name = $('nome').value.trim();
    const id = $('id').value.trim();
    const icon = $('icon').value.trim();
    const src = safePreview(currentPreviewImage());
    const worldId = $('world').value;
    const worldName = CREATOR_WORLDS.find(w => w.id === worldId)?.name || worldId || '—';
    const rarity = $('rarity').value;
    const rarityLabel = RARITY_LABELS[rarity] || rarity;
    const roleSelect = $('role');
    const roleLabel = roleSelect.selectedOptions?.[0]?.textContent?.trim() || roleSelect.value || '—';
    const types = $('types').value.split(',').map(s => s.trim()).filter(Boolean);
    const tags = [];
    tags.push(`<span class="pv-tag rar-${esc(rarity)}">${esc(rarityLabel)}</span>`);
    tags.push(`<span class="pv-tag">${esc(roleLabel)}</span>`);
    tags.push(`<span class="pv-tag">${esc(worldName)}</span>`);
    const level = $('level').value.trim();
    if (level) tags.push(`<span class="pv-tag">Nv ${esc(level)}</span>`);
    types.forEach(t => tags.push(`<span class="pv-tag type">${esc(t)}</span>`));
    let phasesTxt = '';
    try {
        const ph = parsePhases();
        if (ph.length && ph.every(p => Number.isFinite(p))) phasesTxt = ph.map(p => `${Math.round(p * 100)}%`).join(' / ');
    } catch { /* enquanto digita pode ser inválido */ }
    if (phasesTxt) tags.push(`<span class="pv-tag">Fases ${esc(phasesTxt)}</span>`);

    const hp = $('hp').value.trim() || '—';
    const maxHp = $('maxHp').value.trim() || '—';
    const atk = $('atk').value.trim() || '—';
    const crit = $('crit').value.trim() || '—';
    const eva = $('eva').value.trim() || '—';

    const skillsHtml = skills.length ? skills.map(card => {
        const nm = String(card?.vals?.name || '').trim();
        let rest = skillSummaryText(card);
        if (nm && rest.startsWith(nm)) rest = rest.slice(nm.length).replace(/^:\s*/, '');
        else if (!nm) rest = rest.replace(/^Habilidade sem nome:\s*/, '');
        return `<li><b>${esc(nm || 'Habilidade sem nome')}</b>${rest ? ` — ${esc(rest)}` : ''}</li>`;
    }).join('') : '<li class="pv-empty">Nenhuma habilidade ainda.</li>';

    const mechsHtml = mechanics.length ? mechanics.map((card, i) => {
        const info = describeMechanicCard(card, `Mecânica ${i + 1}`);
        if (info.error) return `<li class="pv-err">⚠️ Mecânica ${i + 1} (<b>${esc(card?.type || '?')}</b>): ${esc(info.error)}</li>`;
        return `<li><b>${esc(info.icon)} ${esc(info.title || card.type)}</b> — ${esc(info.desc || '')}</li>`;
    }).join('') : '<li class="pv-empty">Nenhuma mecânica ainda.</li>';

    box.innerHTML = `<div class="pv-top">
        <div class="pv-avatar">${src ? `<img src="${esc(src)}" alt="">` : esc(icon || '👹')}</div>
        <div class="pv-info">
            <h3 class="pv-name">${esc(name || 'Novo chefe')}</h3>
            <div class="pv-id">${esc(id || 'id automático pelo nome')}</div>
            <div class="pv-tags">${tags.join('')}</div>
        </div>
    </div>
    <div class="pv-stats">
        <div class="pv-stat hp"><b>${esc(hp)}</b><span>HP · máx ${esc(maxHp)}</span></div>
        <div class="pv-stat atk"><b>${esc(atk)}</b><span>ATK</span></div>
        <div class="pv-stat crit"><b>${esc(crit)}%</b><span>Crítico</span></div>
        <div class="pv-stat eva"><b>${esc(eva)}%</b><span>Esquiva</span></div>
    </div>
    <div class="pv-block">
        <h4><span>⚔️ Habilidades</span><span>${skills.length}</span></h4>
        <ul class="pv-list">${skillsHtml}</ul>
    </div>
    <div class="pv-block">
        <h4><span>⚙️ Mecânicas</span><span>${mechanics.length}</span></h4>
        <ul class="pv-list">${mechsHtml}</ul>
    </div>`;
}

// ---------- lista de chefes / importação ----------
function refreshBossSelectors() {
    const sel = $('existente');
    const keep = sel.value;
    const registeredList = registeredBosses();
    const registered = registeredList.length
        ? `<optgroup label="Chefes cadastrados">${registeredList.map(b => `<option value="${esc(b.id)}">${esc(b.name || b.id)} (${esc(b.id)})</option>`).join('')}</optgroup>`
        : '';
    const story = storyBosses.length
        ? `<optgroup label="Modo História">${storyBosses.map(s => `<option value="${esc(storyRef(s.key))}">${esc(storyOptionLabel(s))}${s.overridden ? ' · editado' : ''}</option>`).join('')}</optgroup>`
        : '';
    sel.innerHTML = '<option value="">— novo chefe —</option>' + registered + story;
    const valid = new Set([
        ...registeredList.map(b => b.id),
        ...storyBosses.map(s => storyRef(s.key))
    ]);
    if (keep && valid.has(keep)) sel.value = keep;
    else if (editingId && registeredList.some(b => b.id === editingId)) sel.value = editingId;

    const imp = $('importBoss');
    const keepImp = imp.value;
    const impRegistered = registeredList.length
        ? `<optgroup label="Chefes cadastrados">${registeredList.map(b => {
            const count = Array.isArray(b.mechanics) ? b.mechanics.length : 0;
            return `<option value="${esc(b.id)}">${esc(b.name || b.id)} — ${esc(b.id)} (${count} mec.)</option>`;
        }).join('')}</optgroup>`
        : '';
    const impStory = storyBosses.length
        ? `<optgroup label="Modo História">${storyBosses.map(s => {
            const count = Array.isArray(s.card.mechanics) ? s.card.mechanics.length : 0;
            return `<option value="${esc(storyRef(s.key))}">${esc(storyOptionLabel(s))} (${count} mec.)</option>`;
        }).join('')}</optgroup>`
        : '';
    imp.innerHTML = '<option value="">— escolha um chefe —</option>' + impRegistered + impStory;
    if (keepImp && valid.has(keepImp)) imp.value = keepImp;
}

function bossThumbHtml(b) {
    const src = safeImageUrl(b?.image);
    return src ? `<img src="${esc(src)}" alt="">` : esc(b?.icon || '👹');
}

function renderBossList() {
    const box = $('lista');
    if (!box) return;
    const registeredList = registeredBosses();
    const q = normalizeSearch($('buscaBoss').value).trim();
    const terms = q ? q.split(/\s+/) : [];
    const filtered = registeredList.filter(b => {
        if (!terms.length) return true;
        const hay = normalizeSearch([
            b.name, b.id, b.world, b.role, RARITY_LABELS[b.rarity] || b.rarity,
            ...(Array.isArray(b.types) ? b.types : [])
        ].join(' '));
        return terms.every(term => hay.includes(term));
    });
    $('count').textContent = `— ${q ? `${filtered.length} de ${registeredList.length}` : registeredList.length}`;
    const vazio = $('vazio');
    if (filtered.length) {
        vazio.hidden = true;
    } else {
        vazio.hidden = false;
        vazio.textContent = registeredList.length ? 'Nenhum chefe corresponde à busca.' : 'Nada cadastrado ainda.';
    }
    box.innerHTML = filtered.map(b => `<button type="button" class="boss-item${b.id === editingId ? ' is-active' : ''}" data-boss-id="${esc(b.id)}" title="Abrir ${esc(b.name || b.id)} para editar">
        <span class="bi-thumb">${bossThumbHtml(b)}</span>
        <span class="bi-main"><b>${esc(b.name || b.id)}</b><small>${esc(b.id)} · ${esc(b.world || '—')}</small></span>
        <span class="bi-meta">HP ${esc(String(b.hp ?? '—'))}<br>${(b.skills || []).length} hab · ${(b.mechanics || []).length} mec</span>
    </button>`).join('');
}

async function carregarChefesHistoria({ force = false } = {}) {
    if (storyLoaded && !force) return;
    try {
        const [chars, npcs] = await Promise.all([
            getCharacters().catch(() => ({ list: [] })),
            getNpcs().catch(() => ({ list: [] }))
        ]);
        const catalog = [...(chars?.list || []), ...(npcs?.list || [])];
        storyBosses = listStoryBosses(catalog, bossesList);
        storyLoaded = storyBosses.length > 0;
    } catch (err) {
        console.warn('[criador-boss] não consegui carregar os chefes do Modo História', err);
    }
}

async function carregarLista({ fresh = false, announce = false } = {}) {
    const btn = $('btnReload');
    if (btn) btn.disabled = true;
    try {
        let list = null;
        if (fresh) {
            try {
                const d = await import('../data/db.js');
                const freshList = fresh ? await d.loadChefes({ force: true }) : await d.loadChefes();
                const base = await getBosses();
                list = mergeBosses(base.list, freshList);
            } catch (err) {
                console.warn('[criador-boss] recarga direta falhou, usando catálogo em cache', err);
            }
        }
        if (!list) {
            const r = await getBosses();
            list = r.list || [];
        }
        bossesList = Array.isArray(list) ? list : [];
        await carregarChefesHistoria({ force: true });
        refreshBossSelectors();
        renderBossList();
        renderImportList();
        if (announce) setStatus('Lista de chefes recarregada.', 'ok');
    } catch (err) {
        console.error('[criador-boss] não consegui listar chefes', err);
        $('lista').innerHTML = '<div class="empty-state" style="color:#ffaaa5">Não consegui ler os chefes (o Boss Hunt usa o mesmo catálogo).</div>';
        $('vazio').hidden = true;
        $('count').textContent = '';
        if (announce) setStatus('Não consegui recarregar a lista.', 'bad');
    } finally {
        if (btn) btn.disabled = false;
    }
}

// ---------- carregar / novo chefe ----------
function resetChefe({ announce = false } = {}) {
    clearImageState();
    idManual = false;
    editingId = '';
    activeStoryKey = '';
    $('nome').value = '';
    $('id').value = '';
    $('world').value = CREATOR_WORLDS.some(w => w.id === 'midgard') ? 'midgard' : ($('world').options[0]?.value || '');
    $('bg').value = $('world').value ? `world-${$('world').value}` : '';
    $('role').value = 'Heroi';
    $('rarity').value = 'legendary';
    $('tier').value = 'boss';
    $('level').value = '1';
    $('order').value = '10';
    $('types').value = '';
    $('icon').value = '';
    $('npc').checked = true;
    $('boss').checked = true;
    $('desc').value = '';
    $('lore').value = '';
    $('hp').value = '250';
    $('maxHp').value = '250';
    $('atk').value = '6';
    $('crit').value = '5';
    $('eva').value = '5';
    $('phases').value = '';
    const radioDb = document.querySelector('input[name="imgmode"][value="db"]');
    const radioPath = document.querySelector('input[name="imgmode"][value="path"]');
    if (radioDb) radioDb.checked = true;
    if (radioPath) radioPath.checked = false;
    $('imagePath').value = '';
    $('imageFile').value = '';
    skills = [newSkillCard()];
    mechanics = [];
    $('existente').value = '';
    $('problems').hidden = true;
    $('problems').innerHTML = '';
    $('out').textContent = '—';
    syncImageUi();
    syncStoryLock();
    renderSkills();
    renderMechanics();
    renderImportList();
    renderBossList();
    setStatus(announce ? 'Novo chefe em branco. Preencha os dados e adicione habilidades.' : '', '');
}

function preencherChefe(b, { scroll = false, announce = true, optionValue = '', derivedId = false, statusText = '', storyKey = '' } = {}) {
    if (!b) return;
    clearImageState();
    activeStoryKey = storyKey || storyKeyOfBoss(b) || '';
    const displayId = activeStoryKey ? storyBossDocId(activeStoryKey) : (b.id || '');
    editingId = derivedId ? '' : displayId;
    idManual = !derivedId;
    $('nome').value = b.name || '';
    $('id').value = displayId;
    $('world').value = CREATOR_WORLDS.some(w => w.id === b.world) ? b.world : $('world').value;
    $('bg').value = b.bg || `world-${$('world').value}`;
    $('tier').value = b.tier || 'boss';
    $('rarity').value = ['normal', 'rare', 'epic', 'legendary'].includes(b.rarity) ? b.rarity : 'legendary';
    $('role').value = ROLE_OPTIONS.includes(b.role) ? b.role : 'Heroi';
    $('types').value = Array.isArray(b.types) ? b.types.join(', ') : '';
    $('icon').value = b.icon || '';
    $('order').value = b.order ?? 10;
    $('level').value = b.level ?? 1;
    $('npc').checked = b.npc !== false;
    $('boss').checked = b.boss !== false;
    $('hp').value = b.hp ?? 250;
    $('maxHp').value = b.maxHp ?? b.hp ?? 250;
    $('atk').value = b.atk ?? 6;
    $('crit').value = b.crit ?? 5;
    $('eva').value = b.eva ?? 5;
    $('phases').value = Array.isArray(b.phases) ? b.phases.join(', ') : '';
    $('desc').value = b.desc || '';
    $('lore').value = b.lore || '';

    const radioPath = document.querySelector('input[name="imgmode"][value="path"]');
    const radioDb = document.querySelector('input[name="imgmode"][value="db"]');
    if (radioPath) radioPath.checked = true;
    if (radioDb) radioDb.checked = false;
    $('imagePath').value = b.image || '';
    $('imageFile').value = '';

    skills = Array.isArray(b.skills) ? b.skills.map(skillCardFromBoss) : [];
    mechanics = Array.isArray(b.mechanics) ? b.mechanics.map(m => mechanicCardFromRaw(m)).filter(Boolean) : [];

    syncImageUi();
    syncStoryLock();
    renderSkills();
    renderMechanics();
    renderImportList();
    renderBossList();
    $('existente').value = optionValue || editingId;
    if (statusText) setStatus(statusText, '');
    else if (announce) setStatus(`Chefe "${b.name || b.id}" carregado para edição.`, '');
    tentar();
    if (scroll) $('secDados').scrollIntoView?.({ behavior: 'smooth', block: 'start' });
}

// Puxa um chefe do Modo História: se já existe versão salva no banco, carrega-a para
// edição; senão usa a ficha estática. Salvar grava no id fixo story_<chave> com storyKey,
// que o Modo História lê antes da definição em código (o json/bosses.json não muda).
function carregarStoryBoss(ref) {
    const entry = storyEntryByRef(ref);
    if (!entry) return;
    const saved = findStoryBossOverride(bossesList, entry.worldId, entry.n, entry.chapter);
    const base = saved ? cloneJson(saved) : entry.card;
    const name = saved?.name || entry.title || base.name || base.id;
    const draft = { ...base, name, id: storyBossDocId(entry.key), storyKey: entry.key };
    preencherChefe(draft, {
        scroll: true, announce: false, optionValue: storyRef(entry.key), storyKey: entry.key,
        statusText: saved
            ? `Versão personalizada de ${entry.title} carregada (${worldNameOf(entry.worldId)} · Cap. ${entry.chapter} · fase ${entry.n}). Salvar atualiza o Modo História.`
            : `Chefe do Modo História carregado: ${entry.title} (${worldNameOf(entry.worldId)} · Cap. ${entry.chapter} · fase ${entry.n}). Edite e salve para aplicar no Modo História.`
    });
}

// ---------- operações de habilidades / mecânicas ----------
function adicionarHabilidade() {
    skills.push(newSkillCard());
    renderSkills();
    schedulePreview();
    flashCard($('skills'), '.sk', skills.length - 1, true);
}

function handleSkillsClick(ev) {
    const t = ev.target;
    const actBtn = t.closest?.('[data-skill-act]');
    if (actBtn) {
        const si = Number(actBtn.dataset.si);
        const card = skills[si];
        if (!card) return;
        const act = actBtn.dataset.skillAct;
        let flashIdx = -1;
        if (act === 'up' && si > 0) {
            [skills[si - 1], skills[si]] = [skills[si], skills[si - 1]];
            flashIdx = si - 1;
        } else if (act === 'down' && si < skills.length - 1) {
            [skills[si], skills[si + 1]] = [skills[si + 1], skills[si]];
            flashIdx = si + 1;
        } else if (act === 'dup') {
            skills.splice(si + 1, 0, cloneJson(card));
            flashIdx = si + 1;
        } else if (act === 'del') {
            skills.splice(si, 1);
        } else return;
        renderSkills();
        schedulePreview();
        if (flashIdx >= 0) flashCard($('skills'), '.sk', flashIdx, act === 'dup');
        return;
    }
    if (handleAddFxClick(t)) return;
    handleFxClick(t);
}

function handleSkillsInput(ev) {
    const el = ev.target;
    if (!el || !el.matches) return;
    if (el.matches('[data-param]')) {
        const si = Number(el.dataset.si);
        const card = skills[si];
        const p = SKILL_PARAMS.find(x => x.key === el.dataset.param);
        if (!card || !p) return;
        card.vals[p.key] = readParamValue(p, el);
        refreshSkillCard(si);
        return;
    }
    if (el.matches('[data-skill-extra]')) {
        const si = Number(el.dataset.skillExtra);
        const card = skills[si];
        if (!card) return;
        setCardExtraText(card, el.value);
        const errEl = el.closest('.sk-adv')?.querySelector('.adv-err');
        if (errEl) errEl.textContent = card._extraError || '';
        refreshSkillCard(si);
        return;
    }
    handleFxInput(el);
}

function handleSkillsChange(ev) {
    const el = ev.target;
    if (!el || !el.matches) return;
    if (el.matches('[data-param]')) {
        const si = Number(el.dataset.si);
        const card = skills[si];
        const p = SKILL_PARAMS.find(x => x.key === el.dataset.param);
        if (!card || !p) return;
        card.vals[p.key] = readParamValue(p, el);
        if (el.tagName === 'SELECT' && p.key === 'type') {
            renderSkills();
            schedulePreview();
        } else {
            refreshSkillCard(si);
        }
        return;
    }
    if (el.matches('[data-skill-extra]')) return;
    handleFxChange(el);
}

function adicionarMecanica() {
    const type = $('mechTypeSel').value;
    if (!type) return;
    mechanics.push(newMechanicCard(type));
    renderMechanics();
    renderImportList();
    schedulePreview();
    flashCard($('mechanicsBox'), '.mech-card', mechanics.length - 1, true);
}

function handleMechanicsClick(ev) {
    const t = ev.target;
    const actBtn = t.closest?.('[data-mech-act]');
    if (actBtn) {
        const mi = Number(actBtn.dataset.mi);
        const card = mechanics[mi];
        if (!card) return;
        const act = actBtn.dataset.mechAct;
        let flashIdx = -1;
        if (act === 'up' && mi > 0) {
            [mechanics[mi - 1], mechanics[mi]] = [mechanics[mi], mechanics[mi - 1]];
            flashIdx = mi - 1;
        } else if (act === 'down' && mi < mechanics.length - 1) {
            [mechanics[mi], mechanics[mi + 1]] = [mechanics[mi + 1], mechanics[mi]];
            flashIdx = mi + 1;
        } else if (act === 'dup') {
            mechanics.splice(mi + 1, 0, cloneMechanicCard(card));
            flashIdx = mi + 1;
        } else if (act === 'del') {
            mechanics.splice(mi, 1);
        } else return;
        renderMechanics();
        renderImportList();
        schedulePreview();
        if (flashIdx >= 0) flashCard($('mechanicsBox'), '.mech-card', flashIdx, act === 'dup');
        return;
    }
    if (handleAddFxClick(t)) return;
    handleFxClick(t);
}

function handleMechanicsInput(ev) {
    const el = ev.target;
    if (!el || !el.matches) return;
    if (el.matches('[data-mech-field]')) {
        const mi = Number(el.dataset.mi);
        const card = mechanics[mi];
        const f = mechanicFields(card?.type).find(x => x.key === el.dataset.mechField);
        if (!card || !f) return;
        setMechanicField(card, f.key, readMechFieldValue(f, el));
        refreshMechanicDesc(mi);
        return;
    }
    if (el.matches('[data-mech-extra]')) {
        const mi = Number(el.dataset.mechExtra);
        const card = mechanics[mi];
        if (!card) return;
        setCardExtraText(card, el.value);
        const errEl = el.closest('.sk-adv')?.querySelector('.adv-err');
        if (errEl) errEl.textContent = card._extraError || '';
        refreshMechanicDesc(mi);
        return;
    }
    handleFxInput(el);
}

function handleMechanicsChange(ev) {
    const el = ev.target;
    if (!el || !el.matches) return;
    if (el.matches('[data-mech-field]')) {
        const mi = Number(el.dataset.mi);
        const card = mechanics[mi];
        const f = mechanicFields(card?.type).find(x => x.key === el.dataset.mechField);
        if (!card || !f) return;
        setMechanicField(card, f.key, readMechFieldValue(f, el));
        refreshMechanicDesc(mi);
        return;
    }
    if (el.matches('[data-mech-extra]')) return;
    handleFxChange(el);
}

function handleImportChipClick(ev) {
    const btn = ev.target.closest?.('[data-import-idx]');
    if (!btn) return;
    const src = bossRefMeta($('importBoss').value);
    const raw = src?.card?.mechanics?.[Number(btn.dataset.importIdx)];
    if (!raw) return;
    const existing = findMechanicIndexByRaw(raw);
    if (existing >= 0) {
        flashCard($('mechanicsBox'), '.mech-card', existing, true);
        setStatus(`"${mechanicMeta(raw.type).label}" já está no seu chefe.`, '');
        return;
    }
    const card = mechanicCardFromRaw(cloneJson(raw));
    if (!card) return;
    mechanics.push(card);
    renderMechanics();
    renderImportList();
    schedulePreview();
    flashCard($('mechanicsBox'), '.mech-card', mechanics.length - 1, true);
    setStatus(`✅ ${mechanicMeta(raw.type).label} importada de ${src.label}.`, 'ok');
}

function importarTodasMecanicas() {
    const src = bossRefMeta($('importBoss').value);
    const b = src?.card;
    if (!b) return;
    const list = Array.isArray(b.mechanics) ? b.mechanics : [];
    const current = new Set(mechanics.map(cardRawKey).filter(Boolean));
    const addedIdx = [];
    for (const raw of list) {
        const key = rawCardKey(raw);
        if (!key || current.has(key)) continue;
        const card = mechanicCardFromRaw(cloneJson(raw));
        if (!card) continue;
        mechanics.push(card);
        addedIdx.push(mechanics.length - 1);
        current.add(key);
    }
    if (!addedIdx.length) {
        setStatus('Todas as mecânicas desse chefe já estão no seu chefe.', '');
        return;
    }
    renderMechanics();
    renderImportList();
    schedulePreview();
    for (const idx of addedIdx) flashCard($('mechanicsBox'), '.mech-card', idx, false);
    const first = $('mechanicsBox')?.querySelectorAll('.mech-card')?.[addedIdx[0]];
    first?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
    setStatus(`✅ ${addedIdx.length} mecânica(s) importada(s) de ${src.label}.`, 'ok');
}

// ---------- efeitos (lógica compartilhada) ----------
function fxOwnerInfo(kind, index) {
    if (kind === 'skill') {
        const owner = skills[index];
        if (!owner) return null;
        if (!owner.vals) owner.vals = {};
        if (!Array.isArray(owner.vals.effects)) owner.vals.effects = [];
        return { owner, list: owner.vals.effects };
    }
    if (kind === 'mech') {
        const owner = mechanics[index];
        if (!owner) return null;
        if (!Array.isArray(owner.fx)) owner.fx = [];
        return { owner, list: owner.fx };
    }
    return null;
}

function ctxIndices(el) {
    const kind = el.dataset.ctx;
    const index = Number(kind === 'skill' ? el.dataset.si : el.dataset.mi);
    return { kind, index };
}

function markFxStructure(kind, owner) {
    if (kind === 'mech' && owner) owner._effectsTouched = true;
}

function renderFxOwner(kind) {
    if (kind === 'skill') {
        renderSkills();
    } else {
        renderMechanics();
        renderImportList();
    }
    schedulePreview();
}

function refreshFxOwner(kind, index) {
    if (kind === 'skill') refreshSkillCard(index);
    else refreshMechanicDesc(index);
}

function handleFxInput(el) {
    if (!el.matches?.('[data-fx-param]')) return;
    const { kind, index } = ctxIndices(el);
    const info = fxOwnerInfo(kind, index);
    const fi = Number(el.dataset.fi);
    const fx = info?.list?.[fi];
    const p = FX[fx?.type]?.p?.find(x => x.key === el.dataset.fxParam);
    if (!info || !fx || !p) return;
    if (!fx.vals) fx.vals = {};
    fx.vals[p.key] = readParamValue(p, el);
    const prev = el.closest('.fx-card')?.querySelector('.fx-preview');
    if (prev) prev.textContent = descOf(fx);
    refreshFxOwner(kind, index);
}

function handleFxChange(el) {
    if (el.matches?.('[data-fx-param]')) {
        const { kind, index } = ctxIndices(el);
        const info = fxOwnerInfo(kind, index);
        const fi = Number(el.dataset.fi);
        const fx = info?.list?.[fi];
        const p = FX[fx?.type]?.p?.find(x => x.key === el.dataset.fxParam);
        if (!info || !fx || !p) return;
        if (!fx.vals) fx.vals = {};
        fx.vals[p.key] = readParamValue(p, el);
        if (el.tagName === 'SELECT' || p.t === 'chk') renderFxOwner(kind);
        else refreshFxOwner(kind, index);
        return;
    }
    if (el.matches?.('[data-fx-type]')) {
        const { kind, index } = ctxIndices(el);
        const info = fxOwnerInfo(kind, index);
        const fi = Number(el.dataset.fi);
        const type = el.value;
        if (!info || !info.list[fi] || !FX[type]) return;
        info.list[fi] = newEffectCard(type);
        markFxStructure(kind, info.owner);
        renderFxOwner(kind);
    }
}

function handleAddFxClick(target) {
    const btn = target?.closest?.('[data-add-fx]');
    if (!btn) return false;
    const { kind, index } = ctxIndices(btn);
    const info = fxOwnerInfo(kind, index);
    if (!info) return true;
    const type = btn.closest('.fx-addbar')?.querySelector('[data-add-fx-sel]')?.value || 'vulnerable';
    if (!FX[type]) return true;
    info.list.push(newEffectCard(type));
    markFxStructure(kind, info.owner);
    renderFxOwner(kind);
    return true;
}

function handleFxClick(target) {
    const actBtn = target?.closest?.('[data-fx-act]');
    if (!actBtn) return false;
    const { kind, index } = ctxIndices(actBtn);
    const info = fxOwnerInfo(kind, index);
    const fi = Number(actBtn.dataset.fi);
    if (!info || !info.list[fi]) return true;
    const act = actBtn.dataset.fxAct;
    if (act === 'up' && fi > 0) {
        [info.list[fi - 1], info.list[fi]] = [info.list[fi], info.list[fi - 1]];
    } else if (act === 'down' && fi < info.list.length - 1) {
        [info.list[fi], info.list[fi + 1]] = [info.list[fi + 1], info.list[fi]];
    } else if (act === 'dup') {
        const copy = cloneJson(info.list[fi]);
        copy._rawId = nextUid('fx');
        info.list.splice(fi + 1, 0, copy);
    } else if (act === 'del') {
        info.list.splice(fi, 1);
    } else return true;
    markFxStructure(kind, info.owner);
    renderFxOwner(kind);
    return true;
}

// ---------- montar / validar / salvar ----------
function numField(id, fallback) {
    const raw = $(id).value.trim();
    if (raw === '') return fallback;
    const n = Number(raw);
    return Number.isFinite(n) ? n : raw;
}

function parsePhases() {
    const raw = $('phases').value.trim();
    if (!raw) return [];
    if (raw.startsWith('[')) {
        const arr = parseJsonField('Fases', raw);
        if (!Array.isArray(arr)) throw new Error('Fases precisa ser uma lista de números entre 0 e 1.');
        return arr;
    }
    return raw.split(',').map(x => x.trim()).filter(Boolean).map(x => Number(x));
}

const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== ''));

function montar() {
    const parsedMechanics = mechanics.map((card, i) => mechanicCardToRaw(card, `Mecânica ${i + 1}`));
    const phases = parsePhases();
    const types = $('types').value.split(',').map(s => s.trim()).filter(Boolean);
    const parsedSkills = skills.map((card, i) => skillCardToBoss(card, `Habilidade ${i + 1}`));
    const boss = {
        id: activeStoryKey ? storyBossDocId(activeStoryKey) : $('id').value.trim(),
        ...(activeStoryKey ? { storyKey: activeStoryKey } : {}),
        name: $('nome').value.trim(),
        npc: $('npc').checked,
        boss: $('boss').checked,
        tier: $('tier').value.trim() || 'boss',
        order: numField('order', 0),
        world: $('world').value,
        bg: $('bg').value.trim() || `world-${$('world').value}`,
        rarity: $('rarity').value,
        level: numField('level', 1),
        role: $('role').value,
        types,
        image: imageValue() || undefined,
        icon: $('icon').value.trim() || undefined,
        desc: $('desc').value.trim(),
        lore: $('lore').value.trim(),
        phases,
        hp: numField('hp', 0),
        maxHp: numField('maxHp', 0),
        atk: numField('atk', 0),
        crit: numField('crit', 0),
        eva: numField('eva', 0),
        mechanics: parsedMechanics,
        skills: parsedSkills
    };
    return clean(boss);
}

function validar(s) {
    const e = [], w = [];
    if (!s.name) e.push('Falta o nome do chefe.');
    if (!s.id) e.push('Falta o id.');
    else if (!/^[a-z0-9_]+$/.test(s.id)) e.push('O id só pode ter letras minúsculas, números e _.');
    if (!s.world) e.push('Escolha o mundo do chefe.');
    if (!Array.isArray(s.types) || !s.types.length) e.push('Informe pelo menos um tipo (ex.: Trevas).');
    if (!Array.isArray(s.skills) || !s.skills.length) e.push('O chefe precisa de pelo menos uma habilidade.');
    for (const [key, label] of [['hp', 'HP'], ['maxHp', 'HP máximo'], ['atk', 'ATK'], ['crit', 'Crítico'], ['eva', 'Esquiva'], ['level', 'Nível'], ['order', 'Ordem']]) {
        if (typeof s[key] !== 'number' || !Number.isFinite(s[key])) e.push(`${label} precisa ser um número.`);
    }
    if (Number.isFinite(s.hp) && s.hp <= 0) e.push('HP precisa ser maior que 0.');
    if (Number.isFinite(s.maxHp) && s.maxHp <= 0) e.push('HP máximo precisa ser maior que 0.');
    if (Array.isArray(s.phases)) {
        s.phases.forEach((p, i) => {
            if (!Number.isFinite(p) || p <= 0 || p >= 1) e.push(`Fase ${i + 1}: use uma fração entre 0 e 1 (ex.: 0.5).`);
        });
    } else e.push('Fases precisa ser uma lista de números.');
    if (!Array.isArray(s.mechanics)) e.push('Mecânicas precisa ser uma lista.');
    else {
        s.mechanics.forEach((d, i) => {
            if (!d || typeof d !== 'object' || Array.isArray(d)) { e.push(`Mecânica ${i + 1}: precisa ser um objeto.`); return; }
            if (!d.type) { e.push(`Mecânica ${i + 1}: falta o campo "type".`); return; }
            if (!MECHANICS[d.type]) { e.push(`Mecânica ${i + 1}: tipo desconhecido "${d.type}".`); return; }
            try { describeMechanic(d); } catch (err) { e.push(`Mecânica ${i + 1} ("${d.type}"): ${err?.message || err}`); }
        });
        if (!s.mechanics.length) w.push('Sem mecânicas: o chefe luta só com as habilidades.');
    }
    if (Array.isArray(s.skills)) {
        s.skills.forEach((sk, i) => {
            if (!sk || !sk.name) e.push(`Habilidade ${i + 1}: falta o nome.`);
            if (!Array.isArray(sk.skills) && !(Number.isFinite(Number(sk.cost)))) e.push(`Habilidade ${i + 1}: custo inválido.`);
        });
        if (s.skills.some(sk => sk && sk.type === 'dmg' && !(Number(sk.cost) > 0))) w.push('Habilidade de dano com custo 0: o chefe pode usá-la sem parar.');
    }
    const img = s.image || '';
    if (!img) e.push(usePath() ? 'Informe o caminho da imagem (ex.: img/bosses/nome.png).' : 'Envie o arquivo da imagem — ele vai para o imgbb.');
    else if (!safeImageUrl(img)) {
        if (/^http:\/\//i.test(img)) e.push('A imagem precisa usar https:// (links http:// não aparecem no jogo).');
        else if (/^blob:/i.test(img)) e.push('Esse link é temporário (blob:) e não funciona depois de salvar. Use "Enviar arquivo" ou um link https://.');
        else e.push('Link de imagem inválido. Use https://, um caminho "img/..." do projeto ou uma imagem em base64.');
    } else if (!usePath() && !/^https:\/\/(i\.ibb\.co|ibb\.co|[^/]*freeimage\.)/.test(img)) {
        w.push('A imagem não parece vir do imgbb/freeimage; confira se o envio terminou.');
    } else if (usePath() && !img.startsWith('data:') && !/^img\/|^https:\/\//.test(img)) {
        w.push('O caminho não começa com "img/" nem https:// — confira se está no projeto.');
    }
    if (!e.length) {
        if (activeStoryKey) {
            const entry = storyEntryByKey(activeStoryKey);
            w.push(`Versão do Modo História${entry ? ` (${entry.title})` : ''}: vale no mapa, no preview, na luta e nos prêmios da História; não entra no Boss Hunt.`);
        } else {
            w.push('Disponível no Boss Hunt e nas fases da Incursão (o banco sobrescreve o json/bosses.json pelo mesmo id).');
        }
    }
    return { e, w };
}

function mostrar(s, v) {
    $('out').textContent = s ? JSON.stringify(s, null, 2) : '—';
    const ok = v.e.length ? '' : (s ? `✅ Pronto para salvar. ${esc(s.name || s.id || 'O chefe')} ${activeStoryKey ? 'vai atualizar o chefe no Modo História.' : 'vai entrar no Boss Hunt e nas fases da Incursão.'}` : '');
    const rows = [
        ...v.e.map(x => `<div class="e">❌ ${esc(x)}</div>`),
        ...v.w.map(x => `<div class="w">⚠️ ${esc(x)}</div>`),
        ok ? `<div class="o">${ok}</div>` : ''
    ].filter(Boolean);
    const problemas = $('problems');
    problemas.innerHTML = rows.join('');
    problemas.hidden = !rows.length;
}

function tentar() {
    let s;
    try { s = montar(); }
    catch (err) {
        mostrar(null, { e: [err?.message || String(err)], w: [] });
        return null;
    }
    const v = validar(s);
    mostrar(s, v);
    return v.e.length ? null : s;
}

async function copiarJson() {
    const s = tentar();
    if (!s) {
        setStatus('Corrija os problemas antes de copiar o JSON.', 'bad');
        return;
    }
    try {
        await navigator.clipboard.writeText(JSON.stringify(s, null, 2));
        setStatus('📋 JSON copiado.', 'ok');
    } catch {
        document.querySelector('.preview-card details.sk-adv')?.setAttribute('open', '');
        setStatus('Não consegui copiar; abra "JSON gerado" e copie o texto.', 'bad');
    }
}

async function salvarChefe() {
    if (uploading) {
        setStatus('Aguarde o envio da imagem terminar…', '');
        return;
    }
    const s = tentar();
    if (!s) {
        setStatus('Corrija os problemas antes de salvar.', 'bad');
        return;
    }
    const btn = $('btnSalvar');
    btn.disabled = true;
    setStatus('Salvando no Firebase…', '');
    try {
        const d = await import('../data/db.js');
        const jaExiste = await d.chefeExists(s.id);
        const storySave = !!activeStoryKey;
        if ((jaExiste || bossesList.some(b => b.id === s.id)) && !confirm(
            storySave
                ? `Já existe uma versão salva de "${s.name || s.id}" no Modo História. Atualizar?`
                : `Já existe "${s.id}" no catálogo de chefes. Sobrescrever?`
        )) {
            setStatus('Não salvo (já existia).', '');
            return;
        }
        await d.saveChefe(s);
        // getBosses() é cacheado em catalog.js; mantemos a lista local em sincronia.
        const stored = cloneJson(s);
        const idx = bossesList.findIndex(b => b.id === stored.id);
        if (idx >= 0) bossesList[idx] = stored;
        else bossesList.push(stored);
        const savedStoryKey = activeStoryKey;
        editingId = stored.id;
        idManual = true;
        if (savedStoryKey) await carregarChefesHistoria({ force: true });
        refreshBossSelectors();
        $('existente').value = savedStoryKey ? storyRef(savedStoryKey) : stored.id;
        renderBossList();
        renderImportList();
        setStatus(savedStoryKey
            ? `✅ ${stored.name || stored.id} salvo e aplicado no Modo História (id: ${stored.id}).`
            : `✅ ${stored.name || stored.id} salvo no banco (id: ${stored.id}).`, 'ok');
    } catch (err) {
        console.error('[criador-boss]', err);
        setStatus('❌ ' + (err?.message || err), 'bad');
    } finally {
        btn.disabled = false;
    }
}

// ---------- eventos ----------
function bindEvents() {
    $('nome').addEventListener('input', () => {
        if (!idManual) $('id').value = autoBossId($('nome').value);
    });
    $('id').addEventListener('input', () => {
        idManual = $('id').value.trim().length > 0;
    });
    $('world').addEventListener('change', () => {
        const cur = $('bg').value.trim();
        if (!cur || /^world-/.test(cur)) $('bg').value = `world-${$('world').value}`;
    });
    $('secDados').addEventListener('input', schedulePreview);
    $('secDados').addEventListener('change', schedulePreview);
    $('secVisual').addEventListener('input', schedulePreview);
    $('secVisual').addEventListener('change', schedulePreview);

    document.querySelectorAll('input[name="imgmode"]').forEach(r => r.addEventListener('change', syncImageUi));
    $('imagePath').addEventListener('input', syncImageUi);
    $('imagePath').addEventListener('blur', () => {
        const v = $('imagePath').value.trim();
        if (v && !/^img\/|^https:\/\/|^data:/.test(v) && !v.startsWith('blob:')) {
            $('imagePath').value = v.startsWith('/') ? v.slice(1) : v;
        }
    });
    $('imageFile').addEventListener('change', handleImageFile);

    $('btnCarregar').addEventListener('click', () => {
        const ref = $('existente').value;
        if (!ref) { setStatus('Escolha um chefe acima para carregar.', ''); return; }
        if (isStoryRef(ref)) { carregarStoryBoss(ref); return; }
        const b = bossesList.find(x => x.id === ref);
        if (!b) { setStatus('Chefe não encontrado na lista. Recarregue a lista.', 'bad'); return; }
        preencherChefe(b);
    });
    $('btnNovo').addEventListener('click', () => resetChefe({ announce: true }));
    $('btnReload').addEventListener('click', () => carregarLista({ fresh: true, announce: true }));

    $('buscaBoss').addEventListener('input', renderBossList);
    $('lista').addEventListener('click', (ev) => {
        const btn = ev.target.closest?.('[data-boss-id]');
        if (!btn) return;
        const b = bossesList.find(x => x.id === btn.dataset.bossId);
        if (b) preencherChefe(b, { scroll: true });
    });

    $('importBoss').addEventListener('change', renderImportList);
    $('btnImportAll').addEventListener('click', importarTodasMecanicas);
    $('importList').addEventListener('click', handleImportChipClick);

    $('btnAddSkill').addEventListener('click', adicionarHabilidade);
    $('skills').addEventListener('input', handleSkillsInput);
    $('skills').addEventListener('change', handleSkillsChange);
    $('skills').addEventListener('click', handleSkillsClick);

    $('btnAddMech').addEventListener('click', adicionarMecanica);
    $('mechanicsBox').addEventListener('input', handleMechanicsInput);
    $('mechanicsBox').addEventListener('change', handleMechanicsChange);
    $('mechanicsBox').addEventListener('click', handleMechanicsClick);

    $('btnValidar').addEventListener('click', () => {
        const s = tentar();
        if (s) setStatus('✅ Validação concluída: pronto para salvar.', 'ok');
        else setStatus('❌ Encontrei problemas — veja a lista abaixo.', 'bad');
    });
    $('btnCopiar').addEventListener('click', copiarJson);
    $('btnSalvar').addEventListener('click', salvarChefe);
}

// ---------- inicialização ----------
const bossWorldOptions = (list) => list.map(w => `<option value="${esc(w.id)}">${esc(w.name)} (${esc(w.id)})</option>`).join('');
$('world').innerHTML = `<optgroup label="Mundos da história">${bossWorldOptions(WORLDS)}</optgroup>`
    + `<optgroup label="Versões alternativas">${bossWorldOptions(ALTERNATE_WORLDS)}</optgroup>`;
$('mechTypeSel').innerHTML = mechanicOptionsHtml();
bindEvents();
resetChefe();
carregarLista();
