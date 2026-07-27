/**
 * Reads.
 *
 * Mirrors the shapes `frontend/src/lib/api/*` already returns, so pointing the
 * web app at the API is a matter of swapping the mock implementation for a
 * `fetch` — screens keep the same data.
 */

import {
  buildCreditLots,
  creditBalance,
  creditBalanceBySource,
  creditsExpiringWithin,
  getBoardingAvailability,
  getDayOccupancy,
  getDaycareAvailabilityRange,
  getGroomingSlots,
  dedupeSlotsByTime,
  todayDateOnly,
  type BookingDetail,
  type BookingFilterInput,
  type DateOnly,
  type DaycareAvailability,
  type GroomingSlot,
  type KennelAvailability,
  type SizeGroup,
} from "@furbabies/shared";

import { prisma } from "../db.js";
import {
  toAttendance,
  toBlackout,
  toBooking,
  toCapacityRule,
  toCreditLedgerEntry,
  toCustomerProfile,
  toDog,
  toKennel,
  toPlan,
  toService,
  toShift,
  toStaffProfile,
} from "../mappers.js";
import { BookingError } from "./bookingService.js";

const OCCUPYING = ["CONFIRMED", "CHECKED_IN", "CHECKED_OUT", "COMPLETED"] as const;

const DETAIL_INCLUDE = {
  dog: { include: { vaccinations: true } },
  customer: true,
  service: true,
  groomer: true,
  kennel: true,
  attendance: true,
  addOns: true,
} as const;

type DetailRow = Awaited<
  ReturnType<typeof prisma.booking.findMany<{ include: typeof DETAIL_INCLUDE }>>
>[number];

function toDetail(row: DetailRow): BookingDetail {
  return {
    booking: toBooking(row),
    dog: toDog(row.dog),
    customer: toCustomerProfile(row.customer),
    service: toService(row.service),
    groomer: row.groomer ? toStaffProfile(row.groomer) : undefined,
    kennel: row.kennel ? toKennel(row.kennel) : undefined,
    attendance: row.attendance ? toAttendance(row.attendance) : undefined,
  };
}

// ---------------------------------------------------------------------------
// Bookings
// ---------------------------------------------------------------------------

export async function listBookingDetails(
  filter: BookingFilterInput = {},
): Promise<BookingDetail[]> {
  const rows = await prisma.booking.findMany({
    where: {
      ...(filter.date ? { serviceDate: new Date(filter.date) } : {}),
      ...(!filter.date && (filter.from || filter.to)
        ? {
            serviceDate: {
              ...(filter.from ? { gte: new Date(filter.from) } : {}),
              ...(filter.to ? { lte: new Date(filter.to) } : {}),
            },
          }
        : {}),
      ...(filter.customerId ? { customerId: filter.customerId } : {}),
      ...(filter.dogId ? { dogId: filter.dogId } : {}),
      ...(filter.groomerId ? { groomerId: filter.groomerId } : {}),
      ...(filter.kennelId ? { kennelId: filter.kennelId } : {}),
      ...(filter.type ? { type: filter.type } : {}),
      ...(filter.statuses ? { status: { in: filter.statuses } } : {}),
    },
    include: DETAIL_INCLUDE,
    orderBy: { startsAt: "asc" },
  });

  return rows.map(toDetail);
}

export async function getBookingDetail(id: string): Promise<BookingDetail> {
  const row = await prisma.booking.findUnique({ where: { id }, include: DETAIL_INCLUDE });
  if (!row) throw new BookingError("Booking not found", 404, "BOOKING_NOT_FOUND");
  return toDetail(row);
}

export interface TodayBoard {
  date: DateOnly;
  expected: BookingDetail[];
  onSite: BookingDetail[];
  departed: BookingDetail[];
  noShows: BookingDetail[];
  occupancy: DaycareAvailability[];
}

export async function getTodayBoard(
  date: DateOnly = todayDateOnly(),
): Promise<TodayBoard> {
  const [details, capacityRules, blackoutRows, dogRows, boardingRows] = await Promise.all([
    listBookingDetails({ date }),
    prisma.capacityRule.findMany(),
    prisma.blackout.findMany({ where: { date: new Date(date) } }),
    prisma.dog.findMany({ select: { id: true, sizeGroup: true } }),
    // Boarders are on the premises today even though their booking started
    // earlier, so the board has to include stays that merely span today.
    prisma.booking.findMany({
      where: {
        type: "BOARDING",
        status: { in: [...OCCUPYING] },
        startsAt: { lte: new Date(`${date}T23:59:59Z`) },
        endsAt: { gte: new Date(`${date}T00:00:00Z`) },
      },
      include: DETAIL_INCLUDE,
    }),
  ]);

  const byId = new Map(details.map((d) => [d.booking.id, d]));
  for (const row of boardingRows) byId.set(row.id, toDetail(row));
  const all = [...byId.values()].sort((a, b) =>
    a.booking.startsAt.localeCompare(b.booking.startsAt),
  );

  const dogsById = Object.fromEntries(
    dogRows.map((d) => [d.id, { sizeGroup: d.sizeGroup } as never]),
  );

  const dayBookings = await prisma.booking.findMany({
    where: { serviceDate: new Date(date), status: { in: [...OCCUPYING] } },
  });

  return {
    date,
    expected: all.filter((d) =>
      ["CONFIRMED", "REQUESTED"].includes(d.booking.status),
    ),
    onSite: all.filter((d) => d.booking.status === "CHECKED_IN"),
    departed: all.filter((d) =>
      ["CHECKED_OUT", "COMPLETED"].includes(d.booking.status),
    ),
    noShows: all.filter((d) => d.booking.status === "NO_SHOW"),
    occupancy: getDayOccupancy({
      date,
      capacityRules: capacityRules.map(toCapacityRule),
      bookings: dayBookings.map((b) => toBooking(b)),
      dogsById,
      blackouts: blackoutRows.map(toBlackout),
    }),
  };
}

// ---------------------------------------------------------------------------
// Availability
// ---------------------------------------------------------------------------

export async function daycareRange(
  startDate: DateOnly,
  days: number,
  sizeGroup: SizeGroup,
): Promise<DaycareAvailability[]> {
  const [capacityRules, bookings, blackouts, dogRows, hours] = await Promise.all([
    prisma.capacityRule.findMany(),
    prisma.booking.findMany({
      where: { type: "DAYCARE", status: { in: [...OCCUPYING] } },
    }),
    prisma.blackout.findMany(),
    prisma.dog.findMany({ select: { id: true, sizeGroup: true } }),
    prisma.businessHours.findMany(),
  ]);

  const closedWeekdays = new Set(hours.filter((h) => h.isClosed).map((h) => h.weekday));
  const dogsById = Object.fromEntries(
    dogRows.map((d) => [d.id, { sizeGroup: d.sizeGroup } as never]),
  );

  const range = getDaycareAvailabilityRange({
    startDate,
    days,
    sizeGroup,
    capacityRules: capacityRules.map(toCapacityRule),
    bookings: bookings.map((b) => toBooking(b)),
    dogsById,
    blackouts: blackouts.map(toBlackout),
  });

  // Days the shop simply isn't open have no capacity rules at all; mark them so
  // the picker greys them out rather than showing "0 left".
  return range.map((day) =>
    closedWeekdays.has(new Date(`${day.date}T00:00:00`).getDay())
      ? { ...day, isClosed: true, remaining: 0 }
      : day,
  );
}

export async function groomingSlots(query: {
  date: DateOnly;
  serviceId: string;
  dogId: string;
  addOnIds?: string[];
  dedupe?: boolean;
}): Promise<GroomingSlot[]> {
  const [serviceRow, dogRow, staff, shifts, bookings, blackouts, addOns] =
    await Promise.all([
      prisma.service.findUnique({ where: { id: query.serviceId } }),
      prisma.dog.findUnique({
        where: { id: query.dogId },
        include: { vaccinations: true },
      }),
      prisma.staffProfile.findMany({ where: { isGroomer: true, active: true } }),
      prisma.shift.findMany(),
      prisma.booking.findMany({
        where: { type: "GROOMING", status: { in: [...OCCUPYING] } },
      }),
      prisma.blackout.findMany(),
      query.addOnIds?.length
        ? prisma.addOn.findMany({ where: { id: { in: query.addOnIds } } })
        : Promise.resolve([]),
    ]);

  if (!serviceRow) throw new BookingError("Service not found", 404, "SERVICE_NOT_FOUND");
  if (!dogRow) throw new BookingError("Dog not found", 404, "DOG_NOT_FOUND");

  const slots = getGroomingSlots({
    date: query.date,
    service: toService(serviceRow),
    dog: toDog(dogRow),
    staff: staff.map(toStaffProfile),
    shifts: shifts.map(toShift),
    bookings: bookings.map((b) => toBooking(b)),
    addOns: addOns.map((a) => ({
      id: a.id,
      name: a.name,
      price: a.price,
      durationMin: a.durationMin,
    })),
    blackouts: blackouts.map(toBlackout),
  });

  return query.dedupe ? dedupeSlotsByTime(slots) : slots;
}

export async function boardingAvailability(query: {
  checkIn: DateOnly;
  checkOut: DateOnly;
  dogId: string;
}): Promise<KennelAvailability[]> {
  const [dogRow, kennels, bookings, blackouts] = await Promise.all([
    prisma.dog.findUnique({ where: { id: query.dogId } }),
    prisma.kennel.findMany({ where: { isActive: true } }),
    prisma.booking.findMany({
      where: { type: "BOARDING", status: { in: [...OCCUPYING] } },
    }),
    prisma.blackout.findMany(),
  ]);

  if (!dogRow) throw new BookingError("Dog not found", 404, "DOG_NOT_FOUND");

  return getBoardingAvailability({
    checkIn: query.checkIn,
    checkOut: query.checkOut,
    sizeGroup: dogRow.sizeGroup,
    kennels: kennels.map(toKennel),
    bookings: bookings.map((b) => toBooking(b)),
    blackouts: blackouts.map(toBlackout),
  });
}

// ---------------------------------------------------------------------------
// Customers & credits
// ---------------------------------------------------------------------------

export async function getCreditSummary(customerId: string) {
  const entries = (
    await prisma.creditLedgerEntry.findMany({
      where: { customerId },
      orderBy: { createdAt: "desc" },
    })
  ).map(toCreditLedgerEntry);

  return {
    balance: creditBalance(entries),
    bySource: creditBalanceBySource(entries),
    expiringSoon: creditsExpiringWithin(entries, 45),
    lots: buildCreditLots(entries),
    entries,
  };
}

export async function getCustomerSummary(customerId: string) {
  const customer = await prisma.customerProfile.findUnique({
    where: { id: customerId },
    include: {
      dogs: { where: { isActive: true }, include: { vaccinations: true } },
      subscriptions: {
        where: { status: { in: ["ACTIVE", "TRIALING", "PAST_DUE"] } },
        include: { plan: true },
        take: 1,
      },
    },
  });
  if (!customer) throw new BookingError("Customer not found", 404, "CUSTOMER_NOT_FOUND");

  const [credits, upcoming, lifetime] = await Promise.all([
    getCreditSummary(customerId),
    prisma.booking.count({
      where: { customerId, status: "CONFIRMED", startsAt: { gt: new Date() } },
    }),
    prisma.booking.count({ where: { customerId, status: "COMPLETED" } }),
  ]);

  const sub = customer.subscriptions[0];

  return {
    customer: toCustomerProfile(customer),
    dogs: customer.dogs.map(toDog),
    subscription: sub
      ? {
          id: sub.id,
          customerId: sub.customerId,
          planId: sub.planId,
          stripeSubscriptionId: sub.stripeSubscriptionId ?? undefined,
          status: sub.status,
          currentPeriodStart: sub.currentPeriodStart.toISOString(),
          currentPeriodEnd: sub.currentPeriodEnd.toISOString(),
          cancelAt: sub.cancelAt?.toISOString(),
        }
      : undefined,
    plan: sub ? toPlan(sub.plan) : undefined,
    creditBalance: credits.balance,
    hasCardOnFile: Boolean(customer.stripeCustomerId),
    upcomingBookings: upcoming,
    lifetimeVisits: lifetime,
  };
}
