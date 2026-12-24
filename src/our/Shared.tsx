import { useState } from "react";
import {
  Home,
  CalendarDays,
  Plus,
  Repeat2,
  ChartNoAxesColumn,
  Settings2,
  RefreshCw,
} from "lucide-react";
import { fetchBook } from "./cloud";
import { ensure } from "../domain";
import { Calendar } from "../Calendar";
import { Money, Form, get, Select, Sheet, Icon } from "../ui";
import { today, shift } from "../domain";
import { due } from "../schedule";
import { Invitation, type Local } from "./Workspace";
import { Editor, type Draft } from "./Editor";
import { Sharing, ExportLeave } from "./Privacy";
import { useBook } from "./useBook";
import {
  movement,
  progress,
  report,
  outstanding,
  reconcile,
  calendarData,
  cash,
  renewal,
  schedule,
  portion,
  type Item,
  type Kind,
} from "./domain";
const pages = ["Home", "Calendar", "Add", "Recurring", "Insights"];
type Props = {
  actor: string;
  target: string;
  local: Local;
  exit: (s: string) => void;
  logout: () => void;
  back: () => void;
};
export function Shared({ actor, target, local, exit, logout, back }: Props) {
  const sync = useBook(actor, target, local.k, exit);
  const [page, go] = useState("Home"),
    [draft, edit] = useState<Draft>(),
    [offset, period] = useState(0),
    [filter, show] = useState("Both partners");
  const { book, status, save, queue } = sync;
  if (!book)
    return (
      <section className="surface pad" role="status">
        {status}
        <button onClick={sync.refresh}>Retry</button>
        <button onClick={logout}>Sign out</button>
      </section>
    );
  const { room, members, items } = book,
    c = room.currency,
    live = !room.archived,
    now = today("Asia/Jakarta"),
    stats = report(book, now, offset);
  const who = (id?: string) =>
    members.find((m) => m.id === id)?.name || "Joint";
  const money = (n: number) => <Money c={c} n={n} />;
  const list = (kind: Kind) => items.filter((x) => x.kind === kind);
  const navigate = (s: string) => {
    go(s);
    window.scrollTo(0, 0);
  };
  const add = (kind: Kind, title: string) =>
    live && <button onClick={() => edit({ kind })}>+ {title}</button>;
  const pending = (x: Item) =>
    queue.some((m) => m.id === x.id || m.body.subscription === x.id);
  const title = (x: Item) =>
    items.find((t) => t.id === x.body.wallet)?.body.name;
  const inspect = (x: Item) => {
    const b = x.body;
    const fixed =
      ["Contribution", "Reimbursement", "Settlement"].includes(x.kind) ||
      !!b.subscription ||
      items.some((t) => t.body.expense === x.id);
    return (
      <details key={x.id} className="surface">
        <summary className="item">
          <Icon
            item={{
              icon:
                b.icon || (x.kind === "Subscription" ? "Repeat" : "Receipt"),
              color: b.color || "#477658",
            }}
          />
          <span className="grow">
            <b>{b.name}</b>
            <small>
              {x.kind} · {who(b.payer)}
              {b.archived ? " · Archived" : ""}
              {pending(x) ? " · Pending" : ""}
            </small>
          </span>
          {money(x.kind === "Wallet" ? cash(items, x.id) : b.amount)}
        </summary>
        <div className="pad">
          <p>
            {b.date} {b.time} · {b.category} {title(x)}{" "}
            {b.destination &&
              " → " + items.find((i) => i.id === b.destination)?.body.name}
          </p>
          <p>{b.notes}</p>
          {b.share !== undefined &&
            members.map((m) => (
              <div key={m.id} className="row">
                {m.name} share {money(portion(book, x, m.id))}
              </div>
            ))}
          {b.plan && (
            <small>
              Plan · {items.find((i) => i.id === b.plan)?.body.name}
            </small>
          )}
          {b.expense && (
            <p>
              Repayment for {items.find((i) => i.id === b.expense)?.body.name}
            </p>
          )}
          <small>
            Added by {who(x.creator)} · Updated by {who(x.actor)} · v{x.version}
          </small>
          {live && !fixed && (
            <button
              disabled={pending(x)}
              onClick={() => edit({ kind: x.kind, item: x })}
            >
              Edit {x.kind.toLowerCase()}
            </button>
          )}
          {fixed && (
            <small>Posted movement or linked settlement · locked</small>
          )}
        </div>
      </details>
    );
  };
  const deadlines = list("Subscription")
    .filter((x) => !x.body.archived)
    .sort((a, b) =>
      renewal(a, items).date.localeCompare(renewal(b, items).date),
    );
  const recurring = (x: Item) => {
    const b = x.body,
      date = due(schedule(x, items));
    return (
      <article key={x.id} className="pay">
        {inspect(x)}
        <small>
          {b.frequency} · {b.mode} ·{" "}
          {b.archived ? "Paused" : "Next due " + date}
        </small>
        {b.trial && <p>Trial ends {b.trial}</p>}
        {b.reminder &&
          date >= now &&
          shift(date, -Number(b.reminder)) <= now && <p>Payment approaching</p>}
        {date <= now &&
          live &&
          !b.archived &&
          b.mode === "Manual" &&
          !pending(x) && (
            <Form
              label="Post renewal"
              submit={() => save("Expense", renewal(x, items))}
            />
          )}
        <details>
          <summary>Price history</summary>
          {book.prices
            .filter((t) => t.item === x.id)
            .map((t) => (
              <p key={t.at}>
                {t.at.slice(0, 10)} · {money(t.amount)}
              </p>
            ))}
        </details>
      </article>
    );
  };
  const planning = (kind: "Goal" | "Budget" | "Plan", name: string) => (
    <section>
      <div className="row">
        <h2>{name}</h2>
        {add(kind, "New " + kind.toLowerCase())}
      </div>
      {!list(kind).length && (
        <p className="empty">No {name.toLowerCase()} yet.</p>
      )}
      {list(kind).map((x) => {
        const p = progress(book, x, now),
          b = x.body;
        return (
          <article key={x.id} className="pay">
            {inspect(x)}
            <small>
              {kind === "Budget" ? b.date + " – " + b.end : "Target " + b.date}
              {kind === "Plan" ? " · " + p.days + " days" : ""}
            </small>
            <progress aria-label={b.name} value={p.actual} max={b.amount} />
            <div className="row">
              {kind === "Goal" ? "Reserved" : "Spent"} · {p.percent}%{" "}
              {money(p.actual)}
            </div>
            <div className="row">
              {p.remaining < 0 ? "Over budget" : "Remaining"}{" "}
              {money(p.remaining)}
            </div>
            {kind === "Budget" && p.percent >= 80 && (
              <b>{p.percent >= 100 ? "Limit reached" : "Approaching limit"}</b>
            )}
            {kind === "Goal" && p.remaining === 0 && <b>Goal reached</b>}
            {p.people.map((m, i) => (
              <small key={i}>
                {m.name} · {money(m.total)}
              </small>
            ))}
            {kind === "Plan" && (
              <>
                <p>
                  Planned {money(p.planned)} · Reserved {money(p.funds)} ·
                  Funding gap {money(p.shortfall)}
                </p>
                {b.checklist?.split("\n").map((line, i, lines) => (
                  <label className="line" key={i}>
                    <input
                      type="checkbox"
                      checked={line.startsWith("[x] ")}
                      disabled={!live || pending(x)}
                      onChange={() => {
                        lines[i] = line.startsWith("[x] ")
                          ? line.slice(4)
                          : "[x] " + line;
                        save(
                          "Plan",
                          { ...b, checklist: lines.join("\n") },
                          x,
                        ).catch(() => alert("Could not queue task."));
                      }}
                    />
                    {line.replace(/^\[x\] /, "")}
                  </label>
                ))}
                {add("Estimate", "Planned expense")}
              </>
            )}
            {kind === "Goal" && (
              <div className="actions">
                {add("Reserve", "Reserve")}
                {add("Release", "Release")}
              </div>
            )}
            {kind !== "Budget" &&
              items
                .filter((t) => t.body.plan === x.id || t.body.goal === x.id)
                .map(inspect)}
          </article>
        );
      })}
    </section>
  );
  const agenda = calendarData(
    book,
    items.filter(
      (x) =>
        filter === "Both partners" ||
        (filter === "Mine"
          ? x.body.payer === actor
          : filter === "Partner"
            ? x.body.payer !== actor
            : filter === "Subscriptions"
              ? x.kind === "Subscription" || !!x.body.subscription
              : ["Plan", "Goal", "Budget", "Estimate"].includes(x.kind)),
    ),
    now,
  );
  const periodControl = (
    <div className="row period">
      <button onClick={() => period(offset - 1)}>Earlier</button>
      <small>
        {stats.range.start} – {shift(stats.range.end, -1)}
      </small>
      <button disabled={offset === 0} onClick={() => period(offset + 1)}>
        Later
      </button>
    </div>
  );
  const totals = (
    <div className="stats">
      <div>
        <small>Income</small>
        {money(stats.income)}
      </div>
      <div>
        <small>Expenses</small>
        {money(stats.expenses)}
      </div>
      <div>
        <small>Contributed</small>
        {money(stats.contributions)}
      </div>
    </div>
  );
  const owes = items.filter((x) => outstanding(book, x) > 0);
  const settlements = (
    <>
      <h2>Outstanding · {money(stats.debt)}</h2>
      {owes.length ? (
        owes.map((x) => (
          <section className="pay" key={x.id}>
            {x.body.name}
            <p>
              {who(members.find((m) => m.id !== x.body.payer)?.id)} owes{" "}
              {who(x.body.payer)} {money(outstanding(book, x))}
            </p>
            {live && x.body.payer !== actor && (
              <button
                onClick={() => edit({ kind: "Settlement", expense: x.id })}
              >
                Settle
              </button>
            )}
          </section>
        ))
      ) : (
        <p className="empty">No outstanding repayments.</p>
      )}
    </>
  );
  const movements = items.filter((x) => movement(book, x, actor));
  const personal = (
    <section>
      <h2>Personal reconciliation</h2>
      <small>
        Only confirmed joint events appear here. Choose a wallet once on your
        primary journal, or leave payments tracked externally. These adjustments
        change cash without adding income or expenses.
      </small>
      {movements.map((x) => {
        const entry = local.data.entries.find((t) => t.id === x.id);
        return (
          <details className="pay" key={x.id}>
            <summary>
              {x.body.name} · {money(x.body.amount)} ·{" "}
              {entry
                ? entry.amount === x.body.amount &&
                  entry.date === x.body.date &&
                  entry.currency === c &&
                  entry.type === movement(book, x, actor)
                  ? "Recorded"
                  : "Review mismatch"
                : "Personal side unconfirmed"}
            </summary>
            <p>
              {x.body.date} ·{" "}
              {movement(book, x, actor) === "Adjustment +" ? "Credit" : "Debit"}
            </p>
            {!entry && (
              <Form
                label="Record in Personal"
                submit={async (f) => {
                  if (
                    confirm(
                      "Confirm this movement has not already been recorded in Personal.",
                    )
                  ) {
                    const verified = await fetchBook(target, actor);
                    const latest = verified.items.find((i) => i.id === x.id);
                    ensure(
                      !verified.room.archived &&
                        latest &&
                        latest.version === x.version,
                      "Refresh and verify the shared record before posting.",
                    );
                    await local.commit(
                      reconcile(
                        local.data,
                        verified,
                        latest,
                        actor,
                        get(f, "source"),
                      ),
                    );
                  }
                }}
              >
                <Select
                  label="Private wallet (stays local)"
                  name="source"
                  values={local.data.wallets
                    .filter((w) => w.currency === c && !w.archived)
                    .map((w) => [w.id, w.name])}
                />
              </Form>
            )}
          </details>
        );
      })}
    </section>
  );

  return (
    <>
      <header className="row">
        <div className="grow">
          <small>
            Our Wallet ·{" "}
            {live
              ? members.length === 2
                ? "Connected"
                : "Waiting for partner"
              : "Read-only archive"}
          </small>
          <h2>{room.name}</h2>
        </div>
        <button
          aria-label="Workspace settings"
          onClick={() => navigate(page === "Settings" ? "Home" : "Settings")}
        >
          <Settings2 />
        </button>
      </header>
      <div className="row partners">
        {members.map((m) => (
          <span className="line" key={m.id}>
            <b>{m.name.slice(0, 1)}</b>
            {m.name}
            {m.id === actor ? " (you)" : ""}
          </span>
        ))}
      </div>
      <button role="status" onClick={sync.refresh}>
        <RefreshCw size={15} />
        {status} {queue.length ? " · " + queue.length + " queued" : ""}
      </button>
      {queue.map((m) => (
        <details key={m.op} className="pay" open={m.state !== "Pending"}>
          <summary>
            {m.state} · {m.remove ? "Delete " : ""}
            {m.kind} · {m.body.name}
          </summary>
          <p>Local proposal · minor units</p>
          <pre>{JSON.stringify(m.body, null, 2)}</pre>
          {m.state !== "Pending" && (
            <>
              <p>Current shared values</p>
              <pre>
                {JSON.stringify(
                  items.find((x) => x.id === m.id)?.body || "Absent",
                  null,
                  2,
                )}
              </pre>
              {m.state === "Failed" && (
                <p>
                  Check balances, reserved funds, linked records and member
                  permissions.
                </p>
              )}
              <button onClick={() => sync.resolve(m, false)}>
                Discard proposal
              </button>
              {m.state === "Conflict" && items.some((x) => x.id === m.id) && (
                <button
                  onClick={() => {
                    if (
                      confirm("Apply your proposal to the displayed version?")
                    )
                      void sync.resolve(m, true);
                  }}
                >
                  Apply my version
                </button>
              )}
            </>
          )}
        </details>
      ))}
      {page === "Home" && (
        <>
          <div className="hero">
            <small>Joint balance · {c}</small>
            <h1>{money(stats.balance)}</h1>
            <small>
              Reserved {money(stats.reserved)} · Available{" "}
              {money(stats.available)}
            </small>
          </div>
          {periodControl}
          {totals}
          {live && members.length === 1 && <Invitation room={target} />}
          <div className="row">
            <h2>Shared wallets</h2>
            {add("Wallet", "Add wallet")}
          </div>
          {list("Wallet").length ? (
            list("Wallet").map(inspect)
          ) : (
            <p className="empty">
              Create a wallet for money you hold together.
            </p>
          )}
          <h2>Recent transactions</h2>
          {stats.events.length ? (
            [...stats.events].reverse().map(inspect)
          ) : (
            <p className="empty">No posted transactions this period.</p>
          )}
          {settlements}
          {live && movements.length > 0 && personal}
          <h2>Upcoming payments</h2>
          {deadlines.length ? (
            deadlines.map(recurring)
          ) : (
            <p className="empty">No shared bills scheduled.</p>
          )}
          {planning("Goal", "Joint goals")}
          {planning("Budget", "Budgets")}
          {planning("Plan", "Plans")}
          {live && members.length === 2 && (
            <Sharing {...{ local, book, actor, save }} />
          )}
          <h2>Shared activity</h2>
          {book.activity.slice(0, 50).map((t, i) => (
            <p key={i}>
              {who(t.actor)} {t.action} {t.kind.toLowerCase()} ·{" "}
              {new Date(t.at).toLocaleDateString(undefined, {
                timeZone: "Asia/Jakarta",
              })}
            </p>
          ))}
        </>
      )}
      {page === "Settings" && (
        <>
          <button onClick={back}>Profile and archives</button>
          {live && members.length === 1 && <Invitation room={target} />}
          {live && members.length === 2 && (
            <Sharing {...{ local, book, actor, save }} />
          )}
          <ExportLeave {...{ book, actor, exit }} />
          <button onClick={logout}>Sign out</button>
        </>
      )}
      {page === "Recurring" && (
        <>
          <div className="row">
            <h2>Shared bills</h2>
            {add("Subscription", "Schedule payment")}
          </div>
          {list("Subscription").map(recurring)}
        </>
      )}
      {page === "Insights" && (
        <>
          <h2>Shared recap</h2>
          {periodControl}
          {totals}
          <p>
            Previous expenses {money(report(book, now, offset - 1).expenses)} ·
            Recurring this period {money(stats.recurring)}
          </p>
          {stats.categories.map((t) => (
            <div key={t.name} className="row pay">
              {t.name}
              {money(t.total)}
            </div>
          ))}
          {stats.people.map((m, i) => (
            <div key={i} className="pay">
              <h3>{m.name}</h3>
              <p>Paid personally {money(m.paid)}</p>
              <p>Allocated {money(m.allocated)}</p>
              <p>Contributed {money(m.contributed)}</p>
            </div>
          ))}
          {settlements}
          {planning("Goal", "Goals")}
          {planning("Budget", "Budgets")}
          {planning("Plan", "Plans")}
        </>
      )}
      {page === "Calendar" && (
        <>
          <Select
            label="Shared calendar"
            name="filter"
            values={[
              "Both partners",
              "Mine",
              "Partner",
              "Subscriptions",
              "Plans",
            ]}
            change={show}
          />
          <Calendar
            shared={live ? "active" : "archive"}
            d={agenda}
            now={now}
            entries={agenda.entries}
            rows={(rows) =>
              rows.map((t) => inspect(items.find((x) => x.id === t.id)!))
            }
            summary={(rows) => <p>{rows.length} shared events</p>}
            add={(date) => edit({ kind: "Expense", date })}
            manage={(p) =>
              edit({
                kind: "Subscription",
                item: items.find((x) => x.id === p?.id),
              })
            }
          />
        </>
      )}
      <nav>
        {[Home, CalendarDays, Plus, Repeat2, ChartNoAxesColumn].map((I, i) =>
          i === 2 ? (
            <button
              key="add"
              disabled={!live}
              className="fab"
              aria-label="Add shared transaction"
              onClick={() => edit({ kind: "Expense" })}
            >
              <Plus />
            </button>
          ) : (
            <button
              key={i}
              className={page === pages[i] ? "chosen" : ""}
              onClick={() => navigate(pages[i])}
            >
              <I size={21} />
              {pages[i]}
            </button>
          ),
        )}
      </nav>
      {draft && live && (
        <Sheet
          title={draft.item ? "Edit " + draft.kind : "New " + draft.kind}
          close={() => edit(undefined)}
        >
          <Editor
            {...{ draft, book, actor, save }}
            close={() => edit(undefined)}
          />
        </Sheet>
      )}
    </>
  );
}
