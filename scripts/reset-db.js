import { copyFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
await copyFile(path.join(root, "data", "db.seed.json"), path.join(root, "data", "db.json"));
console.log("Base de datos restaurada desde data/db.seed.json");
