import type {
  Booking,
  BookingDetail,
  BookingStatus,
  BookingType,
  DateOnly,
  DaycareAvailability,
  ISODateTime,
  PaymentSource,
} from "@/lib/types";
import { store } from "@/lib/mock/store";
import {
  services as serviceFixtures,
  staff as staffFixtures,
  capacityRules,
  blackouts,
} from "@/lib/mock/fixtures";
import { getDayOccupancy } from "@/lib/availability/daycare";
import { toDateOnly, todayDateOnly } from "@/lib/domain/time";
import { NotFoundError, respond, respondFast } from "./_client";

/** Join a booking to the records screens almost always need alongside it. */
function toDetail(booking: Booking): BookingDetail | undefined {
  const dog = store.data.dogs.find((d) => d.id === booking.dogId);
  const customer = store.data.customers.find((c) => c.id === booking.customerId);
  const service = serviceFixtures.find((s) => s.id === booking.serviceId);
  if (!dog || !customer || !service) return undefined;

  return {
    booking,
    dog,
    customer,
    service,
    groomer: booking.resourceId
      ? staffFixtures.find((s) => s.id === booking.resourceId)
      : undefined,
    attendance: store.data.attendance.find((a) => a.bookingId === booking.id),
  };
}

export interface BookingFilter {
  /** Single shop-local day. */
  date?: DateOnly;
  /** Inclusive day range; ignored when `date` is set. */
  from?: DateOnly;
  to?: DateOnly;
  customerId?: string;
  dogId?: string;
  groomerId?: string;
  type?: BookingType;
  statuses?: BookingStatus[];
}

function matches(booking: Booking, filter: BookingFilter): boolean {
  const day = toDateOnly(booking.startsAt);

  if (filter.date && day !== filter.date) return false;
  if (!filter.date) {
    if (filter.from && day < filter.from) return false;
    if (filter.to && day > filter.to) return false;
  }
  if (filter.customerId && booking.customerId !== filter.customerId) return false;
  if (filter.dogId && booking.dogId !== filter.dogId) return false;
  if (filter.groomerId && booking.resourceId !== filter.groomerId) return false;
  if (filter.type && booking.type !== filter.type) return false;
  if (filter.statuses && !filter.statuses.includes(booking.status)) return false;

  return true;
}

export async function listBookings(filter: BookingFilter = {}): Promise<Booking[]> {
  return respond(
    store.data.bookings
      .filter((b) => matches(b, filter))
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
  );
}

export async function listBookingDetails(
  filter: BookingFilter = {},
): Promise<BookingDetail[]> {
  const details = store.data.bookings
    .filter((b) => matches(b, filter))
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
    .map(toDetail)
    .filter((d): d is BookingDetail => Boolean(d));

  return respond(details);
}

export async function getBookingDetail(id: string): Promise<BookingDetail> {
  const booking = store.data.bookings.find((b) => b.id === id);
  if (!booking) throw new NotFoundError("Booking", id);

  const detail = toDetail(booking);
  if (!detail) throw new NotFoundError("Booking", id);
  return respond(detail);
}

// ---------------------------------------------------------------------------
// Today's board
// ---------------------------------------------------------------------------

export interface TodayBoard {
  date: DateOnly;
  /** Booked for today, not yet arrived. */
  expected: BookingDetail[];
  /** Currently on the premises. */
  onSite: BookingDetail[];
  /** Already collected. */
  departed: BookingDetail[];
  /** Didn't turn up. */
  noShows: BookingDetail[];
  occupancy: DaycareAvailability[];
}

export async function getTodayBoard(date: DateOnly = todayDateOnly()): Promise<TodayBoard> {
  const details = store.data.bookings
    .filter((b) => toDateOnly(b.startsAt) === date)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
    .map(toDetail)
    .filter((d): d is BookingDetail => Boolean(d));

  const dogsById = Object.fromEntries(store.data.dogs.map((d) => [d.id, d]));

  return respond({
    date,
    expected: details.filter(
      (d) => d.booking.status === "CONFIRMED" || d.booking.status === "REQUESTED",
    ),
    onSite: details.filter((d) => d.booking.status === "CHECKED_IN"),
    departed: details.filter(
      (d) => d.booking.status === "CHECKED_OUT" || d.booking.status === "COMPLETED",
    ),
    noShows: details.filter((d) => d.booking.status === "NO_SHOW"),
    occupancy: getDayOccupancy({
      date,
      capacityRules,
      bookings: store.data.bookings,
      dogsById,
      blackouts,
    }),
  });
}

// ---------------------------------------------------------------------------
// Mutations
// ---------------------------------------------------------------------------

export interface CreateBookingInput {
  customerId: string;
  dogId: string;
  serviceId: string;
  resourceId?: string;
  startsAt: ISODateTime;
  endsAt: ISODateTime;
  priceSnapshot: number;
  paymentSource: PaymentSource;
  addOnIds?: string[];
  notes?: string;
}

export async function createBooking(input: CreateBookingInput): Promise<Booking> {
  return respondFast(store.createBooking(input));
}

export async function checkInBooking(bookingId: string, staffName: string, area?: string) {
  return respondFast(store.checkIn(bookingId, staffName, area));
}

export async function checkOutBooking(
  bookingId: string,
  staffName: string,
  moodNotes?: string,
) {
  return respondFast(store.checkOut(bookingId, staffName, moodNotes));
}

export async function cancelBooking(bookingId: string) {
  return respondFast(store.cancelBooking(bookingId));
}

export async function markNoShow(bookingId: string) {
  store.markNoShow(bookingId);
  return respondFast({ ok: true });
}
