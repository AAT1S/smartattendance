import { initializeApp, deleteApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut, onAuthStateChanged, sendPasswordResetEmail, updatePassword }
  from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore, doc, getDoc, getDocs, setDoc, addDoc, updateDoc, deleteDoc, collection, query, where, orderBy, limit, writeBatch, serverTimestamp, arrayUnion }
  from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

// ============ ВСТАВЬТЕ СЮДА НАСТРОЙКИ ВАШЕГО FIREBASE-ПРОЕКТА ============
export const firebaseConfig = {
  apiKey: "ВАШ_API_KEY",
  authDomain: "ВАШ_ПРОЕКТ.firebaseapp.com",
  projectId: "ВАШ_ПРОЕКТ",
  appId: "ВАШ_APP_ID"
};
// ==========================================================================

if (firebaseConfig.apiKey.startsWith("ВАШ")) {
  document.body.innerHTML = '<div class="auth"><div class="auth-card"><h3>Сначала вставьте настройки Firebase</h3><p class="muted">Откройте файл js/firebase.js и замените значения в блоке firebaseConfig на свои.</p></div></div>';
  throw new Error("Firebase config is empty");
}
export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export { initializeApp, deleteApp, getAuth, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut, onAuthStateChanged, sendPasswordResetEmail, updatePassword,
  doc, getDoc, getDocs, setDoc, addDoc, updateDoc, deleteDoc, collection, query, where, orderBy, limit, writeBatch, serverTimestamp, arrayUnion };
