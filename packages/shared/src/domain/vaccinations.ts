/**
 * Vaccination compliance.
 *
 * The trap this exists to avoid (`docs/PLAN.md` §8.3): validity is *relative to
 * the service date*, not to today. A dog cleared today may well be expired for a
 * booking three weeks out, and a dog that looks expired now may have been fine
 * for a visit last month. Every check therefore takes the date it is being
 * asked about.
 *
 * Shared because the API must *enforce* this and the web app wants to *preview*
 * it. Two implementations would drift, and the drift would let a dog through.
 */

import type { DateOnly, Dog, Vaccination, VaccinationType } from "../types.js";
import { addDays, daysBetween, todayDateOnly } from "../time.js";

/** Required to attend. Canine flu is recommended but not gating. */
export const REQUIRED_VACCINATIONS: VaccinationType[] = [
  "RABIES",
  "DHPP",
  "BORDETELLA",
];

export const VACCINATION_LABELS: Record<VaccinationType, string> = {
  RABIES: "Rabies",
  DHPP: "DHPP",
  BORDETELLA: "Bordetella",
  CANINE_FLU: "Canine Influenza",
};

/** Warn this far ahead of expiry so owners have time to get a booster. */
export const EXPIRY_WARNING_DAYS = 30;

export type VaccinationStatus =
  | "VALID"
  | "EXPIRING_SOON"
  | "EXPIRED_ON_SERVICE_DATE"
  | "MISSING";

export interface VaccinationCheck {
  type: VaccinationType;
  status: VaccinationStatus;
  required: boolean;
  expiresOn?: DateOnly;
  /** Days from the service date until expiry; negative means already expired. */
  daysUntilExpiry?: number;
}

export interface DogComplianceResult {
  /** False when any *required* vaccination is missing or expired on that date. */
  isCompliant: boolean;
  checks: VaccinationCheck[];
  /** Required vaccinations that block the booking outright. */
  blocking: VaccinationCheck[];
  /** Non-blocking things worth surfacing (expiring soon, missing flu shot). */
  warnings: VaccinationCheck[];
}

function findLatest(
  vaccinations: Vaccination[],
  type: VaccinationType,
): Vaccination | undefined {
  return vaccinations
    .filter((v) => v.type === type)
    .sort((a, b) => b.expiresOn.localeCompare(a.expiresOn))[0];
}

/** Status of one vaccination type as of `serviceDate`. */
export function checkVaccination(
  dog: Dog,
  type: VaccinationType,
  serviceDate: DateOnly = todayDateOnly(),
): VaccinationCheck {
  const required = REQUIRED_VACCINATIONS.includes(type);
  const record = findLatest(dog.vaccinations, type);

  if (!record) {
    return { type, status: "MISSING", required };
  }

  const daysUntilExpiry = daysBetween(record.expiresOn, serviceDate);

  let status: VaccinationStatus;
  if (daysUntilExpiry < 0) {
    status = "EXPIRED_ON_SERVICE_DATE";
  } else if (daysUntilExpiry <= EXPIRY_WARNING_DAYS) {
    status = "EXPIRING_SOON";
  } else {
    status = "VALID";
  }

  return { type, status, required, expiresOn: record.expiresOn, daysUntilExpiry };
}

/** Full compliance picture for a dog on a given service date. */
export function checkDogCompliance(
  dog: Dog,
  serviceDate: DateOnly = todayDateOnly(),
): DogComplianceResult {
  const allTypes: VaccinationType[] = [...REQUIRED_VACCINATIONS, "CANINE_FLU"];
  const checks = allTypes.map((type) => checkVaccination(dog, type, serviceDate));

  const blocking = checks.filter(
    (c) =>
      c.required &&
      (c.status === "MISSING" || c.status === "EXPIRED_ON_SERVICE_DATE"),
  );
  const warnings = checks.filter(
    (c) => c.status === "EXPIRING_SOON" || (!c.required && c.status === "MISSING"),
  );

  return { isCompliant: blocking.length === 0, checks, blocking, warnings };
}

/** Convenience gate for the booking flow and check-in. */
export function canAttendOn(dog: Dog, serviceDate: DateOnly): boolean {
  return checkDogCompliance(dog, serviceDate).isCompliant;
}

/**
 * A boarding stay spans nights, so compliance has to hold for the *whole*
 * range — a dog whose rabies lapses mid-stay cannot be admitted for it.
 * Returns the first non-compliant day, or undefined if the stay is clear.
 */
export function firstNonCompliantDay(
  dog: Dog,
  checkIn: DateOnly,
  checkOut: DateOnly,
): DateOnly | undefined {
  for (let day = checkIn; day <= checkOut; day = addDays(day, 1)) {
    if (!checkDogCompliance(dog, day).isCompliant) return day;
  }
  return undefined;
}

/**
 * Worst status across required vaccinations — drives the single badge shown on
 * dog cards and rosters.
 */
export function overallVaccinationStatus(
  dog: Dog,
  serviceDate: DateOnly = todayDateOnly(),
): VaccinationStatus {
  const checks = REQUIRED_VACCINATIONS.map((t) =>
    checkVaccination(dog, t, serviceDate),
  );
  const rank: Record<VaccinationStatus, number> = {
    MISSING: 3,
    EXPIRED_ON_SERVICE_DATE: 3,
    EXPIRING_SOON: 2,
    VALID: 1,
  };
  return checks.reduce<VaccinationStatus>(
    (worst, c) => (rank[c.status] > rank[worst] ? c.status : worst),
    "VALID",
  );
}

/** Dogs whose paperwork lapses within the window — the front desk's chase list. */
export function dogsNeedingBoosters(
  dogs: Dog[],
  withinDays: number = EXPIRY_WARNING_DAYS,
): Dog[] {
  const horizon = addDays(todayDateOnly(), withinDays);
  return dogs.filter((dog) => {
    if (!dog.isActive) return false;
    return overallVaccinationStatus(dog, horizon) !== "VALID";
  });
}

export function vaccinationStatusLabel(status: VaccinationStatus): string {
  switch (status) {
    case "VALID":
      return "Up to date";
    case "EXPIRING_SOON":
      return "Expiring soon";
    case "EXPIRED_ON_SERVICE_DATE":
      return "Expired";
    case "MISSING":
      return "Missing";
  }
}
