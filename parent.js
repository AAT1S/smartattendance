import { db, collection, doc, getDoc, getDocs, addDoc, updateDoc, writeBatch, query, orderBy, limit, serverTimestamp, arrayUnion } from "./firebase.js";
import { icon } from "./icons.js";
import { settingsView } from "./settings.js";
import { calendarView } from "./calendar.js";
import { supportView, watchSupport } from "./support.js";
import { $, esc, fmt, gradeChip, docs, handlers, toast, askText, chip, ava, head, empty, stat, mountApp, guard } from "./ui.js";

const me = await guard(["parent"]);
const kids = {};
async function kid(sid) { if (!(sid in kids)) kids[sid] = (await getDoc(doc(db, "students", sid))).data(); return kids[sid]; }
const NI = {A: "xcircle", L: "clock", R: "note", G: "star", M: "mail"}, NT = {A: "bad", L: "warn", R: "info", G: "ok", M: "brand"};
const tm = n => n.createdAt?.toMillis() || 9e15;

async function notes() {
  const items = [];
  for (const sid of me.studentIds) {
    if (!(await kid(sid))) continue;
    const [ev, ms] = await Promise.all([getDocs(query(collection(db, "students", sid, "events"), orderBy("createdAt", "desc"), limit(30))),
      getDocs(query(collection(db, "students", sid, "messages"), orderBy("createdAt", "desc"), limit(30)))]);
    ev.docs.forEach(d => items.push({...d.data(), sid}));
    ms.docs.forEach(d => { const m = d.data(); if (!m.toUid || m.toUid === me.uid) items.push({kind: "M", text: m.text, from: m.fromName, createdAt: m.createdAt, sid}); });
  }
  items.sort((a, b) => tm(b) - tm(a));
  const seen = me.lastSeen || 0, unread = items.filter(n => tm(n) > seen).length;
  $("#view").innerHTML = head("Уведомления", unread ? `Новых: ${unread}` : "Сообщения школы, оценки и замечания") + (items.length ? items.map(n => `
    <div class="note ${tm(n) > seen ? "new" : ""}"><div class="nic t-${NT[n.kind] || "info"}">${icon(NI[n.kind] || "bell", 18)}</div><div class="grow">
    ${n.kind === "M" ? `<b>Сообщение от школы</b> <span class="muted">· ${esc(n.from)} · ${esc(kids[n.sid].fullName)}</span><div>${esc(n.text)}</div>` : `<div>${esc(n.text)}</div>`}
    <small class="muted">${n.createdAt ? n.createdAt.toDate().toLocaleString("ru-RU") : ""}</small>
    ${n.kind === "A" ? `<div><button class="btn soft sm" data-act="reason" data-sid="${n.sid}" data-date="${n.date}">Сообщить причину отсутствия</button></div>` : ""}</div></div>`).join("")
    : empty("bell", "Уведомлений пока нет — значит, всё хорошо"));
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
  let html = head("Посещаемость и оценки", "История по урокам") + `<div class="card"><h3>Добавить ещё одного ребёнка</h3><div class="form"><input id="ac" placeholder="Код от школы"><button class="btn" data-act="addChild">Добавить</button></div></div>`;
  for (const sid of me.studentIds) {
    const k = await kid(sid); if (!k) continue;
    const rows = docs(await getDocs(query(collection(db, "students", sid, "attendance"), orderBy("date", "desc"), limit(100))));
    const c = {P: 0, L: 0, A: 0, E: 0}; rows.forEach(r => { if (r.status in c) c[r.status]++; });
    const nums = rows.map(r => parseFloat(String(r.grade).replace(",", "."))).filter(n => n >= 1 && n <= 10);
    const avg = nums.length ? (nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(1) : "—";
    html += `<div class="kid">${ava(k.fullName)}<div><b>${esc(k.fullName)}</b><div class="muted">${esc(k.className)} класс</div></div></div>
    <div class="stats">${stat("check", c.P, "присутствовал", "ok")}${stat("clock", c.L, "опоздал", "warn")}${stat("xcircle", c.A, "пропустил", "bad")}${stat("star", avg, "средний балл", "brand")}</div>
    <div class="card flush scroll">${rows.length ? `<table class="tbl"><thead><tr><th>Дата</th><th>Предмет</th><th>Статус</th><th>Оценка</th><th>Замечание</th></tr></thead><tbody>
    ${rows.map(r => `<tr><td>${fmt(r.date)}<span class="sub">${esc(r.start)}</span></td><td><b>${esc(r.subject)}</b>${r.topic ? `<span class="sub">Тема: ${esc(r.topic)}</span>` : ""}${r.homework ? `<span class="sub">ДЗ: ${esc(r.homework)}</span>` : ""}</td>
    <td>${r.status ? chip(r.status) : '<span class="muted">—</span>'}</td><td>${gradeChip(r.grade)}</td><td>${esc(r.remark)}</td></tr>`).join("")}</tbody></table>` : empty("clipboard", "Записей пока нет")}</div>`;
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

mountApp({me, sub: "Кабинет родителя", tabs: [{id: "notes", icon: "bell", label: "Уведомления"}, {id: "child", icon: "child", label: "Посещаемость и оценки", short: "Оценки"}, {id: "calendar", icon: "cal", label: "Календарь"}], views: {notes, child, calendar: () => calendarView(me), support: () => supportView(me), settings: () => settingsView(me)}});
watchSupport(me);
