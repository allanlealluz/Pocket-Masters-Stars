// node test/layout-frame.test.mjs — enquadramento em ~946px CSS sem depender de zoom manual.
// Teste estático: o layout é CSS/HTML, então o que se garante aqui é que as regras que
// causavam scroll lateral, corte de HUD e grids apertados não voltem.
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (rel) => fs.readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const ok = (cond, msg) => assert.ok(cond, msg);
const has = (txt, re, msg) => ok(re.test(txt), msg);
const hasNot = (txt, re, msg) => ok(!re.test(txt), msg);
let checks = 0;
const check = (cond, msg) => { ok(cond, msg); checks++; };

// 1) fundo compartilhado: fixed/100% em vez de absolute/120vw (vazava em páginas com overflow:auto)
const indexCss = read('CSS/index.css');
const bg = indexCss.match(/body::before\s*\{([\s\S]*?)\}/)?.[1] || '';
check(/position:\s*fixed/.test(bg), 'fundo do index precisa ser position:fixed');
check(/inset:\s*0/.test(bg), 'fundo do index precisa ocupar só o viewport (inset:0)');
check(!/120vw|120vh/.test(bg), 'fundo do index não pode usar 120vw/120vh');
hasNot(indexCss, /zoom\s*:/, 'não pode haver zoom global no index.css');

// 2) Dominação: o mapa cabe na largura real; arrasto lateral só em telas bem estreitas
const dom = read('pages/dominacao.html');
hasNot(dom, /min-width\s*:\s*1000px/, 'mapa da Dominação não pode exigir 1000px');
check(/@media\s*\(max-width:\s*(700|760|620|560)px\)/.test(dom), 'breakpoint do mapa precisa ser menor que 946px');
check(/width\s*:\s*min\(100%,\s*1000px\)/.test(dom), 'mapa precisa limitar a largura ao container');
check(/width\s*:\s*clamp\(84px,\s*12vw,\s*110px\)/.test(dom), 'nós do mapa precisam encolher junto com ele');
check(/aspect-ratio:\s*16\s*\/\s*10/.test(dom), 'wrapper do mapa precisa manter a proporção 16:10 do SVG');
const domJs = read('js/pages/dominacao.js');
check(/const W = 1000, H = 625/.test(domJs), 'viewBox do mapa precisa continuar 1000x625');

// 3) Fortaleza: slots e troféus com mínimos menores (o container já faz flex-wrap)
const fort = read('pages/fortaleza.html');
const gslotMin = fort.match(/\.gslot\s*\{[^}]*min-width:\s*(\d+)px/)?.[1];
const trophyMin = fort.match(/\.trophy\s*\{[^}]*min-width:\s*(\d+)px/)?.[1];
check(gslotMin && Number(gslotMin) <= 100, 'gslot não pode exigir mais de 100px');
check(trophyMin && Number(trophyMin) <= 100, 'trophy não pode exigir mais de 100px');

// 4) Luta: zoom do usuário liberado e tela de conexão sem altura fixa
const luta = read('pages/luta.html');
hasNot(luta, /user-scalable\s*=\s*no/, 'luta.html não pode bloquear o zoom do usuário');
hasNot(luta, /maximum-scale\s*=\s*1/, 'luta.html não pode fixar o maximum-scale');
check(/id="screen-connect"[^>]*min-height:\s*100dvh/.test(luta), 'tela de conexão precisa usar min-height:100dvh');
hasNot(luta, /id="screen-connect"[^>]*height:\s*100%(?!d)/, 'tela de conexão não pode travar height:100%');

// 5) Arena: altura mínima e rolagem vertical liberada (nada de 100vh + overflow:hidden)
const arena = read('CSS/arena.css');
check(/body\s*\{\s*min-height:\s*100dvh/.test(arena), 'body da arena precisa usar min-height:100dvh');
check(/#screen-arena\s*\{[^}]*min-height:\s*100dvh/.test(arena), '#screen-arena precisa usar min-height:100dvh');
check(/#screen-arena\s*\{[^}]*overflow-y:\s*auto/.test(arena), '#screen-arena precisa poder rolar verticalmente');
check(/#stage\s*\{[^}]*min-height:\s*clamp\(/.test(arena), '#stage precisa ter altura fluida');
const lutaCss = read('CSS/luta.css');
hasNot(lutaCss, /height:\s*100vh/, 'luta.css não pode travar height:100vh');
hasNot(lutaCss, /min-height:\s*100dvh;\s*overflow:\s*hidden/, 'luta.css não pode travar overflow vertical');
check(/min-height:\s*100dvh/.test(lutaCss), 'luta.css precisa acompanhar o min-height:100dvh');

// 6) HUD sem log: a altura do rodapé foi liberada para o palco (cenário + personagens)
const ux = read('CSS/battle-ux.css');
check(/--top-cluster-reserve:\s*clamp\(/.test(ux), 'reserva do topo precisa ser variável e fluida');
check(/\.hud\.foe\s*\{\s*padding:\s*var\(--top-cluster-reserve\)/.test(ux), 'HUD adversário precisa usar a reserva variável');
hasNot(ux, /padding:\s*40px 10px 8px\s*!/, 'HUD adversário não pode reservar 40px fixos');
hasNot(luta, /id="log-area"/, 'a arena não pode ter caixa de log no rodapé');
hasNot(arena, /#log-area/, 'arena.css não pode estilizar log');
hasNot(ux, /#log-area/, 'battle-ux.css não pode estilizar log');
hasNot(read('js/ui/ui.js'), /getElementById\('log-area'\)/, 'o render não pode depender da caixa de log');
hasNot(ux, /#stage\s*\{\s*min-height:\s*148px\s*!/, 'palco não pode ter mínimo fixo de 148px');
check(/#stage\s*\{\s*min-height:\s*clamp\(/.test(ux), 'palco precisa usar clamp() de altura');

// 6.1) Efeitos ativos: a plaquinha rola em vez de cortar durações e o sprite não encolhe a zero.
const infoCss = read('CSS/info.css');
const badgesCss = infoCss.match(/\.f-badges\s*\{([\s\S]*?)\}/)?.[1] || '';
check(/overflow-y:\s*auto/.test(badgesCss), 'selos da plaquinha precisam rolar em vez de cortar');
check(/pointer-events:\s*auto/.test(badgesCss), 'os selos precisam aceitar rolagem sem liberar o lutador inteiro');
const tagsCss = arena.match(/\.status-tags\s*\{([\s\S]*?)\}/)?.[1] || '';
check(/overflow-y:\s*auto/.test(tagsCss), 'tags do HUD precisam rolar em vez de cortar');
const spriteCss = arena.match(/\.f-sprite\s*\{([\s\S]*?)\}/)?.[1] || '';
check(/min-height:\s*\d+px/.test(spriteCss), 'sprite precisa ter piso para não sumir com muitos efeitos');
hasNot(arena, /\.fighter\s*\{[^}]*pointer-events:\s*auto/, 'não pode liberar ponteiro no lutador inteiro');

// 7) Modal de info: time em grid responsiva, sem exigir 4x250px dentro de ~908px
const info = read('CSS/info.css');
check(/\.inf-team\s*\{[^}]*grid-template-columns:\s*repeat\(auto-fit,\s*minmax\(220px,\s*1fr\)\)/.test(info), '.inf-team precisa ser grid auto-fit');
hasNot(info, /\.inf-member\s*\{[^}]*min-width:\s*250px/, '.inf-member não pode exigir 250px');

// 8) Overlay de fim: título e botões que quebram linha
const ui = read('js/ui/ui.js');
check(/font-size:\s*clamp\(1\.8rem,\s*6vw,\s*3rem\)/.test(ui), 'título do fim precisa usar clamp()');
check(/display:flex;\s*gap:12px;\s*flex-wrap:wrap/.test(ui), 'botões do fim precisam quebrar linha');

// 9) Grids fixos que apertavam em 946px viraram auto-fit
const grids = [
    ['CSS/eventos.css', /\.stage-grid\s*\{[^}]*grid-template-columns:\s*repeat\(auto-fit,\s*minmax\(120px,\s*1fr\)\)/],
    ['CSS/coliseu.css', /\.run\s*\{[^}]*grid-template-columns:\s*repeat\(auto-fit,\s*minmax\(120px,\s*1fr\)\)/],
    ['pages/historia.html', /\.stages\s*\{[^}]*grid-template-columns:\s*repeat\(auto-fit,\s*minmax\(110px,\s*1fr\)\)/],
    ['pages/treinador.html', /\.lvs\s*\{[^}]*grid-template-columns:\s*repeat\(auto-fit,\s*minmax\(84px,\s*1fr\)\)/],
    ['pages/treinador.html', /\.skill-cards\s*\{[^}]*grid-template-columns:\s*repeat\(auto-fit,\s*minmax\(150px,\s*1fr\)\)/],
    ['pages/treinador.html', /\.awake-grid\s*\{[^}]*grid-template-columns:\s*repeat\(auto-fit,\s*minmax\(150px,\s*1fr\)\)/],
];
for (const [file, re] of grids) check(re.test(read(file)), `grid responsiva faltando em ${file}`);
const trainer = read('pages/treinador.html');
hasNot(trainer, /\.see-info\s*\{[^}]*white-space:\s*nowrap/, 'ver ficha precisa poder quebrar linha');

// 10) Hubs/Criadores: largura útil maior e regras para telas estreitas
const meta = read('CSS/meta.css');
check(/main\s*\{\s*max-width:\s*920px/.test(meta), 'main dos hubs precisa usar os ~914px disponíveis');
// Os 9 cards de Minha Conta devem continuar em 3x3 (quadrado), por decisão do usuário.
for (const file of ['pages/conta.html', 'pages/batalha.html']) {
    check(/minmax\(230px,\s*1fr\)/.test(read(file)), `hub de ${file} precisa manter as colunas de 230px`);
}
const creator = read('CSS/criador.css');
check(/@media\s*\(max-width:\s*800px\)[\s\S]*\.col\{flex:1 1 160px;min-width:0\}/.test(creator), 'criador precisa de media query para colunas');
const creatorAux = read('CSS/criador-aux.css');
check(/@media\s*\(max-width:\s*800px\)[\s\S]*\.bar button\{min-width:0\}/.test(creatorAux), 'criador-aux precisa de media query para botões');
const creatorSkin = read('pages/criador-skin.html');
check(/minmax\(300px,\s*1fr\)/.test(creatorSkin), 'grid do criador de skins precisa caber em 946px');
check(/#out\s*\{[^}]*white-space:\s*pre-wrap/.test(creatorSkin), 'saída do criador de skins precisa quebrar linhas');

// 11) Nenhuma das correções pode virar "emular 80%" com zoom/scale global
for (const file of ['CSS/index.css', 'CSS/arena.css', 'CSS/luta.css', 'CSS/battle-ux.css', 'CSS/info.css', 'CSS/meta.css']) {
    const txt = read(file);
    hasNot(txt, /(^|\n)\s*body\s*\{[^}]*\bzoom\s*:/, `${file} não pode aplicar zoom no body`);
    hasNot(txt, /(^|\n)\s*body\s*\{[^}]*transform:\s*scale\(/, `${file} não pode aplicar scale no body`);
}

// 12) HUD de batalha: enquadramento de ~80% por compactação, não por zoom/scale global
const battleUx = read('CSS/battle-ux.css');
check(/#screen-arena\s*\{[^}]*height:\s*100dvh/.test(battleUx), 'arena precisa ocupar exatamente a altura do viewport');
check(/\.aux\.struct\s*\{[^}]*min-height:\s*24px/.test(battleUx), 'defesas de fortaleza precisam de linha compacta própria');
check(/\.skill\s*\{[^}]*min-height:\s*clamp\(46px,\s*7vh,\s*54px\)/.test(battleUx), 'skills precisam manter alvo de clique legível');
hasNot(battleUx, /zoom\s*:/, 'o HUD não pode emular 80% com zoom');

console.log(`layout-frame: ${checks} verificações de enquadramento OK`);
