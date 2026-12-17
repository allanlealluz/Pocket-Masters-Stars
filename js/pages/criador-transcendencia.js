// js/pages/criador-transcendencia.js — editor da ficha manual de Transcendência.
// Lê o catálogo, salva a ficha em `transcendencias` (Firestore) e também gera o
// objeto para colar em js/data/transcendence-data.js. O upload de imagem vai para o imgbb.
import { topbar, esc } from '../ui/meta-ui.js';
import { getCharacters } from '../data/catalog.js';
import { jogaveis } from '../core/acquisition.js';
import { rarityKey, RARITY_LABEL } from '../core/progression.js';
import { imgSrc } from '../ui/img.js';
import { requireAdmin } from '../data/cloud.js';
import { uploadToImgbb, IMGBB_LIMIT } from '../data/imgbb.js';
import { saveTranscendence } from '../data/db.js';
import { getTranscendenceDef, loadTranscendenceDefsFromDb } from '../data/transcendence-data.js';
import { normalize } from '../engine/effects.js';
import {
    FX, FX_OPTIONS, toEffect, fxFromEffectRaw, newFx, descOf, isSelfDmg,
    SKILL_PARAMS, newSkillCard, skillSummary, invokePreviewHtml, isParamVisible,
    resolveFxCard, resolveFxList, resolveFxParent
} from './fx-catalog.js';

const $ = (id) => document.getElementById(id);
const MAX_UPS = 10;
const BUFF_FIELDS = [
    ['hpPct', 'Vida %'],
    ['atkPct', 'ATQ %'],
    ['critPct', 'CRIT %'],
    ['crit', 'CRIT +'],
    ['eva', 'ESQ +']
];

// Todos os efeitos do criador principal (catálogo compartilhado em fx-catalog.js), inclusive
// os aninhados (`fxlist`), sem limite artificial de efeitos por habilidade.
const FX_TYPES = FX;

// Estrelas do Despertar: posições em % do mapa e valor padrão.
const STAR_BUFFS = [
    { key: 'hpPct', label: 'Vida %', icon: '❤️', suffix: '%', def: 20, x: 15, y: 35 },
    { key: 'crit', label: 'Crítico +', icon: '✦', suffix: '', def: 5, x: 33, y: 72 },
    { key: 'atkPct', label: 'Ataque %', icon: '⚔️', suffix: '%', def: 20, x: 51, y: 40 },
    { key: 'critPct', label: 'Crítico %', icon: '🎯', suffix: '%', def: 10, x: 69, y: 72 },
    { key: 'eva', label: 'Esquiva +', icon: '💨', suffix: '', def: 5, x: 85, y: 28 }
];
const starValues = Object.fromEntries(STAR_BUFFS.map(s => [s.key, s.def]));
const activeStars = ['hpPct', 'atkPct'];

let catalog = [];
let currentChar = null;
let titleManual = false;
let seq = 0;
let generated = null;
let loadToken = 0;

const slug = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
const numOf = (el) => {
    const n = Number(el?.value);
    return Number.isFinite(n) ? n : 0;
};
const fmtNum = (n) => Number.isInteger(Number(n)) ? String(Number(n)) : String(Math.round(Number(n) * 100) / 100);
const signed = (n) => `${Number(n) >= 0 ? '+' : ''}${fmtNum(n)}`;

const setStatus = (msg, cls = '') => {
    $('status').textContent = msg;
    $('status').className = cls;
};

await requireAdmin();   // ferramenta de cadastro: mesma regra dos outros criadores
$('top').innerHTML = topbar('criador-transcendencia');

// ---------- personagem escolhido ----------
function renderCharCard() {
    const sprite = $('charSprite');
    if (!currentChar) {
        sprite.src = imgSrc(null);
        sprite.alt = '';
        $('charMeta').innerHTML = '<span class="muted">Escolha um personagem para puxar sprite, atributos e habilidades.</span>';
        $('charStats').innerHTML = '';
        $('charSkills').innerHTML = '';
        return;
    }
    const c = currentChar;
    sprite.src = imgSrc(c);
    sprite.alt = `Sprite de ${c.name}`;
    const rk = rarityKey(c.rarity);
    const types = Array.isArray(c.types) ? c.types : (c.type ? [c.type] : []);
    const pills = [];
    if (c.rarity) pills.push(`<span class="pill">${esc(RARITY_LABEL[rk] || c.rarity)}</span>`);
    types.forEach(t => pills.push(`<span class="pill">${esc(t)}</span>`));
    pills.push(`<span class="pill">${(c.skills || []).length} habilidade(s)</span>`);
    $('charMeta').innerHTML = pills.join('');
    $('charSkills').innerHTML = (c.skills || []).map(s =>
        `<span class="skill-pill">${esc(s.name || 'Habilidade')} <small>${esc(s.cost ?? 0)} energia</small></span>`
    ).join('');
}

function selectCharacter() {
    currentChar = catalog.find(c => c.id === $('charId').value) || null;
    titleManual = false;
    if (!titleManual) $('title').value = currentChar ? `Transcendência do ${currentChar.name}` : '';
    renderCharCard();
    populateSkillSelects();
    updateSummary();
    if (currentChar) {
        loadSavedFor(currentChar.id).catch(err => {
            console.error('[criador-transcendencia] ficha salva', err);
            setStatus('❌ ' + (err?.message || err), 'bad');
        });
    }
}

$('charId').addEventListener('change', selectCharacter);
$('title').addEventListener('input', () => {
    titleManual = $('title').value.trim().length > 0;
});

// ---------- melhorias ----------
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
    const buffInputs = BUFF_FIELDS.map(([key, label]) =>
        `<label class="mini">${label}<input class="b-${key}" type="number" step="1" placeholder="0"></label>`
    ).join('');
    el.innerHTML = `
        <div class="up-head">
            <b class="up-title">Melhoria</b>
            <div class="up-head-right">
                <span class="up-summary"></span>
                <button type="button" class="rm" title="Remover melhoria">remover</button>
            </div>
        </div>
        <div class="row">
            <div class="block grow"><label>Nome da melhoria</label><input class="u-label" placeholder="Ex.: Agulhas Aprimoradas"></div>
            <div class="block"><label>Tipo</label>
                <select class="u-type">
                    <option value="stat">Buff de atributo</option>
                    <option value="skill">Mudar habilidade</option>
                </select></div>
            <div class="block sm"><label>Poeira ✨</label><input class="u-dust" type="number" min="0" step="1" value="0"></div>
            <div class="block sm"><label>Cristal 💠</label><input class="u-crystal" type="number" min="0" step="1" value="0"></div>
        </div>
        <div class="u-stat">
            <div class="buff-grid">${buffInputs}</div>
            <details class="adv">
                <summary>Buffs avançados (JSON)</summary>
                <textarea class="u-adv" placeholder='{"atkPct":5}'></textarea>
            </details>
        </div>
        <div class="u-skill" hidden>
            <div class="row">
                <div class="block grow"><label>Habilidade do personagem</label><select class="s-skill"><option value="">— escolha um personagem —</option></select></div>
                <div class="block grow"><label>Novo nome da habilidade (opcional)</label><input class="s-name" placeholder="Deixe vazio para manter o nome"></div>
            </div>
            <div class="skill-orig"></div>
            <div class="row">
                <div class="block sm"><label>Custo</label><input class="s-cost" type="number" min="0" step="1" value="0"></div>
                <div class="block sm"><label>Multiplicador</label><input class="s-mult" type="number" min="0" step="0.01" value="0"></div>
                <div class="block sm"><label>Golpes</label><input class="s-hits" type="number" min="0" step="1" value="0"></div>
                <div class="block sm"><label>Crítico +</label><input class="s-critBonus" type="number" step="1" value="0"></div>
                <label class="check"><input class="s-aoe" type="checkbox"> Em área (AOE)</label>
            </div>
            <div class="fx-list"></div>
        </div>
        <label>Descrição (opcional)</label>
        <input class="u-desc" placeholder="Ex.: +5% de ataque.">
    `;
    box.appendChild(el);
    el.__fx = [];
    // A linha nova nasce depois da escolha do personagem: precisa das habilidades reais
    // já no seletor, senão "Mudar habilidade" fica sem opções.
    if (currentChar) el.querySelector('.s-skill').innerHTML = skillOptionsHtml();
    syncUps();
    updateSummary();
}

function syncUps() {
    const rows = [...$('upgrades').children];
    rows.forEach((row, idx) => {
        row.querySelector('.up-title').textContent = `Melhoria ${idx + 1}`;
        const isSkill = row.querySelector('.u-type').value === 'skill';
        row.querySelector('.u-stat').hidden = isSkill;
        row.querySelector('.u-skill').hidden = !isSkill;
    });
    $('upCount').textContent = `${rows.length}/${MAX_UPS}`;
    $('addUp').disabled = rows.length >= MAX_UPS;
}

function skillOptionsHtml(selected = '') {
    const skills = currentChar?.skills || [];
    if (!skills.length) return '<option value="">— escolha um personagem —</option>';
    return skills.map((s, i) =>
        `<option value="${i}"${String(i) === String(selected) ? ' selected' : ''}>${esc(s.name || `Habilidade ${i + 1}`)}</option>`
    ).join('');
}

function populateSkillSelects() {
    document.querySelectorAll('#upgrades .s-skill').forEach(sel => {
        // Sem preservar o índice antigo: ele pertencia ao personagem anterior.
        sel.innerHTML = skillOptionsHtml();
        const row = sel.closest('.up-item');
        if (row && row.querySelector('.u-type').value === 'skill') fillSkillRow(row);
    });
}

function fillSkillRow(row) {
    const skills = currentChar?.skills || [];
    const raw = row.querySelector('.s-skill').value;
    const idx = raw === '' ? NaN : Number(raw);
    const sk = Number.isInteger(idx) ? skills[idx] : null;
    const orig = row.querySelector('.skill-orig');
    row.__fx = [];
    if (!sk) {
        row.querySelector('.fx-list').innerHTML = '';
        row.querySelector('.s-cost').value = 0;
        row.querySelector('.s-mult').value = 0;
        row.querySelector('.s-hits').value = 0;
        row.querySelector('.s-critBonus').value = 0;
        row.querySelector('.s-aoe').checked = false;
        if (row.querySelector('.s-name')) row.querySelector('.s-name').value = '';
        orig.textContent = currentChar
            ? 'Esse personagem não tem habilidades cadastradas.'
            : 'Escolha um personagem para puxar as habilidades.';
        return;
    }
    // Nome atual como ponto de partida: editar aqui renomeia a habilidade (ex.: "Agulha paralisante").
    if (row.querySelector('.s-name')) row.querySelector('.s-name').value = sk.name || '';
    row.querySelector('.s-cost').value = sk.cost ?? 0;
    row.querySelector('.s-mult').value = sk.mult ?? 0;
    row.querySelector('.s-hits').value = sk.hits ?? 0;
    row.querySelector('.s-critBonus').value = sk.critBonus ?? 0;
    row.querySelector('.s-aoe').checked = !!sk.aoe;
    const parts = [`custo ${sk.cost ?? 0}`, `mult ${sk.mult ?? 0}`, `${sk.hits ?? 0} golpe(s)`];
    if (sk.aoe) parts.push('AOE');
    if (sk.critBonus) parts.push(`crítico +${sk.critBonus}`);
    const origFx = (sk.effects || []).map(e => e?.type).filter(Boolean);
    if (origFx.length) parts.push(`efeitos: ${origFx.join(', ')}`);
    orig.innerHTML = `Original: <b>${esc(sk.name)}</b> · ${esc(parts.join(' · '))}`;
    renderRowFx(row);
}

// ---------- editor de efeitos (catálogo completo, com fxlist aninhado) ----------
// Cada melhoria de habilidade guarda a lista de cartões em `row.__fx`:
//   { type: 'vulnerable', vals: { duration: '5', ... } }   (e `vals.tick_effects` = mesma estrutura)
// O caminho de um cartão é "0" na raiz ou "0/tick_effects/1" dentro de uma lista aninhada.
// Os resolvedores de caminho (resolveFxCard/List/Parent) vêm do catálogo compartilhado.

function fxParamHtml(row, p, v, cardPath) {
    if (p.group) return `<div class="fx-group"><span class="fx-group-title">${esc(p.label)}</span></div>`;
    const at = `data-fxpath="${esc(cardPath)}" data-fxkey="${esc(p.key)}"`;
    const hint = p.placeholder ? `<small class="pm-hint">${esc(p.placeholder)}</small>` : '';
    const req = p.req ? ' <span class="req">*</span>' : '';
    if (p.t === 'fxlist') {
        return `<div class="fx-sublist-wrap">
            <span class="fx-sublist-title">${esc(p.label)}${req}</span>
            <div class="fxlist fx-sublist">${fxListHtml(row, `${cardPath}/${p.key}`)}</div>
        </div>`;
    }
    if (p.t === 'skills') {
        return `<div class="fx-sublist-wrap fx-skills-wrap">
            <span class="fx-sublist-title">${esc(p.label)}${req}</span>
            <p class="fx-owner-note">Cada cartão abaixo é uma habilidade própria da invocação. Abra o cartão para definir custo, tipo, dano/cura, efeitos e quando ela pode ser usada.</p>
            <div class="fxlist fx-sublist">${fxSkillsListHtml(row, `${cardPath}/${p.key}`)}</div>
        </div>`;
    }
    if (p.t === 'chk') return `<label class="mini chk-fx"><input type="checkbox" ${at} ${v ? 'checked' : ''}> ${esc(p.label)}</label>`;
    if (p.t === 'sel') {
        const options = (p.options || []).map(([k, l]) =>
            `<option value="${esc(k)}"${String(k) === String(v ?? '') ? ' selected' : ''}>${esc(l)}</option>`
        ).join('');
        return `<label class="mini">${esc(p.label)}${req}<select ${at}>${options}</select>${hint}</label>`;
    }
    if (p.t === 'area') {
        const text = v == null ? '' : (typeof v === 'string' ? v : JSON.stringify(v, null, 2));
        return `<label class="mini fx-wide">${esc(p.label)}${req}<textarea ${at} rows="3" placeholder="${esc(p.placeholder || '')}">${esc(text)}</textarea>${hint}</label>`;
    }
    if (p.t === 'txt') {
        return `<label class="mini">${esc(p.label)}${req}<input ${at} value="${esc(v ?? '')}" placeholder="${esc(p.placeholder || '')}">${hint}</label>`;
    }
    return `<label class="mini">${esc(p.label)}${req}<input type="number" step="any" ${at} value="${esc(v ?? '')}" placeholder="${esc(p.placeholder || '')}">${hint}</label>`;
}

function skillCardHtml(row, card, cardPath) {
    const params = SKILL_PARAMS
        .filter(p => isParamVisible(p, card.vals || {}))
        .map(p => fxParamHtml(row, p, card.vals?.[p.key], cardPath)).join('');
    return `<div class="fx-row fx-skill-card" data-fxrow="${esc(cardPath)}">
        <div class="fx-head">
            <b>🧩 ${esc(card.vals?.name || 'Habilidade própria')}</b>
            <span class="fx-card-btns">
                <button type="button" class="fx-mv" data-fxmv="${esc(cardPath)}:-1" title="Subir">↑</button>
                <button type="button" class="fx-mv" data-fxmv="${esc(cardPath)}:1" title="Descer">↓</button>
                <button type="button" class="fx-rm" data-fxrm="${esc(cardPath)}" title="Remover">×</button>
            </span>
        </div>
        <div class="fx-skill-summary" data-fxsummary="${esc(cardPath)}">${esc(skillSummary(card))}</div>
        ${params ? `<div class="fx-fields">${params}</div>` : ''}
    </div>`;
}

function fxCardHtml(row, card, cardPath) {
    if (card.isSkill) return skillCardHtml(row, card, cardPath);
    const d = FX_TYPES[card.type] || { icon: '❓', label: card.type || 'desconhecido', p: [] };
    const params = (d.p || [])
        .filter(p => isParamVisible(p, card.vals || {}))
        .map(p => fxParamHtml(row, p, card.vals?.[p.key], cardPath)).join('');
    const preview = card.type === 'invoke'
        ? `<div class="fx-preview" data-fxpreview="${esc(cardPath)}">${invokePreviewHtml(card.vals || {}, currentChar?.skills || null)}</div>`
        : '';
    return `<div class="fx-row fx-card ${isSelfDmg(card) ? 'self-dmg' : ''}" data-fxrow="${esc(cardPath)}">
        <div class="fx-head">
            <b>${d.icon || ''} ${esc(d.label || card.type)}</b>
            <span class="fx-card-btns">
                <button type="button" class="fx-mv" data-fxmv="${esc(cardPath)}:-1" title="Subir">↑</button>
                <button type="button" class="fx-mv" data-fxmv="${esc(cardPath)}:1" title="Descer">↓</button>
                <button type="button" class="fx-rm" data-fxrm="${esc(cardPath)}" title="Remover">×</button>
            </span>
        </div>
        ${d.hint ? `<div class="fx-hint">${esc(d.hint)}</div>` : ''}
        ${params ? `<div class="fx-fields">${params}</div>` : ''}
        ${preview}
        <div class="fx-desc" data-fxdesc="${esc(cardPath)}">${esc(descOf(card))}</div>
    </div>`;
}

function fxListHtml(row, listPath) {
    const list = resolveFxList(row.__fx || (row.__fx = []), listPath);
    const cards = list.length
        ? list.map((card, i) => fxCardHtml(row, card, listPath ? `${listPath}/${i}` : `${i}`)).join('')
        : '<p class="fx-empty">Nenhum efeito ainda. Escolha um acima e clique em "+ Adicionar efeito".</p>';
    return cards + `<div class="fx-addbar">
        <select class="fx-add-sel" aria-label="Tipo de efeito">${FX_OPTIONS}</select>
        <button type="button" class="add-fx" data-fxadd="${esc(listPath)}">+ Adicionar efeito</button>
    </div>`;
}

function fxSkillsListHtml(row, listPath) {
    const list = resolveFxList(row.__fx || (row.__fx = []), listPath);
    const cards = list.length
        ? list.map((card, i) => fxCardHtml(row, card, `${listPath}/${i}`)).join('')
        : '<p class="fx-empty">Nenhuma habilidade própria ainda. Sem nenhuma, a invocação cai no golpe básico.</p>';
    return cards + `<div class="fx-addbar">
        <button type="button" class="add-fx" data-fxaddskill="${esc(listPath)}">+ Adicionar habilidade própria</button>
    </div>`;
}

function renderRowFx(row) {
    const box = row?.querySelector('.fx-list');
    if (!box) return;
    if (!Array.isArray(row.__fx)) row.__fx = [];
    box.innerHTML = fxListHtml(row, '');
}

function refreshFxUi(row) {
    const box = row?.querySelector('.fx-list');
    if (!box) return;
    box.querySelectorAll('[data-fxsummary]').forEach(el => {
        const card = resolveFxCard(row.__fx, el.dataset.fxsummary);
        if (card?.isSkill) el.textContent = skillSummary(card);
    });
    box.querySelectorAll('[data-fxdesc]').forEach(el => {
        const card = resolveFxCard(row.__fx, el.dataset.fxdesc);
        if (!card || card.isSkill) return;
        el.textContent = descOf(card);
        const rowEl = el.closest('.fx-row');
        if (rowEl) rowEl.classList.toggle('self-dmg', isSelfDmg(card));
    });
    box.querySelectorAll('[data-fxpreview]').forEach(el => {
        const card = resolveFxCard(row.__fx, el.dataset.fxpreview);
        if (card && card.type === 'invoke') el.innerHTML = invokePreviewHtml(card.vals || {}, currentChar?.skills || null);
    });
}

function onFxFieldChange(ev) {
    const el = ev.target.closest?.('[data-fxpath][data-fxkey]');
    if (!el) return false;
    const row = el.closest('.up-item');
    if (!row) return false;
    const card = resolveFxCard(row.__fx, el.dataset.fxpath);
    if (!card) return false;
    if (!card.vals) card.vals = {};
    const key = el.dataset.fxkey;
    card.vals[key] = el.type === 'checkbox' ? el.checked : el.value;
    // Selects e checkboxes mudam a visibilidade dos campos e o resumo; texto/número só
    // atualizam descrições e prévias (sem perder o foco do campo).
    if (ev.type === 'change' && (el.tagName === 'SELECT' || el.type === 'checkbox')) renderRowFx(row);
    else refreshFxUi(row);
    updateSummary();
    return true;
}

// Custo da habilidade que recebe o efeito: dentro de um cartão de habilidade da invocação
// vale o custo dessa habilidade própria; nos demais casos, o custo da habilidade da ficha.
function rowCostForFxList(row, listPath) {
    const segs = String(listPath || '').split('/');
    if (segs.length >= 2) {
        const key = segs[segs.length - 1];
        const parent = resolveFxCard(row.__fx || [], segs.slice(0, -1).join('/'));
        if (parent?.isSkill && key === 'effects') return numOf({ value: parent.vals?.cost });
    }
    return numOf(row.querySelector('.s-cost'));
}

function readSimpleBuffs(row) {
    const out = {};
    for (const [key] of BUFF_FIELDS) {
        const v = numOf(row.querySelector(`.b-${key}`));
        if (v) out[key] = v;
    }
    return out;
}

function readRowBuffs(row) {
    const out = readSimpleBuffs(row);
    const advEl = row.querySelector('.u-adv');
    if (advEl && advEl.value.trim()) {
        try {
            const o = JSON.parse(advEl.value);
            if (o && typeof o === 'object' && !Array.isArray(o)) Object.assign(out, o);
        } catch { /* o erro detalhado aparece ao gerar */ }
    }
    return out;
}

function updateSummary() {
    const rows = [...$('upgrades').children];
    const total = { hpPct: 0, atkPct: 0, critPct: 0, crit: 0, eva: 0 };
    let dust = Math.max(0, Math.floor(numOf($('awDust'))));
    let crystals = Math.max(0, Math.floor(numOf($('awCrystal'))));

    rows.forEach(row => {
        const type = row.querySelector('.u-type').value;
        const parts = [];
        if (type === 'stat') {
            const b = readRowBuffs(row);
            for (const key of Object.keys(total)) total[key] += Number(b[key]) || 0;
            if (b.hpPct) parts.push(`${signed(b.hpPct)}% HP`);
            if (b.atkPct) parts.push(`${signed(b.atkPct)}% ATQ`);
            if (b.critPct) parts.push(`${signed(b.critPct)}% CRIT`);
            if (b.crit) parts.push(`${signed(b.crit)} CRIT`);
            if (b.eva) parts.push(`${signed(b.eva)} ESQ`);
        } else {
            const rawSkill = row.querySelector('.s-skill').value;
            const sk = rawSkill === '' ? null : currentChar?.skills?.[Number(rawSkill)];
            if (sk) {
                const newName = row.querySelector('.s-name')?.value.trim() || '';
                parts.push(newName && newName !== sk.name ? `✏️ ${sk.name} → ${newName}` : `✏️ ${sk.name}`);
            }
            const fx = Array.isArray(row.__fx) ? row.__fx.length : 0;
            if (fx) parts.push(`${fx} efeito(s)`);
        }
        row.querySelector('.up-summary').textContent = parts.join(' · ');
        dust += Math.max(0, Math.floor(numOf(row.querySelector('.u-dust'))));
        crystals += Math.max(0, Math.floor(numOf(row.querySelector('.u-crystal'))));
    });

    for (const key of activeStars) total[key] += Number(starValues[key]) || 0;

    $('totalCost').textContent = `Custo total: ${dust} ✨ + ${crystals} 💠`;

    if (!currentChar) {
        $('charStats').innerHTML = '';
        return;
    }
    const c = currentChar;
    const baseHp = Number(c.maxHp ?? c.hp) || 0;
    const baseAtk = Number(c.atk) || 0;
    const baseCrit = Number(c.crit) || 0;
    const baseEva = Number(c.eva) || 0;
    const hp = Math.max(1, Math.round(baseHp * (1 + total.hpPct / 100)));
    const atk = Math.max(1, Math.round(baseAtk * (1 + total.atkPct / 100)));
    let crit = baseCrit + total.crit;
    if (total.critPct) crit = Math.round(crit * (1 + total.critPct / 100));
    const eva = baseEva + total.eva;
    const bonus = [];
    if (total.hpPct) bonus.push(`${signed(total.hpPct)}% HP`);
    if (total.atkPct) bonus.push(`${signed(total.atkPct)}% ATQ`);
    if (total.critPct) bonus.push(`${signed(total.critPct)}% CRIT`);
    if (total.crit) bonus.push(`${signed(total.crit)} CRIT`);
    if (total.eva) bonus.push(`${signed(total.eva)} ESQ`);
    $('charStats').innerHTML = `
        <div class="stat-line"><span class="stat-chip">Base: ❤️ <b>${baseHp}</b> · ⚔️ <b>${baseAtk}</b> · 🎯 <b>${baseCrit}</b> · 💨 <b>${baseEva}</b></span></div>
        <div class="stat-line"><span class="stat-chip after">Com a Transcendência: ❤️ <b>${hp}</b> · ⚔️ <b>${atk}</b> · 🎯 <b>${crit}</b> · 💨 <b>${eva}</b></span></div>
        <div class="bonus-line">${bonus.length ? `Bônus ativos: ${esc(bonus.join(' · '))}` : 'Nenhum bônus de atributo ativo ainda.'}</div>
    `;
}

$('addUp').addEventListener('click', addUpgrade);

$('upgrades').addEventListener('change', (ev) => {
    if (onFxFieldChange(ev)) return;
    if (ev.target.matches('.u-type')) {
        const row = ev.target.closest('.up-item');
        if (ev.target.value === 'skill') fillSkillRow(row);
        syncUps();
        updateSummary();
    } else if (ev.target.matches('.s-skill')) {
        fillSkillRow(ev.target.closest('.up-item'));
        updateSummary();
    }
});

$('upgrades').addEventListener('input', (ev) => {
    if (onFxFieldChange(ev)) return;
    updateSummary();
});

$('upgrades').addEventListener('click', (ev) => {
    const rm = ev.target.closest('.rm');
    if (rm) {
        rm.closest('.up-item')?.remove();
        syncUps();
        updateSummary();
        return;
    }
    const addSkillBtn = ev.target.closest('[data-fxaddskill]');
    if (addSkillBtn) {
        const row = addSkillBtn.closest('.up-item');
        if (!row) return;
        const list = resolveFxList(row.__fx || (row.__fx = []), addSkillBtn.dataset.fxaddskill || '');
        list.push(newSkillCard());
        renderRowFx(row);
        updateSummary();
        return;
    }
    const addBtn = ev.target.closest('[data-fxadd]');
    if (addBtn) {
        const row = addBtn.closest('.up-item');
        if (!row) return;
        const listPath = addBtn.dataset.fxadd || '';
        const list = resolveFxList(row.__fx || (row.__fx = []), listPath);
        const sel = addBtn.closest('.fx-addbar')?.querySelector('.fx-add-sel');
        const type = sel?.value || 'vulnerable';
        const def = FX_TYPES[type];
        // Mesma regra do criador principal: efeito com custo mínimo só entra em skill que paga.
        const cost = rowCostForFxList(row, listPath);
        if (def?.minCost && cost < def.minCost) {
            setStatus(`Efeito "${def.label}" exige habilidade de custo ≥ ${def.minCost}E. Ajuste o custo da habilidade primeiro.`, 'bad');
            return;
        }
        list.push(newFx(type));
        renderRowFx(row);
        updateSummary();
        return;
    }
    const fxRm = ev.target.closest('[data-fxrm]');
    if (fxRm) {
        const row = fxRm.closest('.up-item');
        if (!row) return;
        const target = resolveFxParent(row.__fx || [], fxRm.dataset.fxrm);
        if (target) target.list.splice(target.index, 1);
        renderRowFx(row);
        updateSummary();
        return;
    }
    const fxMv = ev.target.closest('[data-fxmv]');
    if (fxMv) {
        const row = fxMv.closest('.up-item');
        if (!row) return;
        const [path, dir] = fxMv.dataset.fxmv.split(':');
        const target = resolveFxParent(row.__fx || [], path);
        if (!target) return;
        const k = target.index + Number(dir);
        if (k < 0 || k >= target.list.length) return;
        [target.list[target.index], target.list[k]] = [target.list[k], target.list[target.index]];
        renderRowFx(row);
        updateSummary();
        return;
    }
});

// ---------- Despertar (lista de bônus) ----------
function buildStarList() {
    $('starList').innerHTML = STAR_BUFFS.map(s => `
        <div class="star-row" data-key="${s.key}">
            <button type="button" class="star-toggle" data-key="${s.key}">
                <span class="dot-ico">${s.icon}</span><span>${esc(s.label)}</span>
            </button>
            <label class="star-val">
                <input class="aw-buff" data-key="${s.key}" type="number" step="1" value="${s.def}">
                <span>${esc(s.suffix)}</span>
            </label>
        </div>`).join('');
    syncStars();
}

function syncStars() {
    const active = new Set(activeStars);
    document.querySelectorAll('#starList .star-row').forEach(row => {
        const key = row.dataset.key;
        const on = active.has(key);
        row.classList.toggle('on', on);
        row.querySelector('.star-toggle').setAttribute('aria-pressed', on ? 'true' : 'false');
        const input = row.querySelector('.aw-buff');
        input.value = starValues[key];
        input.disabled = !on;
    });
}

function toggleStar(key) {
    const i = activeStars.indexOf(key);
    if (i >= 0) activeStars.splice(i, 1);
    else activeStars.push(key);
    syncStars();
    updateSummary();
}

$('starList').addEventListener('click', (ev) => {
    const btn = ev.target.closest('.star-toggle');
    if (btn) toggleStar(btn.dataset.key);
});
$('starList').addEventListener('input', (ev) => {
    if (ev.target.matches('.aw-buff')) {
        starValues[ev.target.dataset.key] = numOf(ev.target);
        updateSummary();
    }
});

$('awDust').addEventListener('input', updateSummary);
$('awCrystal').addEventListener('input', updateSummary);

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

// ---------- ficha salva (Firestore) ----------
function addFxFromData(skillRow, rawFx) {
    try {
        const card = fxFromEffectRaw(rawFx);
        if (!card) return false;
        if (!Array.isArray(skillRow.__fx)) skillRow.__fx = [];
        skillRow.__fx.push(card);
        return true;
    } catch (err) {
        console.warn('[criador-transcendencia] efeito salvo não reconhecido', rawFx, err);
        return false;
    }
}

function fillUpgradeRow(row, up) {
    if (!row || !up) return;
    row.querySelector('.u-label').value = up.label || '';
    const type = up.type === 'skill' ? 'skill' : 'stat';
    row.querySelector('.u-type').value = type;
    row.querySelector('.u-dust').value = Math.max(0, Math.floor(Number(up.cost?.stardust) || 0));
    row.querySelector('.u-crystal').value = Math.max(0, Math.floor(Number(up.cost?.crystals) || 0));
    row.querySelector('.u-desc').value = up.desc || '';

    const buffs = up.buffs && typeof up.buffs === 'object' ? up.buffs : {};
    for (const [key] of BUFF_FIELDS) {
        const input = row.querySelector(`.b-${key}`);
        if (input) input.value = buffs[key] ?? '';
    }
    const extra = Object.fromEntries(Object.entries(buffs).filter(([k]) => !BUFF_FIELDS.some(([f]) => f === k)));
    row.querySelector('.u-adv').value = Object.keys(extra).length ? JSON.stringify(extra) : '';

    if (type === 'skill') {
        const skill = up.skill && typeof up.skill === 'object' ? up.skill : {};
        let idx = currentChar?.skills?.findIndex(s => s.name === skill.match?.name) ?? -1;
        if (idx < 0 && Number.isInteger(Number(skill.match?.index))) idx = Number(skill.match.index);
        const sel = row.querySelector('.s-skill');
        sel.innerHTML = skillOptionsHtml(idx >= 0 ? idx : '');
        if (idx < 0) sel.selectedIndex = -1;  // ficha sem correspondência por nome: não finge ser a 1ª skill
        fillSkillRow(row);                   // puxa os valores originais da habilidade
        if (idx >= 0 && skill.set && typeof skill.set === 'object') {
            for (const key of ['cost', 'mult', 'hits', 'critBonus']) {
                if (skill.set[key] !== undefined) row.querySelector(`.s-${key}`).value = skill.set[key];
            }
            if (skill.set.aoe !== undefined) row.querySelector('.s-aoe').checked = !!skill.set.aoe;
            if (typeof skill.set.name === 'string') row.querySelector('.s-name').value = skill.set.name;
        }
        for (const fx of Array.isArray(skill.addEffects) ? skill.addEffects : []) addFxFromData(row, fx);
        renderRowFx(row);
    }
    syncUps();
}

function applyDefToForm(def) {
    titleManual = true;
    $('title').value = def.name || (currentChar ? `Transcendência do ${currentChar.name}` : '');
    $('upgrades').innerHTML = '';
    seq = 0;
    const ups = Array.isArray(def.upgrades) ? def.upgrades.slice(0, MAX_UPS) : [];
    ups.forEach(up => {
        addUpgrade();
        fillUpgradeRow($('upgrades').lastElementChild, up);
    });
    while ($('upgrades').children.length < MAX_UPS) addUpgrade();

    const aw = def.awaken && typeof def.awaken === 'object' ? def.awaken : {};
    $('awDust').value = Math.max(0, Math.floor(Number(aw.cost?.stardust) || 0));
    $('awCrystal').value = Math.max(0, Math.floor(Number(aw.cost?.crystals) || 0));
    $('awName').value = aw.displayName || '';
    $('awImage').value = aw.image || '';
    setPreview(aw.image || '');

    const buffs = aw.buffs && typeof aw.buffs === 'object' ? aw.buffs : {};
    const known = new Set(STAR_BUFFS.map(s => s.key));
    for (const s of STAR_BUFFS) starValues[s.key] = s.def;
    activeStars.splice(0, activeStars.length, ...Object.keys(buffs).filter(k => known.has(k)));
    for (const key of activeStars) starValues[key] = Number(buffs[key]) || 0;
    syncStars();
    syncUps();
    updateSummary();
}

function resetFormForChar() {
    titleManual = false;
    $('title').value = currentChar ? `Transcendência do ${currentChar.name}` : '';
    $('upgrades').innerHTML = '';
    seq = 0;
    for (let i = 0; i < MAX_UPS; i++) addUpgrade();
    for (const s of STAR_BUFFS) starValues[s.key] = s.def;
    activeStars.splice(0, activeStars.length, 'hpPct', 'atkPct');
    $('awDust').value = 40;
    $('awCrystal').value = 30;
    $('awName').value = '';
    $('awImage').value = '';
    setPreview('');
    syncStars();
    updateSummary();
}

async function loadSavedFor(charId, { force = false } = {}) {
    if (!charId) return;
    const token = ++loadToken;
    setStatus('Buscando ficha salva no Firebase…');
    const { source } = await loadTranscendenceDefsFromDb({ force });
    if (token !== loadToken) return;          // o usuário trocou de personagem enquanto carregava
    const def = getTranscendenceDef(charId);
    if (def) {
        applyDefToForm(def);
        setStatus(`✅ Ficha carregada${source === 'database' ? ' do Firebase' : ' do arquivo local'}.`, 'ok');
    } else {
        resetFormForChar();
        if (source === 'database') setStatus('Nenhuma ficha salva para este personagem. Preencha e salve.');
        else setStatus('Firebase indisponível e sem ficha local. Preencha e tente salvar.', 'bad');
    }
}

$('btnReload').addEventListener('click', async () => {
    const id = $('charId').value;
    if (!id) { setStatus('Escolha o personagem antes de recarregar.', 'bad'); return; }
    $('btnReload').disabled = true;
    try { await loadSavedFor(id, { force: true }); }
    catch (err) { console.error('[criador-transcendencia] recarregar', err); setStatus('❌ ' + (err?.message || err), 'bad'); }
    finally { $('btnReload').disabled = false; }
});

$('btnSave').addEventListener('click', async () => {
    const { def, errs } = montar();
    if (errs.length) { setStatus('❌ ' + errs.join(' · '), 'bad'); return; }
    $('btnSave').disabled = true;
    setStatus('Salvando no Firebase…');
    try {
        await saveTranscendence(def);
        generated = def;
        $('out').textContent = '// Salvo em transcendencias. Cópia para TRANSCENDENCE_DEFS:\n'
            + JSON.stringify(def, null, 2) + ',';
        await loadTranscendenceDefsFromDb({ force: true });
        setStatus('✅ Ficha salva no Firebase.', 'ok');
    } catch (err) {
        console.error('[criador-transcendencia] salvar', err);
        const msg = String(err?.code || err?.message || err);
        setStatus(/permission-denied/i.test(msg)
            ? '❌ Sem permissão: publique as regras do Firestore (firebase deploy --only firestore:rules).'
            : '❌ ' + msg, 'bad');
    } finally {
        $('btnSave').disabled = false;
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

    const rows = [...$('upgrades').children];
    if (rows.length !== MAX_UPS) errs.push(`Cadastre exatamente ${MAX_UPS} melhorias (agora há ${rows.length}).`);
    const seen = new Set();
    const upgrades = rows.map((row, idx) => {
        const label = row.querySelector('.u-label').value.trim();
        if (!label) errs.push(`Melhoria ${idx + 1}: falta o nome.`);
        let id = slug(label) || `t${idx + 1}`;
        if (seen.has(id)) id = `${id}_${idx + 1}`;
        seen.add(id);

        const type = row.querySelector('.u-type').value;
        const up = {
            id,
            label: label || `Melhoria ${idx + 1}`,
            type,
            cost: {
                stardust: Math.max(0, Math.floor(numOf(row.querySelector('.u-dust')))),
                crystals: Math.max(0, Math.floor(numOf(row.querySelector('.u-crystal'))))
            }
        };
        const desc = row.querySelector('.u-desc').value.trim();
        if (desc) up.desc = desc;

        if (type === 'stat') {
            const buffs = readSimpleBuffs(row);
            const advText = row.querySelector('.u-adv').value.trim();
            if (advText) {
                const adv = parseObj(advText, `Melhoria ${idx + 1} (buffs avançados)`, errs);
                Object.assign(buffs, adv);
            }
            if (!Object.keys(buffs).length) errs.push(`Melhoria ${idx + 1}: informe ao menos um buff (ou use o JSON avançado).`);
            up.buffs = buffs;
        } else {
            const rawSkill = row.querySelector('.s-skill').value;
            const sk = rawSkill === '' ? null : currentChar?.skills?.[Number(rawSkill)];
            if (!sk) {
                errs.push(`Melhoria ${idx + 1}: escolha uma habilidade do personagem.`);
            } else {
                const set = {
                    cost: Math.max(0, Math.floor(numOf(row.querySelector('.s-cost')))),
                    mult: Math.max(0, numOf(row.querySelector('.s-mult'))),
                    hits: Math.max(0, Math.floor(numOf(row.querySelector('.s-hits')))),
                    critBonus: numOf(row.querySelector('.s-critBonus')),
                    aoe: row.querySelector('.s-aoe').checked
                };
                // Novo nome: opcional. O `match` continua no nome ORIGINAL, senão a ficha
                // não acha mais a habilidade nas próximas aplicações.
                const newName = row.querySelector('.s-name')?.value.trim() || '';
                const renamed = !!newName && newName !== sk.name;
                if (renamed) set.name = newName;
                const addEffects = [];
                const cards = Array.isArray(row.__fx) ? row.__fx : [];
                cards.forEach((card, fxIdx) => {
                    const def = FX_TYPES[card.type];
                    const lbl = def?.label || card.type || 'efeito';
                    if (!def) {
                        errs.push(`Melhoria ${idx + 1}, efeito ${fxIdx + 1}: efeito desconhecido "${card.type}".`);
                        return;
                    }
                    if (def.minCost && set.cost < def.minCost) {
                        errs.push(`Melhoria ${idx + 1}, efeito ${fxIdx + 1} (${lbl}): exige custo de habilidade ≥ ${def.minCost}E.`);
                        return;
                    }
                    if (def.dmgOnly && sk.type !== 'dmg') {
                        errs.push(`Melhoria ${idx + 1}, efeito ${fxIdx + 1} (${lbl}): só funciona em habilidade de Dano.`);
                        return;
                    }
                    try {
                        const e = toEffect(card.type, card.vals || {});
                        normalize(e);                 // o motor valida o efeito antes de salvar
                        addEffects.push(e);
                    } catch (err) {
                        errs.push(`Melhoria ${idx + 1}, efeito ${fxIdx + 1} (${lbl}): ${err.message}`);
                    }
                });
                const changed = renamed
                    || set.cost !== (Number(sk.cost) || 0)
                    || set.mult !== (Number(sk.mult) || 0)
                    || set.hits !== (Number(sk.hits) || 0)
                    || set.critBonus !== (Number(sk.critBonus) || 0)
                    || set.aoe !== !!sk.aoe;
                if (!changed && !cards.length) {
                    errs.push(`Melhoria ${idx + 1}: altere algum campo da habilidade ou adicione um efeito.`);
                }
                const skill = { match: { name: sk.name }, set };
                if (addEffects.length) skill.addEffects = addEffects;
                up.skill = skill;
            }
        }
        return up;
    });

    const awBuffs = {};
    for (const key of activeStars) awBuffs[key] = Number(starValues[key]) || 0;
    const image = $('awImage').value.trim();
    if (!image) errs.push('Informe a imagem do Despertar Total (ou envie o arquivo).');
    const awaken = {
        id: 'despertar',
        label: 'Despertar Total',
        cost: {
            stardust: Math.max(0, Math.floor(numOf($('awDust')))),
            crystals: Math.max(0, Math.floor(numOf($('awCrystal'))))
        },
        buffs: awBuffs
    };
    const awName = $('awName').value.trim();
    if (awName) awaken.displayName = awName;
    if (image) awaken.image = image;

    const def = {
        id: charId,
        name: $('title').value.trim() || (currentChar ? `Transcendência do ${currentChar.name}` : 'Transcendência'),
        upgrades,
        awaken
    };
    return { def, errs };
}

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
    setStatus('✅ Código gerado. Use “Salvar no Firebase” para gravar a ficha.', 'ok');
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

// ---------- catálogo e inicialização ----------
getCharacters().then(r => {
    catalog = jogaveis(r?.list);
    const atual = $('charId').value;
    $('charId').innerHTML = '<option value="">— escolha o personagem —</option>'
        + catalog.map(c => `<option value="${esc(c.id)}">${esc(c.name)} (${esc(c.id)})</option>`).join('');
    if (atual) $('charId').value = atual;
    if ($('charId').value) selectCharacter();
}).catch(err => {
    console.error('[criador-transcendencia] catálogo', err);
    $('charId').innerHTML = '<option value="">— não consegui carregar o catálogo —</option>';
});

buildStarList();
for (let i = 0; i < MAX_UPS; i++) addUpgrade();
renderCharCard();
syncUps();
updateSummary();
