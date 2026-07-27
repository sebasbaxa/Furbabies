"use client";

import Link from "next/link";
import { useState } from "react";
import { CalendarSearch, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { PageHeader } from "@/components/layout/page-header";
import { DogAvatar } from "@/components/domain/dog-avatar";
import { EmptyState } from "@/components/domain/empty-state";
import {
  BookingStatusBadge,
  BookingTypeBadge,
} from "@/components/domain/status-badge";
import { useApi } from "@/hooks/use-api";
import { listBookingDetails } from "@/lib/api/bookings";
import {
  addDays,
  formatDayLong,
  formatMoney,
  formatTime,
  todayDateOnly,
} from "@/lib/domain/time";
import type { BookingType } from "@furbabies/shared";

export default function AdminBookingsPage() {
  const [date, setDate] = useState(todayDateOnly());
  const [type, setType] = useState<BookingType | "ALL">("ALL");

  const { data: bookings } = useApi(
    () => listBookingDetails({ date, type: type === "ALL" ? undefined : type }),
    [date, type],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Bookings"
        description={formatDayLong(date)}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Select value={type} onValueChange={(v) => setType(v as typeof type)}>
              <SelectTrigger className="w-36">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All services</SelectItem>
                <SelectItem value="DAYCARE">Daycare</SelectItem>
                <SelectItem value="GROOMING">Grooming</SelectItem>
              </SelectContent>
            </Select>

            <div className="flex items-center gap-1">
              <Button
                variant="outline"
                size="icon"
                aria-label="Previous day"
                onClick={() => setDate(addDays(date, -1))}
              >
                <ChevronLeft className="size-4" />
              </Button>
              <Button variant="outline" onClick={() => setDate(todayDateOnly())}>
                Today
              </Button>
              <Button
                variant="outline"
                size="icon"
                aria-label="Next day"
                onClick={() => setDate(addDays(date, 1))}
              >
                <ChevronRight className="size-4" />
              </Button>
            </div>
          </div>
        }
      />

      {!bookings ? (
        <Skeleton className="h-64" />
      ) : bookings.length === 0 ? (
        <EmptyState
          icon={CalendarSearch}
          title="No bookings this day"
          description="Nothing is on the schedule."
        />
      ) : (
        <Card>
          <CardContent className="overflow-x-auto px-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Dog</TableHead>
                  <TableHead>Owner</TableHead>
                  <TableHead>Service</TableHead>
                  <TableHead>Time</TableHead>
                  <TableHead>Groomer</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Price</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {bookings.map(({ booking, dog, customer, service, groomer }) => (
                  <TableRow key={booking.id}>
                    <TableCell>
                      <Link
                        href={`/admin/dogs/${dog.id}`}
                        className="flex items-center gap-2 hover:underline"
                      >
                        <DogAvatar dog={dog} size="sm" />
                        <span className="font-medium">{dog.name}</span>
                      </Link>
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      <Link
                        href={`/admin/customers/${customer.id}`}
                        className="hover:underline"
                      >
                        {customer.name}
                      </Link>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <BookingTypeBadge type={booking.type} />
                        <span className="whitespace-nowrap text-sm">{service.name}</span>
                      </div>
                    </TableCell>
                    <TableCell className="whitespace-nowrap tabular-nums text-muted-foreground">
                      {formatTime(booking.startsAt)} – {formatTime(booking.endsAt)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">
                      {groomer?.name ?? "—"}
                    </TableCell>
                    <TableCell>
                      <BookingStatusBadge status={booking.status} />
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatMoney(booking.priceSnapshot)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
