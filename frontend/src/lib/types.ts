/**
 * Domain types for Furbabies.
 *
 * Mirrors the model in `docs/PLAN.md` §3. This is the single source of truth for
 * the UI — the mock layer produces these shapes and the real API will too, so
 * screens never need to change when the backend lands.
 *
 * Timestamp convention: every absolute instant is an ISO 8601 UTC string.
 * Calendar days (which are shop-local concepts, not instants) are `YYYY-MM-DD`.
 */

// ---------------------------------------------------------------------------
// Primitives
// ---------------------------------------------------------------------------

/** ISO 8601 instant in UTC, e.g. "2026-07-24T14:30:00.000Z". */
export type ISODateTime = string;

/** Shop-local calendar day, e.g. "2026-07-24". Not an instant. */
export type DateOnly = string;

/** Shop-local wall-clock time, e.g. "08:30". */
export type TimeOnly = string;

/** Money in minor units (cents) — never floats. */
export type Cents = number;

// ---------------------------------------------------------------------------
// People
// ---------------------------------------------------------------------------

export type Role = "OWNER" | "ADMIN" | "STAFF" | "CUSTOMER";

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
  avatarUrl?: string;
}

export interface CustomerProfile {
  id: string;
  userId: string;
  name: string;
  email: string;
  phone: string;
  address?: string;
  /** Stripe customer id — null until they've been charged once. */
  stripeCustomerId?: string;
  waiverSignedAt?: ISODateTime;
  joinedAt: ISODateTime;
  notes?: string;
}

/** Skills gate which groomer can take which service. */
export type GroomerSkill =
  | "BATH"
  | "FULL_GROOM"
  | "HAND_STRIP"
  | "DOODLE_COAT"
  | "NAILS"
  | "PUPPY";

export interface StaffProfile {
  id: string;
  userId: string;
  name: string;
  title: string;
  isGroomer: boolean;
  skills: GroomerSkill[];
  /** Stable hue for calendar blocks — index into the chart palette. */
  colorIndex: number;
  active: boolean;
}

export interface EmergencyContact {
  name: string;
  phone: string;
  relationship: string;
}

// ---------------------------------------------------------------------------
// Dogs
// ---------------------------------------------------------------------------

/**
 * Size drives three separate things: daycare play-group capacity, grooming
 * duration, and grooming price. Keep it coarse — staff have to eyeball it.
 */
export type SizeGroup = "SMALL" | "MEDIUM" | "LARGE" | "GIANT";

export type Sex = "MALE" | "FEMALE";

export type VaccinationType = "RABIES" | "DHPP" | "BORDETELLA" | "CANINE_FLU";

export interface Vaccination {
  id: string;
  dogId: string;
  type: VaccinationType;
  expiresOn: DateOnly;
  documentUrl?: string;
  verifiedBy?: string;
  verifiedAt?: ISODateTime;
}

export interface Dog {
  id: string;
  customerId: string;
  name: string;
  breed: string;
  sizeGroup: SizeGroup;
  weightLb: number;
  dateOfBirth: DateOnly;
  sex: Sex;
  isFixed: boolean;
  photoUrl?: string;
  temperamentNotes?: string;
  feedingInstructions?: string;
  medications?: string;
  vetName?: string;
  vetPhone?: string;
  emergencyContact?: EmergencyContact;
  vaccinations: Vaccination[];
  /** Soft-delete only — history and incident records must survive. */
  isActive: boolean;
}

// ---------------------------------------------------------------------------
// Services & scheduling configuration
// ---------------------------------------------------------------------------

export type ServiceCategory = "DAYCARE" | "GROOMING";

export interface Service {
  id: string;
  name: string;
  category: ServiceCategory;
  description: string;
  /** Grooming only — minutes, resolved per dog size. */
  durationBySize?: Record<SizeGroup, number>;
  priceBySize: Record<SizeGroup, Cents>;
  /** True for grooming: needs a specific groomer assigned. */
  requiresResource: boolean;
  /** Daycare only — how many credits one booking consumes (half-day = 0.5). */
  creditCost?: number;
  requiredSkill?: GroomerSkill;
  isActive: boolean;
}

export interface AddOn {
  id: string;
  name: string;
  price: Cents;
  durationMin: number;
}

/** 0 = Sunday … 6 = Saturday, matching Date#getDay. */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export interface CapacityRule {
  id: string;
  weekday: Weekday;
  sizeGroup: SizeGroup;
  maxDogs: number;
}

export interface Shift {
  id: string;
  staffId: string;
  weekday: Weekday;
  startTime: TimeOnly;
  endTime: TimeOnly;
}

export interface Blackout {
  id: string;
  date: DateOnly;
  reason: string;
}

export interface BusinessHours {
  weekday: Weekday;
  openTime: TimeOnly;
  closeTime: TimeOnly;
  isClosed: boolean;
}

// ---------------------------------------------------------------------------
// Bookings
// ---------------------------------------------------------------------------

export type BookingType = "DAYCARE" | "GROOMING";

/**
 * Full lifecycle per `docs/PLAN.md` §4. Both booking types share it — only the
 * availability query differs between them.
 */
export type BookingStatus =
  | "REQUESTED"
  | "CONFIRMED"
  | "CHECKED_IN"
  | "CHECKED_OUT"
  | "COMPLETED"
  | "CANCELLED"
  | "NO_SHOW"
  | "WAITLISTED";

export type BookingSource = "CUSTOMER_PORTAL" | "ADMIN" | "PHONE" | "WALK_IN";

/** How a booking was paid for. Resolved in the order defined by PLAN.md §4. */
export type PaymentSource =
  | "SUBSCRIPTION_CREDIT"
  | "PACK_CREDIT"
  | "CARD"
  | "PAY_AT_PICKUP";

export interface Booking {
  id: string;
  type: BookingType;
  customerId: string;
  dogId: string;
  serviceId: string;
  /** Assigned groomer. Null for daycare — capacity-based, no resource. */
  resourceId?: string;
  startsAt: ISODateTime;
  endsAt: ISODateTime;
  status: BookingStatus;
  /** Price at time of booking — service prices change, history must not. */
  priceSnapshot: Cents;
  paymentSource: PaymentSource;
  addOnIds: string[];
  notes?: string;
  source: BookingSource;
  createdAt: ISODateTime;
  /** Groups a repeating series (e.g. every Tue/Thu) — see PLAN.md §8.6. */
  recurrenceGroupId?: string;
}

export interface Attendance {
  id: string;
  bookingId: string;
  checkedInAt?: ISODateTime;
  checkedInBy?: string;
  checkedOutAt?: ISODateTime;
  checkedOutBy?: string;
  /** Play yard / suite / grooming station. */
  area?: string;
  belongings?: string;
  moodNotes?: string;
  incidentFlag: boolean;
}

export interface WaitlistEntry {
  id: string;
  customerId: string;
  dogId: string;
  serviceId: string;
  desiredDate: DateOnly;
  status: "WAITING" | "OFFERED" | "CONVERTED" | "EXPIRED";
  createdAt: ISODateTime;
}

// ---------------------------------------------------------------------------
// Plans, credits and billing
// ---------------------------------------------------------------------------

export type PlanInterval = "MONTHLY" | "ANNUAL";

export type RolloverPolicy = "NONE" | "CAPPED" | "UNLIMITED";

export interface Plan {
  id: string;
  name: string;
  description: string;
  interval: PlanInterval;
  price: Cents;
  /** Daycare credits granted each period. */
  includedCredits: number;
  rolloverPolicy: RolloverPolicy;
  /** Max credits carried into the next period when policy is CAPPED. */
  rolloverCap?: number;
  /** Discount applied to anything not covered by credits (e.g. grooming). */
  discountPct: number;
  perks: string[];
  isActive: boolean;
}

export type SubscriptionStatus =
  | "ACTIVE"
  | "PAST_DUE"
  | "CANCELED"
  | "PAUSED"
  | "TRIALING";

export interface Subscription {
  id: string;
  customerId: string;
  planId: string;
  stripeSubscriptionId?: string;
  status: SubscriptionStatus;
  currentPeriodStart: ISODateTime;
  currentPeriodEnd: ISODateTime;
  cancelAt?: ISODateTime;
}

export interface CreditPack {
  id: string;
  name: string;
  creditCount: number;
  price: Cents;
  expiresAfterDays: number;
}

export type CreditReason =
  | "PLAN_RENEWAL"
  | "PACK_PURCHASE"
  | "BOOKING_CONSUMED"
  | "BOOKING_REFUNDED"
  | "EXPIRED"
  | "MANUAL_ADJUSTMENT";

/**
 * Append-only. Balance is the sum of `delta` over non-expired entries — never a
 * stored number (see `docs/PLAN.md` §3). Gives a free audit trail and stays
 * correct under concurrent bookings.
 */
export interface CreditLedgerEntry {
  id: string;
  customerId: string;
  delta: number;
  reason: CreditReason;
  sourceType?: "SUBSCRIPTION" | "PACK" | "BOOKING" | "ADMIN";
  sourceId?: string;
  /** Null means the credit never expires. */
  expiresOn?: DateOnly;
  note?: string;
  createdAt: ISODateTime;
}

export type InvoiceStatus = "DRAFT" | "OPEN" | "PAID" | "VOID" | "REFUNDED";

export interface InvoiceLine {
  id: string;
  description: string;
  amount: Cents;
  bookingId?: string;
}

export interface Invoice {
  id: string;
  customerId: string;
  number: string;
  status: InvoiceStatus;
  subtotal: Cents;
  tax: Cents;
  total: Cents;
  lines: InvoiceLine[];
  issuedAt: ISODateTime;
  paidAt?: ISODateTime;
}

export type PaymentMethod = "CARD" | "CASH" | "TERMINAL" | "CREDIT";

export interface Payment {
  id: string;
  invoiceId: string;
  customerId: string;
  amount: Cents;
  method: PaymentMethod;
  stripePaymentIntentId?: string;
  status: "PENDING" | "SUCCEEDED" | "FAILED" | "REFUNDED";
  createdAt: ISODateTime;
  cardLast4?: string;
}

// ---------------------------------------------------------------------------
// Derived / view models
// ---------------------------------------------------------------------------

/** A booking joined to the records a screen almost always needs alongside it. */
export interface BookingDetail {
  booking: Booking;
  dog: Dog;
  customer: CustomerProfile;
  service: Service;
  groomer?: StaffProfile;
  attendance?: Attendance;
}

export interface DaycareAvailability {
  date: DateOnly;
  sizeGroup: SizeGroup;
  capacity: number;
  booked: number;
  remaining: number;
  isClosed: boolean;
}

export interface GroomingSlot {
  startsAt: ISODateTime;
  endsAt: ISODateTime;
  groomerId: string;
  groomerName: string;
  durationMin: number;
}
