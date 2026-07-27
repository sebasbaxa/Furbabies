/**
 * Creates and migrates a dedicated test database once per run.
 *
 * Done programmatically rather than with `docker exec` or a compose init script
 * so the same code path works locally and against a CI service container — CI
 * has no `docker exec` into the database and may not have `psql` on PATH.
 */

import { execSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";

const TEST_DB = "furbabies_test";

function baseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "DATABASE_URL must be set to run tests (copy backend/.env.example to backend/.env).",
    );
  }
  return url;
}

/** Swap the database name in a Postgres URL, preserving query params. */
function withDatabase(url: string, database: string): string {
  const parsed = new URL(url);
  parsed.pathname = `/${database}`;
  return parsed.toString();
}

export default async function setup() {
  const base = baseUrl();
  const testUrl = withDatabase(base, TEST_DB);

  // Connect to the always-present `postgres` database to issue CREATE DATABASE,
  // which cannot run inside the database it creates.
  const admin = new PrismaClient({
    datasources: { db: { url: withDatabase(base, "postgres") } },
  });

  try {
    await admin.$executeRawUnsafe(`CREATE DATABASE "${TEST_DB}"`);
    console.log(`[tests] created database ${TEST_DB}`);
  } catch (error) {
    // 42P04 = duplicate_database. Anything else is a real problem.
    const message = error instanceof Error ? error.message : String(error);
    if (!message.includes("already exists") && !message.includes("42P04")) throw error;
  } finally {
    await admin.$disconnect();
  }

  execSync("npx prisma migrate deploy", {
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: testUrl },
  });

  // Every worker and the app under test read this.
  process.env.DATABASE_URL = testUrl;
  process.env.NODE_ENV = "test";
}
