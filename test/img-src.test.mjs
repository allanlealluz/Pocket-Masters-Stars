// Allowlist de URLs de imagem (defesa contra XSS em `src`).
import assert from 'node:assert/strict';
import { safeImageUrl, imgSrc, BLANK } from '../js/ui/img.js';

const ok = (v) => assert.equal(safeImageUrl(v), v.trim());
const bad = (v) => assert.equal(safeImageUrl(v), '', `deveria rejeitar: ${v}`);

ok('img/personagens/char_a.png');
ok('/img/skins/foo.webp');
ok('https://i.ibb.co/abc123/skin.png');
ok('data:image/png;base64,iVBORw0KGgo=');

bad('javascript:alert(1)');
bad('data:text/html;base64,PHNjcmlwdD4=');
bad('http://inseguro.example/x.png');
bad('img/a.png" onerror="alert(1)');
bad("img/a.png' onerror='alert(1)");
bad('img/a.png\nonerror=alert(1)');
bad('\\img\\a.png');
bad('');
bad(null);

assert.equal(imgSrc({ image: 'javascript:alert(1)' }), BLANK);
assert.equal(imgSrc({ image: 'img/a.png' }), 'img/a.png');
assert.equal(imgSrc('img/a.png'), 'img/a.png');

console.log('img-src: OK');
