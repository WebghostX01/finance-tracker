import { execSync } from "node:child_process";
import { e2eDatabaseUrl } from "./env";

// Bring the local test database up to date and reset the demo account before the run.
export default function globalSetup() {
  const env = { ...process.env, DATABASE_URL: e2eDatabaseUrl() };
  const run = (command: string) => execSync(command, { cwd: "../server", env, stdio: "inherit" });
  run("npx prisma migrate deploy --config prisma7.config.ts");
  run("npm run seed");
}
