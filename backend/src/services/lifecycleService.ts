/**
 * Booking lifecycle: check-in, check-out, cancellation, no-show.
 *
 * Cancellation is the one with teeth. `evaluateCancellation` in
 * `@furbabies/shared` decides whether the credit comes back, and the refund is
 * *appended* to the ledger rather than deleting the original consumption — the
 * ledger is append-only by database trigger, and the pair of rows is the audit
 * trail (`docs/PLAN.md` §8.4).
 */

import {
  calculateLateFee,
  evaluateCancellation,
  toDateOnly,
  type Attendance,
  type Booking,
} from "@furbabies/shared";

import { prisma } from "../db.js";
import { toAttendance, toBooking } from "../mappers.js";
import { BookingError } from "./bookingService.js";

async function loadBooking(id: string) {
  const booking = await prisma.booking.findUnique({
    where: { id },
    include: { service: true },
  });
  if (!booking) throw new BookingError("Booking not found", 404, "BOOKING_NOT_FOUND");
  return booking;
}

export async function checkIn(
  bookingId: string,
  staffName: string,
  opts: { area?: string; belongings?: string } = {},
): Promise<Attendance> {
  const booking = await loadBooking(bookingId);

  if (booking.status === "CHECKED_IN") {
    throw new BookingError("Already checked in", 409, "ALREADY_CHECKED_IN");
  }
  if (["CANCELLED", "COMPLETED", "CHECKED_OUT"].includes(booking.status)) {
    throw new BookingError(
      `Cannot check in a ${booking.status.toLowerCase()} booking`,
      409,
      "INVALID_TRANSITION",
    );
  }

  const [, attendance] = await prisma.$transaction([
    prisma.booking.update({ where: { id: bookingId }, data: { status: "CHECKED_IN" } }),
    prisma.attendance.upsert({
      where: { bookingId },
      create: {
        bookingId,
        checkedInAt: new Date(),
        checkedInBy: staffName,
        area: opts.area,
        belongings: opts.belongings,
      },
      update: {
        checkedInAt: new Date(),
        checkedInBy: staffName,
        ...(opts.area ? { area: opts.area } : {}),
        ...(opts.belongings ? { belongings: opts.belongings } : {}),
      },
    }),
  ]);

  return toAttendance(attendance);
}

export interface CheckOutResult {
  attendance: Attendance;
  /** Non-zero when collected past closing plus the grace period. */
  lateFee: number;
  minutesLate: number;
}

export async function checkOut(
  bookingId: string,
  staffName: string,
  opts: { moodNotes?: string; incidentFlag?: boolean } = {},
): Promise<CheckOutResult> {
  const booking = await loadBooking(bookingId);

  if (booking.status !== "CHECKED_IN") {
    throw new BookingError(
      "Only a checked-in booking can be checked out",
      409,
      "INVALID_TRANSITION",
    );
  }

  const now = new Date();
  const hours = await prisma.businessHours.findUnique({
    where: { weekday: now.getDay() },
  });

  // Boarding is collected in the morning against its own check-out time, so the
  // daily closing-time fee doesn't apply to it.
  const late =
    booking.type === "BOARDING" || !hours || hours.isClosed
      ? { fee: 0, minutesLate: 0 }
      : calculateLateFee(now.toISOString(), hours.closeTime);

  const [, attendance] = await prisma.$transaction([
    prisma.booking.update({ where: { id: bookingId }, data: { status: "CHECKED_OUT" } }),
    prisma.attendance.upsert({
      where: { bookingId },
      create: {
        bookingId,
        checkedOutAt: now,
        checkedOutBy: staffName,
        moodNotes: opts.moodNotes,
        incidentFlag: opts.incidentFlag ?? false,
      },
      update: {
        checkedOutAt: now,
        checkedOutBy: staffName,
        ...(opts.moodNotes ? { moodNotes: opts.moodNotes } : {}),
        ...(opts.incidentFlag !== undefined ? { incidentFlag: opts.incidentFlag } : {}),
      },
    }),
  ]);

  return {
    attendance: toAttendance(attendance),
    lateFee: late.fee,
    minutesLate: late.minutesLate,
  };
}

export interface CancellationResult {
  booking: Booking;
  refunded: boolean;
  reason: string;
}

export async function cancelBooking(bookingId: string): Promise<CancellationResult> {
  const row = await loadBooking(bookingId);
  const booking = toBooking(row);

  const outcome = evaluateCancellation(booking);
  if (!outcome.allowed) {
    throw new BookingError(outcome.reason, 409, "NOT_CANCELLABLE");
  }

  const usedCredit =
    booking.paymentSource === "SUBSCRIPTION_CREDIT" ||
    booking.paymentSource === "PACK_CREDIT";
  const creditCost = row.service.creditCost ? Number(row.service.creditCost) : 0;
  const refunding = outcome.refundCredit && usedCredit && creditCost > 0;

  const updated = await prisma.$transaction(async (tx) => {
    const next = await tx.booking.update({
      where: { id: bookingId },
      data: { status: "CANCELLED" },
      include: { addOns: true },
    });

    if (refunding) {
      // Append rather than delete: the original consumption row stays, and the
      // pair shows what happened. The ledger triggers would reject a delete.
      await tx.creditLedgerEntry.create({
        data: {
          customerId: booking.customerId,
          delta: creditCost,
          reason: "BOOKING_REFUNDED",
          sourceType: "BOOKING",
          bookingId,
          note: `Cancelled — ${row.service.name} ${toDateOnly(booking.startsAt)}`,
        },
      });
    }

    return next;
  });

  return {
    booking: toBooking(updated),
    refunded: refunding,
    reason: outcome.reason,
  };
}

export async function markNoShow(bookingId: string): Promise<Booking> {
  const booking = await loadBooking(bookingId);

  if (["CANCELLED", "COMPLETED", "CHECKED_OUT"].includes(booking.status)) {
    throw new BookingError(
      `Cannot mark a ${booking.status.toLowerCase()} booking as a no show`,
      409,
      "INVALID_TRANSITION",
    );
  }

  const updated = await prisma.booking.update({
    where: { id: bookingId },
    data: { status: "NO_SHOW" },
    include: { addOns: true },
  });
  return toBooking(updated);
}
