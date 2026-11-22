// js/pages/seletor/intro.js — título e faixa informativa de cada modo com conta.
// Nos modos genéricos (IA/PvP) quem manda no título é o match-panel.

import { AI_LEVELS } from '../../core/ai-levels.js';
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
        const { world, stage } = state.story;
        const lv = AI_LEVELS[stage.level];
        if (title) title.textContent = `${world.icon} ${world.name} — ${stage.name}`;
        showInfo(`<span style="color:#ccc;font-weight:bold">Inimigos: ${lv.icon} ${lv.name}${stage.boss ? ' · 👑 Chefe: ' + esc(stage.name) : ''}</span>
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
        showInfo(`<span style="color:#ccc;font-weight:bold">${boss ? esc(boss.icon || '👹') + ' ' + esc(boss.name) : 'Chefe'} · de 1 a 3 lutadores (mais lutadores = chefe com mais vida)</span>
            <span style="color:#8b8b99;font-size:.85rem">${boss ? esc(boss.desc || '') : ''}</span>
            <a href="pages/boss-hunt.html" style="color:#8b8b99;font-size:.85rem">← Voltar ao Boss Hunt</a>
            <a href="pages/colecao.html" style="color:#8b8b99;font-size:.85rem">⭐ = tem pontos para distribuir (Coleção)</a>`);
        return;
    }

    if (mode.kind === 'dominacao' && state.dominationTarget) {
        const t = state.dominationTarget.territory;
        if (title) title.textContent = `⚔️ Dominação — ${t?.name || 'Conquista'}`;
        const bossTag = t?.bossFight ? ' · 👑 Boss fight' : '';
        showInfo(`<span style="color:#ccc;font-weight:bold">Conquistar território${bossTag} · de 1 a 3 lutadores</span>
            <span style="color:#8b8b99;font-size:.85rem">${esc(t?.desc || '')}</span>
            <span style="color:#ffd700;font-size:.85rem">Ao vencer, o território passa a ser seu${t?.rewards?.coins ? ` (+${t.rewards.coins} 🪙)` : ''}. Quem lutar aqui fica cansado para raids/Coliseu até amanhã.</span>
            <a href="pages/dominacao.html" style="color:#8b8b99;font-size:.85rem">← Voltar à Dominação</a>`);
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
