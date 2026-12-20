// Where the end-to-end tests run. Everything is local: the tests create users and data, so they
// must never point at the real (Neon) database.
export const API_PORT = 4100;
export const WEB_PORT = 4173;
export const API_URL = `http://localhost:${API_PORT}`;
export const WEB_URL = `http://localhost:${WEB_PORT}`;

// the Docker test database from docker-compose.yml (CI provides its own on port 5432)
const DEFAULT_DB = "postgresql://postgres:postgres@localhost:5433/trackr_test";

export function e2eDatabaseUrl(): string {
  const url = process.env.E2E_DATABASE_URL ?? DEFAULT_DB;
  const host = new URL(url).hostname;
  if (!["localhost", "127.0.0.1", "::1"].includes(host)) {
    throw new Error(
      `E2E_DATABASE_URL points at "${host}". End-to-end tests write to their database, so they only run against a local one ` +
        "(start it with `docker compose up -d` from the repo root)."
    );
  }
  return url;
}
