import { guard, mountApp } from "./ui.js";
import { todayView, scheduleView, reasonsView } from "./lessons.js";

const me = await guard(["teacher", "admin"]);
mountApp({me, sub: "Кабинет учителя", tabs: [
  {id: "today", icon: "check", label: "Уроки сегодня"}, {id: "schedule", icon: "calendar", label: "Моё расписание"}, {id: "reasons", icon: "chat", label: "Сообщения родителей"}],
  views: {today: () => todayView(me), schedule: () => scheduleView(me), reasons: reasonsView}});
