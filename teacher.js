import { guard, mountApp } from "./ui.js";
import { settingsView } from "./settings.js";
import { todayView, scheduleView, reasonsView } from "./lessons.js";

const me = await guard(["teacher", "admin"]);
mountApp({me, sub: "Кабинет учителя", tabs: [
  {id: "today", icon: "check", label: "Уроки сегодня", short: "Сегодня"}, {id: "schedule", icon: "calendar", label: "Моё расписание", short: "Расписание"}, {id: "reasons", icon: "chat", label: "Сообщения родителей", short: "Родители"}],
  views: {today: () => todayView(me), schedule: () => scheduleView(me), reasons: reasonsView, settings: () => settingsView(me)}});
