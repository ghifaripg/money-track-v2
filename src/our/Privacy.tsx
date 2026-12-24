import { useState } from "react";
import { Amount, Form, get, Money, Select } from "../ui";
import { ensure, parseAmount, today } from "../domain";
import {
  exportBook,
  item,
  recoveryRefs,
  projections,
  type Book,
  type Item,
  type Body,
} from "./domain";
import type { Save } from "./Editor";
import { cloud, fetchBook, membership, partition, purge } from "./cloud";
import { Consent, type Local } from "./Workspace";

type Props = { actor: string; book: Book };
export function Sharing({
  local,
  actor,
  book,
  save,
}: { local: Local; save: Save } & Props) {
  const options = projections(local.data),
    [ref, set] = useState(""),
    [access, grant] = useState<"View" | "Edit">("View");
  const selected = options.find((o) => o.ref === ref),
    links = book.items.filter((x) => x.kind === "Link");
  const preview = selected
    ? {
        ...selected,
        date: "date" in selected ? selected.date : today(local.data.prefs.zone),
        access: selected.resource === "Balance" ? ("View" as const) : access,
      }
    : undefined;
  const existing = links.find((x) => x.creator === actor && x.body.ref === ref);
  return (
    <section className="surface pad">
      <h2>Personal snapshots</h2>
      <p>
        Private by default. Share one snapshot at a time. Balances exclude
        history. Edits apply only to the shared copy. Linked balances never
        increase joint funds.
      </p>
      <Select
        key={ref}
        name="ref"
        label="Choose a private record"
        value={ref}
        change={set}
        values={[
          ["", "Private"],
          ...options.map(
            (o) =>
              [
                o.ref,
                o.resource +
                  " · " +
                  o.name +
                  ("date" in o ? " · " + o.date : ""),
              ] as [string, string],
          ),
        ]}
      />
      {preview && (
        <Form
          key={ref + (existing?.version || 0)}
          label={existing ? "Replace shared snapshot" : "Share snapshot"}
          submit={async () => {
            await save("Link", preview, existing);
            set("");
          }}
        >
          {preview.resource !== "Balance" && (
            <Select
              name="access"
              label="Partner access"
              values={["View", "Edit"]}
              value={access}
              change={(v) => grant(v as "View" | "Edit")}
            />
          )}
          <p>
            Partner will see these fields, your display name and update time.
          </p>
          <pre>{JSON.stringify(preview, null, 2)}</pre>
          <Consent />
        </Form>
      )}
      {links.map((x) => (
        <article className="pay" key={x.id + x.version}>
          <b>
            {book.members.find((m) => m.id === x.creator)?.name} · {x.body.name}
          </b>
          <p>
            {x.body.resource} · {x.body.date} · {x.body.access}
          </p>
          <Money n={x.body.amount} c={x.body.currency!} />
          <details>
            <summary>Shared fields</summary>
            <pre>{JSON.stringify(x.body, null, 2)}</pre>
          </details>
          {x.creator === actor ? (
            <Form
              label="Revoke access"
              submit={async () => {
                if (
                  confirm(
                    "Remove this snapshot? Previously seen or exported copies cannot be erased.",
                  )
                )
                  await save("Link", x.body, x, true);
              }}
            />
          ) : (
            x.body.access === "Edit" && <EditCopy x={x} save={save} />
          )}
        </article>
      ))}
    </section>
  );
}
function EditCopy({ x, save }: { x: Item; save: Save }) {
  const c = x.body.currency!;
  return (
    <Form
      label="Update shared copy"
      submit={async (f) => {
        const body: Body = {
          ...x.body,
          name: get(f, "name"),
          amount: parseAmount(get(f, "amount"), c),
        };
        await save("Link", body, x);
      }}
    >
      <label>
        Name
        <input name="name" required defaultValue={x.body.name} />
      </label>
      <Amount c={c} n={x.body.amount} />
    </Form>
  );
}
function Recovery({ book }: { book: Book }) {
  const [matches, show] = useState<Item[]>();
  const target = book.room.id;
  async function recover(
    records: { id: string; version: number }[],
    apply_changes = false,
  ) {
    const { data, error } = await cloud!.rpc("our_recover", {
      target,
      records,
      apply_changes,
    });
    ensure(
      !error,
      "Could not verify versions, access or financial references. Review again.",
    );
    return item.array().parse(data);
  }
  return (
    <details>
      <summary>Restore deleted joint records</summary>
      <p>
        Choose a JSON export for this workspace. Only record IDs and versions
        are checked online. Existing records and private snapshots stay
        untouched.
      </p>
      <Form
        label="Review recoverable records"
        submit={async (f) => {
          show(undefined);
          const file = f.get("backup");
          ensure(
            file instanceof File && file.size <= 30000000,
            "Choose a JSON file up to 30 MB.",
          );
          let refs;
          try {
            refs = recoveryRefs(JSON.parse(await file.text()), target);
          } catch {
            throw Error(
              "Choose a valid Our Wallet export from this workspace.",
            );
          }
          show(await recover(refs));
        }}
      >
        <label>
          Our Wallet JSON
          <input name="backup" required type="file" accept=".json" />
        </label>
      </Form>
      {matches &&
        (!matches.length ? (
          <p>No matching deleted versions.</p>
        ) : (
          <Form
            label="Restore reviewed records"
            submit={async () => {
              await recover(
                matches.map((x) => ({ id: x.id, version: x.version - 1 })),
                true,
              );
              show(undefined);
              alert("Restored. Refresh the workspace to see the changes.");
            }}
          >
            {matches.map((x) => (
              <details key={x.id}>
                <summary>
                  {x.kind} · {x.body.name} ·{" "}
                  <Money n={x.body.amount} c={book.room.currency} />
                </summary>
                <pre>{JSON.stringify(x.body, null, 2)}</pre>
              </details>
            ))}
            <label className="line">
              <input type="checkbox" required />
              Restore these records for both partners.
            </label>
          </Form>
        ))}
    </details>
  );
}
export function ExportLeave({
  book,
  actor,
  exit,
}: { exit: (message: string) => void } & Props) {
  const [status, set] = useState("");
  const target = book.room.id;
  async function download(csv: boolean) {
    try {
      const fresh = await fetchBook(target, actor);
      const text = exportBook(fresh, csv, today("Asia/Jakarta"));
      const a = document.createElement("a");
      a.href = URL.createObjectURL(
        new Blob([text], { type: csv ? "text/csv" : "application/json" }),
      );
      a.download = "our-wallet-v1." + (csv ? "csv" : "json");
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      set("Download requested. Keep this readable file private.");
    } catch {
      set("Reconnect and verify membership to export.");
    }
  }
  return (
    <section className="surface pad">
      <h2>Export Our Wallet</h2>
      <p>
        Download verified records and outstanding settlements before leaving.
        JSON includes the recap. Pending changes are excluded.
      </p>
      <div className="actions">
        <button onClick={() => download(false)}>Export JSON</button>
        <button onClick={() => download(true)}>Export CSV</button>
      </div>
      <small role="status">{status}</small>
      {!book.room.archived && <Recovery book={book} />}
      {!book.room.archived && (
        <details>
          <summary className="danger">Leave Our Wallet</summary>
          <p>
            Access ends for you. Your partner keeps a read-only joint archive.
            Pending edits stop. Nothing is settled, transferred or removed from
            Personal. Existing copies cannot be erased.
          </p>
          <Form
            label="Confirm and leave"
            submit={async (f) => {
              ensure(f.has("leave"), "Confirm leaving.");
              await membership("leave", { room: target });
              exit("You left Our Wallet.");
              await purge(partition(actor, target));
            }}
          >
            <label className="line">
              <input name="leave" type="checkbox" required />I understand and
              want to leave.
            </label>
          </Form>
        </details>
      )}
    </section>
  );
}
