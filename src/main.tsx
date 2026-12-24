import { createRoot } from "react-dom/client";
import { HashRouter } from "react-router-dom";
import { useEffect, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { registerSW } from "virtual:pwa-register";
import {
  ArrowRight,
  ShieldCheck,
  LockKeyhole,
  ChevronLeft,
} from "lucide-react";
import { today, initial, ensure, validate, type Data } from "./domain";
import {
  db,
  derive,
  openBox,
  save,
  restore,
  backup,
  type Key,
  type RecordData,
} from "./storage";
import { Form, get, Icon, Money, useUI } from "./ui";
import { Pin, Preferences, WalletForm } from "./forms";
import { hasPending } from "./our/cloud";
import { Dashboard } from "./Dashboard";
import "./style.css";
const update = registerSW({
  onNeedRefresh() {
    document.getElementById("update")?.removeAttribute("hidden");
  },
});
type Session = { data: Data; rev: number; k?: Key };
export type Commit = (d: Data, k?: Key) => Promise<void>;
function Restore({ commit }: { commit: Commit }) {
  const [preview, set] = useState<Data>();
  return (
    <details>
      <summary>Restore a backup</summary>
      <Form
        label="Preview backup"
        submit={async (f) => {
          set(undefined);
          const file = f.get("file") as File;
          ensure(file.size < 30000000, "File exceeds 30 MB.");
          try {
            set(await restore(await file.text(), get(f, "secret")));
          } catch {
            throw Error("Invalid backup, references or password.");
          }
        }}
      >
        <label>
          JSON backup
          <input
            required
            type="file"
            name="file"
            accept=".json"
            onChange={() => set(undefined)}
          />
        </label>
        <label>
          Backup password, if encrypted
          <input type="password" name="secret" />
        </label>
      </Form>
      {preview && (
        <Form
          label="Replace records"
          submit={async () => {
            if (confirm("Replace all local records? This cannot be undone.")) {
              await commit(preview);
              set(undefined);
              alert("Backup restored.");
              location.hash = "/Home";
              location.reload();
            }
          }}
        >
          <p>
            {preview.wallets.length} wallets · {preview.entries.length}{" "}
            transactions · {preview.plans.length} recurring plans. Your current
            device lock settings apply. Without an existing PIN, restored
            records are unencrypted.
          </p>
        </Form>
      )}
    </details>
  );
}
function Settings({ session, commit }: { session: Session; commit: Commit }) {
  const { data: d, k } = session;
  const [last, set] = useState(localStorage.getItem("lastExport"));
  return (
    <>
      <details>
        <summary>Preferences</summary>
        <Preferences
          d={d}
          save={async (prefs) => {
            await commit({ ...d, prefs });
            alert("Saved");
          }}
        />
      </details>
      <details>
        <summary>{k ? "Change PIN" : "Enable PIN"}</summary>
        <Pin
          existing={!!k}
          enable={async (pin, old) => {
            if (k) {
              const r = await db.records.get(1);
              ensure(r && "cipher" in r.body, "Reload to continue.");
              try {
                await openBox(r.body, old);
              } catch {
                throw Error("Check current PIN.");
              }
            }
            if (await hasPending())
              throw Error(
                "Sync pending Our Wallet changes before changing protection.",
              );
            await commit(d, await derive(pin));
            location.reload();
          }}
        />
      </details>
      {k && (
        <button className="primary" onClick={() => location.reload()}>
          Lock now
        </button>
      )}
      <h2>Data & recovery</h2>
      <p>
        Clearing browser data, removing the app, changing sites or storage
        eviction can erase your records. Keep a backup somewhere safe.
      </p>
      <p>
        {last ? "Last export requested " + last : "No backup requested yet."}
      </p>
      <details>
        <summary>Export a backup</summary>
        <Form
          label="Download JSON"
          submit={async (f) => {
            const s = get(f, "secret");
            ensure(!s || s.length >= 10, "Use at least 10 characters.");
            ensure(s === get(f, "repeat"), "Passwords must match.");
            if (
              !s &&
              !confirm(
                "Anyone with this file can read your financial data. Export unencrypted?",
              )
            )
              return;
            const url = URL.createObjectURL(
                new Blob([await backup(d, s)], { type: "application/json" }),
              ),
              link = document.createElement("a");
            link.href = url;
            link.download =
              "tracker-" + new Date().toISOString().slice(0, 10) + ".json";
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 30000);
            const date = new Date().toLocaleDateString();
            localStorage.setItem("lastExport", date);
            localStorage.setItem("lastExportDay", today(d.prefs.zone));
            set(date);
          }}
        >
          <p>Leave both blank only for a readable, unencrypted file.</p>
          <label>
            Backup password
            <input name="secret" type="password" />
          </label>
          <label>
            Repeat password
            <input name="repeat" type="password" />
          </label>
        </Form>
      </details>
      <Restore commit={commit} />
    </>
  );
}
function Setup({ commit }: { commit: Commit }) {
  const [step, next] = useState(0),
    [d, set] = useState(initial),
    [adding, add] = useState(false);
  if (!step)
    return (
      <main className="welcome">
        <div className="art">
          <div className="brand">
            <img width="38" height="38" src="/192.png" alt="" />
            Personal Tracker
          </div>
        </div>
        <section>
          <div className="intro">
            <small>YOUR PERSONAL FINANCE JOURNAL</small>
            <h1>
              Your money,
              <br />
              <em>your rhythm.</em>
            </h1>
            <p>
              Track everyday spending, see your balances, and plan around
              payday. All on your device.
            </p>
            <button className="primary" onClick={() => next(1)}>
              Get started <ArrowRight size={20} />
            </button>
            <div className="privacy">
              <ShieldCheck size={17} /> Private by design · No account needed
            </div>
            <Restore commit={commit} />
          </div>
        </section>
      </main>
    );
  return (
    <main className="setup" data-theme={d.prefs.theme}>
      <div className="row">
        <button
          aria-label="Back"
          onClick={() => (adding ? add(false) : next(step - 1))}
        >
          <ChevronLeft />
        </button>
        <small>SETUP · {step} / 3</small>
      </div>
      <progress value={step} max={3} />
      <h1>
        {
          [
            "",
            "Make it yours",
            adding ? "New wallet" : "Your wallets",
            "Protect your journal",
          ][step]
        }
      </h1>
      {step === 1 ? (
        <Preferences
          d={d}
          save={async (prefs) => {
            set({ ...d, prefs });
            next(2);
          }}
        />
      ) : step === 2 ? (
        adding ? (
          <WalletForm
            d={d}
            save={async (w) => {
              set({ ...d, wallets: [...d.wallets, w] });
              add(false);
            }}
          />
        ) : (
          <>
            <p>
              Start with the balances you have today. You can add more wallets
              later.
            </p>
            {d.wallets.map((w) => (
              <div className="row" key={w.id}>
                <Icon item={w} />
                {w.name}
                <Money n={w.opening} c={w.currency} />
                <button
                  onClick={() =>
                    set({ ...d, wallets: d.wallets.filter((x) => x !== w) })
                  }
                >
                  Remove
                </button>
              </div>
            ))}
            <button className="primary" onClick={() => add(true)}>
              Add wallet
            </button>
            <button className="wide" onClick={() => next(3)}>
              {d.wallets.length ? "Continue" : "Skip for now"}
            </button>
          </>
        )
      ) : (
        <>
          <p>
            Records live only in this browser. Removing the app or clearing
            storage can erase them. Export backups regularly from Settings.
          </p>
          <Pin enable={async (pin) => commit(d, await derive(pin))} />
          <Form label="Continue without encryption" submit={() => commit(d)} />
        </>
      )}
    </main>
  );
}
function Unlock({
  record,
  enter,
}: {
  record: RecordData;
  enter: (s: Session) => void;
}) {
  return (
    <main className="setup">
      <LockKeyhole />
      <h1>Personal Tracker</h1>
      <Form
        label="Unlock"
        submit={async (f) => {
          const until = Number(localStorage.getItem("until"));
          ensure(
            Date.now() >= until,
            "Wait " + Math.ceil((until - Date.now()) / 1000) + " seconds.",
          );
          if ("cipher" in record.body) {
            try {
              const s = await openBox(record.body, get(f, "pin"));
              localStorage.removeItem("fails");
              enter({ ...s, rev: record.rev });
            } catch {
              const count = Number(localStorage.getItem("fails")) + 1;
              localStorage.setItem("fails", String(count));
              localStorage.setItem(
                "until",
                String(Date.now() + 1000 * Math.min(60, 2 ** (count - 1))),
              );
              throw Error("Unable to unlock. Check your PIN and try again.");
            }
          }
        }}
      >
        <label>
          PIN
          <input type="password" inputMode="numeric" name="pin" required />
        </label>
      </Form>
    </main>
  );
}
function App() {
  const [problem, fail] = useState(false),
    [s, set] = useState<Session>(),
    busy = useRef(false);
  const state = useLiveQuery(async () => {
    try {
      return { r: await db.records.get(1) };
    } catch {
      return { error: true };
    }
  }, []);
  const record = state?.r;
  function enter(s: Session) {
    useUI.setState({ hidden: s.data.prefs.privacy });
    set(s);
  }
  useEffect(() => {
    if (record && !s && "version" in record.body) {
      try {
        enter({ rev: record.rev, data: validate(record.body) });
      } catch {
        fail(true);
      }
    }
  }, [record, s]);
  useEffect(() => {
    if (s && record && record.rev > s.rev && !busy.current) location.reload();
  }, [record, s]);
  const limit = s?.k ? s.data.prefs.timeout : 0;
  useEffect(() => {
    if (!limit) return;
    let timer: number,
      deadline = Date.now() + limit * 60000;
    function reset() {
      if (Date.now() >= deadline) {
        location.reload();
        return;
      }
      deadline = Date.now() + limit * 60000;
      clearTimeout(timer);
      timer = window.setTimeout(() => location.reload(), limit * 60000);
    }
    function check() {
      if (Date.now() >= deadline) location.reload();
    }
    reset();
    window.addEventListener("pointerdown", reset);
    window.addEventListener("keydown", reset);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("pageshow", check);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointerdown", reset);
      window.removeEventListener("keydown", reset);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("pageshow", check);
    };
  }, [limit]);
  const commit: Commit = async (d, k = s?.k) => {
    ensure(!busy.current, "Save in progress.");
    busy.current = true;
    try {
      enter(await save(d, s?.rev ?? 0, k));
      if (!s) navigator.storage?.persist?.().catch(() => {});
    } finally {
      busy.current = false;
    }
  };
  if (problem)
    return (
      <main className="setup" role="alert">
        Could not validate local data. Check your device date and app version
        before reloading. Existing data was left intact.
      </main>
    );
  if (!state) return <main className="setup">Opening journal…</main>;
  if (state.error)
    return (
      <main className="setup" role="alert">
        Local storage unavailable. Allow site data and reload.
      </main>
    );
  if (s)
    return (
      <div data-theme={s.data.prefs.theme}>
        <Dashboard
          session={s}
          commit={commit}
          settings={<Settings session={s} commit={commit} />}
        />
      </div>
    );
  if (!record) return <Setup commit={commit} />;
  return "cipher" in record.body ? (
    <Unlock record={record} enter={enter} />
  ) : null;
}
createRoot(document.getElementById("root")!).render(
  <HashRouter>
    <App />
    <button
      id="update"
      hidden
      onClick={() => {
        if (confirm("Reload now? Unsaved edits will be lost."))
          void update(true);
      }}
    >
      Update available
    </button>
  </HashRouter>,
);
