// js/cloud.js — conta do jogador + progresso salvo no banco (Firestore).
//
// Como funciona:
//   - O jogo continua lendo/escrevendo o progresso de forma síncrona no localStorage (save.js / story.js).
//     O localStorage virou um CACHE da conta.
//   - requireLogin() pede login (Google ou e-mail/senha) e, na primeira vez, o nome de usuário.
//     Depois traz o progresso da nuvem para o cache.
//   - Toda vez que o save.js / story.js grava algo, este arquivo envia para o documento jogadores/{uid}.
//   - Vitórias/recordes e a run ativa de Dominação são reconciliados antes de gravar: cache antigo
//     não apaga progresso já sincronizado, e as marcas de tempo usam o updatedAt do servidor.
//
// Documento: jogadores/{uid} = { v, username, profile, story, updatedAt }
import { auth, db } from './firebase.js';
import {
    onAuthStateChanged, signInWithPopup, GoogleAuthProvider, createUserWithEmailAndPassword,
    signInWithEmailAndPassword, sendPasswordResetEmail, signOut
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { doc, getDoc, getDocFromServer, setDoc, serverTimestamp }
    from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { PROFILE_KEY, STORY_KEY, setChangeHook } from '../core/save.js';
import { SYNC_KEYS, SAVE_SCHEMA, schemaOf, isNewerSchema, remoteTime, readSync, markDirty, markSynced,
    clearSync, resolveIncoming, mergeProfileCounters, mergeProfileForPush, mergeForPush, mergeStory } from './cloud-sync.js';

const { owner: K_OWNER, dirty: K_DIRTY, name: K_NAME, session: K_SESSION } = SYNC_KEYS;

// ---------- cache local ----------
const readJson = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const putJson = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const readLocal = () => ({ profile: readJson(PROFILE_KEY), story: readJson(STORY_KEY) });
const writeLocal = ({ profile, story }) => {
    putJson(PROFILE_KEY, profile || null);
    putJson(STORY_KEY, story && Object.keys(story).length ? story : null);
};
const hasProgress = ({ profile, story }) => !!(profile?.baseDone || (story && Object.keys(story).length));

export const username = () => localStorage.getItem(K_NAME) || '';

function checkName(raw) {
    const name = String(raw || '').trim().replace(/\s+/g, ' ');
    if (name.length < 3) return { err: 'O nome precisa ter pelo menos 3 caracteres.' };
    if (name.length > 20) return { err: 'O nome pode ter no máximo 20 caracteres.' };
    if (!/^[\p{L}\p{N}_. -]+$/u.test(name)) return { err: 'Use só letras, números, espaço, ponto, hífen e _.' };
    return { name };
}

// ---------- mensagens de erro ----------
const ERRORS = {
    'auth/invalid-email': 'Esse e-mail não parece válido.',
    'auth/missing-email': 'Digite o seu e-mail.',
    'auth/missing-password': 'Digite a sua senha.',
    'auth/weak-password': 'A senha precisa ter pelo menos 6 caracteres.',
    'auth/email-already-in-use': 'Esse e-mail já tem conta. Toque em "Entrar".',
    'auth/invalid-credential': 'E-mail ou senha incorretos.',
    'auth/wrong-password': 'E-mail ou senha incorretos.',
    'auth/user-not-found': 'E-mail ou senha incorretos.',
    'auth/too-many-requests': 'Muitas tentativas. Espere um pouco e tente de novo.',
    'auth/network-request-failed': 'Sem conexão. Confira a internet e tente de novo.',
    'auth/popup-blocked': 'O navegador bloqueou a janela do Google. Libere pop-ups para este site.',
    'auth/popup-closed-by-user': '',
    'auth/cancelled-popup-request': '',
    'auth/operation-not-allowed': 'Esse tipo de login ainda não foi ativado no Firebase (Authentication → Sign-in method).',
    'auth/unauthorized-domain': 'Este endereço não está autorizado no Firebase (Authentication → Settings → Authorized domains).'
};
const explain = (e) => ERRORS[e?.code] ?? (e?.code ? `Não deu certo (${e.code}).` : (e?.message || 'Algo deu errado. Tente de novo.'));

// ---------- tela (tudo injetado, não depende de CSS da página) ----------
let styled = false, ov = null;
function injectStyle() {
    if (styled) return;
    styled = true;
    const s = document.createElement('style');
    s.textContent = `
#cl-ov{position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(8,8,14,.95);font-family:'Segoe UI',Tahoma,sans-serif;color:#e8e8f0;overflow:auto}
#cl-ov *{box-sizing:border-box}
.cl-box{width:100%;max-width:380px;display:flex;flex-direction:column;gap:12px;padding:24px 22px;background:#1b1b27;border:1px solid #34344a;border-radius:14px;box-shadow:0 12px 40px rgba(0,0,0,.55)}
.cl-box h2{margin:0;font-size:1.35rem;color:#00d2d3}
.cl-sub{margin:0;color:#9a9ab0;font-size:.92rem;line-height:1.45}
.cl-wait{margin:8px 0;text-align:center;color:#9a9ab0}
.cl-tabs{display:flex;background:#12121b;border-radius:10px;padding:3px}
.cl-tabs button{flex:1;padding:9px;border:0;border-radius:8px;background:transparent;color:#9a9ab0;font:inherit;font-weight:700;cursor:pointer}
.cl-tabs button.on{background:#2a2a3d;color:#fff}
.cl-form{display:flex;flex-direction:column;gap:10px}
.cl-form input{width:100%;padding:12px;border-radius:8px;border:1px solid #3a3a52;background:#12121b;color:#fff;font:inherit;font-size:1rem}
.cl-form input:focus{outline:2px solid #00d2d3;outline-offset:1px;border-color:transparent}
.cl-main{padding:13px;border:0;border-radius:8px;background:#00d2d3;color:#00181a;font:inherit;font-weight:800;font-size:1rem;cursor:pointer}
.cl-google{display:flex;align-items:center;justify-content:center;gap:10px;padding:12px;border:1px solid #3a3a52;border-radius:8px;background:#fff;color:#222;font:inherit;font-weight:700;cursor:pointer}
.cl-google b{display:inline-grid;place-items:center;width:20px;height:20px;border-radius:50%;background:#4285f4;color:#fff;font-size:.8rem}
.cl-main:focus-visible,.cl-google:focus-visible,.cl-tabs button:focus-visible,.cl-links a:focus-visible{outline:2px solid #f1c40f;outline-offset:2px}
.cl-main:disabled,.cl-google:disabled{opacity:.55;cursor:wait}
.cl-or{display:flex;align-items:center;gap:10px;color:#6c6c84;font-size:.85rem}
.cl-or::before,.cl-or::after{content:'';flex:1;height:1px;background:#34344a}
.cl-msg{min-height:1.2em;font-size:.88rem;line-height:1.35;color:#ff7675}
.cl-msg.ok{color:#55efc4}
.cl-links{display:flex;justify-content:space-between;gap:10px;font-size:.85rem}
.cl-links a{color:#9a9ab0}
.cl-toast{position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:100000;max-width:90%;padding:10px 16px;border-radius:10px;background:#2a2a3d;border:1px solid #f1c40f;color:#f1c40f;font:600 .85rem 'Segoe UI',Tahoma,sans-serif;text-align:center}`;
    document.head.appendChild(s);
}
function mount(html) {
    injectStyle();
    if (!ov) { ov = document.createElement('div'); ov.id = 'cl-ov'; document.body.appendChild(ov); }
    ov.innerHTML = `<div class="cl-box">${html}</div>`;
    return ov.firstElementChild;
}
const unmount = () => { ov?.remove(); ov = null; };
const waitMsg = (t) => mount(`<p class="cl-wait">${t}</p>`);

function toast(text) {
    injectStyle();
    const t = document.createElement('div');
    t.className = 'cl-toast';
    t.textContent = text;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 4500);
}

let pendingName = null;   // nome digitado em "Criar conta" (usado quando o documento do jogador for criado)

function showLogin() {
    return new Promise((resolve) => {
        const box = mount(`
            <h2>Pocket Masters</h2>
            <p class="cl-sub">Entre para guardar o seu progresso do Modo História e continuar de qualquer aparelho.</p>
            <div class="cl-tabs"><button type="button" data-m="in" class="on">Entrar</button><button type="button" data-m="up">Criar conta</button></div>
            <form class="cl-form" novalidate>
                <input class="cl-name" placeholder="Nome de usuário" aria-label="Nome de usuário" maxlength="20" autocomplete="nickname" hidden>
                <input class="cl-email" type="email" placeholder="E-mail" aria-label="E-mail" autocomplete="email">
                <input class="cl-pass" type="password" placeholder="Senha (mínimo 6 caracteres)" aria-label="Senha" autocomplete="current-password">
                <button class="cl-main" type="submit">Entrar</button>
            </form>
            <div class="cl-or">ou</div>
            <button type="button" class="cl-google"><b>G</b>Continuar com Google</button>
            <div class="cl-msg" role="alert"></div>
            <div class="cl-links"><a href="#" data-reset>Esqueci minha senha</a><a href="index.html">Voltar ao menu</a></div>`);
        const $ = (s) => box.querySelector(s);
        const msg = (t, ok) => { $('.cl-msg').textContent = t || ''; $('.cl-msg').className = 'cl-msg' + (ok ? ' ok' : ''); };
        const busy = (on) => box.querySelectorAll('button').forEach(b => { b.disabled = on; });
        let mode = 'in';

        const setMode = (m) => {
            mode = m;
            box.querySelectorAll('.cl-tabs button').forEach(b => b.classList.toggle('on', b.dataset.m === m));
            $('.cl-name').hidden = m !== 'up';
            $('.cl-main').textContent = m === 'up' ? 'Criar conta' : 'Entrar';
            $('.cl-pass').autocomplete = m === 'up' ? 'new-password' : 'current-password';
            $('[data-reset]').style.visibility = m === 'up' ? 'hidden' : 'visible';
            msg('');
        };
        box.querySelectorAll('.cl-tabs button').forEach(b => { b.onclick = () => setMode(b.dataset.m); });

        const attempt = async (fn) => {
            msg(''); busy(true);
            try { resolve((await fn()).user); }
            catch (e) { pendingName = null; msg(explain(e)); busy(false); }
        };

        $('.cl-form').onsubmit = (ev) => {
            ev.preventDefault();
            const email = $('.cl-email').value.trim(), pass = $('.cl-pass').value;
            if (mode === 'up') {
                const n = checkName($('.cl-name').value);
                if (n.err) return msg(n.err);
                pendingName = n.name;
            }
            attempt(() => mode === 'up'
                ? createUserWithEmailAndPassword(auth, email, pass)
                : signInWithEmailAndPassword(auth, email, pass));
        };
        $('.cl-google').onclick = () => attempt(() => signInWithPopup(auth, new GoogleAuthProvider()));
        $('[data-reset]').onclick = async (ev) => {
            ev.preventDefault();
            const email = $('.cl-email').value.trim();
            if (!email) return msg('Digite o seu e-mail acima e toque de novo em "Esqueci minha senha".');
            try { await sendPasswordResetEmail(auth, email); msg('Enviamos um e-mail para redefinir a senha. Confira também o spam.', true); }
            catch (e) { msg(explain(e)); }
        };
    });
}

function askUsername(suggest) {
    return new Promise((resolve) => {
        const box = mount(`
            <h2>Escolha seu nome de usuário</h2>
            <p class="cl-sub">É o nome do seu perfil. Você pode usar o que veio da sua conta ou inventar outro.</p>
            <form class="cl-form" novalidate>
                <input class="cl-name" aria-label="Nome de usuário" maxlength="20" autocomplete="nickname">
                <button class="cl-main" type="submit">Continuar</button>
            </form>
            <div class="cl-msg" role="alert"></div>
            <div class="cl-links"><a href="#" data-other>Usar outra conta</a></div>`);
        const input = box.querySelector('.cl-name');
        input.value = String(suggest || '').slice(0, 20);
        input.focus(); input.select();
        box.querySelector('.cl-form').onsubmit = (ev) => {
            ev.preventDefault();
            const n = checkName(input.value);
            if (n.err) { box.querySelector('.cl-msg').textContent = n.err; return; }
            resolve(n.name);
        };
        box.querySelector('[data-other]').onclick = async (ev) => { ev.preventDefault(); await signOut(auth); location.reload(); };
    });
}

function showError(e) {
    return new Promise((resolve) => {
        const denied = e?.code === 'permission-denied';
        const box = mount(`
            <h2>Não consegui carregar seu progresso</h2>
            <p class="cl-sub">${denied
                ? 'O banco recusou a leitura. Confira as regras do Firestore para a coleção "jogadores".'
                : 'Confira a internet e tente de novo. Seu progresso na nuvem não foi alterado.'}</p>
            <button class="cl-main" type="button">Tentar de novo</button>
            <div class="cl-links"><a href="#" data-out>Sair da conta</a><a href="index.html">Voltar ao menu</a></div>`);
        box.querySelector('.cl-main').onclick = () => resolve();
        box.querySelector('[data-out]').onclick = async (ev) => { ev.preventDefault(); await signOut(auth); location.reload(); };
    });
}

// ---------- enviar para a nuvem ----------
let version = 0, timer = null, chain = Promise.resolve();
let outdatedWarned = false;

// O `schema` sobe junto com mudanças estruturais do save. As regras do Firestore recusam
// escrita com schema menor que o da nuvem; este aviso cobre o cliente novo lendo save futuro.
function warnOutdated(schema) {
    if (outdatedWarned) return;
    outdatedWarned = true;
    toast('⚠️ Este save foi criado por uma versão mais nova do jogo. Atualize a página para continuar salvando.');
}

// Tela bloqueante quando a nuvem tem um esquema que este código ainda não conhece:
// melhor não carregar nem deixar jogar do que sobrescrever progresso novo com dados antigos.
function showOutdated(remoteSchema) {
    return new Promise(() => {
        const box = mount(`
            <h2>Atualize o jogo</h2>
            <p class="cl-sub">Seu progresso na nuvem foi salvo por uma versão mais nova do jogo (esquema ${Number(remoteSchema) || '?'}). Para não sobrescrever nada, esta versão antiga não vai carregar nem enviar o save.</p>
            <button class="cl-main" type="button">Atualizar página</button>`);
        box.querySelector('.cl-main').onclick = () => location.reload();
    });
}

const payload = (name) => {
    const { profile, story } = readLocal();
    return { v: 1, schema: SAVE_SCHEMA, username: name || username(), profile: profile ?? null,
        story: story ?? {}, updatedAt: serverTimestamp() };
};

// undefined = falha de leitura (offline/permissão); null = documento ainda não existe.
async function readRemote(ref) {
    try {
        const snap = await getDocFromServer(ref);
        return snap.exists() ? snap.data() : null;
    } catch (e) {
        console.warn('[cloud] não consegui ler a versão atual da nuvem:', e);
        return undefined;
    }
}

// O updatedAt do Firestore é do servidor; Date.now() é do aparelho. Usar o relógio local
// desalinha resolveIncoming() e deixa cache antigo ganhar conflito depois.
async function serverStamp(ref) {
    const data = await readRemote(ref);
    return data == null ? 0 : remoteTime(data.updatedAt);
}

async function doPush() {
    const user = auth.currentUser;
    if (!user || localStorage.getItem(K_OWNER) !== user.uid) return false;
    const v = version;
    try {
        const ref = doc(db, 'jogadores', user.uid);
        const sync = readSync(localStorage, user.uid);
        const remote = await readRemote(ref);
        // Sem confirmar a versão atual da nuvem, não grava por cima (pode haver progresso mais novo).
        if (remote === undefined) {
            toast('⚠️ Não consegui confirmar a versão na nuvem. Vou tentar de novo.');
            return false;
        }
        if (isNewerSchema(remote)) { warnOutdated(schemaOf(remote)); return false; }
        // Outra aba/aparelho pode ter gravado depois da última equalização: reconcilia antes de enviar.
        if (remote) {
            const merged = mergeForPush(readLocal(), remote, sync);
            if (merged.blocked) { warnOutdated(schemaOf(remote)); return false; }
            if (merged.external) writeLocal({ profile: merged.profile, story: merged.story });
        }
        await setDoc(ref, payload());
        const stamp = await serverStamp(ref);
        // Sem confirmação do servidor, mantém pocketDirty para reconciliar na próxima carga.
        if (v === version && stamp) markSynced(localStorage, { remoteAt: stamp });
        return true;
    } catch (e) {
        console.warn('[cloud] não consegui salvar na nuvem:', e);
        toast('⚠️ Não consegui salvar na nuvem. Vou tentar de novo quando a conexão voltar.');
        return false;
    }
}
export function pushNow() {
    clearTimeout(timer);
    chain = chain.then(doPush);
    return chain;
}

// save.js e story.js avisam aqui a cada gravação; juntamos várias num envio só.
// Nível, treino e despertar chegam com `urgent`: não podem ficar presos no debounce se a aba fechar.
setChangeHook((opts) => {
    version++;
    markDirty(localStorage);
    clearTimeout(timer);
    if (opts?.urgent) pushNow();
    else timer = setTimeout(pushNow, 400);
});
const flush = () => { if (localStorage.getItem(K_DIRTY) === '1') pushNow(); };
addEventListener('pagehide', flush);
addEventListener('online', flush);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });

// ---------- trazer da nuvem ----------
async function loadFor(user) {
    const sync = readSync(localStorage, user.uid);
    const owner = sync.owner;
    if (sessionStorage.getItem(K_SESSION) === user.uid && owner === user.uid) {
        // Já sincronizado nesta aba, mas pode haver uma gravação urgente que não chegou
        // à nuvem (ex.: compra de skin seguida de reload). Reenvia antes de liberar a página.
        if (localStorage.getItem(K_DIRTY) === '1') await doPush();
        return;
    }

    const ref = doc(db, 'jogadores', user.uid);
    let snap;
    try { snap = await getDoc(ref); }
    catch (e) {
        if (owner === user.uid) { toast('Sem conexão com a nuvem: usando o progresso deste aparelho.'); return; }
        throw e;
    }
    const suggest = () => user.displayName || (user.email || '').split('@')[0];

    if (!snap.exists()) {
        // conta nova: escolhe o nome e decide o que fazer com o progresso antigo deste navegador
        const name = pendingName || await askUsername(suggest());
        const local = readLocal();
        let keep = owner === user.uid;
        if (!owner && hasProgress(local)) {
            keep = confirm('Encontrei progresso do Modo História salvo neste navegador.\n\nOK = levar esse progresso para a sua conta\nCancelar = começar do zero');
        }
        if (!keep) writeLocal({});
        localStorage.setItem(K_OWNER, user.uid);
        localStorage.setItem(K_NAME, name);
        version++;
        await setDoc(ref, payload(name));
        markSynced(localStorage, { remoteAt: await serverStamp(ref) });
    } else {
        const d = snap.data();
        if (isNewerSchema(d)) {
            throw Object.assign(new Error('save criado por uma versão mais nova do jogo'),
                { code: 'outdated', schema: schemaOf(d) });
        }
        let name = d.username;
        if (!name) { name = pendingName || await askUsername(suggest()); await setDoc(ref, { username: name }, { merge: true }); }
        localStorage.setItem(K_NAME, name);
        localStorage.setItem(K_OWNER, user.uid);
        const incomingAt = remoteTime(d.updatedAt);
        const decision = resolveIncoming(sync, incomingAt);      // compara a alteração local com a nuvem
        const local = readLocal();
        const merged = mergeProfileCounters(local.profile, d.profile);
        if (decision === 'push') {
            // A base é o cache local: a nuvem só recupera contadores/runs, sem apagar campos novos.
            const pushMerge = mergeProfileForPush(local.profile, d.profile);
            if (pushMerge.changed) putJson(PROFILE_KEY, pushMerge.profile);
            await doPush();                                      // mudança local mais nova: reenvia
        } else {
            // O story é monotônico: preserva o que o cache tinha e pega o maior.
            const story = mergeStory(local.story, d.story);
            const storyGrew = JSON.stringify(story) !== JSON.stringify(d.story || {});
            writeLocal({ profile: merged.profile, story });
            if (merged.changed || storyGrew) {
                // O cache tinha conquistas que a nuvem ainda não tem: manda o merge de volta.
                version++;
                markDirty(localStorage);
                await doPush();
            } else {
                markSynced(localStorage, { remoteAt: incomingAt });
            }
        }
    }
    pendingName = null;
    sessionStorage.setItem(K_SESSION, user.uid);
}

// ---------- API pública ----------
const authReady = new Promise((res) => { const off = onAuthStateChanged(auth, () => { off(); res(); }); });

async function run() {
    const t = setTimeout(() => waitMsg('Carregando sua conta…'), 250);   // só aparece se demorar
    try {
        await authReady;
        let user = auth.currentUser;
        for (;;) {
            if (!user) { clearTimeout(t); user = await showLogin(); waitMsg('Carregando seu progresso…'); }
            try { await loadFor(user); break; }
            catch (e) {
                if (e?.code === 'outdated') { clearTimeout(t); await showOutdated(e.schema); }
                console.error('[cloud]', e); clearTimeout(t); await showError(e); waitMsg('Carregando seu progresso…');
            }
        }
    } finally { clearTimeout(t); }
    unmount();
    return auth.currentUser;
}

let ready = null;
// Chame no começo de toda página do Modo História. Só devolve quando há conta logada e o progresso carregado.
export const requireLogin = () => (ready ||= run().catch((e) => { ready = null; throw e; }));

// Páginas de criação/administração: exigem login + a custom claim `admin`.
// A claim é definida fora do cliente (Admin SDK / console) e chega no token.
function blockPage(title, message) {
    if (typeof document === 'undefined' || !document.body) return;
    const wrap = document.createElement('div');
    wrap.style.cssText = 'max-width:720px;margin:60px auto;padding:26px;font:16px/1.65 system-ui,sans-serif;'
        + 'color:#e8e8e8;background:#1e1e1e;border:1px solid #454545;border-radius:12px';
    const h = document.createElement('h1');
    h.textContent = title;
    const p = document.createElement('p');
    p.textContent = message;
    const a = document.createElement('a');
    a.href = '../index.html';
    a.textContent = 'Voltar ao início';
    a.style.color = '#00d2d3';
    wrap.append(h, p, a);
    document.body.replaceChildren(wrap);
}

// A claim admin pode ter sido concedida depois do login (o token em cache ainda não a tem).
// Tenta o token atual e, se não for admin, força uma renovação antes de negar acesso.
async function hasAdminClaim(user) {
    try {
        const token = await user.getIdTokenResult();
        if (token?.claims?.admin === true) return true;
    } catch (e) {
        console.warn('[cloud] não consegui ler a claim admin', e);
    }
    try {
        const token = await user.getIdTokenResult(true);
        return token?.claims?.admin === true;
    } catch (e) {
        console.warn('[cloud] não consegui atualizar a claim admin', e);
        return false;
    }
}

export async function requireAdmin() {
    const user = await requireLogin();
    const admin = await hasAdminClaim(user);
    if (!admin) {
        blockPage('Acesso restrito',
            'Esta ferramenta de criação exige a claim "admin" na conta. '
            + 'Defina a claim com o Admin SDK (auth.setCustomUserClaims(uid, { admin: true })) '
            + 'e recarregue a página. As regras do Firestore recusam escrita no catálogo sem ela.');
        throw new Error('admin claim ausente');
    }
    return user;
}

// Verificação silenciosa: usada só para mostrar/esconder links de admin em hubs.
// Não bloqueia a página nem substitui o conteúdo como requireAdmin() faz.
export async function isAdmin() {
    try {
        const user = await requireLogin();
        return await hasAdminClaim(user);
    } catch {
        return false;
    }
}

export async function logout() {
    if (localStorage.getItem(K_DIRTY) === '1' && !(await pushNow())
        && !confirm('Seu último progresso ainda não foi salvo na nuvem. Sair mesmo assim?')) return;
    await signOut(auth);
    writeLocal({});
    clearSync(localStorage);
    sessionStorage.removeItem(K_SESSION);
    location.href = 'index.html';
}
// qualquer elemento com data-logout (o botão "Sair" da barra) sai da conta
document.addEventListener('click', (e) => {
    const el = e.target.closest?.('[data-logout]');
    if (el) { e.preventDefault(); logout(); }
});