import { db, collection, query, where, getDocs, getDoc, doc } from "./firebase.js";
import { icon } from "./icons.js";
import { $, esc, DAYS, docs, handlers, chip, gradeChip, head, empty, todayStr } from "./ui.js";
import { primeLessons } from "./lessons.js";

const MONTHS = ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"];
const pad = n => String(n).padStart(2, "0"), iso = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;
const parts = s => s.split("-").map(Number);
const dowOf = s => { const [Y, M, D] = parts(s); return (new Date(Y, M - 1, D).getDay() + 6) % 7; };
let me, staff, sched = [], kids = [], kid = null, cls = "", y, m, sel, cache = {};

export async function calendarView(user) {
  me = user; staff = user.role !== "parent"; cache = {}; cls = "";
  const t = new Date(); y = t.getFullYear(); m = t.getMonth(); sel = todayStr();
  if (staff) {
    const q = me.role === "admin" ? collection(db, "schedule") : query(collection(db, "schedule"), where("teacherId", "==", me.uid));
    sched = docs(await getDocs(q));
  } else {
    kids = [];
    for (const sid of me.studentIds) { const s = await getDoc(doc(db, "students", sid)); if (s.exists()) kids.push({id: sid, ...s.data()}); }
    kid = kids[0]?.id || null;
  }
  await render();
}

async function loadMonth() {
  const key = `${y}-${m}-${kid}`;
  if (cache.key === key) return cache;
  const a = iso(y, m, 1), b = iso(y, m, 31);
  if (staff) {
    const rc = await getDocs(query(collection(db, "lessonRecords"), where("date", ">=", a), where("date", "<=", b)));
    const done = {}; rc.docs.forEach(d => { const r = d.data(); (done[r.date] ??= new Set()).add(r.scheduleId); });
    cache = {key, done};
  } else {
    const byDate = {};
    if (kid) docs(await getDocs(query(collection(db, "students", kid, "attendance"), where("date", ">=", a), where("date", "<=", b)))).forEach(r => (byDate[r.date] ??= []).push(r));
    cache = {key, byDate};
  }
  return cache;
}

async function render() {
  const data = await loadMonth(), today = todayStr();
  const first = (new Date(y, m, 1).getDay() + 6) % 7, days = new Date(y, m + 1, 0).getDate();
  const list = staff ? sched.filter(s => !cls || s.classId === cls) : [];
  const info = {};
  for (let d = 1; d <= days; d++) {
    const ds = iso(y, m, d);
    if (staff) {
      const ls = list.filter(s => s.weekday === dowOf(ds)); if (!ls.length) continue;
      const dn = ls.filter(s => data.done[ds]?.has(s.id)).length;
      info[ds] = {n: ls.length, tone: ds > today ? "brand" : dn >= ls.length ? "ok" : ds === today ? "brand" : dn ? "warn" : "bad"};
    } else if (data.byDate[ds]) {
      const r = data.byDate[ds];
      info[ds] = {n: r.length, tone: r.some(x => x.status === "A") ? "bad" : r.some(x => x.status === "L") ? "warn" : "ok"};
    }
  }
  const cells = DAYS.map(d => `<div class="cal-wd">${d}</div>`).join("") + '<div class="cd blank"></div>'.repeat(first) +
    Array.from({length: days}, (_, i) => { const ds = iso(y, m, i + 1);
      return `<button class="cd ${ds === today ? "today" : ""} ${ds === sel ? "sel" : ""}" data-act="calDay" data-d="${ds}"><span class="n">${i + 1}</span>${info[ds] ? `<span class="dot ${info[ds].tone}">${info[ds].n}</span>` : ""}</button>`; }).join("");

  // выбранный день
  const [Y, M, D] = parts(sel), dayTitle = new Date(Y, M - 1, D).toLocaleDateString("ru-RU", {weekday: "long", day: "numeric", month: "long"});
  let detail = "";
  if (staff) {
    const ls = list.filter(s => s.weekday === dowOf(sel)).sort((a, b) => a.start.localeCompare(b.start));
    if (sel === today) primeLessons(me, ls);
    detail = ls.length ? ls.map(l => { const dn = data.done[sel]?.has(l.id);
      const st = sel > today ? '<span class="chip brand">Запланирован</span>' : dn ? '<span class="chip ok">Отмечено</span>' : '<span class="chip warn">Не отмечено</span>';
      return `<div class="lesson ${sel === today ? "" : "static"}" ${sel === today ? `data-act="openLesson" data-id="${l.id}"` : ""}><div class="time">${l.start}<small>${l.end}</small></div>
        <div class="grow"><b>${esc(l.subject)}</b><small class="muted">${esc(l.className)}${l.room ? " · каб. " + esc(l.room) : ""}${me.role === "admin" ? " · " + esc(l.teacherName) : ""}</small></div>${st}</div>`; }).join("")
      : empty("cal", "В этот день уроков нет");
  } else {
    const rs = (data.byDate[sel] || []).sort((a, b) => a.start.localeCompare(b.start));
    detail = rs.length ? rs.map(r => `<div class="lesson static"><div class="time">${esc(r.start)}</div><div class="grow"><b>${esc(r.subject)}</b>
      ${r.topic ? `<small class="muted">Тема: ${esc(r.topic)}</small>` : ""}${r.homework ? `<small class="muted">ДЗ: ${esc(r.homework)}</small>` : ""}${r.remark ? `<small class="muted">Замечание: ${esc(r.remark)}</small>` : ""}</div>
      <div class="chips">${r.status ? chip(r.status) : ""}${gradeChip(r.grade)}</div></div>`).join("") : empty("cal", "В этот день записей нет");
  }

  let filter = "";
  if (staff && me.role === "admin") {
    const cl = [...new Map(sched.map(s => [s.classId, s.className])).entries()].sort((a, b) => a[1].localeCompare(b[1], "ru"));
    filter = `<div class="card" style="padding:10px 13px"><select id="calcls"><option value="">Все классы</option>${cl.map(([id, n]) => `<option value="${id}" ${cls === id ? "selected" : ""}>${esc(n)}</option>`).join("")}</select></div>`;
  } else if (!staff && kids.length > 1) {
    filter = `<div class="card" style="padding:10px 13px"><select id="kidsel">${kids.map(k => `<option value="${k.id}" ${kid === k.id ? "selected" : ""}>${esc(k.fullName)}</option>`).join("")}</select></div>`;
  }
  const legend = staff ? '<span class="lg ok">Отмечено</span><span class="lg bad">Не отмечено</span><span class="lg brand">Запланировано</span>'
    : '<span class="lg ok">Присутствовал</span><span class="lg warn">Опоздал</span><span class="lg bad">Пропуск</span>';
  if (!$("#view")) return;
  $("#view").innerHTML = head("Календарь", staff ? "Все уроки по дням" : "Уроки и оценки по дням") + filter + `<div class="cal-layout"><div class="card">
    <div class="cal-head"><button class="icon-btn" data-act="calPrev" title="Предыдущий месяц">${icon("left", 16)}</button><div class="cal-title">${MONTHS[m]} ${y}</div>
    <button class="icon-btn" data-act="calNext" title="Следующий месяц">${icon("right", 16)}</button><button class="btn soft sm" data-act="calToday">Сегодня</button></div>
    <div class="cal-grid">${cells}</div><div class="legend">${legend}</div></div>
    <div><div class="daytitle">${dayTitle}</div>${detail}</div></div>`;
  $("#calcls")?.addEventListener("change", e => { cls = e.target.value; render(); });
  $("#kidsel")?.addEventListener("change", e => { kid = e.target.value; render(); });
}
const defSel = () => { const t = new Date(); return y === t.getFullYear() && m === t.getMonth() ? todayStr() : iso(y, m, 1); };
handlers.calPrev = () => { m--; if (m < 0) { m = 11; y--; } sel = defSel(); render(); };
handlers.calNext = () => { m++; if (m > 11) { m = 0; y++; } sel = defSel(); render(); };
handlers.calToday = () => { const t = new Date(); y = t.getFullYear(); m = t.getMonth(); sel = todayStr(); render(); };
handlers.calDay = ({d}) => { sel = d; render(); };
