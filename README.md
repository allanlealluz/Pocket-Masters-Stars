[![Netlify Status](https://api.netlify.com/api/v1/badges/50a72724-9976-42bb-bae3-19f72f590a3d/deploy-status)](https://app.netlify.com/projects/pocketmasters/deploys)


// js/auxiliares.js
// =====================================================================
// MOTOR GENÉRICO DE AUXILIARES
// Nada aqui é específico de um auxiliar: todo o comportamento vem do
// auxiliares.json (a definição viaja dentro do objeto `aux` no state,
// então os dois jogadores sempre enxergam as mesmas regras).
// O HOST simula o tempo (duração, ticks, efeitos) dos dois jogadores.
//
// FORMATO DO JSON (tempos em SEGUNDOS):
// {
//   "id", "name", "icon", "desc",
//   "chargeTime": 45,                 // segundos para carregar 0 -> 100%
//   "duration": 15,                   // segundos ativo (omitir = uso instantâneo)
//   "passive": {                      // vale enquanto estiver ATIVO
//     "energyRegenMult": 2,           //   multiplica a regen de energia
//     "damageDealtMult": 1.35,        //   multiplica o dano que você causa
//     "damageTakenMult": 0.7,         //   multiplica o dano que você recebe
//     "reflectPercent": 25            //   % do dano recebido devolvido ao atacante
//   },
//   "onUse":  [ efeitos ],            // roda ao ativar
//   "onTick": { "every": 5, "effects": [ efeitos ] }   // roda a cada N s enquanto ativo
// }
//
// EFEITOS ("target": "self" | "enemy"; padrão: damage = enemy, resto = self;
//          "log": false silencia a mensagem):
//   { "type": "damage",  "atkPercent": 25, "value": 0, "min": 2 }
//   { "type": "heal",    "value": 5, "atkPercent": 0 }
//   { "type": "status",  "status": "cursed", "duration": 6, "value": true }
//        status: cursed | stunned | vulnerable | shield | haste | buffBlock | switchBlock | weak(value numérico)
//   { "type": "cleanse", "statuses": ["cursed","stunned","vulnerable","weak","toxic"] }
//   { "type": "energy",  "value": 20 }            (negativo drena)
//   { "type": "stat",    "stat": "atk|crit|eva", "value": 5, "duration": 5 }
// =====================================================================

