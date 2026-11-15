// js/firebase.js — UMA instância do Firebase para o jogo todo (banco + login + storage).
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getFirestore } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { getAuth } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { getStorage } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-storage.js';

const firebaseConfig = {
  apiKey: "AIzaSyD0_rQIv_xwfgTXcB4RTTIO08tB7-bNZsU",
  authDomain: "pocket-masters.firebaseapp.com",
  projectId: "pocket-masters",
  storageBucket: "pocket-masters.firebasestorage.app",
  messagingSenderId: "719133220688",
  appId: "1:719133220688:web:ecc705d6aafc13e3add655"
};

export const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);
export const storage = getStorage(app);