import { useState } from "react";
import {
  currencies,
  ensure,
  parseAmount,
  stamp,
  today,
  types,
  walletTypes,
  balance,
  safe,
  type Category,
  type Currency,
  type Data,
  type Entry,
  type Wallet,
} from "./domain";
import { Amount, Form, Select, get, iconNames, Money } from "./ui";
type Props<T> = { d: Data; item?: T; save: (i: T) => Promise<void> };
const optional = (f: FormData, name: string) =>
  Number(get(f, name)) || undefined;
export function Preferences({ d, save }: Props<Data["prefs"]>) {
  const p = d.prefs,
    [c, set] = useState(p.currency);
  return (
    <Form
      submit={async (f) => {
        const zone = get(f, "zone");
        today(zone);
        ensure(get(f, "name"), "Enter your name.");
        ensure(
          !get(f, "salary") || parseAmount(get(f, "salary"), c) >= 0,
          "Salary cannot be negative.",
        );
        await save({
          ...p,
          name: get(f, "name"),
          currency: c,
          theme: get(f, "theme") as typeof p.theme,
          zone,
          payday: Number(get(f, "payday")),
          paydayLead:
            get(f, "paydayLead") === "" ? null : Number(get(f, "paydayLead")),
          backupEvery:
            get(f, "backupEvery") === "" ? null : Number(get(f, "backupEvery")),
          salary: get(f, "salary")
            ? parseAmount(get(f, "salary"), c)
            : undefined,
          timeout: Number(get(f, "timeout")),
          updatedAt: new Date().toISOString(),
        });
      }}
      label={p.name ? "Save" : "Continue"}
    >
      <label>
        Display name
        <input
          name="name"
          autoComplete="given-name"
          defaultValue={p.name}
          required
          maxLength={50}
          placeholder="Your name"
        />
      </label>
      <div className="pair">
        <Select
          name="currency"
          label="Currency"
          values={currencies}
          value={c}
          change={(s) => set(s as Currency)}
        />
        <Select
          name="theme"
          label="Appearance"
          values={["System", "Light", "Dark"]}
          value={p.theme}
        />
      </div>
      <Select name="language" label="Language" values={["English"]} />
      <label>
        Time zone
        <input name="zone" list="zones" required defaultValue={p.zone} />
        <datalist id="zones">
          {Intl.supportedValuesOf("timeZone").map((z) => (
            <option key={z}>{z}</option>
          ))}
        </datalist>
      </label>
      <label>
        Monthly payday
        <input
          type="number"
          min={1}
          max={31}
          name="payday"
          required
          defaultValue={p.payday}
        />
      </label>
      <details>
        <summary>More preferences</summary>
        <label>
          Payday reminder (days before)
          <input
            name="paydayLead"
            type="number"
            min="0"
            max="31"
            placeholder="Blank for off"
            defaultValue={p.paydayLead === null ? "" : (p.paydayLead ?? 1)}
          />
        </label>
        <label>
          Backup reminder (days after export)
          <input
            name="backupEvery"
            type="number"
            min="1"
            max="365"
            placeholder="Blank for off"
            defaultValue={p.backupEvery === null ? "" : (p.backupEvery ?? 30)}
          />
        </label>
        <Amount
          key={c}
          name="salary"
          c={c}
          label="Expected salary"
          optional
          n={p.currency === c ? p.salary : undefined}
        />
        <label>
          Auto-lock after inactivity (minutes)
          <input
            type="number"
            required
            min={1}
            max={60}
            name="timeout"
            defaultValue={p.timeout}
          />
        </label>
      </details>
    </Form>
  );
}
function Style({ item }: { item?: Category | Wallet }) {
  return (
    <div className="pair">
      <Select name="icon" label="Icon" values={iconNames} value={item?.icon} />
      <label>
        Color
        <input
          type="color"
          name="color"
          defaultValue={item?.color || "#527864"}
        />
      </label>
    </div>
  );
}
export function WalletForm({ d, item: w, save }: Props<Wallet>) {
  const [c, set] = useState(w?.currency || d.prefs.currency),
    [type, choose] = useState<Wallet["type"]>(w?.type || "Bank account");
  const card = type === "Credit card",
    now = today(d.prefs.zone);
  return (
    <Form
      submit={async (f) => {
        const name = get(f, "name");
        ensure(
          name &&
            !d.wallets.some(
              (x) =>
                x.id !== w?.id && x.name.toLowerCase() === name.toLowerCase(),
            ),
          "Choose a unique wallet name.",
        );
        const n = parseAmount(get(f, "opening"), c);
        await save({
          ...(w || stamp()),
          name,
          type,
          currency: c,
          opening: card ? -n : n,
          date: get(f, "date"),
          include: f.has("include"),
          color: get(f, "color"),
          icon: get(f, "icon"),
          limit: get(f, "limit") ? parseAmount(get(f, "limit"), c) : undefined,
          billing: optional(f, "billing"),
          due: optional(f, "due"),
          archived: w?.archived ?? false,
          updatedAt: new Date().toISOString(),
        });
      }}
      label="Save wallet"
    >
      <label>
        Wallet name
        <input
          name="name"
          defaultValue={w?.name}
          placeholder="e.g. BCA"
          list="presets"
          required
          maxLength={60}
        />
        <datalist id="presets">
          {["BCA", "Mandiri", "BRI", "GoPay", "OVO", "DANA", "ShopeePay"].map(
            (n) => (
              <option key={n}>{n}</option>
            ),
          )}
        </datalist>
      </label>
      <div className="pair">
        <Select
          label="Type"
          name="type"
          value={type}
          values={walletTypes}
          change={(s) => choose(s as Wallet["type"])}
        />
        <Select
          label="Currency"
          name="currency"
          values={w ? [c] : currencies}
          value={c}
          change={(v) => set(v as Currency)}
        />
      </div>
      <Amount
        key={String(card) + c}
        label={card ? "Opening debt" : "Opening balance"}
        name="opening"
        c={c}
        n={w ? (card ? -w.opening : w.opening) : 0}
      />
      <label>
        Opening date
        <input
          type="date"
          required
          name="date"
          max={now}
          defaultValue={w?.date || now}
        />
      </label>
      {card && (
        <>
          <Amount
            name="limit"
            label="Credit limit"
            optional
            n={w?.limit}
            c={c}
          />
          <div className="pair">
            {["billing", "due"].map((k) => (
              <label key={k}>
                {k === "billing" ? "Billing" : "Payment due"} day
                <input
                  name={k}
                  type="number"
                  min="1"
                  max="31"
                  defaultValue={k === "billing" ? w?.billing : w?.due}
                />
              </label>
            ))}
          </div>
        </>
      )}
      <Style item={w} />
      <label className="line">
        <input
          type="checkbox"
          name="include"
          defaultChecked={w?.include ?? true}
        />
        Include in totals
      </label>
    </Form>
  );
}
export function CategoryForm({ d, item, save }: Props<Category>) {
  return (
    <Form
      submit={async (f) => {
        const name = get(f, "name"),
          type = get(f, "type") as Category["type"];
        ensure(
          !d.categories.some(
            (x) => x.id !== item?.id && x.name === name && x.type === type,
          ),
          "Category exists.",
        );
        await save({
          ...(item || stamp()),
          name,
          type,
          icon: get(f, "icon"),
          color: get(f, "color"),
          archived: item?.archived ?? false,
          updatedAt: new Date().toISOString(),
        });
      }}
    >
      <label>
        Name
        <input name="name" required maxLength={60} defaultValue={item?.name} />
      </label>
      <Select
        label="Type"
        name="type"
        values={item ? [item.type] : ["Expense", "Income"]}
        value={item?.type}
      />
      <Style item={item} />
    </Form>
  );
}
export function EntryForm({
  d,
  item: t,
  save,
  from,
  date,
  kind,
  refund,
}: {
  from?: string;
  date?: string;
  kind?: Entry["type"];
  refund?: Entry;
} & Props<Entry>) {
  const wallets = d.wallets.filter(
    (w) =>
      !w.archived || [t?.source, t?.destination, refund?.source].includes(w.id),
  );
  const [source, set] = useState(
    t?.source ||
      refund?.source ||
      from ||
      wallets.find((w) => w.currency === d.prefs.currency)?.id ||
      wallets[0].id,
  );
  const [type, choose] = useState<Entry["type"]>(t?.type || kind || "Expense");
  const w = wallets.find((w) => w.id === source)!,
    now = today(d.prefs.zone);
  const dest = wallets.filter(
    (x) =>
      (x.currency === w.currency && x.id !== source && !x.archived) ||
      (x.id === t?.destination && x.id !== source && x.currency === w.currency),
  );
  const cats = d.categories.filter(
    (c) => c.type === type && (!c.archived || c.id === t?.category),
  );
  const fixed = type === "Refund" || type.startsWith("Adjustment");
  return (
    <Form
      label="Save transaction"
      submit={async (f) => {
        const amount = parseAmount(get(f, "amount"), w.currency);
        ensure(amount > 0, "Enter an amount above zero.");
        ensure(
          type !== "Transfer" || get(f, "destination"),
          "Add another wallet in this currency first.",
        );
        await save({
          ...(t || stamp()),
          type,
          amount,
          currency: w.currency,
          source,
          destination: get(f, "destination") || undefined,
          category:
            refund?.category ||
            (type === "Refund" ? t?.category : get(f, "category") || undefined),
          related: refund?.id || t?.related,
          date: get(f, "date"),
          time: get(f, "time") || undefined,
          notes: get(f, "notes"),
          tags: get(f, "tags")
            .split(",")
            .map((x) => x.trim())
            .filter(Boolean),
          updatedAt: new Date().toISOString(),
        });
      }}
    >
      {fixed ? (
        <h3>{type}</h3>
      ) : (
        <div className="tabs">
          {types.slice(0, 3).map((s) => (
            <button
              type="button"
              key={s}
              aria-pressed={type === s}
              onClick={() => choose(s)}
            >
              {s}
            </button>
          ))}
        </div>
      )}
      <Amount key={w.currency} n={t?.amount ?? refund?.amount} c={w.currency} />
      {(type === "Income" || type === "Expense") && (
        <Select
          key={type}
          name="category"
          label="Category"
          values={cats.map((c) => [c.id, c.name])}
          value={t?.category}
        />
      )}
      <Select
        name="source"
        label="Wallet"
        values={(type === "Refund" ? [w] : wallets).map((w) => [
          w.id,
          w.name + " · " + w.currency,
        ])}
        value={source}
        change={set}
      />
      {type === "Transfer" &&
        (dest.length ? (
          <Select
            key={source}
            name="destination"
            label="To wallet"
            values={dest.map((w) => [w.id, w.name])}
            value={t?.destination}
          />
        ) : (
          <p role="alert">Add another {w.currency} wallet for this transfer.</p>
        ))}
      <div className="pair">
        <label>
          Date
          <input
            name="date"
            type="date"
            min={refund?.date || w.date}
            max={now}
            required
            defaultValue={t?.date || date || now}
          />
        </label>
        <label>
          Time
          <input type="time" name="time" defaultValue={t?.time} />
        </label>
      </div>
      <label>
        Notes
        <input name="notes" defaultValue={t?.notes} maxLength={2000} />
      </label>
      <label>
        Tags
        <input
          name="tags"
          placeholder="Separate with commas"
          defaultValue={t?.tags.join(", ")}
        />
      </label>
    </Form>
  );
}
export function Reconcile({
  d,
  item: w,
  save,
}: {
  d: Data;
  item: Wallet;
  save: (t: Entry) => Promise<void>;
}) {
  const n = balance(w, d.entries);
  return (
    <Form
      submit={async (f) => {
        const diff = safe(parseAmount(get(f, "amount"), w.currency) - n);
        ensure(diff, "Already balanced.");
        await save({
          ...stamp(),
          type: diff > 0 ? "Adjustment +" : "Adjustment -",
          source: w.id,
          amount: Math.abs(diff),
          date: today(d.prefs.zone),
          currency: w.currency,
          notes: "Balance reconciliation",
          tags: [],
        });
      }}
    >
      <p>
        Ledger balance <Money n={n} c={w.currency} />. Use a negative balance
        for debt. This adjustment is excluded from cash flow.
      </p>
      <Amount label="Actual balance" c={w.currency} />
    </Form>
  );
}
export function Pin({
  enable,
  existing = false,
}: {
  enable: (s: string, old: string) => Promise<void>;
  existing?: boolean;
}) {
  return (
    <Form
      label={existing ? "Change PIN" : "Enable PIN"}
      submit={async (f) => {
        ensure(get(f, "pin") === get(f, "confirm"), "PINs must match.");
        await enable(get(f, "pin"), get(f, "old"));
      }}
    >
      <p>
        A PIN encrypts records on this device. Short PINs can be guessed
        offline. Use a long, unique PIN and keep an independent backup. A
        forgotten PIN cannot be reset.
      </p>
      {existing && (
        <label>
          Current PIN
          <input type="password" name="old" required inputMode="numeric" />
        </label>
      )}
      {["pin", "confirm"].map((k) => (
        <label key={k}>
          {k === "pin" ? "New PIN (6+ digits)" : "Confirm PIN"}
          <input
            name={k}
            type="password"
            autoComplete="new-password"
            required
            pattern="[0-9]{6,}"
            inputMode="numeric"
          />
        </label>
      ))}
    </Form>
  );
}
