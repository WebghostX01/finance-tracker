import { execSync } from "node:child_process";
import { resolveTestDatabaseUrl } from "./test-db.js";

// runs once before all test files: bring the test database schema up to date
export default function setup() {
  execSync("npx prisma migrate deploy --config prisma7.config.ts", {
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: resolveTestDatabaseUrl() },
  });
}
