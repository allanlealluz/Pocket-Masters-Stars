// js/engine/forms.js — TRANSFORMAÇÃO parcial e total. A forma é aplicada NO PRÓPRIO Fighter e desfeita ao fim.
//
//   PARCIAL  { type: 'transform', duration: 15, form: { name?, image?, role?, types?, stats?, mult?, flags?, skills?: { "<slot>": skill } } }
//            muda atributos (via Modifier), tipos/nome/imagem e SUBSTITUI skills por slot (os slots não listados ficam como estão).
//   TOTAL    { type: 'transform', duration: 20, into: '<id de outro personagem>' }
//            vira outro personagem (stats, skills, tipos, mecânicas) mantendo a PROPORÇÃO de vida.
//   REVERT   { type: 'revert' }  encerra a forma na hora (útil como skill "Encerrar forma" dentro da própria forma).
//
// Por que "in-place": mecânicas (phase), postura de muralha e o resolveSkill guardam a referência do Fighter.
// Trocar o objeto quebraria isso; sobrescrever os campos mantém tudo (índice na equipe, veneno, cargas guardadas...).
// O Modifier de chave 'form' é o relógio: quando o tempo acaba (onExpire), a forma é desfeita.
//
// Este arquivo NÃO importa effects.js (o effects.js é quem importa este).
import { Modifier } from './modifiers.js';
import { restoreAllSteals, materializeSkill } from './steal.js';
import { applyProgress, enemySpent } from '../core/progression.js';
import { getProfile } from '../core/save.js';
import { applyWoundToMaxHp } from './wound.js';
import { isBossFighter } from '../core/balance.js';

// campos do Fighter que a forma pode sobrescrever (e que são guardados para voltar ao normal)
const KEYS = ['name', 'image', 'rarity', 'role', 'types', 'atk', 'crit', 'eva', 'maxHp', 'skills', 'mechanics', '_progressBase'];

// todos os efeitos de um personagem (skills + pulsos de mecânica de chefe)
function* effectsOf(c) {
    for (const s of c.skills || []) yield* (s.effects || []);
    for (const m of c.mechanics || []) yield* (m.effects || []);
}
const wantsForm = (ef) => !!ef && ef.type === 'transform' && !!ef.into;

// Despertares de transformação total podem alterar as skills da criatura (formSkillBonus).
// Vale para o "into" fixo (resolvido em attachForms) e para front/choice (resolvido em transform.js).
export function applyFormSkillBonus(ef) {
    const bonus = ef?.formSkillBonus;
    if (!bonus || !Array.isArray(ef.intoData?.skills)) return;
    for (const sk of ef.intoData.skills) {
        if (bonus.mult)
            sk.mult = Math.round(((Number(sk.mult) || 0) + Number(bonus.mult)) * 100) / 100;
        if (bonus.lifesteal) {
            sk.effects = [...(sk.effects || []), {
                type: 'lifesteal', target: 'self', percent: Number(bonus.lifesteal), floor1: true
            }];
        }
    }
}

// Resolve "into" -> ficha completa do personagem-forma, ANTES de criar o Battle (o motor é síncrono, não busca nada).
// team: lista de fichas; all: catálogo completo (inclui "formOnly" e NPCs).
// Devolve uma NOVA lista (não mexe nas fichas do catálogo). Quem não tem transformação total volta como está.
export function attachForms(team, all) {
    const byId = new Map(all.map(c => [c.id, c]));
    return team.map(c => {
        if (![...effectsOf(c)].some(wantsForm)) return c;
        const copy = JSON.parse(JSON.stringify(c));
        for (const ef of effectsOf(copy)) {
            if (!wantsForm(ef)) continue;
            const alt = byId.get(ef.into);
            if (!alt) throw new Error(`Transformação: "${ef.into}" não existe no catálogo (usado por ${c.name}).`);
            ef.intoData = JSON.parse(JSON.stringify(alt));
            applyFormSkillBonus(ef);   // "into" fixo: a ficha já está resolvida antes da luta
        }
        return copy;
    });
}

// O que a UI (inclusive a do convidado) precisa para desenhar o lutador transformado. Vai dentro do snapshot.
export const formView = (f) => ({
    name: f.name, image: f.image, rarity: f.rarity, role: f.role, types: f.types,
    atk: f.atk, crit: f.crit, eva: f.eva, skills: f.skills
});

export function enterForm(b, P, f, ef) {
    if (b.winner || !f.alive) return false;
    if (ef.into && !ef.intoData) return false;                           // "into" que não foi resolvido (forma dentro de forma): ignora
    if (f.form) leaveForm(b, P, f, { silent: true, sync: false });       // uma forma por vez: a nova parte do normal
    restoreAllSteals(b, P);                                               // a forma assume o corpo: roubos ativos terminam antes

    const def = ef.form || {}, alt = ef.intoData || null;
    const from = f.name;
    const state = f.form = { base: Object.fromEntries(KEYS.map(k => [k, f[k]])), auxId: ef._auxId || null };
    b.interrupt(P, 'transformação');                                     // os slots vão mudar: a conjuração roxa cai

    if (alt) {                                                           // TOTAL: vira outro personagem
        // o personagem da forma "herda" o seu nível; os pontos são distribuídos pela build dele
        // (os seus, se você o tiver na coleção; senão a distribuição padrão equilibrada, igual aos inimigos)
        const lvl = Math.max(1, f.level || 1);
        const entry = getProfile().chars[alt.id];
        const spent = entry?.spent || enemySpent(Math.max(0, lvl - 1));
        // front/escolha copiam um lutador que pode já ter pontos aplicados (inimigo ou reserva).
        // Voltamos aos atributos crus antes de aplicar a build da forma: sem isto os pontos somam duas vezes.
        const pb = alt._progressBase;
        const raw = pb ? { ...alt, ...pb.base, hp: pb.base.maxHp, maxHp: pb.base.maxHp } : alt;
        const prog = applyProgress(raw, { lv: lvl, spent,
            // Só o Pacto da Máscara herda os despertares do personagem copiado.
            ...(ef.inheritAwake && entry?.awake ? { awake: entry.awake } : {}) });
        // CHEFE: virar um chefe inteiro venceria o Boss Hunt sozinho — a cópia entra com 30% da vida
        // máxima (barra cheia), 50% do ataque e PERDE todas as mecânicas dele (pulsos, fases, ward, engulf…).
        const isBoss = isBossFighter(alt);
        const hpRatio = f.maxHp ? f.hp / f.maxHp : 1;
        Object.assign(f, {
            name: prog.name, image: prog.image, rarity: prog.rarity, role: prog.role, types: prog.types || [],
            atk: isBoss ? Math.max(1, Math.ceil(prog.atk * 0.5)) : prog.atk,
            crit: prog.crit, eva: prog.eva, mechanics: isBoss ? [] : prog.mechanics || [], level: lvl,
            skills: (prog.skills || []).map(s => materializeSkill(s))
        });
        f.maxHp = prog.maxHp ?? prog.hp;
        const bonus = Number(ef.hpBonusPercent) || 0;
        if (bonus > 0) f.maxHp = Math.max(1, Math.round(f.maxHp * (1 + bonus / 100)));
        if (isBoss) f.maxHp = Math.max(1, Math.ceil(f.maxHp * 0.3));
        applyWoundToMaxHp(f);                                                   // ferida persiste na batalha: reaplica sobre o máximo da forma
        f.hp = isBoss ? f.maxHp : Math.max(1, Math.round(f.maxHp * hpRatio));   // chefe: 30% da vida máxima; senão proporcional à anterior
        if (f.hp > f.maxHp) f.hp = f.maxHp;
    }
    for (const k of ['name', 'image', 'role', 'types']) if (def[k] !== undefined) f[k] = def[k];
    if (def.skills) f.skills = f.skills.map((s, i) => (def.skills[i] ? materializeSkill(def.skills[i]) : s));   // troca por slot

    // efeitos periódicos enquanto a forma durar (ex.: dano/maldição a cada X s). O effects.js normaliza
    // os efeitos e deixa ef._runTick; o form.js só chama no ritmo certo (e para de chamar quando a forma acaba).
    const tickEveryMs = Math.max(0, Number(ef.tickEveryMs) || 0);
    const runTick = typeof ef._runTick === 'function' ? ef._runTick : null;
    let tickAcc = 0;

    // o Modifier é o relógio; stats/mult/flags da forma moram nele (some junto, inclusive se o lutador cair)
    const formMod = P.addMod(new Modifier({
        key: 'form', tag: 'form', replace: true, durationMs: (Number(ef.duration) || 10) * 1000,
        stats: def.stats || {}, mult: def.mult || {}, flags: def.flags || [], data: { name: f.name },
        onTick: tickEveryMs > 0 && runTick
            ? (dt, m, owner, battle) => {
                tickAcc += dt;
                while (tickAcc >= tickEveryMs && !battle.winner) {
                    tickAcc -= tickEveryMs;
                    runTick(battle, owner);
                }
            }
            : null,
        onExpire: (m, owner, battle) => { if (f.form === state) leaveForm(battle, owner, f); }
    }));
    state.mod = formMod || null;   // referência exata: sair de uma forma não pode apagar a de outro lutador

    b.emit('transform', { side: P.side, name: f.name, from, total: !!alt, duration: ef.duration });
    if (alt && P.fighter === f) b.resyncMechanics(P);                    // chefe-forma: as mecânicas novas entram
    return true;
}

// silent: não anuncia   sync: reinstala as mecânicas do lutador   dead: o lutador caiu (restaura os dados e mantém HP 0)
export function leaveForm(b, P, f, { silent = false, sync = true, dead = false } = {}) {
    const st = f.form;
    if (!st) return false;
    restoreAllSteals(b, P, { silent: true });                             // roubos feitos durante a forma somem com ela
    f.form = null;
    if (st.mod) {
        P.removeMods(m => m === st.mod);
    } else {
        // compat: forma criada antes da referência (ou no banco) ainda é localizada pelo dono
        const owner = P.team.indexOf(f);
        P.removeMods(m => m.key === 'form' && (m.owner === owner || (owner < 0 && m.owner == null)));
    }
    if (!dead) b.interrupt(P, 'fim da transformação');
    const ratio = f.hp > 0 ? f.hp / f.maxHp : 0, formName = f.name;     // o dano tomado na forma vale proporcionalmente
    Object.assign(f, st.base);
    f.hp = ratio > 0 ? Math.max(1, Math.round(f.maxHp * ratio)) : 0;    // nunca "ressuscita" quem estava com 0
    if (!silent && !dead) b.emit('formEnd', { side: P.side, name: f.name, form: formName });
    if (sync && !dead && P.fighter === f) b.resyncMechanics(P);
    return true;
}