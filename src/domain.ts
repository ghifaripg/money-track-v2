import { z } from "zod";
import {
  format,
  addDays,
  addMonths,
  parseISO,
  differenceInCalendarDays,
  getDaysInMonth,
} from "date-fns";
const id = z.uuid(),
  str = z.string().trim().min(1).max(80),
  day = z.int().min(1).max(31),
  date = z.iso.date().refine((s) => s >= "1000-01-01" && s <= "9998-12-31"),
  money = z.int(),
  currency = z.enum(["IDR", "USD", "EUR", "SGD"]);
export type Currency = z.infer<typeof currency>;
export const currencies = currency.options;
const base = { id, createdAt: z.iso.datetime(), updatedAt: z.iso.datetime() };
const style = {
  name: str,
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
  icon: str,
  archived: z.boolean(),
};
export const walletTypes = [
  "Bank account",
  "Cash",
  "E-wallet",
  "Savings account",
  "Credit card",
  "Investment account",
  "Other",
] as const;
const wallet = z.object({
  ...base,
  ...style,
  type: z.enum(walletTypes),
  currency,
  opening: money,
  date,
  include: z.boolean(),
  limit: money.nonnegative().optional(),
  billing: day.optional(),
  due: day.optional(),
});
export const types = [
  "Expense",
  "Income",
  "Transfer",
  "Refund",
  "Adjustment +",
  "Adjustment -",
] as const;
const entry = z.object({
  ...base,
  type: z.enum(types),
  amount: money.positive(),
  currency,
  source: id,
  destination: id.optional(),
  category: id.optional(),
  date,
  time: z.iso.time().optional(),
  notes: z.string().max(2000),
  tags: z.array(str),
  related: id.optional(),
  occurrence: z.string().optional(),
  personalShare: money.nonnegative().optional(),
  reimbursement: z.boolean().optional(),
});
const category = z.object({
  ...base,
  ...style,
  type: z.enum(["Income", "Expense"]),
});
const prefs = z.object({
  ...base,
  name: str,
  currency,
  theme: z.enum(["System", "Light", "Dark"]),
  zone: str,
  payday: day,
  paydayLead: z.int().min(0).max(31).nullable().optional(),
  backupEvery: z.int().min(1).max(365).nullable().optional(),
  privacy: z.boolean(),
  language: z.literal("English"),
  locale: z.literal("id-ID"),
  timeout: z.int().min(1).max(60),
  salary: money.nonnegative().optional(),
});
export const kinds = [
  "Subscription",
  "Membership",
  "Internet",
  "Rent",
  "Utilities",
  "Income",
  "Installment",
  "Custom",
] as const;
export const frequencies = [
  "Daily",
  "Weekly",
  "Biweekly",
  "Monthly",
  "Quarterly",
  "Yearly",
  "Every X months",
  "Custom days",
] as const;
const plan = z.object({
  kind: z.enum(kinds).optional(),
  frequency: z.enum(frequencies).optional(),
  interval: z.int().min(1).max(365).optional(),
  end: date.optional(),
  first: date.optional(),
  cancelled: z.boolean().optional(),
  icon: str.optional(),
  color: style.color.optional(),
  notes: z.string().max(2000).optional(),
  reminder: z.int().min(0).max(365).nullable().optional(),
  trial: z
    .object({
      expires: date,
      firstPrice: money.positive(),
      converted: z.boolean(),
    })
    .optional(),
  split: z
    .object({
      parts: z.array(money.nonnegative()).min(2).max(100),
      paid: money.positive(),
      equal: z.boolean(),
    })
    .optional(),
  prices: z
    .array(
      z.object({
        old: money.positive(),
        amount: money.positive(),
        date,
        currency,
        reason: z.string().max(500),
      }),
    )
    .optional(),
  ...base,
  name: str,
  source: id,
  amount: money.positive(),
  category: id,
  start: date,
  mode: z.enum(["Manual", "Automatic", "Reminder"]),
  paused: z.boolean(),
  cursor: z.int().min(0).max(4000000),
});
export type Plan = z.infer<typeof plan>;
export const schema = z.object({
  version: z.literal(2),
  prefs,
  wallets: z.array(wallet),
  categories: z.array(category),
  plans: z.array(plan),
  entries: z.array(entry),
});
export type Data = z.infer<typeof schema>;
export type Wallet = z.infer<typeof wallet>;
export type Entry = z.infer<typeof entry>;
export type Category = z.infer<typeof category>;
export const stamp = () => ({
  id: crypto.randomUUID(),
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
});
export function initial(): Data {
  return {
    version: 2,
    prefs: {
      ...stamp(),
      name: "",
      currency: "IDR",
      theme: "System",
      zone: "Asia/Jakarta",
      payday: 25,
      privacy: false,
      language: "English",
      locale: "id-ID",
      timeout: 5,
    },
    wallets: [],
    plans: [],
    entries: [],
    categories: [
      "Food & drinks",
      "Transport",
      "Shopping",
      "Housing",
      "Health",
      "Entertainment",
      "Bills",
      "Other",
      "Salary",
      "Freelance",
      "Interest",
      "Other income",
    ].map((name, i) => ({
      ...stamp(),
      name,
      type: i < 8 ? "Expense" : "Income",
      color: ["#b56c42", "#577b9b", "#9774ac", "#4b805c"][i % 4],
      icon: [
        "Utensils",
        "Car",
        "Bag",
        "Home",
        "Heart",
        "Music",
        "Receipt",
        "Wallet",
        "Briefcase",
        "Star",
        "Coins",
        "Gift",
      ][i],
      archived: false,
    })),
  };
}
export function ensure(ok: unknown, msg: string): asserts ok {
  if (!ok) throw Error(msg);
}
export function safe(n: number) {
  ensure(Number.isSafeInteger(n), "Amount exceeds safe range.");
  return n;
}
export function parseAmount(input: string, c: Currency = "IDR") {
  const s = input.trim();
  ensure(
    (c === "IDR"
      ? /^-?(?:\d+|\d{1,3}(?:\.\d{3})+)$/
      : /^-?\d+(?:[.,]\d{1,2})?$/
    ).test(s),
    c === "IDR"
      ? "Enter whole rupiah."
      : "Use up to two decimal places without grouping.",
  );
  if (c === "IDR") return safe(Number(s.replaceAll(".", "")));
  const [whole, part = ""] = s.split(/[.,]/);
  return safe(Number(whole + part.padEnd(2, "0")));
}
export const raw = (n: number, c: Currency) =>
  c === "IDR"
    ? String(n)
    : (BigInt(n) < 0n ? "-" : "") +
      String(BigInt(Math.abs(n)) / 100n) +
      "." +
      String(Math.abs(n) % 100).padStart(2, "0");
export function display(n: number, c: Currency = "IDR") {
  const [whole, part] = raw(safe(n), c).replace("-", "").split(".");
  return (
    (n < 0 ? "−" : "") +
    (c === "IDR" ? "Rp" : c) +
    " " +
    BigInt(whole).toLocaleString("id-ID") +
    (part ? "," + part : "")
  );
}
export const iso = (d: Date) => format(d, "yyyy-MM-dd");
export function today(zone: string) {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}
export const shift = (d: string, n: number) => iso(addDays(parseISO(d), n));
export function anchor(d: string, day: number, offset = 0) {
  const m = addMonths(parseISO(d.slice(0, 7) + "-01"), offset);
  return iso(addDays(m, Math.min(day, getDaysInMonth(m)) - 1));
}
export function cycle(d: string, payday: number, offset = 0) {
  const i = (d < anchor(d, payday) ? -1 : 0) + offset;
  const start = anchor(d, payday, i),
    end = anchor(d, payday, i + 1);
  return {
    start,
    end,
    days: differenceInCalendarDays(end, d),
    length: differenceInCalendarDays(end, start),
  };
}
export function flow(entries: Entry[]) {
  let income = 0,
    expense = 0;
  for (const t of entries) {
    if (t.type === "Income") income = safe(income + t.amount);
    if (t.type === "Expense" || t.type === "Refund")
      expense = safe(expense + (t.type === "Refund" ? -t.amount : t.amount));
  }
  return { income, expense, net: safe(income - expense) };
}
export function balance(w: Wallet, entries: Entry[]) {
  return entries.reduce(
    (v, t) =>
      safe(
        v +
          (t.destination === w.id
            ? t.amount
            : t.source === w.id
              ? ["Income", "Refund", "Adjustment +"].includes(t.type)
                ? t.amount
                : -t.amount
              : 0),
      ),
    w.opening,
  );
}
export function totals(data: Data, c: Currency) {
  let liquid = 0,
    assets = 0,
    debt = 0;
  for (const w of data.wallets.filter(
    (w) => w.currency === c && w.include && !w.archived,
  )) {
    const n = balance(w, data.entries);
    assets = safe(assets + Math.max(n, 0));
    debt = safe(debt + Math.max(-n, 0));
    if (!["Credit card", "Investment account"].includes(w.type))
      liquid = safe(liquid + n);
  }
  return { liquid, assets, debt, worth: safe(assets - debt) };
}
export function validate(input: unknown): Data {
  // V1 plans are monthly expenses. Preserve their IDs, cursors and posted keys.
  const legacy =
    typeof input === "object" &&
    input !== null &&
    "version" in input &&
    input.version === 1;
  const result = schema.safeParse(legacy ? { ...input, version: 2 } : input);
  ensure(
    result.success,
    "Invalid or unsupported records. Check names, amounts, dates and day numbers.",
  );
  const d = result.data,
    now = today(d.prefs.zone);
  const ids = [...d.wallets, ...d.categories, ...d.plans, ...d.entries].map(
    (x) => x.id,
  );
  ensure(new Set(ids).size === ids.length, "Duplicate record.");
  for (const p of d.plans) {
    ensure(
      d.wallets.some(
        (w) =>
          (!w.archived || p.cancelled) &&
          w.id === p.source &&
          w.date <= (p.first ?? p.start),
      ) &&
        d.categories.some(
          (c) =>
            c.id === p.category &&
            c.type === (p.kind === "Income" ? "Income" : "Expense"),
        ),
      "Check the payment wallet opening date and category.",
    );
    const first = p.first ?? p.start;
    if (p.frequency === "Every X months" || p.frequency === "Custom days")
      ensure(p.interval, "Enter the custom interval.");
    if (p.cancelled && p.paused) p.paused = false;

    ensure(
      first >= p.start && (!p.end || p.end >= first),
      "Check start, first charge and end dates.",
    );
    if (p.trial)
      ensure(
        p.kind !== "Income" &&
          p.start <= p.trial.expires &&
          p.trial.expires <= first &&
          (!p.split || p.cursor > 0 || p.trial.firstPrice === p.amount),
        "Check trial dates. Shared trials require matching first and renewal prices.",
      );
    if (p.split)
      ensure(
        p.kind !== "Income" &&
          p.split.parts.reduce((a, b) => safe(a + b), 0) === p.amount &&
          p.split.paid <= p.amount,
        "Shares must total the service price. Check your payment.",
      );
    const prices = p.prices ?? [];
    for (const [i, change] of prices.entries())
      ensure(
        change.amount === (prices[i + 1]?.old ?? p.amount) &&
          change.currency ===
            d.wallets.find((w) => w.id === p.source)?.currency &&
          change.date <= now &&
          (!i || change.date >= prices[i - 1].date),
        "Inconsistent price history.",
      );
  }
  for (const kind of ["Income", "Expense"])
    ensure(
      d.categories.some((x) => x.type === kind && !x.archived),
      "Missing active category.",
    );
  const keys = new Set<string>(),
    refunds = new Map<string, number>();
  for (const w of d.wallets) {
    ensure(w.date <= now, "Opening date is in the future.");
    balance(w, d.entries);
  }
  for (const t of d.entries) {
    ensure(t.date <= now, "Only post transactions through today.");
    for (const ref of [t.source, ...(t.destination ? [t.destination] : [])]) {
      const w = d.wallets.find((w) => w.id === ref);
      ensure(
        w && w.currency === t.currency && w.date <= t.date,
        "Check wallet currency and opening date.",
      );
    }
    ensure(
      (t.type === "Transfer") === !!t.destination && t.destination !== t.source,
      "Select a different destination wallet.",
    );
    const ct = t.type === "Refund" ? "Expense" : t.type;
    ensure(
      ["Income", "Expense"].includes(ct)
        ? d.categories.some((c) => c.id === t.category && c.type === ct)
        : !t.category,
      "Choose a matching category.",
    );
    if (t.personalShare !== undefined)
      ensure(
        t.occurrence && t.type === "Expense",
        "Keep shared charges as expenses.",
      );
    if (t.reimbursement)
      ensure(
        t.type === "Refund" &&
          d.entries.some(
            (x) => x.id === t.related && x.personalShare !== undefined,
          ),
        "Missing original shared charge.",
      );
    if (t.occurrence) {
      ensure(
        d.plans.some((p) => t.occurrence!.startsWith(p.id + "/")) &&
          date.safeParse(t.occurrence.slice(37)).success,
        "Unknown recurring payment.",
      );
      ensure(!keys.has(t.occurrence), "Duplicate occurrence.");
      keys.add(t.occurrence);
    }
    ensure(
      (t.type === "Refund") === !!t.related,
      "Link the original purchase.",
    );
    if (t.related) {
      const p = d.entries.find((x) => x.id === t.related);
      const amount = safe((refunds.get(t.related) || 0) + t.amount);
      ensure(
        p &&
          p.type === "Expense" &&
          p.source === t.source &&
          p.category === t.category &&
          p.date <= t.date &&
          p.amount >= amount,
        "Check linked refunds, purchase date and amount.",
      );
      if (t.reimbursement)
        ensure(
          amount <= p.amount - (p.personalShare ?? 0),
          "Reimbursement exceeds the outstanding amount.",
        );
      refunds.set(t.related, amount);
    }
  }
  for (const c of currencies) {
    // Bound scheduled totals as well as individual amounts before exposing them to reports.
    let maximum = 0n;
    for (const p of d.plans) {
      if (
        p.kind === "Income" ||
        p.cancelled ||
        !d.wallets.some((w) => w.id === p.source && w.currency === c)
      )
        continue;
      const annual =
        p.frequency === "Daily"
          ? 365
          : p.frequency === "Weekly"
            ? 53
            : p.frequency === "Biweekly"
              ? 27
              : p.frequency === "Custom days"
                ? Math.ceil(365 / (p.interval ?? 1))
                : p.frequency === "Yearly"
                  ? 1
                  : p.frequency === "Quarterly"
                    ? 4
                    : 12;
      maximum +=
        BigInt(Math.max(p.amount, p.trial?.firstPrice ?? 0)) * BigInt(annual);
    }
    ensure(
      maximum <= BigInt(Number.MAX_SAFE_INTEGER),
      "Scheduled totals exceed safe range.",
    );
    totals(d, c);
    const entries = d.entries.filter((t) => t.currency === c);
    flow(entries);
    entries.reduce((sum, t) => safe(sum + t.amount), 0);
  }
  return d;
}
