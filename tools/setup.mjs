// node tools/setup.mjs <pasta-do-projeto-antigo>
// Copia para esta pasta o que NÃO mudou na migração: CSS, img, json, index.html e criador.html.
import fs from 'node:fs';
import path from 'node:path';

const src = process.argv[2];
if (!src || !fs.existsSync(src)) { console.error('uso: node tools/setup.mjs ../pasta-do-projeto-antigo'); process.exit(1); }

// seletor.html e CSS/info.css NÃO entram: são novos nesta versão (a cópia do CSS não apaga o info.css)
const COPY = ['CSS', 'img', 'json', 'index.html', 'pages/criador.html'];
for (const item of COPY) {
    const from = path.join(src, item), to = path.join(process.cwd(), item);
    if (!fs.existsSync(from)) { console.warn('  (não achei)', item); continue; }
    fs.cpSync(from, to, { recursive: true });
    console.log('  copiado:', item);
}
console.log('\nPronto. Agora sirva a pasta (ex.: python -m http.server 8000) e abra http://localhost:8000');
