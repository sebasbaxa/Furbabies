import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // A separate database from development, created and migrated by
    // globalSetup. Tests truncate between cases, so pointing them at the dev
    // database would silently destroy the seed you were working with.
    globalSetup: ["./tests/global-setup.ts"],
    setupFiles: ["./tests/setup.ts"],
    // Every test shares one database, so they must not interleave.
    fileParallelism: false,
    pool: "forks",
    poolOptions: { forks: { singleFork: true } },
    testTimeout: 30_000,
    hookTimeout: 60_000,
    include: ["tests/**/*.test.ts"],
  },
});
