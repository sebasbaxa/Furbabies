/**
 * Prisma rows → `@furbabies/shared` domain objects.
 *
 * Three conversions happen at this boundary, every time:
 *
 *  * `DateTime` → ISO string, `@db.Date` → `YYYY-MM-DD`. Date columns come back
 *    as UTC-midnight `Date`s, so slicing the ISO string is correct for them and
 *    wrong for instants — hence two separate helpers.
 *  * `Decimal` → `number`. Prisma returns Decimal for the credit columns; the
 *    domain works in plain numbers (halves are the only fractions in play).
 *  * `null` → `undefined`. The database says null, TypeScript optionals say
 *    undefined, and letting nulls leak makes every consumer handle both.
 */

import type {
  AddOn as PAddOn,
  Attendance as PAttendance,
  Blackout as PBlackout,
  Booking as PBooking,
  BusinessHours as PBusinessHours,
  CapacityRule as PCapacityRule,
  CreditLedgerEntry as PCreditLedgerEntry,
  CreditPack as PCreditPack,
  CustomerProfile as PCustomerProfile,
  Dog as PDog,
  Invoice as PInvoice,
  InvoiceLine as PInvoiceLine,
  Kennel as PKennel,
  Payment as PPayment,
  Plan as PPlan,
  Service as PService,
  Shift as PShift,
  StaffProfile as PStaffProfile,
  Subscription as PSubscription,
  Vaccination as PVaccination,
} from "@prisma/client";

import type {
  AddOn,
  Attendance,
  Blackout,
  Booking,
  BusinessHours,
  CapacityRule,
  Cents,
  CreditLedgerEntry,
  CreditPack,
  CustomerProfile,
  DateOnly,
  Dog,
  Invoice,
  ISODateTime,
  Kennel,
  Payment,
  Plan,
  Service,
  Shift,
  SizeGroup,
  StaffProfile,
  Subscription,
  Vaccination,
  Weekday,
} from "@furbabies/shared";

// ---------------------------------------------------------------------------
// Primitive helpers
// ---------------------------------------------------------------------------

const iso = (d: Date): ISODateTime => d.toISOString();

/** For `@db.Date` columns only — Prisma hands those back at UTC midnight. */
const dateOnly = (d: Date): DateOnly => d.toISOString().slice(0, 10);

const opt = <T>(v: T | null | undefined): T | undefined => v ?? undefined;

const num = (v: { toNumber(): number } | number | null): number =>
  v === null ? 0 : typeof v === "number" ? v : v.toNumber();

const optNum = (
  v: { toNumber(): number } | number | null,
): number | undefined => (v === null ? undefined : num(v));

// ---------------------------------------------------------------------------
// People
// ---------------------------------------------------------------------------

export function toCustomerProfile(row: PCustomerProfile): CustomerProfile {
  return {
    id: row.id,
    userId: row.userId,
    name: row.name,
    email: row.email,
    phone: row.phone,
    address: opt(row.address),
    stripeCustomerId: opt(row.stripeCustomerId),
    waiverSignedAt: row.waiverSignedAt ? iso(row.waiverSignedAt) : undefined,
    joinedAt: iso(row.joinedAt),
    notes: opt(row.notes),
  };
}

export function toStaffProfile(row: PStaffProfile): StaffProfile {
  return {
    id: row.id,
    userId: row.userId,
    name: row.name,
    title: row.title,
    isGroomer: row.isGroomer,
    skills: row.skills,
    colorIndex: row.colorIndex,
    active: row.active,
  };
}

// ---------------------------------------------------------------------------
// Dogs
// ---------------------------------------------------------------------------

export function toVaccination(row: PVaccination): Vaccination {
  return {
    id: row.id,
    dogId: row.dogId,
    type: row.type,
    expiresOn: dateOnly(row.expiresOn),
    documentUrl: opt(row.documentUrl),
    verifiedBy: opt(row.verifiedBy),
    verifiedAt: row.verifiedAt ? iso(row.verifiedAt) : undefined,
  };
}

export function toDog(row: PDog & { vaccinations?: PVaccination[] }): Dog {
  return {
    id: row.id,
    customerId: row.customerId,
    name: row.name,
    breed: row.breed,
    sizeGroup: row.sizeGroup,
    weightLb: row.weightLb,
    dateOfBirth: dateOnly(row.dateOfBirth),
    sex: row.sex,
    isFixed: row.isFixed,
    photoUrl: opt(row.photoUrl),
    temperamentNotes: opt(row.temperamentNotes),
    feedingInstructions: opt(row.feedingInstructions),
    medications: opt(row.medications),
    vetName: opt(row.vetName),
    vetPhone: opt(row.vetPhone),
    emergencyContact:
      row.emergencyName && row.emergencyPhone
        ? {
            name: row.emergencyName,
            phone: row.emergencyPhone,
            relationship: row.emergencyRelationship ?? "",
          }
        : undefined,
    vaccinations: (row.vaccinations ?? []).map(toVaccination),
    isActive: row.isActive,
  };
}

// ---------------------------------------------------------------------------
// Services & configuration
// ---------------------------------------------------------------------------

export function toService(row: PService): Service {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    description: row.description,
    durationBySize: (row.durationBySize as Record<SizeGroup, number> | null) ?? undefined,
    priceBySize: row.priceBySize as Record<SizeGroup, Cents>,
    requiresResource: row.requiresResource,
    creditCost: optNum(row.creditCost),
    requiredSkill: opt(row.requiredSkill),
    isActive: row.isActive,
  };
}

export function toAddOn(row: PAddOn): AddOn {
  return {
    id: row.id,
    name: row.name,
    price: row.price,
    durationMin: row.durationMin,
  };
}

export function toCapacityRule(row: PCapacityRule): CapacityRule {
  return {
    id: row.id,
    weekday: row.weekday as Weekday,
    sizeGroup: row.sizeGroup,
    maxDogs: row.maxDogs,
  };
}

export function toShift(row: PShift): Shift {
  return {
    id: row.id,
    staffId: row.staffId,
    weekday: row.weekday as Weekday,
    startTime: row.startTime,
    endTime: row.endTime,
  };
}

export function toBlackout(row: PBlackout): Blackout {
  return { id: row.id, date: dateOnly(row.date), reason: row.reason };
}

export function toBusinessHours(row: PBusinessHours): BusinessHours {
  return {
    weekday: row.weekday as Weekday,
    openTime: row.openTime,
    closeTime: row.closeTime,
    isClosed: row.isClosed,
  };
}

export function toKennel(row: PKennel): Kennel {
  return {
    id: row.id,
    name: row.name,
    sizeClass: row.sizeClass,
    notes: opt(row.notes),
    isActive: row.isActive,
  };
}

// ---------------------------------------------------------------------------
// Bookings
// ---------------------------------------------------------------------------

export function toBooking(
  row: PBooking & { addOns?: { addOnId: string }[] },
): Booking {
  return {
    id: row.id,
    type: row.type,
    customerId: row.customerId,
    dogId: row.dogId,
    serviceId: row.serviceId,
    groomerId: opt(row.groomerId),
    kennelId: opt(row.kennelId),
    startsAt: iso(row.startsAt),
    endsAt: iso(row.endsAt),
    status: row.status,
    priceSnapshot: row.priceSnapshot,
    paymentSource: row.paymentSource,
    addOnIds: (row.addOns ?? []).map((a) => a.addOnId),
    notes: opt(row.notes),
    source: row.source,
    createdAt: iso(row.createdAt),
    recurrenceGroupId: opt(row.recurrenceGroupId),
  };
}

export function toAttendance(row: PAttendance): Attendance {
  return {
    id: row.id,
    bookingId: row.bookingId,
    checkedInAt: row.checkedInAt ? iso(row.checkedInAt) : undefined,
    checkedInBy: opt(row.checkedInBy),
    checkedOutAt: row.checkedOutAt ? iso(row.checkedOutAt) : undefined,
    checkedOutBy: opt(row.checkedOutBy),
    area: opt(row.area),
    belongings: opt(row.belongings),
    moodNotes: opt(row.moodNotes),
    incidentFlag: row.incidentFlag,
  };
}

// ---------------------------------------------------------------------------
// Billing
// ---------------------------------------------------------------------------

export function toPlan(row: PPlan): Plan {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    interval: row.interval,
    price: row.price,
    includedCredits: num(row.includedCredits),
    rolloverPolicy: row.rolloverPolicy,
    rolloverCap: optNum(row.rolloverCap),
    discountPct: row.discountPct,
    perks: row.perks,
    isActive: row.isActive,
  };
}

export function toSubscription(row: PSubscription): Subscription {
  return {
    id: row.id,
    customerId: row.customerId,
    planId: row.planId,
    stripeSubscriptionId: opt(row.stripeSubscriptionId),
    status: row.status,
    currentPeriodStart: iso(row.currentPeriodStart),
    currentPeriodEnd: iso(row.currentPeriodEnd),
    cancelAt: row.cancelAt ? iso(row.cancelAt) : undefined,
  };
}

export function toCreditPack(row: PCreditPack): CreditPack {
  return {
    id: row.id,
    name: row.name,
    creditCount: row.creditCount,
    price: row.price,
    expiresAfterDays: row.expiresAfterDays,
  };
}

export function toCreditLedgerEntry(row: PCreditLedgerEntry): CreditLedgerEntry {
  return {
    id: row.id,
    customerId: row.customerId,
    delta: num(row.delta),
    reason: row.reason,
    sourceType: opt(row.sourceType),
    sourceId: opt(row.sourceId ?? row.bookingId),
    expiresOn: row.expiresOn ? dateOnly(row.expiresOn) : undefined,
    note: opt(row.note),
    createdAt: iso(row.createdAt),
  };
}

export function toInvoice(row: PInvoice & { lines?: PInvoiceLine[] }): Invoice {
  return {
    id: row.id,
    customerId: row.customerId,
    number: row.number,
    status: row.status,
    subtotal: row.subtotal,
    tax: row.tax,
    total: row.total,
    lines: (row.lines ?? []).map((l) => ({
      id: l.id,
      description: l.description,
      amount: l.amount,
      bookingId: opt(l.bookingId),
    })),
    issuedAt: iso(row.issuedAt),
    paidAt: row.paidAt ? iso(row.paidAt) : undefined,
  };
}

export function toPayment(row: PPayment): Payment {
  return {
    id: row.id,
    invoiceId: row.invoiceId,
    customerId: row.customerId,
    amount: row.amount,
    method: row.method,
    stripePaymentIntentId: opt(row.stripePaymentIntentId),
    status: row.status,
    createdAt: iso(row.createdAt),
    cardLast4: opt(row.cardLast4),
  };
}
