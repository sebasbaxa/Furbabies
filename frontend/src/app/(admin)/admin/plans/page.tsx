"use client";

import { Check, Repeat, Ticket, Users } from "lucide-react";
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
import {
  SubscriptionStatusBadge,
  ToneBadge,
} from "@/components/domain/status-badge";
import { useApi } from "@/hooks/use-api";
import {
  getRevenueSnapshot,
  listCreditPacks,
  listPlans,
  listSubscriptions,
} from "@/lib/api/billing";
import { formatDayShort, formatMoney } from "@/lib/domain/time";

const ROLLOVER_LABELS = {
  NONE: "No rollover",
  CAPPED: "Capped rollover",
  UNLIMITED: "Credits never expire",
} as const;

export default function AdminPlansPage() {
  const { data: plans } = useApi(() => listPlans(), []);
  const { data: packs } = useApi(() => listCreditPacks(), []);
  const { data: subs } = useApi(() => listSubscriptions(), []);
  const { data: revenue } = useApi(() => getRevenueSnapshot(), []);

  if (!plans || !packs || !subs || !revenue) return <Skeleton className="h-96" />;

  const countFor = (planId: string) =>
    subs.filter((s) => s.subscription.planId === planId && s.subscription.status === "ACTIVE")
      .length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Plans"
        description="Membership tiers, day packs and who's subscribed."
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatTile
          label="Active subscriptions"
          value={revenue.activeSubscriptions}
          icon={Users}
        />
        <StatTile
          label="Recurring revenue"
          value={formatMoney(revenue.mrr)}
          hint="Monthly, annual plans amortised"
          icon={Repeat}
        />
        <StatTile
          label="Plans offered"
          value={plans.length}
          icon={Ticket}
        />
      </div>

      <section className="space-y-3">
        <h2 className="text-sm font-medium text-muted-foreground">Membership plans</h2>
        <div className="grid gap-4 lg:grid-cols-3">
          {plans.map((plan) => (
            <Card key={plan.id} className="flex flex-col">
              <CardHeader>
                <CardTitle className="flex flex-wrap items-center gap-2">
                  {plan.name}
                  <ToneBadge tone="info">
                    {plan.interval === "MONTHLY" ? "Monthly" : "Annual"}
                  </ToneBadge>
                </CardTitle>
              </CardHeader>
              <CardContent className="flex flex-1 flex-col gap-3">
                <div>
                  <span className="text-2xl font-semibold tabular-nums">
                    {formatMoney(plan.price)}
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {plan.interval === "MONTHLY" ? " / month" : " / year"}
                  </span>
                </div>

                <p className="text-sm text-muted-foreground">{plan.description}</p>

                <dl className="grid grid-cols-2 gap-2 text-sm">
                  <div className="rounded-lg bg-muted/60 px-2 py-1.5">
                    <dt className="text-xs text-muted-foreground">Credits</dt>
                    <dd className="font-medium tabular-nums">{plan.includedCredits}</dd>
                  </div>
                  <div className="rounded-lg bg-muted/60 px-2 py-1.5">
                    <dt className="text-xs text-muted-foreground">Grooming discount</dt>
                    <dd className="font-medium tabular-nums">{plan.discountPct}%</dd>
                  </div>
                </dl>

                <p className="text-xs text-muted-foreground">
                  {ROLLOVER_LABELS[plan.rolloverPolicy]}
                  {plan.rolloverPolicy === "CAPPED" && ` (max ${plan.rolloverCap})`}
                </p>

                <ul className="flex-1 space-y-1 text-sm">
                  {plan.perks.map((perk) => (
                    <li key={perk} className="flex items-start gap-2">
                      <Check className="mt-0.5 size-3.5 shrink-0 text-success" aria-hidden />
                      {perk}
                    </li>
                  ))}
                </ul>

                <p className="border-t pt-3 text-sm">
                  <span className="font-semibold tabular-nums">{countFor(plan.id)}</span>
                  <span className="text-muted-foreground"> active subscribers</span>
                </p>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-medium text-muted-foreground">Day packs</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          {packs.map((pack) => (
            <Card key={pack.id}>
              <CardContent className="space-y-1">
                <p className="font-medium">{pack.name}</p>
                <p className="text-xl font-semibold tabular-nums">
                  {formatMoney(pack.price)}
                </p>
                <p className="text-xs text-muted-foreground">
                  {formatMoney(Math.round(pack.price / pack.creditCount))} per day · expires
                  after {pack.expiresAfterDays} days
                </p>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-medium text-muted-foreground">Subscribers</h2>
        {subs.length === 0 ? (
          <EmptyState title="Nobody is subscribed yet" />
        ) : (
          <Card>
            <CardContent className="overflow-x-auto px-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Customer</TableHead>
                    <TableHead>Plan</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Renews</TableHead>
                    <TableHead className="text-right">Price</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {subs.map(({ subscription, plan, customerName }) => (
                    <TableRow key={subscription.id}>
                      <TableCell className="font-medium">{customerName}</TableCell>
                      <TableCell>{plan.name}</TableCell>
                      <TableCell>
                        <SubscriptionStatusBadge status={subscription.status} />
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-muted-foreground">
                        {formatDayShort(subscription.currentPeriodEnd.slice(0, 10))}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatMoney(plan.price)}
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
