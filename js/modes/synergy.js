/**
 * Synergy rules (Reforços): 2 chars same element/role = weak, 3 = strong.
 * Team qualifies for all matching synergies; player picks 1 when multiple qualify.
 * Pure functions for detection; applySynergyToBattle mutates battle/player at start.
 */
import { Modifier } from '../engine/modifiers.js';
import { runEffects } from '../engine/effects.js';

const fold = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

const S = (id, kind, key, name, icon, weak, strong) => ({ id, kind, key, name, icon, weak, strong });

export const SYNERGIES = [
  S('el:agua', 'element', 'agua', 'Água', '💧', { label: 'Ao atacar: reduz 5 de energia do alvo', onAttack: { drainEnergy: 5 } }, { label: 'Ao atacar: reduz 10 de energia do alvo', onAttack: { drainEnergy: 10 } }),
  S('el:fogo', 'element', 'fogo', 'Fogo', '🔥', { label: '+15% dano', damagePct: 0.15 }, { label: '+30% dano', damagePct: 0.30 }),
  S('el:terra', 'element', 'terra', 'Terra', '🪨', { label: '+10% vida máxima', hpPct: 0.10 }, { label: '+20% vida máxima', hpPct: 0.20 }),
  S('el:planta', 'element', 'planta', 'Planta', '🌿', { label: '+10% cura', healPct: 0.10 }, { label: '+15% cura', healPct: 0.15 }),
  S('el:eletrico', 'element', 'eletrico', 'Elétrico', '⚡', { label: '+15 energia inicial', startEnergy: 15 }, { label: '+30 energia inicial', startEnergy: 30 }),
  S('el:vento', 'element', 'vento', 'Vento', '💨', { label: '+10% crítico', crit: 10 }, { label: '+20% crítico', crit: 20 }),
  S('el:neutro', 'element', 'neutro', 'Neutro', '⚪', { label: 'Crítico: +15% crítico por 5s', onCrit: { crit: 15, duration: 5 } }, { label: 'Crítico: +30% crítico por 5s', onCrit: { crit: 30, duration: 5 } }),
  S('el:luz', 'element', 'luz', 'Luz', '✨', { label: 'Buff/cura: limpa debuffs e cura 5% do HP', onSupport: { cleanse: true, healPct: 0.05 } }, { label: 'Buff/cura: limpa debuffs e cura 10% do HP', onSupport: { cleanse: true, healPct: 0.10 } }),
  S('el:trevas', 'element', 'trevas', 'Trevas', '🌑', { label: 'Ao matar: +15% ATK (6s) e +15 energia', onKill: { atkPct: 0.15, duration: 6, energy: 15 } }, { label: 'Ao matar: +30% ATK (12s) e +30 energia', onKill: { atkPct: 0.30, duration: 12, energy: 30 } }),
  S('ro:mecanico', 'role', 'mecanico', 'Mecânico', '⚙️', { label: 'Hab de buff: boneco 25% ATK por 8s', onBuffSkill: { summon: { atkPercent: 25, duration: 8 } } }, { label: 'Hab de buff: boneco 40% ATK por 12s', onBuffSkill: { summon: { atkPercent: 40, duration: 12 } } }),
  S('ro:fofo', 'role', 'fofo', 'Fofo', '🎀', { label: '+15% ataque', atkPct: 0.15 }, { label: '+30% ataque', atkPct: 0.30 }),
  S('ro:selvagem', 'role', 'selvagem', 'Selvagem', '🐾', { label: '+10% esquiva e crítico', eva: 10, crit: 10 }, { label: '+15% esquiva e crítico', eva: 15, crit: 15 }),
    S('ro:heroi', 'role', 'heroi', 'Her?i', '???', { label: 'Protetor + Pose Muralha no in?cio (8s)', protector: { duration: 8, share: 0.5, reduce: 0.3 }, bulwark: { duration: 8 } }, { label: 'Protetor + Pose Muralha no in?cio (14s)', protector: { duration: 14, share: 0.5, reduce: 0.3 }, bulwark: { duration: 14 } }),
  S('ro:lutador', 'role', 'lutador', 'Lutador', '🥊', { label: '+10% ataque e +10% crítico', atkPct: 0.10, crit: 10 }, { label: '+20% ataque e +15% crítico', atkPct: 0.20, crit: 15 }),
  S('ro:magico', 'role', 'magico', 'Mágico', '🔮', { label: '+15% duração de efeitos e +10% ataque', durationPct: 0.15, atkPct: 0.10 }, { label: '+30% duração de efeitos e +20% ataque', durationPct: 0.30, atkPct: 0.20 }),
];

export const SYNERGY_BY_ID = Object.fromEntries(SYNERGIES.map(s => [s.id, s]));

function countFor(team) {
  const elements = {};
  const roles = {};
  for (const c of (team || [])) {
    if (!c) continue;
    const role = fold(c.role);
    if (role) roles[role] = (roles[role] || 0) + 1;
    const types = Array.isArray(c.types) ? c.types : (c.types ? [c.types] : []);
    const seen = new Set();
    for (const t of types) {
      const k = fold(t);
      if (!k || seen.has(k)) continue;
      seen.add(k);
      elements[k] = (elements[k] || 0) + 1;
    }
  }
  return { elements, roles };
}

export function detectSynergies(team) {
  const { elements, roles } = countFor(team);
  const out = [];
  for (const s of SYNERGIES) {
    const n = s.kind === 'element' ? (elements[s.key] || 0) : (roles[s.key] || 0);
    if (n >= 2) out.push({ id: s.id, name: s.name, icon: s.icon, kind: s.kind, count: Math.min(3, n), tier: n >= 3 ? 3 : 2, bonus: n >= 3 ? s.strong : s.weak });
  }
  return out;
}

export function resolveSynergy(team, chosenId) {
  const qualified = detectSynergies(team);
  if (!qualified.length) return null;
  if (chosenId) {
    const picked = qualified.find(s => s.id === chosenId);
    if (picked) return picked;
  }
  return qualified.sort((a, b) => b.tier - a.tier || a.id.localeCompare(b.id))[0] || null;
}

function installSynergyListeners(battle, side, synergy) {
  if (!battle || !synergy?.bonus) return;
  battle._synergyListeners = battle._synergyListeners || {};
  if (battle._synergyListeners[side]) return; // já instalado (evita duplicar em ondas)
  battle._synergyListeners[side] = synergy.id;
  const bonus = synergy.bonus;
  const tag = `synergy:${synergy.id}`;
  const P = () => battle.player(side);
  const FOE = () => battle.foe(side);

  if (bonus.onAttack) {
    battle.on(e => {
      if (battle.winner) return;
      if (e.type !== 'skill' || e.side !== side) return;
      if (e.stype !== 'dmg') return;
      const foe = FOE();
      const v = Math.max(0, Number(bonus.onAttack.drainEnergy) || 0);
      if (v > 0) { foe.energy = Math.max(0, foe.energy - v); battle.emit('freeze', { side: foe.side, name: foe.fighter?.name || 'Inimigo', amount: v }); }
    });
  }

  if (bonus.onCrit) {
    battle.on(e => {
      if (battle.winner) return;
      if (e.type !== 'crit' || e.side !== side) return;
      runEffects(battle, P(), FOE(), [{ type: 'stat', stat: 'crit', value: bonus.onCrit.crit, target: 'self', duration: bonus.onCrit.duration }], {});
    });
  }

  if (bonus.onSupport) {
    battle.on(e => {
      if (battle.winner) return;
      if (e.type !== 'skill' || e.side !== side) return;
      if (!['buff', 'heal'].includes(e.stype)) return;
      const p = P(), foe = FOE();
      if (bonus.onSupport.cleanse) runEffects(battle, p, foe, [{ type: 'cleanse', target: 'self', team: true }], {});
      if (bonus.onSupport.healPct) {
        for (const f of p.team) {
          if (f?.alive) battle.heal(p, f, Math.max(1, Math.floor((f.maxHp || 1) * bonus.onSupport.healPct)), '✨ Reforço');
        }
      }
    });
  }

  if (bonus.onKill) {
    battle.on(e => {
      if (battle.winner) return;
      if (e.type !== 'ko' || e.side === side) return;
      const p = P();
      if (bonus.onKill.atkPct) {
        for (const f of p.team) {
          const base = Math.max(1, Math.round((f.atk ?? 10) * bonus.onKill.atkPct));
          p.addMod(new Modifier({ key: `${tag}:kill:${f.id || f.name}`, owner: null, tag: 'buff', replace: true, durationMs: bonus.onKill.duration * 1000, stats: { atk: base }, data: { synergy: synergy.id } }));
        }
      } else if (bonus.onKill.atk) {
        p.addMod(new Modifier({ key: `${tag}:kill`, tag: 'buff', team: true, replace: true, durationMs: bonus.onKill.duration * 1000, stats: { atk: bonus.onKill.atk }, data: { synergy: synergy.id } }));
      }
      if (bonus.onKill.energy) p.gain(bonus.onKill.energy);
    });
  }

  if (bonus.onBuffSkill) {
    battle.on(e => {
      if (battle.winner) return;
      if (e.type !== 'skill' || e.side !== side) return;
      if (e.stype !== 'buff') return;
      const now = Date.now();
      battle._synergyCd = battle._synergyCd || {};
      const cdMs = Math.max(8000, Number(bonus.onBuffSkill.cooldownMs) || 8000);
      if ((battle._synergyCd[side] || 0) > now) return;
      battle._synergyCd[side] = now + cdMs;
      const s = bonus.onBuffSkill.summon;
      if (s) runEffects(battle, P(), FOE(), [{ type: 'summon', target: 'self', name: 'Drone de Reforço', icon: '⚙️', mode: 'volley', atkPercent: s.atkPercent, duration: s.duration, every: 3, attacks: 4 }], {});
    });
  }
}

export function applySynergyToBattle(battle, side, synergy, { listeners = true } = {}) {
  if (!battle || !synergy?.bonus) return false;
  const P = battle.player(side);
  const foe = battle.foe(side);
  const bonus = synergy.bonus;
  const tag = `synergy:${synergy.id}`;

  if (bonus.hpPct) {
    for (const f of P.team) {
      const maxHp = Math.max(1, f.maxHp ?? f.hp ?? 1);
      const inc = Math.max(1, Math.round(maxHp * bonus.hpPct));
      f.maxHp = maxHp + inc;
      f.hp = Math.min(f.maxHp, (f.hp ?? maxHp) + inc);
    }
  }
  if (bonus.atkPct) {
    for (const f of P.team) f.atk = Math.max(1, Math.round((f.atk ?? 10) * (1 + bonus.atkPct)));
  }
  if (bonus.crit) for (const f of P.team) f.crit = (f.crit || 0) + bonus.crit;
  if (bonus.eva) for (const f of P.team) f.eva = (f.eva || 0) + bonus.eva;
  if (bonus.startEnergy) P.gain(bonus.startEnergy);

  if (bonus.damagePct || bonus.healPct || bonus.durationPct) {
    const origAddMod = P.addMod.bind(P);
    if (bonus.durationPct && !P._synergyDurationHooked) {
      P._synergyDurationHooked = true;
      P.addMod = (m) => {
        if (m && m.durationMs && m.durationMs !== Infinity && m.durationMs > 0 && !m._synergyScaled && m.tag === 'buff') {
          m.durationMs = Math.round(m.durationMs * (1 + bonus.durationPct));
          m.total = Math.max(m.total || 0, m.durationMs);
          m.remaining = Math.min(m.remaining ?? m.durationMs, m.durationMs);
          m._synergyScaled = true;
        }
        return origAddMod(m);
      };
    }
    P.addMod(new Modifier({
      key: tag, tag: 'buff', team: true, persist: true, replace: true,
      mult: { ...(bonus.damagePct ? { dealt: 1 + bonus.damagePct } : {}), ...(bonus.healPct ? { heal: 1 + bonus.healPct } : {}) },
      data: { synergy: synergy.id }
    }));
  }

  if (bonus.protector) {
    runEffects(battle, P, foe, [{ type: 'protector', target: 'self', duration: bonus.protector.duration, share: bonus.protector.share, reduce: bonus.protector.reduce }], {});
  }
  if (bonus.bulwark) {
    runEffects(battle, P, foe, [{ type: 'bulwark', target: 'self', duration: bonus.bulwark.duration }], {});
  }

  if (listeners) installSynergyListeners(battle, side, synergy);
  battle._synergies = battle._synergies || {};
  battle._synergies[side] = synergy;
  return true;
}
