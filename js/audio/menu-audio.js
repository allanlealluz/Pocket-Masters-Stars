// js/audio/menu-audio.js — trilha de fundo das telas de menu.
// A tela inicial usa "Pixel Art Game Soundtrack Chiptune"; coleção, treinador e
// os demais menus usam "8bit Warriors". Controles de áudio são injetados pelo audio.js.
import { initAudio } from './audio.js';

const path = typeof location !== 'undefined' ? location.pathname : '';
const isHome = /(?:^|\/)index\.html$/i.test(path) || /\/$/.test(path);
const attr = typeof document !== 'undefined'
    ? (document.documentElement?.dataset?.music || document.body?.dataset?.music || '')
    : '';
const track = attr || (isHome ? 'menu-pixel-art' : 'menu-8bit-warriors');

initAudio({ track });

export const menuTrack = track;
export default track;
