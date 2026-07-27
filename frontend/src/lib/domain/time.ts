/**
 * Time for the web app: date *arithmetic* re-exported from `@furbabies/shared`,
 * date *formatting* defined here.
 *
 * The split matters. Arithmetic is domain logic the API must agree with to the
 * millisecond — two implementations would drift and let a booking through on the
 * wrong day. Formatting is presentation the API has no use for, so it stays out
 * of the shared package and off the server's dependency graph.
 *
 * Re-exporting rather than making callers import from two places keeps a single
 * import site for anything time-shaped; `@furbabies/shared` remains the one
 * definition of the logic.
 */

export {
  addDays,
  addMinutes,
  atTime,
  daysBetween,
  eachDay,
  fromDateOnly,
  isSameDay,
  minutesSinceMidnight,
  nightsBetween,
  parseInstant,
  toDateOnly,
  toISO,
  todayDateOnly,
  weekdayOf,
} from "@furbabies/shared";

import { format, formatDistanceStrict } from "date-fns";
import {
  daysBetween,
  fromDateOnly,
  parseInstant,
  todayDateOnly,
} from "@furbabies/shared";
import type { DateOnly, ISODateTime } from "@furbabies/shared";

// ---------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------

export function formatTime(instant: ISODateTime | Date): string {
  return format(parseInstant(instant), "h:mm a");
}

export function formatDayShort(day: DateOnly | Date): string {
  const d = typeof day === "string" ? fromDateOnly(day) : day;
  return format(d, "EEE d MMM");
}

export function formatDayLong(day: DateOnly | Date): string {
  const d = typeof day === "string" ? fromDateOnly(day) : day;
  return format(d, "EEEE, d MMMM yyyy");
}

export function formatDateTime(instant: ISODateTime | Date): string {
  return format(parseInstant(instant), "d MMM yyyy, h:mm a");
}

/** "Today" / "Tomorrow" / "Yesterday", else a short date. */
export function formatRelativeDay(day: DateOnly): string {
  const delta = daysBetween(day, todayDateOnly());
  if (delta === 0) return "Today";
  if (delta === 1) return "Tomorrow";
  if (delta === -1) return "Yesterday";
  return formatDayShort(day);
}

/** True when the relative label actually says something a date doesn't. */
export function hasRelativeDayLabel(day: DateOnly): boolean {
  return Math.abs(daysBetween(day, todayDateOnly())) <= 1;
}

/**
 * "Today · Fri 24 Jul", but just "Mon 27 Jul" further out — pairing the two
 * blindly renders the same string twice for any day beyond tomorrow.
 */
export function formatDayWithRelative(day: DateOnly): string {
  return hasRelativeDayLabel(day)
    ? `${formatRelativeDay(day)} · ${formatDayShort(day)}`
    : formatDayShort(day);
}

/** "3h 20m" — used for on-site clocks and grooming durations. */
export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

/** "3 nights" — boarding is sold by the night. */
export function formatNights(nights: number): string {
  return `${nights} ${nights === 1 ? "night" : "nights"}`;
}

/** Elapsed time since an instant, e.g. "2h 14m". */
export function formatElapsed(since: ISODateTime, now: Date = new Date()): string {
  const minutes = Math.max(
    0,
    Math.round((now.getTime() - parseInstant(since).getTime()) / 60_000),
  );
  return formatDuration(minutes);
}

export function formatDistanceToNow(instant: ISODateTime): string {
  return formatDistanceStrict(parseInstant(instant), new Date(), { addSuffix: true });
}

/** Cents → "$48.00". Money is always minor units in the domain. */
export function formatMoney(cents: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(cents / 100);
}
