import { useState } from "react";
import { Amount, Form, get, Select, iconNames, Money } from "../ui";
import { ensure, raw, parseAmount, today } from "../domain";
import {
  remainder,
  outstanding,
  split,
  transactions,
  type Body,
  type Book,
  type Item,
  type Kind,
} from "./domain";
import type { useBook } from "./useBook";
export type Save = ReturnType<typeof useBook>["save"];
export type Draft = {
  kind: Kind;
  item?: Item;
  date?: string;
  expense?: string;
};
const blank: [string, string] = ["", "Choose…"];
export function Editor({
  book,
  draft,
  actor,
  save,
  close,
}: {
  book: Book;
  draft: Draft;
  actor: string;
  save: Save;
  close: () => void;
}) {
  const [kind, select] = useState(draft.kind),
    [method, choose] = useState(
      draft.item
        ? draft.item.body.share !== undefined
          ? "Amount"
          : "Flexible"
        : "",
    ),
    [quoted, quote] = useState<number[]>();
  const x = draft.item,
    b = x?.body,
    c = book.room.currency,
    now = today("Asia/Jakarta");
  const is = (...values: Kind[]) => values.includes(kind);
  const paid = is("Expense", "Subscription"),
    settle = is("Settlement", "Reimbursement"),
    reserve = is("Reserve", "Release"),
    entity = is("Wallet", "Plan", "Budget", "Goal", "Subscription", "Estimate");
  const options = (k: Kind) =>
    book.items
      .filter((i) => i.kind === k && (!i.body.archived || x))
      .map((i): [string, string] => [i.id, i.body.name]);
  const people = book.members.map((m) => [m.id, m.name] as [string, string]);
  const debts = book.items.filter(
    (i) => outstanding(book, i) > 0 && i.body.payer !== actor,
  );
  const targetSplit = paid || kind === "Goal";
  const [a, second] = book.members;
  async function submit(f: FormData) {
    const val = (key: string) => get(f, key),
      amount = parseAmount(val("amount"), c);
    ensure(
      amount > 0 || (kind === "Wallet" && amount === 0),
      "Enter a positive amount.",
    );
    const body: Body = {
      amount,
      date: val("date"),
      name: val("name") || kind,
      payer: val("payer") || actor,
    };
    for (const key of [
      "wallet",
      "destination",
      "plan",
      "goal",
      "expense",
      "category",
      "notes",
      "style",
      "icon",
      "color",
      "time",
      "end",
      "trial",
      "reminder",
      "checklist",
    ] as const)
      if (val(key)) body[key] = val(key);
    if (entity) body.archived = f.has("archived");
    if (kind === "Subscription") {
      body.frequency = val("frequency") as Body["frequency"];
      body.mode = val("mode") as Body["mode"];
      ensure(
        !body.trial || body.trial <= body.date,
        "Trial must end by the first charge.",
      );
    }
    if (settle) {
      const expense = debts.find((t) => t.id === body.expense);
      ensure(
        expense &&
          outstanding(book, expense) >= amount &&
          expense.body.date <= body.date,
        "Check repayment date and outstanding balance.",
      );
    }
    if (kind === "Transfer")
      ensure(body.wallet !== body.destination, "Choose different wallets.");
    if (kind === "Budget")
      ensure(body.end && body.date <= body.end, "Check budget dates.");
    if (targetSplit) ensure(method, "Choose a split or contribution method.");
    if (targetSplit && method !== "Flexible") {
      ensure(second, "Invite a partner before splitting.");
      body.share = split(
        amount,
        method,
        method === "Percentage"
          ? Number(val("part"))
          : method === "Equal"
            ? 0
            : parseAmount(val("part"), c),
      );
      if (quoted?.[0] !== body.share || quoted?.[1] !== amount) {
        quote([body.share, amount]);
        return;
      }
    }
    if (kind === "Transfer")
      ensure(body.destination, "Choose a destination wallet.");
    if (reserve) ensure(body.goal, "Choose a goal.");
    if (kind === "Estimate") ensure(body.plan, "Choose a plan.");
    await save(kind, body, x);
    close();
  }
  return (
    <>
      <small>
        Our Wallet · {book.room.name} · {c}
      </small>
      {!x && !entity && (
        <Select
          label="Shared transaction"
          name="kind"
          values={transactions}
          value={kind}
          change={(v) => {
            select(v as Kind);
            choose("");
            quote(undefined);
          }}
        />
      )}
      <Form
        key={kind}
        label={
          targetSplit && method !== "Flexible" && !quoted
            ? "Review split"
            : "Save to Our Wallet"
        }
        submit={submit}
      >
        <label>
          {entity ? "Name" : "Description"}
          <input
            name="name"
            maxLength={80}
            required={entity}
            defaultValue={b?.name}
          />
        </label>
        <Amount
          c={c}
          n={b?.amount}
          label={
            kind === "Wallet"
              ? "Opening balance"
              : is("Goal", "Plan", "Budget")
                ? "Target"
                : "Amount"
          }
        />
        <label>
          {kind === "Subscription"
            ? "First charge"
            : is("Plan", "Goal")
              ? "Target date"
              : kind === "Budget"
                ? "Start"
                : "Date"}
          <input
            type="date"
            required
            name="date"
            max={entity && kind !== "Wallet" ? undefined : now}
            defaultValue={b?.date || draft.date || now}
            readOnly={!!x && kind === "Subscription"}
          />
        </label>
        {!entity && (
          <label>
            Time (optional)
            <input type="time" name="time" defaultValue={b?.time} />
          </label>
        )}
        {kind === "Budget" && (
          <label>
            Through
            <input type="date" name="end" required defaultValue={b?.end} />
          </label>
        )}
        {is("Wallet", "Plan", "Goal") && (
          <>
            <label>
              Type
              <input
                name="style"
                defaultValue={b?.style || (kind === "Wallet" ? "Cash" : "")}
              />
            </label>
            <div className="pair">
              <Select
                name="icon"
                label="Icon"
                values={iconNames}
                value={
                  b?.icon ||
                  (kind === "Plan"
                    ? "Plane"
                    : kind === "Goal"
                      ? "Star"
                      : "Wallet")
                }
              />
              <label>
                Color
                <input
                  name="color"
                  type="color"
                  defaultValue={b?.color || "#477658"}
                />
              </label>
            </div>
          </>
        )}
        {paid ||
        is(
          "Goal",
          "Transfer",
          "Contribution",
          "Income",
          "Increase",
          "Decrease",
        ) ? (
          <label>
            {paid ? "Payment source" : "Joint wallet"}
            <select name="wallet" defaultValue={b?.wallet} required={!paid}>
              <option value="">{paid ? "Paid personally" : "Choose…"}</option>
              {options("Wallet").map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {kind === "Transfer" && (
          <Select
            label="Destination"
            name="destination"
            values={[blank, ...options("Wallet")]}
            value={b?.destination}
          />
        )}
        {!settle && kind !== "Contribution" && (
          <Select
            label={paid ? "Paid by / responsible member" : "Responsible member"}
            name="payer"
            values={people}
            value={b?.payer || actor}
          />
        )}
        {settle && (
          <>
            <p>
              Records a personal repayment. Each partner can reconcile their own
              wallet after sync.
            </p>
            <Select
              name="expense"
              label="Expense to repay"
              value={draft.expense}
              values={[
                blank,
                ...debts.map(
                  (i) =>
                    [i.id, i.body.name + " · " + i.body.date] as [
                      string,
                      string,
                    ],
                ),
              ]}
            />
            {debts.map((i) => (
              <p key={i.id}>
                {i.body.name} · <Money n={outstanding(book, i)} c={c} />{" "}
                outstanding
              </p>
            ))}
          </>
        )}
        {kind === "Contribution" && (
          <p>
            After sync, reconcile the debit in your personal wallet. This adds
            joint cash and is excluded from income.
          </p>
        )}
        {reserve && (
          <p>
            Reserve existing joint funds or release your allocation. No money
            moves between wallets.
          </p>
        )}
        {(reserve || kind === "Plan") && (
          <Select
            name="goal"
            label={reserve ? "Savings goal" : "Linked goal (optional)"}
            values={[["", reserve ? "Choose…" : "None"], ...options("Goal")]}
            value={b?.goal}
          />
        )}
        {is("Expense", "Budget", "Estimate") && (
          <Select
            name="plan"
            label="Plan"
            values={[
              ["", kind === "Estimate" ? "Choose…" : "None"],
              ...options("Plan"),
            ]}
            value={b?.plan}
          />
        )}
        {is("Expense", "Income", "Budget", "Subscription") && (
          <label>
            Category {kind === "Budget" ? "(blank for all)" : ""}
            <input name="category" maxLength={60} defaultValue={b?.category} />
          </label>
        )}
        {targetSplit && (
          <>
            <Select
              name="method"
              label={
                paid ? "How should we split this?" : "Contribution targets"
              }
              values={[
                blank,
                "Equal",
                "Percentage",
                "Amount",
                ...(paid ? [] : ["Flexible"]),
              ]}
              value={method}
              change={(v) => {
                choose(v);
                quote(undefined);
              }}
            />
            {["Percentage", "Amount"].includes(method) && (
              <label>
                {a.name} ·{" "}
                {method === "Percentage"
                  ? "percentage (0–100)"
                  : "share (" + c + ")"}
                <input
                  required
                  key={method}
                  type={method === "Percentage" ? "number" : "text"}
                  name="part"
                  defaultValue={
                    method === "Amount" && b?.share !== undefined
                      ? raw(b.share, c)
                      : ""
                  }
                  onChange={() => quote(undefined)}
                />
              </label>
            )}
            {quoted && (
              <p>
                {a.name} <Money c={c} n={quoted[0]} /> · {second?.name}{" "}
                <Money c={c} n={remainder(quoted[1], quoted[0])} />
              </p>
            )}
            {paid && (
              <small>
                Joint funds create no personal debt. For a personal payment,
                only the other member’s share is owed.
              </small>
            )}
          </>
        )}
        {kind === "Subscription" && (
          <>
            {x ? (
              <input type="hidden" name="frequency" value={b?.frequency} />
            ) : (
              <Select
                label="Frequency"
                name="frequency"
                values={["Monthly", "Yearly"]}
              />
            )}
            <Select
              label="Record when open"
              name="mode"
              values={["Manual", "Automatic"]}
              value={b?.mode}
            />
            <label>
              Trial ends (optional)
              <input type="date" name="trial" defaultValue={b?.trial} />
            </label>
            <label>
              Remind days before
              <input
                name="reminder"
                type="number"
                min="0"
                max="365"
                defaultValue={b?.reminder}
              />
            </label>
          </>
        )}
        {kind === "Plan" && (
          <label>
            Checklist · one task per line
            <textarea
              name="checklist"
              defaultValue={b?.checklist}
              maxLength={3000}
            />
          </label>
        )}
        <label>
          Notes
          <textarea name="notes" maxLength={1500} defaultValue={b?.notes} />
        </label>
        {x && entity && (
          <label className="line">
            <input
              type="checkbox"
              name="archived"
              defaultChecked={b?.archived}
            />
            {kind === "Subscription" ? "Pause future postings" : "Archive"}
          </label>
        )}
      </Form>
      {x && (
        <button
          className="danger"
          onClick={async () => {
            if (
              confirm("Delete this record from Our Wallet for both partners?")
            ) {
              try {
                await save(kind, x.body, x, true);
                close();
              } catch {
                alert("Could not submit deletion.");
              }
            }
          }}
        >
          Delete shared record
        </button>
      )}
    </>
  );
}
