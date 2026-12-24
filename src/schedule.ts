import { differenceInCalendarDays, parseISO } from "date-fns";
import {
  anchor,
  ensure,
  safe,
  shift,
  stamp,
  type Data,
  type Entry,
  type Plan,
} from "./domain";
export const origin = (p: Plan) => p.first ?? p.start;
export function spacing(p: Plan) {
  switch (p.frequency) {
    case "Daily":
      return { days: 1 };
    case "Weekly":
      return { days: 7 };
    case "Biweekly":
      return { days: 14 };
    case "Custom days":
      return { days: p.interval ?? 1 };
    case "Quarterly":
      return { months: 3 };
    case "Yearly":
      return { months: 12 };
    case "Every X months":
      return { months: p.interval ?? 1 };
    default:
      return { months: 1 };
  }
}
export function due(p: Plan, i = p.cursor) {
  const start = origin(p),
    s = spacing(p);
  // Bound out-of-range cursors from imported schedules before constructing a Date.
  if (i * (s.days ?? s.months ?? 1) > (s.days ? 3300000 : 108000))
    return "9999-12-31";
  const date = s.days
    ? shift(start, s.days * i)
    : anchor(start, Number(start.slice(-2)), (s.months ?? 1) * i);
  return date.length === 10 ? date : "9999-12-31";
}
export function indexAt(p: Plan, date: string) {
  const start = origin(p),
    s = spacing(p);
  if (date <= start) return 0;
  if (s.days)
    return Math.ceil(
      differenceInCalendarDays(parseISO(date), parseISO(start)) / s.days,
    );
  const elapsed =
    12 * (Number(date.slice(0, 4)) - Number(start.slice(0, 4))) +
    Number(date.slice(5, 7)) -
    Number(start.slice(5, 7));
  const i = Math.floor(elapsed / (s.months ?? 1));
  return due(p, i) < date ? i + 1 : i;
}
export const trialOpen = (p: Plan) =>
  !!p.trial && !p.trial.converted && p.cursor === 0;
export const finished = (p: Plan) => due(p) > (p.end ?? "9998-12-31");
export const active = (p: Plan) => !p.cancelled && !p.paused && !finished(p);
export function status(p: Plan, now: string) {
  if (p.cancelled) return "Cancelled";
  if (finished(p)) return "Completed";
  if (p.paused) return "Paused";
  if (trialOpen(p))
    return p.trial!.expires <= now ? "Trial expired" : "Free trial";
  return "Active";
}
export function resume(p: Plan, now: string) {
  return { ...p, paused: false, cursor: Math.max(p.cursor, indexAt(p, now)) };
}
export const paid = (p: Plan, i = p.cursor) =>
  p.split?.paid ?? (i === 0 && p.trial ? p.trial.firstPrice : p.amount);
export const share = (p: Plan) => p.split?.parts[0] ?? p.amount;
export function equalParts(amount: number, count: number) {
  ensure(
    Number.isInteger(count) && count >= 2 && count <= 100,
    "Choose 2 to 100 people.",
  );
  return Array.from(
    { length: count },
    (_, i) => Math.floor(amount / count) + (i < amount % count ? 1 : 0),
  );
}
export type Bill = { p: Plan; date: string; amount: number; trial?: boolean };
export function scheduled(d: Data, month: string): Bill[] {
  const from = month + "-01",
    end = anchor(from, 1, 1),
    bills: Bill[] = [];
  for (const p of d.plans) {
    if (!active(p)) continue;
    if (trialOpen(p) && p.trial!.expires.startsWith(month))
      bills.push({ p, date: p.trial!.expires, amount: 0, trial: true });
    for (let i = Math.max(p.cursor, indexAt(p, from)); ; i++) {
      const date = due(p, i);
      if (date >= end || date > (p.end ?? "9998-12-31")) break;
      bills.push({ p, date, amount: paid(p, i) });
    }
  }
  return bills.sort((a, b) => a.date.localeCompare(b.date));
}
export function expenses(bills: Bill[]) {
  return bills.reduce(
    (sum, b) => (b.p.kind === "Income" ? sum : safe(sum + b.amount)),
    0,
  );
}
// Round once per displayed estimate. Estimates ignore finite end dates and first-charge discounts.
export function estimate(plans: Plan[], months: 1 | 12) {
  // Sum fractions using a shared denominator and round only once, half up.
  let total = 0n,
    denominator = 1n;
  for (const p of plans.filter((p) => active(p) && p.kind !== "Income")) {
    const s = spacing(p);
    const divisor = BigInt(s.days ? 12 * s.days : (s.months ?? 1));
    const numerator =
      BigInt(share(p)) * BigInt(months) * BigInt(s.days ? 365 : 1);
    if (denominator % divisor === 0n)
      total += numerator * (denominator / divisor);
    else {
      total = total * divisor + numerator * denominator;
      denominator *= divisor;
    }
  }
  return safe(Number((total + denominator / 2n) / denominator));
}
export function processDue(d: Data, now: string, id?: string, skip = false) {
  let changed = false;
  const entries = [...d.entries],
    keys = new Set(entries.map((t) => t.occurrence));
  const plans = d.plans.map((p) => {
    if (!active(p) || (id ? p.id !== id : p.mode !== "Automatic")) return p;
    let cursor = p.cursor;
    const wallet = d.wallets.find((w) => w.id === p.source)!;
    while (due(p, cursor) <= now && due(p, cursor) <= (p.end ?? "9998-12-31")) {
      if (cursor - p.cursor >= 1000) break; // Keep catch-up commits bounded. The next journal revision resumes here.
      ensure(!wallet.archived, "Restore the wallet first.");
      const date = due(p, cursor),
        occurrence = p.id + "/" + date;
      if (!skip && !keys.has(occurrence) && p.mode !== "Reminder") {
        entries.push({
          ...stamp(),
          source: p.source,
          type: p.kind === "Income" ? "Income" : "Expense",
          amount: paid(p, cursor),
          currency: wallet.currency,
          category: p.category,
          date,
          notes: p.name,
          tags: [],
          occurrence,
          ...(p.split ? { personalShare: share(p) } : {}),
        });
        keys.add(occurrence);
      }
      cursor++;
      changed = true;
      if (id) break;
    }
    return { ...p, cursor };
  });
  return changed ? { ...d, entries, plans } : d;
}
export function sharedBalances(d: Data, p: Plan) {
  return d.entries
    .filter(
      (x) =>
        x.occurrence?.startsWith(p.id + "/") && x.personalShare !== undefined,
    )
    .map((x) => {
      const credits = d.entries.filter((t) => t.related === x.id);
      const received = credits
        .filter((t) => t.reimbursement)
        .reduce((sum, t) => sum + t.amount, 0);
      const outstanding = Math.max(
        0,
        x.amount -
          x.personalShare! -
          credits.reduce((sum, t) => sum + t.amount, 0),
      );
      return { x, received, outstanding };
    });
}
export function reimburse(x: Entry, amount: number, date: string): Entry {
  return {
    ...stamp(),
    amount,
    date,
    source: x.source,
    currency: x.currency,
    category: x.category,
    type: "Refund",
    related: x.id,
    notes: "Reimbursement · " + x.notes,
    tags: [],
    reimbursement: true,
  };
}
export function priceChange(
  p: Plan,
  amount: number,
  date: string,
  currency: Entry["currency"],
  reason: string,
) {
  return p.amount === amount
    ? p.prices
    : [...(p.prices ?? []), { old: p.amount, amount, date, currency, reason }];
}
export function reminders(plans: Plan[], now: string) {
  return plans
    .filter(active)
    .flatMap((p) => {
      const out: { p: Plan; date: string; trial: boolean }[] = [];
      if (p.reminder === null) return out;
      const until = shift(now, p.reminder ?? 3);
      if (trialOpen(p) && p.trial!.expires <= until)
        out.push({ p, date: p.trial!.expires, trial: true });
      if (due(p) <= until) out.push({ p, date: due(p), trial: false });
      return out;
    })
    .sort((a, b) => a.date.localeCompare(b.date));
}
