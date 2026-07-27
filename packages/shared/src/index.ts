/**
 * @furbabies/shared — the contract between the API and the web app.
 *
 * Domain types, the business rules the server enforces and the client previews,
 * and the three availability engines. Deliberately free of framework and I/O
 * concerns so both sides can import it.
 */

export * from "./types.js";
export * from "./time.js";

export * from "./domain/vaccinations.js";
export * from "./domain/credits.js";
export * from "./domain/pricing.js";
export * from "./domain/policy.js";

export * from "./availability/daycare.js";
export * from "./availability/grooming.js";
export * from "./availability/boarding.js";

export * from "./schemas.js";
