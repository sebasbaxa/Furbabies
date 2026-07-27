"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight, Scissors } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/domain/empty-state";
import { useApi } from "@/hooks/use-api";
import { listBookingDetails } from "@/lib/api/bookings";
import { listGroomers, listShifts } from "@/lib/api/staff";
import {
  addDays,
  atTime,
  formatDayLong,
  formatDuration,
  formatTime,
  minutesSinceMidnight,
  todayDateOnly,
  weekdayOf,
} from "@/lib/domain/time";
import { cn } from "@/lib/utils";
import type { BookingDetail, Shift, StaffProfile } from "@furbabies/shared";

/** Vertical scale: pixels per minute. */
const PX_PER_MIN = 1.1;

const CHART_COLORS = [
  "bg-chart-1/18 border-chart-1/50 text-chart-1",
  "bg-chart-2/18 border-chart-2/50 text-chart-2",
  "bg-chart-3/18 border-chart-3/50 text-chart-3",
  "bg-chart-4/22 border-chart-4/50 text-chart-4",
  "bg-chart-5/18 border-chart-5/50 text-chart-5",
];

export default function GroomingCalendarPage() {
  const [date, setDate] = useState(todayDateOnly());

  const { data: groomers } = useApi(() => listGroomers(), []);
  const { data: shifts } = useApi(() => listShifts(), []);
  const { data: bookings } = useApi(
    () => listBookingDetails({ date, type: "GROOMING" }),
    [date],
  );

  if (!groomers || !shifts || !bookings) return <Skeleton className="h-[32rem]" />;

  const weekday = weekdayOf(date);
  const working = groomers.filter((g) =>
    shifts.some((s) => s.staffId === g.id && s.weekday === weekday),
  );

  // Chart bounds come from the shifts actually being worked that day.
  const dayShifts = shifts.filter(
    (s) => s.weekday === weekday && working.some((g) => g.id === s.staffId),
  );
  const startMin = Math.min(
    ...dayShifts.map((s) => minutesSinceMidnight(atTime(date, s.startTime))),
  );
  const endMin = Math.max(
    ...dayShifts.map((s) => minutesSinceMidnight(atTime(date, s.endTime))),
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Grooming calendar"
        description={formatDayLong(date)}
        actions={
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
        }
      />

      {working.length === 0 ? (
        <EmptyState
          icon={Scissors}
          title="No groomers rostered"
          description="Nobody is scheduled to groom on this day."
        />
      ) : (
        <Card>
          <CardContent className="overflow-x-auto p-0">
            <Timeline
              date={date}
              groomers={working}
              shifts={dayShifts}
              bookings={bookings}
              startMin={startMin}
              endMin={endMin}
            />
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function Timeline({
  date,
  groomers,
  shifts,
  bookings,
  startMin,
  endMin,
}: {
  date: string;
  groomers: StaffProfile[];
  shifts: Shift[];
  bookings: BookingDetail[];
  startMin: number;
  endMin: number;
}) {
  const totalMin = endMin - startMin;
  const height = totalMin * PX_PER_MIN;

  // Hour gridlines, snapped to the first whole hour inside the window.
  const firstHour = Math.ceil(startMin / 60);
  const hours = Array.from(
    { length: Math.floor(endMin / 60) - firstHour + 1 },
    (_, i) => firstHour + i,
  );

  return (
    <div className="flex min-w-[40rem]">
      {/* Hour gutter */}
      <div className="relative w-14 shrink-0 border-r" style={{ height }}>
        {hours.map((hour) => (
          <span
            key={hour}
            className="absolute right-2 -translate-y-1/2 text-xs tabular-nums text-muted-foreground"
            style={{ top: (hour * 60 - startMin) * PX_PER_MIN }}
          >
            {formatTime(atTime(date, `${String(hour).padStart(2, "0")}:00`))}
          </span>
        ))}
      </div>

      {groomers.map((groomer) => {
        const shift = shifts.find((s) => s.staffId === groomer.id);
        const shiftStart = shift
          ? minutesSinceMidnight(atTime(date, shift.startTime))
          : startMin;
        const shiftEnd = shift
          ? minutesSinceMidnight(atTime(date, shift.endTime))
          : endMin;

        const mine = bookings.filter((b) => b.booking.groomerId === groomer.id);

        return (
          <div key={groomer.id} className="min-w-0 flex-1 border-r last:border-r-0">
            <div className="sticky top-0 z-10 border-b bg-card px-3 py-2">
              <p className="truncate text-sm font-medium">{groomer.name}</p>
              <p className="text-xs tabular-nums text-muted-foreground">
                {shift ? `${shift.startTime} – ${shift.endTime}` : "Off"}
              </p>
            </div>

            <div className="relative" style={{ height }}>
              {/* Off-shift shading */}
              <div
                className="absolute inset-x-0 bg-muted/40"
                style={{ top: 0, height: Math.max(0, (shiftStart - startMin) * PX_PER_MIN) }}
              />
              <div
                className="absolute inset-x-0 bg-muted/40"
                style={{
                  top: (shiftEnd - startMin) * PX_PER_MIN,
                  height: Math.max(0, (endMin - shiftEnd) * PX_PER_MIN),
                }}
              />

              {hours.map((hour) => (
                <div
                  key={hour}
                  className="absolute inset-x-0 border-t border-border/50"
                  style={{ top: (hour * 60 - startMin) * PX_PER_MIN }}
                />
              ))}

              {mine.map((detail) => {
                const top =
                  (minutesSinceMidnight(detail.booking.startsAt) - startMin) * PX_PER_MIN;
                const duration =
                  (new Date(detail.booking.endsAt).getTime() -
                    new Date(detail.booking.startsAt).getTime()) /
                  60_000;

                const cancelled =
                  detail.booking.status === "CANCELLED" ||
                  detail.booking.status === "NO_SHOW";

                return (
                  <div
                    key={detail.booking.id}
                    className={cn(
                      "absolute inset-x-1 overflow-hidden rounded-lg border px-2 py-1",
                      CHART_COLORS[groomer.colorIndex % CHART_COLORS.length],
                      cancelled && "opacity-40 line-through",
                    )}
                    style={{ top, height: Math.max(24, duration * PX_PER_MIN - 2) }}
                    title={`${detail.dog.name} — ${detail.service.name} (${formatDuration(duration)})`}
                  >
                    <p className="truncate text-xs font-medium text-foreground">
                      {detail.dog.name}
                    </p>
                    <p className="truncate text-[11px] text-muted-foreground">
                      {detail.service.name}
                    </p>
                    {duration >= 75 && (
                      <p className="truncate text-[11px] tabular-nums text-muted-foreground">
                        {formatTime(detail.booking.startsAt)} –{" "}
                        {formatTime(detail.booking.endsAt)}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
