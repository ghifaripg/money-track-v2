import { Workspace, Switcher, startShared } from "./our/Workspace";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useState,
  type ReactNode,
} from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  Home,
  Plus,
  Repeat2,
  ChartNoAxesColumn,
  CalendarDays,
  Eye,
  EyeOff,
  Settings2,
  ChevronLeft,
  ArrowUpRight,
  ArrowRightLeft,
  ChevronRight,
  LockKeyhole,
} from "lucide-react";
import { format, parseISO } from "date-fns";
import { motion, useReducedMotion } from "motion/react";
import {
  balance,
  cycle,
  flow,
  shift,
  stamp,
  today,
  totals,
  currencies,
  type Category,
  type Data,
  type Entry,
  type Plan,
  type Wallet,
} from "./domain";
import { PlanForm } from "./PlanForm";
import { PlanDetail, PlanList, Recurring } from "./Recurring";
import { active, due, processDue } from "./schedule";
import { Sheet, Icon, Money } from "./ui";
import { CategoryForm, EntryForm, Reconcile, WalletForm } from "./forms";
import type { Commit } from "./main";
import { Calendar } from "./Calendar";
import { History } from "./History";
import type { Key } from "./storage";
const paths = [
  "Home",
  "Calendar",
  "Recurring",
  "Insights",
  "Wallets",
  "History",
  "Categories",
  "Settings",
];
const nice = (s: string) => format(parseISO(s), "d MMM yyyy");
export function Dashboard({
  session,
  commit,
  settings,
}: {
  settings: ReactNode;
  session: { data: Data; k?: Key; rev: number };
  commit: Commit;
}) {
  const { data: d } = session,
    p = d.prefs,
    [currency, switchCurrency] = useState<typeof p.currency>(),
    c = currency || p.currency,
    now = today(p.zone),
    go = useNavigate(),
    loc = useLocation(),
    reduce = useReducedMotion();
  const page = paths.find((x) => "/" + x === loc.pathname) || "Home",
    home = page === "Home";
  useEffect(() => switchCurrency(undefined), [p.currency]);
  const [popup, show] = useState<{ title: string; body: ReactNode }>(),
    [filter, setFilter] = useState(""),
    [undo, remember] = useState<Entry>(),
    [period, select] = useState("Payday cycle"),
    [from, setFrom] = useState(cycle(now, p.payday).start),
    [to, setTo] = useState(now),
    [, refresh] = useState(0);
  const close = () => show(undefined);
  function open(title: string, body: ReactNode) {
    show({ title, body });
  }
  async function write(next: Data) {
    await commit(processDue(next, now));
    close();
    remember(undefined);
  }
  function act(next: Data) {
    write(next).catch((e) => alert(e.message));
  }
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
    show(undefined);
  }, [loc.pathname]);
  useEffect(() => {
    function run() {
      if (document.hidden) return;
      refresh((x) => x + 1);
      if (popup) return;
      try {
        const next = processDue(d, today(p.zone));
        if (next !== d) commit(next).catch((e) => alert(e.message));
      } catch (e) {
        alert(String(e));
      }
    }
    run();
    document.addEventListener("visibilitychange", run);
    const timer = setInterval(run, 60000);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", run);
    };
  }, [d, popup, p.zone, commit]);
  const [shared, setShared] = useState(startShared),
    [notice, notify] = useState("");
  const exit = useCallback((message = "") => {
    sessionStorage.removeItem("our-mode");
    setShared(false);
    notify(message);
  }, []);
  if (shared)
    return <Workspace local={{ data: d, k: session.k, commit }} exit={exit} />;
  const view = { ...d, prefs: { ...p, currency: c } };
  const wallets = d.wallets.filter((w) => !w.archived);
  const wallet = (id: string) => d.wallets.find((w) => w.id === id)!;
  const category = (id?: string) => d.categories.find((x) => x.id === id);
  const all = d.entries
    .filter((x) => x.currency === c)
    .sort((a, b) =>
      (b.date + (b.time || "") + b.createdAt).localeCompare(
        a.date + (a.time || "") + a.createdAt,
      ),
    );
  const current = cycle(now, p.payday),
    previous = cycle(now, p.payday, -1);
  const range =
    period === "Custom"
      ? { start: from, end: shift(to, 1) }
      : period === "Calendar month"
        ? cycle(now, 1)
        : period === "Previous cycle"
          ? previous
          : current;
  const list = all.filter((t) => t.date >= range.start && t.date < range.end),
    funds = totals(d, c);
  const money = (n: number, cur = c) => <Money n={n} c={cur} />;
  const walletEdit = (w?: Wallet) =>
    open(
      w ? "Edit wallet" : "New wallet",
      <WalletForm
        d={view}
        item={w}
        save={async (item) =>
          write({
            ...d,
            wallets: w
              ? d.wallets.map((x) => (x.id === w.id ? item : x))
              : [...d.wallets, item],
          })
        }
      />,
    );
  function needWallet() {
    open(
      "Your first wallet",
      <>
        <p>Create a wallet to record payments.</p>
        <button className="primary" onClick={() => walletEdit()}>
          Add wallet
        </button>
      </>,
    );
  }
  async function saveEntry(t: Entry) {
    await write({
      ...d,
      entries: [...d.entries.filter((x) => x.id !== t.id), t],
    });
  }
  function edit(
    t?: Entry,
    options: {
      from?: string;
      date?: string;
      kind?: Entry["type"];
      refund?: Entry;
    } = {},
  ) {
    if (!wallets.length && !t && !options.refund) return needWallet();
    const existing = t && d.entries.some((x) => x.id === t.id);
    open(
      existing ? "Edit transaction" : "New transaction",
      <>
        <EntryForm
          key={t?.id || options.kind}
          d={view}
          item={t}
          save={saveEntry}
          {...options}
        />
        {existing && (
          <div className="actions">
            {!t.related && (
              <button
                onClick={() =>
                  edit({
                    ...t,
                    ...stamp(),
                    occurrence: undefined,
                    personalShare: undefined,
                  })
                }
              >
                Duplicate
              </button>
            )}
            {t.type === "Expense" && (
              <button
                onClick={() => edit(undefined, { kind: "Refund", refund: t })}
              >
                Refund
              </button>
            )}
            <button
              className="danger"
              onClick={async () => {
                if (
                  confirm(
                    "Delete this transaction? Scheduled charges will stay processed.",
                  )
                ) {
                  try {
                    await write({
                      ...d,
                      entries: d.entries.filter((x) => x.id !== t.id),
                    });
                    remember(t);
                  } catch (e) {
                    alert(String(e));
                  }
                }
              }}
            >
              Delete
            </button>
          </div>
        )}
      </>,
    );
  }
  function rows(items: Entry[]) {
    return items.length ? (
      <section className="surface">
        {items.map((t) => {
          const cat = category(t.category),
            positive = ["Income", "Refund", "Adjustment +"].includes(t.type);
          return (
            <button key={t.id} className="item" onClick={() => edit(t)}>
              {cat ? (
                <Icon item={cat} />
              ) : (
                <span className="badge">
                  <ArrowRightLeft size={20} />
                </span>
              )}
              <span className="grow">
                <b>{t.notes || cat?.name || t.type}</b>
                <small>
                  {wallet(t.source).name}
                  {t.destination
                    ? " → " + wallet(t.destination).name
                    : " · " + (cat?.name || t.type)}{" "}
                  · {format(parseISO(t.date), "d MMM")}
                </small>
              </span>
              <b className={positive ? "plus" : ""}>
                {p.privacy || t.destination ? "" : positive ? "+" : "−"}
                {money(t.amount, t.currency)}
              </b>
            </button>
          );
        })}
      </section>
    ) : (
      <p className="empty">No transactions here yet.</p>
    );
  }
  function history(w?: Wallet) {
    setFilter(w?.id || "");
    if (w) switchCurrency(w.currency);
    go("/History");
  }
  function walletDetails(w: Wallet) {
    open(
      w.name,
      <>
        <p>
          {w.type} · {w.currency} ·{" "}
          {w.include && !w.archived ? "Included" : "Excluded"} from totals
        </p>
        <h2>{money(balance(w, d.entries), w.currency)}</h2>
        <p>
          Opened {nice(w.date)} · {money(w.opening, w.currency)}
        </p>
        {w.limit !== undefined && <p>Limit {money(w.limit, w.currency)}</p>}
        <div className="actions">
          <button onClick={() => walletEdit(w)}>Edit wallet</button>
          <button onClick={() => history(w)}>History</button>
          {!w.archived && (
            <>
              <button
                onClick={() =>
                  edit(undefined, { from: w.id, kind: "Transfer" })
                }
              >
                Transfer
              </button>
              <button
                onClick={() =>
                  open(
                    "Reconcile",
                    <Reconcile item={w} d={d} save={saveEntry} />,
                  )
                }
              >
                Reconcile
              </button>
            </>
          )}
          <button
            onClick={() => {
              if (
                !w.archived &&
                d.plans.some((x) => x.source === w.id && !x.cancelled)
              )
                return alert(
                  "Move recurring payments to another wallet first.",
                );
              if (
                w.archived ||
                confirm("Archive this wallet and exclude it from totals?")
              )
                act({
                  ...d,
                  wallets: d.wallets.map((x) =>
                    x === w ? { ...x, archived: !x.archived } : x,
                  ),
                });
            }}
          >
            {w.archived ? "Restore" : "Archive"}
          </button>
        </div>
        {rows(
          d.entries
            .filter((x) => x.source === w.id || x.destination === w.id)
            .slice(-5)
            .reverse(),
        )}
      </>,
    );
  }
  function walletList(items: Wallet[]) {
    return items.length ? (
      <section className="surface">
        {items.map((w) => (
          <button key={w.id} className="item" onClick={() => walletDetails(w)}>
            <Icon item={w} />
            <span className="grow">
              <b>{w.name}</b>
              <small>
                {w.archived ? "Archived" : w.type}
                {!w.include ? " · Excluded" : ""}
              </small>
            </span>
            {money(balance(w, d.entries), w.currency)}
            <ChevronRight size={16} />
          </button>
        ))}
      </section>
    ) : (
      <button className="empty wide" onClick={() => walletEdit()}>
        + Add a wallet
      </button>
    );
  }
  function catEdit(item?: Category) {
    open(
      item ? "Edit category" : "New category",
      <>
        <CategoryForm
          item={item}
          d={d}
          save={async (i) =>
            write({
              ...d,
              categories: item
                ? d.categories.map((x) => (x === item ? i : x))
                : [...d.categories, i],
            })
          }
        />
        {item && (
          <button
            className="wide"
            onClick={() => {
              if (
                !item.archived &&
                !d.categories.some(
                  (x) => x !== item && x.type === item.type && !x.archived,
                )
              )
                return alert("Keep one active category.");
              act({
                ...d,
                categories: d.categories.map((x) =>
                  x === item ? { ...x, archived: !x.archived } : x,
                ),
              });
            }}
          >
            {item.archived ? "Restore" : "Archive"}
          </button>
        )}
      </>,
    );
  }
  function planEdit(item?: Plan) {
    if (!wallets.length && !item) return needWallet();
    function editor() {
      open(
        item ? "Edit payment" : "New payment",
        <PlanForm
          d={view}
          now={now}
          p={item}
          save={async (x) =>
            write({
              ...d,
              plans: item
                ? d.plans.map((v) => (v.id === x.id ? x : v))
                : [...d.plans, x],
            })
          }
        />,
      );
    }
    if (item)
      open(
        item.name,
        <PlanDetail d={d} p={item} now={now} write={write} edit={editor} />,
      );
    else editor();
  }
  const upcoming = d.plans
    .filter((p) => active(p) && wallet(p.source).currency === c)
    .sort((a, b) => due(a).localeCompare(due(b)));
  function summary(entries: Entry[]) {
    const f = flow(entries);
    return (
      <div className="stats">
        {[
          ["Income", f.income],
          ["Expenses", f.expense],
          ["Net flow", f.net],
        ].map(([label, n]) => (
          <div key={label}>
            <small>{label}</small>
            {money(Number(n))}
          </div>
        ))}
      </div>
    );
  }
  const periodControl = (
    <>
      <div className="row period">
        <select
          aria-label="Period"
          value={period}
          onChange={(e) => select(e.target.value)}
        >
          {["Payday cycle", "Calendar month", "Previous cycle", "Custom"].map(
            (v) => (
              <option key={v}>{v}</option>
            ),
          )}
        </select>
        <small>
          {format(parseISO(range.start), "d MMM")} –{" "}
          {format(parseISO(shift(range.end, -1)), "d MMM yy")}
        </small>
      </div>
      {period === "Custom" && (
        <div className="pair">
          <label>
            From
            <input
              type="date"
              value={from}
              max={to}
              onChange={(e) => {
                if (e.target.value && e.target.validity.valid)
                  setFrom(e.target.value);
              }}
            />
          </label>
          <label>
            Through
            <input
              type="date"
              value={to}
              min={from}
              onChange={(e) => {
                if (e.target.value && e.target.validity.valid)
                  setTo(e.target.value);
              }}
            />
          </label>
        </div>
      )}
    </>
  );
  return (
    <main className="app">
      <Switcher
        shared={false}
        toggle={(value) => {
          if (value) {
            sessionStorage.setItem("our-mode", "on");
            setShared(true);
          }
        }}
      />
      {notice && <p role="status">{notice}</p>}
      <header className="row">
        {home ? (
          <img width="39" height="39" src="/192.png" alt="Personal Tracker" />
        ) : (
          <button aria-label="Home" onClick={() => go("/Home")}>
            <ChevronLeft />
          </button>
        )}
        <div className="grow">
          {home ? (
            <>
              <small>{format(parseISO(now), "EEEE, d MMMM")}</small>
              <h2>Hello, {p.name}</h2>
            </>
          ) : (
            <h2>{page}</h2>
          )}
        </div>
        {new Set([c, ...d.wallets.map((w) => w.currency)]).size > 1 && (
          <select
            aria-label="Report currency"
            value={c}
            onChange={(e) => switchCurrency(e.target.value as typeof c)}
          >
            {currencies.map((cur) => (
              <option key={cur}>{cur}</option>
            ))}
          </select>
        )}
        <button
          aria-label="Privacy mode"
          aria-pressed={p.privacy}
          onClick={() => act({ ...d, prefs: { ...p, privacy: !p.privacy } })}
        >
          {p.privacy ? <EyeOff /> : <Eye />}
        </button>
        {session.k && (
          <button aria-label="Lock" onClick={() => location.reload()}>
            <LockKeyhole />
          </button>
        )}
        <button aria-label="Settings" onClick={() => go("/Settings")}>
          <Settings2 />
        </button>
      </header>
      <motion.article
        key={page}
        initial={reduce ? false : { opacity: 0, y: 5 }}
        animate={{ opacity: 1, y: 0 }}
      >
        {home && (
          <>
            <div className="hero">
              <small>Available balance · {c}</small>
              <h1>{money(funds.liquid)}</h1>
              <button onClick={() => go("/Wallets")}>
                View wallets <ArrowUpRight size={16} />
              </button>
            </div>
            {periodControl}
            {summary(list)}
            <div className="pay">
              <div className="row">
                <b>
                  Payday in {current.days} day{current.days !== 1 ? "s" : ""}
                </b>
                <small>{nice(current.end)}</small>
              </div>
              {p.salary !== undefined && c === p.currency && (
                <small>Expected · {money(p.salary)}</small>
              )}
              <progress
                max={current.length}
                value={current.length - current.days}
              />
            </div>
            <div className="row">
              <h2>Wallets</h2>
              <button onClick={() => go("/Wallets")}>See all</button>
            </div>
            {walletList(wallets.filter((w) => w.currency === c).slice(0, 3))}
            <div className="row">
              <h2>Recent activity</h2>
              <button onClick={() => history()}>History</button>
            </div>
            {rows(list.slice(0, 5))}
            <div className="row">
              <h2>Upcoming</h2>
              <button onClick={() => go("/Recurring")}>Manage</button>
            </div>
            <PlanList
              d={view}
              items={upcoming.slice(0, 3)}
              now={now}
              manage={planEdit}
            />
          </>
        )}
        {page === "Wallets" && (
          <>
            <section className="surface pad">
              {Object.entries(funds).map(([key, n], i) => (
                <div className="row" key={key}>
                  {
                    [
                      "Liquid balance",
                      "Total assets",
                      "Liabilities",
                      "Net worth",
                    ][i]
                  }
                  {money(n)}
                </div>
              ))}
            </section>
            <button className="primary" onClick={() => walletEdit()}>
              Add wallet
            </button>
            {walletList(d.wallets)}
          </>
        )}
        {page === "History" && (
          <History
            key={c}
            initial={filter}
            entries={all}
            d={view}
            rows={rows}
          />
        )}
        {page === "Settings" && (
          <>
            <button className="item" onClick={() => go("/Wallets")}>
              Wallets
              <ChevronRight />
            </button>
            <button className="item" onClick={() => go("/Categories")}>
              Categories
              <ChevronRight />
            </button>
            <button className="item" onClick={() => history()}>
              Transaction history
              <ChevronRight />
            </button>
            {settings}
          </>
        )}
        {page === "Categories" && (
          <>
            <button className="primary" onClick={() => catEdit()}>
              New category
            </button>
            {d.categories.map((x) => (
              <button className="item" key={x.id} onClick={() => catEdit(x)}>
                <Icon item={x} />
                {x.name}
                <small>
                  {x.type}
                  {x.archived ? " · Archived" : ""}
                </small>
              </button>
            ))}
          </>
        )}
        {page === "Recurring" && (
          <Recurring d={view} now={now} manage={planEdit} />
        )}
        {page === "Calendar" && (
          <Calendar
            manage={planEdit}
            d={view}
            now={now}
            entries={all}
            rows={rows}
            summary={summary}
            add={(date) => edit(undefined, { date })}
          />
        )}
        {page === "Insights" && (
          <>
            {periodControl}
            {summary(list)}
            <h2>Spending by category</h2>
            {d.categories
              .filter((x) => x.type === "Expense")
              .map((x) => {
                const n = flow(list.filter((t) => t.category === x.id)).expense;
                return n ? (
                  <div className="pay" key={x.id}>
                    <div className="row">
                      {x.name}
                      {money(n)}
                    </div>
                    <progress
                      value={Math.max(0, n)}
                      max={Math.max(n, flow(list).expense, 1)}
                    />
                  </div>
                ) : null;
              })}
            <h2>Previous payday cycle</h2>
            {summary(
              all.filter(
                (t) => t.date >= previous.start && t.date < previous.end,
              ),
            )}
            <div className="row">
              <h2>Activity</h2>
              <button onClick={() => history()}>History</button>
            </div>
            {rows(list)}
          </>
        )}
      </motion.article>
      <nav>
        {[Home, CalendarDays, Plus, Repeat2, ChartNoAxesColumn].map((I, i) => {
          const title = paths[i > 2 ? i - 1 : i];
          return i === 2 ? (
            <button
              aria-label="Add transaction"
              className="fab"
              key="add"
              onClick={() => edit()}
            >
              <Plus size={28} />
            </button>
          ) : (
            <NavLink
              key={title}
              to={"/" + title}
              className={page === title ? "chosen" : ""}
            >
              <I size={22} />
              {title}
            </NavLink>
          );
        })}
      </nav>
      {undo && (
        <div className="toast">
          Transaction deleted
          <button onClick={() => act({ ...d, entries: [...d.entries, undo] })}>
            Undo
          </button>
          <button onClick={() => remember(undefined)}>Dismiss</button>
        </div>
      )}
      {popup && (
        <Sheet key={popup.title} title={popup.title} close={close}>
          {popup.body}
        </Sheet>
      )}
    </main>
  );
}
