"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  Scissors,
  Sun,
  Ticket,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Separator } from "@/components/ui/separator";
import { PageHeader } from "@/components/layout/page-header";
import { DogAvatar } from "@/components/domain/dog-avatar";
import { EmptyState } from "@/components/domain/empty-state";
import { ToneBadge } from "@/components/domain/status-badge";
import { useApi } from "@/hooks/use-api";
import { listDogs } from "@/lib/api/dogs";
import { listAddOns, listServices } from "@/lib/api/services";
import { DEMO_CUSTOMER_ID, getCustomerSummary } from "@/lib/api/customers";
import { getCreditSummary } from "@/lib/api/billing";
import {
  getDaycareAvailabilityRange,
  getGroomingDayAvailability,
  getGroomingSlots,
} from "@/lib/api/availability";
import { createBooking } from "@/lib/api/bookings";
import { checkDogCompliance } from "@/lib/domain/vaccinations";
import { calculateBookingTotal, resolveServiceDuration } from "@/lib/domain/pricing";
import { resolvePaymentSource } from "@/lib/domain/credits";
import {
  addDays,
  atTime,
  formatDayShort,
  formatDuration,
  formatMoney,
  formatRelativeDay,
  formatTime,
  hasRelativeDayLabel,
  toISO,
  todayDateOnly,
} from "@/lib/domain/time";
import { cn } from "@/lib/utils";
import type { AddOn, Dog, GroomingSlot, Service } from "@/lib/types";

/** How far ahead customers can book. */
const BOOKING_WINDOW_DAYS = 21;

type Step = "dog" | "service" | "date" | "slot" | "review";

export default function BookPage() {
  const router = useRouter();
  const customerId = DEMO_CUSTOMER_ID;

  const { data: dogs } = useApi(() => listDogs(customerId), [customerId]);
  const { data: services } = useApi(() => listServices(), []);
  const { data: addOns } = useApi(() => listAddOns(), []);
  const { data: summary } = useApi(() => getCustomerSummary(customerId), [customerId]);
  const { data: credits } = useApi(() => getCreditSummary(customerId), [customerId]);

  const [step, setStep] = useState<Step>("dog");
  const [dog, setDog] = useState<Dog>();
  const [service, setService] = useState<Service>();
  const [selectedAddOns, setSelectedAddOns] = useState<AddOn[]>([]);
  const [date, setDate] = useState<string>();
  const [slot, setSlot] = useState<GroomingSlot>();
  const [submitting, setSubmitting] = useState(false);

  if (!dogs || !services || !addOns || !summary || !credits) {
    return <WizardSkeleton />;
  }

  if (dogs.length === 0) {
    return (
      <EmptyState
        title="No dogs on your account yet"
        description="Add a dog before booking a visit."
        action={<Button onClick={() => router.push("/dogs")}>Go to my dogs</Button>}
      />
    );
  }

  const isGrooming = service?.category === "GROOMING";
  const compliance = dog && date ? checkDogCompliance(dog, date) : undefined;

  const steps: Step[] = isGrooming
    ? ["dog", "service", "date", "slot", "review"]
    : ["dog", "service", "date", "review"];
  const stepIndex = steps.indexOf(step);

  function goBack() {
    const prev = steps[stepIndex - 1];
    if (prev) setStep(prev);
  }

  function selectDog(next: Dog) {
    setDog(next);
    // Duration and price depend on the dog, so anything downstream is now stale.
    setService(undefined);
    setSelectedAddOns([]);
    setDate(undefined);
    setSlot(undefined);
    setStep("service");
  }

  function selectService(next: Service) {
    setService(next);
    setSelectedAddOns([]);
    setDate(undefined);
    setSlot(undefined);
    setStep("date");
  }

  function selectDate(next: string) {
    setDate(next);
    setSlot(undefined);
    setStep(isGrooming ? "slot" : "review");
  }

  async function confirm() {
    if (!dog || !service || !date) return;

    const breakdown = calculateBookingTotal({
      service,
      dog,
      addOns: selectedAddOns,
      plan: summary!.plan,
    });
    const payment = resolvePaymentSource({
      entries: credits!.entries,
      creditCost: service.creditCost,
      price: breakdown.subtotal,
      plan: summary!.plan,
      hasCardOnFile: summary!.hasCardOnFile,
      asOf: date,
    });

    const startsAt = slot
      ? slot.startsAt
      : toISO(atTime(date, service.id === "svc-daycare-half" ? "08:00" : "07:30"));
    const endsAt = slot
      ? slot.endsAt
      : toISO(atTime(date, service.id === "svc-daycare-half" ? "13:00" : "17:30"));

    setSubmitting(true);
    try {
      await createBooking({
        customerId,
        dogId: dog.id,
        serviceId: service.id,
        resourceId: slot?.groomerId,
        startsAt,
        endsAt,
        priceSnapshot: breakdown.subtotal,
        paymentSource: payment.source,
        addOnIds: selectedAddOns.map((a) => a.id),
      });

      toast.success(`${dog.name} is booked in`, {
        description: `${service.name} · ${formatRelativeDay(date)}${slot ? ` at ${formatTime(slot.startsAt)}` : ""}`,
      });
      router.push("/bookings");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Book a visit"
        description="Pick a dog, a service and a day. We'll check availability as you go."
      />

      <StepIndicator steps={steps} current={stepIndex} />

      {step !== "dog" && (
        <Button variant="ghost" size="sm" onClick={goBack} className="-ml-2">
          <ArrowLeft className="size-4" aria-hidden />
          Back
        </Button>
      )}

      {step === "dog" && <DogStep dogs={dogs} onSelect={selectDog} />}

      {step === "service" && dog && (
        <ServiceStep
          dog={dog}
          services={services}
          addOns={addOns}
          selectedAddOns={selectedAddOns}
          onToggleAddOn={(addOn) =>
            setSelectedAddOns((prev) =>
              prev.some((a) => a.id === addOn.id)
                ? prev.filter((a) => a.id !== addOn.id)
                : [...prev, addOn],
            )
          }
          onSelect={selectService}
        />
      )}

      {step === "date" && dog && service && (
        <DateStep
          dog={dog}
          service={service}
          addOns={selectedAddOns}
          onSelect={selectDate}
        />
      )}

      {step === "slot" && dog && service && date && (
        <SlotStep
          dog={dog}
          service={service}
          date={date}
          addOns={selectedAddOns}
          onSelect={(picked) => {
            setSlot(picked);
            setStep("review");
          }}
        />
      )}

      {step === "review" && dog && service && date && (
        <ReviewStep
          dog={dog}
          service={service}
          date={date}
          slot={slot}
          addOns={selectedAddOns}
          plan={summary.plan}
          hasCardOnFile={summary.hasCardOnFile}
          ledgerEntries={credits.entries}
          compliance={compliance}
          submitting={submitting}
          onConfirm={confirm}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Steps
// ---------------------------------------------------------------------------

const STEP_LABELS: Record<Step, string> = {
  dog: "Dog",
  service: "Service",
  date: "Date",
  slot: "Time",
  review: "Confirm",
};

function StepIndicator({ steps, current }: { steps: Step[]; current: number }) {
  return (
    <ol className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
      {steps.map((step, index) => (
        <li key={step} className="flex items-center gap-2">
          <span
            className={cn(
              "flex items-center gap-1.5",
              index === current
                ? "font-medium text-foreground"
                : index < current
                  ? "text-muted-foreground"
                  : "text-muted-foreground/60",
            )}
          >
            <span
              className={cn(
                "flex size-5 items-center justify-center rounded-full text-xs tabular-nums",
                index < current
                  ? "bg-primary/15 text-primary"
                  : index === current
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted",
              )}
            >
              {index < current ? <Check className="size-3" aria-hidden /> : index + 1}
            </span>
            {STEP_LABELS[step]}
          </span>
          {index < steps.length - 1 && (
            <span className="text-muted-foreground/40" aria-hidden>
              /
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}

function DogStep({ dogs, onSelect }: { dogs: Dog[]; onSelect: (dog: Dog) => void }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {dogs.map((dog) => (
        <button key={dog.id} type="button" onClick={() => onSelect(dog)} className="text-left">
          <Card className="h-full transition-colors hover:border-primary/50 hover:bg-accent/40">
            <CardContent className="flex items-center gap-3">
              <DogAvatar dog={dog} size="lg" />
              <div className="min-w-0">
                <p className="font-medium">{dog.name}</p>
                <p className="truncate text-sm text-muted-foreground">{dog.breed}</p>
              </div>
            </CardContent>
          </Card>
        </button>
      ))}
    </div>
  );
}

function ServiceStep({
  dog,
  services,
  addOns,
  selectedAddOns,
  onToggleAddOn,
  onSelect,
}: {
  dog: Dog;
  services: Service[];
  addOns: AddOn[];
  selectedAddOns: AddOn[];
  onToggleAddOn: (addOn: AddOn) => void;
  onSelect: (service: Service) => void;
}) {
  const [expanded, setExpanded] = useState<string>();

  const daycare = services.filter((s) => s.category === "DAYCARE");
  const grooming = services.filter((s) => s.category === "GROOMING");

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <h2 className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
          <Sun className="size-4" aria-hidden /> Daycare
        </h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {daycare.map((service) => (
            <button
              key={service.id}
              type="button"
              onClick={() => onSelect(service)}
              className="text-left"
            >
              <Card className="h-full transition-colors hover:border-primary/50 hover:bg-accent/40">
                <CardContent className="space-y-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="font-medium">{service.name}</p>
                    <span className="tabular-nums">
                      {formatMoney(service.priceBySize[dog.sizeGroup])}
                    </span>
                  </div>
                  <p className="text-sm text-muted-foreground">{service.description}</p>
                  {service.creditCost && (
                    <ToneBadge tone="info">
                      {service.creditCost === 1 ? "1 credit" : `${service.creditCost} credit`}
                    </ToneBadge>
                  )}
                </CardContent>
              </Card>
            </button>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
          <Scissors className="size-4" aria-hidden /> Grooming
        </h2>
        <p className="text-xs text-muted-foreground">
          Prices and appointment length are set by {dog.name}&apos;s size.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          {grooming.map((service) => {
            const isOpen = expanded === service.id;
            return (
              <Card key={service.id} className="h-full">
                <CardContent className="space-y-3">
                  <div className="space-y-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="font-medium">{service.name}</p>
                      <span className="tabular-nums">
                        {formatMoney(service.priceBySize[dog.sizeGroup])}
                      </span>
                    </div>
                    <p className="text-sm text-muted-foreground">{service.description}</p>
                    <p className="flex items-center gap-1 text-xs text-muted-foreground">
                      <Clock className="size-3" aria-hidden />
                      about {formatDuration(resolveServiceDuration(service, dog))}
                    </p>
                  </div>

                  {isOpen && (
                    <div className="space-y-2 rounded-lg bg-muted/50 p-3">
                      <p className="text-xs font-medium">Add-ons</p>
                      {addOns.map((addOn) => {
                        const checked = selectedAddOns.some((a) => a.id === addOn.id);
                        return (
                          <label
                            key={addOn.id}
                            className="flex cursor-pointer items-center gap-2 text-sm"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => onToggleAddOn(addOn)}
                              className="size-4 accent-primary"
                            />
                            <span className="flex-1">{addOn.name}</span>
                            <span className="tabular-nums text-muted-foreground">
                              +{formatMoney(addOn.price)}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  )}

                  <div className="flex gap-2">
                    <Button className="flex-1" onClick={() => onSelect(service)}>
                      Choose
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() => setExpanded(isOpen ? undefined : service.id)}
                    >
                      {isOpen ? "Hide" : "Add-ons"}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>
    </div>
  );
}

function DateStep({
  dog,
  service,
  addOns,
  onSelect,
}: {
  dog: Dog;
  service: Service;
  addOns: AddOn[];
  onSelect: (date: string) => void;
}) {
  const start = addDays(todayDateOnly(), 1);
  const isDaycare = service.category === "DAYCARE";
  const addOnIds = addOns.map((a) => a.id);

  const { data: daycareDays } = useApi(
    () =>
      isDaycare
        ? getDaycareAvailabilityRange(start, BOOKING_WINDOW_DAYS, dog.sizeGroup)
        : Promise.resolve(undefined),
    [isDaycare, start, dog.sizeGroup],
  );

  const { data: groomingDays } = useApi(
    () =>
      isDaycare
        ? Promise.resolve(undefined)
        : getGroomingDayAvailability(start, BOOKING_WINDOW_DAYS, {
            serviceId: service.id,
            dogId: dog.id,
            addOnIds,
          }),
    [isDaycare, start, service.id, dog.id, addOnIds.join(",")],
  );

  const days =
    daycareDays?.map((d) => ({
      date: d.date,
      available: !d.isClosed && d.remaining > 0,
      label: d.isClosed ? "Closed" : `${d.remaining} left`,
      isClosed: d.isClosed,
    })) ??
    groomingDays?.map((d) => ({
      date: d.date,
      available: !d.isClosed && d.slotCount > 0,
      label: d.isClosed ? "Closed" : d.slotCount > 0 ? `${d.slotCount} slots` : "Full",
      isClosed: d.isClosed,
    }));

  if (!days) return <Skeleton className="h-64" />;

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        {isDaycare
          ? "Spaces shown are for your dog's play group."
          : `Days with room for a ${formatDuration(resolveServiceDuration(service, dog, addOns))} appointment.`}
      </p>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        {days.map((day) => {
          const compliance = checkDogCompliance(dog, day.date);
          const blocked = !compliance.isCompliant;

          return (
            <button
              key={day.date}
              type="button"
              disabled={!day.available || blocked}
              onClick={() => onSelect(day.date)}
              className={cn(
                "rounded-xl border p-3 text-left transition-colors",
                day.available && !blocked
                  ? "hover:border-primary/50 hover:bg-accent/40"
                  : "cursor-not-allowed opacity-50",
              )}
            >
              <p className="text-sm font-medium">{formatDayShort(day.date)}</p>
              {/* Fixed height so the tiles stay aligned on days with no label. */}
              <p className="min-h-4 text-xs text-primary">
                {hasRelativeDayLabel(day.date) ? formatRelativeDay(day.date) : ""}
              </p>
              <p
                className={cn(
                  "mt-1.5 text-xs",
                  blocked
                    ? "text-destructive"
                    : day.available
                      ? "text-success"
                      : "text-muted-foreground",
                )}
              >
                {blocked ? "Vaccination expired" : day.label}
              </p>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function SlotStep({
  dog,
  service,
  date,
  addOns,
  onSelect,
}: {
  dog: Dog;
  service: Service;
  date: string;
  addOns: AddOn[];
  onSelect: (slot: GroomingSlot) => void;
}) {
  const addOnIds = addOns.map((a) => a.id);
  const { data: slots } = useApi(
    () =>
      getGroomingSlots({
        date,
        serviceId: service.id,
        dogId: dog.id,
        addOnIds,
        dedupe: true,
      }),
    [date, service.id, dog.id, addOnIds.join(",")],
  );

  if (!slots) return <Skeleton className="h-48" />;

  if (slots.length === 0) {
    return (
      <EmptyState
        icon={Clock}
        title="No times left that day"
        description="Every groomer is booked. Try another date."
      />
    );
  }

  const morning = slots.filter((s) => new Date(s.startsAt).getHours() < 12);
  const afternoon = slots.filter((s) => new Date(s.startsAt).getHours() >= 12);

  return (
    <div className="space-y-5">
      <p className="text-sm text-muted-foreground">
        {formatDayShort(date)} · {formatDuration(slots[0].durationMin)} appointment
      </p>

      {[
        { label: "Morning", items: morning },
        { label: "Afternoon", items: afternoon },
      ]
        .filter((group) => group.items.length > 0)
        .map((group) => (
          <div key={group.label} className="space-y-2">
            <h3 className="text-sm font-medium text-muted-foreground">{group.label}</h3>
            <div className="flex flex-wrap gap-2">
              {group.items.map((slot) => (
                <Button
                  key={slot.startsAt}
                  variant="outline"
                  onClick={() => onSelect(slot)}
                  className="tabular-nums"
                >
                  {formatTime(slot.startsAt)}
                </Button>
              ))}
            </div>
          </div>
        ))}
    </div>
  );
}

function ReviewStep({
  dog,
  service,
  date,
  slot,
  addOns,
  plan,
  hasCardOnFile,
  ledgerEntries,
  compliance,
  submitting,
  onConfirm,
}: {
  dog: Dog;
  service: Service;
  date: string;
  slot?: GroomingSlot;
  addOns: AddOn[];
  plan?: import("@/lib/types").Plan;
  hasCardOnFile: boolean;
  ledgerEntries: import("@/lib/types").CreditLedgerEntry[];
  compliance?: ReturnType<typeof checkDogCompliance>;
  submitting: boolean;
  onConfirm: () => void;
}) {
  const breakdown = calculateBookingTotal({ service, dog, addOns, plan });
  const payment = resolvePaymentSource({
    entries: ledgerEntries,
    creditCost: service.creditCost,
    price: breakdown.subtotal,
    plan,
    hasCardOnFile,
    asOf: date,
  });

  const usesCredits = payment.creditsUsed > 0;

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
      <Card>
        <CardContent className="space-y-4">
          <div className="flex items-center gap-3">
            <DogAvatar dog={dog} size="lg" />
            <div>
              <p className="font-semibold">{dog.name}</p>
              <p className="text-sm text-muted-foreground">{service.name}</p>
            </div>
          </div>

          <Separator />

          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-muted-foreground">Date</dt>
              <dd className="font-medium">{formatDayShort(date)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Time</dt>
              <dd className="font-medium">
                {slot
                  ? `${formatTime(slot.startsAt)} – ${formatTime(slot.endsAt)}`
                  : "Drop off from 6:30am"}
              </dd>
            </div>
            {slot && (
              <div>
                <dt className="text-muted-foreground">Groomer</dt>
                <dd className="font-medium">{slot.groomerName}</dd>
              </div>
            )}
            {addOns.length > 0 && (
              <div>
                <dt className="text-muted-foreground">Add-ons</dt>
                <dd className="font-medium">{addOns.map((a) => a.name).join(", ")}</dd>
              </div>
            )}
          </dl>

          {compliance && !compliance.isCompliant && (
            <div className="flex items-start gap-2 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
              <div>
                <p className="font-medium">Vaccinations expired for this date</p>
                <p className="text-xs">
                  {compliance.blocking.map((c) => c.type).join(", ")} — upload a current
                  record before this visit.
                </p>
              </div>
            </div>
          )}

          {compliance && compliance.isCompliant && compliance.warnings.length > 0 && (
            <div className="flex items-start gap-2 rounded-lg bg-warning/15 p-3 text-sm">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning-foreground dark:text-warning" aria-hidden />
              <p className="text-xs">
                {compliance.warnings.map((c) => c.type).join(", ")} expiring soon — worth
                booking a booster.
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="space-y-4">
          <div className="space-y-2 text-sm">
            {breakdown.lines.map((line, i) => (
              <div key={i} className="flex justify-between gap-2">
                <span className={cn(line.amount < 0 && "text-success")}>{line.label}</span>
                <span className="tabular-nums">{formatMoney(line.amount)}</span>
              </div>
            ))}
          </div>

          <Separator />

          <div
            className={cn(
              "flex items-start gap-2 rounded-lg p-3 text-sm",
              usesCredits ? "bg-success/12" : "bg-muted",
            )}
          >
            {usesCredits ? (
              <Ticket className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
            ) : (
              <CreditCard className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
            )}
            <div>
              <p className="font-medium">{payment.explanation}</p>
              {!usesCredits && (
                <p className="mt-0.5 tabular-nums text-muted-foreground">
                  {formatMoney(breakdown.total)} total
                </p>
              )}
            </div>
          </div>

          <Button
            className="w-full"
            size="lg"
            disabled={submitting || (compliance && !compliance.isCompliant)}
            onClick={onConfirm}
          >
            <CheckCircle2 className="size-4" aria-hidden />
            {submitting ? "Booking…" : "Confirm booking"}
          </Button>

          <p className="text-xs text-muted-foreground">
            Free cancellation up to 24 hours before. Inside that window the credit is
            forfeited.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

function WizardSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-9 w-48" />
      <Skeleton className="h-5 w-72" />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
      </div>
    </div>
  );
}
