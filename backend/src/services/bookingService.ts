/**
 * Booking creation and lifecycle.
 *
 * This is the one path in the system that is genuinely hard, and every hard
 * part is here rather than spread across routes:
 *
 *   validate vaccinations against the *service date*
 *     → resolve the payment source (subscription → pack → card)
 *     → take a lock appropriate to the booking type
 *     → re-check availability inside the transaction
 *     → insert the booking
 *     → append the credit ledger entry
 *     → commit
 *
 * The locking differs by type because the constraint differs by type
 * (`docs/PLAN.md` §2, §8.1):
 *
 *   Daycare  — a *count* per play group per day. No constraint can express
 *              that, so an advisory lock serialises bookings for the same
 *              (date, play group) and the count is re-read while held.
 *   Grooming — an interval on one groomer. The `no_groomer_overlap` EXCLUDE
 *              constraint rejects a conflicting insert outright; no lock needed.
 *   Boarding — an interval on one kennel, guarded by `no_kennel_overlap`. The
 *              kennel is chosen inside the transaction so two stays can't both
 *              pick the same free run.
 */

import {
  boardingInterval,
  checkDogCompliance,
  createBookingSchema,
  firstNonCompliantDay,
  getBoardingAvailability,
  getDaycareAvailability,
  PLAY_GROUP_OF,
  atTime,
  calculateBookingTotal,
  nightsBetween,
  resolvePaymentSource,
  resolveServiceDuration,
  toDateOnly,
  type CreateBookingInput,
  type Booking,
  type DateOnly,
} from "@furbabies/shared";

import { prisma, isExclusionViolation, type Tx } from "../db.js";
import {
  toBooking,
  toCapacityRule,
  toDog,
  toKennel,
  toService,
  toBlackout,
  toCreditLedgerEntry,
  toPlan,
} from "../mappers.js";

const OCCUPYING = ["CONFIRMED", "CHECKED_IN", "CHECKED_OUT", "COMPLETED"] as const;

/** Domain failures the routes translate into 4xx responses. */
export class BookingError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
    readonly detail?: unknown,
  ) {
    super(message);
    this.name = "BookingError";
  }
}

export const CONFLICT = "BOOKING_CONFLICT";

// ---------------------------------------------------------------------------
// Creation
// ---------------------------------------------------------------------------

export async function createBooking(
  input: CreateBookingInput,
  source: Booking["source"] = "CUSTOMER_PORTAL",
): Promise<Booking> {
  // Parse again rather than trusting the caller: this is also the seam a job or
  // an internal caller would come through.
  const parsed = createBookingSchema.parse(input);

  try {
    return await prisma.$transaction(async (tx) => {
      const [dogRow, serviceRow] = await Promise.all([
        tx.dog.findUnique({
          where: { id: parsed.dogId },
          include: { vaccinations: true },
        }),
        tx.service.findUnique({ where: { id: parsed.serviceId } }),
      ]);

      if (!dogRow) throw new BookingError("Dog not found", 404, "DOG_NOT_FOUND");
      if (!serviceRow) throw new BookingError("Service not found", 404, "SERVICE_NOT_FOUND");
      if (!dogRow.isActive) {
        throw new BookingError("Dog is not active", 422, "DOG_INACTIVE");
      }

      const dog = toDog(dogRow);
      const service = toService(serviceRow);

      if (service.category !== parsed.type) {
        throw new BookingError(
          `Service ${service.name} is ${service.category}, not ${parsed.type}`,
          422,
          "SERVICE_TYPE_MISMATCH",
        );
      }

      const plan = await loadPlan(tx, parsed.customerId);
      const ledger = (
        await tx.creditLedgerEntry.findMany({ where: { customerId: parsed.customerId } })
      ).map(toCreditLedgerEntry);

      switch (parsed.type) {
        case "DAYCARE":
          return await createDaycare(tx, { parsed, dog, service, plan, ledger, source });
        case "GROOMING":
          return await createGrooming(tx, { parsed, dog, service, plan, ledger, source });
        case "BOARDING":
          return await createBoarding(tx, { parsed, dog, service, plan, ledger, source });
      }
    });
  } catch (error) {
    // The EXCLUDE constraints are the last line of defence. Reaching one means
    // another transaction committed a conflicting booking microseconds ago,
    // which is a conflict for the caller to retry, not a server fault.
    if (isExclusionViolation(error)) {
      throw new BookingError(
        "That slot was taken while you were booking. Please pick another.",
        409,
        CONFLICT,
      );
    }
    throw error;
  }
}

type CreateContext = {
  parsed: CreateBookingInput;
  dog: ReturnType<typeof toDog>;
  service: ReturnType<typeof toService>;
  plan?: ReturnType<typeof toPlan>;
  ledger: ReturnType<typeof toCreditLedgerEntry>[];
  source: Booking["source"];
};

// ---------------------------------------------------------------------------
// Daycare — capacity-based, advisory lock
// ---------------------------------------------------------------------------

async function createDaycare(tx: Tx, ctx: CreateContext): Promise<Booking> {
  const { parsed, dog, service, plan, ledger, source } = ctx;
  if (parsed.type !== "DAYCARE") throw new Error("unreachable");

  const date = parsed.date;
  requireCompliance(ctx, date);
  await requireOpen(tx, date);

  const playGroup = PLAY_GROUP_OF[dog.sizeGroup];

  /**
   * Serialise every daycare booking for this (date, play group). Two parents
   * racing for the last Saturday spot now queue instead of both reading
   * "1 remaining". The lock is transaction-scoped, so it releases on commit or
   * rollback with no explicit unlock to leak.
   */
  await tx.$executeRawUnsafe(
    `SELECT pg_advisory_xact_lock(hashtext($1))`,
    `daycare:${date}:${playGroup}`,
  );

  const [capacityRules, bookingRows, blackoutRows, dogRows] = await Promise.all([
    tx.capacityRule.findMany(),
    tx.booking.findMany({
      where: { serviceDate: new Date(date), type: "DAYCARE", status: { in: [...OCCUPYING] } },
    }),
    tx.blackout.findMany({ where: { date: new Date(date) } }),
    tx.dog.findMany({ select: { id: true, sizeGroup: true } }),
  ]);

  const dogsById = Object.fromEntries(
    dogRows.map((d) => [d.id, { sizeGroup: d.sizeGroup } as never]),
  );

  const availability = getDaycareAvailability({
    date,
    sizeGroup: dog.sizeGroup,
    capacityRules: capacityRules.map(toCapacityRule),
    bookings: bookingRows.map((b) => toBooking(b)),
    dogsById,
    blackouts: blackoutRows.map(toBlackout),
  });

  if (availability.remaining <= 0) {
    throw new BookingError(
      availability.isClosed
        ? "We're closed that day."
        : "That day is full for your dog's play group.",
      409,
      CONFLICT,
      availability,
    );
  }

  const breakdown = calculateBookingTotal({ service, dog, plan });
  const payment = resolvePaymentSource({
    entries: ledger,
    creditCost: service.creditCost,
    price: breakdown.subtotal,
    plan,
    hasCardOnFile: await hasCardOnFile(tx, parsed.customerId),
    asOf: date,
  });

  const isHalfDay = (service.creditCost ?? 1) < 1;
  const startsAt = atTime(date, "07:30");
  const endsAt = atTime(date, isHalfDay ? "13:00" : "17:30");

  return await insertBooking(tx, {
    ctx,
    date,
    startsAt,
    endsAt,
    price: breakdown.subtotal,
    payment,
    source,
  });
}

// ---------------------------------------------------------------------------
// Grooming — resource interval, EXCLUDE constraint
// ---------------------------------------------------------------------------

async function createGrooming(tx: Tx, ctx: CreateContext): Promise<Booking> {
  const { parsed, dog, service, plan, ledger, source } = ctx;
  if (parsed.type !== "GROOMING") throw new Error("unreachable");

  const startsAt = new Date(parsed.startsAt);
  const date = toDateOnly(startsAt);
  requireCompliance(ctx, date);
  await requireOpen(tx, date);

  const addOns = await loadAddOns(tx, parsed.addOnIds);
  const durationMin = resolveServiceDuration(service, dog, addOns);
  const endsAt = new Date(startsAt.getTime() + durationMin * 60_000);

  const groomerId = parsed.groomerId ?? (await pickGroomer(tx, service, startsAt, endsAt));
  if (!groomerId) {
    throw new BookingError("No groomer is available at that time.", 409, CONFLICT);
  }

  const breakdown = calculateBookingTotal({ service, dog, addOns, plan });
  const payment = resolvePaymentSource({
    entries: ledger,
    creditCost: undefined, // grooming is never covered by credits
    price: breakdown.subtotal,
    plan,
    hasCardOnFile: await hasCardOnFile(tx, parsed.customerId),
    asOf: date,
  });

  return await insertBooking(tx, {
    ctx,
    date,
    startsAt,
    endsAt,
    price: breakdown.subtotal,
    payment,
    source,
    groomerId,
    addOns,
  });
}

// ---------------------------------------------------------------------------
// Boarding — kennel interval, EXCLUDE constraint
// ---------------------------------------------------------------------------

async function createBoarding(tx: Tx, ctx: CreateContext): Promise<Booking> {
  const { parsed, dog, service, plan, ledger, source } = ctx;
  if (parsed.type !== "BOARDING") throw new Error("unreachable");

  const { checkIn, checkOut } = parsed;

  /**
   * A stay spans nights, so compliance has to hold for the whole range — a dog
   * whose rabies lapses mid-stay cannot be admitted for it.
   */
  const lapses = firstNonCompliantDay(dog, checkIn, checkOut);
  if (lapses) {
    throw new BookingError(
      `${dog.name}'s vaccinations expire during this stay (${lapses}).`,
      422,
      "VACCINATION_EXPIRED",
      { date: lapses, checks: checkDogCompliance(dog, lapses).blocking },
    );
  }

  const [kennelRows, bookingRows, blackoutRows] = await Promise.all([
    tx.kennel.findMany({ where: { isActive: true } }),
    tx.booking.findMany({ where: { type: "BOARDING", status: { in: [...OCCUPYING] } } }),
    tx.blackout.findMany(),
  ]);

  const free = getBoardingAvailability({
    checkIn,
    checkOut,
    sizeGroup: dog.sizeGroup,
    kennels: kennelRows.map(toKennel),
    bookings: bookingRows.map((b) => toBooking(b)),
    blackouts: blackoutRows.map(toBlackout),
  });

  // Honour an explicit request, otherwise take the smallest run that fits so
  // giant suites stay free for the dogs that need them.
  const chosen = parsed.kennelId
    ? free.find((k) => k.kennelId === parsed.kennelId)
    : free[0];

  if (!chosen) {
    throw new BookingError(
      parsed.kennelId
        ? "That run isn't free for the whole stay."
        : "No suitable run is free for those dates.",
      409,
      CONFLICT,
    );
  }

  const breakdown = calculateBookingTotal({
    service,
    dog,
    plan,
    stay: { checkIn, checkOut },
  });
  const payment = resolvePaymentSource({
    entries: ledger,
    creditCost: undefined, // boarding is never covered by daycare credits
    price: breakdown.subtotal,
    plan,
    hasCardOnFile: await hasCardOnFile(tx, parsed.customerId),
    asOf: checkIn,
  });

  const { startsAt, endsAt } = boardingInterval(checkIn, checkOut);

  return await insertBooking(tx, {
    ctx,
    date: checkIn,
    startsAt,
    endsAt,
    price: breakdown.subtotal,
    payment,
    source,
    kennelId: chosen.kennelId,
    nights: nightsBetween(checkIn, checkOut),
  });
}

// ---------------------------------------------------------------------------
// Shared insert path
// ---------------------------------------------------------------------------

async function insertBooking(
  tx: Tx,
  args: {
    ctx: CreateContext;
    date: DateOnly;
    startsAt: Date;
    endsAt: Date;
    price: number;
    payment: ReturnType<typeof resolvePaymentSource>;
    source: Booking["source"];
    groomerId?: string;
    kennelId?: string;
    addOns?: { id: string; price: number }[];
    nights?: number;
  },
): Promise<Booking> {
  const { ctx, date, startsAt, endsAt, price, payment, source, groomerId, kennelId } = args;
  const { parsed, service } = ctx;

  const created = await tx.booking.create({
    data: {
      type: parsed.type,
      customerId: parsed.customerId,
      dogId: parsed.dogId,
      serviceId: parsed.serviceId,
      groomerId,
      kennelId,
      startsAt,
      endsAt,
      serviceDate: new Date(date),
      status: "CONFIRMED",
      priceSnapshot: price,
      paymentSource: payment.source,
      notes: parsed.notes,
      source,
      addOns: args.addOns?.length
        ? {
            create: args.addOns.map((a) => ({
              addOnId: a.id,
              priceSnapshot: a.price,
            })),
          }
        : undefined,
    },
    include: { addOns: true },
  });

  // Credit-paid bookings write their consumption immediately — the balance is
  // derived from the ledger, so this is what makes the number move.
  if (payment.creditsUsed > 0) {
    await tx.creditLedgerEntry.create({
      data: {
        customerId: parsed.customerId,
        delta: -payment.creditsUsed,
        reason: "BOOKING_CONSUMED",
        sourceType: "BOOKING",
        bookingId: created.id,
        note: `${service.name} — ${date}`,
      },
    });
  }

  return toBooking(created);
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function requireCompliance(ctx: CreateContext, date: DateOnly) {
  const compliance = checkDogCompliance(ctx.dog, date);
  if (!compliance.isCompliant) {
    throw new BookingError(
      `${ctx.dog.name}'s vaccinations aren't current for ${date}.`,
      422,
      "VACCINATION_EXPIRED",
      { blocking: compliance.blocking },
    );
  }
}

async function requireOpen(tx: Tx, date: DateOnly) {
  const [blackout, hours] = await Promise.all([
    tx.blackout.findUnique({ where: { date: new Date(date) } }),
    tx.businessHours.findUnique({ where: { weekday: new Date(`${date}T00:00:00`).getDay() } }),
  ]);

  if (blackout) {
    throw new BookingError(`We're closed that day: ${blackout.reason}`, 409, "CLOSED");
  }
  if (hours?.isClosed) {
    throw new BookingError("We're closed that day.", 409, "CLOSED");
  }
}

async function loadPlan(tx: Tx, customerId: string) {
  const sub = await tx.subscription.findFirst({
    where: { customerId, status: { in: ["ACTIVE", "TRIALING"] } },
    include: { plan: true },
  });
  return sub ? toPlan(sub.plan) : undefined;
}

async function hasCardOnFile(tx: Tx, customerId: string): Promise<boolean> {
  const customer = await tx.customerProfile.findUnique({
    where: { id: customerId },
    select: { stripeCustomerId: true },
  });
  return Boolean(customer?.stripeCustomerId);
}

async function loadAddOns(tx: Tx, ids: string[]) {
  if (ids.length === 0) return [];
  const rows = await tx.addOn.findMany({ where: { id: { in: ids } } });
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    price: r.price,
    durationMin: r.durationMin,
  }));
}

/** First eligible groomer with no conflicting appointment. */
async function pickGroomer(
  tx: Tx,
  service: ReturnType<typeof toService>,
  startsAt: Date,
  endsAt: Date,
): Promise<string | undefined> {
  const groomers = await tx.staffProfile.findMany({
    where: {
      isGroomer: true,
      active: true,
      ...(service.requiredSkill ? { skills: { has: service.requiredSkill } } : {}),
    },
    orderBy: { name: "asc" },
  });

  for (const groomer of groomers) {
    const clash = await tx.booking.findFirst({
      where: {
        groomerId: groomer.id,
        status: { in: [...OCCUPYING] },
        startsAt: { lt: endsAt },
        endsAt: { gt: startsAt },
      },
      select: { id: true },
    });
    if (!clash) return groomer.id;
  }
  return undefined;
}
