// node test/acquisition.test.mjs — personagens podem ser exclusivos de um método de obtenção.
import assert from 'node:assert/strict';
import { obtencaoDe, podeObter, personagensPor, personagensDeEventoGenerico, SOURCES } from '../js/core/acquisition.js';
import { availableOdds, rollChest } from '../js/core/chests.js';
import { sourceHint, cardHtml } from '../js/ui/meta-ui.js';

const char = (id, rarity = 'normal', extra = {}) => ({ id, name: id, rarity, ...extra });
const t = (name, fn) => { fn(); console.log('ok -', name); };

t('ficha antiga mantém baú, evento e time inicial; novos métodos ficam de fora', () => {
    const c = char('legado');
    assert.deepEqual(obtencaoDe(c), ['baul', 'evento', 'base']);
    assert.equal(podeObter(c, 'baul'), true);
    assert.equal(podeObter(c, 'evento'), true);
    assert.equal(podeObter(c, 'base'), true);
    assert.equal(podeObter(c, 'historia'), false);
    assert.equal(podeObter(c, 'coliseu'), false);
});

t('lista explícita permite só os métodos marcados', () => {
    const c = char('exclusivo', 'legendary', { obtencao: ['evento', 'coliseu'] });
    assert.deepEqual(obtencaoDe(c), ['evento', 'coliseu']);
    assert.equal(podeObter(c, 'baul'), false);
    assert.equal(podeObter(c, 'evento'), true);
    assert.equal(podeObter(c, 'coliseu'), true);
    assert.equal(podeObter(c, 'historia'), false);
    assert.equal(podeObter(c, 'base'), false);
});

t('objeto de booleans também é aceito (fichas escritas à mão)', () => {
    const c = char('objeto', 'rare', { obtencao: { baul: false, historia: true } });
    assert.equal(podeObter(c, 'baul'), false);
    assert.equal(podeObter(c, 'evento'), true);   // padrão legado
    assert.equal(podeObter(c, 'historia'), true);
    assert.equal(podeObter(c, 'coliseu'), false);
});

t('personagensPor filtra pelo método pedido', () => {
    const list = [char('a'), char('b', 'normal', { obtencao: ['coliseu'] }), char('c', 'normal', { obtencao: ['baul', 'coliseu'] })];
    assert.deepEqual(personagensPor(list, 'baul').map(c => c.id), ['a', 'c']);
    assert.deepEqual(personagensPor(list, 'coliseu').map(c => c.id), ['b', 'c']);
});

t('pool de evento genérico (emboscada/minichefe) deixa de fora fichas com eventId', () => {
    const legado = char('legado');
    const livre = char('evento_livre', 'rare', { obtencao: ['evento'] });
    const semEvento = char('evento_vazio', 'normal', { obtencao: ['evento'], eventId: '' });
    const natal = char('char_natal', 'epic', { obtencao: ['evento'], eventId: 'natal' });
    const outra = char('char_outra', 'rare', { obtencao: ['evento'], eventId: 'outra' });
    const soBaú = char('so_bau', 'normal', { obtencao: ['baul'] });
    const list = [legado, livre, semEvento, natal, outra, soBaú];

    assert.deepEqual(personagensPor(list, 'evento').map(c => c.id),
        ['legado', 'evento_livre', 'evento_vazio', 'char_natal', 'char_outra']);
    assert.deepEqual(personagensDeEventoGenerico(list).map(c => c.id),
        ['legado', 'evento_livre', 'evento_vazio']);
    // As fichas sazonais continuam existindo para o baú do próprio evento.
    assert.equal(personagensPor(list, 'evento').includes(natal), true);
});

t('baú ignora quem tem obtenção sem baú (inclusive nas odds)', () => {
    const normal = char('normal');
    const legendario = char('exclusivo', 'legendary', { obtencao: ['evento'] });
    const odds = availableOdds({ id: 'teste', odds: { normal: 80, legendary: 20 } }, [normal, legendario]);
    assert.deepEqual(odds.map(o => [o.rarity, o.pct]), [['normal', 100]]);
    for (let i = 0; i < 20; i++) assert.equal(rollChest({ id: 'teste', odds: { normal: 100 } }, [normal, legendario]).id, 'normal');
});

t('baú sem nenhum personagem elegível avisa em vez de dar undefined', () => {
    const soEvento = char('so_evento', 'normal', { obtencao: ['evento'] });
    assert.throws(() => rollChest({ id: 'vazio', odds: { normal: 100 } }, [soEvento]), /não tem personagens possíveis/);
});

t('todas as origens conhecidas têm rótulo na interface', () => {
    assert.deepEqual(SOURCES.map(s => s.key), ['baul', 'evento', 'historia', 'coliseu', 'base']);
    assert.ok(SOURCES.every(s => s.label && s.label.length > 2));
});

t('carta bloqueada mostra onde encontrar o personagem', () => {
    assert.match(sourceHint(char('natal', 'epic', { obtencao: ['evento'], eventId: 'natal' })), /Natal Mágico/);
    assert.match(sourceHint(char('chefe', 'rare', { obtencao: ['historia'], world: 'midgard' })), /Midgard · chefe/);
    assert.match(sourceHint(char('campeao', 'legendary', { obtencao: ['coliseu'] })), /Campeão do Coliseu/);
    assert.match(sourceHint(char(' Bau', 'normal', { obtencao: ['baul', 'evento'] })), /Baú surpresa.*Emboscada/);
    // Ficha legada (sem obtencao) usa o mesmo padrão do sorteio: baú + evento.
    assert.match(sourceHint(char('legado')), /Baú surpresa.*Emboscada/);
    assert.match(sourceHint(char('so_base', 'normal', { obtencao: ['base'] })), /Time inicial/);
    assert.match(sourceHint(char('ev_desconhecido', 'normal', { obtencao: ['evento'], eventId: 'novo' })), /Evento sazonal/);

    const html = cardHtml(char('chefe', 'rare', { obtencao: ['historia'], world: 'midgard' }), { locked: true });
    assert.match(html, /class="origin"/);
    assert.match(html, /Midgard · chefe/);
    assert.match(html, /\?\?\?/);   // identidade continua escondida
});

t('cartas normais mostram ℹ️ de detalhes sem botão dentro de botão', () => {
    const html = cardHtml(char('inicial', 'normal', { role: 'Lutador', types: ['Neutro'] }), { sel: true });
    assert.match(html, /class="card-info" data-info="inicial"/);
    assert.match(html, /title="Ver detalhes de inicial"/);
    assert.doesNotMatch(html, /<button[^>]*class="card-info"/, 'não pode haver button dentro do mcard');
    const locked = cardHtml(char('bloqueado', 'rare'), { locked: true });
    assert.doesNotMatch(locked, /card-info/, 'carta bloqueada não abre ficha');
});

console.log('acquisition ok');
process.exit(0);
