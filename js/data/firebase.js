// js/data/firebase.js — UMA instância do Firebase para o jogo todo (banco + login).
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getFirestore } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { getAuth } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';

// A API key web NÃO é um segredo (ela é enviada ao navegador por design), mas deve
// ser restrita por domínio/API no Google Cloud. Ver SECURITY.md.
const firebaseConfig = {
  apiKey: "AIzaSyD0_rQIv_xwfgTXcB4RTTIO08tB7-bNZsU",
  authDomain: "pocket-masters.firebaseapp.com",
  projectId: "pocket-masters",
  storageBucket: "pocket-masters.firebasestorage.app",
  messagingSenderId: "719133220688",
  appId: "1:719133220688:web:ecc705d6aafc13e3add655"
};

export const app = initializeApp(firebaseConfig);

// App Check é opcional e ativado sem tocar no código: basta definir a site key do
// reCAPTCHA v3 antes de carregar o jogo (`window.POCKET_APPCHECK_KEY = '...'`).
// Sem a chave, nada muda — o App Check simplesmente não é inicializado.
const appCheckKey = typeof window !== 'undefined' ? String(window.POCKET_APPCHECK_KEY || '').trim() : '';
if (appCheckKey) {
  try {
    const { initializeAppCheck, ReCaptchaV3Provider } =
      await import('https://www.gstatic.com/firebasejs/10.12.2/firebase-app-check.js');
    initializeAppCheck(app, {
      provider: new ReCaptchaV3Provider(appCheckKey),
      isTokenAutoRefreshEnabled: true
    });
  } catch (e) {
    console.warn('[firebase] App Check não inicializado', e);
  }
}

export const db = getFirestore(app);
export const auth = getAuth(app);
