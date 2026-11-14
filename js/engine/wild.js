// js/engine/wild.js — SKILL CORINGA ("magia caótica").
// A coringa tem custo próprio e, ao ser usada, executa UMA skill de qualquer lutador da batalha (aliados e/ou inimigos).
// Você não escolhe qual: o motor sorteia entre as skills de custo até 70% MAIOR que o da coringa
// (pode sair uma bem mais barata). A skill sorteada usa o ATK, o crítico e os buffs de QUEM USOU a coringa.
//
// Na ficha do lutador:
//   { "name": "Magia Caótica", "cost": 40, "type": "buff", "mult": 0, "hits": 0, "effects": [],
//     "wild": { "from": "all", "order": "random", "maxCostMult": 1.7 } }
//
//   from         "all" (padrão: seus lutadores + inimigos) | "allies" (só os seus) | "foes" (só os inimigos)
//   order        "random" (padrão) | "cycle" (percorre a lista sempre na mesma sequência)
//   maxCostMult  quanto o teto passa do custo da coringa (padrão 1.7 = +70%)
//
// Ficam fora do sorteio: skills roxas (channel), skills de cargas, skills de roubo/cópia,
// skills bloqueadas por um roubo ativo e outras coringas.
// Este arquivo não importa nada de propósito: é usado pelo battle.js, pelo ai.js e pelo describe.js.

import { skillLocked } from './steal.js';

export const WILD_MULT = 1.7;

export const wildCap = (s) => Math.floor(s.cost * (Number(s.wild?.maxCostMult) > 0 ? Number(s.wild.maxCostMult) : WILD_MULT));

const usable = (s, own) => s !== own && !s.wild && !s.steal && !s.channel && !s.chargeRequired && !skillLocked(s) && s.cost <= wildCap(own);

// Lista, na ordem da equipe, o que a coringa `own` (do jogador P) pode sortear: [{ skill, from: "nome do lutador" }]
export function wildPool(b, P, own) {
    const from = own.wild?.from;
    const sides = from === 'allies' ? [P] : from === 'foes' ? [b.foe(P.side)] : [P, b.foe(P.side)];
    const pool = [];
    for (const Q of sides) for (const f of Q.team) for (const s of f.skills) if (usable(s, own)) pool.push({ skill: s, from: f.name });
    return pool;
}

// Sorteia (ou pega a próxima da fila, em order "cycle"). null = nada disponível.
// Usa o rng do motor, então a mesma semente gera a mesma partida.
export function drawWild(b, P, own) {
    const pool = wildPool(b, P, own);
    if (!pool.length) return null;
    if (own.wild.order === 'cycle') {
        const i = (own.wildIdx || 0) % pool.length;
        own.wildIdx = i + 1;
        return pool[i];
    }
    return b.rng.pick(pool);
}