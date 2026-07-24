/**
 * Booking policy — cancellation windows and late-pickup fees.
 *
 * Kept as one configurable module rather than scattered conditionals, per
 * `docs/PLAN.md` §8.4. In the real system these become shop settings.
 */

import type { Booking, Cents, ISODateTime, TimeOnly } from "@/lib/types";
import { atTime, toDateOnly } from "./time";

export const POLICY = {
  /** Cancel at least this far ahead to get the credit back. */
  cancellationWindowHours: 24,
  /** Grace period after closing before late fees start. */
  latePickupGraceMin: 10,
  /** Charged per started 15-minute block past the grace period. */
  latePickupFeePerBlock: 1500 as Cents,
  latePickupBlockMin: 15,
} as const;

export interface CancellationOutcome {
  allowed: boolean;
  /** Whether the consumed credit (or payment) comes back. */
  refundCredit: boolean;
  hoursUntilStart: number;
  reason: string;
}

export function evaluateCancellation(
  booking: Booking,
  now: Date = new Date(),
): CancellationOutcome {
  const start = new Date(booking.startsAt).getTime();
  const hoursUntilStart = (start - now.getTime()) / 3_600_000;

  const terminal: Booking["status"][] = [
    "CHECKED_IN",
    "CHECKED_OUT",
    "COMPLETED",
    "CANCELLED",
    "NO_SHOW",
  ];
  if (terminal.includes(booking.status)) {
    return {
      allowed: false,
      refundCredit: false,
      hoursUntilStart,
      reason: "This booking can no longer be cancelled.",
    };
  }

  if (hoursUntilStart >= POLICY.cancellationWindowHours) {
    return {
      allowed: true,
      refundCredit: true,
      hoursUntilStart,
      reason: "Free cancellation — your credit will be returned.",
    };
  }

  return {
    allowed: true,
    refundCredit: false,
    hoursUntilStart,
    reason: `Inside the ${POLICY.cancellationWindowHours}-hour window — the credit will be forfeited.`,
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
  const out = new Date(checkedOutAt);
  const close = atTime(toDateOnly(out), closeTime);

  const minutesLate = Math.max(
    0,
    Math.round((out.getTime() - close.getTime()) / 60_000),
  );

  const billable = Math.max(0, minutesLate - POLICY.latePickupGraceMin);
  const blocks = Math.ceil(billable / POLICY.latePickupBlockMin);

  return { minutesLate, blocks, fee: blocks * POLICY.latePickupFeePerBlock };
}
