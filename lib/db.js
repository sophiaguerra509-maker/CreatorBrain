import { readFile, writeFile, rename, copyFile, access } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";

const DATA_DIR = path.resolve("data");
const DB_PATH = path.join(DATA_DIR, "db.json");
const SEED_PATH = path.join(DATA_DIR, "db.seed.json");

let cache = null;
let writeChain = Promise.resolve();

async function ensureDb() {
  try {
    await access(DB_PATH);
  } catch {
    await copyFile(SEED_PATH, DB_PATH);
  }
}

export async function load() {
  if (cache) return cache;
  await ensureDb();
  cache = JSON.parse(await readFile(DB_PATH, "utf8"));
  return cache;
}

async function persist() {
  const tmp = `${DB_PATH}.${process.pid}.tmp`;
  await writeFile(tmp, JSON.stringify(cache, null, 2));
  await rename(tmp, DB_PATH);
}

/**
 * Serializes every mutation so concurrent requests never interleave
 * a read-modify-write cycle on the JSON file.
 */
export function transaction(mutator) {
  const run = writeChain.then(async () => {
    const db = await load();
    const result = await mutator(db);
    await persist();
    return result;
  });
  writeChain = run.catch(() => {});
  return run;
}

export const newId = (prefix) => `${prefix}_${randomUUID().slice(0, 8)}`;
