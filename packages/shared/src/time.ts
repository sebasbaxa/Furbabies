/**
 * Shop-local date arithmetic.
 *
 * The rule from `docs/PLAN.md` §8.2: absolute instants are stored as ISO UTC,
 * but business hours, "today's board" and capacity rules are all reckoned in
 * *shop local* time. Every conversion between the two lives here.
 *
 * Deliberately dependency-free and formatting-free. Presentation helpers
 * (`formatMoney`, `formatDayShort`, …) stay in the web app — the API has no use
 * for them, and keeping them out means this package pulls in nothing.
 *
 * For now shop-local means the host's local timezone. When shop settings gain a
 * real IANA zone, only this module changes.
 */

import type { DateOnly, ISODateTime, TimeOnly, Weekday } from "./types.js";

/**
 * Parse one of our ISO timestamps.
 *
 * Every timestamp in the domain is a full ISO 8601 UTC string by contract — see
 * `ISODateTime` — and the language spec requires `Date` to parse exactly that.
 */
export function parseInstant(value: ISODateTime | Date): Date {
  return typeof value === "string" ? new Date(value) : value;
}

/** The shop's calendar day for a given instant (defaults to now). */
export function todayDateOnly(now: Date = new Date()): DateOnly {
  return toDateOnly(now);
}

/**
 * Local calendar day of an instant.
 *
 * Built from the local getters rather than `toISOString().slice(0, 10)`, which
 * would silently return the UTC day and shift every evening booking in a
 * western timezone onto the following date.
 */
export function toDateOnly(date: Date | ISODateTime): DateOnly {
  const d = parseInstant(date);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** Local midnight at the start of a calendar day. */
export function fromDateOnly(day: DateOnly): Date {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y!, m! - 1, d!, 0, 0, 0, 0);
}

/** Local instant at a wall-clock time on a calendar day. */
export function atTime(day: DateOnly, time: TimeOnly): Date {
  const [y, m, d] = day.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  return new Date(y!, m! - 1, d!, hh!, mm!, 0, 0);
}

export function addDays(day: DateOnly, days: number): DateOnly {
  const d = fromDateOnly(day);
  d.setDate(d.getDate() + days);
  return toDateOnly(d);
}

export function addMinutes(instant: Date, minutes: number): Date {
  return new Date(instant.getTime() + minutes * 60_000);
}

export function weekdayOf(day: DateOnly): Weekday {
  return fromDateOnly(day).getDay() as Weekday;
}

/**
 * Signed whole-day difference, `a - b`, in shop-local days.
 *
 * Goes through local midnights rather than dividing raw millisecond
 * differences, so a DST boundary between the two dates doesn't produce a 23- or
 * 25-hour day and round to the wrong answer.
 */
export function daysBetween(a: DateOnly, b: DateOnly): number {
  const ms = fromDateOnly(a).getTime() - fromDateOnly(b).getTime();
  return Math.round(ms / 86_400_000);
}

export function isSameDay(a: ISODateTime | Date, b: DateOnly): boolean {
  return toDateOnly(a) === b;
}

/** Minutes since local midnight — used to position calendar blocks. */
export function minutesSinceMidnight(instant: ISODateTime | Date): number {
  const d = parseInstant(instant);
  return d.getHours() * 60 + d.getMinutes();
}

export function toISO(date: Date): ISODateTime {
  return date.toISOString();
}

/** Nights between two calendar days — the billable unit for boarding. */
export function nightsBetween(checkIn: DateOnly, checkOut: DateOnly): number {
  return Math.max(0, daysBetween(checkOut, checkIn));
}

/** Every calendar day in `[from, to]`, inclusive. */
export function eachDay(from: DateOnly, to: DateOnly): DateOnly[] {
  const out: DateOnly[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) out.push(day);
  return out;
}
