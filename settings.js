import { auth, db, doc, updateDoc, deleteDoc, signOut, sendPasswordResetEmail, updatePassword, collection, query, where, getDocs, writeBatch } from "./firebase.js";
import { EmailAuthProvider, reauthenticateWithCredential } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { icon } from "./icons.js";
import { $, $$, esc, ROLE, handlers, toast, askText, confirmBox, head, ava, applyTheme, getTheme } from "./ui.js";

let me;
async function reauth(pw) { const u = auth.currentUser; await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, pw)); }

export async function settingsView(user) {
  me = user;
  const th = getTheme(), isMail = (me.login || "").includes("@");
  const tile = (m, ic, label, pv) => `<button class="opt ${th === m ? "on" : ""}" data-act="theme" data-m="${m}"><span class="pv ${pv}"></span><span class="olab">${icon(ic, 16)}${label}</span></button>`;
  $("#view").innerHTML = head("Настройки", "Профиль, внешний вид и безопасность") + `
  <div class="set">
  <div class="card"><h3>${icon("user", 16)}Профиль</h3>
    <div class="prof">${ava(me.fullName)}<div class="grow"><b style="font-size:16px">${esc(me.fullName)}</b><small class="muted">${ROLE[me.role]} · ${esc(me.login)}</small></div></div>
    <div class="form" style="margin-top:12px"><input id="sname" value="${esc(me.fullName)}" maxlength="80" placeholder="ФИО"><button class="btn" data-act="saveName">Сохранить имя</button></div></div>

  <div class="card"><h3>${icon("sun", 16)}Внешний вид</h3>
    <div class="opts">${tile("light", "sun", "Светлая", "pv-light")}${tile("dark", "moon", "Тёмная", "pv-dark")}${tile("auto", "monitor", "Как в системе", "pv-auto")}</div>
    <p class="muted hint">Тема запоминается на этом устройстве. «Как в системе» следует за настройкой телефона или компьютера.</p></div>

  <div class="card"><h3>${icon("lock", 16)}Безопасность</h3>
    <div class="field"><label>Текущий пароль</label><input id="pw0" type="password" autocomplete="current-password"></div>
    <div class="field"><label>Новый пароль (минимум 8 символов)</label><input id="pw1" type="password" autocomplete="new-password"></div>
    <div class="field"><label>Повторите новый пароль</label><input id="pw2" type="password" autocomplete="new-password"></div>
    <div class="row"><button class="btn" data-act="changePw">Сменить пароль</button>${isMail ? `<button class="btn ghost" data-act="resetSelf">Письмо для сброса на email</button>` : ""}</div></div>

  ${me.role !== "admin" ? `<div class="card"><h3>${icon("headset", 16)}Поддержка</h3>
    <div class="rowset" style="border:0"><div><b>Нужна помощь?</b><small class="muted" style="display:block">Напишите администратору — ответ придёт в этот же чат</small>
    <span id="supNote" class="chip bad" style="margin-top:6px" ${window.__supportUnread ? "" : "hidden"}>Есть новый ответ</span></div>
    <button class="btn" data-act="openSupport">Написать в поддержку</button></div></div>` : ""}

  <div class="card"><h3>${icon("logout", 16)}Сеанс</h3>
    <div class="rowset"><div><b>Выйти из аккаунта</b><small class="muted" style="display:block">Потребуется снова ввести логин и пароль</small></div><button class="btn soft" data-act="logout">Выйти</button></div></div>

  <div class="card danger-card"><h3>${icon("alert", 16)}Опасная зона</h3>
    ${me.role === "admin" ? `<p class="muted">Администратор не может деактивировать себя. Чтобы передать права, создайте другого администратора в разделе «Пользователи».</p>` : `
    <div class="rowset"><div><b>Деактивировать аккаунт</b><small class="muted" style="display:block">Вход будет закрыт, данные сохранятся. Вернуть доступ может администратор.</small></div><button class="btn dangerous" data-act="deactivate">Деактивировать</button></div>`}
    ${me.role === "parent" ? `<div class="rowset" style="border:0"><div><b>Удалить аккаунт навсегда</b><small class="muted" style="display:block">Профиль и логин будут удалены без возможности восстановления.</small></div><button class="btn dangerous" data-act="deleteSelf">Удалить</button></div>` : ""}</div>

  <p class="muted" style="text-align:center;font-size:12.5px">SmartAttendance · версия 1.0</p>
  </div>`;
}

handlers.openSupport = () => { location.hash = "#support"; };
handlers.theme = ({m}) => { applyTheme(m); $$(".opt").forEach(o => o.classList.toggle("on", o.dataset.m === m)); toast("Тема изменена"); };

handlers.saveName = async () => {
  const n = $("#sname").value.trim();
  if (n.length < 2) throw new Error("Введите ФИО");
  await updateDoc(doc(db, "users", me.uid), {fullName: n});
  if (me.role === "teacher") { // имя учителя хранится в расписании
    const sc = await getDocs(query(collection(db, "schedule"), where("teacherId", "==", me.uid))), b = writeBatch(db);
    sc.docs.forEach(d => b.update(d.ref, {teacherName: n})); await b.commit();
  }
  toast("Имя сохранено"); setTimeout(() => location.reload(), 600);
};

handlers.changePw = async () => {
  const cur = $("#pw0").value, p1 = $("#pw1").value, p2 = $("#pw2").value;
  if (!cur || !p1) throw new Error("Заполните все поля");
  if (p1.length < 8) throw new Error("Новый пароль — минимум 8 символов");
  if (p1 !== p2) throw new Error("Пароли не совпадают");
  try { await reauth(cur); } catch { throw new Error("Текущий пароль указан неверно"); }
  await updatePassword(auth.currentUser, p1);
  ["#pw0", "#pw1", "#pw2"].forEach(s => $(s).value = "");
  toast("Пароль изменён");
};
handlers.resetSelf = async () => { await sendPasswordResetEmail(auth, auth.currentUser.email); toast("Письмо отправлено на " + auth.currentUser.email); };

async function askPassword(title, ok) {
  const pw = await askText(title, {type: "password", placeholder: "Ваш пароль", ok});
  if (!pw) return false;
  try { await reauth(pw); } catch { throw new Error("Неверный пароль"); }
  return true;
}
handlers.deactivate = async () => {
  if (!(await confirmBox("Деактивировать аккаунт? Вы не сможете войти, пока администратор его не активирует."))) return;
  if (!(await askPassword("Введите пароль для подтверждения", "Деактивировать"))) return;
  await updateDoc(doc(db, "users", me.uid), {active: false});
  try { sessionStorage.setItem("sa-msg", "Аккаунт деактивирован. Чтобы вернуть доступ, обратитесь к администратору."); } catch {}
  await signOut(auth); location.replace("index.html");
};
handlers.deleteSelf = async () => {
  if (!(await confirmBox("Удалить аккаунт навсегда? Это нельзя отменить."))) return;
  if (!(await askPassword("Введите пароль для подтверждения", "Удалить навсегда"))) return;
  await deleteDoc(doc(db, "users", me.uid));
  await auth.currentUser.delete();
  try { sessionStorage.setItem("sa-msg", "Аккаунт удалён."); } catch {}
  location.replace("index.html");
};
