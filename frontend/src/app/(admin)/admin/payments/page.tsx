"use client";

import Link from "next/link";
import { AlertCircle, Banknote, TrendingUp, Wallet } from "lucide-react";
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
import { EmptyState } from "@/components/domain/empty-state";
import { StatTile } from "@/components/domain/stat-tile";
import { InvoiceStatusBadge, ToneBadge } from "@/components/domain/status-badge";
import { useApi } from "@/hooks/use-api";
import {
  getRevenueSnapshot,
  listInvoices,
  listPayments,
} from "@/lib/api/billing";
import { listCustomersWithBalance } from "@/lib/api/customers";
import { formatDayShort, formatMoney } from "@/lib/domain/time";

const METHOD_LABELS = {
  CARD: "Card",
  CASH: "Cash",
  TERMINAL: "In person",
  CREDIT: "Credits",
} as const;

export default function AdminPaymentsPage() {
  const { data: revenue } = useApi(() => getRevenueSnapshot(), []);
  const { data: payments } = useApi(() => listPayments(), []);
  const { data: invoices } = useApi(() => listInvoices(), []);
  const { data: owing } = useApi(() => listCustomersWithBalance(), []);

  if (!revenue || !payments || !invoices || !owing) return <Skeleton className="h-96" />;

  const unpaid = invoices.filter((i) => i.status === "OPEN");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Payments"
        description="Collections, outstanding balances and recurring revenue."
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          label="Collected (30 days)"
          value={formatMoney(revenue.collectedLast30)}
          icon={Banknote}
          tone="success"
        />
        <StatTile
          label="Outstanding"
          value={formatMoney(revenue.outstanding)}
          hint={`${unpaid.length} unpaid invoices`}
          icon={AlertCircle}
          tone={revenue.outstanding > 0 ? "warning" : "default"}
        />
        <StatTile
          label="Recurring revenue"
          value={formatMoney(revenue.mrr)}
          hint="Monthly equivalent"
          icon={TrendingUp}
        />
        <StatTile
          label="Active subscriptions"
          value={revenue.activeSubscriptions}
          icon={Wallet}
        />
      </div>

      {owing.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Owing money
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {owing.slice(0, 8).map(({ customer, balance }) => (
              <Link
                key={customer.id}
                href={`/admin/customers/${customer.id}`}
                className="flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm transition-colors hover:border-primary/50 hover:bg-accent/40"
              >
                <span className="font-medium">{customer.name}</span>
                <ToneBadge tone="warning">{formatMoney(balance)}</ToneBadge>
              </Link>
            ))}
          </CardContent>
        </Card>
      )}

      <section className="space-y-3">
        <h2 className="text-sm font-medium text-muted-foreground">Recent payments</h2>
        {payments.length === 0 ? (
          <EmptyState icon={Banknote} title="No payments recorded" />
        ) : (
          <Card>
            <CardContent className="overflow-x-auto px-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Customer</TableHead>
                    <TableHead>Method</TableHead>
                    <TableHead>Card</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {payments.slice(0, 15).map((payment) => (
                    <TableRow key={payment.id}>
                      <TableCell className="whitespace-nowrap text-muted-foreground">
                        {formatDayShort(payment.createdAt.slice(0, 10))}
                      </TableCell>
                      <TableCell className="font-medium">{payment.customerName}</TableCell>
                      <TableCell>{METHOD_LABELS[payment.method]}</TableCell>
                      <TableCell className="tabular-nums text-muted-foreground">
                        {payment.cardLast4 ? `•••• ${payment.cardLast4}` : "—"}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatMoney(payment.amount)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-medium text-muted-foreground">Unpaid invoices</h2>
        {unpaid.length === 0 ? (
          <EmptyState title="Everything is settled" description="No open invoices." />
        ) : (
          <Card>
            <CardContent className="overflow-x-auto px-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Invoice</TableHead>
                    <TableHead>Issued</TableHead>
                    <TableHead>Description</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {unpaid.slice(0, 12).map((invoice) => (
                    <TableRow key={invoice.id}>
                      <TableCell className="font-medium">{invoice.number}</TableCell>
                      <TableCell className="whitespace-nowrap text-muted-foreground">
                        {formatDayShort(invoice.issuedAt.slice(0, 10))}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {invoice.lines[0]?.description ?? "—"}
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
            </CardContent>
          </Card>
        )}
      </section>
    </div>
  );
}
