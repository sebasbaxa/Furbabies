/**
 * Shop-local time helpers.
 *
 * The rule from `docs/PLAN.md` §8.2: absolute instants are stored as ISO UTC,
 * but business hours, "today's board" and capacity rules are all reckoned in
 * *shop local* time. Every conversion between the two lives in this file.
 *
 * For the mock scaffold, shop-local == the browser's local timezone. When the
 * backend lands this becomes a real IANA zone from shop settings and only this
 * module changes.
 */

import { format, formatDistanceStrict } from "date-fns";
import type { DateOnly, ISODateTime, TimeOnly, Weekday } from "@/lib/types";

/**
 * Parse one of our ISO timestamps.
 *
 * Deliberately not `date-fns/parseISO`: version 4.4.0 ships type declarations
 * for CommonJS only (250 `.d.cts` files against 162 `.d.ts`), so `parseISO` and
 * ~87 other functions fail to typecheck under ESM resolution. Every timestamp in
 * the domain is a full ISO 8601 UTC string by contract — see `ISODateTime` — and
 * the language spec requires `Date` to parse exactly that format, so this is a
 * faithful substitute rather than a workaround.
 */
function parseInstant(value: ISODateTime | Date): Date {
  return typeof value === "string" ? new Date(value) : value;
}

/** The shop's calendar day for a given instant (defaults to now). */
export function todayDateOnly(now: Date = new Date()): DateOnly {
  return toDateOnly(now);
}

/** Local calendar day of an instant. Not `toISOString()` — that would use UTC. */
export function toDateOnly(date: Date | ISODateTime): DateOnly {
  const d = parseInstant(date);
  return format(d, "yyyy-MM-dd");
}

/** Local midnight at the start of a calendar day. */
export function fromDateOnly(day: DateOnly): Date {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d, 0, 0, 0, 0);
}

/** Local instant at a wall-clock time on a calendar day. */
export function atTime(day: DateOnly, time: TimeOnly): Date {
  const [y, m, d] = day.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  return new Date(y, m - 1, d, hh, mm, 0, 0);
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

/** Signed whole-day difference, `a - b`, in shop-local days. */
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

// ---------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------

export function formatTime(instant: ISODateTime | Date): string {
  const d = parseInstant(instant);
  return format(d, "h:mm a");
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
  const d = parseInstant(instant);
  return format(d, "d MMM yyyy, h:mm a");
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
