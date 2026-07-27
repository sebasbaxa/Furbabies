import { PrismaClient } from "@prisma/client";
import { env } from "./env.js";

/**
 * One client per process. Reused across hot reloads in development, where `tsx
 * watch` re-imports modules and would otherwise leak a connection pool per edit
 * until Postgres refuses new connections.
 */
const globalRef = globalThis as unknown as { __furbabiesPrisma?: PrismaClient };

export const prisma =
  globalRef.__furbabiesPrisma ??
  new PrismaClient({
    // Silent under test: the suite deliberately provokes constraint violations,
    // and logging each one buries the actual results in expected stack traces.
    log:
      env.NODE_ENV === "test"
        ? []
        : env.NODE_ENV === "development"
          ? ["warn", "error"]
          : ["error"],
  });

if (env.NODE_ENV !== "production") {
  globalRef.__furbabiesPrisma = prisma;
}

export type Tx = Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0];

/**
 * Postgres error codes we translate into HTTP responses.
 *
 * `23P01` is an exclusion-constraint violation — the groomer, kennel or dog
 * overlap guards firing. It means someone else booked the same resource
 * microseconds earlier, which is a 409, not a 500.
 */
export const PG_EXCLUSION_VIOLATION = "23P01";
export const PG_UNIQUE_VIOLATION = "23505";

export function isConstraintViolation(error: unknown, code: string): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === code
  );
}

/**
 * Prisma surfaces raw Postgres codes on `meta.code` for `$queryRaw`, and on
 * `code` for its own errors. Check both so callers don't have to.
 */
export function isExclusionViolation(error: unknown): boolean {
  if (isConstraintViolation(error, PG_EXCLUSION_VIOLATION)) return true;

  if (typeof error === "object" && error !== null && "meta" in error) {
    const meta = (error as { meta?: { code?: unknown } }).meta;
    if (meta?.code === PG_EXCLUSION_VIOLATION) return true;
  }

  // Prisma wraps some raw failures with the message only.
  return (
    error instanceof Error && error.message.includes("exclusion constraint")
  );
}
