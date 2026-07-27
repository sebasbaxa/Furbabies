/**
 * Boarding availability — the interval model, and the third distinct scheduling
 * problem in the system.
 *
 * Daycare counts dogs per day. Grooming assigns a time slot on a groomer.
 * Boarding is neither: a stay occupies **one specific run for a span of
 * nights**, so the question is "is any suitable kennel free for the whole
 * range?" — a range-overlap problem, not a count and not a slot search.
 *
 * Half-open intervals throughout: a stay `[checkIn, checkOut)` occupies the
 * nights of check-in up to but *not including* check-out. That's what makes
 * back-to-back stays work — one dog leaving on the 5th and another arriving on
 * the 5th share no night and must not collide.
 *
 * As with grooming, this computes what to *offer*. Correctness under
 * concurrency comes from a database EXCLUDE constraint on (kennel, time range).
 */

import type {
  Blackout,
  Booking,
  DateOnly,
  Kennel,
  KennelAvailability,
  SizeGroup,
} from "../types.js";
import { addDays, atTime, nightsBetween, parseInstant } from "../time.js";
import { sizeRank } from "../domain/pricing.js";
import { OCCUPYING_STATUSES } from "./daycare.js";

/**
 * Wall-clock times a stay is assumed to run between. Boarding is sold by the
 * night but stored as instants, and these anchor the conversion.
 */
export const BOARDING_CHECK_IN_TIME = "12:00";
export const BOARDING_CHECK_OUT_TIME = "11:00";

/** The instants a `[checkIn, checkOut)` stay actually occupies. */
export function boardingInterval(checkIn: DateOnly, checkOut: DateOnly) {
  return {
    startsAt: atTime(checkIn, BOARDING_CHECK_IN_TIME),
    endsAt: atTime(checkOut, BOARDING_CHECK_OUT_TIME),
  };
}

export interface BoardingAvailabilityInput {
  checkIn: DateOnly;
  checkOut: DateOnly;
  /** The dog's size — a run must be at least this big. */
  sizeGroup: SizeGroup;
  kennels: Kennel[];
  bookings: Booking[];
  blackouts?: Blackout[];
  /** Ignore this booking when re-checking an existing stay. */
  excludeBookingId?: string;
}

/**
 * Runs free for the entire stay.
 *
 * A dog can go in any run rated at least its own size — a small dog in a large
 * run is fine, the reverse is not — and the list is returned smallest-run-first
 * so assigning the first result doesn't waste a giant suite on a terrier.
 */
export function getBoardingAvailability(
  input: BoardingAvailabilityInput,
): KennelAvailability[] {
  const {
    checkIn,
    checkOut,
    sizeGroup,
    kennels,
    bookings,
    blackouts = [],
    excludeBookingId,
  } = input;

  const nights = nightsBetween(checkIn, checkOut);
  if (nights < 1) return [];

  // A closure anywhere in the range means we can't take the stay at all.
  const closed = blackouts.some((b) => b.date >= checkIn && b.date < checkOut);
  if (closed) return [];

  const { startsAt, endsAt } = boardingInterval(checkIn, checkOut);
  const wanted = { start: startsAt.getTime(), end: endsAt.getTime() };

  const occupied = occupiedKennelIds(bookings, wanted, excludeBookingId);

  return kennels
    .filter((k) => k.isActive)
    .filter((k) => sizeRank(k.sizeClass) >= sizeRank(sizeGroup))
    .filter((k) => !occupied.has(k.id))
    .sort(
      (a, b) => sizeRank(a.sizeClass) - sizeRank(b.sizeClass) || a.name.localeCompare(b.name),
    )
    .map((k) => ({
      kennelId: k.id,
      kennelName: k.name,
      sizeClass: k.sizeClass,
      checkIn,
      checkOut,
      nights,
    }));
}

/** Kennels with an occupying stay overlapping the requested interval. */
function occupiedKennelIds(
  bookings: Booking[],
  wanted: { start: number; end: number },
  excludeBookingId?: string,
): Set<string> {
  const ids = new Set<string>();

  for (const booking of bookings) {
    if (booking.type !== "BOARDING") continue;
    if (!booking.kennelId) continue;
    if (booking.id === excludeBookingId) continue;
    if (!OCCUPYING_STATUSES.includes(booking.status)) continue;

    const start = parseInstant(booking.startsAt).getTime();
    const end = parseInstant(booking.endsAt).getTime();

    // Half-open overlap: touching endpoints do not collide.
    if (start < wanted.end && wanted.start < end) ids.add(booking.kennelId);
  }

  return ids;
}

/** Whether the stay can be taken at all. */
export function hasBoardingAvailability(input: BoardingAvailabilityInput): boolean {
  return getBoardingAvailability(input).length > 0;
}

/** The run to assign — smallest that fits, so big suites stay free. */
export function pickKennel(
  input: BoardingAvailabilityInput,
): KennelAvailability | undefined {
  return getBoardingAvailability(input)[0];
}

/**
 * Per-night occupancy across the stay — what the admin board shows, and how you
 * spot the one night in the middle of a week that is full.
 */
export function getBoardingOccupancy(opts: {
  from: DateOnly;
  to: DateOnly;
  kennels: Kennel[];
  bookings: Booking[];
}): { date: DateOnly; occupied: number; total: number; remaining: number }[] {
  const { from, to, kennels, bookings } = opts;
  const total = kennels.filter((k) => k.isActive).length;

  const nights: { date: DateOnly; occupied: number; total: number; remaining: number }[] =
    [];

  for (let day = from; day < to; day = addDays(day, 1)) {
    const { startsAt, endsAt } = boardingInterval(day, addDays(day, 1));
    const occupied = occupiedKennelIds(bookings, {
      start: startsAt.getTime(),
      end: endsAt.getTime(),
    }).size;

    nights.push({ date: day, occupied, total, remaining: Math.max(0, total - occupied) });
  }

  return nights;
}
