/**
 * Booking policy — cancellation windows and late-pickup fees.
 *
 * Kept as one configurable module rather than scattered conditionals, per
 * `docs/PLAN.md` §8.4. In the real system these become shop settings.
 */

import type { Booking, BookingStatus, Cents, ISODateTime, TimeOnly } from "../types.js";
import { atTime, parseInstant, toDateOnly } from "../time.js";

export const POLICY = {
  /** Cancel at least this far ahead to get the credit back. */
  cancellationWindowHours: 24,
  /** Boarding books out further and is harder to refill — a longer window. */
  boardingCancellationWindowHours: 72,
  /** Grace period after closing before late fees start. */
  latePickupGraceMin: 10,
  /** Charged per started 15-minute block past the grace period. */
  latePickupFeePerBlock: 1500 as Cents,
  latePickupBlockMin: 15,
} as const;

/** Statuses past the point of cancelling. */
const TERMINAL_STATUSES: BookingStatus[] = [
  "CHECKED_IN",
  "CHECKED_OUT",
  "COMPLETED",
  "CANCELLED",
  "NO_SHOW",
];

export interface CancellationOutcome {
  allowed: boolean;
  /** Whether the consumed credit (or payment) comes back. */
  refundCredit: boolean;
  hoursUntilStart: number;
  windowHours: number;
  reason: string;
}

export function cancellationWindowFor(booking: Booking): number {
  return booking.type === "BOARDING"
    ? POLICY.boardingCancellationWindowHours
    : POLICY.cancellationWindowHours;
}

export function evaluateCancellation(
  booking: Booking,
  now: Date = new Date(),
): CancellationOutcome {
  const start = parseInstant(booking.startsAt).getTime();
  const hoursUntilStart = (start - now.getTime()) / 3_600_000;
  const windowHours = cancellationWindowFor(booking);

  if (TERMINAL_STATUSES.includes(booking.status)) {
    return {
      allowed: false,
      refundCredit: false,
      hoursUntilStart,
      windowHours,
      reason: "This booking can no longer be cancelled.",
    };
  }

  if (hoursUntilStart >= windowHours) {
    return {
      allowed: true,
      refundCredit: true,
      hoursUntilStart,
      windowHours,
      reason: "Free cancellation — your credit will be returned.",
    };
  }

  return {
    allowed: true,
    refundCredit: false,
    hoursUntilStart,
    windowHours,
    reason: `Inside the ${windowHours}-hour window — the credit will be forfeited.`,
  };
}

export interface LateFeeResult {
  minutesLate: number;
  blocks: number;
  fee: Cents;
}

/** Late fee at check-out, measured against the shop's closing time that day. */
export function calculateLateFee(
  checkedOutAt: ISODateTime,
  closeTime: TimeOnly,
): LateFeeResult {
  const out = parseInstant(checkedOutAt);
  const close = atTime(toDateOnly(out), closeTime);

  const minutesLate = Math.max(
    0,
    Math.round((out.getTime() - close.getTime()) / 60_000),
  );

  const billable = Math.max(0, minutesLate - POLICY.latePickupGraceMin);
  const blocks = Math.ceil(billable / POLICY.latePickupBlockMin);

  return { minutesLate, blocks, fee: blocks * POLICY.latePickupFeePerBlock };
}
