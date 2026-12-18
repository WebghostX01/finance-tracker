import { afterAll, beforeEach } from "vitest";
import { resolveTestDatabaseUrl } from "./test-db.js";

// must happen before anything imports src/lib/prisma.ts (dotenv never overrides variables that are already set)
process.env.DATABASE_URL = resolveTestDatabaseUrl();
process.env.JWT_SECRET ??= "test-secret";

const { prisma } = await import("../src/lib/prisma.js");

beforeEach(async () => {
  await prisma.$executeRawUnsafe('TRUNCATE "Transaction", "Category", "User" RESTART IDENTITY CASCADE');
});

afterAll(async () => {
  await prisma.$disconnect();
});
