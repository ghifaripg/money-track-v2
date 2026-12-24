import "fake-indexeddb/auto";
import { test, expect } from "vitest";
import {
  stamp,
  initial,
  validate,
  flow,
  totals,
  cycle,
  anchor,
  parseAmount,
  display,
  balance,
  type Wallet,
  type Entry,
} from "../src/domain";
import {
  Journal,
  save,
  derive,
  openBox,
  backup,
  restore,
} from "../src/storage";
const d = initial();
d.prefs.name = "Test";
const wallet = (
  name: string,
  opening: number,
  type: Wallet["type"],
): Wallet => ({
  ...stamp(),
  name,
  opening,
  type,
  currency: "IDR",
  color: "#abcdef",
  icon: "Bank",
  date: "2024-01-01",
  include: true,
  archived: false,
});
const bank = wallet("Bank", 2000000, "Bank account"),
  cash = wallet("Cash", 100000, "E-wallet"),
  card = wallet("Card", 0, "Credit card");
d.wallets = [bank, cash, card];
const transfer: Entry = {
  ...stamp(),
  source: bank.id,
  destination: cash.id,
  type: "Transfer",
  amount: 200000,
  currency: "IDR",
  date: "2024-02-01",
  notes: "",
  tags: [],
};
const expense: Entry = {
  ...transfer,
  ...stamp(),
  source: cash.id,
  destination: undefined,
  type: "Expense",
  category: d.categories[0].id,
  amount: 50000,
};
test("money", () => {
  expect(display(parseAmount("1.000.000"))).toBe("Rp 1.000.000");
  expect(parseAmount("10.02", "USD")).toBe(1002);
  for (const n of ["1.2", "1e2", "999999999999999999"])
    expect(() => parseAmount(n)).toThrow();
});
test("transfer and expense", () => {
  const entries = [transfer];
  expect(balance(bank, entries)).toBe(1800000);
  expect(balance(cash, entries)).toBe(300000);
  expect(totals({ ...d, entries }, "IDR").assets).toBe(2100000);
  expect(flow(entries)).toEqual({ income: 0, expense: 0, net: 0 });
  entries.push(expense);
  expect(balance(cash, entries)).toBe(250000);
  expect(totals({ ...d, entries }, "IDR").assets).toBe(2050000);
  expect(flow(entries).expense).toBe(50000);
});
test("credit repayment and refunds", () => {
  const p = { ...expense, amount: 500000, source: card.id },
    entries = [p];
  expect(totals({ ...d, entries }, "IDR").debt).toBe(500000);
  expect(balance(bank, entries)).toBe(2000000);
  entries.push({ ...transfer, destination: card.id, amount: 500000 });
  expect(balance(bank, entries)).toBe(1500000);
  expect(balance(card, entries)).toBe(0);
  expect(flow(entries).expense).toBe(500000);
  entries.push({ ...p, ...stamp(), type: "Refund", related: p.id });
  expect(flow(validate({ ...d, entries }).entries).expense).toBe(0);
  expect(() => validate({ ...d, entries: entries.slice(1) })).toThrow();
});
test("cycle and anchors", () => {
  expect(cycle("2027-01-24", 25)).toMatchObject({
    start: "2026-12-25",
    days: 1,
  });
  expect(cycle("2027-01-25", 25).start).toBe("2027-01-25");
  expect([1, 2, 3].map((i) => anchor("2027-01-31", 31, i))).toEqual([
    "2027-02-28",
    "2027-03-31",
    "2027-04-30",
  ]);
  expect(cycle("2028-02-29", 31).end).toBe("2028-03-31");
});
test("atomic create, edit, delete and stale write rejection", async () => {
  const db = new Journal("test");
  await save({ ...d, entries: [transfer] }, 0, undefined, db);
  await expect(save(d, 0, undefined, db)).rejects.toThrow();
  const a = await save(
    { ...d, entries: [{ ...transfer, amount: 1 }] },
    1,
    undefined,
    db,
  );
  expect(balance(bank, a.data.entries)).toBe(1999999);
  await save(d, 2, undefined, db);
  expect((await db.records.get(1))?.body).toEqual(d);
  await db.delete();
});
test("vault, backup and bad references", async () => {
  const db = new Journal("secure"),
    data = { ...d, entries: [transfer] };
  await save(data, 0, await derive("123456"), db);
  const box = (await db.records.get(1))!.body;
  if (!("cipher" in box)) throw Error();
  await expect(openBox(box, "wrong")).rejects.toThrow();
  expect((await openBox(box, "123456")).data).toEqual(data);
  expect(await restore(await backup(data, "passphrase"), "passphrase")).toEqual(
    data,
  );
  await expect(
    restore(await backup({ ...data, wallets: [] }, ""), ""),
  ).rejects.toThrow();
  await db.delete();
});
test("adjustments and income", () => {
  const a: Entry = { ...expense, type: "Adjustment +", category: undefined };
  expect(balance(bank, [{ ...a, source: bank.id }])).toBe(2050000);
  expect(flow([a, { ...expense, type: "Income" }])).toEqual({
    income: 50000,
    expense: 0,
    net: 50000,
  });
});
import { processDue, due, scheduled } from "../src/schedule";
import type { Plan } from "../src/domain";
const monthly: Plan = {
  ...stamp(),
  name: "Bill",
  source: bank.id,
  category: d.categories[0].id,
  amount: 900,
  start: "2024-01-31",
  paused: false,
  cursor: 0,
  mode: "Automatic",
};
test("missed automatic charges are idempotent", () => {
  let data = { ...d, plans: [monthly] };
  for (let i = 0; i < 3; i++) data = processDue(data, "2024-01-31");
  expect(data.entries).toHaveLength(1);
  data.plans[0].amount = 1000;
  data = processDue(data, "2024-03-31");
  expect(data.entries.map((x) => x.amount)).toEqual([900, 1000, 1000]);
  expect(data.entries.map((x) => x.date)).toEqual([
    "2024-01-31",
    "2024-02-29",
    "2024-03-31",
  ]);
  expect(due(data.plans[0])).toBe("2024-04-30");
  expect(scheduled(data, "2024-05")[0].date).toBe("2024-05-31");
  expect(() =>
    validate({
      ...data,
      entries: [...data.entries, { ...data.entries[0], ...stamp() }],
    }),
  ).toThrow();
});
test("paused, manual and reminder-only plans", () => {
  const data = {
    ...d,
    plans: [
      { ...monthly, paused: true },
      { ...monthly, ...stamp(), mode: "Manual" as const },
      { ...monthly, ...stamp(), mode: "Reminder" as const },
    ],
  };
  expect(processDue(data, "2024-04-30").entries).toHaveLength(0);
  expect(processDue(data, "2024-04-30", data.plans[1].id).entries).toHaveLength(
    1,
  );
  expect(processDue(data, "2024-04-30", data.plans[2].id).entries).toHaveLength(
    0,
  );
});

import {
  estimate,
  expenses,
  indexAt,
  priceChange,
  reminders,
  resume,
  sharedBalances,
  reimburse,
  status,
  equalParts,
} from "../src/schedule";
test("v1 backup migrates after decryption and preserves cursor and historical postings", async () => {
  const prior = processDue({ ...d, plans: [monthly] }, "2024-02-29");
  const legacy = { ...prior, version: 1 } as unknown as typeof d;
  const migrated = await restore(
    JSON.stringify({ schema: 1, body: legacy }),
    "",
  );
  expect(migrated).toEqual(prior);
  expect(due(migrated.plans[0])).toBe("2024-03-31");
  expect(processDue(migrated, "2024-02-29")).toBe(migrated);
  expect(
    await restore(await backup(legacy, "test-password"), "test-password"),
  ).toEqual(prior);
  expect(() => validate({ ...prior, version: 3 })).toThrow();
});
test("monthly billing anchors survive short months and leap years", () => {
  for (const day of [29, 30, 31]) {
    const p = { ...monthly, start: "2027-01-" + day };
    expect(due(p, 1)).toBe("2027-02-28");
    expect(due(p, 2)).toBe("2027-03-" + day);
    expect(due(p, 13)).toBe("2028-02-29");
  }
  const annual: Plan = { ...monthly, start: "2024-02-29", frequency: "Yearly" };
  expect(due(annual, 1)).toBe("2025-02-28");
  expect(due(annual, 4)).toBe("2028-02-29");
  expect(due({ ...monthly, frequency: "Every X months", interval: 2 }, 1)).toBe(
    "2024-03-31",
  );
  expect(due({ ...monthly, frequency: "Quarterly" }, 1)).toBe("2024-04-30");
});
test("multiple occurrences, finite end, recurring income, skipped and resumed dates", () => {
  const p: Plan = {
    ...monthly,
    frequency: "Weekly",
    kind: "Income",
    category: d.categories.find((x) => x.type === "Income")!.id,
    end: "2024-02-21",
  };
  const data = { ...d, plans: [p] };
  expect(scheduled(data, "2024-02")).toHaveLength(3);
  expect(expenses(scheduled(data, "2024-02"))).toBe(0);
  const next = validate(processDue(data, "2024-03-01"));
  expect(flow(next.entries)).toMatchObject({ income: 3600, expense: 0 });
  expect(status(next.plans[0], "2024-03-01")).toBe("Completed");
  expect(indexAt(p, "2024-02-14")).toBe(2);
  expect(due(resume({ ...p, paused: true }, "2024-02-12"))).toBe("2024-02-14");
  expect(due({ ...p, frequency: "Biweekly" }, 1)).toBe("2024-02-14");
  expect(due({ ...p, frequency: "Custom days", interval: 9 }, 1)).toBe(
    "2024-02-09",
  );
  expect(
    scheduled({ ...d, plans: [{ ...monthly, frequency: "Daily" }] }, "2024-02"),
  ).toHaveLength(29);
  expect(
    processDue({ ...d, plans: [{ ...p, cancelled: true }] }, "2024-04-01")
      .entries,
  ).toHaveLength(0);
});
test("expiration does not charge a trial before the first due date or without authorization", () => {
  const p: Plan = {
    ...monthly,
    mode: "Manual",
    first: "2024-02-15",
    trial: { expires: "2024-02-14", firstPrice: 99, converted: false },
  };
  const data = validate({ ...d, plans: [p] });
  expect(reminders(data.plans, "2024-02-11")).toHaveLength(1);
  expect(expenses(scheduled(data, "2024-02"))).toBe(99);
  expect(status(p, "2024-02-14")).toBe("Trial expired");
  expect(processDue(data, "2024-04-01")).toBe(data);
  const auto = { ...d, plans: [{ ...p, mode: "Automatic" as const }] };
  expect(processDue(auto, "2024-02-14")).toBe(auto);
  expect(processDue(auto, "2024-03-15").entries.map((e) => e.amount)).toEqual([
    99, 900,
  ]);
});
test("shared charges, reimbursements and price timeline survive encrypted restore", async () => {
  const p: Plan = {
    ...monthly,
    amount: 901,
    split: { parts: equalParts(901, 3), paid: 901, equal: true },
  };
  const data = validate(processDue({ ...d, plans: [p] }, "2024-01-31"));
  const x = data.entries[0];
  expect(x.personalShare).toBe(301);
  expect(estimate([p], 12)).toBe(3612);
  expect(sharedBalances(data, p)[0].outstanding).toBe(600);
  expect(() =>
    validate({ ...data, entries: [x, reimburse(x, 601, "2024-02-01")] }),
  ).toThrow();
  const changed = {
    ...p,
    amount: 1200,
    split: { ...p.split!, parts: [500, 500, 200], paid: 1200 },
    prices: priceChange(p, 1200, "2024-02-01", "IDR", "New tier"),
    cursor: 1,
  };
  const updated = validate({
    ...data,
    plans: [changed],
    entries: [x, reimburse(x, 600, "2024-02-01")],
  });
  expect(flow(updated.entries)).toEqual({ income: 0, expense: 301, net: -301 });
  expect(sharedBalances(updated, changed)[0].outstanding).toBe(0);
  expect(updated.entries[0].amount).toBe(901);
  expect(
    await restore(await backup(updated, "passphrase"), "passphrase"),
  ).toEqual(updated);
  expect(() =>
    validate({ ...updated, plans: [{ ...changed, amount: 2000 }] }),
  ).toThrow();
});
import { calendarNotices, personalReminders, ics } from "../src/reminders";
test("local reminders include upcoming enabled events, alarm offsets and safe escaped titles", () => {
  const data = {
    ...d,
    plans: [
      { ...monthly, name: "Music, A; B\nBEGIN:VEVENT", reminder: 7 },
      { ...monthly, ...stamp(), reminder: null },
    ],
  };
  const notices = calendarNotices(data, "2024-02-23", "2024-02-03");
  expect(notices).toHaveLength(3);
  expect(notices[2].date).toBe("2024-02-29");
  expect(personalReminders(data, "2024-02-25", null)[0].date).toBe(
    "2024-02-25",
  );
  const calendar = ics(notices);
  expect(calendar).toContain("TRIGGER:-P7D");
  expect(calendar).toContain("SUMMARY:Music\\, A\\; B BEGIN:VEVENT");
  expect(calendar).not.toContain(monthly.amount + " IDR");
  expect(
    calendar.split("\r\n").filter((x) => x === "BEGIN:VEVENT"),
  ).toHaveLength(3);
});
