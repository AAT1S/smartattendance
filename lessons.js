import { db, collection, query, where, orderBy, limit, getDocs, getDoc, doc, addDoc, deleteDoc, writeBatch, serverTimestamp } from "./firebase.js";
import { $, esc, ST, ST_RU, DAYS, todayStr, dow, fmt, byName, docs, handlers, toast, chip, ava, head, empty, confirmBox } from "./ui.js";

let me, lessonsCache = {}, curLesson, curDate, curStudents = [], curMarks = {}, pending = {};
const SEG = {P:"Был", L:"Опоздал", A:"Нет", E:"Уваж."};
const eff = sid => pending[sid] ?? curMarks[sid];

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
    ${done.has(l.id) ? '<span class="chip ok">Отмечено</span>' : '<span class="chip warn">Не отмечено</span>'}</div>`).join("") : empty("🎉", "Сегодня уроков нет"));
}

handlers.openLesson = async ({id}) => {
  curLesson = lessonsCache[id]; pending = {};
  const [sts, rec] = await Promise.all([getDocs(query(collection(db, "students"), where("classId", "==", curLesson.classId))), getDoc(doc(db, "lessonRecords", `${id}_${curDate}`))]);
  curStudents = docs(sts).sort(byName); curMarks = rec.exists() ? (rec.data().marks || {}) : {};
  renderMark();
};
function renderMark() {
  const l = curLesson;
  $("#view").innerHTML = `<button class="btn ghost sm" data-act="backToday" style="margin-bottom:12px">← К урокам</button>` +
    head(`${l.className} · ${l.subject}`, `${l.start}–${l.end}${l.room ? " · каб. " + l.room : ""} · ${fmt(curDate)}`) +
    `<div class="card flush"><div class="bar"><span id="cnt" class="muted"></span><button class="btn soft sm" data-act="allP">Отметить всех «Был»</button></div>` +
    (curStudents.length ? curStudents.map(s => `<div class="srow">${ava(s.fullName)}<div class="nm">${esc(s.fullName)}</div><div class="seg">
      ${Object.keys(SEG).map(k => `<button class="s-${k} ${eff(s.id) === k ? "on" : ""}" data-act="mark" data-sid="${s.id}" data-s="${k}">${SEG[k]}</button>`).join("")}</div></div>`).join("")
      : empty("👤", "В этом классе пока нет учеников")) + `</div>
    <div class="savebar"><span class="muted">Родители получат уведомление о пропусках и опозданиях</span><button class="btn" data-act="saveAtt">Подтвердить посещаемость</button></div>`;
  updCount();
}
function updCount() { $("#cnt").textContent = `Отмечено ${curStudents.filter(s => eff(s.id)).length} из ${curStudents.length}`; }
handlers.mark = ({sid, s}, el) => { pending[sid] = s; [...el.parentElement.children].forEach(b => b.classList.toggle("on", b === el)); updCount(); };
handlers.allP = () => { curStudents.forEach(s => { if (!eff(s.id)) pending[s.id] = "P"; }); renderMark(); };
handlers.backToday = () => todayView(me);
handlers.saveAtt = async () => {
  const l = curLesson, key = `${l.id}_${curDate}`, marks = {...curMarks}, b = writeBatch(db);
  let changed = 0, notified = 0;
  for (const st of curStudents) {
    const now = pending[st.id], old = curMarks[st.id];
    if (!now || now === old) continue;
    marks[st.id] = now; changed++;
    b.set(doc(db, "students", st.id, "attendance", key), {scheduleId: l.id, date: curDate, subject: l.subject, start: l.start, status: now});
    if (old) b.set(doc(collection(db, "auditLog")), {studentId: st.id, studentName: st.fullName, date: curDate, subject: l.subject, old, new: now, by: me.uid, byName: me.fullName, at: serverTimestamp()});
    if ((now === "A" || now === "L") && !(old === "A" || old === "L")) {
      notified++;
      b.set(doc(collection(db, "students", st.id, "events")), {kind: now, date: curDate, scheduleId: l.id, createdAt: serverTimestamp(),
        text: `${st.fullName} (${st.className}) — ${ST_RU[now]} на уроке «${l.subject}», начало ${l.start}, ${fmt(curDate)}.`});
    }
  }
  if (!changed) return toast("Нет изменений для сохранения", "warn");
  b.set(doc(db, "lessonRecords", key), {scheduleId: l.id, date: curDate, classId: l.classId, className: l.className, subject: l.subject, start: l.start,
    teacherId: l.teacherId, marks, markedBy: me.uid, markedAt: serverTimestamp()});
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
    ${me.role === "admin" ? `<td><button class="btn ghost sm" data-act="delLesson" data-id="${r.id}">Удалить</button></td>` : ""}</tr>`).join("")}</tbody></table>` : empty("🗓️", "Расписание пока пустое")}</div>`;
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
    ${r.map(x => `<tr><td>${fmt(x.date)}</td><td><b>${esc(x.studentName)}</b></td><td>${esc(x.className)}</td><td>${esc(x.text)}</td><td class="muted">${esc(x.parentName)}</td></tr>`).join("")}</tbody></table>` : empty("💬", "Пока нет сообщений")}</div>`;
}
