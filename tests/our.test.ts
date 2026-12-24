import "fake-indexeddb/auto";
import { expect, test } from "vitest";
import {
  balance,
  flow,
  initial,
  stamp,
  totals,
  validate,
  type Wallet,
} from "../src/domain";
import { Journal, save, backup, restore, derive } from "../src/storage";
import {
  cash,
  report,
  split,
  progress,
  reconcile,
  renewal,
  projections,
  exportBook,
  type Book,
  type Body,
  type Item,
} from "../src/our/domain";
import {
  operation,
  partition,
  pending,
  storeChange,
  discard,
} from "../src/our/cloud";
const uuid = () => crypto.randomUUID(),
  a = uuid(),
  b = uuid(),
  date = "2025-01-01";
const item = (
  kind: Item["kind"],
  amount: number,
  data: Partial<Body> = {},
): Item => ({
  id: uuid(),
  creator: a,
  actor: a,
  version: 1,
  created: date,
  updated: date,
  kind,
  body: { amount, name: kind, date, payer: a, ...data },
});
const book = (...items: Item[]): Book => ({
  items,
  members: [
    { id: a, name: "A" },
    { id: b, name: "B" },
  ],
  room: {
    id: uuid(),
    name: "Test",
    cycle: 1,
    currency: "IDR",
    archived: false,
  },
  prices: [],
  activity: [],
});
function journal() {
  const d = initial();
  d.prefs.name = "Local";
  const w: Wallet = {
    ...stamp(),
    type: "Cash",
    currency: "IDR",
    name: "Bank",
    opening: 2000000,
    date,
    icon: "Bank",
    color: "#ff0033",
    archived: false,
    include: true,
  };
  d.wallets.push(w);
  return d;
}
test("personal expense split, repayment and both personal sides", () => {
  const x = item("Expense", 300000, { share: split(300000, "Equal", 0) }),
    s = item("Settlement", 100000, { payer: b, expense: x.id }),
    t = book(x);
  expect(report(t, date).debt).toBe(150000);
  t.items.push(s);
  const r = report(t, date);
  expect(r).toMatchObject({
    debt: 50000,
    expenses: 300000,
    people: [
      { paid: 300000, allocated: 150000 },
      { paid: 0, allocated: 150000 },
    ],
  });
  const d = journal(),
    id = d.wallets[0].id;
  const paid = reconcile(reconcile(d, t, x, a, id), t, s, a, id),
    other = reconcile(d, t, s, b, id);
  expect(balance(d.wallets[0], paid.entries)).toBe(1800000);
  expect(balance(d.wallets[0], other.entries)).toBe(1900000);
  expect(() => reconcile(paid, t, s, a, id)).toThrow();
  expect(flow(paid.entries).income).toBe(0);
  expect(split(101, "Percentage", 50)).toBe(51);
  expect(() => split(100, "Amount", 101)).toThrow();
});
test("contribution, joint expense, transfer and isolated balance snapshot", () => {
  const w = item("Wallet", 500000),
    v = item("Wallet", 0),
    wallet = w.id,
    x = item("Contribution", 300000, { wallet }),
    t = book(w, v, x);
  const d = journal(),
    out = reconcile(d, t, x, a, d.wallets[0].id);
  expect(totals(out, "IDR").assets).toBe(1700000);
  expect(flow(out.entries).expense).toBe(0);
  expect(report(t, date)).toMatchObject({
    balance: 800000,
    income: 0,
    contributions: 300000,
  });
  t.items.push(
    item("Expense", 200000, { wallet, payer: b, share: 100000 }),
    item("Link", 9999999),
  );
  expect(report(t, date)).toMatchObject({
    balance: 600000,
    expenses: 200000,
    debt: 0,
  });
  t.items.push(item("Transfer", 100000, { wallet, destination: v.id }));
  expect(cash(t.items, wallet)).toBe(500000);
  expect(cash(t.items, v.id)).toBe(100000);
  expect(report(t, date).expenses).toBe(200000);
  expect(Object.keys(projections(out)[0]).sort()).toEqual([
    "amount",
    "currency",
    "name",
    "ref",
    "resource",
  ]);
});
test("earmarks, budget and recurrence preserve cash and month anchors", () => {
  const w = item("Wallet", 2000000),
    g = item("Goal", 5000000, { wallet: w.id }),
    goal = g.id,
    s = item("Subscription", 150000, {
      frequency: "Monthly",
      date: "2024-01-31",
      share: 75000,
    });
  const t = book(
    w,
    g,
    item("Reserve", 1000000, { goal }),
    item("Reserve", 500000, { goal, payer: b }),
    s,
  );
  expect(progress(t, g, date)).toMatchObject({
    percent: 30,
    remaining: 3500000,
    people: [{ total: 1000000 }, { total: 500000 }],
  });
  expect(report(t, date)).toMatchObject({
    balance: 2000000,
    available: 500000,
    expenses: 0,
  });
  t.items.push(item("Expense", 150000, renewal(s, t.items)));
  expect(renewal(s, t.items).date).toBe("2024-02-29");
  expect(JSON.parse(exportBook(t, false, date)).recap.reserved).toBe(1500000);
  expect(exportBook(t, true, date)).toContain("Outstanding");
});
test("encrypted queue partition and retries", async () => {
  const t = book(),
    x = item("Expense", 150),
    scope = partition(a, t.room.id),
    k = await derive("test");
  const change = operation(a, t.room.id, { ...x, version: 0, remove: false });
  await storeChange(change, scope, k);
  await storeChange(change, scope, k);
  expect(await pending(scope, k)).toEqual([change]);
  expect(await pending(partition(b, t.room.id), k)).toEqual([]);
  await expect(pending(scope, await derive("wrong"))).rejects.toThrow();
  await discard(change.op);
});
test("existing schema 2 data and totals survive reopening and encrypted backup", async () => {
  const d = journal(),
    source = d.wallets[0].id;
  for (let i = 0; i < 4; i++) d.wallets.push({ ...d.wallets[0], ...stamp() });
  for (let i = 0; i < 100; i++)
    d.entries.push({
      ...stamp(),
      source,
      amount: 5000,
      date,
      type: "Expense",
      category: d.categories[0].id,
      currency: "IDR",
      tags: [],
      notes: "",
    });
  for (let i = 0; i < 3; i++)
    d.plans.push({
      ...stamp(),
      name: "Plan",
      source,
      amount: 1000,
      start: date,
      category: d.categories[0].id,
      paused: true,
      mode: "Manual",
      cursor: 0,
    });
  const store = new Journal(uuid());
  await save(d, 0, undefined, store);
  store.close();
  const reopened = new Journal(store.name);
  const result = validate((await reopened.records.get(1))!.body);
  expect(result).toEqual(d);
  expect(totals(result, "IDR")).toEqual(totals(d, "IDR"));
  expect(await restore(await backup(result, "secret"), "secret")).toEqual(d);
  await reopened.delete();
});
