// js/engine/modifiers.js — UM conceito para tudo que "fica preso num jogador por um tempo":
// buffs, debuffs, stun, maldição, escudo, pressa, passivos de auxiliar, boneco, choque...
//
//   stats   : somados aos atributos do lutador      { atk: 4, eva: -10 }
//   mult    : multiplicadores                        { regen: 2, dealt: 1.3, taken: 0.7, crit: 1.5 }
//   flags   : propriedades booleanas                 ['stunned','noBuffs','noSwitch','sureHit','counterStance','energyLock']
//   tag     : 'buff' | 'debuff' | 'aux' | 'summon'   (dispel tira 'buff', cleanse tira 'debuff'; aux/summon ninguém tira)
//   key     : mesma chave = renova a duração em vez de empilhar (replace:true = substitui por inteiro)
//   persist : sobrevive à queda do lutador da frente (auxiliar e boneco)
//   order   : ordem de onIncoming (escudo -10, contra-ataque 0, guarda 10)
//
// Ganchos (todos recebem o dono e a batalha no fim):
//   onIncoming(hit, m, owner, b)   antes de cada golpe entrar: altera ou cancela (escudo, guarda, contra-ataque)
//   onAttack(ctx, m, owner, b)     dono atacou e causou dano (roubo de vida do auxiliar)
//   onAttacked(ctx, m, owner, b)   dono foi atacado e levou dano (reflexo, eventos do auxiliar)
//   afterSkill(ctx, m, owner, b)   no fim de toda skill de dano, nos dois lados (bonecos)
//   onTick(dt, m, owner, b)        todo tick (choque)
export class Modifier {
    constructor({ key = null, durationMs = Infinity, tag = 'buff', stats = {}, mult = {}, flags = [],
                  order = 0, persist = false, replace = false, data = null,
                  onIncoming = null, onAttack = null, onAttacked = null, afterSkill = null, onTick = null } = {}) {
        Object.assign(this, { key, left: durationMs, tag, stats, mult, flags: new Set(flags), order, persist, replace, data,
                              onIncoming, onAttack, onAttacked, afterSkill, onTick });
    }
}
