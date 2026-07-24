"use client";

import Link from "next/link";
import { CalendarClock, Mail, MapPin, Phone, Ticket } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/layout/page-header";
import { DogCard } from "@/components/domain/dog-card";
import { EmptyState } from "@/components/domain/empty-state";
import { StatTile } from "@/components/domain/stat-tile";
import {
  BookingStatusBadge,
  BookingTypeBadge,
  SubscriptionStatusBadge,
} from "@/components/domain/status-badge";
import { useApi } from "@/hooks/use-api";
import { getCustomerSummary } from "@/lib/api/customers";
import { getCreditSummary } from "@/lib/api/billing";
import { listBookingDetails } from "@/lib/api/bookings";
import { formatDayShort, formatMoney, formatRelativeDay } from "@/lib/domain/time";

export function CustomerDetail({ customerId }: { customerId: string }) {
  const { data: summary } = useApi(() => getCustomerSummary(customerId), [customerId]);
  const { data: credits } = useApi(() => getCreditSummary(customerId), [customerId]);
  const { data: bookings } = useApi(
    () => listBookingDetails({ customerId }),
    [customerId],
  );

  if (!summary || !credits) return <Skeleton className="h-96" />;

  const recent = bookings?.slice().reverse().slice(0, 10) ?? [];

  return (
    <div className="space-y-6">
      <Link
        href="/admin/customers"
        className="text-sm text-muted-foreground hover:text-foreground"
      >
        ← Customers
      </Link>

      <PageHeader
        title={summary.customer.name}
        description={`Joined ${formatDayShort(summary.customer.joinedAt.slice(0, 10))}`}
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          label="Credits"
          value={credits.balance}
          hint="Derived from the ledger"
          icon={Ticket}
        />
        <StatTile label="Upcoming" value={summary.upcomingBookings} icon={CalendarClock} />
        <StatTile label="Lifetime visits" value={summary.lifetimeVisits} />
        <StatTile
          label="Plan"
          value={summary.plan ? summary.plan.name : "None"}
          hint={summary.plan ? `${formatMoney(summary.plan.price)} per period` : undefined}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-4">
          <section className="space-y-3">
            <h2 className="text-sm font-medium text-muted-foreground">Dogs</h2>
            {summary.dogs.length === 0 ? (
              <EmptyState title="No dogs on this account" />
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {summary.dogs.map((dog) => (
                  <DogCard key={dog.id} dog={dog} href={`/admin/dogs/${dog.id}`} />
                ))}
              </div>
            )}
          </section>

          <Card>
            <CardHeader>
              <CardTitle className="text-sm font-medium text-muted-foreground">
                Recent bookings
              </CardTitle>
            </CardHeader>
            <CardContent>
              {recent.length === 0 ? (
                <EmptyState title="No bookings yet" />
              ) : (
                <ul className="divide-y">
                  {recent.map(({ booking, dog, service }) => (
                    <li
                      key={booking.id}
                      className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 first:pt-0"
                    >
                      <span className="w-24 shrink-0 text-sm text-muted-foreground">
                        {formatRelativeDay(booking.startsAt.slice(0, 10))}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-sm">
                        <span className="font-medium">{dog.name}</span>
                        <span className="text-muted-foreground"> · {service.name}</span>
                      </span>
                      <BookingTypeBadge type={booking.type} />
                      <BookingStatusBadge status={booking.status} />
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm font-medium text-muted-foreground">
                Contact
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <p className="flex items-center gap-2">
                <Mail className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                <span className="truncate">{summary.customer.email}</span>
              </p>
              <p className="flex items-center gap-2 tabular-nums">
                <Phone className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                {summary.customer.phone}
              </p>
              {summary.customer.address && (
                <p className="flex items-start gap-2">
                  <MapPin
                    className="mt-0.5 size-3.5 shrink-0 text-muted-foreground"
                    aria-hidden
                  />
                  {summary.customer.address}
                </p>
              )}
            </CardContent>
          </Card>

          {summary.subscription && summary.plan && (
            <Card>
              <CardHeader>
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  Subscription
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{summary.plan.name}</span>
                  <SubscriptionStatusBadge status={summary.subscription.status} />
                </div>
                <p className="text-sm text-muted-foreground">
                  Renews{" "}
                  {formatDayShort(summary.subscription.currentPeriodEnd.slice(0, 10))}
                </p>
                <dl className="grid grid-cols-2 gap-2 pt-1 text-sm">
                  <div className="rounded-lg bg-muted/60 px-2 py-1.5">
                    <dt className="text-xs text-muted-foreground">From plan</dt>
                    <dd className="tabular-nums">{credits.bySource.subscription}</dd>
                  </div>
                  <div className="rounded-lg bg-muted/60 px-2 py-1.5">
                    <dt className="text-xs text-muted-foreground">From packs</dt>
                    <dd className="tabular-nums">{credits.bySource.pack}</dd>
                  </div>
                </dl>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
