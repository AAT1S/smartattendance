import { initializeApp, deleteApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut, onAuthStateChanged, sendPasswordResetEmail, updatePassword }
  from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore, doc, getDoc, getDocs, setDoc, addDoc, updateDoc, deleteDoc, collection, query, where, orderBy, limit, writeBatch, serverTimestamp, arrayUnion }
  from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

// ============ ВСТАВЬТЕ СЮДА НАСТРОЙКИ ВАШЕГО FIREBASE-ПРОЕКТА ============
export const firebaseConfig = {
  apiKey: "AIzaSyAEn0thxhI63X66-ZdUzAuBmxAHe8UdG4U",
  authDomain: "smartattandence-39f51.firebaseapp.com",
  projectId: "smartattandence-39f51",
  appId: "1:169392706795:web:932daaef610a9891b95aae"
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
