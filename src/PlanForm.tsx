import { useState } from "react";
import {
  ensure,
  parseAmount,
  stamp,
  frequencies,
  kinds,
  raw,
  type Plan,
  type Data,
} from "./domain";
import { Amount, Form, get, Icon, iconNames, Select } from "./ui";
import { equalParts, priceChange, origin, active } from "./schedule";
import { service } from "./Calendar";
export function PlanForm({
  d,
  p,
  now,
  save,
}: {
  d: Data;
  p?: Plan;
  now: string;
  save: (x: Plan) => Promise<void>;
}) {
  const wallets = d.wallets.filter((w) => !w.archived),
    old = wallets.find((w) => w.id === p?.source);
  const [source, set] = useState(
    old?.id ??
      wallets.find((w) => w.currency === d.prefs.currency)?.id ??
      wallets[0].id,
  );
  const [kind, choose] = useState<Plan["kind"]>(p?.kind ?? "Subscription"),
    [freq, frequency] = useState<Plan["frequency"]>(p?.frequency ?? "Monthly");
  const [trial, trialSet] = useState(!!p?.trial),
    [shared, sharing] = useState(!!p?.split),
    [equal, split] = useState(p?.split?.equal ?? true);
  const [icon, pick] = useState(p ? service(p).icon : "Music"),
    [color, tint] = useState(p ? service(p).color : "#47795c");
  const w = wallets.find((w) => w.id === source)!,
    c = w.currency,
    income = kind === "Income",
    isTrial = trial && !income,
    isShared = shared && !income;
  const fixed = !!p && p.cursor > 0;
  return (
    <Form
      label="Save payment"
      submit={async (f) => {
        const amount = parseAmount(get(f, "amount"), c),
          start = get(f, "start"),
          first = get(f, "first") || start;
        ensure(
          first >= w.date && first >= start,
          "First payment must be on or after the wallet opening and start dates.",
        );
        ensure(amount > 0, "Enter a positive price.");
        let config: Plan["split"];
        if (isShared) {
          const count = Number(get(f, "count")),
            parts = equal
              ? equalParts(amount, count)
              : get(f, "parts")
                  .split(";")
                  .map((v) => parseAmount(v, c));
          ensure(parts.length === count, "Enter one amount per person.");
          config = { parts, paid: parseAmount(get(f, "paid"), c), equal };
        }
        const test = isTrial
          ? {
              expires: get(f, "expires"),
              firstPrice: get(f, "initial")
                ? parseAmount(get(f, "initial"), c)
                : amount,
              converted: p?.trial?.converted ?? false,
            }
          : undefined;
        if (
          test &&
          get(f, "mode") === "Automatic" &&
          !test.converted &&
          !confirm(
            "Post the first charge automatically on or after " +
              first +
              " and continue renewing?",
          )
        )
          return;
        const next: Plan = {
          ...(p ?? stamp()),
          name: get(f, "name"),
          icon,
          color,
          source,
          kind,
          amount,
          category: get(f, "category"),
          frequency: freq,
          interval: Number(get(f, "interval")) || undefined,
          start,
          first,
          end: get(f, "end") || undefined,
          mode: get(f, "mode") as Plan["mode"],
          notes: get(f, "notes"),
          reminder: get(f, "lead") === "" ? null : Number(get(f, "lead")),
          paused: p?.paused ?? false,
          cursor: p?.cursor ?? 0,
          trial: test,
          split: config,
          prices: p
            ? priceChange(p, amount, now, c, get(f, "reason"))
            : undefined,
          updatedAt: new Date().toISOString(),
        };
        if (
          (p?.mode !== "Automatic" ||
            origin(p) !== first ||
            p.frequency !== freq) &&
          next.mode === "Automatic" &&
          !test &&
          first < now &&
          active(next) &&
          !confirm("Post all missed payments from " + first + " through today?")
        )
          return;
        await save(next);
      }}
    >
      <label>
        Payment name
        <input
          name="name"
          required
          maxLength={80}
          defaultValue={p?.name}
          placeholder="Service or payer"
        />
      </label>
      <div className="pair">
        <Select
          label="Type"
          name="kind"
          values={p ? [kind!] : kinds}
          value={kind}
          change={(v) => choose(v as Plan["kind"])}
        />
        <Select
          label="Wallet"
          name="wallet"
          values={wallets
            .filter((x) => !old || x.currency === old.currency)
            .map((x) => [x.id, x.name])}
          value={source}
          change={set}
        />
      </div>
      <Amount key={c} c={c} n={p?.amount} />
      <Select
        key={income ? "in" : "out"}
        name="category"
        label={income ? "Income category" : "Expense category"}
        values={d.categories
          .filter(
            (x) =>
              x.type === (income ? "Income" : "Expense") &&
              (!x.archived || x.id === p?.category),
          )
          .map((x) => [x.id, x.name])}
        value={p?.category}
      />
      <div className="pair">
        <Select
          label="Frequency"
          name="frequency"
          values={fixed ? [freq!] : frequencies}
          value={freq}
          change={(v) => frequency(v as Plan["frequency"])}
        />
        <Select
          label="Recording"
          name="mode"
          values={["Manual", "Automatic", "Reminder"]}
          value={p?.mode}
        />
      </div>
      {(freq === "Every X months" || freq === "Custom days") && (
        <label>
          Interval in {freq === "Custom days" ? "days" : "months"}
          <input
            required
            type="number"
            name="interval"
            min="1"
            max="365"
            readOnly={fixed}
            defaultValue={p?.interval ?? 2}
          />
        </label>
      )}
      {!income && !p && (
        <label className="line">
          <input
            type="checkbox"
            checked={trial}
            onChange={(e) => trialSet(e.target.checked)}
          />
          Free trial
        </label>
      )}
      <div className="pair">
        <label>
          {isTrial ? "Trial start" : "Start date"}
          <input
            name="start"
            required
            type="date"
            defaultValue={p?.start ?? now}
            readOnly={fixed}
          />
        </label>
        <label>
          {isTrial ? "Trial expires" : "End date (optional)"}
          <input
            type="date"
            name={isTrial ? "expires" : "end"}
            required={isTrial}
            readOnly={isTrial && fixed}
            defaultValue={isTrial ? p?.trial?.expires : p?.end}
          />
        </label>
      </div>
      <label>
        {isTrial ? "First charge date" : "First due date (defaults to start)"}
        <input
          type="date"
          name="first"
          min={w.date}
          defaultValue={p ? origin(p) : undefined}
          required={isTrial}
          readOnly={fixed}
        />
      </label>
      {isTrial && (
        <>
          {!fixed ? (
            <Amount
              key={"trial" + c}
              name="initial"
              label="First charge if different"
              optional
              c={c}
              n={p?.trial?.firstPrice}
            />
          ) : (
            <input
              type="hidden"
              name="initial"
              value={raw(p!.trial!.firstPrice, c)}
            />
          )}
          <label>
            End date (optional)
            <input type="date" name="end" defaultValue={p?.end} />
          </label>
        </>
      )}
      {!income && (
        <label className="line">
          <input
            type="checkbox"
            checked={shared}
            onChange={(e) => sharing(e.target.checked)}
          />
          Shared subscription
        </label>
      )}
      {isShared && (
        <section className="surface pad" key={"split" + c}>
          <p>
            Enter the total price above. Only your payment leaves this wallet.
          </p>
          <label>
            Participants including you
            <input
              name="count"
              type="number"
              min="2"
              max="100"
              required
              defaultValue={p?.split?.parts.length ?? 2}
            />
          </label>
          <Select
            label="Split"
            name="split"
            values={["Equal", "Custom"]}
            value={equal ? "Equal" : "Custom"}
            change={(v) => split(v === "Equal")}
          />
          {equal ? (
            <small>
              Any extra minor units go to the first participants, starting with
              you.
            </small>
          ) : (
            <label>
              Shares in {c}, yours first
              <input
                name="parts"
                placeholder="50000; 30000; 20000"
                required
                defaultValue={p?.split?.parts.map((x) => raw(x, c)).join("; ")}
              />
            </label>
          )}
          <Amount
            name="paid"
            label="Paid by you each time"
            c={c}
            n={p?.split?.paid}
          />
        </section>
      )}
      <label>
        Remind me this many days before
        <input
          name="lead"
          type="number"
          min="0"
          max="365"
          placeholder="Blank for off"
          defaultValue={p?.reminder === null ? "" : (p?.reminder ?? 3)}
        />
      </label>
      <details>
        <summary className="line">
          <Icon item={{ icon, color }} /> Icon and color
        </summary>
        <div className="pair">
          <Select
            name="icon"
            label="Service icon"
            values={iconNames}
            value={icon}
            change={pick}
          />
          <label>
            Color
            <input
              type="color"
              name="color"
              value={color}
              onChange={(e) => tint(e.target.value)}
            />
          </label>
        </div>
      </details>
      <label>
        {isTrial ? "Cancellation notes" : "Notes"}
        <input name="notes" maxLength={2000} defaultValue={p?.notes} />
      </label>
      {p && (
        <label>
          Price change reason
          <input name="reason" maxLength={500} />
        </label>
      )}
      <small>
        Automatic recording catches up when opened or saved. Edits apply to all
        unposted dates, including missed ones. Reminders stay in this app.
      </small>
    </Form>
  );
}
