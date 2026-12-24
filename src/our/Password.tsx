import { useState } from "react";
import { Form, get } from "../ui";
import { ensure } from "../domain";
import { cloud } from "./cloud";

const params = new URLSearchParams(location.search);
export let resetting = params.get("reset") === "1";
const code = params.get("code");
if (resetting) history.replaceState(null, "", location.pathname + "#/Home");

export function Password({ onReset }: { onReset: () => void }) {
  const [mode, set] = useState<
    "Sign in" | "Create account" | "Reset password" | "Save password"
  >(resetting ? "Save password" : "Sign in");
  const [sent, notice] = useState(false);
  const login = mode === "Sign in",
    reset = mode === "Reset password",
    update = mode === "Save password";
  return (
    <>
      <h2>{update ? "Choose a new password" : mode}</h2>
      <p>
        {reset
          ? "Use the same browser to open the reset link. This also works for accounts created before password sign-in."
          : "Your Personal PIN stays on this device."}
      </p>
      {sent ? (
        <p role="status">
          If an account exists, check your email for a reset link.
        </p>
      ) : (
        <Form
          key={mode}
          label={reset ? "Send reset link" : mode}
          submit={async (f) => {
            const auth = cloud!.auth;
            const email = get(f, "email"),
              password = String(f.get("password") ?? "");
            if (reset) {
              const { error } = await auth.resetPasswordForEmail(email, {
                redirectTo: location.origin + location.pathname + "?reset=1",
              });
              ensure(
                !error,
                "Could not request a reset. Please try again later.",
              );
              notice(true);
              return;
            }
            if (update) {
              ensure(code, "Request a new reset link.");
              const { error } = await auth.exchangeCodeForSession(code);
              ensure(
                !error,
                "Open a fresh reset link in the browser that requested it.",
              );
              const result = await auth.updateUser({ password });
              if (result.error) {
                await auth.signOut({ scope: "local" });
                throw Error(
                  "Could not update your password. Request a fresh link and choose a different password.",
                );
              }
              resetting = false;
              onReset();
              return;
            }
            const { data, error } = login
              ? await auth.signInWithPassword({ email, password })
              : await auth.signUp({ email, password });
            ensure(
              !error,
              login
                ? "Unable to sign in. Check your email and password or reset your password."
                : "Could not create an account. Try a stronger password or sign in if you already have an account.",
            );
            ensure(
              data.session,
              "Email confirmation is enabled on this server. Check your inbox before signing in.",
            );
          }}
        >
          {!update && (
            <label>
              Email
              <input
                name="email"
                type="email"
                autoComplete="username"
                required
              />
            </label>
          )}
          {!reset && (
            <label>
              {login ? "Password" : "New password"}
              <input
                name="password"
                type="password"
                required
                autoComplete={login ? "current-password" : "new-password"}
                minLength={login ? undefined : 8}
                placeholder={login ? undefined : "At least 8 characters"}
              />
            </label>
          )}
        </Form>
      )}
      {login ? (
        <>
          <button onClick={() => set("Create account")}>Create account</button>
          <button onClick={() => set("Reset password")}>
            Forgot password?
          </button>
        </>
      ) : (
        <button
          onClick={() => {
            notice(false);
            resetting = false;
            set("Sign in");
            onReset();
          }}
        >
          Back to sign in
        </button>
      )}
    </>
  );
}
