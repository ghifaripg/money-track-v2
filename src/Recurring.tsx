import { differenceInCalendarDays, format, parseISO } from "date-fns";
import { Bell, Check, Pause, Play, ChevronRight } from "lucide-react";
import { useState } from "react";
import { parseAmount, ensure, shift, type Plan, type Data } from "./domain";
import { Amount, Form, get, Icon, Money, useUI } from "./ui";
import { service } from "./Calendar";
import {
  active,
  due,
  estimate,
  expenses,
  finished,
  paid,
  processDue,
  reimburse,
  reminders,
  resume,
  scheduled,
  share,
  sharedBalances,
  status,
  trialOpen,
} from "./schedule";
import "./recurring.css";
import { personalReminders, calendarNotices, ics } from "./reminders";
type Props = { d: Data; now: string; manage: (p?: Plan) => void };
const nice = (day: string) => format(parseISO(day), "d MMM yyyy");
function relative(date: string, now: string) {
  const days = differenceInCalendarDays(parseISO(date), parseISO(now));
  return days === 0
    ? "Today"
    : days < 0
      ? Math.abs(days) + "d overdue"
      : "In " + days + "d";
}
export function PlanList({ d, now, manage, items }: Props & { items: Plan[] }) {
  return items.length ? (
    <section className="surface">
      {items.map((p) => {
        const w = d.wallets.find((w) => w.id === p.source)!,
          date = due(p);
        return (
          <button className="item" key={p.id} onClick={() => manage(p)}>
            <Icon item={service(p)} />
            <span className="grow">
              <b>{p.name}</b>
              <small>
                {status(p, now)} · {w.name} · {p.frequency ?? "Monthly"}
              </small>
              {active(p) && (
                <small>
                  {relative(date, now)} · {nice(date)}
                </small>
              )}
            </span>
            <b>
              {p.kind === "Income" ? "+" : ""}
              <Money n={paid(p)} c={w.currency} />
            </b>
          </button>
        );
      })}
    </section>
  ) : (
    <p className="empty">No payments in this view.</p>
  );
}
export function Recurring({ d, now, manage }: Props) {
  const [filter, select] = useState("All"),
    c = d.prefs.currency;
  const plans = d.plans
    .filter((p) => d.wallets.some((w) => w.id === p.source && w.currency === c))
    .sort((a, b) => due(a).localeCompare(due(b)));
  const alerts = reminders(plans, now),
    last = localStorage.getItem("lastExportDay"),
    personal = personalReminders(d, now, last).filter(
      (e) => e.date <= shift(now, e.lead),
    ),
    events = calendarNotices({ ...d, plans }, now, last),
    count = alerts.length + personal.length;
  function download() {
    if (
      !confirm(
        "This readable calendar includes service names and dates. Your calendar provider may sync them. Export?",
      )
    )
      return;
    const url = URL.createObjectURL(
        new Blob([ics(events)], { type: "text/calendar;charset=utf-8" }),
      ),
      link = document.createElement("a");
    link.href = url;
    link.download = "personal-tracker.ics";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  const items = plans.filter(
    (p) =>
      filter === "All" ||
      (filter === "Active"
        ? active(p)
        : filter === "Trials"
          ? trialOpen(p) && active(p)
          : filter === "Shared"
            ? p.split
            : !active(p)),
  );
  const open = expenses(scheduled({ ...d, plans }, now.slice(0, 7)));
  return (
    <section className="recurring">
      <div className="estimate">
        <small>Personal cost · monthly average</small>
        <h1>
          <Money n={estimate(plans, 1)} c={c} />
        </h1>
        <div className="row">
          <span>Annual estimate</span>
          <Money n={estimate(plans, 12)} c={c} />
        </div>
        <div className="row">
          <span>Unposted this month</span>
          <Money n={open} c={c} />
        </div>
      </div>
      <details className="alerts" open={count > 0}>
        <summary>
          <Bell size={17} /> Reminders <span>{count}</span>
        </summary>
        {alerts.map(({ p, date, trial }) => (
          <button className="item" key={p.id + trial} onClick={() => manage(p)}>
            <Icon item={service(p)} />
            <span className="grow">
              <b>{p.name}</b>
              <small>
                {trial
                  ? "Trial ends"
                  : p.kind === "Income"
                    ? "Expected"
                    : "Due"}{" "}
                · {nice(date)}
              </small>
            </span>
            <b className={date < now ? "danger" : ""}>{relative(date, now)}</b>
          </button>
        ))}
        {personal.map((e) => (
          <div className="row price" key={e.id}>
            <b>{e.title}</b>
            <small>{relative(e.date, now)}</small>
          </div>
        ))}
        {!count && <p>No reminders right now.</p>}
        {events.length > 0 && (
          <details>
            <summary>Export calendar reminders</summary>
            <p>
              Includes the next upcoming event per enabled plan in {c}, trial
              expirations and enabled personal reminders. Open the downloaded
              .ics file in Apple Calendar and review the events before adding.
              Alarm support varies. Later changes require manual edits or
              re-export.
            </p>
            <button className="wide" onClick={download}>
              Download .ics
            </button>
          </details>
        )}
        <small>
          Reminders appear while this journal is open. Change payday and backup
          timing in Settings → Preferences.
        </small>
      </details>
      <div className="row">
        <h2>Your plans</h2>
        <select
          className="compact"
          aria-label="Filter plans"
          value={filter}
          onChange={(e) => select(e.target.value)}
        >
          {["All", "Active", "Trials", "Shared", "Inactive"].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </div>
      <button className="primary" onClick={() => manage()}>
        Add payment
      </button>
      <PlanList d={d} now={now} manage={manage} items={items} />
      <small>
        Estimates assume active renewals continue at their regular prices,
        including trials. Shared costs use your share. Unposted expenses use the
        amount you pay.
      </small>
    </section>
  );
}
export function PlanDetail({
  d,
  p,
  now,
  edit,
  write,
}: {
  d: Data;
  p: Plan;
  now: string;
  edit: () => void;
  write: (next: Data) => Promise<void>;
}) {
  const wallet = d.wallets.find((w) => w.id === p.source)!,
    c = wallet.currency,
    date = due(p),
    hidden = useUI((s) => s.hidden);
  const money = (n: number) => <Money n={n} c={c} />;
  function change(next: Plan) {
    return write({
      ...d,
      plans: d.plans.map((x) =>
        x.id === p.id ? { ...next, updatedAt: new Date().toISOString() } : x,
      ),
    });
  }
  async function run(action: () => Promise<void>) {
    try {
      await action();
    } catch (e) {
      alert(e instanceof Error ? e.message : "Save failed.");
    }
  }
  const latest = p.prices?.at(-1),
    shared = sharedBalances(d, p);
  return (
    <section className="planDetail">
      <div className="line">
        <Icon item={service(p)} />
        <span>
          <b>
            {p.kind ?? "Subscription"} · {status(p, now)}
          </b>
          <small>
            {wallet.name} · {p.mode} · {p.frequency ?? "Monthly"}{" "}
            {p.interval ?? ""}
          </small>
        </span>
      </div>
      <h1>{money(p.amount)}</h1>
      {active(p) && (
        <div className="row">
          <span>
            {p.kind === "Income" ? "Expected" : "Next payment"} · {nice(date)}
            <small>{relative(date, now)}</small>
          </span>
          {money(paid(p))}
        </div>
      )}
      {p.end && <p>Ends {nice(p.end)}</p>}
      {p.trial && (
        <div className="notice">
          <b className={trialOpen(p) && p.trial.expires <= now ? "danger" : ""}>
            Trial {nice(p.start)} – {nice(p.trial.expires)}
          </b>
          {trialOpen(p) && (
            <p>
              {p.trial.expires <= now
                ? "Trial expired"
                : relative(p.trial.expires, now) + " until expiration"}{" "}
              · First charge {money(p.trial.firstPrice)}
            </p>
          )}
          {trialOpen(p) && active(p) && (
            <button
              onClick={() =>
                run(() =>
                  change({ ...p, trial: { ...p.trial!, converted: true } }),
                )
              }
            >
              Convert to active
            </button>
          )}
        </div>
      )}
      {p.notes && <p>{p.notes}</p>}
      {active(p) && date <= now && (
        <div className="actions">
          {p.mode !== "Reminder" && (
            <button onClick={() => run(() => write(processDue(d, now, p.id)))}>
              <Check size={17} />
              Post due
            </button>
          )}
          <button
            onClick={() => {
              if (confirm("Advance past this date without posting?"))
                void run(() => write(processDue(d, now, p.id, true)));
            }}
          >
            {p.mode === "Reminder" ? "Dismiss" : "Skip once"}
          </button>
        </div>
      )}
      {!p.cancelled && (
        <div className="actions">
          <button onClick={edit}>Edit payment</button>
          {!finished(p) && (
            <>
              <button
                onClick={() =>
                  run(() =>
                    change(p.paused ? resume(p, now) : { ...p, paused: true }),
                  )
                }
              >
                {p.paused ? (
                  <>
                    <Play size={15} /> Resume from today
                  </>
                ) : (
                  <>
                    <Pause size={15} /> Pause
                  </>
                )}
              </button>
              <button
                className="danger"
                onClick={() => {
                  if (
                    confirm(
                      "Cancel this schedule? Posted transactions will be kept.",
                    )
                  )
                    void run(() => change({ ...p, cancelled: true }));
                }}
              >
                Cancel plan
              </button>
            </>
          )}
        </div>
      )}
      {p.split && (
        <div className="notice">
          <b>Shared by {p.split.parts.length} people</b>
          <div className="row">Your share {money(share(p))}</div>
          <div className="row">You pay {money(p.split.paid)}</div>
          {p.split.paid < share(p) && (
            <div className="row">
              Your unpaid share {money(share(p) - p.split.paid)}
            </div>
          )}
        </div>
      )}
      {shared.map(({ x, received, outstanding }) => (
        <details key={x.id}>
          <summary>
            {nice(x.date)} · Outstanding {money(outstanding)}
          </summary>
          <div className="row">Paid {money(x.amount)}</div>
          <div className="row">Personal share {money(x.personalShare!)}</div>
          <div className="row">Reimbursed {money(received)}</div>
          {outstanding > 0 && (
            <Form
              label="Record reimbursement"
              submit={async (f) => {
                const amount = parseAmount(get(f, "returned"), c);
                ensure(
                  amount > 0 && amount <= outstanding,
                  "Check outstanding amount.",
                );
                await write({
                  ...d,
                  entries: [...d.entries, reimburse(x, amount, now)],
                });
              }}
            >
              <Amount
                name="returned"
                label="Received today"
                c={c}
                n={outstanding}
              />
            </Form>
          )}
        </details>
      ))}
      {latest && (
        <>
          <h2>Price history</h2>
          <p>
            Previously {money(latest.old)}{" "}
            {!hidden &&
              " · " + ((latest.amount / latest.old - 1) * 100).toFixed(1) + "%"}
          </p>
          {p
            .prices!.slice()
            .reverse()
            .map((v, i) => (
              <div className="price" key={i}>
                <small>
                  {nice(v.date)} · {v.reason}
                </small>
                {money(v.old)} → {money(v.amount)}
              </div>
            ))}
        </>
      )}
      <h2>Posted history</h2>
      {!d.entries.some((x) => x.occurrence?.startsWith(p.id + "/")) && (
        <p>No payments posted yet.</p>
      )}
      {d.entries
        .filter((x) => x.occurrence?.startsWith(p.id + "/"))
        .reverse()
        .map((x) => (
          <div className="row price" key={x.id}>
            {nice(x.date)}
            <Money n={x.amount} c={x.currency} />
          </div>
        ))}
      <button
        className="wide"
        onClick={() => document.querySelector("dialog")?.scrollTo({ top: 0 })}
      >
        Back to top <ChevronRight size={16} />
      </button>
    </section>
  );
}
