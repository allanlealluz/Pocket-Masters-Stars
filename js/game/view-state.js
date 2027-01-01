import { isStealMod } from '../engine/steal.js';

const KEY = { a: 'p1', b: 'p2' };

// Estados que a UI mostra com contagem regressiva. Quando a chave do STATUS é diferente
// da chave do Modifier (ex.: "stunned" vem do mod "stun"), a tradução fica aqui.
const TIMER_ALIAS = {
    stunned: 'stun', cursed: 'curse', critResist: 'crit_resist', protectorInverse: 'protector_inverse',
    buffBlock: 'nobuffs', switchBlock: 'noswitch'
};
const TIMER_KEYS = ['stunned', 'cursed', 'vulnerable', 'weak', 'frostbite', 'incuravel', 'blind', 'shield', 'haste', 'guard', 'critResist',
    'counter', 'focus', 'efficiency', 'intangible', 'bulwark', 'protector', 'protectorInverse',
    'revive', 'immortal', 'controle', 'shock', 'flames', 'buffBlock', 'switchBlock', 'limbo',
    'regen', 'bleed'];

function side(S, statics) {
    // Mod de equipe (owner == null / team) vale para todos; o pessoal só vale para quem está na frente.
    // Sem este filtro, um debuff da reserva aparecia no selo do lutador ativo (e vice-versa).
    const mine = (m) => m.owner == null || m.team || m.owner === S.active;
    const find = (k) => {
        // Regeneração cria um mod por fonte (`regen:1`, `regen:2`...): o selo mostra a maior duração.
        if (k === 'regen') {
            return S.mods.filter(m => String(m.key || '').startsWith('regen:') && mine(m))
                .reduce((best, m) => !best || Number(m.left) > Number(best.left) ? m : best, null);
        }
        return S.mods.find(m => m.key === (TIMER_ALIAS[k] || k) && mine(m));
    };
    const has = (k) => !!find(k);
    const flag = (f) => S.mods.some(m => mine(m) && (m.flags || []).includes(f));
    // ms restantes; Infinity (revive, por exemplo) vira 0 e não ganha número na tela
    const leftMs = (k) => { const m = find(k); return m && Number.isFinite(m.left) ? m.left : 0; };
    const timers = Object.fromEntries(TIMER_KEYS.map(k => [k, leftMs(TIMER_ALIAS[k] || k)]));
    // charges: cargas guardadas de cada skill (por lutador), na mesma ordem de skills
    // snapshot pode trazer dados dinâmicos (ex.: transformação); eles têm prioridade sobre os estáticos
    const team = statics.team.map((d, i) => {
        const f = S.team[i] || {};
        const dyn = {};
        for (const k of ['name', 'image', 'rarity', 'role', 'types', 'atk', 'crit', 'eva', 'skills', 'form']) if (f[k] !== undefined) dyn[k] = f[k];
        return { ...d, ...dyn, hp: f.hp, maxHp: f.maxHp, isToxic: !!f.toxic,
            toxic: f.toxic ? { dmg: f.toxic.dmg, ticks: f.toxic.ticks } : null,
            limbo: !!f.limbo, charges: f.charges || [] };
    });
    const cast = S.cast;
    const summons = S.mods.filter(m => m.tag === 'summon').map(m => ({
        name: m.data?.name || 'Boneco', icon: m.data?.icon || '🪆', mode: m.data?.mode || 'assist',
        timeLeft: m.left, attacksLeft: m.data?.attacksLeft ?? null,
        hp: m.data?.hp || 0, maxHp: m.data?.maxHp || 0
    }));
    const sm = summons[0] || null;
    // Invocação completa: um slot à parte (não entra em `team`), com HP, energia e skills próprias.
    const invocations = S.mods.filter(m => m.tag === 'invoke').map(m => {
        const dd = m.data || {};
        const oi = m.owner == null ? S.active : m.owner;
        return {
            name: dd.name || 'Invocação', icon: dd.icon || '✨', image: dd.image || '',
            hp: Number(dd.hp) || 0, maxHp: Number(dd.maxHp) || 0,
            timeLeft: Number.isFinite(m.left) ? m.left : 0,
            energy: Number(dd.energy) || 0, energyMax: Number(dd.energyMax) || 100,
            energyMode: dd.energyMode || 'own', energyRegen: Number.isFinite(Number(dd.energyRegen)) ? Number(dd.energyRegen) : 6,
            owner: oi, ownerName: statics.team?.[oi]?.name || '',
            atkPercent: dd.atkPercent ?? 60,
            criteria: dd.criteria || null,
            skills: Array.isArray(dd.skills) ? dd.skills : [],
            usesLeft: Array.isArray(dd.usesLeft) ? dd.usesLeft : null
        };
    });
    const invocation = invocations[0] || null;
    const lock = find('energyLock');
    const bw = find('bulwark');
    const prot = find('protector');
    const inv = find('protector_inverse');
    const castName = cast ? (team[S.active]?.skills?.[cast.idx]?.name || statics.team[S.active]?.skills?.[cast.idx]?.name || '') : '';
    // roubo ativo: marca o slot que está ocupado pela skill roubada (a skill em si já vem no snapshot).
    // Pode haver mais de um ao mesmo tempo (roubo + cópia em slots diferentes), então vira uma lista.
    for (const st of S.mods.filter(isStealMod)) {
        const i = st.data?.owner ?? S.active;
        if (!team[i]) continue;
        (team[i].stolen ||= []).push({ slot: st.data?.slot ?? -1, from: st.data?.from || '', left: st.left || 0, mode: st.data?.mode || 'steal' });
    }
    // boss: fases (do JSON do chefe, com o gatilho de cada uma) e barras de luz (mecânica ward)
    const mechs = statics.team[S.active]?.mechanics || [];
    const phases = mechs.map((m, i) => m.type === 'phase'
        ? { hpBelow: m.hpBelow ?? 0.5, banner: m.banner || '', on: !!find(`mech:${i}:on`) }
        : null).filter(Boolean).sort((x, y) => y.hpBelow - x.hpBelow);
    const wd = S.mods.find(m => m.data?.mech === 'ward');
    // Buffs de atributo (stat fixo e stat_pct): a UI precisa do valor E do tempo restante.
    // O modificador desses efeitos não tem `key`, então localizamos pelo que ele altera.
    const statBuff = (k) => {
        // `weak` é um debuff de ATK com seu próprio selo 📉WEAK: não pode virar um ⚔️-10 duplicado.
        const contributors = S.mods.filter(m => mine(m) && !(k === 'atk' && m.key === 'weak') && !(k === 'eva' && m.key === 'frostbite')
            && ((m.stats?.[k] || 0) !== 0 || (m.mult?.[k] ?? 1) !== 1));
        const weakFlat = k === 'atk'
            ? S.mods.filter(m => mine(m) && m.key === 'weak').reduce((a, m) => a + (m.stats?.atk || 0), 0)
            : k === 'eva'
                ? S.mods.filter(m => mine(m) && m.key === 'frostbite').reduce((a, m) => a + (m.stats?.eva || 0), 0)
                : 0;
        const left = contributors.reduce((a, m) => Math.max(a, Number.isFinite(m.left) ? m.left : 0), 0);
        return { flat: (S.stats?.[k] || 0) - weakFlat, pct: Math.round(((S.mult?.[k] ?? 1) - 1) * 1000) / 10, left };
    };
    const statBuffs = Object.fromEntries(['atk', 'crit', 'eva'].map(k => [k, statBuff(k)]));
    return {
        ready: true, team, activeIdx: S.active, energy: S.energy, switchCooldown: S.switchCd,
        boss: statics.boss || null,
        phases,
        ward: wd ? { bars: [...(wd.data.bars || [])], max: wd.data.max || 1, count: wd.data.count || 0, left: wd.left || 0 } : null,
        buffs: S.stats,                                   // já inclui buffs, debuffs e passivos de auxiliar
        mult: { atk: 1, crit: 1, eva: 1, cost: 1, ...(S.mult || {}) },  // multiplicadores percentuais (stat_pct/eficiência)
        mods: S.mods || [], consumables: [],
        status: {
            // timers: ms restantes de cada status, no mesmo vocabulário de `status` (usado pelos selos do battle)
            timers,
            stunned: flag('stunned'), cursed: has('curse'), vulnerable: has('vulnerable'), weak: has('weak') ? 1 : 0, frostbite: has('frostbite') ? 1 : 0, incuravel: has('incuravel') ? 1 : 0, blind: has('blind') ? 1 : 0,
            shield: has('shield'), haste: has('haste'), guard: has('guard'), critResist: has('crit_resist'), counter: has('counter'),
            focus: has('focus'), efficiency: has('efficiency'),
            regen: has('regen'), bleed: has('bleed'), toxic: team[S.active]?.toxic || null, intangible: has('intangible'),
            bulwark: bw ? { stacks: bw.data?.stacks || 0, max: bw.data?.max || 0, reduce: bw.data?.reduce || 0, dmg: bw.data?.dmg || 0 } : null,
            protector: prot ? { share: prot.data?.share ?? 0.5, reduce: prot.data?.reduce ?? 0.3 } : null,
            protectorInverse: inv ? { share: inv.data?.share ?? 1 } : null,
            buffBlock: has('nobuffs'), switchBlock: has('noswitch'), healBlock: 0,
            limbo: !!team[S.active]?.limbo,     // limbo é pessoal: só aparece no selo de quem está fora
            revive: has('revive'), immortal: has('immortal'), controle: find('controle') ? (find('controle').data?.pending ? 'pending' : 'locked') : null,
            flames: has('flames') ? 1 : 0, noHeal: flag('noHeal') ? 1 : 0,
            shock: has('shock') ? {} : null, shockLock: lock ? lock.left : 0,
            charges: S.charges,
            statBuffs,                                   // atk/crit/eva: valor fixo, percentual e tempo restante
            // from..target = trecho da barra de energia que a skill roxa drenou (o gasto é definitivo); prog = % já preenchido
            channel: cast ? { idx: cast.idx, name: castName, from: cast.from ?? 0, target: Math.min(100, (cast.from ?? 0) + cast.need), prog: Math.min(100, cast.prog / cast.need * 100) } : null
        },
        aux: S.aux,
        struct: S.struct || null,
        structs: S.structs || (S.struct ? [S.struct] : []),
        summon: sm,
        summons,
        invocation,
        invocations
    };
}

export function toLegacyState(snap, statics) {
    return {
        running: !snap.winner,
        arena: snap.arena || null,
        arenaFx: snap.fx || null,                // efeitos de arena (ex.: chefe que deixa tudo vermelho)
        bg: snap.bg || null,                      // fundo da arena (id em js/arena-bg.js)
        time: snap.time,
        cues: (snap.cues || []).map(c => ({ ...c, key: KEY[c.side] })),
        winner: snap.winner ? KEY[snap.winner] : undefined,
        boss: statics.boss || null,               // Boss Hunt: nome, ícone, descrição e fases do chefe
        level: snap.level ?? null,
        logs: snap.logs,
        boxes: snap.drops.map(d => ({ id: d.id, owner: KEY[d.owner], kind: d.kind, x: d.x, y: d.y, timer: d.left })),
        p1: side(snap.a, statics.a),
        p2: side(snap.b, statics.b)
    };
}