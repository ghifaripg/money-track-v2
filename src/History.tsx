import { useState, type ReactNode } from "react";
import { types, parseAmount, type Entry, type Data } from "./domain";
import { Select, Amount } from "./ui";
export function History({
  d,
  entries,
  rows,
  initial,
}: {
  d: Data;
  entries: Entry[];
  rows: (a: Entry[]) => ReactNode;
  initial: string;
}) {
  const [q, set] = useState<Record<string, string>>({ wallet: initial });
  let results: Entry[] = [],
    error = "";
  try {
    const min = q.min ? parseAmount(q.min, d.prefs.currency) : 0,
      max = q.max ? parseAmount(q.max, d.prefs.currency) : Infinity;
    results = entries.filter(
      (t) =>
        (!q.wallet || t.source === q.wallet || t.destination === q.wallet) &&
        (!q.category || t.category === q.category) &&
        (!q.type || t.type === q.type) &&
        (!q.from || t.date >= q.from) &&
        (!q.to || t.date <= q.to) &&
        t.amount >= min &&
        t.amount <= max &&
        [
          t.notes,
          t.type,
          ...t.tags,
          d.categories.find((c) => c.id === t.category)?.name,
          ...d.wallets
            .filter((w) => [t.source, t.destination].includes(w.id))
            .map((w) => w.name),
        ]
          .join(" ")
          .toLowerCase()
          .includes(q.search?.toLowerCase() || ""),
    );
    if (q.sort === "Oldest") results.reverse();
    if (q.sort === "Largest") results.sort((a, b) => b.amount - a.amount);
    if (q.sort === "Smallest") results.sort((a, b) => a.amount - b.amount);
  } catch {
    error = "Check amount filters.";
  }
  return (
    <>
      <form
        onSubmit={(e) => e.preventDefault()}
        onChange={(e) =>
          set(
            Object.fromEntries(new FormData(e.currentTarget)) as Record<
              string,
              string
            >,
          )
        }
      >
        <input
          name="search"
          aria-label="Search"
          placeholder="Search transactions or tags"
          type="search"
        />
        <details open={!!initial}>
          <summary>Filters & sort</summary>
          <Select
            label="Wallet"
            name="wallet"
            value={initial}
            values={[
              ["", "All"],
              ...d.wallets.map((w) => [w.id, w.name] as [string, string]),
            ]}
          />
          <Select
            label="Category"
            name="category"
            values={[
              ["", "All"],
              ...d.categories.map((w) => [w.id, w.name] as [string, string]),
            ]}
          />
          <div className="pair">
            <Select label="Type" name="type" values={[["", "All"], ...types]} />
            <Select
              label="Sort"
              name="sort"
              values={["Newest", "Oldest", "Largest", "Smallest"]}
            />
          </div>
          <div className="pair">
            <label>
              From
              <input name="from" type="date" />
            </label>
            <label>
              Through
              <input name="to" type="date" />
            </label>
          </div>
          <div className="pair">
            <Amount label="Min" name="min" c={d.prefs.currency} optional />
            <Amount label="Max" name="max" c={d.prefs.currency} optional />
          </div>
        </details>
      </form>
      {error ? <p role="alert">{error}</p> : rows(results)}
    </>
  );
}
