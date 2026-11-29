import { db, auth, firebaseConfig, initializeApp, deleteApp, getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut, sendPasswordResetEmail,
  collection, doc, getDoc, getDocs, setDoc, addDoc, updateDoc, deleteDoc, query, where, orderBy, limit, serverTimestamp } from "./firebase.js";
import { icon } from "./icons.js";
import { $, $$, esc, ROLE, ST, todayStr, dow, fmt, byName, docs, genCode, toEmail, checkLogin, handlers, toast, confirmBox, gradeChip, chip, head, empty, stat, ava, mountApp, guard } from "./ui.js";
import { settingsView } from "./settings.js";
import { calendarView } from "./calendar.js";
import { supportAdmin, watchSupport } from "./support.js";
import { todayView, scheduleView, reasonsView, writeToParents } from "./lessons.js";

const me = await guard(["admin"]);
const ABS_LIMIT = 3, LATE_LIMIT = 3; // предупреждение: пропусков / опозданий за 7 дней
let refresh = () => {};
const filterRows = (inputSel, rowSel) => $(inputSel)?.addEventListener("input", e => $$(rowSel).forEach(r => r.hidden = !r.dataset.n.includes(e.target.value.trim().toLowerCase())));

// ---------- сводка ----------
async function summary() {
  const since = new Date(Date.now() - 6 * 864e5).toLocaleDateString("sv-SE");
  const [recs, sts, sch] = await Promise.all([getDocs(query(collection(db, "lessonRecords"), where("date", ">=", since))), getDocs(collection(db, "students")),
    getDocs(query(collection(db, "schedule"), where("weekday", "==", dow())))]);
  const names = {}; sts.docs.forEach(d => names[d.id] = d.data());
  const today = {P: 0, L: 0, A: 0, E: 0}, agg = {}, doneToday = new Set();
  recs.docs.forEach(d => { const r = d.data();
    if (r.date === todayStr()) doneToday.add(r.scheduleId);
    for (const [sid, s] of Object.entries(r.marks || {})) {
      if (r.date === todayStr()) today[s]++;
      if (s === "A" || s === "L") (agg[sid] ??= {A: 0, L: 0})[s]++;
    } });
  const total = today.P + today.L + today.A + today.E, pct = total ? Math.round((today.P + today.L) / total * 100) : 0;
  const notDone = sch.docs.filter(d => !doneToday.has(d.id)).length;
  const warn = Object.entries(agg).filter(([, x]) => x.A >= ABS_LIMIT || x.L >= LATE_LIMIT).sort((a, b) => b[1].A - a[1].A);
  $("#view").innerHTML = head("Сводка за сегодня", new Date().toLocaleDateString("ru-RU", {weekday: "long", day: "numeric", month: "long"})) +
    `<div class="stats">${stat("trend", pct + "%", "посещаемость", "brand")}${stat("check", today.P + today.L, "присутствуют", "ok")}${stat("xcircle", today.A, "отсутствуют", "bad")}
    ${stat("clock", today.L, "опоздали", "warn")}${stat("note", notDone, "уроков не отмечено", "info")}</div>
    <div class="card flush scroll"><h3>${icon("alert", 16)}Предупреждения за 7 дней</h3>${warn.length ? `<table class="tbl" style="margin-top:10px"><thead><tr><th>Ученик</th><th>Класс</th><th>Пропусков</th><th>Опозданий</th></tr></thead><tbody>
    ${warn.map(([sid, x]) => `<tr><td><b class="lnk" data-act="openStudent" data-sid="${sid}">${esc(names[sid]?.fullName)}</b></td><td>${esc(names[sid]?.className)}</td><td><span class="chip bad">${x.A}</span></td><td><span class="chip warn">${x.L}</span></td></tr>`).join("")}</tbody></table>`
      : `<div class="empty">Всё спокойно — порог (${ABS_LIMIT} пропуска или ${LATE_LIMIT} опоздания за 7 дней) никто не достиг</div>`}</div>`;
}

// ---------- классы и ученики ----------
async function structure() {
  refresh = structure;
  const [cl, st, cd, us] = await Promise.all(["classes", "students", "codes", "users"].map(c => getDocs(collection(db, c))));
  const classes = docs(cl).sort(byName), students = docs(st).sort(byName), codes = {}, parents = {};
  cd.docs.forEach(d => (codes[d.data().studentId] ??= []).push(d.id));
  us.docs.forEach(d => { const u = d.data(); if (u.role === "parent") (u.studentIds || []).forEach(s => parents[s] = (parents[s] || 0) + 1); });
  $("#view").innerHTML = head("Классы и ученики", `Классов: ${classes.length} · учеников: ${students.length} · нажмите на ученика, чтобы увидеть родителей`) + `
  <div class="grid2"><div class="card"><h3>Новый класс</h3><div class="form"><input id="cn" placeholder="Например, 8А"><button class="btn" data-act="addClass">Добавить</button></div>
  <div>${classes.map(c => `<span class="chip brand" style="margin:8px 6px 0 0">${esc(c.name)}<span data-act="delClass" data-id="${c.id}" title="Удалить класс" style="margin-left:7px;cursor:pointer;display:inline-flex">${icon("x", 12)}</span></span>`).join("")}</div></div>
  <div class="card"><h3>Новый ученик</h3><div class="form"><input id="sn" placeholder="ФИО ученика"><select id="sc">${classes.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join("")}</select>
  <button class="btn" data-act="addStudent">Добавить</button></div></div></div>
  <div class="card flush scroll">${students.length ? `<input class="search" id="q" placeholder="Поиск ученика"><table class="tbl"><thead><tr><th>Ученик</th><th>Класс</th><th>Код для родителя</th><th>Родителей</th><th></th></tr></thead><tbody>
  ${students.map(s => `<tr data-n="${esc(s.fullName.toLowerCase())}"><td><div class="row">${ava(s.fullName)}<b class="lnk" data-act="openStudent" data-sid="${s.id}">${esc(s.fullName)}</b></div></td><td><span class="chip brand">${esc(s.className)}</span></td>
  <td>${(codes[s.id] || []).map(c => `<span class="code" title="Нажмите, чтобы скопировать" data-act="copy" data-v="${c}">${c}</span>`).join("") || '<span class="muted">—</span>'}</td>
  <td>${parents[s.id] ? `<span class="chip ok">${parents[s.id]}</span>` : '<span class="muted">0</span>'}</td>
  <td><button class="btn ghost sm" data-act="openStudent" data-sid="${s.id}">Открыть</button> <button class="btn ghost sm" data-act="newCode" data-sid="${s.id}">Новый код</button> <button class="btn ghost sm" data-act="delStudent" data-sid="${s.id}">Удалить</button></td></tr>`).join("")}</tbody></table>` : empty("school", "Добавьте первый класс и учеников")}</div>`;
  filterRows("#q", "tr[data-n]");
}
handlers.addClass = async () => {
  const name = $("#cn").value.trim(); if (!name) return;
  if (!(await getDocs(query(collection(db, "classes"), where("name", "==", name)))).empty) return toast("Такой класс уже есть", "warn");
  await addDoc(collection(db, "classes"), {name}); toast("Класс добавлен"); structure();
};
handlers.addStudent = async () => {
  const name = $("#sn").value.trim(), cid = $("#sc").value;
  if (!name || !cid) return toast("Введите ФИО и выберите класс", "warn");
  const r = await addDoc(collection(db, "students"), {fullName: name, classId: cid, className: $("#sc").selectedOptions[0].text});
  await setDoc(doc(db, "codes", genCode()), {studentId: r.id, createdAt: serverTimestamp()});
  toast("Ученик добавлен, код для родителя создан"); structure();
};
handlers.newCode = async ({sid}) => { await setDoc(doc(db, "codes", genCode()), {studentId: sid, createdAt: serverTimestamp()}); toast("Новый код создан"); refresh(); };
handlers.delStudent = async ({sid}) => {
  if (!(await confirmBox("Удалить ученика и его коды?"))) return;
  const cd = await getDocs(query(collection(db, "codes"), where("studentId", "==", sid)));
  for (const d of cd.docs) await deleteDoc(d.ref);
  await deleteDoc(doc(db, "students", sid));
  toast("Ученик удалён"); structure();
};
handlers.delClass = async ({id}) => {
  const st = await getDocs(query(collection(db, "students"), where("classId", "==", id)));
  if (!st.empty) return toast("В классе есть ученики — сначала удалите их", "warn");
  if (!(await confirmBox("Удалить класс?"))) return;
  await deleteDoc(doc(db, "classes", id));
  toast("Класс удалён"); structure();
};

// ---------- карточка ученика: родители, оценки, сообщения ----------
async function studentCard(sid) {
  refresh = () => studentCard(sid);
  const [sd, us, cd, att, ms] = await Promise.all([getDoc(doc(db, "students", sid)), getDocs(collection(db, "users")),
    getDocs(query(collection(db, "codes"), where("studentId", "==", sid))),
    getDocs(query(collection(db, "students", sid, "attendance"), orderBy("date", "desc"), limit(50))),
    getDocs(query(collection(db, "students", sid, "messages"), orderBy("createdAt", "desc"), limit(20)))]);
  if (!sd.exists()) return structure();
  const s = sd.data(), codes = cd.docs.map(d => d.id), rows = docs(att), msgs = docs(ms), users = docs(us);
  const parents = users.filter(u => u.role === "parent" && (u.studentIds || []).includes(sid));
  const codeChips = codes.map(c => `<span class="code" title="Нажмите, чтобы скопировать" data-act="copy" data-v="${c}">${c}</span>`).join("");
  $("#view").innerHTML = `<button class="btn ghost sm" data-act="backStruct" style="margin-bottom:12px">${icon("back", 14)} Ко всем ученикам</button>` + head(s.fullName, `${s.className} класс`) +
  `<div class="card flush scroll"><div class="bar"><b>Родители (${parents.length})</b><span><button class="btn soft sm" data-act="msgTo" data-sid="${sid}" data-uid="" data-name="${esc(s.fullName)}">${icon("mail", 15)} Написать всем родителям</button>
   <button class="btn ghost sm" data-act="newCode" data-sid="${sid}">Новый код</button></span></div>
  ${parents.length ? `<table class="tbl"><thead><tr><th>Родитель</th><th>Логин</th><th></th></tr></thead><tbody>${parents.map(p => `<tr><td><div class="row">${ava(p.fullName)}<b>${esc(p.fullName)}</b></div></td><td class="muted">${esc(p.login)}</td>
   <td><button class="btn ghost sm" data-act="msgTo" data-sid="${sid}" data-uid="${p.id}" data-name="${esc(p.fullName)}">${icon("mail", 15)} Написать</button> <button class="btn ghost sm" data-act="delUser" data-uid="${p.id}" data-role="parent" data-name="${esc(p.fullName)}">Удалить</button></td></tr>`).join("")}</tbody></table>`
   : `${empty("users", "Родитель пока не зарегистрирован")}`}
  ${codes.length ? `<div style="padding:10px 14px;border-top:1px solid var(--line)"><span class="muted">Свободные коды для регистрации:</span> ${codeChips}</div>` : ""}</div>
  <div class="card flush scroll"><div class="bar"><b>Последние отметки и оценки</b></div>${rows.length ? `<table class="tbl"><thead><tr><th>Дата</th><th>Предмет</th><th>Статус</th><th>Оценка</th><th>Замечание</th></tr></thead><tbody>
   ${rows.map(r => `<tr><td>${fmt(r.date)}</td><td><b>${esc(r.subject)}</b>${r.topic ? `<span class="sub">${esc(r.topic)}</span>` : ""}</td><td>${r.status ? chip(r.status) : '<span class="muted">—</span>'}</td>
   <td>${gradeChip(r.grade)}</td><td>${esc(r.remark)}</td></tr>`).join("")}</tbody></table>` : empty("clipboard", "Отметок пока нет")}</div>
  <div class="card flush"><div class="bar"><b>Отправленные сообщения</b></div>${msgs.length ? msgs.map(m => `<div class="note" style="border:0;border-bottom:1px solid var(--line);border-radius:0;margin:0"><div class="nic t-brand">${icon("mail", 18)}</div><div class="grow">${esc(m.text)}
   <small class="muted">${esc(m.fromName)}${m.toUid ? " → " + esc(users.find(u => u.id === m.toUid)?.fullName || "родитель") : " → всем родителям"} · ${m.createdAt ? m.createdAt.toDate().toLocaleString("ru-RU") : ""}</small></div></div>`).join("") : empty("chat", "Сообщений пока нет")}</div>`;
}
handlers.openStudent = ({sid}) => studentCard(sid);
handlers.backStruct = () => structure();
handlers.msgTo = async ({sid, uid, name}) => { if (await writeToParents(me, sid, uid || null, name)) { toast("Сообщение отправлено"); refresh(); } };

// ---------- пользователи ----------
async function users() {
  refresh = users;
  const [us, ss] = await Promise.all([getDocs(collection(db, "users")), getDocs(collection(db, "students"))]);
  const u = docs(us).sort(byName), names = {}; ss.docs.forEach(d => names[d.id] = d.data().fullName);
  const tone = {admin: "bad", teacher: "brand", parent: "ok"};
  $("#view").innerHTML = head("Пользователи", `Всего: ${u.length}`) + `<div class="card"><h3>Новый сотрудник</h3><div class="form">
    <input id="tf" placeholder="ФИО"><input id="tu" placeholder="Логин или email"><input id="tp" type="password" placeholder="Пароль (8+)">
    <select id="tr"><option value="teacher">Учитель</option><option value="admin">Администратор</option></select><button class="btn" data-act="addStaff">Создать</button></div>
    <p class="muted" style="margin-top:8px;font-size:12.5px">Совет: указывайте настоящий email — тогда пользователь сам сможет восстановить пароль.</p></div>
    <div class="card flush scroll"><input class="search" id="uq" placeholder="Поиск по имени или логину"><table class="tbl"><thead><tr><th>ФИО</th><th>Логин</th><th>Роль</th><th>Дети</th><th></th></tr></thead><tbody>
    ${u.map(x => `<tr data-n="${esc((x.fullName + " " + x.login).toLowerCase())}"><td><div class="row">${ava(x.fullName)}<b>${esc(x.fullName)}</b>${x.active === false ? ' <span class="chip bad">Деактивирован</span>' : ""}</div></td><td class="muted">${esc(x.login)}</td>
    <td><span class="chip ${tone[x.role]}">${ROLE[x.role]}</span></td>
    <td>${(x.studentIds || []).map(id => names[id] ? `<span class="lnk" data-act="openStudent" data-sid="${id}">${esc(names[id])}</span>` : "").filter(Boolean).join(", ") || '<span class="muted">—</span>'}</td>
    <td>${x.role === "parent" && (x.studentIds || [])[0] ? `<button class="btn ghost sm" data-act="msgTo" data-sid="${x.studentIds[0]}" data-uid="${x.id}" data-name="${esc(x.fullName)}">${icon("mail", 15)} Написать</button> ` : ""}
    ${(x.login || "").includes("@") ? `<button class="btn ghost sm" data-act="resetMail" data-email="${esc(x.login)}">Сброс пароля</button> ` : ""}
    ${x.id !== me.uid ? `<button class="btn ghost sm" data-act="toggleActive" data-uid="${x.id}" data-active="${x.active !== false}">${x.active === false ? "Активировать" : "Деактивировать"}</button> <button class="btn ghost sm" data-act="delUser" data-uid="${x.id}" data-role="${x.role}" data-name="${esc(x.fullName)}">Удалить</button>` : ""}</td></tr>`).join("")}</tbody></table></div>`;
  filterRows("#uq", "tr[data-n]");
}
handlers.addStaff = async () => {
  const name = $("#tf").value.trim(), l = $("#tu").value, pw = $("#tp").value, role = $("#tr").value;
  if (!name) throw new Error("Введите ФИО");
  checkLogin(l);
  if (pw.length < 8) throw new Error("Пароль минимум 8 символов");
  const sec = initializeApp(firebaseConfig, "sec" + Date.now()), sa = getAuth(sec); // второе приложение, чтобы администратора не выкинуло из аккаунта
  try {
    let cred;
    try { cred = await createUserWithEmailAndPassword(sa, toEmail(l), pw); }
    catch (e) {
      if (e.code !== "auth/email-already-in-use") throw e;
      try { cred = await signInWithEmailAndPassword(sa, toEmail(l), pw); } // логин остался от удалённого пользователя
      catch { throw new Error("Этот логин уже занят. Укажите другой или тот же пароль, что был раньше"); }
      if ((await getDoc(doc(db, "users", cred.user.uid))).exists()) throw new Error("Этот логин уже занят");
    }
    await setDoc(doc(db, "users", cred.user.uid), {role, fullName: name, login: l.trim().toLowerCase()});
    await signOut(sa);
  } finally { await deleteApp(sec); }
  toast("Сотрудник создан"); users();
};
handlers.resetMail = async ({email}) => { await sendPasswordResetEmail(auth, email); toast("Письмо отправлено на " + email); };
handlers.toggleActive = async ({uid, active}) => {
  await updateDoc(doc(db, "users", uid), {active: active !== "true"});
  toast(active === "true" ? "Пользователь деактивирован" : "Пользователь активирован"); refresh();
};
handlers.delUser = async ({uid, role, name}) => {
  const txt = role === "teacher" ? `Удалить учителя «${name}» и его уроки из расписания?` : `Удалить пользователя «${name}»? Доступ к сайту будет закрыт.`;
  if (!(await confirmBox(txt))) return;
  if (role === "teacher") { const sc = await getDocs(query(collection(db, "schedule"), where("teacherId", "==", uid))); for (const d of sc.docs) await deleteDoc(d.ref); }
  await deleteDoc(doc(db, "users", uid));
  toast("Удалено"); refresh();
};

// ---------- журнал ----------
async function audit() {
  const a = docs(await getDocs(query(collection(db, "auditLog"), orderBy("at", "desc"), limit(100))));
  $("#view").innerHTML = head("Журнал изменений", "Исправленные отметки посещаемости") + `<div class="card flush scroll">${a.length ? `<table class="tbl"><thead><tr><th>Когда</th><th>Ученик</th><th>Урок</th><th>Было</th><th>Стало</th><th>Кто</th></tr></thead><tbody>
  ${a.map(x => `<tr><td class="muted">${x.at ? x.at.toDate().toLocaleString("ru-RU") : ""}</td><td><b>${esc(x.studentName)}</b></td><td>${esc(x.subject)}<br><small class="muted">${fmt(x.date)}</small></td>
  <td>${esc(ST[x.old])}</td><td>${esc(ST[x.new])}</td><td>${esc(x.byName)}</td></tr>`).join("")}</tbody></table>` : empty("journal", "Исправлений пока не было")}</div>`;
}

mountApp({me, sub: "Администрация", tabs: [
  {id: "summary", icon: "chart", label: "Сводка"}, {id: "structure", icon: "school", label: "Классы и ученики", short: "Ученики"}, {id: "users", icon: "users", label: "Пользователи", short: "Люди"},
  {id: "schedule", icon: "calendar", label: "Расписание"}, {id: "calendar", icon: "cal", label: "Календарь"}, {id: "support", icon: "headset", label: "Поддержка"}, {id: "reasons", icon: "chat", label: "Сообщения родителей", short: "Родители"}, {id: "audit", icon: "journal", label: "Журнал"}],
  views: {summary, structure, users, schedule: () => scheduleView(me), today: () => todayView(me), calendar: () => calendarView(me), support: () => supportAdmin(me), reasons: reasonsView, audit, settings: () => settingsView(me)}});
watchSupport(me);
