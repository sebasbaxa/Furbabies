import type { CustomerProfile, Dog, Plan, Subscription } from "@furbabies/shared";
import { store } from "@/lib/mock/store";
import { plans as planFixtures, DEMO_CUSTOMER_ID } from "@/lib/mock/fixtures";
import { creditBalance } from "@furbabies/shared";
import { NotFoundError, respond } from "./_client";

export { DEMO_CUSTOMER_ID };

export async function listCustomers(): Promise<CustomerProfile[]> {
  return respond([...store.data.customers].sort((a, b) => a.name.localeCompare(b.name)));
}

export async function getCustomer(id: string): Promise<CustomerProfile> {
  const customer = store.data.customers.find((c) => c.id === id);
  if (!customer) throw new NotFoundError("Customer", id);
  return respond(customer);
}

export interface CustomerSummary {
  customer: CustomerProfile;
  dogs: Dog[];
  subscription?: Subscription;
  plan?: Plan;
  creditBalance: number;
  hasCardOnFile: boolean;
  upcomingBookings: number;
  lifetimeVisits: number;
}

/** Everything a customer header needs, in one call. */
export async function getCustomerSummary(id: string): Promise<CustomerSummary> {
  const customer = store.data.customers.find((c) => c.id === id);
  if (!customer) throw new NotFoundError("Customer", id);

  const subscription = store.data.subscriptions.find(
    (s) => s.customerId === id && s.status !== "CANCELED",
  );
  const plan = subscription
    ? planFixtures.find((p) => p.id === subscription.planId)
    : undefined;

  const ledger = store.data.ledger.filter((e) => e.customerId === id);
  const bookings = store.data.bookings.filter((b) => b.customerId === id);
  const now = Date.now();

  return respond({
    customer,
    dogs: store.data.dogs.filter((d) => d.customerId === id && d.isActive),
    subscription,
    plan,
    creditBalance: creditBalance(ledger),
    hasCardOnFile: Boolean(customer.stripeCustomerId),
    upcomingBookings: bookings.filter(
      (b) => new Date(b.startsAt).getTime() > now && b.status === "CONFIRMED",
    ).length,
    lifetimeVisits: bookings.filter((b) => b.status === "COMPLETED").length,
  });
}

/** Customers with an unpaid invoice — the admin follow-up list. */
export async function listCustomersWithBalance() {
  const open = store.data.invoices.filter((i) => i.status === "OPEN");
  const byCustomer = new Map<string, number>();
  for (const invoice of open) {
    byCustomer.set(
      invoice.customerId,
      (byCustomer.get(invoice.customerId) ?? 0) + invoice.total,
    );
  }

  return respond(
    [...byCustomer.entries()]
      .map(([customerId, balance]) => ({
        customer: store.data.customers.find((c) => c.id === customerId)!,
        balance,
      }))
      .filter((row) => row.customer)
      .sort((a, b) => b.balance - a.balance),
  );
}
