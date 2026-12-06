import { state } from './state.js';
import { detectSynergies, resolveSynergy } from '../../modes/synergy.js';

const KEY = 'pocketSynergy';
const $ = (id) => document.getElementById(id);

export function getChosenSynergyId() { return sessionStorage.getItem(KEY) || ''; }
export function setChosenSynergyId(id) {
  if (id) sessionStorage.setItem(KEY, id);
  else sessionStorage.removeItem(KEY);
}

export function refreshSynergyUI() {
  const list = $('synergy-list');
  if (!list) return;
  const qualified = detectSynergies(state.team || []);
  if (!qualified.length) {
    list.innerHTML = '<p class="synergy-empty">Nenhum reforço ativo ainda. Use 2 ou 3 personagens do mesmo elemento ou papel.</p>';
    setChosenSynergyId('');
    return;
  }

  let chosen = getChosenSynergyId();
  if (!qualified.some(s => s.id === chosen)) {
    chosen = resolveSynergy(state.team, '')?.id || qualified[0].id;
    setChosenSynergyId(chosen);
  }

  const needChoice = qualified.length > 1;
  list.innerHTML = qualified.map(s => {
    const active = s.id === chosen;
    return `<button type="button" class="synergy-card ${active ? 'active' : ''} ${needChoice && !active ? 'locked' : ''}" data-synergy="${s.id}">
      <div class="synergy-title">${s.icon} ${s.name} <span style="color:#9ad">(${s.count}/3)</span></div>
      <div class="synergy-meta">${s.tier === 3 ? 'Reforço forte' : 'Reforço base'}${active ? ' · ativo' : needChoice ? ' · clique para escolher' : ''}</div>
      <div class="synergy-desc">${s.bonus.label}</div>
    </button>`;
  }).join('') + (needChoice ? '<p class="synergy-empty" style="width:100%">Mais de um reforço disponível: escolha apenas 1.</p>' : '');

  list.querySelectorAll('[data-synergy]').forEach(btn => {
    btn.onclick = () => {
      setChosenSynergyId(btn.dataset.synergy);
      refreshSynergyUI();
    };
  });
}
