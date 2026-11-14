// node tools/add-mechanics.mjs  — grava "mechanics" nos chefes de json/npcs.json (pode rodar de novo: sobrescreve).
import { readFileSync, writeFileSync } from 'node:fs';

const FILE = 'json/npcs.json';
const npcs = JSON.parse(readFileSync(FILE, 'utf8'));

const M = {
  npc_az_zarg: [{ type: 'pulse', every: 20, first: 8, banner: '👺 HORDA GOBLIN', sub: 'goblins atacam junto',
      effects: [{ type: 'summon', mode: 'assist', name: 'Horda Goblin', icon: '👺', atkPercent: 40, duration: 8, attacks: 3 }] }],
  npc_az_cavaleiro_valmont: [{ type: 'pulse', every: 14, first: 5, banner: '🛡️ ARMADURA SAGRADA',
      effects: [{ type: 'shield', target: 'self', duration: 8 }] }],
  npc_az_rei_demonio: [{ type: 'phase', hpBelow: 0.5, atkBonus: 6, regenMult: 1.5, immune: ['stunned'], banner: '👹 FORMA FINAL', sub: 'imune a atordoamento' },
      { type: 'enrage', afterS: 70, everyS: 10, atk: 1, max: 6 }],
  npc_sv_conselho: [{ type: 'pulse', every: 15, banner: '⚖️ VOTO DE CURA', effects: [{ type: 'heal_team', value: 6, target: 'self' }] }],
  npc_mg_samurai_corrompido: [{ type: 'phase', hpBelow: 0.4, atkBonus: 4, critBonus: 20, evaBonus: 10, banner: '🩸 NÉVOA CARMESIM' }],
  npc_mg_senhor_sombra: [{ type: 'phase', hpBelow: 0.5, atkBonus: 5, regenMult: 1.5, immune: ['stunned'], banner: '🌑 CORAÇÃO DAS TREVAS' }],
  npc_sb_mestre_umbra: [{ type: 'aura', foeFlags: ['noBuffs'], banner: '☠️ DOMÍNIO DE UMBRA', sub: 'sem buffs enquanto ele estiver em campo' }],
  npc_tl_mago_supremo: [{ type: 'pulse', every: 18, first: 10, banner: '🔮 ANULA MAGIA', effects: [{ type: 'dispel', target: 'enemy' }] }],
  npc_cd_condor: [{ type: 'pulse', every: 15, first: 6, banner: '🦅 SOMBRA NO CÉU', sub: 'esquiva total por 2s',
      effects: [{ type: 'stat', stat: 'eva', value: 100, target: 'self', duration: 2 }] }]
};
const DEFAULT = [{ type: 'enrage', afterS: 60, everyS: 10, atk: 1, max: 8 }];   // chefe sem mecânica própria

let n = 0;
for (const c of npcs) {
  if (c.tier !== 'boss') continue;
  c.mechanics = M[c.id] || DEFAULT;
  n++;
  console.log(`${c.id}: ${c.mechanics.map(m => m.type).join(' + ')}`);
}
writeFileSync(FILE, JSON.stringify(npcs, null, 2) + '\n');
console.log(`\n${n} chefes atualizados em ${FILE}`);
