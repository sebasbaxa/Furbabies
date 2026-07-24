import { cn } from "@/lib/utils";
import { PLAY_GROUP_LABELS, PLAY_GROUP_OF } from "@/lib/availability/daycare";
import type { DaycareAvailability } from "@/lib/types";

/**
 * How full a play group is. The colour shifts as it fills, so a glance at the
 * board tells you whether you can still take a walk-in.
 */
export function CapacityMeter({
  availability,
  className,
}: {
  availability: DaycareAvailability;
  className?: string;
}) {
  const { capacity, booked, remaining, isClosed } = availability;
  const pct = capacity === 0 ? 0 : Math.min(100, Math.round((booked / capacity) * 100));

  const tone =
    isClosed || capacity === 0
      ? "bg-muted-foreground/40"
      : pct >= 100
        ? "bg-destructive"
        : pct >= 80
          ? "bg-warning"
          : "bg-success";

  const label = PLAY_GROUP_LABELS[PLAY_GROUP_OF[availability.sizeGroup]];

  return (
    <div className={cn("space-y-1.5", className)}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-medium">{label}</span>
        <span className="text-sm tabular-nums text-muted-foreground">
          {isClosed ? (
            "Closed"
          ) : (
            <>
              <span className="font-medium text-foreground">{booked}</span> / {capacity}
            </>
          )}
        </span>
      </div>

      <div
        className="h-2 w-full overflow-hidden rounded-full bg-muted"
        role="meter"
        aria-valuenow={booked}
        aria-valuemin={0}
        aria-valuemax={capacity}
        aria-label={`${label} occupancy`}
      >
        <div
          className={cn("h-full rounded-full transition-all duration-500", tone)}
          style={{ width: `${pct}%` }}
        />
      </div>

      <p className="text-xs text-muted-foreground">
        {isClosed
          ? "No daycare this day"
          : remaining === 0
            ? "Full — waitlist only"
            : `${remaining} ${remaining === 1 ? "space" : "spaces"} left`}
      </p>
    </div>
  );
}
