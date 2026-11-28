import { db, collection, doc, getDoc, getDocs, addDoc, updateDoc, writeBatch, query, orderBy, limit, serverTimestamp, arrayUnion } from "./firebase.js";
import { $, esc, ST, fmt, docs, handlers, toast, askText, chip, ava, head, empty, stat, mountApp, guard } from "./ui.js";

const me = await guard(["parent"]);
const kids = {};
async function kid(sid) { return kids[sid] ??= (await getDoc(doc(db, "students", sid))).data(); }

async function notes() {
  const items = [];
  for (const sid of me.studentIds) {
    if (!(await kid(sid))) continue;
    const ev = await getDocs(query(collection(db, "students", sid, "events"), orderBy("createdAt", "desc"), limit(30)));
    ev.docs.forEach(d => items.push({...d.data(), sid}));
  }
  const ms = n => n.createdAt?.toMillis() || 9e15;
  items.sort((a, b) => ms(b) - ms(a));
  const seen = me.lastSeen || 0, unread = items.filter(n => ms(n) > seen).length;
  $("#view").innerHTML = head("Уведомления", unread ? `Новых: ${unread}` : "Сообщения школы о посещаемости") + (items.length ? items.map(n => `
    <div class="note ${ms(n) > seen ? "new" : ""}"><div class="ic">${n.kind === "A" ? "🔴" : "🟡"}</div><div class="grow"><div>${esc(n.text)}</div>
    <small class="muted">${n.createdAt ? n.createdAt.toDate().toLocaleString("ru-RU") : ""}</small>
    ${n.kind === "A" ? `<div><button class="btn soft sm" data-act="reason" data-sid="${n.sid}" data-date="${n.date}">Сообщить причину отсутствия</button></div>` : ""}</div></div>`).join("")
    : empty("🔔", "Уведомлений пока нет — значит, всё хорошо"));
  if (unread) { me.lastSeen = Date.now(); updateDoc(doc(db, "users", me.uid), {lastSeen: me.lastSeen}).catch(() => {}); }
}
handlers.reason = async ({sid, date}) => {
  const text = await askText("Причина отсутствия", {placeholder: "Например: ребёнок заболел", multiline: true, ok: "Отправить"});
  if (!text || !text.trim()) return;
  const k = kids[sid];
  await addDoc(collection(db, "reasons"), {studentId: sid, studentName: k.fullName, className: k.className, classId: k.classId, date, text: text.trim().slice(0, 500),
    parentUid: me.uid, parentName: me.fullName, createdAt: serverTimestamp()});
  toast("Сообщение отправлено в школу");
};

async function child() {
  let html = head("Посещаемость ребёнка", "История отметок по урокам") + `<div class="card"><h3>Добавить ещё одного ребёнка</h3><div class="form"><input id="ac" placeholder="Код от школы"><button class="btn" data-act="addChild">Добавить</button></div></div>`;
  for (const sid of me.studentIds) {
    const k = await kid(sid);
    if (!k) continue;
    const rows = docs(await getDocs(query(collection(db, "students", sid, "attendance"), orderBy("date", "desc"), limit(100))));
    const c = {P: 0, L: 0, A: 0, E: 0}; rows.forEach(r => c[r.status]++);
    html += `<div class="kid">${ava(k.fullName)}<div><b>${esc(k.fullName)}</b><div class="muted">${esc(k.className)} класс</div></div></div>
    <div class="stats">${stat("✅", c.P, "присутствовал", "ok")}${stat("⏱️", c.L, "опоздал", "warn")}${stat("❌", c.A, "пропустил", "bad")}${stat("📄", c.E, "уважительные", "info")}</div>
    <div class="card flush scroll">${rows.length ? `<table class="tbl"><thead><tr><th>Дата</th><th>Время</th><th>Предмет</th><th>Статус</th></tr></thead><tbody>
    ${rows.map(r => `<tr><td>${fmt(r.date)}</td><td class="muted">${r.start}</td><td><b>${esc(r.subject)}</b></td><td>${chip(r.status)}</td></tr>`).join("")}</tbody></table>` : empty("📋", "Отметок пока нет")}</div>`;
  }
  $("#view").innerHTML = html;
}
handlers.addChild = async () => {
  const code = $("#ac").value.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!code) return;
  const c = await getDoc(doc(db, "codes", code));
  if (!c.exists()) throw new Error("Код не найден или уже использован");
  const sid = c.data().studentId;
  if (me.studentIds.includes(sid)) throw new Error("Этот ребёнок уже добавлен");
  const b = writeBatch(db);
  b.update(doc(db, "users", me.uid), {studentIds: arrayUnion(sid), usedCode: code});
  b.delete(doc(db, "codes", code));
  await b.commit();
  me.studentIds.push(sid); toast("Ребёнок добавлен"); child();
};

mountApp({me, sub: "Кабинет родителя", tabs: [{id: "notes", icon: "🔔", label: "Уведомления"}, {id: "child", icon: "🧒", label: "Посещаемость"}], views: {notes, child}});
