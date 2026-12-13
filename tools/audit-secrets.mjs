// Varredura estática de segredos nos arquivos versionados.
// Uso: node tools/audit-secrets.mjs
// Sai com código 1 se encontrar algo suspeito.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));

// A API key web do Firebase e a chave do imgbb são públicas por design (vão para o
// navegador), mas só são aceitas nos arquivos designados. Qualquer outro lugar
// com chave é bloqueado.

const PATTERNS = [
    ['google-api-key', /AIza[0-9A-Za-z_-]{30,}/g],
    ['github-token', /gh[pousr]_[A-Za-z0-9]{20,}/g],
    ['github-pat', /github_pat_[A-Za-z0-9_]{20,}/g],
    ['aws-access-key', /AKIA[0-9A-Z]{16}/g],
    ['private-key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/g],
    ['service-account', /"type"\s*:\s*"service_account"/g],
    ['client-secret', /client_secret\s*[:=]\s*['"][^'"]{8,}/g],
    ['imgbb-key', /IMGBB_KEY\s*=\s*['"][A-Za-z0-9]{20,}['"]/g],
    ['slack-token', /xox[baprs]-[A-Za-z0-9-]{10,}/g]
];

const files = execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8' })
    .split(/\r?\n/)
    .filter(Boolean)
    .filter((f) => !/^(img|node_modules)\//.test(f))
    .filter((f) => !/\.(png|jpe?g|gif|webp|avif|ico|pdf|woff2?|ttf|otf)$/i.test(f));

const findings = [];
for (const file of files) {
    let text;
    try { text = readFileSync(path.join(ROOT, file), 'utf8'); }
    catch { continue; }
    for (const [name, re] of PATTERNS) {
        re.lastIndex = 0;
        let m;
        while ((m = re.exec(text))) {
            const line = text.slice(0, m.index).split('\n').length;
            if (file === 'js/data/firebase.js' && name === 'google-api-key') continue;
            if (file === 'js/data/imgbb-config.js' && name === 'imgbb-key') continue;
            findings.push(`${file}:${line}  ${name}  ${m[0].slice(0, 12)}…`);
        }
    }
}

if (findings.length) {
    console.error('Segredos/credenciais encontrados:');
    for (const f of findings) console.error('  ' + f);
    process.exit(1);
}
console.log(`audit-secrets: OK (${files.length} arquivos versionados verificados)`);
