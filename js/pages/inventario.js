// js/pages/inventario.js — página do Inventário: recursos, cristais e coleções.
import { topbar } from '../ui/meta-ui.js';
import { requireLogin } from '../data/cloud.js';
import { getProfile } from '../core/save.js';
import { getElementalCrystals } from '../core/transcendence.js';
import { ELEMENTS, ELEMENT_ICON } from '../core/elements.js';

await requireLogin();                       // login + progresso da conta antes de ler o perfil
document.getElementById('top').innerHTML = topbar('inventario');

const p = getProfile();
const crystals = getElementalCrystals(p);

// card simples; com href vira link (ex.: Coleção/Skins)
const item = (ico, label, value, href = '') => {
    const body = `<span class="ico">${ico}</span><span><b>${value}</b><small>${label}</small></span>`;
    return href
        ? `<a class="inv-item ${value ? '' : 'zero'}" href="${href}">${body}</a>`
        : `<div class="inv-item ${value ? '' : 'zero'}">${body}</div>`;
};

document.getElementById('inv-resources').innerHTML = [
    item('🪙', 'Moedas', p.coins || 0),
    item('✨', 'Poeira estelar', p.stardust || 0),
    item('💎', 'Cristal Dimensional', p.dimensionalCrystals || 0)
].join('');

document.getElementById('inv-elements').innerHTML = ELEMENTS.map(el => {
    const n = crystals[el] || 0;
    return `<div class="inv-item ${n ? '' : 'zero'}" title="Cristal de ${el}">
        <span class="ico">${ELEMENT_ICON[el] || '💠'}</span><span><b>${n}</b><small>${el}</small></span></div>`;
}).join('');

document.getElementById('inv-collections').innerHTML = [
    item('🧑‍🤝‍🧑', 'Personagens', Object.keys(p.chars || {}).length, 'pages/colecao.html'),
    item('🎒', 'Artefatos', (p.aux || []).length, 'pages/colecao.html#artefatos'),
    item('🎨', 'Skins', (p.skins || []).length, 'pages/skins.html')
].join('');
