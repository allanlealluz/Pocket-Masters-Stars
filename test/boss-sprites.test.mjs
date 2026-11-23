// node test/boss-sprites.test.mjs — sprites dos 6 chefes do Boss Hunt e das 5 formas verdadeiras.
// Confere que as referências existem e que cada PNG é 256x256 RGBA com fundo transparente.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';

const root = new URL('../', import.meta.url);
const read = (rel) => fs.readFileSync(new URL(rel, root));

// Decodificador mínimo de PNG (8 bits, RGBA, sem interlace) para ler o alpha direto.
function decodePng(rel) {
    const buf = read(rel);
    assert.equal(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', `${rel}: assinatura PNG inválida`);
    let off = 8, width = 0, height = 0, depth = 0, color = 0, interlace = 0;
    const idat = [];
    while (off + 12 <= buf.length) {
        const len = buf.readUInt32BE(off);
        const type = buf.toString('ascii', off + 4, off + 8);
        const data = buf.subarray(off + 8, off + 8 + len);
        if (type === 'IHDR') {
            width = data.readUInt32BE(0); height = data.readUInt32BE(4);
            depth = data[8]; color = data[9]; interlace = data[12];
        } else if (type === 'IDAT') {
            idat.push(data);
        } else if (type === 'IEND') {
            break;
        }
        off += 12 + len;
    }
    assert.equal(depth, 8, `${rel}: esperado 8 bits por canal`);
    assert.equal(color, 6, `${rel}: esperado RGBA (color type 6)`);
    assert.equal(interlace, 0, `${rel}: PNG interlaced não é suportado`);

    const stride = width * 4;
    const raw = zlib.inflateSync(Buffer.concat(idat));
    assert.equal(raw.length, (stride + 1) * height, `${rel}: dados de imagem incompletos`);
    const px = Buffer.alloc(stride * height);
    for (let y = 0; y < height; y++) {
        const filter = raw[y * (stride + 1)];
        const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
        for (let i = 0; i < stride; i++) {
            const a = i >= 4 ? px[y * stride + i - 4] : 0;
            const b = y > 0 ? px[(y - 1) * stride + i] : 0;
            const c = (i >= 4 && y > 0) ? px[(y - 1) * stride + i - 4] : 0;
            let v = line[i];
            if (filter === 1) v = (v + a) & 255;
            else if (filter === 2) v = (v + b) & 255;
            else if (filter === 3) v = (v + Math.floor((a + b) / 2)) & 255;
            else if (filter === 4) {
                const p = a + b - c;
                const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
                v = (v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255;
            } else {
                assert.equal(filter, 0, `${rel}: filtro PNG desconhecido ${filter}`);
            }
            px[y * stride + i] = v;
        }
    }
    return {
        width, height,
        alpha: (x, y) => px[y * stride + x * 4 + 3]
    };
}

const bosses = JSON.parse(read('json/bosses.json').toString('utf8'));
const list = Array.isArray(bosses) ? bosses : (bosses.bosses || Object.values(bosses));
assert.equal(list.length, 6, 'o Boss Hunt deve ter exatamente 6 chefes');

const story = read('js/data/story-bosses.js').toString('utf8');
const trueForms = [...story.matchAll(/image:\s*'([^']+\.png)'/g)].map((m) => m[1]);
assert.equal(trueForms.length, 5, 'a Crônica deve ter exatamente 5 formas verdadeiras');

const refs = [
    ...list.map((b) => b.image),
    ...trueForms
];
assert.equal(new Set(refs).size, 11, 'devem ser 11 sprites distintos (6 chefes + 5 formas)');
assert.ok(refs.every((r) => r.endsWith('.png')), 'todas as referências devem apontar para PNG');

for (const ref of refs) {
    const img = decodePng(ref);
    assert.equal(img.width, 256, `${ref}: largura deve ser 256`);
    assert.equal(img.height, 256, `${ref}: altura deve ser 256`);
    const corners = [img.alpha(0, 0), img.alpha(255, 0), img.alpha(0, 255), img.alpha(255, 255)];
    assert.ok(corners.every((a) => a === 0), `${ref}: os quatro cantos devem ser transparentes (${corners})`);
    let visible = 0;
    for (let y = 0; y < 256; y += 4) {
        for (let x = 0; x < 256; x += 4) {
            if (img.alpha(x, y) > 8) visible++;
        }
    }
    assert.ok(visible > 100, `${ref}: sprite vazio ou quase todo transparente`);
}

console.log('boss-sprites ok: 11 PNGs 256x256 RGBA com fundo transparente');
