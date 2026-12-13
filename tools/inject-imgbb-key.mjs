// Gera js/data/imgbb-config.js a partir da variável de ambiente IMGBB_KEY.
// Uso (build do Cloudflare Pages): node tools/inject-imgbb-key.mjs
// Não imprime a chave.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const key = String(process.env.IMGBB_KEY || '').trim();
if (!key) {
    console.error('IMGBB_KEY não definida; pulando geração de imgbb-config.js.');
    process.exit(0);
}
const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const out = path.join(root, 'js', 'data', 'imgbb-config.js');
const content = `// Gerado no build a partir de variável de ambiente. Não commite chave real.\nexport const IMGBB_KEY = ${JSON.stringify(key)};\n`;
writeFileSync(out, content, 'utf8');
console.log('imgbb-config.js gerado.');
