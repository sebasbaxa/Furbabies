"use client";

import { useState } from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  Clock,
  DoorOpen,
  LogIn,
  LogOut,
  PawPrint,
  UserX,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/layout/page-header";
import { CapacityMeter } from "@/components/domain/capacity-meter";
import { DogAvatar } from "@/components/domain/dog-avatar";
import { BookingTypeBadge, ToneBadge } from "@/components/domain/status-badge";
import { VaccinationBadge } from "@/components/domain/vaccination-badge";
import { useApi, useNow } from "@/hooks/use-api";
import {
  checkInBooking,
  checkOutBooking,
  getTodayBoard,
  markNoShow,
} from "@/lib/api/bookings";
import { ACTING_STAFF_NAME } from "@/lib/api/staff";
import { closingTimeFor } from "@/lib/mock/fixtures";
import { checkDogCompliance } from "@/lib/domain/vaccinations";
import { calculateLateFee } from "@/lib/domain/policy";
import {
  formatDayLong,
  formatElapsed,
  formatMoney,
  formatTime,
  todayDateOnly,
} from "@/lib/domain/time";
import type { BookingDetail } from "@/lib/types";

export default function TodayBoardPage() {
  const today = todayDateOnly();
  const { data: board, loading } = useApi(() => getTodayBoard(today), [today]);
  const now = useNow(30_000);
  const [busy, setBusy] = useState<string | null>(null);

  async function handleCheckIn(detail: BookingDetail) {
    const compliance = checkDogCompliance(detail.dog, today);
    setBusy(detail.booking.id);
    try {
      await checkInBooking(detail.booking.id, ACTING_STAFF_NAME);
      if (!compliance.isCompliant) {
        toast.warning(`${detail.dog.name} checked in with expired paperwork`, {
          description: compliance.blocking
            .map((c) => `${c.type} expired`)
            .join(", "),
        });
      } else {
        toast.success(`${detail.dog.name} checked in`);
      }
    } finally {
      setBusy(null);
    }
  }

  async function handleCheckOut(detail: BookingDetail) {
    setBusy(detail.booking.id);
    try {
      await checkOutBooking(detail.booking.id, ACTING_STAFF_NAME);
      const late = calculateLateFee(new Date().toISOString(), closingTimeFor(today));
      if (late.fee > 0) {
        toast.warning(`${detail.dog.name} collected late`, {
          description: `${late.minutesLate} min past closing — ${formatMoney(late.fee)} late fee applied.`,
        });
      } else {
        toast.success(`${detail.dog.name} checked out`);
      }
    } finally {
      setBusy(null);
    }
  }

  async function handleNoShow(detail: BookingDetail) {
    setBusy(detail.booking.id);
    try {
      await markNoShow(detail.booking.id);
      toast(`${detail.dog.name} marked as a no show`);
    } finally {
      setBusy(null);
    }
  }

  if (loading && !board) return <BoardSkeleton />;
  if (!board) return null;

  const onSiteCount = board.onSite.length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Today"
        description={formatDayLong(today)}
        actions={
          <div className="flex items-center gap-2 rounded-xl border px-3 py-2">
            <PawPrint className="size-4 text-primary" aria-hidden />
            <span className="text-sm">
              <span className="font-semibold tabular-nums">{onSiteCount}</span>
              <span className="text-muted-foreground"> on site</span>
            </span>
          </div>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2">
        {board.occupancy.map((occ) => (
          <Card key={occ.sizeGroup}>
            <CardContent>
              <CapacityMeter availability={occ} />
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <BoardColumn
          title="Expected"
          icon={Clock}
          count={board.expected.length}
          empty="Everyone booked in today has arrived."
        >
          {board.expected.map((detail) => (
            <BoardRow
              key={detail.booking.id}
              detail={detail}
              serviceDate={today}
              busy={busy === detail.booking.id}
              primaryAction={{
                label: "Check in",
                icon: LogIn,
                onClick: () => handleCheckIn(detail),
              }}
              secondaryAction={{
                label: "No show",
                icon: UserX,
                onClick: () => handleNoShow(detail),
              }}
            />
          ))}
        </BoardColumn>

        <BoardColumn
          title="On site"
          icon={PawPrint}
          count={board.onSite.length}
          empty="Nobody is on the premises right now."
        >
          {board.onSite.map((detail) => (
            <BoardRow
              key={detail.booking.id}
              detail={detail}
              serviceDate={today}
              busy={busy === detail.booking.id}
              elapsedSince={detail.attendance?.checkedInAt}
              now={now}
              primaryAction={{
                label: "Check out",
                icon: LogOut,
                onClick: () => handleCheckOut(detail),
              }}
            />
          ))}
        </BoardColumn>

        <BoardColumn
          title="Departed"
          icon={DoorOpen}
          count={board.departed.length}
          empty="No pickups yet today."
        >
          {board.departed.map((detail) => (
            <BoardRow
              key={detail.booking.id}
              detail={detail}
              serviceDate={today}
              busy={false}
              departedAt={detail.attendance?.checkedOutAt}
            />
          ))}
          {board.noShows.length > 0 && (
            <div className="pt-2">
              <p className="mb-2 px-1 text-xs font-medium text-muted-foreground">
                No shows
              </p>
              {board.noShows.map((detail) => (
                <BoardRow
                  key={detail.booking.id}
                  detail={detail}
                  serviceDate={today}
                  busy={false}
                />
              ))}
            </div>
          )}
        </BoardColumn>
      </div>
    </div>
  );
}

function BoardColumn({
  title,
  icon: Icon,
  count,
  empty,
  children,
}: {
  title: string;
  icon: typeof Clock;
  count: number;
  empty: string;
  children: React.ReactNode;
}) {
  return (
    <Card className="gap-3">
      <CardHeader className="pb-0">
        <CardTitle className="flex items-center gap-2 text-sm">
          <Icon className="size-4 text-muted-foreground" aria-hidden />
          {title}
          <span className="ml-auto rounded-full bg-muted px-2 py-0.5 text-xs tabular-nums text-muted-foreground">
            {count}
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {count === 0 ? (
          <p className="px-1 py-6 text-center text-sm text-muted-foreground">{empty}</p>
        ) : (
          children
        )}
      </CardContent>
    </Card>
  );
}

function BoardRow({
  detail,
  serviceDate,
  busy,
  elapsedSince,
  departedAt,
  now,
  primaryAction,
  secondaryAction,
}: {
  detail: BookingDetail;
  serviceDate: string;
  busy: boolean;
  elapsedSince?: string;
  departedAt?: string;
  now?: Date;
  primaryAction?: { label: string; icon: typeof LogIn; onClick: () => void };
  secondaryAction?: { label: string; icon: typeof UserX; onClick: () => void };
}) {
  const { dog, booking, service, customer, groomer } = detail;
  const compliance = checkDogCompliance(dog, serviceDate);

  return (
    <div className="rounded-xl border p-3">
      <div className="flex items-start gap-3">
        <DogAvatar dog={dog} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-medium">{dog.name}</span>
            <BookingTypeBadge type={booking.type} />
          </div>
          <p className="truncate text-xs text-muted-foreground">
            {customer.name} · {service.name}
            {groomer && ` · ${groomer.name}`}
          </p>

          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span className="tabular-nums">
              {formatTime(booking.startsAt)} – {formatTime(booking.endsAt)}
            </span>
            {elapsedSince && (
              <span className="flex items-center gap-1 font-medium text-success">
                <Clock className="size-3" aria-hidden />
                {formatElapsed(elapsedSince, now)} on site
              </span>
            )}
            {departedAt && <span>Left {formatTime(departedAt)}</span>}
          </div>

          {!compliance.isCompliant && (
            <div className="mt-2 flex items-start gap-1.5 rounded-lg bg-destructive/10 px-2 py-1.5 text-xs text-destructive">
              <AlertTriangle className="mt-0.5 size-3 shrink-0" aria-hidden />
              <span>
                {compliance.blocking.map((c) => c.type).join(", ")} expired — needs
                paperwork before play.
              </span>
            </div>
          )}
          {compliance.isCompliant && compliance.warnings.length > 0 && (
            <div className="mt-2">
              <VaccinationBadge dog={dog} serviceDate={serviceDate} />
            </div>
          )}

          {detail.attendance?.incidentFlag && (
            <div className="mt-2">
              <ToneBadge tone="warning">Incident logged</ToneBadge>
            </div>
          )}
        </div>
      </div>

      {(primaryAction || secondaryAction) && (
        <div className="mt-3 flex gap-2">
          {primaryAction && (
            <Button
              size="sm"
              className="flex-1"
              disabled={busy}
              onClick={primaryAction.onClick}
            >
              <primaryAction.icon className="size-3.5" aria-hidden />
              {primaryAction.label}
            </Button>
          )}
          {secondaryAction && (
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={secondaryAction.onClick}
            >
              <secondaryAction.icon className="size-3.5" aria-hidden />
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function BoardSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-9 w-40" />
      <div className="grid gap-4 sm:grid-cols-2">
        <Skeleton className="h-28" />
        <Skeleton className="h-28" />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Skeleton className="h-96" />
        <Skeleton className="h-96" />
        <Skeleton className="h-96" />
      </div>
    </div>
  );
}
