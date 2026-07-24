"use client";

import { Check, Receipt } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { PageHeader } from "@/components/layout/page-header";
import { CreditBalanceCard } from "@/components/domain/credit-balance-card";
import { EmptyState } from "@/components/domain/empty-state";
import {
  InvoiceStatusBadge,
  SubscriptionStatusBadge,
  ToneBadge,
} from "@/components/domain/status-badge";
import { useApi } from "@/hooks/use-api";
import { DEMO_CUSTOMER_ID, getCustomerSummary } from "@/lib/api/customers";
import {
  getCreditSummary,
  getSubscription,
  listCreditPacks,
  listInvoices,
} from "@/lib/api/billing";
import { CREDIT_REASON_LABELS } from "@/lib/domain/credits";
import { formatDayShort, formatMoney } from "@/lib/domain/time";
import { cn } from "@/lib/utils";

export default function BillingPage() {
  const customerId = DEMO_CUSTOMER_ID;

  const { data: summary } = useApi(() => getCustomerSummary(customerId), [customerId]);
  const { data: credits } = useApi(() => getCreditSummary(customerId), [customerId]);
  const { data: sub } = useApi(() => getSubscription(customerId), [customerId]);
  const { data: invoices } = useApi(() => listInvoices(customerId), [customerId]);
  const { data: packs } = useApi(() => listCreditPacks(), []);

  if (!summary || !credits || !invoices || !packs) return <Skeleton className="h-96" />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Billing"
        description="Your plan, credits and invoices."
      />

      <div className="grid gap-4 lg:grid-cols-[20rem_1fr]">
        <div className="space-y-4">
          <CreditBalanceCard summary={credits} />

          <Card>
            <CardHeader>
              <CardTitle className="text-sm font-medium text-muted-foreground">
                Buy more days
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {packs.map((pack) => (
                <div
                  key={pack.id}
                  className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2"
                >
                  <div>
                    <p className="text-sm font-medium">{pack.name}</p>
                    <p className="text-xs text-muted-foreground">
                      Valid {Math.round(pack.expiresAfterDays / 30)} months
                    </p>
                  </div>
                  <Button size="sm" variant="outline" disabled>
                    {formatMoney(pack.price)}
                  </Button>
                </div>
              ))}
              <p className="text-xs text-muted-foreground">
                Checkout arrives with Stripe in Phase 3.
              </p>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm font-medium text-muted-foreground">
                Your plan
              </CardTitle>
            </CardHeader>
            <CardContent>
              {sub ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-lg font-semibold">{sub.plan.name}</span>
                    <SubscriptionStatusBadge status={sub.subscription.status} />
                  </div>
                  <p className="text-sm text-muted-foreground">{sub.plan.description}</p>
                  <p className="text-sm">
                    <span className="font-medium tabular-nums">
                      {formatMoney(sub.plan.price)}
                    </span>
                    <span className="text-muted-foreground">
                      {sub.plan.interval === "MONTHLY" ? " / month" : " / year"}
                    </span>
                    <span className="text-muted-foreground">
                      {" · renews "}
                      {formatDayShort(sub.subscription.currentPeriodEnd.slice(0, 10))}
                    </span>
                  </p>
                  <ul className="space-y-1 text-sm">
                    {sub.plan.perks.map((perk) => (
                      <li key={perk} className="flex items-start gap-2">
                        <Check className="mt-0.5 size-3.5 shrink-0 text-success" aria-hidden />
                        {perk}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <EmptyState
                  title="No plan"
                  description="You're paying per visit. A plan works out cheaper from about six days a month."
                />
              )}
            </CardContent>
          </Card>

          {/* The ledger the balance above is derived from — see lib/domain/credits.ts */}
          <Card>
            <CardHeader>
              <CardTitle className="text-sm font-medium text-muted-foreground">
                Credit history
              </CardTitle>
            </CardHeader>
            <CardContent className="px-0">
              {credits.entries.length === 0 ? (
                <EmptyState title="No credit activity yet" className="mx-6" />
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Date</TableHead>
                        <TableHead>Reason</TableHead>
                        <TableHead>Expires</TableHead>
                        <TableHead className="text-right">Change</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {credits.entries.slice(0, 12).map((entry) => (
                        <TableRow key={entry.id}>
                          <TableCell className="whitespace-nowrap text-muted-foreground">
                            {formatDayShort(entry.createdAt.slice(0, 10))}
                          </TableCell>
                          <TableCell>
                            <span className="text-sm">
                              {CREDIT_REASON_LABELS[entry.reason]}
                            </span>
                            {entry.note && (
                              <span className="block text-xs text-muted-foreground">
                                {entry.note}
                              </span>
                            )}
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-muted-foreground">
                            {entry.expiresOn ? formatDayShort(entry.expiresOn) : "—"}
                          </TableCell>
                          <TableCell
                            className={cn(
                              "text-right font-medium tabular-nums",
                              entry.delta > 0 ? "text-success" : "text-muted-foreground",
                            )}
                          >
                            {entry.delta > 0 ? "+" : ""}
                            {entry.delta}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-sm font-medium text-muted-foreground">
                Invoices
              </CardTitle>
            </CardHeader>
            <CardContent className="px-0">
              {invoices.length === 0 ? (
                <EmptyState icon={Receipt} title="No invoices yet" className="mx-6" />
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Invoice</TableHead>
                        <TableHead>Date</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right">Total</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {invoices.slice(0, 10).map((invoice) => (
                        <TableRow key={invoice.id}>
                          <TableCell className="font-medium">{invoice.number}</TableCell>
                          <TableCell className="whitespace-nowrap text-muted-foreground">
                            {formatDayShort(invoice.issuedAt.slice(0, 10))}
                          </TableCell>
                          <TableCell>
                            <InvoiceStatusBadge status={invoice.status} />
                          </TableCell>
                          <TableCell className="text-right tabular-nums">
                            {formatMoney(invoice.total)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-sm font-medium text-muted-foreground">
                Payment method
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-wrap items-center gap-3">
              {summary.hasCardOnFile ? (
                <>
                  <ToneBadge tone="success">Card on file</ToneBadge>
                  <span className="text-sm text-muted-foreground">
                    Managed through Stripe once Phase 3 lands.
                  </span>
                </>
              ) : (
                <span className="text-sm text-muted-foreground">
                  No card saved — visits are due at pickup.
                </span>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
