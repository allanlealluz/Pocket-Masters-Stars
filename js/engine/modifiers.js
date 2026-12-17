// js/engine/modifiers.js — efeito temporário (buff/debuff/forma). Mora no Player e some sozinho quando o tempo acaba.
//
//   key      identificador (com replace:true, um novo com a mesma key substitui o antigo)
//   tag      categoria livre ('buff', 'debuff', 'form'...) para a UI e para limpezas em massa
//   stats    somados ao atributo:      { atk: 10, crit: 0.1 }
//   mult     multiplicam o atributo:   { atk: 1.25 }
//   flags    estados:                  ['immune', 'stun']
//   team     vale para a EQUIPE inteira (não prende ao lutador da frente)
//   onExpire (modifier, player, battle) chamado quando o tempo acaba (NÃO é chamado em remoções manuais)
//   onIncoming (hit, modifier, player, battle) defesa do ALVO do golpe (escudo, guarda, contra-ataque...)
//   onTeamIncoming (hit, modifier, player, battle) mexe no golpe antes de aplicar, mesmo quando o alvo é um aliado
//                  (protetor divide o dano; reflexão desvia para o oponente). Pode empurrar em hit.redirects.
//   onTeamDamage (hit, modifier, player, battle) vê TODO dano que chega ao HP (golpe, veneno, arena,
//                  mecânicas...). É o hook dos invocáveis: eles absorvem uma fatia e podem se desfazer.
//   onOutgoing (hit, modifier, player, battle)  mexe no golpe antes de aplicar, do lado de quem ATACA
//                  (ex.: chefe que causa menos dano em certa afinidade).
//   onAttack   (ctx, modifier, player, battle)  depois de um golpe seu causar dano (roubo de vida, Coliseu "Sangue Quente")
//   onAttacked (ctx, modifier, player, battle)  quando um golpe atinge você (reflexo/contra-ataque/eventos de auxiliar)
//   onCrit     (e, modifier, player, battle)    quando UM CRÍTICO acontece em qualquer lado da luta
//                 e = { side, name, amount, attacker, defender, target, source, hit }
//
// NOTA: não ponha maxHp em stats/mult. A vida máxima é guardada no Fighter (a transformação TOTAL cuida dela).
export class Modifier {
    constructor({ key, tag = '', replace = false, durationMs = Infinity, stats = {}, mult = {}, flags = [], data = {}, onExpire = null, onTick = null, onIncoming = null, onTeamIncoming = null, onTeamDamage = null, onOutgoing = null, onAttack = null, onAttacked = null, onCrit = null, afterSkill = null, onRemove = null, persist = false, order = 0, team = false } = {}) {
        this.key = key || null;
        // team: fica com owner == null (vale para todos). Simplesmente funciona em onFighterDown (persist) e activeMods.
        this.team = !!team;
        Object.assign(this, { tag, replace, stats, mult, flags, data, onExpire, onTick, onIncoming, onTeamIncoming, onTeamDamage, onOutgoing, onAttack, onAttacked, onCrit, afterSkill, onRemove, persist, order });
        this.total = durationMs;
        this.remaining = durationMs;
        this.owner = null;               // índice do lutador na equipe (preenchido pelo Player.addMod)
    }
    get expired() { return this.remaining <= 0; }
    get left() { return this.remaining; }
    set left(v) { this.remaining = v; }
    tick(dt) { this.remaining -= dt; }
}