"use client";

import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { CalendarPlus, CalendarX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader } from "@/components/layout/page-header";
import { DogAvatar } from "@/components/domain/dog-avatar";
import { EmptyState } from "@/components/domain/empty-state";
import {
  BookingStatusBadge,
  BookingTypeBadge,
} from "@/components/domain/status-badge";
import { useApi } from "@/hooks/use-api";
import { cancelBooking, listBookingDetails } from "@/lib/api/bookings";
import { DEMO_CUSTOMER_ID } from "@/lib/api/customers";
import { evaluateCancellation } from "@furbabies/shared";
import {
  addDays,
  formatDayWithRelative,
  formatMoney,
  formatTime,
  todayDateOnly,
} from "@/lib/domain/time";
import type { BookingDetail } from "@furbabies/shared";

export default function CustomerBookingsPage() {
  const customerId = DEMO_CUSTOMER_ID;
  const today = todayDateOnly();
  const [tab, setTab] = useState<"upcoming" | "past">("upcoming");
  const [busy, setBusy] = useState<string | null>(null);

  const { data: bookings } = useApi(
    () =>
      tab === "upcoming"
        ? listBookingDetails({ customerId, from: today })
        : listBookingDetails({ customerId, to: addDays(today, -1) }),
    [customerId, today, tab],
  );

  async function handleCancel(detail: BookingDetail) {
    setBusy(detail.booking.id);
    try {
      const result = await cancelBooking(detail.booking.id);
      if (result.refunded) {
        toast.success(`${detail.dog.name}'s booking cancelled`, {
          description: "Your credit has been returned.",
        });
      } else {
        toast.warning(`${detail.dog.name}'s booking cancelled`, {
          description: result.reason,
        });
      }
    } finally {
      setBusy(null);
    }
  }

  const rows = tab === "past" ? bookings?.slice().reverse() : bookings;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Bookings"
        actions={
          <Button asChild>
            <Link href="/book">
              <CalendarPlus className="size-4" aria-hidden />
              Book a visit
            </Link>
          </Button>
        }
      />

      <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
        <TabsList>
          <TabsTrigger value="upcoming">Upcoming</TabsTrigger>
          <TabsTrigger value="past">Past</TabsTrigger>
        </TabsList>
      </Tabs>

      {!rows ? (
        <Skeleton className="h-64" />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={CalendarX}
          title={tab === "upcoming" ? "Nothing booked" : "No past visits"}
          description={
            tab === "upcoming"
              ? "Book a daycare day or grooming appointment."
              : "Completed visits will show up here."
          }
          action={
            tab === "upcoming" ? (
              <Button asChild size="sm">
                <Link href="/book">Book a visit</Link>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-3">
          {rows.map((detail) => {
            const { booking, dog, service, groomer } = detail;
            const cancellation = evaluateCancellation(booking);

            return (
              <Card key={booking.id}>
                <CardContent className="flex flex-wrap items-center gap-4">
                  <DogAvatar dog={dog} size="lg" />

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{dog.name}</span>
                      <BookingTypeBadge type={booking.type} />
                      <BookingStatusBadge status={booking.status} />
                    </div>
                    <p className="mt-0.5 text-sm text-muted-foreground">
                      {service.name}
                      {groomer && ` with ${groomer.name}`}
                    </p>
                    <p className="mt-1 text-sm">
                      <span className="font-medium">
                        {formatDayWithRelative(booking.startsAt.slice(0, 10))}
                      </span>
                      {booking.type === "GROOMING" && (
                        <span className="text-muted-foreground">
                          {" · "}
                          {formatTime(booking.startsAt)}
                        </span>
                      )}
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-col items-end gap-2">
                    <span className="text-sm tabular-nums text-muted-foreground">
                      {booking.paymentSource === "SUBSCRIPTION_CREDIT" ||
                      booking.paymentSource === "PACK_CREDIT"
                        ? "Paid with credits"
                        : formatMoney(booking.priceSnapshot)}
                    </span>
                    {cancellation.allowed && (
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={busy === booking.id}
                        onClick={() => handleCancel(detail)}
                      >
                        Cancel
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
