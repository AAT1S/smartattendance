import { icon } from "./icons.js";
import { db, collection, query, where, orderBy, limit, getDocs, getDoc, doc, addDoc, deleteDoc, writeBatch, serverTimestamp } from "./firebase.js";
import { $, $$, askText, esc, ST, ST_RU, DAYS, todayStr, dow, fmt, byName, docs, handlers, toast, gradeTone, chip, ava, head, empty, confirmBox } from "./ui.js";

let me, lessonsCache = {}, curLesson, curDate, curStudents = [], pending = {};
let old = {marks: {}, grades: {}, remarks: {}, topic: "", homework: ""}, draft = {grades: {}, remarks: {}, topic: "", homework: ""};
export function primeLessons(user, list) { me = user; curDate = todayStr(); list.forEach(x => lessonsCache[x.id] = x); }
const SEG = {P:"Был", L:"Опоздал", A:"Нет", E:"Уваж."};
const eff = sid => pending[sid] ?? old.marks[sid];

// ---------- уроки на сегодня ----------
export async function todayView(user) {
  me = user; curDate = todayStr();
  const col = collection(db, "schedule");
  const sq = me.role === "admin" ? query(col, where("weekday", "==", dow())) : query(col, where("weekday", "==", dow()), where("teacherId", "==", me.uid));
  const [ls, rc] = await Promise.all([getDocs(sq), getDocs(query(collection(db, "lessonRecords"), where("date", "==", curDate)))]);
  const done = new Set(rc.docs.map(x => x.data().scheduleId));
  const lessons = docs(ls).sort((a, b) => a.start.localeCompare(b.start));
  lessonsCache = {}; lessons.forEach(l => lessonsCache[l.id] = l);
  const dn = new Date().toLocaleDateString("ru-RU", {weekday: "long", day: "numeric", month: "long"});
  $("#view").innerHTML = head("Уроки сегодня", dn) + (lessons.length ? lessons.map(l => `
    <div class="lesson" data-act="openLesson" data-id="${l.id}"><div class="time">${l.start}<small>${l.end}</small></div>
    <div class="grow"><b>${esc(l.subject)}</b><small class="muted">${esc(l.className)}${l.room ? " · каб. " + esc(l.room) : ""}${me.role === "admin" ? " · " + esc(l.teacherName) : ""}</small></div>
    ${done.has(l.id) ? '<span class="chip ok">Отмечено</span>' : '<span class="chip warn">Не отмечено</span>'}</div>`).join("") : empty("sun", "Сегодня уроков нет"));
}

handlers.openLesson = async ({id}) => {
  curLesson = lessonsCache[id]; pending = {};
  const [sts, rec] = await Promise.all([getDocs(query(collection(db, "students"), where("classId", "==", curLesson.classId))), getDoc(doc(db, "lessonRecords", `${id}_${curDate}`))]);
  curStudents = docs(sts).sort(byName);
  const r = rec.exists() ? rec.data() : {};
  old = {marks: r.marks || {}, grades: r.grades || {}, remarks: r.remarks || {}, topic: r.topic || "", homework: r.homework || ""};
  draft = {grades: {...old.grades}, remarks: {...old.remarks}, topic: old.topic, homework: old.homework};
  renderMark();
};
function grab() { // забираем то, что учитель уже напечатал в полях
  $$("[data-r]").forEach(i => draft.remarks[i.dataset.r] = i.value.trim());
  draft.topic = ($("#topic")?.value || "").trim(); draft.homework = ($("#hw")?.value || "").trim();
}
function renderMark() {
  const l = curLesson;
  $("#view").innerHTML = `<button class="btn ghost sm" data-act="backToday" style="margin-bottom:12px">${icon("back", 14)} К урокам</button>` +
    head(`${l.className} · ${l.subject}`, `${l.start}–${l.end}${l.room ? " · каб. " + l.room : ""} · ${fmt(curDate)}`) +
    `<div class="card"><div class="form"><input id="topic" maxlength="150" placeholder="Тема урока" value="${esc(draft.topic)}"><input id="hw" maxlength="250" placeholder="Домашнее задание" value="${esc(draft.homework)}"></div></div>
    <div class="card flush"><div class="bar"><span id="cnt" class="muted"></span><button class="btn soft sm" data-act="allP">Отметить всех «Был»</button></div>` +
    (curStudents.length ? curStudents.map(s => `<div class="srow2"><div class="top">${ava(s.fullName)}<div class="nm">${esc(s.fullName)}</div><div class="seg">
      ${Object.keys(SEG).map(k => `<button class="s-${k} ${eff(s.id) === k ? "on" : ""}" data-act="mark" data-sid="${s.id}" data-s="${k}">${SEG[k]}</button>`).join("")}</div></div>
      <div class="extra"><div class="gs" title="Оценка">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => `<button class="g g-${gradeTone(n)} ${draft.grades[s.id] === String(n) ? "on" : ""}" data-act="grade" data-sid="${s.id}" data-g="${n}">${n}</button>`).join("")}</div>
      <input class="rin" data-r="${s.id}" maxlength="200" placeholder="Замечание или комментарий" value="${esc(draft.remarks[s.id] || "")}">
      <button class="icon-btn" data-act="msgParent" data-sid="${s.id}" title="Написать родителям">${icon("mail", 16)}</button></div></div>`).join("")
      : empty("user", "В этом классе пока нет учеников")) + `</div>
    <div class="savebar"><span class="muted">Родители получат уведомления: о пропусках, опозданиях, оценках и замечаниях</span><button class="btn" data-act="saveAtt">Сохранить и подтвердить</button></div>`;
  updCount();
}
function updCount() { $("#cnt").textContent = `Отмечено ${curStudents.filter(s => eff(s.id)).length} из ${curStudents.length}`; }
handlers.mark = ({sid, s}, el) => { pending[sid] = s; [...el.parentElement.children].forEach(b => b.classList.toggle("on", b === el)); updCount(); };
handlers.allP = () => { grab(); curStudents.forEach(s => { if (!eff(s.id)) pending[s.id] = "P"; }); renderMark(); };
handlers.grade = ({sid, g}, el) => {
  draft.grades[sid] = draft.grades[sid] === g ? "" : g;
  [...el.parentElement.children].forEach(b => b.classList.toggle("on", b.dataset.g === draft.grades[sid]));
};
handlers.backToday = () => todayView(me);

export async function writeToParents(user, sid, toUid, label) {
  const text = await askText(`Сообщение родителям: ${label}`, {multiline: true, placeholder: "Текст сообщения", ok: "Отправить"});
  if (!text || !text.trim()) return false;
  await addDoc(collection(db, "students", sid, "messages"), {text: text.trim().slice(0, 500), fromUid: user.uid, fromName: user.fullName, fromRole: user.role, toUid: toUid || null, createdAt: serverTimestamp()});
  return true;
}
handlers.msgParent = async ({sid}) => {
  const st = curStudents.find(s => s.id === sid);
  if (await writeToParents(me, sid, null, st.fullName)) toast("Сообщение отправлено родителям");
};

handlers.saveAtt = async () => {
  grab();
  const l = curLesson, key = `${l.id}_${curDate}`, marks = {...old.marks}, grades = {}, remarks = {}, b = writeBatch(db);
  const lessonChanged = draft.topic !== old.topic || draft.homework !== old.homework;
  let changed = 0, notified = 0;
  for (const st of curStudents) {
    const sid = st.id, now = pending[sid] ?? old.marks[sid], oldS = old.marks[sid];
    const g = draft.grades[sid] || "", r = draft.remarks[sid] || "", og = old.grades[sid] || "", orem = old.remarks[sid] || "";
    if (now) marks[sid] = now; if (g) grades[sid] = g; if (r) remarks[sid] = r;
    const statusCh = !!now && now !== oldS, gradeCh = g !== og, remCh = r !== orem, has = !!(now || g || r);
    if (!(statusCh || gradeCh || remCh || (lessonChanged && has))) continue;
    changed++;
    b.set(doc(db, "students", sid, "attendance", key), {scheduleId: l.id, date: curDate, subject: l.subject, start: l.start, status: now || "", grade: g, remark: r, topic: draft.topic, homework: draft.homework});
    if (statusCh && oldS) b.set(doc(collection(db, "auditLog")), {studentId: sid, studentName: st.fullName, date: curDate, subject: l.subject, old: oldS, new: now, by: me.uid, byName: me.fullName, at: serverTimestamp()});
    const ev = (kind, text) => { notified++; b.set(doc(collection(db, "students", sid, "events")), {kind, date: curDate, scheduleId: l.id, createdAt: serverTimestamp(), text}); };
    if (statusCh && (now === "A" || now === "L") && !(oldS === "A" || oldS === "L"))
      ev(now, `${st.fullName} (${st.className}) — ${ST_RU[now]} на уроке «${l.subject}», начало ${l.start}, ${fmt(curDate)}.`);
    if (gradeCh && g) ev("G", `Оценка: ${st.fullName} — ${g} по предмету «${l.subject}», ${fmt(curDate)}.`);
    if (remCh && r) ev("R", `Замечание от учителя (${l.subject}, ${fmt(curDate)}), ${st.fullName}: ${r}`);
  }
  if (!changed && !lessonChanged) return toast("Нет изменений для сохранения", "warn");
  b.set(doc(db, "lessonRecords", key), {scheduleId: l.id, date: curDate, classId: l.classId, className: l.className, subject: l.subject, start: l.start,
    teacherId: l.teacherId, marks, grades, remarks, topic: draft.topic, homework: draft.homework, markedBy: me.uid, markedAt: serverTimestamp()});
  await b.commit();
  toast(`Сохранено: ${changed}. Уведомлений родителям: ${notified}`); todayView(me);
};

// ---------- расписание ----------
export async function scheduleView(user) {
  me = user;
  const q = me.role === "admin" ? collection(db, "schedule") : query(collection(db, "schedule"), where("teacherId", "==", me.uid));
  const rows = docs(await getDocs(q)).sort((a, b) => a.weekday - b.weekday || a.start.localeCompare(b.start));
  let form = "";
  if (me.role === "admin") {
    const [cl, us] = await Promise.all([getDocs(collection(db, "classes")), getDocs(collection(db, "users"))]);
    form = `<div class="card"><h3>Новый урок в расписании</h3><div class="form">
      <select id="rc">${docs(cl).sort(byName).map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join("")}</select>
      <select id="rt">${docs(us).filter(x => x.role === "teacher").sort(byName).map(x => `<option value="${x.id}">${esc(x.fullName)}</option>`).join("")}</select>
      <input id="rs" placeholder="Предмет"><select id="rd">${DAYS.map((d, i) => `<option value="${i}" ${i === dow() ? "selected" : ""}>${d}</option>`).join("")}</select>
      <input id="r1" type="time" value="08:00"><input id="r2" type="time" value="08:45"><input id="rr" placeholder="Кабинет">
      <button class="btn" data-act="addLesson">Добавить</button></div></div>`;
  }
  $("#view").innerHTML = head(me.role === "admin" ? "Расписание школы" : "Моё расписание", "Еженедельное расписание уроков") + form +
    `<div class="card flush scroll">${rows.length ? `<table class="tbl"><thead><tr><th>День</th><th>Время</th><th>Класс</th><th>Предмет</th><th>Учитель</th><th>Каб.</th>${me.role === "admin" ? "<th></th>" : ""}</tr></thead><tbody>
    ${rows.map(r => `<tr><td><span class="chip brand">${DAYS[r.weekday]}</span></td><td>${r.start}–${r.end}</td><td>${esc(r.className)}</td><td><b>${esc(r.subject)}</b></td><td>${esc(r.teacherName)}</td><td>${esc(r.room)}</td>
    ${me.role === "admin" ? `<td><button class="btn ghost sm" data-act="delLesson" data-id="${r.id}">Удалить</button></td>` : ""}</tr>`).join("")}</tbody></table>` : empty("calendar", "Расписание пока пустое")}</div>`;
}
handlers.addLesson = async () => {
  const subject = $("#rs").value.trim();
  if (!subject || !$("#rc").value || !$("#rt").value) return toast("Заполните предмет, класс и учителя", "warn");
  await addDoc(collection(db, "schedule"), {classId: $("#rc").value, className: $("#rc").selectedOptions[0].text, teacherId: $("#rt").value,
    teacherName: $("#rt").selectedOptions[0].text, subject, weekday: +$("#rd").value, start: $("#r1").value, end: $("#r2").value, room: $("#rr").value.trim()});
  toast("Урок добавлен"); scheduleView(me);
};
handlers.delLesson = async ({id}) => { if (await confirmBox("Удалить урок из расписания?")) { await deleteDoc(doc(db, "schedule", id)); toast("Удалено"); scheduleView(me); } };

// ---------- сообщения родителей ----------
export async function reasonsView() {
  const r = docs(await getDocs(query(collection(db, "reasons"), orderBy("createdAt", "desc"), limit(50))));
  $("#view").innerHTML = head("Сообщения родителей", "Причины отсутствия, которые указали родители") +
    `<div class="card flush scroll">${r.length ? `<table class="tbl"><thead><tr><th>Дата</th><th>Ученик</th><th>Класс</th><th>Причина</th><th>От кого</th></tr></thead><tbody>
    ${r.map(x => `<tr><td>${fmt(x.date)}</td><td><b>${esc(x.studentName)}</b></td><td>${esc(x.className)}</td><td>${esc(x.text)}</td><td class="muted">${esc(x.parentName)}</td></tr>`).join("")}</tbody></table>` : empty("chat", "Пока нет сообщений")}</div>`;
}
