import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    globalSetup: ["tests/global-setup.ts"], // applies migrations to the test database once
    setupFiles: ["tests/setup.ts"], // points Prisma at the test database, empties it before each test
    fileParallelism: false, // test files share one database
  },
});
