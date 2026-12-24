import { useEffect, useRef, useState } from "react";
import type { Key } from "../storage";
import { ensure } from "../domain";
import {
  automatic,
  cloud,
  discard,
  fetchBook,
  operation,
  partition,
  pending,
  purge,
  send,
  storeChange,
} from "./cloud";
import type { Book, Body, Item, Kind, Mutation } from "./domain";
export function useBook(
  actor: string,
  target: string,
  k: Key | undefined,
  exit: (message: string) => void,
) {
  const [book, set] = useState<Book>(),
    [queue, list] = useState<Mutation[]>([]),
    [status, label] = useState("Synchronizing");
  const scope = partition(actor, target),
    wake = useRef(() => {}),
    alive = useRef(false);
  useEffect(() => {
    let closed = false,
      busy = false,
      again = false,
      failures = 0,
      last = 0,
      timer: number;
    alive.current = true;
    async function refresh() {
      if (closed) return;
      if (busy) {
        again = true;
        return;
      }
      busy = true;
      clearTimeout(timer);
      try {
        if (!navigator.onLine) throw Error("offline");
        label("Synchronizing");
        const { data, error } = await cloud!.auth.getUser();
        if (
          error?.status === 401 ||
          error?.status === 403 ||
          (!error && data.user?.id !== actor)
        ) {
          exit("Sign in again to verify shared access.");
          return;
        }
        if (error) throw Error("unavailable");
        if (closed) return;
        let next = await fetchBook(target, actor);
        if (closed) return;
        last = Date.now();
        if (next.room.archived) {
          await purge(scope);
          if (bookActive) {
            exit(
              "This workspace is now archived. Open Our Wallet for read-only access.",
            );
            return;
          }
        } else bookActive = true;
        set(next);
        let edits = await pending(scope, k);
        list(edits);
        if (!next.room.archived) {
          for (const edit of edits) {
            if (closed) return;
            if (edit.state !== "Pending") break;
            let state: "Failed" | "Saved" | "Conflict";
            try {
              state = await send(edit);
            } catch (e) {
              await storeChange(
                { ...edit, retries: edit.retries + 1 },
                scope,
                k,
              );
              throw e;
            }
            if (state !== "Saved") {
              await storeChange({ ...edit, state }, scope, k);
              break;
            }
            await discard(edit.op);
          }
          if (edits.length) {
            next = await fetchBook(target, actor);
            if (closed) return;
            set(next);
            edits = await pending(scope, k);
            list(edits);
          }
          if (!edits.length && !closed) {
            const batch = automatic(next, actor);
            if (batch.length) {
              await storeChange(batch[0], scope, k);
              edits = await pending(scope, k);
              list(edits);
              again = true;
            }
          }
        }
        failures = 0;
        label(edits[0]?.state || "Synced");
      } catch (e) {
        if (closed) return;
        if (e instanceof Error && e.message === "denied") {
          await purge(scope);
          exit("Access revoked. Shared changes stopped.");
          return;
        }
        failures++;
        label(
          last
            ? "Offline or unavailable · last verified records"
            : "Access unavailable · retrying",
        );
      } finally {
        busy = false;
        if (!closed)
          timer = window.setTimeout(
            refresh,
            again
              ? 200
              : failures
                ? Math.min(60000, 1500 * 2 ** failures)
                : 30000,
          );
        again = false;
      }
    }
    let bookActive = false;
    wake.current = refresh;
    const channel = cloud!
      .channel("our-" + target)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "our_revision",
          filter: "room=eq." + target,
        },
        refresh,
      )
      .subscribe();
    const expire = () => {
      if (last && Date.now() - last >= 15 * 60000)
        exit("Reconnect to verify shared access.");
    };
    const clock = setInterval(expire, 3000);
    function resume() {
      expire();
      if (!document.hidden) void refresh();
    }
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("online", refresh);
    window.addEventListener("offline", refresh);
    void refresh();
    return () => {
      closed = true;
      alive.current = false;
      clearTimeout(timer);
      clearInterval(clock);
      void cloud!.removeChannel(channel);
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("online", refresh);
      window.removeEventListener("offline", refresh);
    };
  }, [actor, target, k, scope, exit]);
  async function save(kind: Kind, body: Body, x?: Item, remove = false) {
    ensure(book && !book.room.archived && alive.current, "Access unavailable.");
    const m = operation(actor, target, {
      id: x?.id || crypto.randomUUID(),
      kind,
      body,
      version: x?.version || 0,
      remove,
    });
    if (kind === "Link") {
      ensure(navigator.onLine, "Reconnect before changing permissions.");
      ensure(
        (await send(m)) === "Saved",
        "Permission or version changed. Reload and review.",
      );
    } else {
      ensure(
        !queue.some((q) => q.id === m.id),
        "Resolve the pending change first.",
      );
      await storeChange(m, scope, k);
      list(await pending(scope, k));
      label("Pending");
    }
    wake.current();
  }
  async function resolve(m: Mutation, replace: boolean) {
    if (replace) {
      const current = book?.items.find((x) => x.id === m.id);
      ensure(current, "Record unavailable.");
      await storeChange(
        { ...m, version: current.version, state: "Pending" },
        scope,
        k,
      );
    } else await discard(m.op);
    list(await pending(scope, k));
    wake.current();
  }
  return { book, queue, status, save, resolve, refresh: () => wake.current() };
}
