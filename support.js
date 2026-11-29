import { db, collection, doc, getDoc, updateDoc, writeBatch, query, orderBy, limit, where, serverTimestamp } from "./firebase.js";
import { onSnapshot } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { icon } from "./icons.js";
import { $, $$, esc, ROLE, handlers, toast, head, empty, ava, onLeave, errMsg } from "./ui.js";

let me, threads = [], active = null, chatUnsub = null;
const dt = t => { if (!t) return ""; const d = t.toDate(), n = new Date();
  return d.toDateString() === n.toDateString() ? d.toLocaleTimeString("ru-RU", {hour: "2-digit", minute: "2-digit"}) : d.toLocaleDateString("ru-RU", {day: "2-digit", month: "2-digit"}); };
const full = t => t ? t.toDate().toLocaleString("ru-RU", {day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit"}) : "отправляется…";

function bubbles(list, mine) {
  return list.length ? list.map(m => `<div class="b ${m.from === mine ? "me" : "them"}">${esc(m.text)}<small>${m.from === mine ? "" : esc(m.fromName) + " · "}${full(m.createdAt)}</small></div>`).join("")
    : empty("chat", "Сообщений пока нет");
}
function paint(list, mine) {
  const box = $("#msgs"); if (!box) return;
  const stick = !box.dataset.init || box.scrollHeight - box.scrollTop - box.clientHeight < 90;
  box.innerHTML = bubbles(list, mine);
  if (stick) { box.scrollTop = box.scrollHeight; box.dataset.init = "1"; }
}
function bindComposer(send) {
  const ta = $("#mtext"); ta.focus();
  ta.addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send().catch(x => toast(errMsg(x), "bad")); } });
  ta.addEventListener("input", () => { ta.style.height = "auto"; ta.style.height = Math.min(ta.scrollHeight, 120) + "px"; });
}
const composer = act => `<div class="composer"><textarea id="mtext" rows="1" maxlength="1000" placeholder="Напишите сообщение…"></textarea><button class="btn" data-act="${act}" title="Отправить">${icon("send", 16)}</button></div>`;

// ---------- чат для учителя и родителя ----------
export async function supportView(user) {
  me = user;
  $("#view").innerHTML = `<button class="btn ghost sm" data-act="toSettings" style="margin-bottom:12px">${icon("back", 14)} Настройки</button>` +
    head("Поддержка", "Напишите нам — администратор ответит прямо здесь") +
    `<div class="card flush chat"><div class="msgs" id="msgs"></div>${composer("sendUser")}</div>`;
  bindComposer(handlers.sendUser);
  const unsub = onSnapshot(query(collection(db, "support", me.uid, "messages"), orderBy("createdAt", "asc")), snap => {
    const list = snap.docs.map(d => d.data()); paint(list, "user");
    if (list.length && list[list.length - 1].from === "admin" && window.__supportUnread) updateDoc(doc(db, "support", me.uid), {userUnread: false}).catch(() => {});
  }, e => { const b = $("#msgs"); if (b) b.innerHTML = `<div class="err" style="padding:14px">${esc(errMsg(e))}</div>`; });
  onLeave(unsub);
}
handlers.toSettings = () => { location.hash = "#settings"; };
handlers.sendUser = async () => {
  const t = $("#mtext").value.trim(); if (!t) return;
  $("#mtext").value = ""; $("#mtext").style.height = "auto";
  const b = writeBatch(db);
  b.set(doc(collection(db, "support", me.uid, "messages")), {text: t, from: "user", fromName: me.fullName, createdAt: serverTimestamp()});
  b.set(doc(db, "support", me.uid), {uid: me.uid, name: me.fullName, role: me.role, login: me.login || "", lastText: t.slice(0, 120), lastAt: serverTimestamp(), lastFrom: "user", adminUnread: true, userUnread: false}, {merge: true});
  await b.commit();
};

// ---------- раздел «Поддержка» у администратора ----------
export async function supportAdmin(user) {
  me = user; active = null; chatUnsub = null;
  $("#view").innerHTML = head("Поддержка", "Обращения учителей и родителей") +
    `<div class="chat-wrap" id="cw"><div class="card flush threads" id="thr"></div><div class="card flush chat" id="chat">${empty("chat", "Выберите обращение слева")}</div></div>`;
  const unsub = onSnapshot(query(collection(db, "support"), orderBy("lastAt", "desc"), limit(100)), snap => {
    threads = snap.docs.map(d => ({id: d.id, ...d.data()})); renderThreads();
    const t = threads.find(x => x.id === active);
    if (t && t.adminUnread) updateDoc(doc(db, "support", t.id), {adminUnread: false}).catch(() => {});
  }, e => { $("#thr").innerHTML = `<div class="err" style="padding:14px">${esc(errMsg(e))}</div>`; });
  onLeave(() => { unsub(); chatUnsub?.(); chatUnsub = null; active = null; });
}
function renderThreads() {
  const box = $("#thr"); if (!box) return;
  box.innerHTML = threads.length ? threads.map(t => `<div class="th ${active === t.id ? "on" : ""}" data-act="openThread" data-uid="${t.id}">${ava(t.name)}
    <div class="tx"><b>${esc(t.name)} <span class="chip ${t.role === "parent" ? "ok" : "brand"}">${ROLE[t.role] || ""}</span></b><small>${t.lastFrom === "admin" ? "Вы: " : ""}${esc(t.lastText)}</small></div>
    <div class="tm">${dt(t.lastAt)}${t.adminUnread ? '<br><span class="udot"></span>' : ""}</div></div>`).join("") : empty("chat", "Обращений пока нет");
}
handlers.openThread = ({uid}) => {
  active = uid; chatUnsub?.();
  const t = threads.find(x => x.id === uid); if (!t) return;
  $("#cw").classList.add("has-active"); renderThreads();
  $("#chat").innerHTML = `<div class="chat-head"><button class="btn ghost sm chat-back" data-act="closeThread">${icon("back", 14)}</button>${ava(t.name)}
    <div class="grow"><b>${esc(t.name)}</b><small class="muted">${ROLE[t.role] || ""} · ${esc(t.login)}</small></div></div><div class="msgs" id="msgs"></div>${composer("sendAdmin")}`;
  bindComposer(handlers.sendAdmin);
  chatUnsub = onSnapshot(query(collection(db, "support", uid, "messages"), orderBy("createdAt", "asc")), snap => paint(snap.docs.map(d => d.data()), "admin"),
    e => { const b = $("#msgs"); if (b) b.innerHTML = `<div class="err" style="padding:14px">${esc(errMsg(e))}</div>`; });
  if (t.adminUnread) updateDoc(doc(db, "support", uid), {adminUnread: false}).catch(() => {});
};
handlers.closeThread = () => {
  active = null; chatUnsub?.(); chatUnsub = null;
  $("#cw").classList.remove("has-active"); renderThreads(); $("#chat").innerHTML = empty("chat", "Выберите обращение слева");
};
handlers.sendAdmin = async () => {
  const t = $("#mtext").value.trim(); if (!t || !active) return;
  $("#mtext").value = ""; $("#mtext").style.height = "auto";
  const b = writeBatch(db);
  b.set(doc(collection(db, "support", active, "messages")), {text: t, from: "admin", fromName: me.fullName, createdAt: serverTimestamp()});
  b.update(doc(db, "support", active), {lastText: t.slice(0, 120), lastAt: serverTimestamp(), lastFrom: "admin", userUnread: true, adminUnread: false});
  await b.commit();
};

// ---------- красные значки «есть новое» ----------
function setBadge(sel, n) {
  $$(sel).forEach(el => {
    let b = el.querySelector(".nbadge");
    if (!n) { b?.remove(); return; }
    if (!b) { b = document.createElement("b"); b.className = "nbadge"; el.appendChild(b); }
    b.textContent = n > 9 ? "9+" : n;
  });
}
export function watchSupport(user) {
  if (user.role === "admin") {
    onSnapshot(query(collection(db, "support"), where("adminUnread", "==", true)), s => setBadge('#nav a[data-tab="support"]', s.size), () => {});
  } else {
    onSnapshot(doc(db, "support", user.uid), s => {
      const n = s.exists() && s.data().userUnread ? 1 : 0; window.__supportUnread = n;
      setBadge('.user a.icon-btn', n);
      const l = $("#supNote"); if (l) l.hidden = !n;
    }, () => {});
  }
}
