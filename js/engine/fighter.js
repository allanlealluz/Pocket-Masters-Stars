// js/engine/fighter.js — o lutador em campo. É UM objeto só durante a luta inteira: a transformação sobrescreve os campos dele.
export class Fighter {
    constructor(sheet) {
        const c = JSON.parse(JSON.stringify(sheet));          // nunca mexe na ficha do catálogo
        this.id = c.id;
        this.name = c.name;
        this.image = c.image;
        this.rarity = c.rarity;
        this.role = c.role;
        this.types = c.types || [];
        this.atk = c.atk ?? 10;
        this.crit = c.crit ?? 0.05;
        this.eva = c.eva ?? 0.05;
        this.maxHp = c.maxHp ?? c.hp;
        this.hp = this.maxHp;
        this.skills = c.skills || [];
        this.mechanics = c.mechanics || [];                    // pulsos de chefe: [{ every: segundos, effects: [...] }]
        this.form = null;                                      // { base } enquanto transformado (ver forms.js)
        this.tier = c.tier;
        this.boss = c.boss;
        this.woundPct = 0;                                     // ferida: fração da vida máxima cortada (0 a 0.5), dura a batalha inteira
    }
    get alive() { return this.hp > 0; }
}