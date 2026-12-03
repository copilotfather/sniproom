import { spawnSync } from "node:child_process";
import { projectRoot } from "./sites-env.mjs";

const databaseId = process.env.SNIPROOM_D1_ID;
if (!databaseId || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(databaseId)
  || databaseId === "00000000-0000-4000-8000-000000000000"
  || !process.env.SNIPROOM_D1_NAME) {
  throw new Error("Set SNIPROOM_D1_NAME and SNIPROOM_D1_ID to the remote D1 database.");
}

const commands = [
  ["scripts/run-framework.mjs", "build"],
  ["node_modules/wrangler/bin/wrangler.js", "d1", "migrations", "apply", "DB", "--remote", "--config", "dist/server/wrangler.json"],
  ["node_modules/wrangler/bin/wrangler.js", "deploy", "--config", "dist/server/wrangler.json"],
];
for (const args of commands) {
  const result = spawnSync(process.execPath, args, { cwd: projectRoot, stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
