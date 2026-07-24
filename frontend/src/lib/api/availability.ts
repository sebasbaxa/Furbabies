/**
 * Availability reads.
 *
 * Thin async wrappers over the pure engine in `src/lib/availability/*`. When the
 * backend lands these become network calls and the engine itself moves server
 * side untouched — including the locked capacity re-check that has to happen
 * inside the booking transaction (`docs/PLAN.md` §8.1).
 */

import type {
  DateOnly,
  DaycareAvailability,
  GroomingSlot,
  SizeGroup,
} from "@/lib/types";
import { store } from "@/lib/mock/store";
import {
  addOns as addOnFixtures,
  blackouts,
  capacityRules,
  isOpenOn,
  services as serviceFixtures,
  shifts,
  staff,
} from "@/lib/mock/fixtures";
import {
  getDaycareAvailability as computeDaycare,
  getDaycareAvailabilityRange as computeDaycareRange,
} from "@/lib/availability/daycare";
import {
  dedupeSlotsByTime,
  getGroomingSlots as computeGroomingSlots,
} from "@/lib/availability/grooming";
import { addDays } from "@/lib/domain/time";
import { NotFoundError, respond } from "./_client";

function dogsById() {
  return Object.fromEntries(store.data.dogs.map((d) => [d.id, d]));
}

export async function getDaycareAvailability(
  date: DateOnly,
  sizeGroup: SizeGroup,
): Promise<DaycareAvailability> {
  return respond(
    computeDaycare({
      date,
      sizeGroup,
      capacityRules,
      bookings: store.data.bookings,
      dogsById: dogsById(),
      blackouts,
    }),
  );
}

export async function getDaycareAvailabilityRange(
  startDate: DateOnly,
  days: number,
  sizeGroup: SizeGroup,
): Promise<DaycareAvailability[]> {
  const range = computeDaycareRange({
    startDate,
    days,
    sizeGroup,
    capacityRules,
    bookings: store.data.bookings,
    dogsById: dogsById(),
    blackouts,
  });

  // Closed days have no capacity configured at all — mark them explicitly so the
  // picker can grey them out rather than showing "0 left".
  return respond(
    range.map((day) => (isOpenOn(day.date) ? day : { ...day, isClosed: true, remaining: 0 })),
  );
}

export interface GroomingSlotQuery {
  date: DateOnly;
  serviceId: string;
  dogId: string;
  addOnIds?: string[];
  /** Collapse to distinct start times rather than one row per groomer. */
  dedupe?: boolean;
}

export async function getGroomingSlots(query: GroomingSlotQuery): Promise<GroomingSlot[]> {
  const service = serviceFixtures.find((s) => s.id === query.serviceId);
  if (!service) throw new NotFoundError("Service", query.serviceId);

  const dog = store.data.dogs.find((d) => d.id === query.dogId);
  if (!dog) throw new NotFoundError("Dog", query.dogId);

  const selectedAddOns = addOnFixtures.filter((a) =>
    (query.addOnIds ?? []).includes(a.id),
  );

  const slots = computeGroomingSlots({
    date: query.date,
    service,
    dog,
    staff,
    shifts,
    bookings: store.data.bookings,
    addOns: selectedAddOns,
    blackouts,
  });

  return respond(query.dedupe ? dedupeSlotsByTime(slots) : slots);
}

/** Which days in a window have any grooming capacity — powers the date picker. */
export async function getGroomingDayAvailability(
  startDate: DateOnly,
  days: number,
  query: Omit<GroomingSlotQuery, "date">,
): Promise<{ date: DateOnly; slotCount: number; isClosed: boolean }[]> {
  const service = serviceFixtures.find((s) => s.id === query.serviceId);
  if (!service) throw new NotFoundError("Service", query.serviceId);

  const dog = store.data.dogs.find((d) => d.id === query.dogId);
  if (!dog) throw new NotFoundError("Dog", query.dogId);

  const selectedAddOns = addOnFixtures.filter((a) =>
    (query.addOnIds ?? []).includes(a.id),
  );

  const result = Array.from({ length: days }, (_, i) => {
    const date = addDays(startDate, i);
    if (!isOpenOn(date)) return { date, slotCount: 0, isClosed: true };

    const slots = computeGroomingSlots({
      date,
      service,
      dog,
      staff,
      shifts,
      bookings: store.data.bookings,
      addOns: selectedAddOns,
      blackouts,
    });

    return {
      date,
      slotCount: dedupeSlotsByTime(slots).length,
      isClosed: blackouts.some((b) => b.date === date),
    };
  });

  return respond(result);
}
