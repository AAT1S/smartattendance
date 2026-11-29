import { icon } from "./icons.js";
import { auth, db, signOut, onAuthStateChanged, doc, getDoc, updatePassword } from "./firebase.js";

// ---------- тема оформления: light | dark | auto ----------
export const getTheme = () => { try { return localStorage.getItem("sa-theme") || "light"; } catch { return "light"; } };
export function applyTheme(mode) {
  if (!["light", "dark", "auto"].includes(mode)) mode = "light";
  try { localStorage.setItem("sa-theme", mode); } catch {}
  document.documentElement.dataset.theme = mode;
  const dark = mode === "dark" || (mode === "auto" && matchMedia("(prefers-color-scheme: dark)").matches);
  let m = document.querySelector('meta[name="theme-color"]');
  if (!m) { m = document.createElement("meta"); m.name = "theme-color"; document.head.appendChild(m); }
  m.content = dark ? "#0f1420" : "#f5f7fb";
}
applyTheme(getTheme());
matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", () => { if (getTheme() === "auto") applyTheme("auto"); });

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
export const ST = {P:"Присутствует", L:"Опоздал", A:"Отсутствует", E:"Уважительная"};
export const ST_RU = {P:"присутствует", L:"опоздал(а)", A:"отсутствует", E:"отсутствует по уважительной причине"};
const CH = {P:"ok", L:"warn", A:"bad", E:"info"};
export const DAYS = ["Пн","Вт","Ср","Чт","Пт","Сб","Вс"];
export const ROLE = {admin:"Администратор", teacher:"Учитель", parent:"Родитель"};
export const HOME = {admin:"admin.html", teacher:"teacher.html", parent:"parent.html"};
export const todayStr = () => new Date().toLocaleDateString("sv-SE");
export const dow = () => (new Date().getDay() + 6) % 7;
export const fmt = iso => iso ? iso.split("-").reverse().join(".") : "";
export const byName = (a, b) => (a.fullName || a.name || "").localeCompare(b.fullName || b.name || "", "ru");
export const docs = snap => snap.docs.map(d => ({id: d.id, ...d.data()}));
export const genCode = () => { const al = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; return [...crypto.getRandomValues(new Uint8Array(10))].map(x => al[x % 32]).join(""); };
export const toEmail = l => { l = l.trim().toLowerCase(); return l.includes("@") ? l : l + "@smartattendance.app"; };
export function checkLogin(l) {
  l = l.trim().toLowerCase();
  if (!l) throw new Error("Введите логин");
  if (!l.includes("@") && !/^[a-z0-9._-]+$/.test(l)) throw new Error("Логин: латиница, цифры, точка, дефис, подчёркивание (или email)");
}
export function errMsg(e) {
  const m = {"auth/invalid-credential":"Неверный логин или пароль","auth/wrong-password":"Неверный логин или пароль","auth/user-not-found":"Неверный логин или пароль",
    "auth/email-already-in-use":"Этот логин уже занят","auth/weak-password":"Пароль слишком короткий (минимум 8 символов)","auth/too-many-requests":"Слишком много попыток, подождите",
    "auth/invalid-email":"Некорректный логин","auth/network-request-failed":"Нет интернета","permission-denied":"Нет доступа (проверьте правила Firestore)",
    "auth/requires-recent-login":"Выйдите и войдите заново, затем повторите"};
  return m[e.code] || e.message || "Ошибка";
}

// ---------- мелкие компоненты ----------
export const initials = n => (n || "?").trim().split(/\s+/).slice(0, 2).map(w => w[0]).join("").toUpperCase();
export const ava = n => `<div class="ava">${esc(initials(n))}</div>`;
export const gradeTone = g => { const n = parseInt(g, 10); return n >= 1 && n <= 3 ? "bad" : n >= 4 && n <= 7 ? "warn" : n >= 8 && n <= 10 ? "ok" : "brand"; };
export const gradeChip = g => g ? `<span class="chip ${gradeTone(g)}">${esc(g)}</span>` : "";
export const chip = s => `<span class="chip ${CH[s] || ""}">${ST[s] || ""}</span>`;
export const head = (t, s = "") => `<div class="head"><h1>${esc(t)}</h1>${s ? `<p>${esc(s)}</p>` : ""}</div>`;
export const empty = (i, t) => `<div class="empty"><div class="eic">${icon(i, 26)}</div>${esc(t)}</div>`;
export const stat = (ic, val, label, tone) => `<div class="stat t-${tone}"><div class="ic">${icon(ic, 20)}</div><div><b>${val}</b><small>${label}</small></div></div>`;

export function toast(msg, type = "ok") {
  let box = $("#toasts"); if (!box) { box = document.createElement("div"); box.id = "toasts"; document.body.appendChild(box); }
  const t = document.createElement("div"); t.className = "toast " + type; t.textContent = msg; box.appendChild(t);
  setTimeout(() => t.remove(), 3200);
}
function modal(html) { const o = document.createElement("div"); o.className = "ov"; o.innerHTML = `<div class="modal">${html}</div>`; document.body.appendChild(o); return o; }
export function askText(title, {placeholder = "", type = "text", ok = "Готово", multiline = false} = {}) {
  return new Promise(res => {
    const o = modal(`<h3>${esc(title)}</h3>${multiline ? `<textarea rows="3" placeholder="${esc(placeholder)}"></textarea>` : `<input type="${type}" placeholder="${esc(placeholder)}">`}
      <div class="row end"><button class="btn ghost" data-x="0">Отмена</button><button class="btn" data-x="1">${esc(ok)}</button></div>`);
    const inp = $("input,textarea", o); inp.focus();
    const done = v => { o.remove(); res(v); };
    o.addEventListener("click", e => { const b = e.target.closest("[data-x]"); if (b) done(b.dataset.x === "1" ? inp.value : null); else if (e.target === o) done(null); });
    inp.addEventListener("keydown", e => { if (e.key === "Enter" && !multiline) done(inp.value); });
  });
}
export function confirmBox(text) {
  return new Promise(res => {
    const o = modal(`<h3>${esc(text)}</h3><div class="row end"><button class="btn ghost" data-x="0">Нет</button><button class="btn danger" data-x="1">Да</button></div>`);
    o.addEventListener("click", e => { const b = e.target.closest("[data-x]"); if (b) { o.remove(); res(b.dataset.x === "1"); } else if (e.target === o) { o.remove(); res(false); } });
  });
}

const cleanups = [];
export const onLeave = f => cleanups.push(f);

// ---------- обработчики кликов (data-act="имя") ----------
export const handlers = {};
document.addEventListener("click", async e => {
  const el = e.target.closest("[data-act]"); if (!el) return;
  const f = handlers[el.dataset.act]; if (!f) return;
  try { await f(el.dataset, el, e); } catch (err) { toast(errMsg(err), "bad"); }
});
handlers.copy = ({v}) => { navigator.clipboard?.writeText(v); toast("Код скопирован"); };
handlers.logout = async () => { await signOut(auth); location.replace("index.html"); };
handlers.pw = async () => {
  const pw = await askText("Новый пароль", {placeholder: "Минимум 8 символов", type: "password", ok: "Сменить"});
  if (!pw) return;
  if (pw.length < 8) return toast("Минимум 8 символов", "warn");
  await updatePassword(auth.currentUser, pw); toast("Пароль изменён");
};

// ---------- защита страницы по роли ----------
export function guard(allowed) {
  return new Promise(resolve => {
    onAuthStateChanged(auth, async u => {
      if (!u) return location.replace("index.html");
      try {
        const s = await getDoc(doc(db, "users", u.uid));
        if (!s.exists()) { await signOut(auth); return location.replace("index.html"); }
        const me = {uid: u.uid, ...s.data()};
        if (me.active === false) { try { sessionStorage.setItem("sa-msg", "Аккаунт деактивирован. Обратитесь к администратору."); } catch {} await signOut(auth); return location.replace("index.html"); }
        if (!allowed.includes(me.role)) return location.replace(HOME[me.role]);
        resolve(me);
      } catch (e) { document.body.innerHTML = `<div class="auth"><div class="auth-card">${esc(errMsg(e))}</div></div>`; }
    });
  });
}

// ---------- каркас страницы: боковое меню + разделы ----------
export function mountApp({me, tabs, views, sub}) {
  $("#app").innerHTML = `<div class="app"><aside class="side">
    <div class="brand"><span class="logo">${icon("check", 20)}</span><div><b>SmartAttendance</b><small>${esc(sub)}</small></div></div>
    <nav id="nav">${tabs.map(t => `<a href="#${t.id}" data-tab="${t.id}" title="${esc(t.label)}"><i>${icon(t.icon, 18)}</i><span class="l">${t.label}</span><span class="s">${t.short || t.label}</span></a>`).join("")}</nav>
    <div class="user"><a class="uinfo" href="#settings" title="Настройки">${ava(me.fullName)}<div class="grow"><b>${esc(me.fullName)}</b><small>${ROLE[me.role]}</small></div></a>
      <a class="icon-btn" href="#settings" title="Настройки">${icon("gear", 15)}</a><button class="icon-btn" title="Выйти" data-act="logout">${icon("logout", 15)}</button></div>
    </aside><main class="content" id="view"></main></div>`;
  // на телефоне таблицы превращаются в карточки: каждой ячейке подписываем заголовок столбца
  const label = () => $$("#view table.tbl").forEach(t => { const hs = $$("thead th", t).map(h => h.textContent.trim());
    $$("tbody tr", t).forEach(tr => [...tr.children].forEach((td, i) => { if (td.dataset.label === undefined) td.dataset.label = hs[i] || ""; })); });
  new MutationObserver(label).observe($("#view"), {childList: true});
  async function route() {
    cleanups.splice(0).forEach(f => { try { f(); } catch {} });
    const id = location.hash.slice(1), t = tabs.find(x => x.id === id) || (views[id] ? {id} : tabs[0]);
    $$("#nav a").forEach(a => a.classList.toggle("on", a.dataset.tab === t.id));
    $(".user")?.classList.toggle("on", t.id === "settings");
    $("#view").innerHTML = '<div class="loading">Загрузка…</div>';
    try { await views[t.id](); } catch (e) { $("#view").innerHTML = `<div class="card err">${esc(errMsg(e))}</div>`; }
    window.scrollTo(0, 0);
  }
  window.addEventListener("hashchange", route); route();
}
