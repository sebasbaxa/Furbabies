/**
 * Daycare credits.
 *
 * The rule from `docs/PLAN.md` §3: never store `creditsRemaining`. The ledger is
 * append-only and the balance is *derived*. That gives a free audit trail and
 * stays correct under concurrent bookings.
 *
 * Deriving it is slightly more than `sum(delta)`, because credits expire. Naive
 * summation goes wrong the moment a grant lapses: a +10 grant that expires on
 * Jan 31 with a -3 consumption against it would leave a balance of -3 in
 * February if you simply dropped the expired row. So we reconstruct **lots**:
 * each grant is a bucket, consumptions drain buckets soonest-expiry-first, and
 * the balance is the undrained remainder of buckets that are still live.
 */

import type {
  Cents,
  CreditLedgerEntry,
  DateOnly,
  PaymentSource,
  Plan,
} from "@/lib/types";
import { addDays, todayDateOnly } from "./time";

export interface CreditLot {
  entryId: string;
  sourceType: CreditLedgerEntry["sourceType"];
  reason: CreditLedgerEntry["reason"];
  granted: number;
  remaining: number;
  expiresOn?: DateOnly;
  createdAt: string;
}

const byCreatedAt = (a: { createdAt: string }, b: { createdAt: string }) =>
  a.createdAt.localeCompare(b.createdAt);

/** Soonest expiry first; never-expiring lots go last. */
const bySoonestExpiry = (a: CreditLot, b: CreditLot) => {
  if (a.expiresOn && b.expiresOn) return a.expiresOn.localeCompare(b.expiresOn);
  if (a.expiresOn) return -1;
  if (b.expiresOn) return 1;
  return byCreatedAt(a, b);
};

/**
 * Replay the ledger into lots. Consumptions are applied in chronological order
 * against whichever grants were live at that moment, soonest-expiring first —
 * the same ordering the real booking flow uses so history reconstructs exactly.
 */
export function buildCreditLots(entries: CreditLedgerEntry[]): CreditLot[] {
  const lots: CreditLot[] = entries
    .filter((e) => e.delta > 0)
    .sort(byCreatedAt)
    .map((e) => ({
      entryId: e.id,
      sourceType: e.sourceType,
      reason: e.reason,
      granted: e.delta,
      remaining: e.delta,
      expiresOn: e.expiresOn,
      createdAt: e.createdAt,
    }));

  const debits = entries.filter((e) => e.delta < 0).sort(byCreatedAt);

  for (const debit of debits) {
    let needed = -debit.delta;
    const debitDay = debit.createdAt.slice(0, 10);

    const candidates = lots
      .filter(
        (lot) =>
          lot.remaining > 0 &&
          lot.createdAt <= debit.createdAt &&
          (!lot.expiresOn || lot.expiresOn >= debitDay),
      )
      .sort(bySoonestExpiry);

    for (const lot of candidates) {
      if (needed <= 0) break;
      const take = Math.min(lot.remaining, needed);
      lot.remaining -= take;
      needed -= take;
    }
    // Any shortfall means the booking was paid another way — nothing to drain.
  }

  return lots;
}

/** Lots still usable on a given day. */
export function liveLots(
  entries: CreditLedgerEntry[],
  asOf: DateOnly = todayDateOnly(),
): CreditLot[] {
  return buildCreditLots(entries).filter(
    (lot) => lot.remaining > 0 && (!lot.expiresOn || lot.expiresOn >= asOf),
  );
}

/** The number every customer-facing screen shows. */
export function creditBalance(
  entries: CreditLedgerEntry[],
  asOf: DateOnly = todayDateOnly(),
): number {
  return liveLots(entries, asOf).reduce((sum, lot) => sum + lot.remaining, 0);
}

/** Balance split by where the credits came from — drives payment ordering. */
export function creditBalanceBySource(
  entries: CreditLedgerEntry[],
  asOf: DateOnly = todayDateOnly(),
): { subscription: number; pack: number; other: number } {
  const lots = liveLots(entries, asOf);
  return {
    subscription: lots
      .filter((l) => l.sourceType === "SUBSCRIPTION")
      .reduce((s, l) => s + l.remaining, 0),
    pack: lots
      .filter((l) => l.sourceType === "PACK")
      .reduce((s, l) => s + l.remaining, 0),
    other: lots
      .filter((l) => l.sourceType !== "SUBSCRIPTION" && l.sourceType !== "PACK")
      .reduce((s, l) => s + l.remaining, 0),
  };
}

/** Credits about to lapse — worth nagging the customer about. */
export function creditsExpiringWithin(
  entries: CreditLedgerEntry[],
  days: number,
  asOf: DateOnly = todayDateOnly(),
): { credits: number; expiresOn: DateOnly }[] {
  const horizon = addDays(asOf, days);
  return liveLots(entries, asOf)
    .filter((lot) => lot.expiresOn && lot.expiresOn <= horizon)
    .map((lot) => ({ credits: lot.remaining, expiresOn: lot.expiresOn! }))
    .sort((a, b) => a.expiresOn.localeCompare(b.expiresOn));
}

// ---------------------------------------------------------------------------
// Payment source resolution
// ---------------------------------------------------------------------------

export interface PaymentResolution {
  source: PaymentSource;
  /** Daycare credits this booking would consume. */
  creditsUsed: number;
  /** Cash still owed after credits are applied. */
  amountDue: Cents;
  /** Plan discount applied to the cash portion, if any. */
  discountApplied: Cents;
  /** One-line explanation for the confirm step. */
  explanation: string;
}

/**
 * Decide how a booking gets paid, in the order fixed by `docs/PLAN.md` §4:
 * subscription credits → pack credits → card.
 *
 * Grooming is never covered by credits (credits are a daycare currency) but does
 * take the plan's discount.
 */
export function resolvePaymentSource(opts: {
  entries: CreditLedgerEntry[];
  /** Credits the service consumes; undefined/0 for grooming. */
  creditCost?: number;
  price: Cents;
  plan?: Plan;
  hasCardOnFile: boolean;
  asOf?: DateOnly;
}): PaymentResolution {
  const {
    entries,
    creditCost = 0,
    price,
    plan,
    hasCardOnFile,
    asOf = todayDateOnly(),
  } = opts;

  const discountPct = plan?.discountPct ?? 0;

  if (creditCost > 0) {
    const balance = creditBalanceBySource(entries, asOf);

    if (balance.subscription >= creditCost) {
      return {
        source: "SUBSCRIPTION_CREDIT",
        creditsUsed: creditCost,
        amountDue: 0,
        discountApplied: 0,
        explanation: `Uses ${formatCredits(creditCost)} from your plan`,
      };
    }
    if (balance.subscription + balance.pack >= creditCost) {
      return {
        source: "PACK_CREDIT",
        creditsUsed: creditCost,
        amountDue: 0,
        discountApplied: 0,
        explanation: `Uses ${formatCredits(creditCost)} from your day pack`,
      };
    }
  }

  const discountApplied = Math.round((price * discountPct) / 100);
  const amountDue = price - discountApplied;

  return {
    source: hasCardOnFile ? "CARD" : "PAY_AT_PICKUP",
    creditsUsed: 0,
    amountDue,
    discountApplied,
    explanation: hasCardOnFile
      ? discountApplied > 0
        ? `Charged to your card, ${discountPct}% plan discount applied`
        : "Charged to your card on file"
      : "Due at pickup",
  };
}

/** "1 day" / "half a day" / "2.5 days". */
export function formatCredits(credits: number): string {
  if (credits === 0.5) return "half a day";
  if (credits === 1) return "1 day";
  return `${credits} days`;
}

export const CREDIT_REASON_LABELS: Record<CreditLedgerEntry["reason"], string> = {
  PLAN_RENEWAL: "Plan renewal",
  PACK_PURCHASE: "Day pack purchased",
  BOOKING_CONSUMED: "Booking",
  BOOKING_REFUNDED: "Cancellation refund",
  EXPIRED: "Expired",
  MANUAL_ADJUSTMENT: "Manual adjustment",
};
