import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

/** Load a .env file without overriding variables the process already has. */
export function loadDotEnv(path: string): void {
  if (!existsSync(path)) return;
  const text = readFileSync(path, "utf8");
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

export function loadRepoEnv(): void {
  loadDotEnv(resolve(process.cwd(), ".env"));
  loadDotEnv(resolve(process.cwd(), "../../.env"));
}
