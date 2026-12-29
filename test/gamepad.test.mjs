// node test/gamepad.test.mjs — suporte a controle (Gamepad API): mapeamento, mapeamento salvo,
// leitura dos botões/analógico e portas usadas pela batalha/menus/controles.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
    GAMEPAD_ACTIONS, DEFAULT_GAMEPAD_BINDINGS, gamepadButtonLabel, gamepadButtonDown,
    newGamepadActions, gamepadDirection, getGamepadConfig, setGamepadEnabled,
    setGamepadBinding, resetGamepadConfig, collidingGamepad, actionForGamepadButton,
    connectedGamepads
} from '../js/core/gamepad.js';
import { triggerBattleAction } from '../js/ui/ui-keyboard.js';

const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok -', name); };

const store = new Map();
globalThis.localStorage = {
    getItem: (k) => store.has(k) ? store.get(k) : null,
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear()
};

const pad = (pressed = [], values = {}, axes = [0, 0]) => ({
    id: 'Test Pad', index: 0, connected: true, mapping: 'standard',
    buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i), value: values[i] ?? (pressed.includes(i) ? 1 : 0) })),
    axes
});

t('mapeamento padrão: A/B/X/Y nas skills+artefato e LB/RB trocam de aliado', () => {
    assert.equal(DEFAULT_GAMEPAD_BINDINGS.skill1, 0);
    assert.equal(DEFAULT_GAMEPAD_BINDINGS.skill2, 1);
    assert.equal(DEFAULT_GAMEPAD_BINDINGS.skill3, 2);
    assert.equal(DEFAULT_GAMEPAD_BINDINGS.aux, 3);
    assert.equal(DEFAULT_GAMEPAD_BINDINGS.prevChar, 4);
    assert.equal(DEFAULT_GAMEPAD_BINDINGS.nextChar, 5);
    assert.equal(GAMEPAD_ACTIONS.length, 6);
    assert.equal(actionForGamepadButton(DEFAULT_GAMEPAD_BINDINGS, 0), 'skill1');
    assert.equal(actionForGamepadButton(DEFAULT_GAMEPAD_BINDINGS, 3), 'aux');
    assert.equal(actionForGamepadButton(DEFAULT_GAMEPAD_BINDINGS, 5), 'nextChar');
    assert.equal(actionForGamepadButton(DEFAULT_GAMEPAD_BINDINGS, 9), null);
    assert.equal(gamepadButtonLabel(0), 'A / ✕');
    assert.equal(gamepadButtonLabel(4), 'LB / L1');
    assert.equal(gamepadButtonLabel(2, { standard: false }), 'Botão 2');
});

t('configuração salva no localStorage: ativar/desativar, remapear, colisão e reset', () => {
    resetGamepadConfig();
    assert.deepEqual(getGamepadConfig(), { enabled: true, bindings: { ...DEFAULT_GAMEPAD_BINDINGS } });

    setGamepadBinding('skill1', 7);
    assert.equal(getGamepadConfig().bindings.skill1, 7);
    assert.equal(actionForGamepadButton(getGamepadConfig().bindings, 7), 'skill1');
    // valor inválido é ignorado e ação desconhecida não cria entrada
    setGamepadBinding('skill1', 999);
    setGamepadBinding('skill1', -1);
    setGamepadBinding('skill1', 1.5);
    setGamepadBinding('naoExiste', 9);
    assert.equal(getGamepadConfig().bindings.skill1, 7);
    assert.equal(getGamepadConfig().bindings.naoExiste, undefined);

    setGamepadBinding('skill2', 7);
    assert.deepEqual(collidingGamepad(getGamepadConfig().bindings), ['skill1', 'skill2']);

    setGamepadEnabled(false);
    assert.equal(getGamepadConfig().enabled, false);
    setGamepadEnabled(true);
    assert.equal(getGamepadConfig().enabled, true);

    resetGamepadConfig();
    assert.deepEqual(getGamepadConfig(), { enabled: true, bindings: { ...DEFAULT_GAMEPAD_BINDINGS } });
    store.set('pocketGamepad', '{quebrado');
    assert.deepEqual(getGamepadConfig(), { enabled: true, bindings: { ...DEFAULT_GAMEPAD_BINDINGS } });
    resetGamepadConfig();
});

t('leitura por borda: aperta uma vez, não repete enquanto segura, volta ao soltar', () => {
    const bindings = DEFAULT_GAMEPAD_BINDINGS;
    let r = newGamepadActions(pad([0, 3]), new Set(), bindings);
    assert.deepEqual(r.actions, ['skill1', 'aux']);
    assert.deepEqual([...r.down].sort(), [0, 3]);

    // segurando os mesmos botões não dispara de novo
    r = newGamepadActions(pad([0, 3]), r.down, bindings);
    assert.deepEqual(r.actions, []);
    assert.deepEqual([...r.down].sort(), [0, 3]);

    // soltou: down esvazia; apertar de novo dispara
    r = newGamepadActions(pad([]), r.down, bindings);
    assert.deepEqual(r.actions, []);
    assert.equal(r.down.size, 0);
    r = newGamepadActions(pad([5]), r.down, bindings);
    assert.deepEqual(r.actions, ['nextChar']);
});

t('gatilhos analógicos contam como apertados acima do limiar', () => {
    const p = pad([], { 6: 0.2, 7: 0.85, 0: 0.6 });
    assert.equal(gamepadButtonDown(p, 6), false);
    assert.equal(gamepadButtonDown(p, 7), true);
    assert.equal(gamepadButtonDown(p, 0), true);
    const r = newGamepadActions(p, new Set(), { ...DEFAULT_GAMEPAD_BINDINGS, aux: 7 }, { threshold: 0.5 });
    assert.deepEqual(r.actions, ['skill1', 'aux']);
});

t('direcional: D-pad tem prioridade e analógico esquerdo respeita a zona morta', () => {
    assert.equal(gamepadDirection(pad([12])), 'up');
    assert.equal(gamepadDirection(pad([13])), 'down');
    assert.equal(gamepadDirection(pad([14])), 'left');
    assert.equal(gamepadDirection(pad([15])), 'right');
    assert.equal(gamepadDirection(pad([], {}, [0.9, 0])), 'right');
    assert.equal(gamepadDirection(pad([], {}, [-0.8, 0.1])), 'left');
    assert.equal(gamepadDirection(pad([], {}, [0, 0.75])), 'down');
    assert.equal(gamepadDirection(pad([], {}, [0.1, -0.8])), 'up');
    assert.equal(gamepadDirection(pad([], {}, [0.3, -0.3])), null);     // dentro da zona morta
    assert.equal(gamepadDirection(pad([], {}, [0.1, -0.3]), { deadzone: 0.2 }), 'up');
    assert.equal(gamepadDirection(pad([], {}, [0.9, 0]), { includeAxes: false }), null);
});

t('connectedGamepads lê navigator.getGamepads e ignora nulos/desconectados', () => {
    const oldNav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    const p1 = pad([]), p2 = { ...pad([]), index: 1, connected: false };
    Object.defineProperty(globalThis, 'navigator', {
        configurable: true,
        value: { getGamepads: () => [p1, null, p2] }
    });
    try {
        const list = connectedGamepads();
        assert.equal(list.length, 1);
        assert.equal(list[0], p1);
    } finally {
        if (oldNav) Object.defineProperty(globalThis, 'navigator', oldNav);
        else delete globalThis.navigator;
    }
    // sem Gamepad API (Node) não explode
    assert.deepEqual(connectedGamepads(), []);
});

t('triggerBattleAction aciona os botões do HUD e troca de aliado pulando mortos', () => {
    const calls = [];
    const mkEl = (classes = []) => {
        const set = new Set(classes);
        return {
            classList: { add: (c) => set.add(c), remove: (c) => set.delete(c), contains: (c) => set.has(c) },
            dispatchEvent: (ev) => { calls.push(ev.type); return true; }
        };
    };
    const skills = [mkEl(), mkEl(), mkEl()];
    const team = [mkEl(['team-icon', 'active']), mkEl(['team-icon']), mkEl(['team-icon', 'dead'])];
    const aux = mkEl();
    const oldDoc = globalThis.document;
    globalThis.document = {
        getElementById: () => null,
        querySelectorAll: (sel) => sel.includes('.skill') ? skills : sel.includes('.team-icon') ? team : [],
        querySelector: (sel) => sel.includes('.aux') ? aux : null
    };
    try {
        assert.equal(triggerBattleAction('skill2'), true);
        assert.equal(triggerBattleAction('aux'), true);
        assert.equal(triggerBattleAction('char2'), true);
        assert.equal(triggerBattleAction('char3'), false);      // morto não entra
        assert.equal(triggerBattleAction('prevChar'), true);    // do ativo (0) vai para o único outro vivo (1)
        assert.equal(triggerBattleAction('nextChar'), true);
        assert.equal(calls.length, 5);
        assert.ok(calls.every(c => c === 'pointerdown'));
    } finally {
        if (oldDoc === undefined) delete globalThis.document;
        else globalThis.document = oldDoc;
    }
});

t('ui-gamepad usa a Gamepad API, ouve conexão/desconexão e chama a porta da batalha', () => {
    const ui = read('js/ui/ui-gamepad.js');
    assert.match(ui, /core\/gamepad\.js/);
    assert.match(ui, /triggerBattleAction/);
    assert.match(ui, /gamepadconnected/);
    assert.match(ui, /gamepaddisconnected/);
    assert.match(ui, /newGamepadActions/);
    assert.match(ui, /gamepadDirection/);
    assert.match(ui, /setInterval\(tick/);
    assert.match(ui, /activeOverlay/);
    assert.match(ui, /moveFocusSpatial/);
    // teclado continua usando o mesmo pointerdown (teste pc-mobile-input)
    const kb = read('js/ui/ui-keyboard.js');
    assert.match(kb, /new Event\('pointerdown'/);
    assert.match(kb, /export function triggerBattleAction/);
    assert.match(kb, /prevChar/);
    assert.match(kb, /nextChar/);
});

t('todas as páginas carregam o módulo de controle; controles tem seção de gamepad', () => {
    const files = ['index.html', ...fs.readdirSync(new URL('../pages', import.meta.url)).filter(f => f.endsWith('.html')).map(f => `pages/${f}`)];
    for (const f of files) assert.match(read(f), /js\/ui\/ui-gamepad\.js/, `${f} deveria carregar ui-gamepad.js`);
    const html = read('pages/controles.html');
    assert.match(html, /id="gp-table"/);
    assert.match(html, /id="gp-status"/);
    assert.match(html, /id="gp-toggle"/);
    assert.match(html, /__POCKET_GAMEPAD_DISABLE__/);
    const js = read('js/pages/controles.js');
    assert.match(js, /setGamepadBinding/);
    assert.match(js, /setGamepadEnabled/);
    assert.match(js, /resetGamepadConfig/);
    assert.match(js, /gamepadconnected/);
    const luta = read('pages/luta.html');
    assert.match(luta, /js\/ui\/ui-gamepad\.js/);
});

console.log(`gamepad: ${n} testes ok`);
