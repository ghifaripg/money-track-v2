import { useCallback, useEffect, useState } from "react";
import { UsersRound, ShieldCheck, LockKeyhole, UserRound } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { currencies, ensure, type Data } from "../domain";
import { Form, get, Select } from "../ui";
import type { Key } from "../storage";
import type { Commit } from "../main";
import { cloud, membership, pruneRevoked } from "./cloud";
import { Shared } from "./Shared";
import "./our.css";
let invitation = location.hash.match(/^#join=([a-f0-9]{32})$/i)?.[1];
if (invitation)
  history.replaceState(
    null,
    "",
    location.pathname + location.search + "#/Home",
  );
export type Local = { data: Data; k?: Key; commit: Commit };
type Account = {
  name?: string;
  rooms: { id: string; name: string; archived: boolean }[];
};
export function Switcher({
  shared,
  toggle,
}: {
  shared: boolean;
  toggle: (s: boolean) => void;
}) {
  return (
    <div className="workspace" role="group" aria-label="Workspace">
      <button aria-pressed={!shared} onClick={() => toggle(false)}>
        <UserRound size={16} />
        Personal
      </button>
      <button aria-pressed={shared} onClick={() => toggle(true)}>
        <UsersRound size={17} />
        Our Wallet
      </button>
    </div>
  );
}
export const startShared = () =>
  !!invitation || sessionStorage.getItem("our-mode") === "on";
export function Workspace({
  local,
  exit,
}: {
  local: Local;
  exit: (s?: string) => void;
}) {
  const [actor, user] = useState<string>(),
    [email, sent] = useState(""),
    [error, fail] = useState(""),
    [account, set] = useState<Account>(),
    [target, open] = useState(""),
    [code, input] = useState(invitation || ""),
    [preview, review] = useState<{
      id: string;
      name: string;
      currency: string;
    }>();
  const reload = useCallback(async () => {
    const a: Account = await membership("list");
    set(a);
    const live = a.rooms.find((r) => !r.archived);
    if (live) open(live.id);
    if (actor) await pruneRevoked(actor, live?.id);
  }, [actor]);
  useEffect(() => {
    if (!cloud) return;
    let current = "",
      expires = 0;
    const { data } = cloud.auth.onAuthStateChange((_event, s) => {
      if (current && s?.user.id !== current) {
        exit("Shared session ended. Sign in again to use Our Wallet.");
        return;
      }
      current = s?.user.id || "";
      expires = (s?.expires_at || 0) * 1000;
      user(current);
    });
    const check = () => {
      if (current && expires <= Date.now())
        exit("Session expired. Sign in again for shared access.");
    };
    const timer = setInterval(check, 2000);
    document.addEventListener("visibilitychange", check);
    return () => {
      data.subscription.unsubscribe();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [exit]);
  useEffect(() => {
    if (actor)
      reload().catch(() =>
        fail(
          "Unable to verify access. Check the connection and Supabase setup.",
        ),
      );
  }, [actor, reload]);
  async function logout() {
    await cloud!.auth.signOut({ scope: "local" }).then(({ error }) => {
      if (error) fail("Sign out failed. Reconnect and retry.");
    });
  }
  return (
    <main className="app our">
      <Switcher
        shared
        toggle={(v) => {
          if (!v) exit();
        }}
      />
      {local.k && (
        <button className="our-lock" onClick={() => location.reload()}>
          <LockKeyhole size={16} />
          Lock
        </button>
      )}
      {error && <p role="alert">{error}</p>}
      {local.data.prefs.privacy ? (
        <section className="surface pad">
          <h2>Privacy mode is on</h2>
          <p>
            Return to Personal and turn off masking before viewing shared
            details.
          </p>
          <button onClick={() => exit()}>Return to Personal</button>
          {actor && <button onClick={logout}>Sign out</button>}
        </section>
      ) : actor && account && target ? (
        <Shared
          key={actor + target}
          {...{ actor, target, local, exit, logout }}
          back={() => open("")}
        />
      ) : (
        <>
          <section className="hero">
            <div className="our-symbol">
              <UsersRound />
            </div>
            <h1>Our Wallet</h1>
            <small>Plan together. Choose what you share.</small>
          </section>
          <section className="surface pad">
            {!cloud ? (
              <>
                <h2>Shared access unavailable</h2>
                <p>
                  This installation needs a Supabase URL and publishable key.
                  You can keep using Personal offline.
                </p>
                <button className="primary" onClick={() => exit()}>
                  Return to Personal
                </button>
              </>
            ) : actor === undefined ? (
              "Checking session…"
            ) : !actor ? (
              <>
                <h2>
                  {email ? "Check your email" : "Sign in or create an account"}
                </h2>
                <p>
                  Your PIN stays on this device. Only your account email goes to
                  Supabase when you request a code.
                </p>
                {!email ? (
                  <Form
                    label="Send email code"
                    submit={async (f) => {
                      const email = get(f, "email");
                      const { error } = await cloud!.auth.signInWithOtp({
                        email,
                      });
                      ensure(
                        !error,
                        "Could not send a code. Check your email address or try again later.",
                      );
                      sent(email);
                    }}
                  >
                    <label>
                      Email
                      <input
                        required
                        type="email"
                        autoComplete="email"
                        name="email"
                      />
                    </label>
                  </Form>
                ) : (
                  <>
                    <Form
                      label="Verify code"
                      submit={async (f) => {
                        const { error } = await cloud!.auth.verifyOtp({
                          email,
                          token: get(f, "code"),
                          type: "email",
                        });
                        ensure(!error, "Invalid or expired code.");
                      }}
                    >
                      <label>
                        One-time code
                        <input
                          autoComplete="one-time-code"
                          inputMode="numeric"
                          name="code"
                          required
                        />
                      </label>
                    </Form>
                    <button onClick={() => sent("")}>
                      Use another email or resend
                    </button>
                  </>
                )}
              </>
            ) : !account ? (
              <button onClick={() => location.reload()}>
                Retry connection
              </button>
            ) : (
              <>
                <Form
                  label="Save display name"
                  submit={async (f) => {
                    await membership("profile", { name: get(f, "name") });
                    await reload();
                  }}
                >
                  <label>
                    Partner-visible display name
                    <input
                      required
                      name="name"
                      maxLength={60}
                      defaultValue={account.name || ""}
                    />
                  </label>
                </Form>
                {account.rooms.map((r) => (
                  <button
                    key={r.id}
                    className="item"
                    onClick={() => open(r.id)}
                  >
                    {r.name} · {r.archived ? "Archive" : "Open"}
                  </button>
                ))}
                {account.name && !account.rooms.some((r) => !r.archived) && (
                  <>
                    <h2>Connect with one partner</h2>
                    <p>
                      Joint records are stored in Supabase and editable by both
                      partners. Private records stay here unless you explicitly
                      share a snapshot. Cloud records are not end-to-end
                      encrypted.
                    </p>
                    <Form
                      label={
                        preview ? "Accept invitation" : "Preview invitation"
                      }
                      submit={async () => {
                        if (!preview) {
                          review(await membership("preview", { code }));
                          return;
                        }
                        await membership("accept", { room: preview.id, code });
                        invitation = undefined;
                        input("");
                        review(undefined);
                        await reload();
                      }}
                    >
                      <label>
                        Invitation code
                        <input
                          required
                          value={code}
                          autoComplete="off"
                          onChange={(e) => {
                            review(undefined);
                            input(e.target.value.trim());
                          }}
                        />
                      </label>
                      {preview && (
                        <>
                          <b>
                            {preview.name} · {preview.currency}
                          </b>
                          <Consent />
                        </>
                      )}
                    </Form>
                    <details>
                      <summary>Create a new workspace</summary>
                      <Form
                        label="Create workspace"
                        submit={async (f) => {
                          await membership("create", {
                            name: get(f, "name"),
                            currency: get(f, "currency"),
                            cycle: Number(get(f, "cycle")),
                          });
                          await reload();
                        }}
                      >
                        <label>
                          Workspace name
                          <input name="name" maxLength={60} required />
                        </label>
                        <Select
                          name="currency"
                          label="Shared currency"
                          values={currencies}
                        />
                        <label>
                          Cycle start day · Asia/Jakarta
                          <input
                            name="cycle"
                            type="number"
                            min="1"
                            max="31"
                            defaultValue="1"
                            required
                          />
                        </label>
                        <Consent />
                      </Form>
                    </details>
                  </>
                )}
              </>
            )}
            {actor && <button onClick={logout}>Sign out</button>}
          </section>
          <p className="line">
            <ShieldCheck size={19} />
            Your personal journal stays on this device.
          </p>
        </>
      )}
    </main>
  );
}
export function Consent() {
  return (
    <label className="line">
      <input required type="checkbox" />I agree to store shared records in the
      cloud.
    </label>
  );
}
export function Invitation({ room }: { room: string }) {
  const [code, set] = useState("");
  const url = location.origin + location.pathname + "#join=" + code;
  return (
    <section className="surface pad">
      <h2>Invite your partner</h2>
      <p>
        Send privately. Anyone with the code can join once within 24 hours.
        Generating a new code cancels the old one.
      </p>
      <Form
        label="Generate invitation"
        submit={async () => set(await membership("invite", { room }))}
      />
      {code && (
        <>
          <QRCodeSVG value={url} marginSize={3} size={180} />
          <p>{code}</p>
          <label>
            Invitation link
            <input readOnly value={url} onFocus={(e) => e.target.select()} />
          </label>
        </>
      )}
      <Form
        label="Cancel invitation"
        submit={async () => {
          await membership("cancel", { room });
          set("");
          alert("Invitation cancelled.");
        }}
      />
    </section>
  );
}
