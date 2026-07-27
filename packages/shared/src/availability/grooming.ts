/**
 * Grooming availability — the resource-based model (`docs/PLAN.md` §2).
 *
 * Unlike daycare, the unit of booking is a *time slot on a specific groomer*,
 * and the length of that slot depends on the dog: a giant doodle full groom is
 * not a small terrier bath. The algorithm is:
 *
 *   groomer shift windows
 *     − existing appointments (padded by a cleanup buffer)
 *     − slots that would run past the end of the shift
 *     − slots in the past
 *   filtered by groomer skill
 *
 * This computes what to *offer*. It is not what guarantees correctness under
 * concurrency — a database EXCLUDE constraint on (groomer, time range) does
 * that, so two simultaneous bookings cannot both land.
 */

import type {
  AddOn,
  Blackout,
  Booking,
  DateOnly,
  Dog,
  GroomingSlot,
  Service,
  Shift,
  StaffProfile,
} from "../types.js";
import { addMinutes, atTime, toDateOnly, toISO, weekdayOf } from "../time.js";
import { resolveServiceDuration } from "../domain/pricing.js";
import { OCCUPYING_STATUSES } from "./daycare.js";

/** Candidate start times are generated on this grid. */
export const SLOT_STEP_MIN = 15;

/** Cleanup and hand-off time reserved around every appointment. */
export const BUFFER_MIN = 15;

interface Interval {
  start: number;
  end: number;
}

const overlaps = (a: Interval, b: Interval) => a.start < b.end && b.start < a.end;

export interface GroomingSlotsInput {
  date: DateOnly;
  service: Service;
  dog: Dog;
  staff: StaffProfile[];
  shifts: Shift[];
  bookings: Booking[];
  addOns?: AddOn[];
  blackouts?: Blackout[];
  /** Slots before this instant are filtered out. Defaults to now. */
  now?: Date;
}

/** Bookable grooming slots for a dog on a day, across all eligible groomers. */
export function getGroomingSlots(input: GroomingSlotsInput): GroomingSlot[] {
  const {
    date,
    service,
    dog,
    staff,
    shifts,
    bookings,
    addOns = [],
    blackouts = [],
    now = new Date(),
  } = input;

  if (blackouts.some((b) => b.date === date)) return [];

  const durationMin = resolveServiceDuration(service, dog, addOns);
  const weekday = weekdayOf(date);
  const groomers = eligibleGroomers(staff, service);

  const slots: GroomingSlot[] = [];

  for (const groomer of groomers) {
    const windows = shifts
      .filter((s) => s.staffId === groomer.id && s.weekday === weekday)
      .map((s) => ({
        start: atTime(date, s.startTime).getTime(),
        end: atTime(date, s.endTime).getTime(),
      }));

    if (windows.length === 0) continue;

    const busy = busyIntervalsFor(groomer.id, date, bookings);

    for (const window of windows) {
      for (
        let start = window.start;
        start + durationMin * 60_000 <= window.end;
        start += SLOT_STEP_MIN * 60_000
      ) {
        const candidate: Interval = { start, end: start + durationMin * 60_000 };

        if (start <= now.getTime()) continue;
        if (busy.some((b) => overlaps(candidate, b))) continue;

        slots.push({
          startsAt: toISO(new Date(candidate.start)),
          endsAt: toISO(new Date(candidate.end)),
          groomerId: groomer.id,
          groomerName: groomer.name,
          durationMin,
        });
      }
    }
  }

  return slots.sort(
    (a, b) =>
      a.startsAt.localeCompare(b.startsAt) ||
      a.groomerName.localeCompare(b.groomerName),
  );
}

/** Active groomers who hold the skill this service requires. */
export function eligibleGroomers(
  staff: StaffProfile[],
  service: Service,
): StaffProfile[] {
  return staff.filter((s) => {
    if (!s.isGroomer || !s.active) return false;
    if (!service.requiredSkill) return true;
    return s.skills.includes(service.requiredSkill);
  });
}

/** Existing appointments for a groomer that day, padded by the buffer. */
function busyIntervalsFor(
  groomerId: string,
  date: DateOnly,
  bookings: Booking[],
): Interval[] {
  return bookings
    .filter(
      (b) =>
        b.type === "GROOMING" &&
        b.groomerId === groomerId &&
        OCCUPYING_STATUSES.includes(b.status) &&
        toDateOnly(b.startsAt) === date,
    )
    .map((b) => ({
      start: addMinutes(new Date(b.startsAt), -BUFFER_MIN).getTime(),
      end: addMinutes(new Date(b.endsAt), BUFFER_MIN).getTime(),
    }));
}

/**
 * Collapse slots to distinct start times, keeping the first available groomer
 * for each. Customers pick a time; which groomer takes it is our problem.
 */
export function dedupeSlotsByTime(slots: GroomingSlot[]): GroomingSlot[] {
  const seen = new Set<string>();
  return slots.filter((slot) => {
    if (seen.has(slot.startsAt)) return false;
    seen.add(slot.startsAt);
    return true;
  });
}

/** Group slots into morning / afternoon buckets for the picker UI. */
export function groupSlotsByPartOfDay(
  slots: GroomingSlot[],
): { label: string; slots: GroomingSlot[] }[] {
  const morning = slots.filter((s) => new Date(s.startsAt).getHours() < 12);
  const afternoon = slots.filter((s) => new Date(s.startsAt).getHours() >= 12);

  return [
    { label: "Morning", slots: morning },
    { label: "Afternoon", slots: afternoon },
  ].filter((g) => g.slots.length > 0);
}

/** Whether a day has any grooming capacity at all — powers the date picker. */
export function hasGroomingAvailability(input: GroomingSlotsInput): boolean {
  return getGroomingSlots(input).length > 0;
}
