import { useEffect, useRef, useState, type ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  Hourglass,
  CalendarPlus,
} from "lucide-react";
import { format, parseISO, getDay } from "date-fns";
import { anchor, shift, type Data, type Entry, type Plan } from "./domain";
import { scheduled, expenses, type Bill } from "./schedule";
import { Money, Icon } from "./ui";
import "./calendar.css";

type Props = {
  shared?: "active" | "archive";
  d: Data;
  now: string;
  entries: Entry[];
  rows: (a: Entry[]) => ReactNode;
  summary: (a: Entry[]) => ReactNode;
  add: (day: string) => void;
  manage: (p?: Plan) => void;
};
const nice = (s: string, pattern: string) => format(parseISO(s), pattern);
export function service(p: Plan) {
  return {
    icon: p.icon ?? (p.kind === "Income" ? "Coins" : "Receipt"),
    color: p.color ?? "#537860",
  };
}
export function Calendar({
  shared,
  d,
  now,
  entries,
  rows,
  summary,
  add,
  manage,
}: Props) {
  const [date, setDate] = useState(now),
    [turn, setTurn] = useState<{ old: string; forward: boolean }>(),
    [detail, show] = useState(false),
    [sort, setSort] = useState("Date");
  const touch = useRef([0, 0]),
    guard = useRef(false),
    reduce = useReducedMotion(),
    displayDate = turn?.old ?? date,
    month = displayDate.slice(0, 7),
    c = d.prefs.currency;
  const wallet = (p: Plan) => d.wallets.find((w) => w.id === p.source)!;
  const scoped = {
    ...d,
    plans: d.plans.filter((p) => wallet(p).currency === c),
  };
  const bills = scheduled(scoped, month);
  const selected = entries.filter((t) => t.date === date);
  const list = bills.filter((b) => !detail || b.date === date);
  if (sort === "Amount") list.sort((a, b) => b.amount - a.amount);
  if (sort === "Name") list.sort((a, b) => a.p.name.localeCompare(b.p.name));
  useEffect(() => {
    if (!turn) return;
    const t = setTimeout(() => {
      guard.current = false;
      setTurn(undefined);
    }, 690);
    return () => clearTimeout(t);
  }, [turn]);
  function jump(next: string, open = false) {
    if (guard.current || next < "1000-01-01" || next > "9998-12-31") return;
    if (!next.startsWith(month) && !reduce) {
      guard.current = true;
      setTurn({ old: date, forward: next > date });
    }
    show(open);
    setDate(next);
  }
  function step(i: number) {
    jump(anchor(date, 1, i));
  }
  const current = month === now.slice(0, 7);
  function page(focus: string, back = false) {
    const m = focus.slice(0, 7),
      start = m + "-01",
      first = shift(start, -((getDay(parseISO(start)) + 6) % 7));
    const charges = m === month ? bills : scheduled(scoped, m);
    return (
      <div
        className={"leaf " + (back ? "turning" : "")}
        inert={back}
        aria-hidden={back}
      >
        <div className="monthbar">
          <label className="month">
            {nice(start, "MMMM")} <span>{m.slice(0, 4)}</span>
            {!back && (
              <input
                aria-label="Choose month"
                onClick={(e) => {
                  try {
                    e.currentTarget.showPicker?.();
                  } catch {
                    /* use native picker */
                  }
                }}
                type="month"
                min="1000-01"
                max="9998-12"
                value={m}
                onChange={(e) => {
                  if (/^\d{4}-(0[1-9]|1[012])$/.test(e.target.value))
                    jump(e.target.value + "-01");
                }}
              />
            )}
          </label>
          <button aria-label="Previous month" onClick={() => step(-1)}>
            <ChevronLeft size={21} />
          </button>
          <button aria-label="Next month" onClick={() => step(1)}>
            <ChevronRight size={21} />
          </button>
        </div>
        <div className="grid7">
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((s) => (
            <small key={s}>{s}</small>
          ))}
          {Array.from({ length: 42 }, (_, i) => {
            const day = shift(first, i),
              n = Number(day.slice(-2));
            if (!day.startsWith(m))
              return (
                <span key={day} className="outside" aria-hidden>
                  {n}
                </span>
              );
            const events = entries.filter((t) => t.date === day),
              onDay = charges.filter((b) => b.date === day),
              payday = day === anchor(start, d.prefs.payday);
            const paidPlan = events
              .find((t) => t.occurrence)
              ?.occurrence?.split("/")[0];
            const servicePlan =
              onDay[0]?.p ?? scoped.plans.find((p) => p.id === paidPlan);
            const signals =
              [
                events.some((t) => t.type === "Income" || t.type === "Refund")
                  ? "+"
                  : "",
                events.some((t) => t.type === "Expense") ? "−" : "",
                payday ? (shared ? "C" : "P") : "",
              ].join("") || (events.length ? "•" : "");
            return (
              <button
                key={day}
                aria-label={[
                  day,
                  payday ? (shared ? "cycle start" : "payday") : "",
                  ...onDay.map(
                    (b) =>
                      b.p.name + (b.trial ? " trial expiry" : " scheduled"),
                  ),
                  events.length + " transactions",
                ].join(" ")}
                aria-current={day === now ? "date" : undefined}
                aria-pressed={day === focus && (detail || focus === now)}
                onClick={() => jump(day, true)}
              >
                {servicePlan ? (
                  <span className="sticker">
                    <Icon item={service(servicePlan)} />
                    <b>{n}</b>
                    {onDay.length > 1 && <i>+{onDay.length - 1}</i>}
                    {onDay.some((b) => b.trial) && <Hourglass size={12} />}
                  </span>
                ) : (
                  <span className="numeral">{n}</span>
                )}
                {signals && <span className="signals">{signals}</span>}
              </button>
            );
          })}
        </div>
      </div>
    );
  }
  const total = expenses(bills);
  function line({ p, date: day, amount, trial }: Bill) {
    return (
      <button
        key={p.id + day + trial}
        className="item"
        disabled={shared === "archive"}
        onClick={() => manage(p)}
      >
        <Icon item={service(p)} />
        <span className="grow">
          <b>{p.name}</b>
          <small>
            {trial
              ? "Trial ends · "
              : day < now
                ? "Overdue · "
                : day === now
                  ? "Today · "
                  : ""}
            {nice(day, "EEE, d MMM")} · {wallet(p).name}
          </small>
        </span>
        {trial ? (
          <Hourglass size={19} />
        ) : (
          <b>
            {p.kind === "Income" ? "+" : ""}
            <Money n={amount} c={c} />
          </b>
        )}
      </button>
    );
  }
  return (
    <section className="planner">
      <motion.div
        key={month}
        className="monthTotal"
        aria-live="polite"
        initial={reduce ? false : { opacity: 0, y: 5 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{
          delay: 0,
          duration: reduce ? 0 : 0.23,
        }}
      >
        <Money n={total} c={c} />
        <small>
          {current
            ? "Remaining this month"
            : (month < now.slice(0, 7) ? "Unposted in " : "Due in ") +
              nice(displayDate, "MMMM")}{" "}
          · Expenses
        </small>
      </motion.div>
      <div
        className={
          "binding " + (turn ? (turn.forward ? "forward" : "backward") : "")
        }
        onTouchStart={(e) =>
          (touch.current = [e.touches[0].clientX, e.touches[0].clientY])
        }
        onTouchEnd={(e) => {
          const dx = touch.current[0] - e.changedTouches[0].clientX,
            dy = touch.current[1] - e.changedTouches[0].clientY;
          if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.3)
            step(dx > 0 ? 1 : -1);
        }}
      >
        <div className="rings" aria-hidden>
          {Array.from({ length: 12 }, (_, i) => (
            <i key={i} />
          ))}
        </div>
        {turn && !turn.forward ? page(turn.old) : page(date)}
        {turn && (
          <>
            {page(turn.forward ? turn.old : date, true)}
            <div className="curl" aria-hidden />
          </>
        )}
      </div>
      <div className="row keyline">
        <small>{shared ? "C Cycle" : "P Payday"}　+ In　− Out</small>
        <button onClick={() => jump(now, true)}>Today</button>
      </div>
      {detail ? (
        <>
          <div className="row">
            <h2>{nice(date, "EEEE, d MMM")}</h2>
            <button onClick={() => show(false)}>Full month</button>
          </div>
          {summary(selected)}
          {list.length > 0 && (
            <>
              <h3>Scheduled</h3>
              {list.map(line)}
            </>
          )}
          <div className="row">
            <h3>{shared ? "Shared events" : "Posted"}</h3>
            {shared !== "archive" && date <= now && (
              <button onClick={() => add(date)}>+ Add</button>
            )}
          </div>
          {rows(selected)}
        </>
      ) : (
        <>
          <div className="row">
            <h2>{month < now.slice(0, 7) ? "Unposted" : "Upcoming"}</h2>
            <label className="sorter">
              By {sort.toLowerCase()} <ChevronsUpDown size={14} />
              <select
                aria-label="Sort scheduled payments"
                value={sort}
                onChange={(e) => setSort(e.target.value)}
              >
                {["Date", "Amount", "Name"].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
          </div>
          {list.length ? (
            <div className="agenda">{list.map(line)}</div>
          ) : (
            <p className="empty">
              No scheduled payments in {nice(displayDate, "MMMM")}.
            </p>
          )}
          <button
            className="wide"
            disabled={shared === "archive"}
            onClick={() => manage()}
          >
            <CalendarPlus size={18} />
            Schedule payment
          </button>
          <details>
            <summary>
              {shared ? "Events" : "Posted"} in {nice(displayDate, "MMMM")}
            </summary>
            {summary(entries.filter((t) => t.date.startsWith(month)))}
          </details>
        </>
      )}
    </section>
  );
}
