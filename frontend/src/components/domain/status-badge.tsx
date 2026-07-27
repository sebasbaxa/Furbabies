import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type {
  BookingStatus,
  BookingType,
  InvoiceStatus,
  SubscriptionStatus,
} from "@furbabies/shared";

/**
 * Tone maps onto the semantic colour tokens added in `globals.css`, so badges
 * stay legible in both light and dark themes without per-component overrides.
 */
type Tone = "neutral" | "success" | "warning" | "info" | "danger" | "muted";

const TONE_CLASSES: Record<Tone, string> = {
  neutral: "bg-secondary text-secondary-foreground",
  success: "bg-success/12 text-success dark:bg-success/20",
  warning: "bg-warning/15 text-warning-foreground dark:bg-warning/25 dark:text-warning",
  info: "bg-info/12 text-info dark:bg-info/20",
  danger: "bg-destructive/12 text-destructive dark:bg-destructive/20",
  muted: "bg-muted text-muted-foreground",
};

export function ToneBadge({
  tone,
  className,
  children,
}: {
  tone: Tone;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Badge variant="secondary" className={cn(TONE_CLASSES[tone], className)}>
      {children}
    </Badge>
  );
}

// ---------------------------------------------------------------------------
// Booking status
// ---------------------------------------------------------------------------

const BOOKING_STATUS: Record<BookingStatus, { label: string; tone: Tone }> = {
  REQUESTED: { label: "Requested", tone: "info" },
  CONFIRMED: { label: "Confirmed", tone: "info" },
  CHECKED_IN: { label: "On site", tone: "success" },
  CHECKED_OUT: { label: "Departed", tone: "muted" },
  COMPLETED: { label: "Completed", tone: "muted" },
  CANCELLED: { label: "Cancelled", tone: "muted" },
  NO_SHOW: { label: "No show", tone: "danger" },
  WAITLISTED: { label: "Waitlisted", tone: "warning" },
};

export function BookingStatusBadge({
  status,
  className,
}: {
  status: BookingStatus;
  className?: string;
}) {
  const { label, tone } = BOOKING_STATUS[status];
  return (
    <ToneBadge tone={tone} className={className}>
      {label}
    </ToneBadge>
  );
}

export const bookingStatusLabel = (status: BookingStatus) =>
  BOOKING_STATUS[status].label;

// ---------------------------------------------------------------------------
// Billing statuses
// ---------------------------------------------------------------------------

const INVOICE_STATUS: Record<InvoiceStatus, { label: string; tone: Tone }> = {
  DRAFT: { label: "Draft", tone: "muted" },
  OPEN: { label: "Unpaid", tone: "warning" },
  PAID: { label: "Paid", tone: "success" },
  VOID: { label: "Void", tone: "muted" },
  REFUNDED: { label: "Refunded", tone: "info" },
};

export function InvoiceStatusBadge({ status }: { status: InvoiceStatus }) {
  const { label, tone } = INVOICE_STATUS[status];
  return <ToneBadge tone={tone}>{label}</ToneBadge>;
}

const SUBSCRIPTION_STATUS: Record<SubscriptionStatus, { label: string; tone: Tone }> = {
  ACTIVE: { label: "Active", tone: "success" },
  PAST_DUE: { label: "Past due", tone: "danger" },
  CANCELED: { label: "Cancelled", tone: "muted" },
  PAUSED: { label: "Paused", tone: "warning" },
  TRIALING: { label: "Trialing", tone: "info" },
};

export function SubscriptionStatusBadge({ status }: { status: SubscriptionStatus }) {
  const { label, tone } = SUBSCRIPTION_STATUS[status];
  return <ToneBadge tone={tone}>{label}</ToneBadge>;
}

// ---------------------------------------------------------------------------
// Booking type
// ---------------------------------------------------------------------------

const BOOKING_TYPE: Record<BookingType, { label: string; tone: Tone }> = {
  DAYCARE: { label: "Daycare", tone: "info" },
  GROOMING: { label: "Grooming", tone: "neutral" },
  BOARDING: { label: "Boarding", tone: "warning" },
};

export function BookingTypeBadge({ type }: { type: BookingType }) {
  const { label, tone } = BOOKING_TYPE[type];
  return <ToneBadge tone={tone}>{label}</ToneBadge>;
}
