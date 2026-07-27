import { beforeAll, beforeEach, afterAll } from "vitest";
import { PrismaClient } from "@prisma/client";

/**
 * `globalSetup` runs in a separate process, so its `process.env` mutation does
 * not reach the workers. Point this process at the test database before
 * anything imports `src/db.ts` and captures the URL.
 */
if (!process.env.DATABASE_URL?.includes("furbabies_test")) {
  const url = new URL(process.env.DATABASE_URL!);
  url.pathname = "/furbabies_test";
  process.env.DATABASE_URL = url.toString();
}
process.env.NODE_ENV = "test";

const prisma = new PrismaClient();

/**
 * Truncate rather than delete-per-table: one statement, FK order handled by
 * CASCADE, and it resets sequences so ids don't drift across a long run.
 */
export async function truncateAll() {
  await prisma.$executeRawUnsafe(`
    TRUNCATE TABLE
      "payments", "invoice_lines", "invoices", "credit_ledger_entries",
      "attendance", "booking_add_ons", "bookings", "waitlist_entries",
      "subscriptions", "plans", "credit_packs",
      "vaccinations", "dogs", "customer_profiles",
      "shifts", "staff_profiles", "users",
      "services", "add_ons", "kennels", "capacity_rules", "business_hours", "blackouts"
    RESTART IDENTITY CASCADE;
  `);
}

beforeAll(async () => {
  await prisma.$connect();
});

beforeEach(async () => {
  await truncateAll();
});

afterAll(async () => {
  await prisma.$disconnect();
});
