import Dexie, { type Table } from "dexie";
import { ensure, validate, type Data } from "./domain";
export type Key = { key: CryptoKey; salt: string };
type Box = { salt: string; iv: string; cipher: string };
export type RecordData = { id: number; rev: number; body: Box | Data };
export class Journal extends Dexie {
  records!: Table<RecordData, number>;
  constructor(name = "personal-tracker") {
    super(name);
    this.version(1).stores({ records: "id" });
  }
}
export const db = new Journal();
const bytes = (n: number) => crypto.getRandomValues(new Uint8Array(n));
const encode = (b: Uint8Array) => {
  let s = "";
  for (let i = 0; i < b.length; i += 8192)
    s += String.fromCharCode(...b.subarray(i, i + 8192));
  return btoa(s);
};
const decode = (s: string) => Uint8Array.from(atob(s), (x) => x.charCodeAt(0));
const utf = new TextEncoder();
export async function derive(
  secret: string,
  salt = encode(bytes(16)),
): Promise<Key> {
  const material = await crypto.subtle.importKey(
    "raw",
    utf.encode(secret),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return {
    salt,
    key: await crypto.subtle.deriveKey(
      {
        name: "PBKDF2",
        iterations: 600000,
        salt: decode(salt),
        hash: "SHA-256",
      },
      material,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    ),
  };
}
export async function seal(d: Data, k: Key): Promise<Box> {
  const iv = bytes(12);
  return {
    salt: k.salt,
    iv: encode(iv),
    cipher: encode(
      new Uint8Array(
        await crypto.subtle.encrypt(
          { name: "AES-GCM", iv },
          k.key,
          utf.encode(JSON.stringify(d)),
        ),
      ),
    ),
  };
}
export async function openBox(box: Box, secret: string) {
  const k = await derive(secret, box.salt);
  const data = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: decode(box.iv) },
    k.key,
    decode(box.cipher),
  );
  return { data: validate(JSON.parse(new TextDecoder().decode(data))), k };
}
export async function save(input: Data, rev: number, k?: Key, store = db) {
  const data = validate(input),
    body = k ? await seal(data, k) : data;
  await store.transaction("rw", store.records, async () => {
    ensure(
      ((await store.records.get(1))?.rev ?? 0) === rev,
      "Updated elsewhere. Reload before continuing.",
    );
    await store.records.put({ id: 1, rev: rev + 1, body });
  });
  return { data, rev: rev + 1, k };
}
export async function backup(d: Data, secret: string) {
  return JSON.stringify({
    schema: 2,
    app: "2.0.0",
    created: new Date().toISOString(),
    body: secret ? await seal(d, await derive(secret)) : d,
  });
}
export async function restore(text: string, secret: string) {
  const file = JSON.parse(text);
  ensure([1, 2].includes(file.schema) && file.body, "Unsupported backup.");
  return "cipher" in file.body
    ? (await openBox(file.body, secret)).data
    : validate(file.body);
}
