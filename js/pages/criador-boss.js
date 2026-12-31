// js/pages/criador-boss.js — script da página pages/criador-boss.html.
// Cadastra chefes na coleção "chefes" do Firestore. Esses chefes entram no Boss Hunt
// e nas fases da Incursão via getBosses() (json/bosses.json + banco).
import { topbar, esc } from '../ui/meta-ui.js';
import { getBosses } from '../data/catalog.js';
import { WORLDS } from '../data/story-data.js';
import { requireAdmin } from '../data/cloud.js';
import { uploadToImgbb, IMGBB_LIMIT } from '../data/imgbb.js';
import { safeImageUrl } from '../ui/img.js';
import { MECHANICS, describeMechanic } from '../engine/mechanics.js';
import { normalize } from '../engine/effects.js';
import {
    FX, FX_OPTIONS, SKILL_PARAMS,
    isParamVisible, newFx, newSkillCard, skillCardFromRaw, skillCardToEngine,
    skillSummary, descOf, fxFromEffectRaw, parseJsonField, toEffect, defaultVals
} from './fx-catalog.js';

const $ = (id) => document.getElementById(id);

await requireAdmin();   // escrita no catálogo exige login + claim admin
$('top').innerHTML = topbar('criador-boss');

// ---------- id automático pelo nome ----------
const slug = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
let idManual = false;
$('nome').addEventListener('input', () => { if (!idManual) $('id').value = slug($('nome').value); });
$('id').addEventListener('input', () => { idManual = $('id').value.trim().length > 0; });

// ---------- mundo / fundo ----------
$('world').innerHTML = WORLDS.map(w => `<option value="${esc(w.id)}">${esc(w.name)} (${esc(w.id)})</option>`).join('');
$('world').value = 'midgard';
$('bg').value = 'world-midgard';
$('world').addEventListener('change', () => {
    const cur = $('bg').value.trim();
    if (!cur || /^world-/.test(cur)) $('bg').value = `world-${$('world').value}`;
});

// ---------- imagem: enviar arquivo para o imgbb ou caminho no projeto ----------
const preview = $('preview');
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
        console.error('[criador-boss] upload', err);
        window._imgUrl = '';
        st.textContent = '❌ Não consegui enviar a imagem para o imgbb: ' + (err.message || err); st.className = 'bad';
    } finally {
        if (seq === uploadSeq) uploading = false;
    }
    syncImageUi();
});

// ---------- habilidades (cartões de fx-catalog) ----------
// Campos que o cartão não edita (cooldown, channel, missingHp, vengeance...) ficam em
// `card.extra` e voltam iguais ao salvar. `critMult` deixa de ser "extra" para preservar
// valores antigos diferentes de 1.
const EXTRA_SKILL_KEYS = new Set([
    ...SKILL_PARAMS.map(p => p.key), 'effects'
]);
const cloneJson = (v) => JSON.parse(JSON.stringify(v));

// Efeito cru -> cartão da UI. Se o cartão não consegue representar o efeito (ex.: summon
// com buff em objeto) ou quebra ao remontar, guardamos o efeito cru no plano da skill.
function effectCardFromBoss(rawEffect) {
    if (!rawEffect || typeof rawEffect !== 'object') return null;
    const c = fxFromEffectRaw(rawEffect);
    if (!c) return null;
    try { toEffect(c.type, c.vals || {}); } catch { return null; }
    c.raw = cloneJson(rawEffect);
    return c;
}

// Junta o efeito gerado pelo cartão (já com edições do usuário) com os campos crus que
// o cartão não conhece/expõe (ex.: `aoe` em wound/stun/dispel, `atkPercent`/`target` no
// drain, `buff` em summon). O que o cartão expõe vence; o resto do cru é preservado.
function mergeEffectRaw(gen, raw) {
    if (!raw || raw.type !== gen.type) return gen;
    const out = cloneJson(gen);
    const d = FX[gen.type];
    const exposed = new Set((d?.p || []).map(p => p.key));
    if (gen.type === 'transform') ['intoMode', 'into'].forEach(k => exposed.add(k));
    if (gen.type === 'invoke') ['skillsMode', 'skills'].forEach(k => exposed.add(k));
    if (gen.type === 'transform_form') ['tickEffects', 'tickEveryMs', 'form'].forEach(k => exposed.add(k));
    let def = null;
    try { def = toEffect(gen.type, defaultVals(gen.type)); } catch { def = null; }
    for (const k of Object.keys(out)) {
        if (k === 'type' || k in raw) continue;
        if (exposed.has(k) && def && JSON.stringify(out[k]) === JSON.stringify(def[k])) delete out[k];
    }
    for (const [k, v] of Object.entries(raw)) {
        if (k === 'type') continue;
        if (k === 'target' && !exposed.has('target')) { out.target = cloneJson(v); continue; }
        if (!(k in out) && !exposed.has(k)) out[k] = cloneJson(v);
    }
    return out;
}

// Carrega uma skill crua para o cartão da UI preservando campos extras do motor
// (cooldown, channel, missingHp, vengeance...) e efeitos sem cartão dedicado/ordem original.
function skillCardFromBoss(raw) {
    const card = skillCardFromRaw({ ...(raw || {}), effects: [] }) || newSkillCard();
    const extra = {};
    for (const [k, v] of Object.entries(raw || {})) {
        if (!EXTRA_SKILL_KEYS.has(k)) extra[k] = v;
    }
    const rawEffects = Array.isArray(raw?.effects) ? raw.effects : [];
    const fx = [], plan = [];
    for (const e of rawEffects) {
        if (!e || typeof e !== 'object') continue;
        const c = effectCardFromBoss(e);
        if (c) {
            c._rawId = `e${fx.length}`;
            fx.push(c);
            plan.push({ card: c._rawId });
        } else {
            plan.push({ raw: cloneJson(e) });
        }
    }
    if (plan.length) extra._effectPlan = plan;
    card.extra = extra;
    card.vals.effects = fx;
    return card;
}

function skillCardToBoss(card, label) {
    const sk = skillCardToEngine(card, label);
    const extra = card.extra || {};
    for (const [k, v] of Object.entries(extra)) {
        if (k === '_rawEffects' || k === '_effectPlan' || v === undefined || v === null) continue;
        sk[k] = cloneJson(v);
    }
    if (Array.isArray(extra._rawEffects) && extra._rawEffects.length) {
        sk.effects = [...(sk.effects || []), ...cloneJson(extra._rawEffects)];
    }
    const cards = Array.isArray(card?.vals?.effects) ? card.vals.effects : [];
    const hasRaw = cards.some(c => c?.raw) || Array.isArray(extra._effectPlan);
    if (hasRaw) {
        const produced = [];
        for (const c of cards) {
            if (!c || !FX[c.type]) continue;
            let gen;
            try { gen = toEffect(c.type, c.vals || {}); } catch { continue; }
            const eff = c.raw ? mergeEffectRaw(gen, c.raw) : normalize(gen);
            produced.push({ card: c, eff });
        }
        const isSelfDamage = (c) => c?.type === 'damage' && String(c?.vals?.target) === 'self';
        const ordered = [
            ...produced.filter(x => !isSelfDamage(x.card)),
            ...produced.filter(x => isSelfDamage(x.card))
        ];
        const plan = Array.isArray(extra._effectPlan) ? extra._effectPlan : null;
        if (plan) {
            const byId = new Map();
            for (const x of produced) if (x.card._rawId) byId.set(x.card._rawId, x.eff);
            const keptIds = new Set();
            const out = [];
            for (const step of plan) {
                if (step && step.card && byId.has(step.card)) {
                    out.push(byId.get(step.card));
                    keptIds.add(step.card);
                } else if (step && step.raw) {
                    out.push(cloneJson(step.raw));
                }
            }
            // Cartões novos (sem _rawId) ou fora do plano entram no fim, respeitando o
            // ordenamento do motor (dano em si por último).
            for (const x of ordered) {
                if (!x.card._rawId || !keptIds.has(x.card._rawId)) {
                    if (!x.card._rawId || !plan.some(s => s && s.card === x.card._rawId)) out.push(x.eff);
                }
            }
            sk.effects = out;
        } else {
            sk.effects = ordered.map(x => x.eff);
        }
    }
    return sk;
}

let skills = [];

const inputAttrs = (attrs) => Object.entries(attrs).map(([k, v]) => `${k}="${esc(v)}"`).join(' ');

function paramFieldHtml(p, vals, attrs) {
    const v = vals?.[p.key];
    if (p.t === 'chk') {
        return `<label class="field-chk"><input type="checkbox" ${inputAttrs(attrs)} ${v ? 'checked' : ''}> ${esc(p.label)}</label>`;
    }
    if (p.t === 'sel') {
        const opts = (p.options || []).map(([k, label]) => `<option value="${esc(k)}"${String(v ?? p.def ?? '') === String(k) ? ' selected' : ''}>${esc(label)}</option>`).join('');
        return `<label>${esc(p.label)}<select ${inputAttrs(attrs)}>${opts}</select></label>`;
    }
    if (p.t === 'area') {
        return `<label>${esc(p.label)}<textarea ${inputAttrs(attrs)} placeholder="${esc(p.placeholder || '')}">${esc(v ?? p.def ?? '')}</textarea></label>`;
    }
    if (p.t === 'num') {
        return `<label>${esc(p.label)}<input type="number" step="any" ${inputAttrs(attrs)} value="${esc(v ?? p.def ?? '')}" placeholder="${esc(p.placeholder || '')}"></label>`;
    }
    return `<label>${esc(p.label)}<input type="text" ${inputAttrs(attrs)} value="${esc(v ?? p.def ?? '')}" placeholder="${esc(p.placeholder || '')}"></label>`;
}

function effectCardHtml(card, si, fi) {
    const type = card?.type || 'vulnerable';
    const vals = card?.vals || {};
    const d = FX[type];
    const options = Object.entries(FX).map(([k, def]) =>
        `<option value="${esc(k)}"${k === type ? ' selected' : ''}>${esc(def.label || k)}</option>`).join('');
    const fields = d ? d.p.filter(p => !p.group && p.t !== 'fxlist' && isParamVisible(p, vals)).map(p =>
        paramFieldHtml(p, vals, { 'data-fx-param': p.key, 'data-si': si, 'data-fi': fi })).join('') : '';
    let prev = '';
    try { prev = descOf(card); } catch (err) { prev = '⚠️ ' + (err.message || err); }
    return `<div class="fx-card" data-fi="${fi}">
        <div class="fx-head">
            <b>Efeito ${fi + 1}</b>
            <button class="ghost" type="button" data-remove-fx="${fi}" data-si="${si}">Remover</button>
        </div>
        <label>Tipo do efeito<select data-fx-type data-si="${si}" data-fi="${fi}">${options}</select></label>
        <div class="fx-fields">${fields || '<span class="hint">Sem parâmetros extras para este tipo.</span>'}</div>
        <div class="fx-preview" data-fx-preview="${si}:${fi}">${esc(prev)}</div>
    </div>`;
}

function skillCardHtml(card, si) {
    const vals = card?.vals || {};
    const fields = SKILL_PARAMS
        .filter(p => p.key !== 'effects' && isParamVisible(p, vals))
        .map(p => paramFieldHtml(p, vals, { 'data-param': p.key, 'data-si': si }))
        .join('');
    const effects = Array.isArray(vals.effects) ? vals.effects : [];
    let sum = '';
    try { sum = skillSummary(card); } catch (err) { sum = '⚠️ ' + (err.message || err); }
    return `<div class="skill-card" data-si="${si}">
        <div class="skill-head">
            <b>Habilidade ${si + 1}</b>
            <button class="ghost" type="button" data-remove-skill="${si}">Remover</button>
        </div>
        <div class="skill-summary" data-skill-summary="${si}">${esc(sum)}</div>
        <div class="skill-fields">${fields}</div>
        <div class="effects-head">
            <b>Efeitos da habilidade (${effects.length})</b>
            <span class="fx-addbar">
                <select class="fx-add-sel" data-add-fx-sel="${si}">${FX_OPTIONS}</select>
                <button class="ghost" type="button" data-add-fx="${si}">➕ Adicionar efeito</button>
            </span>
        </div>
        <div class="skill-effects">${effects.map((fx, fi) => effectCardHtml(fx, si, fi)).join('')}</div>
    </div>`;
}

function renderSkills() {
    const box = $('skills');
    if (!skills.length) {
        box.innerHTML = '<p class="hint">Nenhuma habilidade ainda. Todo chefe precisa de pelo menos uma.</p>';
        return;
    }
    box.innerHTML = skills.map((card, si) => skillCardHtml(card, si)).join('');
}

function refreshSkillPreview(si) {
    const card = skills[si];
    if (!card) return;
    const sum = document.querySelector(`[data-skill-summary="${si}"]`);
    if (sum) {
        try { sum.textContent = skillSummary(card); } catch (err) { sum.textContent = '⚠️ ' + (err.message || err); }
    }
}

function refreshFxPreview(si, fi) {
    const card = skills[si]?.vals?.effects?.[fi];
    if (!card) return;
    const prev = document.querySelector(`[data-fx-preview="${si}:${fi}"]`);
    if (prev) {
        try { prev.textContent = descOf(card); } catch (err) { prev.textContent = '⚠️ ' + (err.message || err); }
    }
    refreshSkillPreview(si);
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

$('skills').addEventListener('input', (ev) => {
    const el = ev.target;
    if (el.matches('[data-param]')) {
        const card = skills[Number(el.dataset.si)];
        const p = SKILL_PARAMS.find(x => x.key === el.dataset.param);
        if (!card || !p) return;
        card.vals[p.key] = readParamValue(p, el);
        refreshSkillPreview(Number(el.dataset.si));
    } else if (el.matches('[data-fx-param]')) {
        const si = Number(el.dataset.si), fi = Number(el.dataset.fi);
        const fx = skills[si]?.vals?.effects?.[fi];
        const p = FX[fx?.type]?.p?.find(x => x.key === el.dataset.fxParam);
        if (!fx || !p) return;
        fx.vals[p.key] = readParamValue(p, el);
        refreshFxPreview(si, fi);
    }
});

$('skills').addEventListener('change', (ev) => {
    const el = ev.target;
    if (el.matches('[data-param]')) {
        const card = skills[Number(el.dataset.si)];
        const p = SKILL_PARAMS.find(x => x.key === el.dataset.param);
        if (!card || !p) return;
        card.vals[p.key] = readParamValue(p, el);
        renderSkills();
    } else if (el.matches('[data-fx-param]')) {
        const si = Number(el.dataset.si), fi = Number(el.dataset.fi);
        const fx = skills[si]?.vals?.effects?.[fi];
        const p = FX[fx?.type]?.p?.find(x => x.key === el.dataset.fxParam);
        if (!fx || !p) return;
        fx.vals[p.key] = readParamValue(p, el);
        renderSkills();
    } else if (el.matches('[data-fx-type]')) {
        const si = Number(el.dataset.si), fi = Number(el.dataset.fi);
        const list = skills[si]?.vals?.effects;
        if (!Array.isArray(list) || !list[fi]) return;
        const type = el.value;
        if (!FX[type]) return;
        list[fi] = newFx(type);
        renderSkills();
    }
});

$('skills').addEventListener('click', (ev) => {
    const add = ev.target.closest('[data-add-fx]');
    if (add) {
        const si = Number(add.dataset.addFx);
        const card = skills[si];
        if (!card) return;
        const bar = add.closest('.fx-addbar');
        const type = bar?.querySelector('[data-add-fx-sel]')?.value || 'vulnerable';
        if (!FX[type]) return;
        card.vals.effects ||= [];
        card.vals.effects.push(newFx(type));
        renderSkills();
        return;
    }
    const rmFx = ev.target.closest('[data-remove-fx]');
    if (rmFx) {
        const si = Number(rmFx.dataset.si), fi = Number(rmFx.dataset.removeFx);
        const list = skills[si]?.vals?.effects;
        if (!Array.isArray(list)) return;
        list.splice(fi, 1);
        renderSkills();
        return;
    }
    const rmSk = ev.target.closest('[data-remove-skill]');
    if (rmSk) {
        const si = Number(rmSk.dataset.removeSkill);
        skills.splice(si, 1);
        renderSkills();
    }
});

$('btnAddSkill').onclick = () => { skills.push(newSkillCard()); renderSkills(); };

// ---------- mecânicas do chefe (JSON validado contra MECHANICS) ----------
function mechanicsInfo() {
    const raw = $('mechanics').value.trim() || '[]';
    let parsed;
    try { parsed = parseJsonField('Mecânicas', raw); }
    catch (err) { return { list: [], errors: [err.message], parsed: null }; }
    if (parsed == null) return { list: [], errors: [], parsed: [] };
    if (!Array.isArray(parsed)) return { list: [], errors: ['Mecânicas precisa ser uma lista JSON, ex.: [ { "type": "phase", ... } ].'], parsed: null };
    const errors = [], list = [];
    parsed.forEach((d, i) => {
        if (!d || typeof d !== 'object' || Array.isArray(d)) { errors.push(`Mecânica ${i + 1}: precisa ser um objeto.`); return; }
        if (!d.type) { errors.push(`Mecânica ${i + 1}: falta o campo "type".`); return; }
        if (!MECHANICS[d.type]) { errors.push(`Mecânica ${i + 1}: tipo desconhecido "${d.type}".`); return; }
        let desc = '';
        try { desc = describeMechanic(d) || ''; }
        catch (err) { errors.push(`Mecânica ${i + 1} ("${d.type}"): ${err.message || err}`); return; }
        list.push({ d, desc });
    });
    return { list, errors, parsed };
}

function renderMechanicsPreview() {
    const info = mechanicsInfo();
    $('mechanicsHelp').textContent = 'Tipos registrados: ' + Object.keys(MECHANICS).sort().join(', ');
    const html = [
        ...info.errors.map(x => `<div class="e">❌ ${esc(x)}</div>`),
        ...info.list.map(x => `<div class="o"><b>${esc(x.d.type)}</b>${x.d.banner ? ` · ${esc(x.d.banner)}` : ''} — ${esc(x.desc || '')}</div>`)
    ].join('');
    $('mechanicsPreview').innerHTML = html || '<span class="hint">Nenhuma mecânica. Use [] se não houver.</span>';
    return info;
}
$('mechanics').addEventListener('input', renderMechanicsPreview);

// ---------- montar / validar ----------
const imageValue = () => {
    if (!usePath()) return window._imgUrl || '';
    const v = $('imagePath').value.trim();
    return v.startsWith('/') && !v.startsWith('//') ? v.slice(1) : v;
};
const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== ''));

const numField = (id, fallback) => {
    const raw = $(id).value.trim();
    if (raw === '') return fallback;
    const n = Number(raw);
    return Number.isFinite(n) ? n : raw;
};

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

function montar() {
    const mechanics = parseJsonField('Mecânicas', $('mechanics').value.trim() || '[]') ?? [];
    const phases = parsePhases();
    const types = $('types').value.split(',').map(s => s.trim()).filter(Boolean);
    const boss = {
        id: $('id').value.trim(),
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
        mechanics,
        skills: skills.map((card, i) => skillCardToBoss(card, `Habilidade ${i + 1}`))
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
    if (!Array.isArray(s.mechanics)) e.push('Mecânicas precisa ser uma lista JSON.');
    else {
        s.mechanics.forEach((d, i) => {
            if (!d || typeof d !== 'object' || Array.isArray(d)) { e.push(`Mecânica ${i + 1}: precisa ser um objeto.`); return; }
            if (!d.type) { e.push(`Mecânica ${i + 1}: falta o campo "type".`); return; }
            if (!MECHANICS[d.type]) { e.push(`Mecânica ${i + 1}: tipo desconhecido "${d.type}".`); return; }
            try { describeMechanic(d); } catch (err) { e.push(`Mecânica ${i + 1} ("${d.type}"): ${err.message || err}`); }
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
    const mech = mechanicsInfo();
    if (mech.errors.length) e.push(...mech.errors.filter(x => !e.includes(x)));
    if (!e.length) w.push('Disponível no Boss Hunt e nas fases da Incursão (o banco sobrescreve o json/bosses.json pelo mesmo id).');
    return { e, w };
}

function mostrar(s, v) {
    $('out').textContent = s ? JSON.stringify(s, null, 2) : '—';
    const ok = v.e.length ? '' : s && s.skills && s.skills.length
        ? `✅ Pronto para salvar. ${esc(s.name)} vai entrar no Boss Hunt e nas fases da Incursão.`
        : '';
    $('problems').innerHTML = [
        ...v.e.map(x => `<div class="e">❌ ${esc(x)}</div>`),
        ...v.w.map(x => `<div class="w">⚠️ ${esc(x)}</div>`),
        ok ? `<div class="o">${ok}</div>` : ''
    ].join('');
}

function tentar() {
    let s;
    try { s = montar(); }
    catch (err) {
        const msg = err?.message || String(err);
        renderMechanicsPreview();
        mostrar(null, { e: [msg], w: [] });
        return null;
    }
    const v = validar(s);
    renderMechanicsPreview();
    mostrar(s, v);
    return v.e.length ? null : s;
}
$('btnValidar').onclick = tentar;

$('btnCopiar').onclick = async () => {
    const s = tentar(); if (!s) return;
    try {
        await navigator.clipboard.writeText(JSON.stringify(s, null, 2));
        $('status').textContent = 'JSON copiado.'; $('status').className = 'ok';
    } catch {
        $('status').textContent = 'Não consegui copiar; selecione o texto abaixo.'; $('status').className = 'bad';
    }
};

$('btnSalvar').onclick = async () => {
    const st0 = $('status');
    if (uploading) { st0.textContent = 'Aguarde o envio da imagem terminar…'; st0.className = ''; return; }
    const s = tentar(); if (!s) return;
    const st = $('status'), btn = $('btnSalvar');
    btn.disabled = true; st.textContent = 'Salvando no Firebase…'; st.className = '';
    try {
        const d = await import('../data/db.js');
        const jaExiste = await d.chefeExists(s.id);
        if ((jaExiste || bossesList.some(b => b.id === s.id)) && !confirm(`Já existe "${s.id}" no catálogo de chefes. Sobrescrever?`)) {
            st.textContent = 'Não salvo (já existia).'; return;
        }
        await d.saveChefe(s);
        st.textContent = `✅ ${s.name} salvo no banco (id: ${s.id}).`; st.className = 'ok';
        await carregarLista();
    } catch (err) {
        console.error('[criador-boss]', err);
        st.textContent = '❌ ' + (err.message || err); st.className = 'bad';
    } finally { btn.disabled = false; }
};

// ---------- lista o que já existe / carregar chefe ----------
let bossesList = [];

function preencherChefe(b) {
    if (!b) return;
    $('nome').value = b.name || '';
    $('id').value = b.id || '';
    idManual = !!b.id;
    $('world').value = WORLDS.some(w => w.id === b.world) ? b.world : $('world').value;
    $('bg').value = b.bg || `world-${$('world').value}`;
    $('tier').value = b.tier || 'boss';
    $('rarity').value = b.rarity || 'legendary';
    $('role').value = b.role || 'Heroi';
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
    $('mechanics').value = JSON.stringify(Array.isArray(b.mechanics) ? b.mechanics : [], null, 2);

    // imagem: caminho direto para preservar a do JSON/banco
    window._imgUrl = ''; window._objectUrl = '';
    const radioPath = document.querySelector('input[name="imgmode"][value="path"]');
    const radioDb = document.querySelector('input[name="imgmode"][value="db"]');
    if (radioPath) radioPath.checked = true;
    if (radioDb) radioDb.checked = false;
    $('imagePath').value = b.image || '';
    $('imageFile').value = '';
    syncImageUi();

    skills = Array.isArray(b.skills) ? b.skills.map(skillCardFromBoss) : [];
    renderSkills();
    renderMechanicsPreview();
    tentar();
}

async function carregarLista() {
    try {
        const r = await getBosses();
        bossesList = r.list || [];
        $('count').textContent = `— ${bossesList.length}`;
        $('vazio').hidden = bossesList.length > 0;
        const sel = $('existente');
        const keep = sel.value;
        sel.innerHTML = '<option value="">— novo chefe —</option>'
            + bossesList.map(b => `<option value="${esc(b.id)}">${esc(b.name || b.id)} (${esc(b.id)})</option>`).join('');
        if (keep && bossesList.some(b => b.id === keep)) sel.value = keep;
        $('lista').innerHTML = bossesList.map(b => `<div><b>${esc(b.name || b.id)}</b> — ${esc(b.world || '—')} · HP ${esc(String(b.hp ?? '—'))} · ${(b.skills || []).length} skill(s) <small style="color:var(--dim)">(${esc(b.id)})</small></div>`).join('');
    } catch (err) {
        console.warn('[criador-boss] não consegui listar', err);
        $('lista').innerHTML = '<span style="color:#ff7675">Não consegui ler os chefes (o Boss Hunt usa o mesmo catálogo).</span>';
    }
}

$('btnCarregar').onclick = () => {
    const id = $('existente').value;
    if (!id) { $('status').textContent = 'Escolha um chefe na lista para carregar.'; $('status').className = ''; return; }
    const b = bossesList.find(x => x.id === id);
    if (!b) return;
    preencherChefe(b);
    $('status').textContent = `Chefe "${b.name || b.id}" carregado para edição.`; $('status').className = '';
};
$('btnReload').onclick = carregarLista;

renderSkills();
renderMechanicsPreview();
carregarLista();
