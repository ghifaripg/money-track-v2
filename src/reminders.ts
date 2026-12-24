import { cycle, shift, type Data } from "./domain";
import { active, due, indexAt, trialOpen } from "./schedule";

export type Notice = { id: string; title: string; date: string; lead: number };
export function personalReminders(d: Data, now: string, last: string | null) {
  const p = d.prefs,
    events: Notice[] = [];
  const period = cycle(now, p.payday);
  const date = period.start === now ? now : period.end;
  if (p.paydayLead !== null)
    events.push({
      id: "payday",
      title: "Payday",
      date,
      lead: p.paydayLead ?? 1,
    });
  if (p.backupEvery !== null) {
    const base = last && /^\d{4}-\d{2}-\d{2}$/.test(last) ? last : null;
    events.push({
      id: "backup",
      title: "Back up Personal Tracker",
      date: base ? shift(base, p.backupEvery ?? 30) : now,
      lead: 0,
    });
  }
  return events;
}
export function calendarNotices(d: Data, now: string, last: string | null) {
  const events = personalReminders(d, now, last).map((e) => ({
    ...e,
    date: e.date < now ? now : e.date,
  }));
  for (const p of d.plans) {
    if (!active(p) || p.reminder === null) continue;
    const lead = p.reminder ?? 3;
    if (trialOpen(p) && p.trial!.expires >= now)
      events.push({
        id: p.id + "-trial",
        title: "Trial ends · " + p.name,
        date: p.trial!.expires,
        lead,
      });
    const date = due(p, Math.max(p.cursor, indexAt(p, now)));
    if (date <= (p.end ?? "9998-12-31"))
      events.push({ id: p.id, title: p.name, date, lead });
  }
  return events;
}
function fold(s: string) {
  const encoder = new TextEncoder();
  let part = "",
    out = "";
  for (const char of s) {
    if (encoder.encode(part + char).length > 75) {
      out += part + "\r\n";
      part = " ";
    }
    part += char;
  }
  return out + part;
}
export function ics(events: Notice[]) {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Personal Tracker//Reminders//EN",
    "CALSCALE:GREGORIAN",
  ];
  const time = new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
  for (const e of events) {
    const title = e.title
      .replace(/\\/g, "\\\\")
      .replace(/[\r\n]+/g, " ")
      .replace(/[,;]/g, "\\$&");
    lines.push(
      "BEGIN:VEVENT",
      "UID:" + e.id + "-" + e.date + "@personal-tracker.local",
      "DTSTAMP:" + time,
      "DTSTART;VALUE=DATE:" + e.date.replaceAll("-", ""),
      "DTEND;VALUE=DATE:" + shift(e.date, 1).replaceAll("-", ""),
      "SUMMARY:" + title,
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      "DESCRIPTION:" + title,
      "TRIGGER:" + (e.lead ? "-P" + e.lead + "D" : "PT0S"),
      "END:VALARM",
      "END:VEVENT",
    );
  }
  return [...lines, "END:VCALENDAR", ""].map(fold).join("\r\n");
}
