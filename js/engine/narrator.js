// js/engine/narrator.js — transforma eventos do motor em linhas de log. O motor só emite fatos; o texto mora aqui.
const C = { dmg: '#ff7675', heal: '#55efc4', buff: '#f6b93b', dim: '#aaa' };
const STATUS_TXT = {
    counter: '⚔️ entrou em POSE DE CONTRA-ATAQUE', shield: '🔰 ergueu um ESCUDO', guard: '🛡️ ergueu a GUARDA (dano pela metade)', crit_resist: '🛡️ ativou RESISTÊNCIA A CRÍTICO (só corta dano de crítico)', haste: '⚡ está com PRESSA',
    stun: '⛔ foi ATORDOADO', curse: '☠️ foi AMALDIÇOADO', vulnerable: '💔 ficou VULNERÁVEL', weak: '📉 ficou com WEAK', frostbite: '❄️ ficou com GELO', incuravel: '🚫 ficou INCURÁVEL (não pode ser curado)', blind: '🙈 ficou CEGO (acerto reduzido em 50%)',
    nobuffs: '🚫 não pode receber buffs', noswitch: '⛓️ não pode trocar de lutador',
    intangible: '👻 ficou INTANGÍVEL', limbo: '🌑 foi para o LIMBO (fora da luta)', bulwark: '🧱 assumiu a POSTURA DE MURALHA',
    protector: '🛡️ virou o PROTETOR da equipe', protector_inverse: '🔁 ativou REFLEXÃO',
    energylock: '⏳ teve a BARRA DE ENERGIA travada', flames: '🔥 está PEGANDO FOGO', bleed: '🩸 está SANGRANDO (atacar piora)', controle: '😵 está com CONTROLE MENTAL!',
    focus: '🎯 está com FOCO (acertos garantidos)', efficiency: '⚡ está com EFICIÊNCIA (custos reduzidos)',
    healBlocked: '🚫 NÃO conseguiu se curar (chamas)'
};
const TAG_TXT = {
    counter: '⚔️ POSE DE CONTRA-ATAQUE', shield: '🔰 ESCUDO', guard: '🛡️ GUARDA', crit_resist: '🛡️ RESIST. CRÍTICO', haste: '⚡ PRESSA', stun: '⛔ ATORDOADO', curse: '☠️ MALDIÇÃO',
    vulnerable: '💔 VULNERÁVEL', weak: '📉 WEAK', frostbite: '❄️ GELO', incuravel: '🚫 INCURÁVEL', blind: '🙈 CEGUEIRA', nobuffs: '🚫 SEM BUFFS', noswitch: '⛓️ SEM TROCA', intangible: '👻 INTANGÍVEL', limbo: '🌑 LIMBO',
    bulwark: '🧱 MURALHA', protector: '🛡️ PROTETOR', protector_inverse: '🔁 REFLEXÃO', energylock: '⏳ BARRA TRAVADA', flames: '🔥 CHAMAS', bleed: '🩸 SANGRAMENTO', healBlocked: '🚫 SEM CURA', controle: '😵 CONTROLE MENTAL',
    focus: '🎯 FOCO', efficiency: '⚡ EFICIÊNCIA'};
const team = (s) => (s === 'a' ? 'AZUL' : 'VERMELHA');

const T = {
    arena:       (e) => (e.text ? [e.text, C.buff] : null),
    start:       () => ['A Batalha Começou!', C.buff],
    skill:       (e) => e.wild ? [`🎲 ${e.name} usou ${e.wild} e saiu ${e.skill} (de ${e.from})!`, C.buff] : [e.aoe ? `🌪️ ${e.name} usou ${e.skill} atacando TODA A EQUIPE!` : `⚔️ ${e.name} usou ${e.skill}!`, C.buff],
    skillSteal:  (e) => [e.mode === 'copy' ? `📋 ${e.name} COPIOU ${e.skill} de ${e.from}! (${e.duration}s)` : `🌀 ${e.name} ROUBOU ${e.skill} de ${e.from}! (${e.duration}s)`, C.buff],
    skillReturn: (e) => [`↩️ ${e.name} devolveu ${e.skill} e recuperou ${e.back}.`, C.dim],
    status:      (e) => [`${e.name}: ${STATUS_TXT[e.kind] || e.kind}${e.duration ? ` (${e.duration}s)` : ''}`, ['haste', 'shield', 'guard', 'crit_resist', 'counter', 'regen', 'bulwark', 'intangible', 'protector', 'protector_inverse', 'focus', 'efficiency'].includes(e.kind) ? C.buff : C.dmg],    countered:   (e) => [`⚔️ ${e.name} CONTRA-ATACOU! Recebeu ${e.taken} e devolveu ${e.reflected}!`, C.buff],
    cast:        (e) => [`🟣 ${e.name} começa a canalizar ${e.skill}...`, C.buff],
    release:     (e) => [`🟣 ${e.name} libera ${e.skill}!`, C.buff],
    charging:    (e) => [`⏳ ${e.name} está carregando a habilidade... (${e.n}/${e.of})`, C.buff],
    fullCharge:  (e) => [`🔥 CARGA MÁXIMA! ${e.name} disparou a habilidade!`, C.dmg],
    interrupted: (e) => [`💢 ${e.skill} foi INTERROMPIDA (${e.why})!`, C.dmg],
    dodge:       (e) => [`💨 ${e.name} ESQUIVOU!`, C.dim],
    graze:       (e) => [`💥 ${e.name} ainda levou ${e.amount} do impacto bruto!`, C.dmg],
    critReact:   (e) => [`💢 ${e.name} reagiu ao crítico de ${e.by || 'alguém'}!`, C.buff],
    blocked:     (e) => [`🛡️ O escudo protegeu ${e.name} e quebrou!`, C.heal],
    damage:      (e) => [`${e.crit ? '💥 CRÍTICO! ' : ''}${e.source ? e.source + ': ' : ''}${e.name} sofreu ${e.amount} de dano!${e.eff > 1 ? ' (Efetivo 🔥)' : e.eff < 1 ? ' (Pouco Efetivo 🛡️)' : ''}`, e.eff > 1 ? C.buff : C.dmg],
    heal:        (e) => e.amount > 0 ? [`${e.name} recuperou ${e.amount} HP!`, C.heal] : null,
    down:        (e) => [`☠️ ${e.name} foi derrotado!`, C.dmg],
    reaper:      (e) => [`💀 ${e.name} CEIFOU ${e.target}!${e.energy ? ` +${e.energy} de energia` : ''}${e.duration ? ` · buffs +${e.duration}s` : ''}${e.heal ? ` · time curou ${e.heal} HP` : ''}${e.buff ? ` · ${({ haste: 'Pressa', focus: 'Foco', efficiency: 'Eficiência', regen: 'Regeneração' })[e.buff] || e.buff} para o time` : ''}`, C.buff],
    repel:       (e) => [`💨 ${e.by || 'O oponente'} EMPURROU ${e.name} para fora de campo! (${e.swapLock}s sem poder trocar)`, C.buff],
    controle:    (e) => [`😵 ${e.name} está sob CONTROLE MENTAL! ${e.pending ? `Armando por ${e.pending}s...` : 'Fulga os seus golpes!'} Só habilidades de custo ≤ ${e.maxCost}E.`, C.dmg],
    controleLock: (e) => [`😵 ${e.name} TRAVOU no controle — o ataque dele agora volta contra o time dele!`, C.dmg],
    controleLocked: (e) => [`😵 ${e.name} não conseguiu conjurar — o controle tomou a mente dele!`, C.dim],
    controleEnd: (e) => [`↩️ ${e.name} se livrou do CONTROLE MENTAL!`, C.dim],
    controleBlocked: (e) => [`😵 CONTROLE: ${e.name} não conseguiu conjurar "${e.skill}" (custo ${e.cost}E > limite de ${e.max}E)!`, C.dim],
    revive:      (e) => [`🔥 ${e.name} RENASCEU com ${e.percent}% da vida máxima!`, C.heal],
    reviveMark:  (e) => [`🔥 ${e.name} carrega a MARCA DO RENASCIMENTO (volta com ${e.percent}% da vida ao cair)!`, C.buff],
    immortal:    (e) => [`✨ ${e.name} se recusa a cair! (Imortalidade, ficou com ${e.hp} HP)`, C.buff],
    immortalMark:(e) => [`✨ ${e.name} ativou IMORTALIDADE por ${e.duration || 10}s (1x por batalha)!`, C.buff],
    switch:      (e) => [e.forced ? `🔄 ${e.name} entrou no lugar do aliado caído!` : `${e.name} assumiu a linha de frente!`, C.buff],
    transform:   (e) => [e.total ? `✨ ${e.from} se transformou em ${e.name}!${e.duration ? ` (${e.duration}s)` : ''}` : `✨ ${e.from} mudou de forma: ${e.name}!${e.duration ? ` (${e.duration}s)` : ''}`, C.buff],
    formEnd:     (e) => [`↩️ ${e.form || e.name} voltou ao normal (${e.name}).`, C.dim],
    toxic:       (e) => [e.renewed ? `🦠 TOXIC de ${e.name} foi RENOVADO!` : `🦠 TOXIC em ${e.name}: perderá ${e.dmg} HP por segundo!`, C.dmg],
    toxicEnd:    (e) => [`🧪 O organismo de ${e.name} venceu a infecção tóxica.`, C.dim],
    bleedStart:  (e) => [`🩸 ${e.name} está SANGRANDO por ${e.duration}s: se atacar, leva parte do próprio dano no próximo pulso!`, C.dmg],
    bleedStrike: (e) => [`🩸 ${e.name} sangrou pelo ataque que deu: levou ${e.amount} de dano em si (pulso base ${e.base})!`, C.dmg],
    shockStart:  (e) => [`🔌 SHOCK em ${e.name}! (${e.duration}s)`, C.dmg],
    freeze:      (e) => [e.amount >= 100 ? `Congelamento Total! Energia de ${e.name} foi a zero!` : `Congelamento! ${e.name} perdeu ${e.amount} de Energia!`, C.dmg],
    energyDrain: (e) => [`💧 ${e.name} perdeu ${e.amount} de energia!`, C.dmg],
    steal:       (e) => [`🌀 ${e.name} teve ${e.amount} de energia ROUBADA${e.to ? ' por ' + e.to : ''}!`, C.dmg],
    energySwap:  (e) => [`🔄 ${e.by} trocou as barras: você ficou com ${e.mine}E (a dele) e ele com ${e.theirs}E (a sua)!`, C.buff],
    invert:      (e) => [`🔁 INVERSO: ${e.by} trocou ${e.toMe} efeito(s) seu(s) pelos ${e.toYou} dele(s)!`, C.dmg],
    ward:        (e) => [e.failed ? `🔆 ${e.name}: ${e.failed} barra(s) de luz resistiram e endureceram o chefe!` : `🔆 ${e.name}: ${(e.bars || []).length} barra(s) de luz — quebre todas antes que endureçam!`, e.failed ? C.dmg : C.buff],
    wardBreak:   (e) => [`💥 Barra de luz quebrada! Restam ${e.left} de ${e.total}.`, C.buff],
    dispel:      (e) => e.lostIntangible
        ? [`🚫 ${e.name} teve o INTANGÍVEL DISSIPADO — agora pode ser atingido!`, C.dmg]
        : [e.count ? `🧹 ${e.name} perdeu ${e.count} buff(s)!` : `🧹 ${e.name} não tinha buffs.`, e.count ? C.buff : C.dim],
    cleanse:     (e) => [e.count ? `✨ ${e.name} foi purificado de ${e.count} debuff(s)!` : `✨ ${e.name} não tinha debuffs.`, e.count ? C.buff : C.dim],
    buffBlocked: (e) => [`🚫 Buff bloqueado em ${e.name}!`, C.dmg],
    healBlocked: (e) => [`🚫 ${e.name} NÃO conseguiu se curar (chamas)!`, C.dmg],
    intangible:  (e) => [`👻 ${e.name} ficou INTANGÍVEL: golpes e efeitos passam direto!`, C.buff],
    limbo:       (e) => [`🌑 ${e.name} foi para o LIMBO por ${e.duration}s: saiu do jogo, outro lutador assume!`, C.dmg],
    limboEnd:    (e) => [`🌑 ${e.name} voltou do LIMBO.`, C.buff],
    limboAvoid:  (e) => [`🌑 ${e.name} está no LIMBO — o golpe não encosta!`, C.dim],
    bulwark:     (e) => [`🧱 ${e.name}: MURALHA ${e.stacks}/${e.max}${e.reduce ? ` (-${Math.round(e.reduce)}% de dano recebido)` : ''}${e.dmg ? ` (+${Math.round(e.dmg)}% de dano causado)` : ''}${e.decayed ? ' — um acúmulo se desfez' : ''}`, C.buff],
    protector:   (e) => [`🛡️ ${e.name} absorveu ${e.amount} de dano de ${e.from}!`, C.buff],
    protectorInverse: (e) => [`🔁 REFLEXÃO: ${e.name} desviou ${e.amount} de dano para ${e.to}!`, C.buff],
    skillSwap:   (e) => [`🔁 ${e.name} trocou de habilidades: ${e.count} novos golpes entram em campo!`, C.buff],
    wound:       (e) => e.cut > 0
        ? [`🩸 ${e.name} sofreu FERIDA: -${e.cut} de vida máxima (total ${e.totalPct}%)!`, C.dmg]
        : [`🩸 ${e.name} já está com a ferida no máximo (${e.totalPct}%).`, C.dim],
    summon:      (e) => [`${e.icon} ${e.name} foi invocado! ${e.types?.length ? `(CORROMPIDO: ${e.types.join(', ')}) ` : ''}(${e.mode === 'assist' ? 'ataca junto com a equipe' : e.mode === 'volley' ? 'dispara sozinho' : e.mode === 'buff' ? 'dará buff à equipe' : 'revida quando a equipe é atacada'})`, C.buff],
    summonEnd:   (e) => [`${e.icon} ${e.name} se desfez.`, C.dim],
    summonHit:   (e) => [`${e.icon || '🪆'} ${e.name} levou ${e.amount} de dano${e.area ? ' em área' : ''}!`, C.dmg],
    invoke:      (e) => [`${e.icon || '✨'} ${e.name} foi invocada${e.owner ? ` por ${e.owner}` : ''}! (${e.hp} HP)`, C.buff],
    invokeAct:   (e) => [`${e.icon || '✨'} ${e.name} usou ${e.skill}! ${e.why === 'assist' ? '(junto com o dono)' : e.why === 'retaliate' ? '(revidando)' : e.why === 'support' ? '(suporte)' : '(por conta própria)'}`, C.buff],
    invokeHit:   (e) => [`${e.icon || '✨'} ${e.name} levou ${e.amount} de dano em área!${e.maxHp ? ` (${Math.max(0, e.hp)}/${e.maxHp} HP)` : ''}`, C.dmg],
    invokeEnd:   (e) => [`${e.icon || '✨'} ${e.name} se desfez${e.reason === 'ownerDown' ? ' porque o dono caiu' : e.reason === 'broken' ? ' (HP zerado)' : e.reason === 'replaced' ? ' (substituída)' : '.'}`, C.dim],
    mech:        (e) => [`👑 ${e.name}: ${e.title}${e.sub ? ' — ' + e.sub : ''}`, C.dmg],
    drop:        (e) => [e.kind === 'battery' ? `🔋 Uma Bateria apareceu para a equipe ${team(e.side)}!` : `🎁 Uma Caixa Surpresa apareceu para a equipe ${team(e.side)}!`, C.buff],
    boxOpen:     (e) => [e.good ? '🎁 A caixa concedeu um BUFF!' : '🎁 A caixa amaldiçoou o inimigo!', e.good ? C.buff : C.dmg],
    battery:     (e) => [`🔋 Bateria! ${e.name} +${e.amount}%`, C.buff],
    auxOn:       (e) => [`${e.icon} ${e.name} ATIVADO!`, C.buff],
    auxUse:      (e) => [`${e.icon} ${e.name} ativado!`, C.buff],
    auxEnd:      (e) => [`${e.icon} ${e.name} se esgotou.`, C.dim],
    winner:      (e) => [`🏆 A equipe ${team(e.side)} venceu!`, C.buff]
};

export function narrate(e) {
    const r = T[e.type]?.(e);
    return r ? { m: r[0], c: r[1] } : null;
}

// Avisos curtos para a tela. Cada um é { side (em quem aparece), kind: 'banner' | 'tag', text, sub?, tone? }.
export function cueOf(e) {
    const tag = (side, text, tone = 'info') => ({ side, kind: 'tag', text, tone });
    switch (e.type) {
        case 'arena':       return e.tag ? [tag(e.side, e.tag, e.tone || 'info')] : [];
        case 'skill': case 'release': case 'cast': {
            const sub = [e.type === 'cast' ? '🟣 CANALIZANDO...' : e.type === 'release' ? '🟣 LIBERADA!' : '',
                e.aoe ? '🌪️ GOLPE EM ÁREA' : '', e.hits > 1 ? `${e.hits} golpes` : '', e.wild ? '🎲 MAGIA CAÓTICA · de ' + e.from : ''].filter(Boolean).join(' · ');
            const out = [{ side: e.side, kind: 'banner', text: e.skill, sub, tone: e.stype || 'dmg' }];
            if (e.aoe && e.type !== 'cast') out.push(tag(e.side === 'a' ? 'b' : 'a', '🌪️ ATINGIDO EM ÁREA', 'bad'));
            return out;
        }
        case 'mech':        return e.title ? [{ side: e.side, kind: 'banner', text: e.title, sub: e.sub || '', tone: e.tone || 'dmg' }] : [];
        case 'skillSteal':  return e.mode === 'copy'
            ? [{ side: e.side, kind: 'banner', text: `📋 ${e.skill}`, sub: `COPIADA DE ${String(e.from).toUpperCase()} · ${e.duration}s`, tone: 'buff' }, tag(e.side, '📋 HABILIDADE COPIADA', 'good')]
            : [{ side: e.side, kind: 'banner', text: `🌀 ${e.skill}`, sub: `ROUBADA DE ${String(e.from).toUpperCase()} · ${e.duration}s`, tone: 'buff' }, tag(e.side, '🌀 HABILIDADE ROUBADA', 'good')];
        case 'skillReturn': return [tag(e.side, e.mode === 'copy' ? '↩️ CÓPIA ACABOU' : '↩️ ROUBO ACABOU', 'info')];
        case 'skillSwap':   return [tag(e.side, '🔁 TROCOU DE HABILIDADES!', 'bad')];
        case 'status':      return TAG_TXT[e.kind] ? [tag(e.side, TAG_TXT[e.kind], ['haste', 'shield', 'guard', 'crit_resist', 'counter', 'regen', 'bulwark', 'intangible', 'protector', 'protector_inverse', 'focus', 'efficiency'].includes(e.kind) ? 'good' : 'bad')] : [];        case 'countered':   return [tag(e.side, '⚔️ CONTRA-ATACOU!', 'good')];
        case 'dodge':       return [tag(e.side, '💨 ESQUIVOU!', 'info')];
        case 'graze':       return [tag(e.side, `💥 ${e.amount}`, 'bad')];
        case 'critReact':   return [tag(e.side, '💢 REAGIU AO CRÍTICO!', 'good')];
        case 'blocked':     return [tag(e.side, '🛡️ BLOQUEOU!', 'good')];
        case 'interrupted': return [tag(e.side, '💢 INTERROMPIDA!', 'bad')];
        case 'freeze':      return [tag(e.side, '❄️ ENERGIA CONGELADA', 'bad')];
        case 'energyDrain': return [tag(e.side, `💧 ENERGIA -${e.amount}`, 'bad')];
        case 'steal':       return [tag(e.side, `🌀 ENERGIA ROUBADA -${e.amount}`, 'bad')];
        case 'ward':        return e.failed ? [tag(e.side, '🔆 LUZ ENDURECIDA', 'bad')] : [{ side: e.side, kind: 'banner', text: '🔆 BARRAS DE LUZ', sub: `${(e.bars || []).length} barra(s) — quebre todas!`, tone: 'buff' }];
        case 'wardBreak':   return [tag(e.side, `💥 BARRA QUEBRADA (${e.left})`, 'good')];
        case 'revive':     return [tag(e.side, '🔥 RENASCEU!', 'good')];
        case 'reviveMark': return [tag(e.side, '🔥 MARCA DO RENASCIMENTO', 'good')];
        case 'immortal':   return [tag(e.side, '✨ IMORTAL!', 'good')];
        case 'immortalMark': return [tag(e.side, '✨ IMORTALIDADE', 'good')];
        case 'reaper':      return [tag(e.side, '💀 CEIFADOR!', 'good')];
        case 'repel':      return [tag(e.side === 'a' ? 'b' : 'a', '💨 EMPURROU!', 'good'), tag(e.side, '💨 EMPURRADO!', 'bad')];
        case 'toxic':       return e.renewed ? [] : [tag(e.side, '🦠 TOXIC', 'bad')];
        case 'controle':    return [tag(e.side, e.pending ? '😵 CONTROLE (2s)' : '😵 CONTROLE MENTAL', 'bad')];
        case 'controleLock': return [tag(e.side, '😵 TRAVOU NO CONTROLE', 'bad')];
        case 'controleEnd': return [tag(e.side, '↩️ CONTROLE ACABOU', 'info')];
        case 'controleLocked': return [tag(e.side, '😵 CONTROLE BLOQUEADO', 'bad')];
        case 'controleBlocked': return [tag(e.side, '😵 BLOQUEADO PELO CONTROLE', 'bad')];
        case 'bleedStrike': return [tag(e.side, `🩸 SANGRAMENTO -${e.amount}`, 'bad')];
        case 'shockStart':  return [tag(e.side, '🔌 SHOCK', 'bad')];
        case 'dispel':      return e.count ? [tag(e.side, e.lostIntangible ? '🚫 INTANGÍVEL DISSIPADO' : '🧹 BUFFS REMOVIDOS', 'bad')] : [];
        case 'cleanse':     return e.count ? [tag(e.side, '✨ PURIFICADO', 'good')] : [];
        case 'buffBlocked': return [tag(e.side, '🚫 BUFF BLOQUEADO', 'bad')];
        case 'healBlocked': return [tag(e.side, '🚫 SEM CURA!', 'bad')];
        case 'intangible':  return [tag(e.side, '👻 INTANGÍVEL', 'good')];
        case 'limbo':       return [tag(e.side, '🌑 LIMBO!', 'bad')];
        case 'limboEnd':    return [tag(e.side, '🌑 VOLTOU DO LIMBO', 'good')];
        case 'limboAvoid':  return [tag(e.side, '🌑 FORA DO JOGO', 'info')];
        case 'bulwark':     return [tag(e.side, `🧱 MURALHA ${e.stacks}/${e.max}`, e.decayed ? 'info' : 'good')];
        case 'protector':   return [tag(e.side, '🛡️ ABSORVEU', 'good')];
        case 'protectorInverse': return [tag(e.side === 'a' ? 'b' : 'a', '🔁 DANO DESVIADO', 'bad')];
        case 'wound':       return e.cut > 0 ? [tag(e.side, `🩸 FERIDA -${e.totalPct}%`, 'bad')] : [tag(e.side, '🩸 FERIDA MÁXIMA', 'info')];
        case 'summon':      return [tag(e.side, `${e.icon} ${e.name}${e.types?.length ? ' ☠️' : ''}`, 'bad')];
        case 'summonHit':   return [tag(e.side, `${e.icon || '🪆'} ${e.name} -${e.amount}${e.area ? ' 🌪️' : ''}`, 'bad')];
        case 'invoke':      return [tag(e.side, `${e.icon || '✨'} ${e.name}`, 'good')];
        case 'invokeAct':   return [{ side: e.side, kind: 'banner', text: e.skill,
            sub: `${e.icon || '✨'} ${e.name} · ${e.why === 'assist' ? 'JUNTO COM O DONO' : e.why === 'retaliate' ? 'REVIDANDO' : e.why === 'support' ? 'SUPORTE' : 'POR CONTA PRÓPRIA'}`,
            tone: 'buff' }];
        case 'invokeHit':   return [tag(e.side, `${e.icon || '✨'} ${e.name} -${e.amount}${e.area ? ' 🌪️' : ''}`, 'bad')];
        case 'invokeEnd':   return [tag(e.side, `${e.icon || '✨'} ${e.name} ${e.reason === 'ownerDown' ? 'caiu com o dono' : e.reason === 'broken' ? 'foi destruída' : e.reason === 'replaced' ? 'foi substituída' : 'se desfez'}`, 'info')];
        case 'transform':   return [{ side: e.side, kind: 'banner', text: e.name, sub: e.total ? '✨ TRANSFORMAÇÃO!' : '✨ MUDOU DE FORMA!', tone: 'buff' }, tag(e.side, '✨ TRANSFORMADO', 'good')];
        case 'formEnd':     return [tag(e.side, '↩️ FORMA ACABOU', 'info')];
        case 'charging':    return [tag(e.side, `⏳ CARGA ${e.n}/${e.of}`, 'info')];
        case 'fullCharge':  return [tag(e.side, '🔥 CARGA MÁXIMA!', 'good')];
        case 'auxOn': case 'auxUse': return [tag(e.side, `${e.icon} ${e.name}`, 'good')];
        case 'damage': {
            if (e.source) return [];
            const out = [];
            if (e.crit) out.push(tag(e.side, '💥 CRÍTICO!', 'bad'));
            if (e.eff >= 2) out.push(tag(e.side, '🌋 SUPER EFETIVO!', 'bad'));
            else if (e.eff > 1) out.push(tag(e.side, '🔥 EFETIVO', 'bad'));
            else if (e.eff < 1) out.push(tag(e.side, '🛡️ POUCO EFETIVO', 'info'));
            return out;
        }
        default: return [];
    }
}