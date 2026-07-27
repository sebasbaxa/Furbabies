/**
 * Daycare availability — the capacity-based model (`docs/PLAN.md` §2).
 *
 * The unit of booking is a *day*, not a time slot, and the constraint is how
 * many dogs are in the yard, segmented by play group. There is no resource to
 * assign; the only question is whether there's room.
 *
 * Pure functions over domain types. The API calls these inside the booking
 * transaction, *after* taking an advisory lock, to re-check capacity before
 * inserting (§8.1) — a count can't be expressed as a database constraint the
 * way an interval overlap can.
 */

import type {
  Blackout,
  Booking,
  BookingStatus,
  CapacityRule,
  DateOnly,
  DaycareAvailability,
  Dog,
  SizeGroup,
} from "../types.js";
import { addDays, toDateOnly, weekdayOf } from "../time.js";

/**
 * Statuses that occupy a spot. Cancellations and no-shows free the space;
 * waitlist entries never held one. A checked-out dog still consumed its place
 * for the day, so it stays counted.
 */
export const OCCUPYING_STATUSES: BookingStatus[] = [
  "CONFIRMED",
  "CHECKED_IN",
  "CHECKED_OUT",
  "COMPLETED",
];

export const ALL_SIZE_GROUPS: SizeGroup[] = ["SMALL", "MEDIUM", "LARGE", "GIANT"];

export type PlayGroup = "SMALL_DOGS" | "BIG_DOGS";

/**
 * Play groups share capacity: small dogs run with mediums, larges with giants.
 * Capacity is configured per size group but counted per play group, which is
 * what actually constrains the yard.
 */
export const PLAY_GROUP_OF: Record<SizeGroup, PlayGroup> = {
  SMALL: "SMALL_DOGS",
  MEDIUM: "SMALL_DOGS",
  LARGE: "BIG_DOGS",
  GIANT: "BIG_DOGS",
};

export const PLAY_GROUP_LABELS: Record<PlayGroup, string> = {
  SMALL_DOGS: "Small dogs",
  BIG_DOGS: "Big dogs",
};

export interface DaycareAvailabilityInput {
  date: DateOnly;
  sizeGroup: SizeGroup;
  capacityRules: CapacityRule[];
  bookings: Booking[];
  dogsById: Record<string, Dog>;
  blackouts?: Blackout[];
}

/** Remaining daycare spots for one play group on one day. */
export function getDaycareAvailability(
  input: DaycareAvailabilityInput,
): DaycareAvailability {
  const { date, sizeGroup, capacityRules, bookings, dogsById, blackouts = [] } = input;

  const isClosed = blackouts.some((b) => b.date === date);
  const capacity = capacityForGroup(capacityRules, date, sizeGroup);
  const booked = countBookedInPlayGroup({ date, sizeGroup, bookings, dogsById });

  return {
    date,
    sizeGroup,
    capacity,
    booked,
    remaining: isClosed ? 0 : Math.max(0, capacity - booked),
    isClosed,
  };
}

/** Total configured capacity across every size group sharing this play group. */
function capacityForGroup(
  rules: CapacityRule[],
  date: DateOnly,
  sizeGroup: SizeGroup,
): number {
  const weekday = weekdayOf(date);
  const playGroup = PLAY_GROUP_OF[sizeGroup];

  return rules
    .filter((r) => r.weekday === weekday && PLAY_GROUP_OF[r.sizeGroup] === playGroup)
    .reduce((sum, r) => sum + r.maxDogs, 0);
}

/**
 * Dogs occupying the play group that day.
 *
 * Two things matter here. **Only DAYCARE bookings count** — a dog in for a groom
 * isn't in the yard, and neither is a boarder unless daycare was bought
 * separately (`docs/PLAN.md` §8.7). And the count is deduplicated by dog, so a
 * dog with both a daycare day and a groom appointment is counted once.
 */
export function countBookedInPlayGroup(opts: {
  date: DateOnly;
  sizeGroup: SizeGroup;
  bookings: Booking[];
  dogsById: Record<string, Dog>;
}): number {
  const { date, sizeGroup, bookings, dogsById } = opts;
  const playGroup = PLAY_GROUP_OF[sizeGroup];

  const dogIds = new Set<string>();
  for (const booking of bookings) {
    if (booking.type !== "DAYCARE") continue;
    if (!OCCUPYING_STATUSES.includes(booking.status)) continue;
    if (toDateOnly(booking.startsAt) !== date) continue;

    const dog = dogsById[booking.dogId];
    if (!dog || PLAY_GROUP_OF[dog.sizeGroup] !== playGroup) continue;

    dogIds.add(booking.dogId);
  }
  return dogIds.size;
}

/** Availability across a window of days — powers the booking date picker. */
export function getDaycareAvailabilityRange(
  input: Omit<DaycareAvailabilityInput, "date"> & {
    startDate: DateOnly;
    days: number;
  },
): DaycareAvailability[] {
  const { startDate, days, ...rest } = input;
  return Array.from({ length: days }, (_, i) =>
    getDaycareAvailability({ ...rest, date: addDays(startDate, i) }),
  );
}

/** Occupancy for every play group on a day — the admin capacity meters. */
export function getDayOccupancy(opts: {
  date: DateOnly;
  capacityRules: CapacityRule[];
  bookings: Booking[];
  dogsById: Record<string, Dog>;
  blackouts?: Blackout[];
}): DaycareAvailability[] {
  // One representative size per play group avoids double-reporting.
  return (["SMALL", "LARGE"] as SizeGroup[]).map((sizeGroup) =>
    getDaycareAvailability({ ...opts, sizeGroup }),
  );
}
