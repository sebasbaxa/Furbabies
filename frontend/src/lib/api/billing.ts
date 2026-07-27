import type {
  CreditLedgerEntry,
  CreditPack,
  Invoice,
  Payment,
  Plan,
  Subscription,
} from "@furbabies/shared";
import { store } from "@/lib/mock/store";
import { creditPacks, plans as planFixtures } from "@/lib/mock/fixtures";
import {
  buildCreditLots,
  creditBalance,
  creditBalanceBySource,
  creditsExpiringWithin,
  type CreditLot,
} from "@furbabies/shared";
import { respond } from "./_client";

export async function listPlans(): Promise<Plan[]> {
  return respond(planFixtures.filter((p) => p.isActive));
}

export async function listCreditPacks(): Promise<CreditPack[]> {
  return respond(creditPacks);
}

export async function getSubscription(customerId: string): Promise<
  { subscription: Subscription; plan: Plan } | undefined
> {
  const subscription = store.data.subscriptions.find(
    (s) => s.customerId === customerId && s.status !== "CANCELED",
  );
  if (!subscription) return respond(undefined);

  const plan = planFixtures.find((p) => p.id === subscription.planId);
  if (!plan) return respond(undefined);

  return respond({ subscription, plan });
}

export async function listSubscriptions(): Promise<
  { subscription: Subscription; plan: Plan; customerName: string }[]
> {
  const rows = store.data.subscriptions
    .map((subscription) => {
      const plan = planFixtures.find((p) => p.id === subscription.planId);
      const customer = store.data.customers.find((c) => c.id === subscription.customerId);
      if (!plan || !customer) return undefined;
      return { subscription, plan, customerName: customer.name };
    })
    .filter((r): r is { subscription: Subscription; plan: Plan; customerName: string } =>
      Boolean(r),
    );

  return respond(rows.sort((a, b) => a.customerName.localeCompare(b.customerName)));
}

// ---------------------------------------------------------------------------
// Credits
// ---------------------------------------------------------------------------

export interface CreditSummary {
  balance: number;
  bySource: { subscription: number; pack: number; other: number };
  expiringSoon: { credits: number; expiresOn: string }[];
  lots: CreditLot[];
  /** Newest first — the ledger the balance is derived from. */
  entries: CreditLedgerEntry[];
}

export async function getCreditSummary(customerId: string): Promise<CreditSummary> {
  const entries = store.data.ledger.filter((e) => e.customerId === customerId);

  return respond({
    balance: creditBalance(entries),
    bySource: creditBalanceBySource(entries),
    expiringSoon: creditsExpiringWithin(entries, 45),
    lots: buildCreditLots(entries),
    entries: [...entries].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  });
}

export async function getCreditLedger(customerId: string): Promise<CreditLedgerEntry[]> {
  return respond(
    store.data.ledger
      .filter((e) => e.customerId === customerId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  );
}

// ---------------------------------------------------------------------------
// Invoices & payments
// ---------------------------------------------------------------------------

export async function listInvoices(customerId?: string): Promise<Invoice[]> {
  return respond(
    store.data.invoices
      .filter((i) => !customerId || i.customerId === customerId)
      .sort((a, b) => b.issuedAt.localeCompare(a.issuedAt)),
  );
}

export async function listPayments(customerId?: string): Promise<
  (Payment & { customerName: string })[]
> {
  const rows = store.data.payments
    .filter((p) => !customerId || p.customerId === customerId)
    .map((payment) => ({
      ...payment,
      customerName:
        store.data.customers.find((c) => c.id === payment.customerId)?.name ?? "Unknown",
    }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return respond(rows);
}

export interface RevenueSnapshot {
  collectedLast30: number;
  outstanding: number;
  activeSubscriptions: number;
  mrr: number;
}

/** Headline numbers for the admin payments screen. */
export async function getRevenueSnapshot(): Promise<RevenueSnapshot> {
  const cutoff = new Date(Date.now() - 30 * 86_400_000).toISOString();

  const collectedLast30 = store.data.payments
    .filter((p) => p.status === "SUCCEEDED" && p.createdAt >= cutoff)
    .reduce((sum, p) => sum + p.amount, 0);

  const outstanding = store.data.invoices
    .filter((i) => i.status === "OPEN")
    .reduce((sum, i) => sum + i.total, 0);

  const active = store.data.subscriptions.filter((s) => s.status === "ACTIVE");

  const mrr = active.reduce((sum, sub) => {
    const plan = planFixtures.find((p) => p.id === sub.planId);
    if (!plan) return sum;
    return sum + (plan.interval === "ANNUAL" ? Math.round(plan.price / 12) : plan.price);
  }, 0);

  return respond({
    collectedLast30,
    outstanding,
    activeSubscriptions: active.length,
    mrr,
  });
}
