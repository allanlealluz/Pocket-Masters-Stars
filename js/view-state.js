const KEY = { a: 'p1', b: 'p2' };

function side(S, statics) {
    const find = (k) => S.mods.find(m => m.key === k);
    const has = (k) => !!find(k);
    const flag = (f) => S.mods.some(m => m.flags.includes(f));
    // charges: cargas guardadas de cada skill (por lutador), na mesma ordem de skills
    const team = statics.team.map((d, i) => ({ ...d, hp: S.team[i].hp, maxHp: S.team[i].maxHp, isToxic: S.team[i].toxic, charges: S.team[i].charges || [] }));
    const cast = S.cast;
    const sm = find('summon');
    const lock = find('energyLock');
    return {
        ready: true, team, activeIdx: S.active, energy: S.energy, switchCooldown: S.switchCd,
        buffs: S.stats,                                   // já inclui buffs, debuffs e passivos de auxiliar
        mods: [], consumables: [],
        status: {
            stunned: flag('stunned'), cursed: has('curse'), vulnerable: has('vulnerable'), weak: has('weak') ? 1 : 0,
            shield: has('shield'), haste: has('haste'), guard: has('guard'), counter: has('counter'),
            regen: has('regen'), bulwark: has('bulwark'),
            buffBlock: has('nobuffs'), switchBlock: has('noswitch'), healBlock: 0,
            shock: has('shock') ? {} : null, shockLock: lock ? lock.left : 0,
            charges: S.charges,
            // from..target = trecho da barra de energia que a barra roxa vai preencher; prog = % já preenchido
            channel: cast ? { idx: cast.idx, name: team[S.active].skills[cast.idx].name, from: cast.from ?? 0, target: Math.min(100, (cast.from ?? 0) + cast.need), prog: Math.min(100, cast.prog / cast.need * 100) } : null
        },
        aux: S.aux,
        summon: sm ? { name: sm.data.name, icon: sm.data.icon, mode: sm.data.mode, timeLeft: sm.left, attacksLeft: sm.data.attacksLeft } : null
    };
}

export function toLegacyState(snap, statics) {
    return {
        running: !snap.winner,
        arena: snap.arena || null,
        time: snap.time,
        cues: (snap.cues || []).map(c => ({ ...c, key: KEY[c.side] })),
        winner: snap.winner ? KEY[snap.winner] : undefined,
        logs: snap.logs,
        boxes: snap.drops.map(d => ({ id: d.id, owner: KEY[d.owner], kind: d.kind, x: d.x, y: d.y, timer: d.left })),
        p1: side(snap.a, statics.a),
        p2: side(snap.b, statics.b)
    };
}