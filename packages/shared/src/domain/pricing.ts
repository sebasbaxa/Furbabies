/**
 * Pricing and duration resolution.
 *
 * Both are functions of (service × dog size) — a doodle full groom is neither
 * the same price nor the same length as a beagle bath (`docs/PLAN.md` §2), and
 * a giant dog needs a bigger run.
 */

import type { AddOn, Cents, Dog, Plan, Service, SizeGroup } from "../types.js";
import { nightsBetween } from "../time.js";
import type { DateOnly } from "../types.js";

/** Default grooming duration if a service somehow has no size table. */
const FALLBACK_DURATION_MIN = 60;

export const SIZE_LABELS: Record<SizeGroup, string> = {
  SMALL: "Small",
  MEDIUM: "Medium",
  LARGE: "Large",
  GIANT: "Giant",
};

export const SIZE_WEIGHT_HINTS: Record<SizeGroup, string> = {
  SMALL: "under 20 lb",
  MEDIUM: "20–45 lb",
  LARGE: "45–85 lb",
  GIANT: "over 85 lb",
};

/** Ascending, so a dog can be matched against runs at least its own size. */
export const SIZE_ORDER: SizeGroup[] = ["SMALL", "MEDIUM", "LARGE", "GIANT"];

export function sizeRank(size: SizeGroup): number {
  return SIZE_ORDER.indexOf(size);
}

export function sizeGroupForWeight(weightLb: number): SizeGroup {
  if (weightLb < 20) return "SMALL";
  if (weightLb < 45) return "MEDIUM";
  if (weightLb < 85) return "LARGE";
  return "GIANT";
}

/**
 * For daycare and grooming this is the price of the visit. For boarding it is
 * the price of **one night** — see `Service.priceBySize`.
 */
export function resolveServicePrice(service: Service, dog: Dog): Cents {
  return service.priceBySize[dog.sizeGroup];
}

/** Grooming duration for this dog, including any add-ons. */
export function resolveServiceDuration(
  service: Service,
  dog: Dog,
  addOns: AddOn[] = [],
): number {
  const base = service.durationBySize?.[dog.sizeGroup] ?? FALLBACK_DURATION_MIN;
  return base + addOns.reduce((sum, a) => sum + a.durationMin, 0);
}

export interface PriceBreakdown {
  servicePrice: Cents;
  addOnTotal: Cents;
  subtotal: Cents;
  discount: Cents;
  tax: Cents;
  total: Cents;
  /** Boarding only. */
  nights?: number;
  lines: { label: string; amount: Cents }[];
}

/** Sales tax rate — a shop setting in the real system. */
export const TAX_RATE = 0.0825;

export function calculateBookingTotal(opts: {
  service: Service;
  dog: Dog;
  addOns?: AddOn[];
  plan?: Plan;
  /** Required for boarding: the stay being priced. */
  stay?: { checkIn: DateOnly; checkOut: DateOnly };
}): PriceBreakdown {
  const { service, dog, addOns = [], plan, stay } = opts;

  const unitPrice = resolveServicePrice(service, dog);
  const isBoarding = service.category === "BOARDING";
  const nights = isBoarding && stay ? nightsBetween(stay.checkIn, stay.checkOut) : undefined;

  const servicePrice = isBoarding ? unitPrice * (nights ?? 0) : unitPrice;
  const addOnTotal = addOns.reduce((sum, a) => sum + a.price, 0);
  const subtotal = servicePrice + addOnTotal;

  const discountPct = plan?.discountPct ?? 0;
  const discount = Math.round((subtotal * discountPct) / 100);

  const taxable = subtotal - discount;
  const tax = Math.round(taxable * TAX_RATE);
  const total = taxable + tax;

  const sizeLabel = SIZE_LABELS[dog.sizeGroup].toLowerCase();
  const lines: { label: string; amount: Cents }[] = [
    {
      label: isBoarding
        ? `${service.name} — ${nights} ${nights === 1 ? "night" : "nights"} (${sizeLabel})`
        : `${service.name} (${sizeLabel})`,
      amount: servicePrice,
    },
    ...addOns.map((a) => ({ label: a.name, amount: a.price })),
  ];
  if (discount > 0) {
    lines.push({ label: `${plan!.name} discount (${discountPct}%)`, amount: -discount });
  }
  lines.push({ label: "Tax", amount: tax });

  return { servicePrice, addOnTotal, subtotal, discount, tax, total, nights, lines };
}
