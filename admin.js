import { db, firebaseConfig, initializeApp, deleteApp, getAuth, createUserWithEmailAndPassword, signOut, sendPasswordResetEmail, collection, doc, getDocs, setDoc, addDoc, deleteDoc, query, where, orderBy, limit, serverTimestamp } from "./firebase.js";
import { $, $$, esc, ROLE, ST, todayStr, dow, fmt, byName, docs, genCode, toEmail, checkLogin, handlers, toast, confirmBox, head, empty, stat, ava, mountApp, guard } from "./ui.js";
import { todayView, scheduleView, reasonsView } from "./lessons.js";

const me = await guard(["admin"]);
const ABS_LIMIT = 3, LATE_LIMIT = 3; // предупреждение: пропусков / опозданий за 7 дней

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
    `<div class="stats">${stat("📈", pct + "%", "посещаемость", "brand")}${stat("✅", today.P + today.L, "присутствуют", "ok")}${stat("❌", today.A, "отсутствуют", "bad")}
    ${stat("⏱️", today.L, "опоздали", "warn")}${stat("📝", notDone, "уроков не отмечено", "info")}</div>
    <div class="card flush scroll"><h3>⚠️ Предупреждения за 7 дней</h3>${warn.length ? `<table class="tbl" style="margin-top:10px"><thead><tr><th>Ученик</th><th>Класс</th><th>Пропусков</th><th>Опозданий</th></tr></thead><tbody>
    ${warn.map(([sid, x]) => `<tr><td><b>${esc(names[sid]?.fullName)}</b></td><td>${esc(names[sid]?.className)}</td><td><span class="chip bad">${x.A}</span></td><td><span class="chip warn">${x.L}</span></td></tr>`).join("")}</tbody></table>`
      : `<div class="empty">Всё спокойно — порог (${ABS_LIMIT} пропуска или ${LATE_LIMIT} опоздания за 7 дней) никто не достиг</div>`}</div>`;
}

async function structure() {
  const [cl, st, cd, us] = await Promise.all(["classes", "students", "codes", "users"].map(c => getDocs(collection(db, c))));
  const classes = docs(cl).sort(byName), students = docs(st).sort(byName), codes = {}, parents = {};
  cd.docs.forEach(d => (codes[d.data().studentId] ??= []).push(d.id));
  us.docs.forEach(d => { const u = d.data(); if (u.role === "parent") (u.studentIds || []).forEach(s => parents[s] = (parents[s] || 0) + 1); });
  $("#view").innerHTML = head("Классы и ученики", `Классов: ${classes.length} · учеников: ${students.length}`) + `
  <div class="grid2"><div class="card"><h3>Новый класс</h3><div class="form"><input id="cn" placeholder="Например, 8А"><button class="btn" data-act="addClass">Добавить</button></div>
  <div>${classes.map(c => `<span class="chip brand" style="margin:8px 6px 0 0">${esc(c.name)}<span data-act="delClass" data-id="${c.id}" title="Удалить класс" style="margin-left:7px;cursor:pointer">✕</span></span>`).join("")}</div></div>
  <div class="card"><h3>Новый ученик</h3><div class="form"><input id="sn" placeholder="ФИО ученика"><select id="sc">${classes.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join("")}</select>
  <button class="btn" data-act="addStudent">Добавить</button></div></div></div>
  <div class="card flush scroll">${students.length ? `<input class="search" id="q" placeholder="🔍 Поиск ученика"><table class="tbl"><thead><tr><th>Ученик</th><th>Класс</th><th>Код для родителя</th><th>Родителей</th><th></th></tr></thead><tbody>
  ${students.map(s => `<tr data-n="${esc(s.fullName.toLowerCase())}"><td><div class="row">${ava(s.fullName)}<b>${esc(s.fullName)}</b></div></td><td><span class="chip brand">${esc(s.className)}</span></td>
  <td>${(codes[s.id] || []).map(c => `<span class="code" title="Нажмите, чтобы скопировать" data-act="copy" data-v="${c}">${c}</span>`).join("") || '<span class="muted">—</span>'}</td>
  <td>${parents[s.id] || 0}</td><td><button class="btn ghost sm" data-act="newCode" data-sid="${s.id}">Новый код</button> <button class="btn ghost sm" data-act="delStudent" data-sid="${s.id}">Удалить</button></td></tr>`).join("")}</tbody></table>` : empty("🏫", "Добавьте первый класс и учеников")}</div>`;
  $("#q")?.addEventListener("input", e => $$("tr[data-n]").forEach(r => r.hidden = !r.dataset.n.includes(e.target.value.trim().toLowerCase())));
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
handlers.newCode = async ({sid}) => { await setDoc(doc(db, "codes", genCode()), {studentId: sid, createdAt: serverTimestamp()}); toast("Новый код создан"); structure(); };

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

async function users() {
  const u = docs(await getDocs(collection(db, "users"))).sort(byName);
  const tone = {admin: "bad", teacher: "brand", parent: "ok"};
  $("#view").innerHTML = head("Пользователи", `Всего: ${u.length}`) + `<div class="card"><h3>Новый сотрудник</h3><div class="form">
    <input id="tf" placeholder="ФИО"><input id="tu" placeholder="Логин или email"><input id="tp" type="password" placeholder="Пароль (8+)">
    <select id="tr"><option value="teacher">Учитель</option><option value="admin">Администратор</option></select><button class="btn" data-act="addStaff">Создать</button></div>
    <p class="muted" style="margin-top:8px;font-size:12.5px">Совет: указывайте настоящий email — тогда пользователь сам сможет восстановить пароль.</p></div>
    <div class="card flush scroll"><table class="tbl"><thead><tr><th>ФИО</th><th>Логин</th><th>Роль</th><th></th></tr></thead><tbody>
    ${u.map(x => `<tr><td><div class="row">${ava(x.fullName)}<b>${esc(x.fullName)}</b></div></td><td class="muted">${esc(x.login)}</td><td><span class="chip ${tone[x.role]}">${ROLE[x.role]}</span></td>
    <td>${(x.login || "").includes("@") ? `<button class="btn ghost sm" data-act="resetMail" data-email="${esc(x.login)}">Письмо для сброса пароля</button>` : ""}</td></tr>`).join("")}</tbody></table></div>`;
}
handlers.addStaff = async () => {
  const name = $("#tf").value.trim(), l = $("#tu").value, pw = $("#tp").value, role = $("#tr").value;
  if (!name) throw new Error("Введите ФИО");
  checkLogin(l);
  if (pw.length < 8) throw new Error("Пароль минимум 8 символов");
  const sec = initializeApp(firebaseConfig, "sec" + Date.now()); // второе приложение, чтобы администратора не выкинуло из аккаунта
  try {
    const cred = await createUserWithEmailAndPassword(getAuth(sec), toEmail(l), pw);
    await setDoc(doc(db, "users", cred.user.uid), {role, fullName: name, login: l.trim().toLowerCase()});
    await signOut(getAuth(sec));
  } finally { await deleteApp(sec); }
  toast("Сотрудник создан"); users();
};
handlers.resetMail = async ({email}) => { await sendPasswordResetEmail((await import("./firebase.js")).auth, email); toast("Письмо отправлено на " + email); };

async function audit() {
  const a = docs(await getDocs(query(collection(db, "auditLog"), orderBy("at", "desc"), limit(100))));
  $("#view").innerHTML = head("Журнал изменений", "Исправленные отметки посещаемости") + `<div class="card flush scroll">${a.length ? `<table class="tbl"><thead><tr><th>Когда</th><th>Ученик</th><th>Урок</th><th>Было</th><th>Стало</th><th>Кто</th></tr></thead><tbody>
  ${a.map(x => `<tr><td class="muted">${x.at ? x.at.toDate().toLocaleString("ru-RU") : ""}</td><td><b>${esc(x.studentName)}</b></td><td>${esc(x.subject)}<br><small class="muted">${fmt(x.date)}</small></td>
  <td>${esc(ST[x.old])}</td><td>${esc(ST[x.new])}</td><td>${esc(x.byName)}</td></tr>`).join("")}</tbody></table>` : empty("🧾", "Исправлений пока не было")}</div>`;
}

mountApp({me, sub: "Администрация", tabs: [
  {id: "summary", icon: "📊", label: "Сводка"}, {id: "structure", icon: "🏫", label: "Классы и ученики"}, {id: "users", icon: "👥", label: "Пользователи"},
  {id: "schedule", icon: "🗓️", label: "Расписание"}, {id: "today", icon: "✅", label: "Уроки сегодня"}, {id: "reasons", icon: "💬", label: "Сообщения родителей"}, {id: "audit", icon: "🧾", label: "Журнал"}],
  views: {summary, structure, users, schedule: () => scheduleView(me), today: () => todayView(me), reasons: reasonsView, audit}});
