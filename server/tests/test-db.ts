import { config } from "dotenv";

// Returns the test database URL, refusing anything that could be the real database.
export function resolveTestDatabaseUrl(): string {
  const fileEnv: Record<string, string> = {};
  config({ processEnv: fileEnv, quiet: true }); // read server/.env without touching process.env

  const url = process.env.TEST_DATABASE_URL ?? fileEnv.TEST_DATABASE_URL;
  if (!url) {
    throw new Error(
      "TEST_DATABASE_URL is not set. Start the test database with `docker compose up -d` " +
        "and add TEST_DATABASE_URL to server/.env (see .env.example)."
    );
  }
  if (url === fileEnv.DATABASE_URL || url === process.env.DATABASE_URL) {
    throw new Error("TEST_DATABASE_URL is the same as DATABASE_URL. Tests wipe their database: use a separate one.");
  }
  if (new URL(url).hostname.endsWith("neon.tech")) {
    throw new Error("TEST_DATABASE_URL points at Neon. Tests wipe their database: use the local Docker one.");
  }
  return url;
}
