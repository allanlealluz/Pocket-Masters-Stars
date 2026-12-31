// js/pages/seletor/intro.js — título e faixa informativa de cada modo com conta.
// Nos modos genéricos (IA/PvP) quem manda no título é o match-panel.

import { AI_LEVELS } from '../../core/ai-levels.js';
import { heraldsAtStage, heraldNames, heraldForBoss } from '../../data/chronicle.js';
import { isStoryBossFight, storyBossFightInfo } from '../../data/story-bosses.js';
import { getStoryBossOverride } from '../../data/story-boss-overrides.js';
import { state } from './state.js';
import { esc } from './util.js';

const $ = (id) => document.getElementById(id);

const showInfo = (html, css = 'display:flex; flex-direction:column; align-items:center; margin-bottom:14px;') => {
    const box = $('ai-level');
    if (!box) return;
    box.style.cssText = css;
    box.className = 'mode-info';
    box.innerHTML = html;
};

export async function renderIntro(mode) {
    const title = $('titulo');
    if (mode.kind === 'historia' && state.story) {
        const { world, stage, chapter } = state.story;
        const lv = AI_LEVELS[stage.level];
        const hs = stage.boss ? heraldsAtStage(world.id, stage.n) : [];
        const heraldLine = hs.length ? `<span style="color:#d2a8ff;font-size:.85rem">🜏 Arauto da distorção: <b>${esc(heraldNames(hs))}</b> — ${esc(hs[0].domain)}</span>` : '';
        const bf = isStoryBossFight(world.id, stage.n, chapter);
        const bfInfo = bf ? storyBossFightInfo(world.id, stage.n, chapter, getStoryBossOverride(world.id, stage.n, chapter)) : null;
        const stageName = bfInfo?.title || stage.name;
        const bossFightLine = bfInfo
            ? `<span style="color:#ffeaa7;font-size:.85rem">⚔️ <b>BOSS FIGHT</b> · ${bfInfo.kind === 'trueForm' ? 'Forma verdadeira' : (bfInfo.herald ? 'Arauto' : 'Chefe do arco')}: ${esc(bfInfo.title)} · ${bfInfo.mechanics.length} mecânica(s) · IA ${bfInfo.aiLevel}</span>`
            : '';
        if (title) title.textContent = `${world.icon} ${world.name} — ${stageName}`;
        showInfo(`<span style="color:#ccc;font-weight:bold">Inimigos: ${lv.icon} ${lv.name}${stage.boss ? ' · 👑 Chefe: ' + esc(stageName) : ''}</span>
            ${bossFightLine}
            ${heraldLine}
            <a href="pages/historia.html" style="color:#8b8b99;font-size:.85rem">← Voltar ao mapa</a>
            <a href="pages/colecao.html" style="color:#8b8b99;font-size:.85rem">⭐ = tem pontos para distribuir (Coleção)</a>
            <a href="pages/treinador.html" style="color:#8b8b99;font-size:.85rem">🏋️ Treinador (quem está treinando não aparece aqui)</a>`);
        return;
    }

    if (mode.kind === 'coliseu') {
        const [{ getRun }, { isChampionFight }] = await Promise.all([
            import('../../modes/coliseu-run.js'),
            import('../../modes/coliseu.js')
        ]);
        const run = getRun();
        if (title) title.textContent = '🏟️ Coliseu — monte seu time';
        showInfo(`<span style="color:#ccc;font-weight:bold">Luta ${run.fight}${isChampionFight(run.fight) ? ' · 👑 CAMPEÃO DA ARENA' : ''} · de 1 a 3 lutadores (menos lutadores = rival menor)</span>
            <a href="pages/coliseu.html" style="color:#8b8b99;font-size:.85rem">← Voltar ao Coliseu</a>
            <a href="pages/colecao.html" style="color:#8b8b99;font-size:.85rem">⭐ = tem pontos para distribuir (Coleção)</a>`);
        return;
    }

    if (mode.kind === 'raid' && state.raidTarget) {
        if (state.raidTarget.kind === 'npc' || state.raidTarget.kind === 'npc_territory' || state.raidTarget.npcRaid) {
            const guards = state.raidTarget.guards?.length || 0;
            const isTerritory = state.raidTarget.kind === 'npc_territory';
            const place = isTerritory ? (state.raidTarget.territoryName || state.raidTarget.territoryId) : 'Fortaleza';
            if (title) title.textContent = isTerritory ? `🛡️ Defesa: ${place}` : '🛡️ Defesa da Fortaleza: invasores NPC';
            showInfo(`<span style="color:#ccc;font-weight:bold">${guards} invasor(es) NPC · defenda ${isTerritory ? esc(place) : 'sua base'} com 1 a 3 lutadores</span>
                <span style="color:#ffd700;font-weight:bold">${isTerritory ? 'Se perder, o território pode ser tomado pelos NPCs.' : 'Se vencer, sua base fica segura. Se perder ou ignorar, o cofre pode ser saqueado.'}</span>
                <a href="${isTerritory ? 'pages/dominacao.html' : 'pages/fortaleza.html'}" style="color:#8b8b99;font-size:.85rem">← Voltar ${isTerritory ? 'à Dominação' : 'à Fortaleza'}</a>
                <a href="pages/colecao.html" style="color:#8b8b99;font-size:.85rem">⭐ = tem pontos para distribuir (Coleção)</a>`);
            return;
        }
        const { lootCoins } = await import('../../modes/raid-run.js');
        const guards = state.raidTarget.guards?.length || 0;
        if (title) title.textContent = `🏰 Fortaleza: atacar ${state.raidTarget.username}`;
        showInfo(`<span style="color:#ccc;font-weight:bold">${guards} guardiã(s) da base, pela IA Mestre · de 1 a 3 lutadores seus</span>
            <span style="color:#ffd700;font-weight:bold">🎒 Cofre: até <b>${lootCoins(state.raidTarget.vault)} 🪙</b> + 1 artefato desprotegido (se houver)</span>
            <span style="color:#8b8b99;font-size:.8rem">🛡️ A defesa usa ${state.raidTarget.defenseAux ? 'o artefato escolhido pelo dono' : (state.raidTarget.exposed?.length ? 'um artefato desprotegido aleatório' : 'nenhum artefato')}</span>
            <a href="pages/fortaleza.html" style="color:#8b8b99;font-size:.85rem">← Voltar à Fortaleza</a>
            <a href="pages/colecao.html" style="color:#8b8b99;font-size:.85rem">⭐ = tem pontos para distribuir (Coleção)</a>`);
        return;
    }

    if (mode.kind === 'bosshunt') {
        const { loadBosses } = await import('../../modes/boss-hunt-run.js');
        if (title) title.textContent = '👹 Boss Hunt — monte seu time';
        let boss = null;
        try { boss = (await loadBosses()).find(b => b.id === mode.boss); } catch (e) { console.warn('[boss-hunt]', e); }
        const herald = boss ? heraldForBoss(boss.world, boss.id) : null;
        showInfo(`<span style="color:#ccc;font-weight:bold">${boss ? esc(boss.icon || '👹') + ' ' + esc(boss.name) : 'Chefe'} · de 1 a 3 lutadores (mais lutadores = chefe com mais vida)</span>
            ${herald ? `<span style="color:#d2a8ff;font-size:.85rem">🜏 Arauto: <b>${esc(herald.name)}</b> — ${esc(herald.domain)}</span>` : ''}
            <span style="color:#8b8b99;font-size:.85rem">${boss ? esc(boss.desc || '') : ''}</span>
            <a href="pages/boss-hunt.html" style="color:#8b8b99;font-size:.85rem">← Voltar ao Boss Hunt</a>
            <a href="pages/colecao.html" style="color:#8b8b99;font-size:.85rem">⭐ = tem pontos para distribuir (Coleção)</a>`);
        return;
    }

    if (mode.kind === 'dominacao' && state.dominationTarget) {
        const { territory: t, ambush } = state.dominationTarget;
        if (title) title.textContent = ambush ? `⚠️ Emboscada — ${t?.name || 'Dominação'}` : `⚔️ Dominação — ${t?.name || 'Conquista'}`;
        if (ambush) {
            showInfo(`<span style="color:#ff7675;font-weight:bold">Emboscada em território seu · de 1 a 3 lutadores</span>
                <span style="color:#8b8b99;font-size:.85rem">${esc(ambush.attackerName || 'Outros atacantes')} surpreendeu a guarnição de ${esc(t?.name || 'sua base')} depois da conquista.</span>
                <span style="color:#f1c40f;font-size:.85rem">Vitória: <b>+${ambush.rewardCoins} 🪙</b> · Derrota: <b>−${ambush.penaltyCoins} 🪙</b>. O território continua seu.</span>
                <a href="pages/dominacao.html" style="color:#8b8b99;font-size:.85rem">← Voltar à Dominação</a>`);
            return;
        }
        const bossTag = t?.bossFight ? ' · 👑 Boss fight' : '';
        showInfo(`<span style="color:#ccc;font-weight:bold">Conquistar território${bossTag} · de 1 a 3 lutadores</span>
            <span style="color:#8b8b99;font-size:.85rem">${esc(t?.desc || '')}</span>
            <span style="color:#ffd700;font-size:.85rem">Ao vencer, o território passa a ser seu${t?.rewards?.coins ? ` (+${t.rewards.coins} 🪙)` : ''}${t?.artifactId ? ` e você pode encontrar o artefato exclusivo da região (${esc(t.artifactName || t.artifactId)})` : ''}. Quem lutar aqui fica cansado para raids/Coliseu até amanhã.</span>
            <a href="pages/dominacao.html" style="color:#8b8b99;font-size:.85rem">← Voltar à Dominação</a>`);
        return;
    }

    if (mode.kind === 'abismo') {
        const [{ getRun, abismoStats }, { difficulty }] = await Promise.all([
            import('../../modes/abismo-run.js'),
            import('../../modes/abismo.js')
        ]);
        const run = getRun(), stats = abismoStats();
        const next = run?.level || 1;
        const d = difficulty(next);
        const rarities = { normal: 'comum', rare: 'raro', epic: 'épico', legendary: 'lendário' };
        const nextLabel = d.kind === 'boss' ? '👑 chefe + tesouro' : d.kind === 'elite' ? '💀 inimigo mais forte' : '⚔️ onda normal';
        if (title) title.textContent = '🕳️ Abismo — monte seu time';
        showInfo(`<span style="color:#ccc;font-weight:bold">${run ? `Run em andamento: onda ${run.level} · ${run.coins} 🪙 guardados · ${run.boosts.length} reforço(s)` : 'Nova run: onda 1 · 0 🪙 guardados'}</span>
            <span style="color:#55efc4;font-size:.85rem">Próxima: ${nextLabel} · inimigos nível ${d.baseLevel}, raridade ${rarities[d.rarity]}. A dificuldade é do Abismo: não sobe com o nível do seu time.</span>
            <span style="color:#a29bfe;font-size:.85rem">1–3 aquecimento, 4 normal, 5 elite, 6–9 normais, 10 chefe + tesouro.</span>
            <span style="color:#f1c40f;font-size:.85rem">O time mantém o HP entre ondas; só o tesouro cura ou levanta quem caiu. Derrota zera a run e paga as moedas acumuladas.</span>
            <span style="color:#8b8b99;font-size:.85rem">Recorde: onda ${stats?.best || 0} · ${stats?.runs || 0} run(s) encerrada(s).</span>
            <a href="pages/abismo.html" style="color:#8b8b99;font-size:.85rem">← Voltar ao Abismo</a>
            <a href="pages/colecao.html" style="color:#8b8b99;font-size:.85rem">⭐ = tem pontos para distribuir (Coleção)</a>`);
        return;
    }

    if (mode.kind === 'pvpcolecao') {
        if (title) title.textContent = '⚔️ PvP de Coleção — monte seu time';
        showInfo(`<span style="color:#ccc;font-weight:bold">Sua coleção, no nível e com os pontos que você já distribuiu · sala contra outro jogador</span>
            <span style="color:#8b8b99;font-size:.85rem">Desafie um amigo: escolha um time de 3 e entre na mesma sala.</span>
            <a href="pages/conta.html" style="color:#8b8b99;font-size:.85rem">← Voltar à Minha Conta</a>
            <a href="pages/colecao.html" style="color:#8b8b99;font-size:.85rem">⭐ = tem pontos para distribuir (Coleção)</a>`);
    }
}
