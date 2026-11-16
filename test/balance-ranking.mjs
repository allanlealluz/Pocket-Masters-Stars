// node test/balance-ranking.mjs — benchmark de balanceamento 1v1 do catálogo real.
//
// O catálogo vem da coleção `personagens` do Firestore (a mesma fonte do jogo).
// Só se o banco não responder é que json/personagens.json entra, e o relatório avisa.
//
// Para cada personagem:
//   • duela contra TODOS os outros (round-robin), com a IA Mestre dos dois lados;
//   • cada confronto roda N seeds e é repetido com os lados trocados
//     (nisso o primeiro a agir e o ruído da IA se cancelam);
//   • sem auxiliar e sem regra de arena: o que decide é a ficha + as skills.
//
// Saídas:
//   docs/balance-ranking.md   relatório legível (ranking, fichas, outliers)
//   docs/balance-ranking.json números brutos (matriz de confrontos + ranking)
//
// Opções (--chave=valor):
//   --seeds=5      seeds por confronto (cada seed joga os dois lados)   [5]
//   --limit=900    tempo máximo de uma luta em segundos                  [900]
//   --level=4      nível da IA (1 Fácil … 4 Mestre)                     [4]
//   --mode=base    base = ficha do catálogo no nível 1
//                  max  = nível máximo da raridade com build equilibrada
//   --source=db    db (Firestore REST) | json (fallback forçado)        [db]
//   --out=docs/balance-ranking.md
//   --quiet        só o resumo final no console
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Battle } from '../js/engine/battle.js';
import { AI } from '../js/engine/ai.js';
import { AI_LEVELS } from '../js/core/ai-levels.js';
import { normalize } from '../js/engine/effects.js';
import { attachForms } from '../js/engine/form.js';
import { applyProgress, rarityKey, maxLevel, RARITY_LABEL } from '../js/core/progression.js';
import { PER_PT, EVA_CAP, CRIT_CAP } from '../js/core/balance.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = Object.fromEntries(process.argv.slice(2).map(a => {
    const [k, ...v] = a.replace(/^--/, '').split('=');
    return [k, v.length ? v.join('=') : true];
}));

const SEEDS = Math.max(1, Number(argv.seeds) || 5);
const LIMIT = Math.max(10, Number(argv.limit) || 900) * 1000;
const LEVEL_ID = AI_LEVELS[Number(argv.level)] ? Number(argv.level) : 4;
const LEVEL = AI_LEVELS[LEVEL_ID];
const MODE = argv.mode === 'max' ? 'max' : 'base';
const SOURCE = argv.source === 'json' ? 'json' : 'db';
const QUIET = !!argv.quiet;
const OUT_MD = path.resolve(ROOT, argv.out || 'docs/balance-ranking.md');
const OUT_JSON = OUT_MD.replace(/\.md$/, '.json');
const STEP = 33;                       // mesmo passo do jogo
const START_DELAY = 0;                 // os dois começam juntos; os lados trocados cancelam a iniciativa

const readJson = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));

// ---------- catálogo: o BANCO manda; o JSON local é só fallback ----------
// O benchmark roda em Node e não pode importar js/data/db.js (o SDK vem por CDN do navegador),
// então fala direto com o Firestore REST usando a MESMA config de js/data/firebase.js.
const FIREBASE_FILE = 'js/data/firebase.js';
const JSON_CATALOG = 'json/personagens.json';
const DB_COLLECTION = 'personagens';

function readFirebaseConfig() {
    const src = fs.readFileSync(path.join(ROOT, FIREBASE_FILE), 'utf8');
    const pick = (key) => src.match(new RegExp(`${key}\\s*:\\s*["']([^"']+)["']`))?.[1] || '';
    return { apiKey: pick('apiKey'), projectId: pick('projectId') };
}

// Firestore REST devolve cada valor tipado: { stringValue }, { integerValue }, { mapValue }, ...
const decodeValue = (v) => {
    if (!v || typeof v !== 'object') return undefined;
    if ('stringValue' in v) return v.stringValue;
    if ('integerValue' in v) return Number(v.integerValue);
    if ('doubleValue' in v) return Number(v.doubleValue);
    if ('booleanValue' in v) return v.booleanValue;
    if ('nullValue' in v) return null;
    if ('timestampValue' in v) return v.timestampValue;
    if ('arrayValue' in v) return (v.arrayValue.values || []).map(decodeValue);
    if ('mapValue' in v) return decodeFields(v.mapValue.fields || {});
    if ('referenceValue' in v) return v.referenceValue;
    if ('geoPointValue' in v) return v.geoPointValue;
    return undefined;
};
const decodeFields = (fields) => Object.fromEntries(Object.entries(fields || {}).map(([k, v]) => [k, decodeValue(v)]));

async function loadFromDatabase({ timeoutMs = 15000 } = {}) {
    const { apiKey, projectId } = readFirebaseConfig();
    if (!apiKey || !projectId) throw new Error(`config do Firebase não encontrada em ${FIREBASE_FILE}`);
    const base = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/${DB_COLLECTION}`;
    const docs = [];
    let pageToken = '';
    for (let page = 1; page <= 20; page++) {
        const url = `${base}?pageSize=300&key=${encodeURIComponent(apiKey)}${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`;
        const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
        if (!res.ok) throw new Error(`Firestore REST HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
        const body = await res.json();
        docs.push(...(body.documents || []));
        pageToken = body.nextPageToken || '';
        if (!pageToken) break;
    }
    return docs.map(d => ({ ...decodeFields(d.fields), id: d.name.split('/').pop() }));
}

async function loadCatalog() {
    if (SOURCE === 'json') {
        console.warn(`[bench] --source=json: usando ${JSON_CATALOG} (fallback forçado)`);
        return { list: readJson(JSON_CATALOG), source: 'json', note: 'fallback forçado por `--source=json`' };
    }
    try {
        const list = await loadFromDatabase();
        if (!list.length) throw new Error('coleção vazia');
        return { list, source: 'database', note: `coleção \`${DB_COLLECTION}\` do Firestore` };
    } catch (e) {
        console.warn(`[bench] banco indisponível (${e.message}) -> usando ${JSON_CATALOG}`);
        return { list: readJson(JSON_CATALOG), source: 'json', note: `\`${JSON_CATALOG}\` (banco indisponível: ${e.message})` };
    }
}

// Deixa a ficha no formato que o motor espera e diz o que impede a luta.
// Nada é inventado: campo faltando vira erro e a ficha sai do ranking, em vez de distorcer a nota.
function sanitizeCharacter(raw) {
    const c = { ...raw };
    c.id = String(c.id ?? c.name ?? '').trim();
    c.name = String(c.name ?? c.id).trim();
    c.hp = Number(c.maxHp ?? c.hp);
    c.maxHp = c.hp;
    c.atk = Number(c.atk) || 0;
    c.eva = Number(c.eva) || 0;
    c.crit = Number(c.crit) || 0;
    c.rarity = rarityKey(c.rarity);
    c.types = Array.isArray(c.types) ? c.types : [];
    c.skills = Array.isArray(c.skills) ? c.skills : [];

    const problems = [];
    if (!c.id) problems.push('sem id');
    if (!c.name) problems.push('sem nome');
    if (!(c.hp > 0)) problems.push('HP inválido');
    if (!(c.atk > 0)) problems.push('ATQ inválido');
    if (!c.skills.length) problems.push('sem skills');

    c.skills = c.skills.map((s, i) => {
        if (!s || typeof s !== 'object') { problems.push(`skill #${i + 1} inválida`); return null; }
        const mult = Number(s.mult ?? 0);
        const cost = Number(s.cost ?? 0);
        const name = s.name || `skill #${i + 1}`;
        if (!(cost > 0)) problems.push(`${name}: sem custo`);
        if (!Number.isFinite(mult)) problems.push(`${name}: multiplicador inválido`);
        for (const e of s.effects || []) {
            try { normalize(e); } catch (err) { problems.push(`${name}: ${err.message}`); }
        }
        return { ...s, name, cost, mult, hits: Number(s.hits ?? (mult > 0 ? 1 : 0)) };
    }).filter(Boolean);

    return { char: c, problems };
}


// ---------- fichas ----------
const BUILD = ['atq', 'vida', 'vida', 'atq', 'esq', 'crit'];
const spentOf = (c, points) => {
    const sp = { vida: 0, atq: 0, esq: 0, crit: 0 };
    const cap = (k) => k === 'esq' ? (Number(c.eva) || 0) + sp.esq * PER_PT.esq >= EVA_CAP
        : k === 'crit' ? (Number(c.crit) || 0) + sp.crit * PER_PT.crit >= CRIT_CAP : false;
    let n = 0, i = 0;
    while (n < points && i < points * 8) {
        const k = BUILD[i++ % BUILD.length];
        if (cap(k)) continue;
        sp[k]++; n++;
    }
    return sp;
};

function prepare(c) {
    if (MODE === 'max') {
        const lv = maxLevel(rarityKey(c.rarity));
        return applyProgress(c, { lv, spent: spentOf(c, lv - 1) });
    }
    const f = structuredClone(c);
    f.level = 1;
    f.maxHp = f.maxHp ?? f.hp;
    f.hp = f.maxHp;
    return f;
}

// ---------- perfil da ficha (independente da simulação) ----------
const LABEL = {
    stun: 'atordoa', curse: 'amaldiçoa', freeze_total: 'congela energia', freeze_half: 'congela metade',
    toxic: 'envenena', shock: 'choca', vulnerable: 'vulnerabiliza', weak: 'reduz ATK',
    atk_reduction: 'reduz ATK', drain: 'dreno', lifesteal: 'dreno', summon: 'invoca',
    dispel: 'dissipa', cleanse: 'limpa', counter: 'contra-ataca', bulwark: 'muralha',
    shield: 'escudo', guard: 'guarda', regen: 'regenera', heal: 'cura', heal_team: 'cura time',
    haste: 'pressa', intangible: 'intangível', protector: 'protege', protector_inverse: 'redireciona',
    energy: 'energia'
};
const normalizeSkill = (s) => ({ ...s, effects: (s.effects || []).map(normalize) });
const fxTypes = (s) => (s.effects || []).map(e => e.type);

function profileOf(c) {
    const skills = (c.skills || []).map(normalizeSkill);
    const dmg = skills.filter(s => s.mult > 0 && s.type !== 'heal');
    const best = dmg.length ? dmg.reduce((a, s) => (c.atk * s.mult * (s.hits || 1) > a.hit ? { hit: c.atk * s.mult * (s.hits || 1), s } : a), { hit: 0, s: null }) : { hit: 0, s: null };
    const heal = skills.reduce((a, s) => Math.max(a, ...(s.effects || []).filter(e => e.type === 'heal').map(e => Number(e.value) || 0)), 0);
    const ctrl = new Set();
    for (const s of skills) for (const e of s.effects || []) if (LABEL[e.type] && !['heal', 'heal_team', 'regen', 'drain', 'lifesteal', 'dispel', 'cleanse', 'haste', 'summon'].includes(e.type)) ctrl.add(LABEL[e.type]);
    const teamFx = skills.some(s => (s.effects || []).some(e => e.type === 'heal_team' || e.type === 'protector'));
    return {
        hp: c.maxHp ?? c.hp, atk: c.atk, eva: c.eva, crit: c.crit,
        role: c.role || '—', types: c.types || [],
        bestHit: Math.round(best.hit * 10) / 10, bestSkill: best.s?.name || '—',
        dpe: best.s ? Math.round((best.hit / best.s.cost) * 100) / 100 : 0,
        heal, control: [...ctrl],
        aoe: skills.some(s => s.aoe), channel: skills.some(s => s.channel),
        teamFx, steal: skills.some(s => s.steal), wild: skills.some(s => s.wild)
    };
}

// ---------- uma luta ----------
function simulate(A, B, seed) {
    const b = new Battle([A], [B], { seed });
    const aiA = new AI(b, 'a', { seed, level: LEVEL, startDelay: START_DELAY });
    const aiB = new AI(b, 'b', { seed: seed + 1, level: LEVEL, startDelay: START_DELAY });
    while (!b.winner && b.time < LIMIT) {
        b.tick(STEP);
        aiA.update(STEP);
        aiB.update(STEP);
    }
    return {
        winner: b.winner || null,
        time: b.time,
        hp: {
            a: b.player('a').team[0].hp / Math.max(1, b.player('a').team[0].maxHp),
            b: b.player('b').team[0].hp / Math.max(1, b.player('b').team[0].maxHp)
        }
    };
}

// ---------- round-robin ----------
const catalogInfo = await loadCatalog();
const sanitized = catalogInfo.list.map(sanitizeCharacter);
const invalid = sanitized.filter(x => x.problems.length);
for (const x of invalid) console.warn(`[bench] ficha ignorada "${x.char.name || x.char.id}": ${x.problems.join('; ')}`);
const chars = sanitized.filter(x => !x.problems.length)
    .map(({ char }) => ({ ...char, prepared: prepare(char), profile: profileOf(char) }));
if (!chars.length) throw new Error('nenhuma ficha válida no catálogo');

// Transformação total ("vira outro personagem") precisa da ficha alvo resolvida antes da luta,
// exatamente como o jogo faz em js/game/game.js. Sem isso a skill simplesmente não acontece.
const withForms = attachForms(chars.map(c => c.prepared), sanitized.map(x => x.char));
withForms.forEach((f, i) => { chars[i].prepared = f; });

const catalogLabel = catalogInfo.source === 'database' ? 'banco' : 'JSON local';
console.info(`[bench] catálogo: ${catalogInfo.list.length} fichas de ${catalogInfo.note} · ${chars.length} válidas${invalid.length ? ` · ${invalid.length} ignoradas` : ''}`);
const ids = chars.map(c => c.id);
const rec = new Map(chars.map(c => [c.id, {
    id: c.id, name: c.name, rarity: rarityKey(c.rarity),
    games: 0, wins: 0, losses: 0, draws: 0, timeouts: 0,
    hpLeftWin: 0, hpLeftAll: 0, duration: 0, finished: 0,
    vs: new Map()
}]));

const pairOutcome = (x, y, w, l, d) => {
    const r = rec.get(x); if (!r.vs.has(y)) r.vs.set(y, { w: 0, l: 0, d: 0 });
    const o = r.vs.get(y); o.w += w; o.l += l; o.d += d;
};

let battles = 0;
const t0 = Date.now();
for (let i = 0; i < chars.length; i++) {
    for (let j = i + 1; j < chars.length; j++) {
        const A = chars[i], B = chars[j];
        for (let s = 0; s < SEEDS; s++) {
            const baseSeed = 100003 * (i * 31 + j + 1) + s * 977;
            for (const swap of [false, true]) {
                const x = swap ? B : A, y = swap ? A : B;
                const seed = baseSeed + (swap ? 1 : 0);
                const out = simulate(x.prepared, y.prepared, seed);
                battles++;
                const rx = rec.get(x.id), ry = rec.get(y.id);
                for (const r of [rx, ry]) { r.games++; r.hpLeftAll += out.hp[r === rx ? 'a' : 'b']; r.duration += out.time; }
                if (!out.winner) {
                    rx.draws++; ry.draws++; rx.timeouts++; ry.timeouts++;
                    pairOutcome(x.id, y.id, 0, 0, 1);
                    pairOutcome(y.id, x.id, 0, 0, 1);
                } else if (out.winner === 'a') {
                    rx.wins++; ry.losses++; rx.hpLeftWin += out.hp.a; rx.finished++; ry.finished++;
                    pairOutcome(x.id, y.id, 1, 0, 0);
                    pairOutcome(y.id, x.id, 0, 1, 0);
                } else {
                    rx.losses++; ry.wins++; ry.hpLeftWin += out.hp.b; rx.finished++; ry.finished++;
                    pairOutcome(x.id, y.id, 0, 1, 0);
                    pairOutcome(y.id, x.id, 1, 0, 0);
                }
            }
        }
        if (!QUIET) process.stdout.write(`\r  confrontos ${i + 1}/${chars.length - 1} · ${battles} lutas · ${((Date.now() - t0) / 1000).toFixed(0)}s   `);
    }
}
if (!QUIET) console.log('');

// ---------- ratings (Bradley-Terry com empates valendo meio ponto) ----------
// Round-robin completo = todos enfrentam todos o mesmo número de vezes, então a taxa de vitória
// já é justa; o rating só suaviza e dá uma escala legível (1500 = média do elenco).
function ratings() {
    const w = Object.fromEntries(ids.map(id => [id, 1]));
    for (let it = 0; it < 500; it++) {
        const next = {};
        for (const id of ids) {
            let score = 0, denom = 0;
            for (const [opp, r] of rec.get(id).vs) {
                const n = r.w + r.l + r.d;
                if (!n) continue;
                score += r.w + 0.5 * r.d;
                denom += n / (w[id] + w[opp]);
            }
            next[id] = denom > 0 ? Math.max(1e-9, score / denom) : w[id];
        }
        const g = Math.exp(ids.reduce((a, id) => a + Math.log(next[id]), 0) / ids.length);
        let delta = 0;
        for (const id of ids) { next[id] /= g; delta = Math.max(delta, Math.abs(next[id] - w[id])); }
        for (const id of ids) w[id] = next[id];
        if (delta < 1e-10) break;
    }
    return Object.fromEntries(ids.map(id => [id, 1500 + 400 * Math.log10(w[id])]));
}
const elo = ratings();

// ---------- status ----------
const STATUS = (wr) => wr >= 0.62 ? 'Muito forte' : wr >= 0.54 ? 'Forte' : wr > 0.46 ? 'Equilibrado' : wr > 0.38 ? 'Fraco' : 'Muito fraco';
const STATUS_ICON = { 'Muito forte': '🟢', 'Forte': '🟩', 'Equilibrado': '🟨', 'Fraco': '🟧', 'Muito fraco': '🔴' };
const pct = (v, d = 1) => `${(v * 100).toFixed(d)}%`;
const pp = (v, d = 1) => `${(v * 100).toFixed(d)} p.p.`;
const num = (v, d = 1) => v.toFixed(d);

const rows = chars.map(c => {
    const r = rec.get(c.id);
    const wr = r.games ? (r.wins + 0.5 * r.draws) / r.games : 0;
    return {
        ...r, profile: c.profile, winRate: wr,
        elo: Math.round(elo[c.id]),
        hpWin: r.wins ? r.hpLeftWin / r.wins : 0,
        hpAll: r.games ? r.hpLeftAll / r.games : 0,
        avgDur: r.finished ? r.duration / r.games / 1000 : 0
    };
});
const byWin = [...rows].sort((a, b) => b.winRate - a.winRate || b.elo - a.elo || a.name.localeCompare(b.name));
byWin.forEach((r, i) => { r.rank = i + 1; r.status = STATUS(r.winRate); });

// melhores e piores confrontos de cada um (empate vale meio ponto)
const matchupList = (r) => [...r.vs].map(([opp, o]) => ({
    opp, name: rec.get(opp).name, ...o, wr: (o.w + 0.5 * o.d) / (o.w + o.l + o.d)
}));
for (const r of rows) {
    const list = matchupList(r);
    r.worst = [...list].sort((a, b) => a.wr - b.wr).slice(0, 3);
    r.best = [...list].sort((a, b) => b.wr - a.wr).slice(0, 3);
}

// média e desvio por raridade
const rarityStats = {};
for (const r of rows) {
    const s = rarityStats[r.rarity] ||= { n: 0, sum: 0, list: [] };
    s.n++; s.sum += r.winRate; s.list.push(r.winRate);
}
for (const s of Object.values(rarityStats)) {
    s.avg = s.sum / s.n;
    s.sd = Math.sqrt(s.list.reduce((a, x) => a + (x - s.avg) ** 2, 0) / s.n);
}

// ---------- saída ----------
const meta = {
    mode: MODE, seeds: SEEDS, battles, matchups: (chars.length * (chars.length - 1)) / 2,
    aiLevel: `${LEVEL_ID} (${LEVEL.name})`, limitSec: LIMIT / 1000, stepMs: STEP,
    characters: chars.length, source: catalogInfo.source, sourceNote: catalogInfo.note,
    catalogSize: catalogInfo.list.length,
    ignored: invalid.map(x => ({ id: x.char.id, name: x.char.name, problems: x.problems })),
    ms: Date.now() - t0
};

// ---------- confrontos mais desequilibrados ----------
// Cada par aparece nos dois sentidos (A vs B e B vs A); aqui ele entra uma vez só.
const rowById = new Map(rows.map(r => [r.id, r]));
const seenSweep = new Set();
const sweeps = [];
for (const r of rows) for (const [opp, o] of r.vs) {
    const n = o.w + o.l + o.d;
    if (n < 10 || (o.w !== n && o.l !== n)) continue;
    const winner = rowById.get(o.w === n ? r.id : opp);
    const loser = rowById.get(o.w === n ? opp : r.id);
    const key = `${winner.id}|${loser.id}`;
    if (seenSweep.has(key)) continue;
    seenSweep.add(key);
    sweeps.push({ winner, loser, n, gap: Math.abs(winner.rank - loser.rank) });
}
const allUpsets = sweeps.filter(m => m.winner.rank > m.loser.rank)
    .sort((a, b) => b.gap - a.gap || b.winner.winRate - a.winner.winRate);
const upsets = allUpsets.slice(0, 12);
const drawBattles = Math.round(rows.reduce((a, r) => a + r.timeouts, 0) / 2);
const balanced = byWin.filter(r => Math.abs(r.winRate - 0.5) <= 0.04);

// ---------- saída JSON ----------


const json = {
    meta,
    rarity: Object.fromEntries(Object.entries(rarityStats).map(([k, v]) => [k, { label: RARITY_LABEL[k] || k, n: v.n, avgWinRate: v.avg, sd: v.sd }])),
    ranking: byWin.map(r => ({
        rank: r.rank, id: r.id, name: r.name, rarity: r.rarity, status: r.status,
        winRate: r.winRate, wins: r.wins, losses: r.losses, draws: r.draws, timeouts: r.timeouts,
        elo: r.elo, hpWin: r.hpWin, hpAll: r.hpAll, avgDurationSec: r.avgDur,
        profile: r.profile,
        worst: r.worst,
        best: r.best,
        matrix: Object.fromEntries([...r.vs].map(([opp, o]) => [opp, o]))
    }))
};

fs.mkdirSync(path.dirname(OUT_MD), { recursive: true });
fs.writeFileSync(OUT_JSON, JSON.stringify(json, null, 2) + '\n');

// ---------- markdown ----------
const line = (r) => `| ${r.rank} | **${r.name}** | ${RARITY_LABEL[r.rarity] || r.rarity} | ${pct(r.winRate)} | ${r.wins}–${r.losses}–${r.draws} | ${r.elo} | ${pct(r.hpWin, 0)} | ${num(r.avgDur, 0)}s | ${STATUS_ICON[r.status]} ${r.status} |`;
const md = [];
md.push(`# Ranking de balanceamento — ${MODE === 'max' ? 'nível máximo' : 'ficha base (nível 1)'}`);
md.push('');
md.push('> Gerado por `test/balance-ranking.mjs`. Números reprodutíveis: mesma build e mesmas seeds dão o mesmo resultado.');
md.push('>');
md.push(`> Catálogo: **${catalogInfo.note}** — ${chars.length} personagens analisados.`);
if (catalogInfo.source !== 'database') md.push('> **Atenção:** o banco não respondeu; este ranking usa o JSON local como fallback e pode não refletir o elenco real.');
md.push('>');
md.push('> Leitura resumida e prioridades: [`balance-analise.md`](./balance-analise.md).');
md.push('');

// resumo executivo
const top3 = byWin.slice(0, 3), bottom3 = byWin.slice(-3).reverse();
const range = byWin[0].winRate - byWin[byWin.length - 1].winRate;
const rarLine = ['legendary', 'epic', 'rare', 'normal'].filter(k => rarityStats[k]).map(k => `${RARITY_LABEL[k]} ${pct(rarityStats[k].avg)}`).join(' · ');
const worstRar = Object.entries(rarityStats).sort((a, b) => b[1].sd - a[1].sd)[0];
md.push('## Resumo');
md.push('');
md.push(`- **Mais fortes:** ${top3.map(r => `${r.name} (${pct(r.winRate)})`).join(' · ')}.`);
md.push(`- **Mais fracos:** ${bottom3.map(r => `${r.name} (${pct(r.winRate)})`).join(' · ')}.`);
md.push(`- **Faixa do elenco:** ${pct(byWin[byWin.length - 1].winRate)} a ${pct(byWin[0].winRate)} — **${pp(range, 0)} de diferença**. ${balanced.length ? `Só **${balanced.length}** ${balanced.length === 1 ? 'personagem fica' : 'personagens ficam'} a até 4 p.p. de 50%: ${balanced.map(r => r.name).join(', ')}.` : 'Nenhum personagem fica a até 4 p.p. de 50%.'}`);
md.push(`- **Média por raridade:** ${rarLine}.`);
md.push(`- **Raridade mais desigual:** ${RARITY_LABEL[worstRar[0]]} (desvio de ${pp(worstRar[1].sd)} entre os personagens da mesma raridade).`);
md.push(`- **Confrontos ${SEEDS * 2}–0:** **${sweeps.length} de ${meta.matchups} pares** (${pct(sweeps.length / meta.matchups)}) terminaram sem nenhuma vitória de um dos lados.`);
md.push(`- **Empates:** **${drawBattles} de ${battles} lutas** (${pct(drawBattles / battles)}) bateram no limite de ${LIMIT / 1000}s.`);
md.push('');
md.push('## Como o teste foi feito');
md.push('');
md.push(`- **${chars.length} personagens** de ${catalogInfo.source === 'database' ? `\`${DB_COLLECTION}\` no Firestore (o banco do jogo)` : `\`${JSON_CATALOG}\` — fallback local`}, todos contra todos (${meta.matchups} confrontos).`);
if (invalid.length) md.push(`- **${invalid.length} ficha${invalid.length > 1 ? 's' : ''} ignorada${invalid.length > 1 ? 's' : ''}** por dado inválido (listadas no fim do relatório).`);
md.push(`- **${SEEDS} seed${SEEDS > 1 ? 's' : ''} por confronto**, cada uma jogada **duas vezes com os lados trocados** — ${SEEDS * 2} lutas por par, **${battles} lutas** no total.`);
md.push(`- IA **${LEVEL.name}** (nível ${LEVEL_ID}) nos dois lados, sem auxiliar e sem regra de arena.`);
md.push(`- Limite de **${LIMIT / 1000}s** por luta; quem passa disso conta como **empate** (a coluna V–E–D mostra os empates).`);
md.push(`- **${MODE === 'max' ? 'Nível máximo da raridade com build equilibrada (ATQ/VIDA/ESQ/CRIT)' : 'Ficha do catálogo no nível 1, sem pontos gastos'}**.`);
md.push('');
md.push('Vitória = 1 ponto, empate = 0,5. O **rating** é Bradley–Terry (1500 = média do elenco) e serve para comparar forças; como todos enfrentam todos, a **taxa de vitória** já é justa.');
md.push('');
md.push('**Faixa de equilíbrio adotada:** 46% a 54% de vitórias (status “Equilibrado”). Acima disso o personagem está forte; abaixo, fraco.');
md.push('');
md.push('## Ranking geral');
md.push('');
md.push('| # | Personagem | Raridade | Aproveitamento | V–E–D | Rating | HP restante (vitórias) | Duração média | Status |');
md.push('|---:|---|---|---:|---|---:|---:|---:|---|');
byWin.forEach(r => md.push(line(r)));
md.push('');

md.push('## Ranking por raridade');
md.push('');
for (const rk of ['normal', 'rare', 'epic', 'legendary']) {
    const list = byWin.filter(r => r.rarity === rk);
    if (!list.length) continue;
    const s = rarityStats[rk];
    md.push(`### ${RARITY_LABEL[rk]} (${list.length}) — média ${pct(s.avg)}, desvio ${pct(s.sd)}`);
    md.push('');
    md.push('| # geral | Personagem | Aproveitamento | V–E–D | Rating | vs. média da raridade (p.p.) |');
    md.push('|---:|---|---:|---|---:|---:|');
    for (const r of list) {
        const d = r.winRate - s.avg;
        md.push(`| ${r.rank} | **${r.name}** | ${pct(r.winRate)} | ${r.wins}–${r.losses}–${r.draws} | ${r.elo} | ${d >= 0 ? '+' : ''}${pp(d)} |`);
    }
    md.push('');
}

// outliers
const strongest = byWin.slice(0, 3), weakest = byWin.slice(-3).reverse();
md.push('## Outliers');
md.push('');
md.push('### Acima da curva');
md.push('');
for (const r of strongest) {
    const p = r.profile;
    md.push(`- **${r.name}** (${pct(r.winRate)}, ${r.elo}) — HP ${p.hp}, ATQ ${p.atk}, ESQ ${p.eva}%, CRIT ${p.crit}%; melhor golpe ${p.bestHit} (${p.bestSkill}), ${p.dpe} de dano por energia${p.heal ? `, cura ${p.heal}` : ''}${p.control.length ? `, controle: ${p.control.join(', ')}` : ', sem controle'}.`);
    const w = r.worst[0];
    if (w) md.push(`  - Pior confronto: ${w.name} (${Math.round(w.wr * 100)}% em ${w.w + w.l + w.d} jogos).`);
}
md.push('');
md.push('### Abaixo da curva');
md.push('');
for (const r of weakest) {
    const p = r.profile;
    md.push(`- **${r.name}** (${pct(r.winRate)}, ${r.elo}) — HP ${p.hp}, ATQ ${p.atk}, ESQ ${p.eva}%, CRIT ${p.crit}%; melhor golpe ${p.bestHit} (${p.bestSkill}), ${p.dpe} de dano por energia${p.heal ? `, cura ${p.heal}` : ''}${p.control.length ? `, controle: ${p.control.join(', ')}` : ', sem controle'}${r.timeouts ? ` · ${r.timeouts} empates` : ''}.`);
    const b = r.best[0];
    if (b) md.push(`  - Melhor confronto: ${b.name} (${Math.round(b.wr * 100)}% em ${b.w + b.l + b.d} jogos).`);
}
md.push('');

md.push('## Ficha técnica');
md.push('');
md.push('| # | Personagem | Tipo | HP | ATQ | ESQ | CRIT | Melhor golpe | Dano/energia | Cura | Controle | Kit |');
md.push('|---:|---|---|---:|---:|---:|---:|---|---:|---:|---|---|');
for (const r of byWin) {
    const p = r.profile;
    const kit = [p.aoe && 'área', p.channel && 'canalizada', p.teamFx && 'time', p.steal && 'roubo', p.wild && 'coringa'].filter(Boolean).join(', ') || '—';
    const type = [p.role, ...p.types].filter(Boolean).join('/');
    md.push(`| ${r.rank} | **${r.name}** | ${type} | ${p.hp} | ${p.atk} | ${p.eva}% | ${p.crit}% | ${p.bestHit} (${p.bestSkill}) | ${p.dpe} | ${p.heal || '—'} | ${p.control.join(', ') || '—'} | ${kit} |`);
}
md.push('');

md.push('## Confrontos sem equilíbrio');
md.push('');
md.push(`Dos ${meta.matchups} pares, **${sweeps.length}** terminaram **${SEEDS * 2}–0**: um dos lados não venceu nenhuma partida. Isso indica counters fortes de kit/tipo, não só diferença de força.`);
md.push('');
md.push('### Viradas (quem venceu estava pior no ranking)');
md.push('');
if (upsets.length) {
    md.push('| Vencedor | Perdedor | Placar | Distância no ranking |');
    md.push('|---|---|---:|---:|');
    for (const m of upsets) md.push(`| ${m.winner.name} (#${m.winner.rank}, ${pct(m.winner.winRate)}) | ${m.loser.name} (#${m.loser.rank}, ${pct(m.loser.winRate)}) | ${m.n}–0 | ${m.gap} ${m.gap === 1 ? 'posição' : 'posições'} |`);
    if (allUpsets.length > upsets.length) {
        md.push('');
        md.push(`Mostrando as ${upsets.length} maiores de **${allUpsets.length}** viradas. As outras ${sweeps.length - allUpsets.length} varridas foram do favorito.`);
    }
} else {
    md.push(`Nenhuma virada ${SEEDS * 2}–0: em todos os pares sem equilíbrio, quem venceu estava melhor no ranking.`);
}
md.push('');

if (invalid.length) {
    md.push('## Fichas ignoradas');
    md.push('');
    md.push('Estas fichas do catálogo não entraram no ranking porque o motor não consegue usá-las com segurança:');
    md.push('');
    md.push('| Personagem | id | Problema |');
    md.push('|---|---|---|');
    for (const x of invalid) md.push(`| ${x.char.name || '—'} | \`${x.char.id || '—'}\` | ${x.problems.join('; ')} |`);
    md.push('');
}

md.push('## Limitações do teste');
md.push('');
md.push('- **1v1 puro**: skills de área não sofrem a divisão de dano (no 3v3 elas batem em vários alvos por 50% cada) e skills de time/cura em equipe rendem menos que no combate real. Quem depende disso tende a cair no ranking.');
md.push('- **Sem artefatos e sem arena**: os dois lados jogam limpos, então o ranking mede ficha + skills, não a build do jogador.');
md.push('- **IA igual para todos**: a nota da IA é heurística. Personagens com skills de roubo/cópia ou de canalização dependem de a IA jogar bem; um erro da IA pesa contra a ficha.');
md.push('- **Empates**: lutas que passam do limite contam como empate. Muitos empates indicam kit que não consegue fechar a luta (cura demais, dano de menos ou esquiva alta).');
md.push('- **Vantagem de tipo**: papel e elemento somam (cada vantagem +0,5; cada desvantagem −0,25). Em 1v1 um confronto pode ficar tão assimétrico que vira 40–0; no 3v3 a troca de lutador dilui parte disso.');
md.push('- **Nível máximo**: usa uma build fixa (ATQ/VIDA/ESQ/CRIT). Outra distribuição de pontos muda posições dentro da mesma raridade.');
md.push('');
md.push('## Como reproduzir');
md.push('');
md.push('```bash');
md.push('node test/balance-ranking.mjs                                # base, 5 seeds (rápido)');
md.push('node test/balance-ranking.mjs --seeds=20                     # base, 20 seeds (este arquivo)');
md.push('node test/balance-ranking.mjs --mode=max --seeds=20 --out=docs/balance-ranking-max.md');
md.push('node test/balance-ranking.mjs --source=json                  # força o fallback local');
md.push('```');
md.push('');
md.push('Cada execução reescreve o `.md` e o `.json` correspondentes. Por padrão o catálogo vem do Firestore; `--source=json` serve só para comparar com o JSON local.');
md.push('');
fs.writeFileSync(OUT_MD, md.join('\n'));

// ---------- console ----------
console.log(`\n${MODE} · IA ${LEVEL.name} · ${SEEDS} seeds · ${battles} lutas em ${(meta.ms / 1000).toFixed(1)}s`);
console.log(`catálogo: ${catalogLabel} (${chars.length} fichas) · limite ${LIMIT / 1000}s · ${drawBattles} lutas empatadas (${pct(drawBattles / battles)}) · ${sweeps.length} confrontos sem equilíbrio`);
console.log('');
for (const r of byWin) console.log(`${String(r.rank).padStart(2)}. ${r.name.padEnd(26)} ${pct(r.winRate).padStart(6)}  ${String(r.wins + '-' + r.losses + '-' + r.draws).padStart(10)}  elo ${r.elo}  ${r.status}`);
console.log(`\nrelatório: ${path.relative(ROOT, OUT_MD)}`);
console.log(`dados:     ${path.relative(ROOT, OUT_JSON)}`);
