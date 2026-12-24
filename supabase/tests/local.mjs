import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
export async function database() {
  const db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create schema auth; create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;`);
  for (const f of readdirSync("supabase/migrations").sort())
    await db.exec(readFileSync("supabase/migrations/" + f, "utf8"));
  return db;
}
export function call(db, user, name, args) {
  return db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [
      user,
    ]);
    await tx.exec(
      user ? "set local role authenticated" : "set local role anon",
    );
    const sql = {
      our_membership: "our_membership($1,$2)",
      our_snapshot: "our_snapshot($1)",
      our_recover: "our_recover($1,$2,$3)",
      our_write: "our_write($1,$2)",
    }[name];
    if (!sql) throw Error();
    return (await tx.query("select public." + sql + " result", args)).rows[0]
      .result;
  });
}
