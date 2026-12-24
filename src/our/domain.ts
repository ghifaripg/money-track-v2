import { z } from "zod";
import { differenceInCalendarDays, parseISO } from "date-fns";
import {
  balance,
  cycle,
  ensure,
  initial,
  safe,
  stamp,
  validate,
  type Data,
  type Entry,
  type Plan,
} from "../domain";
import { due, equalParts } from "../schedule";
export const transactions = [
  "Expense",
  "Income",
  "Contribution",
  "Transfer",
  "Increase",
  "Decrease",
  "Settlement",
  "Reimbursement",
  "Reserve",
  "Release",
] as const;
export const kinds = [
  ...transactions,
  "Wallet",
  "Plan",
  "Budget",
  "Estimate",
  "Goal",
  "Subscription",
  "Link",
] as const;
export type Kind = (typeof kinds)[number];
const id = z.uuid(),
  day = z.iso.date().refine((s) => s >= "1000-01-01" && s <= "9998-12-31"),
  text = z.string(),
  amount = z.int(),
  currency = z.enum(["IDR", "USD", "EUR", "SGD"]);
export const fields = z.strictObject({
  name: text.trim().min(1).max(80),
  amount,
  date: day,
  payer: id.optional(),
  wallet: id.optional(),
  destination: id.optional(),
  goal: id.optional(),
  plan: id.optional(),
  expense: id.optional(),
  subscription: id.optional(),
  share: amount.nonnegative().optional(),
  time: text.optional(),
  notes: text.optional(),
  category: text.optional(),
  style: text.optional(),
  checklist: text.optional(),
  icon: text.optional(),
  color: text.regex(/^#[a-f0-9]{6}$/i).optional(),
  archived: z.boolean().optional(),
  end: day.optional(),
  frequency: z.enum(["Monthly", "Yearly"]).optional(),
  mode: z.enum(["Manual", "Automatic"]).optional(),
  trial: day.optional(),
  reminder: text.optional(),
  access: z.enum(["View", "Edit", "Private"]).optional(),
  resource: z.enum(["Balance", "Transaction", "Recurring"]).optional(),
  currency: currency.optional(),
  ref: id.optional(),
});
export type Body = z.infer<typeof fields>;
export const item = z.object({
  id,
  kind: z.enum(kinds),
  body: fields,
  version: z.int().positive(),
  creator: id,
  actor: id,
  created: text,
  updated: text,
});
export const snapshot = z.object({
  room: z.object({
    id,
    name: text,
    currency,
    archived: z.boolean(),
    cycle: z.int().min(1).max(31),
  }),
  members: z
    .array(z.object({ id, name: text }))
    .min(1)
    .max(2),
  items: z.array(item),
  activity: z.array(
    z.object({ actor: id, item: id, kind: text, action: text, at: text }),
  ),
  prices: z.array(z.object({ item: id, amount, at: text })),
});
export type Book = z.infer<typeof snapshot>;
export type Item = z.infer<typeof item>;
export const mutation = z.object({
  actor: id,
  target: id,
  op: id,
  id,
  kind: z.enum(kinds),
  body: fields,
  version: z.int().nonnegative(),
  remove: z.boolean(),
  created: text,
  retries: z.int(),
  state: z.enum(["Pending", "Failed", "Conflict"]),
});
export type Mutation = z.infer<typeof mutation>;
export const remainder = (total: number, share: number) => safe(total - share);
export function split(total: number, method: string, value: number) {
  ensure(total > 0 && Number.isSafeInteger(total), "Check amount.");
  if (method === "Equal") return equalParts(total, 2)[0];
  if (method === "Percentage") {
    ensure(
      Number.isInteger(value) && value >= 0 && value <= 100,
      "Use a whole percentage from 0 to 100.",
    );
    return Number((BigInt(total) * BigInt(value) + 50n) / 100n);
  }
  ensure(
    method === "Amount" &&
      Number.isSafeInteger(value) &&
      value >= 0 &&
      value <= total,
    "Confirm both shares.",
  );
  return value;
}
export const sum = (
  items: Item[],
  fn: (x: Item) => number = (x) => x.body.amount,
) => items.reduce((s, x) => safe(s + fn(x)), 0);
export const isPosted = (x: Item) => transactions.some((k) => k === x.kind);
export function cash(items: Item[], wallet: string) {
  return sum(items, (x) => {
    const b = x.body;
    if (x.id === wallet && x.kind === "Wallet") return b.amount;
    if (!isPosted(x)) return 0;
    if (b.destination === wallet) return b.amount;
    return b.wallet === wallet
      ? ["Expense", "Decrease", "Transfer"].includes(x.kind)
        ? -b.amount
        : b.amount
      : 0;
  });
}
export function allocated(items: Item[], goal?: string, person?: string) {
  return sum(
    items.filter(
      (x) =>
        (!goal || x.body.goal === goal) && (!person || x.body.payer === person),
    ),
    (x) =>
      x.kind === "Reserve"
        ? x.body.amount
        : x.kind === "Release"
          ? -x.body.amount
          : 0,
  );
}
export function portion(book: Book, x: Item, person: string) {
  return book.members[0].id === person
    ? x.body.share!
    : safe(x.body.amount - x.body.share!);
}
export function outstanding(book: Book, x: Item) {
  return x.kind === "Expense" && !x.body.wallet
    ? safe(
        x.body.amount -
          portion(book, x, x.body.payer!) -
          sum(book.items.filter((i) => i.body.expense === x.id)),
      )
    : 0;
}
export function report(book: Book, now: string, offset = 0) {
  const { items, room } = book,
    range = cycle(now, room.cycle, offset),
    events = items.filter(
      (x) =>
        isPosted(x) && x.body.date >= range.start && x.body.date < range.end,
    ),
    expenses = events.filter((x) => x.kind === "Expense");
  const balance = sum(
      items.filter((x) => x.kind === "Wallet"),
      (x) => cash(items, x.id),
    ),
    reserved = allocated(items);
  return {
    range,
    events,
    balance,
    reserved,
    available: safe(balance - reserved),
    income: sum(events.filter((x) => x.kind === "Income")),
    contributions: sum(events.filter((x) => x.kind === "Contribution")),
    expenses: sum(expenses),
    recurring: sum(expenses.filter((x) => x.body.subscription)),
    debt: sum(items, (x) => outstanding(book, x)),
    categories: Array.from(
      new Set(expenses.map((x) => x.body.category || "Other")),
      (name) => ({
        name,
        total: sum(
          expenses.filter((x) => (x.body.category || "Other") === name),
        ),
      }),
    ),
    people: book.members.map(({ id, name }) => ({
      name,
      paid: sum(expenses.filter((x) => !x.body.wallet && x.body.payer === id)),
      allocated: sum(expenses, (x) => portion(book, x, id)),
      contributed: sum(
        events.filter((x) => x.kind === "Contribution" && x.body.payer === id),
      ),
    })),
  };
}
export function progress(book: Book, x: Item, now: string) {
  const b = x.body,
    items = book.items,
    goal = x.kind === "Goal" ? x.id : b.goal;
  const matches = items.filter(
    (i) =>
      i.kind === "Expense" &&
      (x.kind === "Plan"
        ? i.body.plan === x.id
        : i.body.date >= b.date &&
          i.body.date <= b.end! &&
          (!b.category || i.body.category === b.category) &&
          (!b.plan || i.body.plan === b.plan)),
  );
  const funds = goal ? allocated(items, goal) : 0,
    actual = x.kind === "Goal" ? funds : sum(matches);
  return {
    actual,
    funds,
    remaining: safe(b.amount - actual),
    percent: Number((BigInt(actual) * 100n) / BigInt(b.amount)),
    shortfall: safe(b.amount - funds),
    planned: sum(
      items.filter((i) => i.kind === "Estimate" && i.body.plan === x.id),
    ),
    days: differenceInCalendarDays(parseISO(b.date), parseISO(now)),
    people: book.members.map((m) => ({
      name: m.name,
      total: goal
        ? allocated(items, goal, m.id)
        : sum(matches.filter((x) => x.body.payer === m.id)),
    })),
  };
}
export function schedule(x: Item, items: Item[]) {
  const b = x.body;
  const p: Plan = {
    ...stamp(),
    id: x.id,
    name: b.name,
    amount: b.amount,
    source: b.wallet || b.payer!,
    category: x.id,
    start: b.date,
    frequency: b.frequency,
    mode: b.mode!,
    paused: !!b.archived,
    cursor: 0,
    icon: b.icon,
    color: b.color,
  };
  const posted = new Set(
    items.filter((t) => t.body.subscription === x.id).map((t) => t.body.date),
  );
  while (posted.has(due(p))) p.cursor++;
  if (b.trial && !p.cursor)
    p.trial = { expires: b.trial, converted: false, firstPrice: b.amount };
  return p;
}
export function renewal(x: Item, items: Item[]): Body {
  const { amount, name, payer, wallet, share, category } = x.body;
  return {
    amount,
    name,
    payer,
    wallet,
    share,
    category,
    subscription: x.id,
    date: due(schedule(x, items)),
  };
}
export function projections(d: Data) {
  return [
    ...d.wallets.map((w) => ({
      resource: "Balance" as const,
      ref: w.id,
      name: w.name,
      amount: balance(w, d.entries),
      currency: w.currency,
    })),
    ...d.entries.map((t) => ({
      resource: "Transaction" as const,
      ref: t.id,
      name: t.type,
      amount: t.amount,
      date: t.date,
      currency: t.currency,
    })),
    ...d.plans.map((p) => ({
      resource: "Recurring" as const,
      ref: p.id,
      name: p.name,
      amount: p.amount,
      date: due(p),
      currency: d.wallets.find((w) => w.id === p.source)!.currency,
    })),
  ];
}
export function movement(book: Book, x: Item, user: string) {
  const b = x.body;
  if (b.wallet && x.kind === "Expense") return;
  if (x.kind === "Expense" || x.kind === "Contribution")
    return b.payer === user ? "Adjustment -" : undefined;
  if (x.kind === "Settlement" || x.kind === "Reimbursement")
    return b.payer === user
      ? "Adjustment -"
      : book.items.some((t) => t.id === b.expense && t.body.payer === user)
        ? "Adjustment +"
        : undefined;
}
export function reconcile(
  d: Data,
  book: Book,
  x: Item,
  user: string,
  source: string,
) {
  const type = movement(book, x, user);
  ensure(
    type && !d.entries.some((t) => t.id === x.id),
    "Already recorded or unavailable.",
  );
  const w = d.wallets.find((w) => w.id === source);
  ensure(
    w && !w.archived && w.currency === book.room.currency,
    "Choose a matching active wallet.",
  );
  const t: Entry = {
    ...stamp(),
    id: x.id,
    type,
    source,
    currency: w.currency,
    date: x.body.date,
    amount: x.body.amount,
    notes: "Our Wallet · " + x.kind,
    tags: ["Our Wallet"],
  };
  return validate({ ...d, entries: [...d.entries, t] });
}
export function calendarData(book: Book, items: Item[], now: string) {
  const d = initial();
  d.prefs.currency = book.room.currency;
  d.prefs.payday = book.room.cycle;
  d.wallets = [
    ...book.members,
    ...book.items
      .filter((x) => x.kind === "Wallet")
      .map((x) => ({ id: x.id, name: x.body.name })),
  ].map((m) => ({
    ...stamp(),
    ...m,
    type: "Cash",
    opening: 0,
    include: true,
    currency: d.prefs.currency,
    icon: "Wallet",
    color: "#35654e",
    date: now,
    archived: false,
  }));
  d.plans = items
    .filter((x) => x.kind === "Subscription")
    .map((x) => schedule(x, book.items));
  d.entries = items
    .filter((x) => !["Wallet", "Link", "Subscription"].includes(x.kind))
    .map((x) => ({
      ...stamp(),
      id: x.id,
      date: x.body.date,
      source: x.body.wallet || x.body.payer!,
      amount: x.body.amount,
      currency: d.prefs.currency,
      type:
        x.kind === "Expense" || x.kind === "Income" ? x.kind : "Adjustment +",
      notes: x.body.name,
      tags: [],
    }));
  return d;
}
export function recoveryRefs(input: unknown, target: string) {
  const file = z
    .object({
      format: z.literal("Our Wallet"),
      version: z.literal(1),
      book: snapshot,
    })
    .parse(input);
  ensure(file.book.room.id === target, "Select an export for this workspace.");
  return file.book.items
    .filter((x) => x.kind !== "Link")
    .map(({ id, version }) => ({ id, version }));
}
export function exportBook(book: Book, csv: boolean, now: string) {
  const recap = report(book, now),
    balances = book.items
      .filter((x) => outstanding(book, x))
      .map((x) => ({ expense: x.id, outstanding: outstanding(book, x) }));
  if (!csv)
    return JSON.stringify(
      { format: "Our Wallet", version: 1, asOf: now, book, recap, balances },
      null,
      2,
    );
  const quote = (s: unknown) =>
    '"' +
    String(s ?? "")
      .replace(/^(?=\s*[=+@-])/, "'")
      .replaceAll('"', '""') +
    '"';
  return [
    [
      "ID",
      "Type",
      "Date",
      "Name",
      "Minor units",
      "Currency",
      "First share",
      "Outstanding",
      "Fields",
      "Creator",
      "Version",
    ],
    ...book.items.map((x) => [
      x.id,
      x.kind,
      x.body.date,
      x.body.name,
      x.body.amount,
      x.body.currency || book.room.currency,
      x.body.share,
      outstanding(book, x),
      JSON.stringify(x.body),
      x.creator,
      x.version,
    ]),
  ]
    .map((row) => row.map(quote).join(","))
    .join("\r\n");
}
