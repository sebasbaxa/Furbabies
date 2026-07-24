import { ShieldAlert, ShieldCheck, ShieldQuestion, ShieldX } from "lucide-react";
import { ToneBadge } from "./status-badge";
import {
  overallVaccinationStatus,
  vaccinationStatusLabel,
  type VaccinationStatus,
} from "@/lib/domain/vaccinations";
import type { DateOnly, Dog } from "@/lib/types";

const STATUS_STYLE: Record<
  VaccinationStatus,
  { tone: "success" | "warning" | "danger" | "muted"; Icon: typeof ShieldCheck }
> = {
  VALID: { tone: "success", Icon: ShieldCheck },
  EXPIRING_SOON: { tone: "warning", Icon: ShieldAlert },
  EXPIRED_ON_SERVICE_DATE: { tone: "danger", Icon: ShieldX },
  MISSING: { tone: "muted", Icon: ShieldQuestion },
};

/**
 * Always takes the date it is being asked about — a dog compliant today may be
 * lapsed for a booking three weeks out (`docs/PLAN.md` §8.3).
 */
export function VaccinationBadge({
  dog,
  serviceDate,
  showIcon = true,
}: {
  dog: Dog;
  serviceDate?: DateOnly;
  showIcon?: boolean;
}) {
  const status = overallVaccinationStatus(dog, serviceDate);
  const { tone, Icon } = STATUS_STYLE[status];

  return (
    <ToneBadge tone={tone}>
      {showIcon && <Icon aria-hidden />}
      {vaccinationStatusLabel(status)}
    </ToneBadge>
  );
}

export function VaccinationStatusBadge({ status }: { status: VaccinationStatus }) {
  const { tone, Icon } = STATUS_STYLE[status];
  return (
    <ToneBadge tone={tone}>
      <Icon aria-hidden />
      {vaccinationStatusLabel(status)}
    </ToneBadge>
  );
}
