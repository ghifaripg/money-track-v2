import { database, call } from "./local.mjs";
import assert from "node:assert/strict";
const db = await database(),
  uuid = () => crypto.randomUUID(),
  a = uuid(),
  b = uuid(),
  c = uuid();
const member = (u, k, arg = {}) => call(db, u, "our_membership", [k, arg]);
const read = (u, r) => call(db, u, "our_snapshot", [r]);
for (const id of [a, b, c]) {
  await db.query("insert into auth.users values($1)", [id]);
  await member(id, "profile", { name: "Test" });
}
const r = await member(a, "create", {
  name: "Test",
  cycle: 1,
  currency: "IDR",
});
await assert.rejects(read("", r));
await assert.rejects(
  db.transaction(async (tx) => {
    await tx.exec("set local role authenticated");
    await tx.query("select * from our.items");
  }),
);
async function revisions(user) {
  return db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [
      user,
    ]);
    await tx.exec("set local role authenticated");
    return (await tx.query("select * from public.our_revision")).rows.length;
  });
}
assert.equal(await revisions(a), 1);
assert.equal(await revisions(c), 0);
for (let i = 0; i < 13; i++)
  assert.ok((await member(c, "preview", { code: "invalid" })).error);
assert.match((await member(c, "preview", { code: "invalid" })).error, /Wait/);

await assert.rejects(read(c, r));
const invite = () => member(a, "invite", { room: r });
let code = await invite();
assert.ok((await member(a, "preview", { code })).error);
await member(a, "cancel", { room: r });
assert.ok((await member(b, "preview", { code })).error);
code = await invite();
await db.exec("update our.invites set expires=now()");
assert.ok((await member(b, "preview", { code })).error);
code = await invite();
assert.equal((await member(b, "preview", { code })).id, r);
await member(b, "accept", { code, room: r });
assert.ok((await member(c, "accept", { code, room: r })).error);
await assert.rejects(invite());
const row = (kind, amount, extra = {}) => ({
  id: uuid(),
  op: uuid(),
  version: 0,
  actor: a,
  kind,
  body: { name: "Test", amount, payer: a, date: "2025-01-01", ...extra },
});
const save = (item, user = a) =>
  call(db, user, "our_write", [r, { ...item, actor: user }]);
const w = row("Wallet", 500000),
  wallet = w.id;
await assert.rejects(save(w, c));
assert.equal(await save(w), "saved");
assert.equal(await save(w), "saved");
const edit = { ...w, version: 1, op: uuid() };
await save(edit, b);
assert.equal(await save({ ...edit, op: uuid() }), "conflict");
await save(row("Contribution", 300000, { wallet }));
await save(row("Expense", 200000, { wallet, share: 100000 }), b);
await assert.rejects(save(row("Expense", 1000000, { wallet, share: 0 })));
await assert.rejects(
  save(row("Transfer", 10000, { wallet, destination: uuid() })),
);
const e = row("Expense", 300000, { share: 150000 });
await save(e);
await save(row("Settlement", 100000, { payer: b, expense: e.id }), b);
await assert.rejects(
  save(row("Settlement", 50001, { payer: b, expense: e.id }), b),
);
await assert.rejects(save({ ...e, op: uuid(), version: 1, remove: true }));
const goal = row("Goal", 1000000, { wallet });
await save(goal);
await save(row("Reserve", 600000, { goal: goal.id }));
await assert.rejects(save(row("Decrease", 1, { wallet })));
const sub = row("Subscription", 150000, {
  share: 75000,
  frequency: "Monthly",
  mode: "Automatic",
});
await save(sub);
const renew = () =>
  row("Expense", 150000, { share: 75000, subscription: sub.id });
assert.deepEqual(await Promise.all([save(renew()), save(renew(), b)]), [
  "saved",
  "duplicate",
]);
const link = row("Link", 100, {
  access: "View",
  ref: uuid(),
  resource: "Balance",
  currency: "IDR",
});
delete link.body.payer;
await assert.rejects(save({ ...link, body: { ...link.body, history: [] } }));
await save(link);
const change = { ...link, op: uuid(), version: 1 };
await assert.rejects(save(change, b));
assert.equal(
  (await read(b, r)).items.filter((x) => x.kind === "Link").length,
  1,
);
await save({ ...change, remove: true });
assert.ok(!(await read(b, r)).items.some((x) => x.kind === "Link"));
const copy = row("Link", 100, {
  resource: "Transaction",
  access: "Edit",
  ref: uuid(),
  currency: "IDR",
});
delete copy.body.payer;
await save(copy);
await save(
  { ...copy, op: uuid(), version: 1, body: { ...copy.body, amount: 101 } },
  b,
);
await assert.rejects(
  save(
    { ...copy, op: uuid(), version: 2, body: { ...copy.body, access: "View" } },
    b,
  ),
);
const recovered = row("Income", 100, { wallet });
await save(recovered);
await save({ ...recovered, op: uuid(), version: 1, remove: true });
const recover = (user, apply, id = recovered.id) =>
  call(db, user, "our_recover", [
    r,
    JSON.stringify([{ id, version: 1 }]),
    apply,
  ]);
assert.equal((await recover(a, false, link.id)).length, 0);
await assert.rejects(recover(c, true));
assert.equal((await recover(b, false)).length, 1);
await recover(b, true);
await assert.rejects(recover(a, true));
assert.equal(
  (await read(a, r)).items.filter((i) => i.id === recovered.id).length,
  1,
);
await member(b, "leave", { room: r });
assert.equal(await revisions(b), 0);
assert.ok(!(await read(a, r)).items.some((x) => x.kind === "Link"));
await assert.rejects(read(b, r));
await assert.rejects(save(renew(), b));
await assert.rejects(save(renew()));
assert.ok((await read(a, r)).room.archived);
await db.close();
console.log(
  "PostgreSQL membership, projection, ledger, retry and archive tests passed",
);
