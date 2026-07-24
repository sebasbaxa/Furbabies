"use client";

import Link from "next/link";
import { CalendarPlus, Dog as DogIcon, PawPrint, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/layout/page-header";
import { CreditBalanceCard } from "@/components/domain/credit-balance-card";
import { DogAvatar } from "@/components/domain/dog-avatar";
import { DogCard } from "@/components/domain/dog-card";
import { EmptyState } from "@/components/domain/empty-state";
import { BookingTypeBadge } from "@/components/domain/status-badge";
import { useApi } from "@/hooks/use-api";
import { DEMO_CUSTOMER_ID, getCustomerSummary } from "@/lib/api/customers";
import { getCreditSummary } from "@/lib/api/billing";
import { listBookingDetails } from "@/lib/api/bookings";
import { dogsNeedingBoosters } from "@/lib/domain/vaccinations";
import {
  formatDayShort,
  formatRelativeDay,
  formatTime,
  hasRelativeDayLabel,
  todayDateOnly,
} from "@/lib/domain/time";

export default function CustomerDashboard() {
  const customerId = DEMO_CUSTOMER_ID;
  const today = todayDateOnly();

  const { data: summary } = useApi(() => getCustomerSummary(customerId), [customerId]);
  const { data: credits } = useApi(() => getCreditSummary(customerId), [customerId]);
  const { data: upcoming } = useApi(
    () =>
      listBookingDetails({
        customerId,
        from: today,
        statuses: ["CONFIRMED", "REQUESTED", "CHECKED_IN"],
      }),
    [customerId, today],
  );

  if (!summary || !credits || !upcoming) return <DashboardSkeleton />;

  const firstName = summary.customer.name.split(" ")[0];
  const needBoosters = dogsNeedingBoosters(summary.dogs);

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Hello, ${firstName}`}
        description={
          summary.plan
            ? `You're on the ${summary.plan.name} plan.`
            : "You're paying as you go."
        }
        actions={
          <Button asChild>
            <Link href="/book">
              <CalendarPlus className="size-4" aria-hidden />
              Book a visit
            </Link>
          </Button>
        }
      />

      {needBoosters.length > 0 && (
        <Card className="border-warning/40 bg-warning/8">
          <CardContent className="flex flex-wrap items-center gap-3">
            <PawPrint className="size-4 text-warning-foreground dark:text-warning" aria-hidden />
            <p className="flex-1 text-sm">
              <span className="font-medium">
                {needBoosters.map((d) => d.name).join(", ")}
              </span>{" "}
              {needBoosters.length === 1 ? "has" : "have"} vaccinations expiring soon.
            </p>
            <Button asChild size="sm" variant="outline">
              <Link href="/dogs">Update records</Link>
            </Button>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
        <Card className="gap-3">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <Sparkles className="size-4 text-muted-foreground" aria-hidden />
              Coming up
            </CardTitle>
          </CardHeader>
          <CardContent>
            {upcoming.length === 0 ? (
              <EmptyState
                icon={CalendarPlus}
                title="Nothing booked yet"
                description="Book a daycare day or a grooming appointment."
                action={
                  <Button asChild size="sm">
                    <Link href="/book">Book a visit</Link>
                  </Button>
                }
              />
            ) : (
              <ul className="divide-y">
                {upcoming.slice(0, 6).map(({ booking, dog, service, groomer }) => (
                  <li key={booking.id} className="flex items-center gap-3 py-3 first:pt-0">
                    <DogAvatar dog={dog} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{dog.name}</span>
                        <BookingTypeBadge type={booking.type} />
                      </div>
                      <p className="truncate text-sm text-muted-foreground">
                        {service.name}
                        {groomer && ` with ${groomer.name}`}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-sm font-medium">
                        {formatDayShort(booking.startsAt.slice(0, 10))}
                      </p>
                      <p className="text-xs tabular-nums text-muted-foreground">
                        {booking.type === "GROOMING"
                          ? formatTime(booking.startsAt)
                          : hasRelativeDayLabel(booking.startsAt.slice(0, 10))
                            ? formatRelativeDay(booking.startsAt.slice(0, 10))
                            : ""}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <div className="space-y-4">
          <CreditBalanceCard summary={credits} />

          {summary.plan && (
            <Card>
              <CardHeader>
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  Your plan
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                <p className="font-semibold">{summary.plan.name}</p>
                <ul className="space-y-1 text-sm text-muted-foreground">
                  {summary.plan.perks.slice(0, 3).map((perk) => (
                    <li key={perk}>· {perk}</li>
                  ))}
                </ul>
                <Button asChild variant="outline" size="sm" className="w-full">
                  <Link href="/billing">Manage plan</Link>
                </Button>
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
            <DogIcon className="size-4" aria-hidden />
            My dogs
          </h2>
          <Button asChild variant="ghost" size="sm">
            <Link href="/dogs">View all</Link>
          </Button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {summary.dogs.map((dog) => (
            <DogCard key={dog.id} dog={dog} href={`/dogs/${dog.id}`} />
          ))}
        </div>
      </section>
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-9 w-56" />
      <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
        <Skeleton className="h-72" />
        <Skeleton className="h-72" />
      </div>
      <Skeleton className="h-40" />
    </div>
  );
}
