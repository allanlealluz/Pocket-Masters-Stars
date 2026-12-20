// js/core/transcendence.js — sistema de Transcendência (progressão manual por personagem).
// Sem DOM, sem Firestore. Estado persiste no perfil (save.js).

import { getProfile, saveProfile } from './save.js';
import { getTranscendenceDef } from '../data/transcendence-data.js';
import { ELEMENTS, emptyElementalCrystals, normalizeElementalCrystals, normalizeElement } from './elements.js';

export { ELEMENTS, emptyElementalCrystals, normalizeElementalCrystals };

// Elemento do personagem na forma canônica (Agua, Eletrico, Vento...). Se `types` trouxer
// um papel antes do elemento, usa o primeiro valor que for elemento de verdade.
export function charElement(char) {
    const t = char?.types;
    const list = Array.isArray(t) ? [...t, char?.element] : [t, char?.element];
    for (const v of list) {
        const el = normalizeElement(v);
        if (el) return el;
    }
    return 'Neutro';
}

export function normalizeTranscendence(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const out = {};
    for (const [charId, v] of Object.entries(raw)) {
        if (typeof charId !== 'string' || !charId) continue;
        const unlocked = Array.isArray(v?.unlocked)
            ? [...new Set(v.unlocked.filter(x => typeof x === 'string' && x))]
            : [];
        if (unlocked.length) out[charId] = { unlocked };
    }
    return out;
}

export function getElementalCrystals(profile = getProfile()) {
    return normalizeElementalCrystals(profile.elementalCrystals);
}

export function getCrystalAmount(element, profile = getProfile()) {
    const c = getElementalCrystals(profile);
    return Math.max(0, Math.floor(Number(c[element]) || 0));
}

export function addElementalCrystals(element, n) {
    const amount = Math.max(0, Math.floor(Number(n) || 0));
    if (!amount || typeof element !== 'string' || !element) return getCrystalAmount(element);
    const p = getProfile();
    p.elementalCrystals = normalizeElementalCrystals(p.elementalCrystals);
    p.elementalCrystals[element] = Math.max(0, Math.floor(Number(p.elementalCrystals[element]) || 0) + amount);
    saveProfile(p);
    return p.elementalCrystals[element];
}

export function spendElementalCrystals(element, n) {
    const amount = Math.max(0, Math.floor(Number(n) || 0));
    if (!amount) return true;
    const p = getProfile();
    p.elementalCrystals = normalizeElementalCrystals(p.elementalCrystals);
    const have = Math.max(0, Math.floor(Number(p.elementalCrystals[element]) || 0));
    if (have < amount) return false;
    p.elementalCrystals[element] = have - amount;
    saveProfile(p);
    return true;
}

export function getTranscendenceProgress(charId, profile = getProfile()) {
    const t = normalizeTranscendence(profile.transcendence);
    return t[charId] || { unlocked: [] };
}

export function unlockedNodes(charId, profile = getProfile()) {
    const def = getTranscendenceDef(charId);
    if (!def) return [];
    const prog = getTranscendenceProgress(charId, profile);
    const set = new Set(prog.unlocked);
    const defNodes = [
        ...(def.upgrades || []).map(n => ({ ...n, _phase: 'upgrade' })),
        ...(def.awaken ? [{ ...def.awaken, _phase: 'awaken' }] : []),
        ...(def.nodes || []).map(n => (typeof n === 'string' ? { id: n } : n))
    ];
    // respeita ordem linear: só conta nós desbloqueados em sequência
    const out = [];
    for (const node of defNodes) {
        if (!set.has(node.id)) break;
        out.push(node);
    }
    return out;
}

export function nextNode(charId, profile = getProfile()) {
    const def = getTranscendenceDef(charId);
    if (!def) return null;
    const done = unlockedNodes(charId, profile);
    const defNodes = [
        ...(def.upgrades || []),
        ...(def.awaken ? [def.awaken] : []),
        ...(def.nodes || [])
    ].map(n => (typeof n === 'string' ? { id: n } : n));
    return defNodes[done.length] || null;
}

export function isTranscended(charId, profile = getProfile()) {
    return unlockedNodes(charId, profile).length > 0;
}

export function transcendenceBonuses(charId, profile = getProfile()) {
    const nodes = unlockedNodes(charId, profile);
    const total = { hpPct: 0, atkPct: 0, critPct: 0, crit: 0, eva: 0 };
    let image = null;
    let displayName = null;
    const skillOverrides = {};
    for (const node of nodes) {
        const b = node.buffs || {};
        total.hpPct += Number(b.hpPct) || 0;
        total.atkPct += Number(b.atkPct) || 0;
        total.crit += Number(b.crit) || 0;
        total.eva += Number(b.eva) || 0;
        total.critPct += Number(b.critPct) || 0; // +10% de crítico = +10% do valor base (7 → 7,7)
        if (node.image) image = node.image;
        if (node.displayName) displayName = node.displayName;
        if (node.skillOverrides && typeof node.skillOverrides === 'object') {
            for (const [idx, skill] of Object.entries(node.skillOverrides)) {
                skillOverrides[idx] = skill;
            }
        }
        if (node.skill && typeof node.skill === 'object') {
            const key = `skill:${node.id}`;
            skillOverrides[key] = node.skill;
        }
    }
    return { total, image, displayName, skillOverrides, count: nodes.length };
}

export function canUnlockNode(charId, char, profile = getProfile()) {
    const def = getTranscendenceDef(charId);
    if (!def) return { ok: false, reason: 'no_def' };
    if (!profile?.chars?.[charId]) return { ok: false, reason: 'not_owned' };
    const node = nextNode(charId, profile);
    if (!node) return { ok: false, reason: 'maxed' };
    const element = charElement(char);
    const cost = node.cost || {};
    const stardustCost = Math.max(0, Math.floor(Number(cost.stardust) || 0));
    const crystalCost = Math.max(0, Math.floor(Number(cost.crystals) || 0));
    const stardust = Math.max(0, Math.floor(Number(profile.stardust) || 0));
    const crystals = getCrystalAmount(element, profile);
    if (stardust < stardustCost) return { ok: false, reason: 'stardust', need: stardustCost, have: stardust, element };
    if (crystals < crystalCost) return { ok: false, reason: 'crystals', need: crystalCost, have: crystals, element };
    return { ok: true, node, element, stardustCost, crystalCost };
}

// Aplica a transcendência sobre um lutador JÁ montado (mutável). Seguro para chamar mesmo sem def.
export function applyTranscendence(fighter, charId, profile = getProfile()) {
    if (!fighter || !charId) return fighter;
    const def = getTranscendenceDef(charId);
    if (!def) return fighter;
    const { total, image, displayName, skillOverrides, count } = transcendenceBonuses(charId, profile);
    if (!count) return fighter;

    if (total.hpPct) {
        const oldMax = Number(fighter.maxHp ?? fighter.hp) || 0;
        const hp = Math.max(1, Math.round(oldMax * (1 + total.hpPct / 100)));
        fighter.maxHp = hp;
        // Quem estava com a vida cheia continua cheio no novo máximo (o Fighter da batalha
        // preserva `hp` da ficha: sem isto o transcendido entrava na luta com a barra incompleta).
        // Quem já estava ferido não ganha cura de graça: só é limitado ao novo teto.
        fighter.hp = oldMax > 0 && (Number(fighter.hp) || 0) >= oldMax ? hp : Math.min(fighter.hp, hp);
    }
    if (total.atkPct) {
        fighter.atk = Math.max(1, Math.round((Number(fighter.atk) || 0) * (1 + total.atkPct / 100)));
    }
    if (total.crit) fighter.crit = Math.max(0, (Number(fighter.crit) || 0) + total.crit);
    if (total.critPct) fighter.crit = Math.max(0, Math.round((Number(fighter.crit) || 0) * (1 + total.critPct / 100)));
    if (total.eva) fighter.eva = Math.max(0, (Number(fighter.eva) || 0) + total.eva);

    if (image) fighter.image = image;
    if (displayName) fighter.name = displayName;
    if (skillOverrides && Object.keys(skillOverrides).length) {
        // Overrides por nome/índice: procuram a skill correspondente.
        for (const [key, ov] of Object.entries(skillOverrides)) {
            if (!ov || (!ov.match && !ov.set && !ov.addEffects) || String(key).startsWith('skill:')) continue;
            const idx = Number(key);
            const target = fighter.skills?.find((s, i) =>
                (ov.match?.name !== undefined && s?.name === ov.match.name)
                || (Number.isInteger(idx) && i === idx)
                || (ov.match?.index !== undefined && Number(ov.match.index) === i));
            if (!target) continue;
            if (ov.set && typeof ov.set === 'object') Object.assign(target, JSON.parse(JSON.stringify(ov.set)));
            if (Array.isArray(ov.addEffects)) target.effects = [...(target.effects || []), ...ov.addEffects.map(e => ({ ...e }))];
        }
        // Overrides de melhorias ("skill:<id>"): substituem/completam a skill encontrada pelo nome.
        for (const [key, ov] of Object.entries(skillOverrides)) {
            if (!String(key).startsWith('skill:') || !ov?.match) continue;
            const idx = fighter.skills?.findIndex((s, i) => ov.match.name !== undefined
                ? s?.name === ov.match.name
                : Number(ov.match.index) === i);
            const target = idx >= 0 ? fighter.skills[idx] : null;
            if (!target) continue;
            if (ov.set && typeof ov.set === 'object') Object.assign(target, JSON.parse(JSON.stringify(ov.set)));
            if (Array.isArray(ov.addEffects)) target.effects = [...(target.effects || []), ...ov.addEffects.map(e => ({ ...e }))];
        }
        // Overrides legados por índice: substituem a skill inteira SÓ quando o objeto é uma
        // habilidade completa. Um patch ({ match, set, addEffects }) já foi aplicado acima;
        // trocar a skill por ele apagava nome, custo, tipo e efeitos originais.
        fighter.skills = (fighter.skills || []).map((s, i) => {
            const ov = skillOverrides[i] ?? skillOverrides[String(i)];
            const full = ov && typeof ov === 'object' && (typeof ov.name === 'string' || typeof ov.type === 'string');
            return full ? { ...ov } : s;
        });
    }
    fighter.transcendence = { count, total, image, displayName };
    return fighter;
}

// Desbloqueia o próximo nó (cobra custos). Retorna { ok, reason?, node?, element? }.
export function unlockNextNode(charId, char) {
    const p = getProfile();
    const check = canUnlockNode(charId, char, p);
    if (!check.ok) return check;
    const { node, element, stardustCost, crystalCost } = check;

    // cobra
    p.stardust = Math.max(0, Math.floor(Number(p.stardust) || 0) - stardustCost);
    p.elementalCrystals = normalizeElementalCrystals(p.elementalCrystals);
    p.elementalCrystals[element] = Math.max(0, Math.floor(Number(p.elementalCrystals[element]) || 0) - crystalCost);

    p.transcendence = normalizeTranscendence(p.transcendence);
    const cur = p.transcendence[charId] || { unlocked: [] };
    const unlocked = [...new Set([...(cur.unlocked || []), node.id])];
    p.transcendence[charId] = { unlocked };
    saveProfile(p);
    return { ok: true, node, element, stardustCost, crystalCost };
}
