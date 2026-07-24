"use client";

import { CalendarOff, Clock, Scissors, Users } from "lucide-react";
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
import { ToneBadge } from "@/components/domain/status-badge";
import { useApi } from "@/hooks/use-api";
import { getShopConfig, listServices } from "@/lib/api/services";
import { listShifts, listStaff } from "@/lib/api/staff";
import { PLAY_GROUP_LABELS, PLAY_GROUP_OF } from "@/lib/availability/daycare";
import { SIZE_LABELS } from "@/lib/domain/pricing";
import { formatDayShort, formatDuration, formatMoney } from "@/lib/domain/time";
import type { SizeGroup, Weekday } from "@/lib/types";

const WEEKDAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

const SIZES: SizeGroup[] = ["SMALL", "MEDIUM", "LARGE", "GIANT"];

export default function AdminSettingsPage() {
  const { data: config } = useApi(() => getShopConfig(), []);
  const { data: services } = useApi(() => listServices(), []);
  const { data: staff } = useApi(() => listStaff(), []);
  const { data: shifts } = useApi(() => listShifts(), []);

  if (!config || !services || !staff || !shifts) return <Skeleton className="h-96" />;

  const groomers = staff.filter((s) => s.isGroomer);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        description="Opening hours, capacity, services and staff rosters."
      />

      <p className="rounded-lg border border-dashed px-4 py-3 text-sm text-muted-foreground">
        Read-only for now. Editing these arrives with the backend — they become shop
        settings rather than fixtures.
      </p>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <Clock className="size-4 text-muted-foreground" aria-hidden />
              Opening hours
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-1.5">
            {config.businessHours.map((day) => (
              <div
                key={day.weekday}
                className="flex items-center justify-between gap-2 text-sm"
              >
                <span>{WEEKDAY_NAMES[day.weekday]}</span>
                <span className="tabular-nums text-muted-foreground">
                  {day.isClosed ? "Closed" : `${day.openTime} – ${day.closeTime}`}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <Users className="size-4 text-muted-foreground" aria-hidden />
              Daycare capacity
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-xs text-muted-foreground">
              Configured per size, constrained per play group — small and medium share a
              yard, large and giant share the other.
            </p>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Day</TableHead>
                    {SIZES.map((size) => (
                      <TableHead key={size} className="text-right">
                        {SIZE_LABELS[size]}
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {([1, 2, 3, 4, 5, 6] as Weekday[]).map((weekday) => (
                    <TableRow key={weekday}>
                      <TableCell className="whitespace-nowrap">
                        {WEEKDAY_NAMES[weekday].slice(0, 3)}
                      </TableCell>
                      {SIZES.map((size) => {
                        const rule = config.capacityRules.find(
                          (r) => r.weekday === weekday && r.sizeGroup === size,
                        );
                        return (
                          <TableCell key={size} className="text-right tabular-nums">
                            {rule?.maxDogs ?? 0}
                          </TableCell>
                        );
                      })}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
              {SIZES.map((size) => (
                <span key={size}>
                  {SIZE_LABELS[size]} → {PLAY_GROUP_LABELS[PLAY_GROUP_OF[size]]}
                </span>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <Scissors className="size-4 text-muted-foreground" aria-hidden />
            Services
          </CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto px-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Service</TableHead>
                <TableHead>Type</TableHead>
                {SIZES.map((size) => (
                  <TableHead key={size} className="text-right">
                    {SIZE_LABELS[size]}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {services.map((service) => (
                <TableRow key={service.id}>
                  <TableCell>
                    <span className="font-medium">{service.name}</span>
                    {service.creditCost && (
                      <span className="block text-xs text-muted-foreground">
                        {service.creditCost} credit
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    <ToneBadge tone={service.category === "DAYCARE" ? "info" : "neutral"}>
                      {service.category === "DAYCARE" ? "Daycare" : "Grooming"}
                    </ToneBadge>
                  </TableCell>
                  {SIZES.map((size) => (
                    <TableCell key={size} className="text-right tabular-nums">
                      <span>{formatMoney(service.priceBySize[size])}</span>
                      {service.durationBySize && (
                        <span className="block text-xs text-muted-foreground">
                          {formatDuration(service.durationBySize[size])}
                        </span>
                      )}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Groomer rosters
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {groomers.map((groomer) => {
              const theirs = shifts.filter((s) => s.staffId === groomer.id);
              return (
                <div key={groomer.id} className="space-y-1.5">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span className="font-medium">{groomer.name}</span>
                    <span className="text-xs text-muted-foreground">{groomer.title}</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {theirs.length === 0 ? (
                      <span className="text-sm text-muted-foreground">No shifts</span>
                    ) : (
                      theirs.map((shift) => (
                        <span
                          key={shift.id}
                          className="rounded-lg border px-2 py-0.5 text-xs tabular-nums"
                        >
                          {WEEKDAY_NAMES[shift.weekday].slice(0, 3)} {shift.startTime}–
                          {shift.endTime}
                        </span>
                      ))
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {groomer.skills.map((skill) => (
                      <span
                        key={skill}
                        className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground"
                      >
                        {skill.replace(/_/g, " ").toLowerCase()}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <CalendarOff className="size-4 text-muted-foreground" aria-hidden />
              Closures
            </CardTitle>
          </CardHeader>
          <CardContent>
            {config.blackouts.length === 0 ? (
              <EmptyState title="No closures scheduled" />
            ) : (
              <ul className="space-y-2">
                {config.blackouts.map((blackout) => (
                  <li
                    key={blackout.id}
                    className="flex items-center justify-between gap-2 text-sm"
                  >
                    <span>{blackout.reason}</span>
                    <span className="text-muted-foreground">
                      {formatDayShort(blackout.date)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
