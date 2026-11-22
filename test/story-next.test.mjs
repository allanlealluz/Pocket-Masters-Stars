// node test/story-next.test.mjs — "Próxima fase" entra direto na luta; "Trocar time" abre o seletor.
import assert from 'node:assert/strict';

const mem = (m) => ({
    getItem: (k) => m.has(k) ? m.get(k) : null,
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    clear: () => m.clear()
});
const LS = new Map(), SS = new Map();
globalThis.localStorage = mem(LS);
globalThis.sessionStorage = mem(SS);
globalThis.window = globalThis;

const went = [];
globalThis.location = { replace: (url) => went.push(url), href: '' };

const { WORLDS, buildStages } = await import('../js/data/story-data.js');
const { SEASONAL_EVENTS } = await import('../js/data/seasonal-events.js');
const { setCurrentStage } = await import('../js/modes/story.js');
const { setSeasonalStage } = await import('../js/modes/seasonal.js');

const t = (name, fn) => { went.length = 0; fn(); console.log('ok -', name); };
const now = () => JSON.parse(sessionStorage.getItem('pocketStageNow'));
const world = WORLDS.find(w => w.id === 'azaroth');
const team = [{ id: 'char_03', name: 'Nikaido' }];
const seedTeam = () => {
    sessionStorage.setItem('myPocketTeam', JSON.stringify(team));
    sessionStorage.setItem('pocketMode', 'ia');
};

t('próxima fase vai direto para a luta e mantém o time', () => {
    seedTeam();
    setCurrentStage('azaroth', 1, 1);
    window.storyNext();
    assert.equal(went.at(-1), 'pages/luta.html');
    assert.equal(now().n, 2);
    assert.deepEqual(JSON.parse(sessionStorage.getItem('myPocketTeam')), team);
    assert.equal(sessionStorage.getItem('pocketMode'), 'ia');
    assert.equal(sessionStorage.getItem('pocketAILevel'), String(buildStages(world, 1)[1].level));
});

t('trocar time avança a fase, mas passa pelo seletor', () => {
    seedTeam();
    setCurrentStage('azaroth', 1, 1);
    window.storyChangeTeam();
    assert.equal(went.at(-1), 'pages/seletor.html?modo=historia');
    assert.equal(now().n, 2);
});

t('evento sazonal também tem os dois destinos', () => {
    const ev = SEASONAL_EVENTS.find(e => e.id === 'natal');
    seedTeam();
    setSeasonalStage(ev, 1);
    window.storyNext();
    assert.equal(went.at(-1), 'pages/luta.html');
    assert.deepEqual(now(), { seasonalId: ev.id, n: 2 });

    went.length = 0;
    setSeasonalStage(ev, 1);
    window.storyChangeTeam();
    assert.equal(went.at(-1), 'pages/seletor.html?modo=historia');
    assert.deepEqual(now(), { seasonalId: ev.id, n: 2 });
});

t('emboscada/minichefe: próxima direta e troca de time', () => {
    seedTeam();
    sessionStorage.setItem('pocketStageNow', JSON.stringify({ worldId: 'azaroth', n: 1, chapter: 1 }));
    window.eventNext('azaroth', 1, 1);
    assert.equal(went.at(-1), 'pages/luta.html');
    assert.equal(now().n, 2);

    went.length = 0;
    sessionStorage.setItem('pocketStageNow', JSON.stringify({ worldId: 'azaroth', n: 1, chapter: 1 }));
    window.eventNextTeam('azaroth', 1, 1);
    assert.equal(went.at(-1), 'pages/seletor.html?modo=historia');
    assert.equal(now().n, 2);
});

t('os botões das telas finais oferecem as duas opções', async () => {
    const { storyGameOver } = await import('../js/modes/story.js');
    const { eventOver } = await import('../js/modes/events.js');
    const { seasonalOver } = await import('../js/modes/seasonal.js');
    seedTeam();
    setCurrentStage('azaroth', 1, 1);

    const storyHtml = storyGameOver(true, [], 'btn');
    assert.match(storyHtml, /onclick="storyNext\(\)"/);
    assert.match(storyHtml, /onclick="storyChangeTeam\(\)"/);

    const ev = SEASONAL_EVENTS.find(e => e.id === 'natal');
    const seasonalHtml = seasonalOver({ win: true, event: ev, stage: { n: 1, name: 'Teste', boss: false }, ids: [], btn: 'btn', catalog: [] });
    assert.match(seasonalHtml, /onclick="storyNext\(\)"/);
    assert.match(seasonalHtml, /onclick="storyChangeTeam\(\)"/);

    localStorage.setItem('pocketEvents', JSON.stringify({
        pending: { id: 'azaroth-2', kind: 'ambush', charName: 'Bandidos', rarity: 'normal', loss: 0, flee: 0 }
    }));
    const ambushHtml = eventOver({ win: true, world, stage: { n: 2, id: 'azaroth-2', chapter: 1 }, ids: [], btn: 'btn' });
    assert.match(ambushHtml, /onclick="eventNext\(/);
    assert.match(ambushHtml, /onclick="eventNextTeam\(/);
});

console.log('story-next ok');
process.exit(0);
