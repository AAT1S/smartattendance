import { auth, db, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut, onAuthStateChanged, sendPasswordResetEmail, doc, getDoc, writeBatch, serverTimestamp } from "./firebase.js";
import { $, $$, toEmail, checkLogin, errMsg, HOME } from "./ui.js";

let busy = false;
async function parentCred(l, pw) { // если логин остался в Firebase после удаления профиля — используем его заново
  try { return await createUserWithEmailAndPassword(auth, toEmail(l), pw); }
  catch (x) {
    if (x.code !== "auth/email-already-in-use") throw x;
    let cred; try { cred = await signInWithEmailAndPassword(auth, toEmail(l), pw); } catch { throw x; }
    if ((await getDoc(doc(db, "users", cred.user.uid))).exists()) { await signOut(auth); throw x; }
    return cred;
  }
}
const msg = (t, ok = false) => { const e = $("#msg"); e.textContent = t; e.className = ok ? "ok-msg" : "err-msg"; };
const flash = (() => { try { const m = sessionStorage.getItem("sa-msg"); sessionStorage.removeItem("sa-msg"); return m; } catch { return null; } })();
if (flash) msg(flash);
function pane(p) {
  $$(".pane").forEach(x => x.hidden = x.id !== "p-" + p);
  $$(".tabs button").forEach(b => b.classList.toggle("on", b.dataset.pane === p));
  msg("");
}
$$("[data-pane]").forEach(b => b.onclick = () => pane(b.dataset.pane));
$("#setupLink").onclick = e => { e.preventDefault(); pane("setup"); };
getDoc(doc(db, "meta", "setup")).then(s => { if (!s.exists()) $("#setupLink").hidden = false; }).catch(() => {});

$("#p-in").onsubmit = async e => {
  e.preventDefault();
  try { checkLogin($("#lu").value); await signInWithEmailAndPassword(auth, toEmail($("#lu").value), $("#lp").value); } catch (x) { msg(errMsg(x)); }
};
$("#forgot").onclick = async e => {
  e.preventDefault();
  const l = $("#lu").value.trim();
  if (!l.includes("@")) return msg("Введите свой email в поле логина. Если вы входите по логину без email — обратитесь к администратору.");
  try { await sendPasswordResetEmail(auth, l); msg("Письмо для сброса пароля отправлено.", true); } catch (x) { msg(errMsg(x)); }
};
$("#p-reg").onsubmit = async e => {
  e.preventDefault();
  const code = $("#rc").value.toUpperCase().replace(/[^A-Z0-9]/g, ""), name = $("#rf").value.trim(), l = $("#ru").value, pw = $("#rp").value;
  try {
    if (!code || !name) throw new Error("Заполните все поля");
    checkLogin(l);
    if (pw.length < 8) throw new Error("Пароль минимум 8 символов");
    busy = true;
    const cred = await parentCred(l, pw);
    try {
      const c = await getDoc(doc(db, "codes", code));
      if (!c.exists()) throw new Error("Код не найден или уже использован");
      const b = writeBatch(db);
      b.set(doc(db, "users", cred.user.uid), {role: "parent", fullName: name, login: l.trim().toLowerCase(), studentIds: [c.data().studentId], usedCode: code, lastSeen: 0});
      b.delete(doc(db, "codes", code));
      await b.commit();
    } catch (x) { await cred.user.delete().catch(() => {}); throw x; }
    location.replace("parent.html");
  } catch (x) { busy = false; msg(errMsg(x)); }
};
$("#p-setup").onsubmit = async e => {
  e.preventDefault();
  const name = $("#sf").value.trim(), l = $("#su").value, pw = $("#sp").value;
  try {
    if (!name) throw new Error("Введите ФИО");
    checkLogin(l);
    if (pw.length < 8) throw new Error("Пароль минимум 8 символов");
    busy = true;
    const cred = await createUserWithEmailAndPassword(auth, toEmail(l), pw);
    try {
      const b = writeBatch(db);
      b.set(doc(db, "meta", "setup"), {by: cred.user.uid, at: serverTimestamp()});
      b.set(doc(db, "users", cred.user.uid), {role: "admin", fullName: name, login: l.trim().toLowerCase()});
      await b.commit();
    } catch (x) { await cred.user.delete().catch(() => {}); throw new Error("Не удалось создать администратора. Возможно, он уже создан, или не опубликованы правила Firestore."); }
    location.replace("admin.html");
  } catch (x) { busy = false; msg(errMsg(x)); }
};
onAuthStateChanged(auth, async u => {
  if (busy || !u) return;
  const s = await getDoc(doc(db, "users", u.uid));
  if (!s.exists()) { await signOut(auth); return msg("Профиль не найден. Обратитесь к администратору."); }
  if (s.data().active === false) { await signOut(auth); return msg("Аккаунт деактивирован. Обратитесь к администратору."); }
  location.replace(HOME[s.data().role]);
});
