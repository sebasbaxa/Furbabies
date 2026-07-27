/**
 * In-memory mock store.
 *
 * Holds the seeded fixtures and applies mutations for the duration of a browser
 * session, so the scaffold behaves like a real app: check a dog in on the board
 * and the capacity meter moves; book a day in the wizard and it appears on the
 * dashboard. State resets on refresh — that is intended for a scaffold.
 *
 * Screens never import this directly. They go through `src/lib/api/*`, which is
 * the seam that gets swapped for real network calls later.
 */

import type {
  Attendance,
  Booking,
  BookingSource,
  BookingStatus,
  CreditLedgerEntry,
  Dog,
  ISODateTime,
  PaymentSource,
} from "@furbabies/shared";
import { buildFixtures, services, type FixtureData } from "./fixtures";
import { evaluateCancellation } from "@furbabies/shared";
import { toDateOnly } from "@/lib/domain/time";

type Listener = () => void;

class MockStore {
  data: FixtureData;
  private listeners = new Set<Listener>();
  private version = 0;

  constructor() {
    this.data = buildFixtures();
  }

  // -- subscription ---------------------------------------------------------

  subscribe = (listener: Listener) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** Primitive snapshot so `useSyncExternalStore` stays stable. */
  getVersion = () => this.version;

  private emit() {
    this.version += 1;
    this.listeners.forEach((l) => l());
  }

  // -- bookings -------------------------------------------------------------

  createBooking(input: {
    customerId: string;
    dogId: string;
    serviceId: string;
    groomerId?: string;
    startsAt: ISODateTime;
    endsAt: ISODateTime;
    priceSnapshot: number;
    paymentSource: PaymentSource;
    addOnIds?: string[];
    notes?: string;
    source?: BookingSource;
  }): Booking {
    const service = services.find((s) => s.id === input.serviceId);
    if (!service) throw new Error(`Unknown service: ${input.serviceId}`);

    const booking: Booking = {
      id: `bkg-new-${Date.now().toString(36)}`,
      type: service.category === "DAYCARE" ? "DAYCARE" : "GROOMING",
      customerId: input.customerId,
      dogId: input.dogId,
      serviceId: input.serviceId,
      groomerId: input.groomerId,
      startsAt: input.startsAt,
      endsAt: input.endsAt,
      status: "CONFIRMED",
      priceSnapshot: input.priceSnapshot,
      paymentSource: input.paymentSource,
      addOnIds: input.addOnIds ?? [],
      notes: input.notes,
      source: input.source ?? "CUSTOMER_PORTAL",
      createdAt: new Date().toISOString(),
    };

    this.data.bookings.push(booking);

    // Credit-paid bookings write their consumption to the ledger immediately —
    // the balance is derived from it, so this is what makes the number move.
    const usesCredit =
      booking.paymentSource === "SUBSCRIPTION_CREDIT" ||
      booking.paymentSource === "PACK_CREDIT";

    if (usesCredit && service.creditCost) {
      this.data.ledger.push({
        id: `led-new-${Date.now().toString(36)}`,
        customerId: booking.customerId,
        delta: -service.creditCost,
        reason: "BOOKING_CONSUMED",
        sourceType: "BOOKING",
        sourceId: booking.id,
        note: `${service.name} — ${toDateOnly(booking.startsAt)}`,
        createdAt: booking.createdAt,
      });
    }

    this.emit();
    return booking;
  }

  private setStatus(bookingId: string, status: BookingStatus) {
    const booking = this.data.bookings.find((b) => b.id === bookingId);
    if (!booking) throw new Error(`Unknown booking: ${bookingId}`);
    booking.status = status;
    return booking;
  }

  checkIn(bookingId: string, staffName: string, area?: string): Attendance {
    this.setStatus(bookingId, "CHECKED_IN");

    let record = this.data.attendance.find((a) => a.bookingId === bookingId);
    if (!record) {
      record = {
        id: `att-${bookingId}`,
        bookingId,
        incidentFlag: false,
      };
      this.data.attendance.push(record);
    }

    record.checkedInAt = new Date().toISOString();
    record.checkedInBy = staffName;
    if (area) record.area = area;

    this.emit();
    return record;
  }

  checkOut(bookingId: string, staffName: string, moodNotes?: string): Attendance {
    this.setStatus(bookingId, "CHECKED_OUT");

    let record = this.data.attendance.find((a) => a.bookingId === bookingId);
    if (!record) {
      record = { id: `att-${bookingId}`, bookingId, incidentFlag: false };
      this.data.attendance.push(record);
    }

    record.checkedOutAt = new Date().toISOString();
    record.checkedOutBy = staffName;
    if (moodNotes) record.moodNotes = moodNotes;

    this.emit();
    return record;
  }

  markNoShow(bookingId: string) {
    this.setStatus(bookingId, "NO_SHOW");
    this.emit();
  }

  /**
   * Cancel, applying the policy in `lib/domain/policy.ts`. Inside the window the
   * credit is forfeited; outside it, a refund entry goes back on the ledger.
   */
  cancelBooking(bookingId: string): { refunded: boolean; reason: string } {
    const booking = this.data.bookings.find((b) => b.id === bookingId);
    if (!booking) throw new Error(`Unknown booking: ${bookingId}`);

    const outcome = evaluateCancellation(booking);
    if (!outcome.allowed) {
      return { refunded: false, reason: outcome.reason };
    }

    booking.status = "CANCELLED";

    const service = services.find((s) => s.id === booking.serviceId);
    const usedCredit =
      booking.paymentSource === "SUBSCRIPTION_CREDIT" ||
      booking.paymentSource === "PACK_CREDIT";

    if (outcome.refundCredit && usedCredit && service?.creditCost) {
      this.data.ledger.push({
        id: `led-refund-${Date.now().toString(36)}`,
        customerId: booking.customerId,
        delta: service.creditCost,
        reason: "BOOKING_REFUNDED",
        sourceType: "BOOKING",
        sourceId: booking.id,
        note: `Cancelled — ${service.name}`,
        createdAt: new Date().toISOString(),
      });
    }

    this.emit();
    return { refunded: outcome.refundCredit, reason: outcome.reason };
  }

  // -- dogs -----------------------------------------------------------------

  updateDog(dogId: string, patch: Partial<Dog>) {
    const dog = this.data.dogs.find((d) => d.id === dogId);
    if (!dog) throw new Error(`Unknown dog: ${dogId}`);
    Object.assign(dog, patch);
    this.emit();
    return dog;
  }

  // -- credits --------------------------------------------------------------

  addLedgerEntry(entry: Omit<CreditLedgerEntry, "id" | "createdAt">) {
    const full: CreditLedgerEntry = {
      ...entry,
      id: `led-manual-${Date.now().toString(36)}`,
      createdAt: new Date().toISOString(),
    };
    this.data.ledger.push(full);
    this.emit();
    return full;
  }

  /** Throw the session's mutations away and reseed. */
  reset() {
    this.data = buildFixtures();
    this.emit();
  }
}

/**
 * Survive Next.js hot reloads — without this, every edit reseeds the data and
 * you lose whatever you were mid-way through demonstrating.
 */
const globalRef = globalThis as unknown as { __furbabiesStore?: MockStore };

export const store: MockStore = globalRef.__furbabiesStore ?? new MockStore();

if (process.env.NODE_ENV !== "production") {
  globalRef.__furbabiesStore = store;
}
