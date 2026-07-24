"use client";

import Link from "next/link";
import {
  CalendarClock,
  FileText,
  HeartPulse,
  Phone,
  Stethoscope,
  Utensils,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Separator } from "@/components/ui/separator";
import { DogAvatar } from "./dog-avatar";
import { EmptyState } from "./empty-state";
import { VaccinationStatusBadge } from "./vaccination-badge";
import { BookingStatusBadge, BookingTypeBadge } from "./status-badge";
import { dogAgeLabel } from "./dog-card";
import { useApi } from "@/hooks/use-api";
import { getDog } from "@/lib/api/dogs";
import { listBookingDetails } from "@/lib/api/bookings";
import { checkDogCompliance, VACCINATION_LABELS } from "@/lib/domain/vaccinations";
import { SIZE_LABELS } from "@/lib/domain/pricing";
import { formatDayShort, formatRelativeDay, todayDateOnly } from "@/lib/domain/time";

/**
 * The dog record, shared by the customer portal and the staff portal. Staff see
 * the same care notes the owner wrote — that's the point of keeping one view.
 */
export function DogProfile({
  dogId,
  backHref,
  backLabel,
}: {
  dogId: string;
  backHref: string;
  backLabel: string;
}) {
  const { data: dog } = useApi(() => getDog(dogId), [dogId]);
  const { data: visits } = useApi(() => listBookingDetails({ dogId }), [dogId]);

  if (!dog) return <Skeleton className="h-96" />;

  const today = todayDateOnly();
  const compliance = checkDogCompliance(dog, today);
  const recent = visits?.slice().reverse().slice(0, 8) ?? [];

  return (
    <div className="space-y-6">
      <Link
        href={backHref}
        className="text-sm text-muted-foreground hover:text-foreground"
      >
        ← {backLabel}
      </Link>

      <div className="flex flex-wrap items-center gap-4">
        <DogAvatar dog={dog} size="xl" />
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{dog.name}</h1>
          <p className="text-muted-foreground">{dog.breed}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {SIZE_LABELS[dog.sizeGroup]} · {dog.weightLb} lb · {dogAgeLabel(dog)} ·{" "}
            {dog.sex === "MALE" ? "Male" : "Female"}
            {dog.isFixed ? ", fixed" : ""}
          </p>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <FileText className="size-4 text-muted-foreground" aria-hidden />
              Vaccinations
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {compliance.checks.map((check) => (
              <div
                key={check.type}
                className="flex flex-wrap items-center justify-between gap-2"
              >
                <div>
                  <p className="text-sm font-medium">
                    {VACCINATION_LABELS[check.type]}
                    {!check.required && (
                      <span className="ml-1 text-xs font-normal text-muted-foreground">
                        (optional)
                      </span>
                    )}
                  </p>
                  {check.expiresOn && (
                    <p className="text-xs text-muted-foreground">
                      Expires {formatDayShort(check.expiresOn)}
                    </p>
                  )}
                </div>
                <VaccinationStatusBadge status={check.status} />
              </div>
            ))}

            {!compliance.isCompliant && (
              <p className="rounded-lg bg-destructive/10 p-3 text-xs text-destructive">
                {dog.name} can&apos;t attend until these are current. Upload a new record
                from your vet.
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <HeartPulse className="size-4 text-muted-foreground" aria-hidden />
              Care notes
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {dog.temperamentNotes && (
              <div>
                <p className="text-xs font-medium text-muted-foreground">Temperament</p>
                <p>{dog.temperamentNotes}</p>
              </div>
            )}
            {dog.feedingInstructions && (
              <div>
                <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <Utensils className="size-3" aria-hidden /> Feeding
                </p>
                <p>{dog.feedingInstructions}</p>
              </div>
            )}
            {dog.medications && (
              <div>
                <p className="text-xs font-medium text-muted-foreground">Medications</p>
                <p>{dog.medications}</p>
              </div>
            )}

            <Separator />

            {dog.vetName && (
              <div>
                <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <Stethoscope className="size-3" aria-hidden /> Veterinarian
                </p>
                <p>
                  {dog.vetName} · {dog.vetPhone}
                </p>
              </div>
            )}
            {dog.emergencyContact && (
              <div>
                <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <Phone className="size-3" aria-hidden /> Emergency contact
                </p>
                <p>
                  {dog.emergencyContact.name} ({dog.emergencyContact.relationship}) ·{" "}
                  {dog.emergencyContact.phone}
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <CalendarClock className="size-4 text-muted-foreground" aria-hidden />
            Visit history
          </CardTitle>
        </CardHeader>
        <CardContent>
          {recent.length === 0 ? (
            <EmptyState title="No visits yet" />
          ) : (
            <ul className="divide-y">
              {recent.map(({ booking, service, groomer }) => (
                <li
                  key={booking.id}
                  className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 first:pt-0"
                >
                  <span className="w-28 shrink-0 text-sm text-muted-foreground">
                    {formatRelativeDay(booking.startsAt.slice(0, 10))}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm">
                    {service.name}
                    {groomer && (
                      <span className="text-muted-foreground"> · {groomer.name}</span>
                    )}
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
  );
}
