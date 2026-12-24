import { createClient } from "@supabase/supabase-js";
import Dexie, { type Table } from "dexie";
import { ensure, today } from "../domain";
import type { Key } from "../storage";
import {
  mutation,
  renewal,
  snapshot,
  type Book,
  type Mutation,
} from "./domain";
const url = import.meta.env.VITE_SUPABASE_URL,
  key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
// A reset link may open in a new tab. Keep actual sessions tab-scoped.
const authStore = (name: string) =>
  name.endsWith("-code-verifier") ? localStorage : sessionStorage;
function connect() {
  if (!key || !/^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1):/.test(url))
    return;
  try {
    return createClient(url, key, {
      auth: {
        flowType: "pkce",
        storage: {
          getItem: (name) => authStore(name).getItem(name),
          setItem: (name, value) => authStore(name).setItem(name, value),
          removeItem: (name) => authStore(name).removeItem(name),
        },
        detectSessionInUrl: false,
      },
      realtime: { logLevel: "error", logger: () => {} },
    });
  } catch {
    return;
  }
}
export const cloud = connect();
export async function membership(
  action: string,
  arg: Record<string, unknown> = {},
) {
  const { data, error } = await cloud!.rpc("our_membership", { action, arg });
  ensure(
    !error,
    "Request failed. Check your session, membership and connection.",
  );
  ensure(!data?.error, data?.error);
  return data;
}
export async function fetchBook(target: string, actor: string) {
  const { data, error } = await cloud!.rpc("our_snapshot", { target });
  if (error) throw Error(error.message === "denied" ? "denied" : "unavailable");
  const book = snapshot.parse(data);
  ensure(
    book.room.id === target && book.members.some((m) => m.id === actor),
    "denied",
  );
  return book;
}
type Stored = {
  op: string;
  scope: string;
  iv?: Uint8Array<ArrayBuffer>;
  value: ArrayBuffer;
};
class Queue extends Dexie {
  pending!: Table<Stored, string>;
  constructor() {
    super("our-wallet-v1");
    this.version(1).stores({ pending: "op,scope" });
  }
}
const db = new Queue();
const enc = new TextEncoder();
export async function storeChange(m: Mutation, scope: string, k?: Key) {
  const plain = enc.encode(JSON.stringify(mutation.parse(m)));
  if (!k) return db.pending.put({ op: m.op, scope, value: plain.buffer });
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const value = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: enc.encode(scope) },
    k.key,
    plain,
  );
  return db.pending.put({ op: m.op, scope, iv, value });
}
export async function pending(scope: string, k?: Key) {
  const rows = await db.pending.where({ scope }).toArray();
  return (
    await Promise.all(
      rows.map(async (r) => {
        const plain = r.iv
          ? await crypto.subtle.decrypt(
              { name: "AES-GCM", iv: r.iv, additionalData: enc.encode(scope) },
              k!.key,
              r.value,
            )
          : r.value;
        const m = mutation.parse(JSON.parse(new TextDecoder().decode(plain)));
        ensure(
          m.op === r.op && scope === partition(m.actor, m.target),
          "Invalid queue.",
        );
        return m;
      }),
    )
  ).sort((a, b) => a.created.localeCompare(b.created));
}
export const partition = (actor: string, target: string) =>
  JSON.stringify([url, actor, target]);
export const discard = (op: string) => db.pending.delete(op);
export const purge = (scope: string) => db.pending.where({ scope }).delete();
// Only prune after a successful server membership lookup for this account.
export async function pruneRevoked(actor: string, live?: string) {
  const scopes = await db.pending.orderBy("scope").uniqueKeys();
  for (const key of scopes) {
    if (typeof key !== "string") continue;
    const [project, user, target] = JSON.parse(key);
    if (project === url && user === actor && target !== live) await purge(key);
  }
}
export const hasPending = () => db.pending.count();
export async function send(
  m: Mutation,
): Promise<"Saved" | "Failed" | "Conflict"> {
  const { data, error } = await cloud!.rpc("our_write", {
    target: m.target,
    change: m,
  });
  if (error?.message === "denied") throw Error("denied");
  if (
    error &&
    (!error.code || error.code === "PGRST301" || error.code === "PGRST303")
  )
    throw Error("unavailable");
  return error
    ? "Failed"
    : data === "conflict"
      ? "Conflict"
      : data === "saved" || data === "duplicate"
        ? "Saved"
        : "Failed";
}
export function operation(
  actor: string,
  target: string,
  change: Pick<Mutation, "id" | "kind" | "body" | "version" | "remove">,
): Mutation {
  return mutation.parse({
    ...change,
    op: crypto.randomUUID(),
    actor,
    target,
    created: new Date().toISOString(),
    state: "Pending",
    retries: 0,
  });
}
export function automatic(book: Book, actor: string) {
  const now = today("Asia/Jakarta");
  return book.items
    .filter(
      (x) =>
        x.kind === "Subscription" &&
        x.body.mode === "Automatic" &&
        !x.body.archived,
    )
    .map((x) =>
      operation(actor, book.room.id, {
        kind: "Expense",
        id: crypto.randomUUID(),
        version: 0,
        remove: false,
        body: renewal(x, book.items),
      }),
    )
    .filter((m) => m.body.date <= now);
}
