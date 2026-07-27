/**
 * Development seed.
 *
 * Ports the web app's fixture generator onto real tables, with two rules kept
 * from it because they are what make the data usable:
 *
 *  1. Every date is generated *relative to today*, so the board always has dogs
 *     on it and the calendar always has appointments, whenever you run it.
 *  2. The PRNG is seeded, so re-seeding produces identical data and you can
 *     tell a real change from noise.
 *
 * Generation respects the availability rules in `@furbabies/shared` — grooming
 * is packed sequentially per groomer with buffers, daycare stops short of
 * capacity, and boarding assigns non-overlapping runs. It has to: the database
 * now enforces those rules with EXCLUDE constraints, so contradictory seed data
 * would simply fail to insert.
 */

import { PrismaClient, type Prisma } from "@prisma/client";
import {
  addDays,
  atTime,
  boardingInterval,
  BUFFER_MIN,
  nightsBetween,
  PLAY_GROUP_OF,
  resolveServiceDuration,
  toDateOnly,
  todayDateOnly,
  weekdayOf,
  type PlayGroup,
  type SizeGroup,
} from "@furbabies/shared";

import {
  CUSTOMER_SEEDS,
  DEMO_CUSTOMER_EMAIL,
  EMERGENCY_NAMES,
  FEEDING_OPTIONS,
  GROOM_NOTES,
  KENNEL_SEEDS,
  MEDICATION_OPTIONS,
  MOOD_NOTES,
  RELATIONSHIPS,
  SHIFT_SEEDS,
  STAFF_SEEDS,
  VET_PRACTICES,
} from "./seed-data.js";

const prisma = new PrismaClient();

const TODAY = todayDateOnly();
const HISTORY_DAYS = 21;
const FUTURE_DAYS = 35;

// ---------------------------------------------------------------------------
// Deterministic PRNG — mulberry32, same as the web fixtures
// ---------------------------------------------------------------------------

function createRandom(seed = 0x5eed_babe) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (min: number, max: number) => Math.floor(next() * (max - min + 1)) + min,
    pick: <T>(items: readonly T[]): T => items[Math.floor(next() * items.length)]!,
    sample<T>(items: readonly T[], count: number): T[] {
      const pool = [...items];
      const out: T[] = [];
      while (out.length < count && pool.length > 0) {
        out.push(pool.splice(Math.floor(next() * pool.length), 1)[0]!);
      }
      return out;
    },
    chance: (p: number) => next() < p,
  };
}

const rng = createRandom();

// ---------------------------------------------------------------------------
// Static configuration
// ---------------------------------------------------------------------------

const BUSINESS_HOURS = [
  { weekday: 0, openTime: "00:00", closeTime: "00:00", isClosed: true },
  { weekday: 1, openTime: "06:30", closeTime: "19:00", isClosed: false },
  { weekday: 2, openTime: "06:30", closeTime: "19:00", isClosed: false },
  { weekday: 3, openTime: "06:30", closeTime: "19:00", isClosed: false },
  { weekday: 4, openTime: "06:30", closeTime: "19:00", isClosed: false },
  { weekday: 5, openTime: "06:30", closeTime: "19:00", isClosed: false },
  { weekday: 6, openTime: "08:00", closeTime: "17:00", isClosed: false },
];

const WEEKDAY_CAPACITY: Record<SizeGroup, number> = {
  SMALL: 6,
  MEDIUM: 6,
  LARGE: 6,
  GIANT: 2,
};

const isOpen = (day: string) => !BUSINESS_HOURS[weekdayOf(day)]!.isClosed;

/** Bookings are made before they happen, and never in the future. */
const bookedOn = (day: string, daysAhead: number): Date => {
  const booked = addDays(day, -daysAhead);
  return atTime(booked > TODAY ? TODAY : booked, "12:00");
};

const SERVICES = [
  {
    key: "daycare-full",
    name: "Full Day",
    category: "DAYCARE" as const,
    description:
      "Drop off from 6:30am, pick up by 7pm. Supervised play, rest periods and lunch service.",
    priceBySize: { SMALL: 3800, MEDIUM: 4200, LARGE: 4500, GIANT: 4800 },
    requiresResource: false,
    creditCost: 1,
  },
  {
    key: "daycare-half",
    name: "Half Day",
    category: "DAYCARE" as const,
    description: "Up to five hours of play. Ideal for puppies and seniors who tire early.",
    priceBySize: { SMALL: 2400, MEDIUM: 2600, LARGE: 2800, GIANT: 3000 },
    requiresResource: false,
    creditCost: 0.5,
  },
  {
    key: "groom-bath",
    name: "Bath & Brush",
    category: "GROOMING" as const,
    description: "Wash, blow dry, brush out, ear clean and nail trim.",
    durationBySize: { SMALL: 45, MEDIUM: 60, LARGE: 75, GIANT: 90 },
    priceBySize: { SMALL: 4000, MEDIUM: 5000, LARGE: 6000, GIANT: 7500 },
    requiresResource: true,
    requiredSkill: "BATH" as const,
  },
  {
    key: "groom-full",
    name: "Full Groom",
    category: "GROOMING" as const,
    description: "Bath, full haircut to breed standard or owner preference, nails and ears.",
    durationBySize: { SMALL: 75, MEDIUM: 95, LARGE: 120, GIANT: 150 },
    priceBySize: { SMALL: 6500, MEDIUM: 8000, LARGE: 9500, GIANT: 11500 },
    requiresResource: true,
    requiredSkill: "FULL_GROOM" as const,
  },
  {
    key: "groom-doodle",
    name: "Doodle & Curly Coat",
    category: "GROOMING" as const,
    description: "Extended de-matting, full clip and finish for doodles and curly coats.",
    durationBySize: { SMALL: 105, MEDIUM: 130, LARGE: 160, GIANT: 190 },
    priceBySize: { SMALL: 9000, MEDIUM: 10500, LARGE: 12500, GIANT: 14500 },
    requiresResource: true,
    requiredSkill: "DOODLE_COAT" as const,
  },
  {
    key: "groom-puppy",
    name: "Puppy's First Groom",
    category: "GROOMING" as const,
    description:
      "Gentle introduction for dogs under six months. Short, calm and confidence-building.",
    durationBySize: { SMALL: 40, MEDIUM: 45, LARGE: 55, GIANT: 60 },
    priceBySize: { SMALL: 3500, MEDIUM: 4000, LARGE: 4500, GIANT: 5000 },
    requiresResource: true,
    requiredSkill: "PUPPY" as const,
  },
  {
    key: "board-standard",
    name: "Overnight Boarding",
    category: "BOARDING" as const,
    // priceBySize is PER NIGHT for boarding.
    description: "A run of their own, four yard breaks a day and evening cuddle time.",
    priceBySize: { SMALL: 5500, MEDIUM: 6000, LARGE: 6500, GIANT: 7500 },
    requiresResource: true,
  },
  {
    key: "board-suite",
    name: "Luxury Suite",
    category: "BOARDING" as const,
    description: "Extra-large suite with a raised bed, a camera and a bedtime story.",
    priceBySize: { SMALL: 8500, MEDIUM: 9000, LARGE: 9500, GIANT: 11000 },
    requiresResource: true,
  },
];

const ADD_ONS = [
  { key: "nails", name: "Nail trim & grind", price: 1800, durationMin: 10 },
  { key: "teeth", name: "Teeth brushing", price: 1500, durationMin: 10 },
  { key: "deshed", name: "De-shedding treatment", price: 2500, durationMin: 20 },
  { key: "facial", name: "Blueberry facial", price: 1200, durationMin: 5 },
];

const PLANS = [
  {
    key: "weekday",
    name: "Weekday Regular",
    description: "Eight daycare days a month for the dog who comes twice a week.",
    interval: "MONTHLY" as const,
    price: 34900,
    includedCredits: 8,
    rolloverPolicy: "CAPPED" as const,
    rolloverCap: 4,
    discountPct: 10,
    perks: ["10% off all grooming", "Priority booking window", "Free nail trim monthly"],
  },
  {
    key: "fulltime",
    name: "Full-Time",
    description: "Twenty days a month — for dogs who are here more than they're home.",
    interval: "MONTHLY" as const,
    price: 59900,
    includedCredits: 20,
    rolloverPolicy: "NONE" as const,
    discountPct: 15,
    perks: [
      "15% off all grooming and boarding",
      "Priority booking window",
      "Free monthly bath",
      "Late pickup grace to 7:30pm",
    ],
  },
  {
    key: "annual",
    name: "Annual Pack",
    description: "240 days paid up front. The best per-day rate we offer.",
    interval: "ANNUAL" as const,
    price: 349900,
    includedCredits: 240,
    rolloverPolicy: "UNLIMITED" as const,
    discountPct: 20,
    perks: [
      "20% off all grooming and boarding",
      "Credits never expire",
      "Priority booking window",
      "Two free full grooms a year",
    ],
  },
];

const CREDIT_PACKS = [
  { name: "5-Day Pack", creditCount: 5, price: 19500, expiresAfterDays: 180 },
  { name: "10-Day Pack", creditCount: 10, price: 37000, expiresAfterDays: 365 },
  { name: "20-Day Pack", creditCount: 20, price: 70000, expiresAfterDays: 365 },
];

/** Non-compliant records that make the vaccination gate demonstrable. */
const VACCINATION_OVERRIDES: Record<string, Partial<Record<string, string>>> = {
  Biscuit: { RABIES: addDays(TODAY, 9) },
  Tank: { BORDETELLA: addDays(TODAY, -5) },
  Mochi: { DHPP: addDays(TODAY, 21) },
};

// ---------------------------------------------------------------------------
// Seed
// ---------------------------------------------------------------------------

async function main() {
  console.log("Clearing existing data…");
  await reset();

  console.log("Seeding shop configuration…");
  await prisma.businessHours.createMany({ data: BUSINESS_HOURS });
  await prisma.capacityRule.createMany({
    data: ([1, 2, 3, 4, 5, 6] as const).flatMap((weekday) =>
      (["SMALL", "MEDIUM", "LARGE", "GIANT"] as SizeGroup[]).map((sizeGroup) => ({
        weekday,
        sizeGroup,
        maxDogs:
          weekday === 6
            ? Math.max(1, Math.floor(WEEKDAY_CAPACITY[sizeGroup] * 0.7))
            : WEEKDAY_CAPACITY[sizeGroup],
      })),
    ),
  });
  await prisma.blackout.create({
    data: { date: new Date(addDays(TODAY, 24)), reason: "Staff training day" },
  });
  await prisma.kennel.createMany({ data: KENNEL_SEEDS });

  const services = new Map<
    string,
    { id: string; creditCost: number | null; priceBySize: Record<SizeGroup, number> }
  >();
  for (const s of SERVICES) {
    const row = await prisma.service.create({
      data: {
        name: s.name,
        category: s.category,
        description: s.description,
        durationBySize: (s as { durationBySize?: unknown }).durationBySize as Prisma.InputJsonValue,
        priceBySize: s.priceBySize as Prisma.InputJsonValue,
        requiresResource: s.requiresResource,
        creditCost: s.creditCost ?? null,
        requiredSkill: (s as { requiredSkill?: never }).requiredSkill ?? null,
      },
    });
    services.set(s.key, {
      id: row.id,
      creditCost: s.creditCost ?? null,
      priceBySize: s.priceBySize as Record<SizeGroup, number>,
    });
  }

  const addOns = new Map<string, { id: string; price: number; durationMin: number }>();
  for (const a of ADD_ONS) {
    const row = await prisma.addOn.create({
      data: { name: a.name, price: a.price, durationMin: a.durationMin },
    });
    addOns.set(a.key, { id: row.id, price: a.price, durationMin: a.durationMin });
  }

  const plans = new Map<string, { id: string; discountPct: number; includedCredits: number; interval: "MONTHLY" | "ANNUAL" }>();
  for (const p of PLANS) {
    const row = await prisma.plan.create({
      data: {
        name: p.name,
        description: p.description,
        interval: p.interval,
        price: p.price,
        includedCredits: p.includedCredits,
        rolloverPolicy: p.rolloverPolicy,
        rolloverCap: p.rolloverCap ?? null,
        discountPct: p.discountPct,
        perks: p.perks,
      },
    });
    plans.set(p.key, {
      id: row.id,
      discountPct: p.discountPct,
      includedCredits: p.includedCredits,
      interval: p.interval,
    });
  }

  const packs = await Promise.all(
    CREDIT_PACKS.map((p) => prisma.creditPack.create({ data: p })),
  );

  console.log("Seeding staff…");
  const staff = new Map<string, { id: string; skills: string[]; isGroomer: boolean }>();
  for (const s of STAFF_SEEDS) {
    const user = await prisma.user.create({
      data: {
        email: `${s.key}@furbabies.example`,
        name: s.name,
        role: s.title === "Owner" ? "OWNER" : "STAFF",
      },
    });
    const profile = await prisma.staffProfile.create({
      data: {
        userId: user.id,
        name: s.name,
        title: s.title,
        isGroomer: s.isGroomer,
        skills: s.skills,
        colorIndex: s.colorIndex,
      },
    });
    staff.set(s.key, { id: profile.id, skills: s.skills, isGroomer: s.isGroomer });

    for (const [weekday, startTime, endTime] of SHIFT_SEEDS[s.key] ?? []) {
      await prisma.shift.create({
        data: { staffId: profile.id, weekday, startTime, endTime },
      });
    }
  }

  console.log("Seeding customers and dogs…");
  const dogs: {
    id: string;
    name: string;
    customerId: string;
    sizeGroup: SizeGroup;
    ageMonths: number;
    breed: string;
  }[] = [];
  const customers: { id: string; email: string; hasCard: boolean }[] = [];

  for (const seed of CUSTOMER_SEEDS) {
    const user = await prisma.user.create({
      data: { email: seed.email, name: seed.name, role: "CUSTOMER" },
    });
    const joined = atTime(addDays(TODAY, -rng.int(40, 700)), "10:00");
    const customer = await prisma.customerProfile.create({
      data: {
        userId: user.id,
        name: seed.name,
        email: seed.email,
        phone: seed.phone,
        address: `${rng.int(100, 9800)} NE ${rng.pick(["Alberta", "Fremont", "Killingsworth", "Prescott", "Skidmore"])} St, Portland, OR`,
        stripeCustomerId: `cus_mock_${user.id.slice(-8)}`,
        waiverSignedAt: joined,
        joinedAt: joined,
      },
    });
    customers.push({ id: customer.id, email: seed.email, hasCard: true });

    const [vetName, vetPhone] = rng.pick(VET_PRACTICES);

    for (const d of seed.dogs) {
      const overrides = VACCINATION_OVERRIDES[d.name] ?? {};
      const dog = await prisma.dog.create({
        data: {
          customerId: customer.id,
          name: d.name,
          breed: d.breed,
          sizeGroup: d.sizeGroup,
          weightLb: d.weightLb,
          dateOfBirth: new Date(addDays(TODAY, -d.ageMonths * 30)),
          sex: d.sex,
          isFixed: rng.chance(0.85),
          temperamentNotes: d.temperament,
          feedingInstructions: rng.pick(FEEDING_OPTIONS),
          medications: rng.pick(MEDICATION_OPTIONS),
          vetName,
          vetPhone,
          emergencyName: rng.pick(EMERGENCY_NAMES),
          emergencyPhone: `(503) 555-0${rng.int(300, 399)}`,
          emergencyRelationship: rng.pick(RELATIONSHIPS),
          vaccinations: {
            create: (["RABIES", "DHPP", "BORDETELLA", "CANINE_FLU"] as const)
              .filter((t) => t !== "CANINE_FLU" || rng.chance(0.45))
              .map((type) => ({
                type,
                expiresOn: new Date(overrides[type] ?? addDays(TODAY, rng.int(60, 400))),
                documentUrl: `/mock/vaccinations/${d.name.toLowerCase()}-${type.toLowerCase()}.pdf`,
                verifiedBy: rng.pick(STAFF_SEEDS).name,
                verifiedAt: atTime(addDays(TODAY, -rng.int(10, 300)), "09:00"),
              })),
          },
        },
      });
      dogs.push({
        id: dog.id,
        name: d.name,
        customerId: customer.id,
        sizeGroup: d.sizeGroup,
        ageMonths: d.ageMonths,
        breed: d.breed,
      });
    }
  }

  console.log("Seeding memberships…");
  const memberships = new Map<
    string,
    { planKey?: string; periodStart: string; periodEnd: string; packIndex?: number }
  >();

  for (const c of customers) {
    // The demo customer is pinned rather than rolled: the portal logs in as her,
    // so she needs credits from both a plan and a pack to show payment ordering.
    const isDemo = c.email === DEMO_CUSTOMER_EMAIL;
    const planKey = isDemo ? "fulltime" : rng.chance(0.66) ? rng.pick(PLANS).key : undefined;
    const periodStart = isDemo ? addDays(TODAY, -6) : addDays(TODAY, -rng.int(2, 27));
    const plan = planKey ? plans.get(planKey)! : undefined;
    const periodEnd =
      plan?.interval === "ANNUAL" ? addDays(periodStart, 365) : addDays(periodStart, 30);
    const packIndex = isDemo ? 1 : rng.chance(0.4) ? rng.int(0, packs.length - 1) : undefined;

    memberships.set(c.id, { planKey, periodStart, periodEnd, packIndex });

    if (planKey && plan) {
      await prisma.subscription.create({
        data: {
          customerId: c.id,
          planId: plan.id,
          stripeSubscriptionId: `sub_mock_${c.id.slice(-8)}`,
          status: isDemo ? "ACTIVE" : rng.chance(0.92) ? "ACTIVE" : "PAST_DUE",
          currentPeriodStart: atTime(periodStart, "00:05"),
          currentPeriodEnd: atTime(periodEnd, "00:05"),
        },
      });

      const priorStart =
        plan.interval === "ANNUAL" ? addDays(periodStart, -365) : addDays(periodStart, -30);

      await prisma.creditLedgerEntry.createMany({
        data: [
          {
            customerId: c.id,
            delta: plan.includedCredits,
            reason: "PLAN_RENEWAL",
            sourceType: "SUBSCRIPTION",
            expiresOn: new Date(periodStart),
            note: "Previous period",
            createdAt: atTime(priorStart, "00:05"),
          },
          {
            customerId: c.id,
            delta: plan.includedCredits,
            reason: "PLAN_RENEWAL",
            sourceType: "SUBSCRIPTION",
            expiresOn: new Date(periodEnd),
            note: "Renewal",
            createdAt: atTime(periodStart, "00:05"),
          },
        ],
      });
    }

    if (packIndex !== undefined) {
      const pack = packs[packIndex]!;
      const purchasedOn = isDemo ? addDays(TODAY, -20) : addDays(TODAY, -rng.int(5, 90));
      await prisma.creditLedgerEntry.create({
        data: {
          customerId: c.id,
          delta: pack.creditCount,
          reason: "PACK_PURCHASE",
          sourceType: "PACK",
          sourceId: pack.id,
          expiresOn: new Date(addDays(purchasedOn, pack.expiresAfterDays)),
          note: pack.name,
          createdAt: atTime(purchasedOn, "11:20"),
        },
      });
    }
  }

  console.log("Seeding bookings…");
  await seedBookings({ dogs, services, addOns, staff, memberships, plans });

  const counts = await tally();
  console.log("\nSeeded:", counts);
}

// ---------------------------------------------------------------------------
// Bookings
// ---------------------------------------------------------------------------

type SeedCtx = {
  dogs: { id: string; name: string; customerId: string; sizeGroup: SizeGroup; ageMonths: number; breed: string }[];
  services: Map<
    string,
    { id: string; creditCost: number | null; priceBySize: Record<SizeGroup, number> }
  >;
  addOns: Map<string, { id: string; price: number; durationMin: number }>;
  staff: Map<string, { id: string; skills: string[]; isGroomer: boolean }>;
  memberships: Map<string, { planKey?: string; periodStart: string; periodEnd: string; packIndex?: number }>;
  plans: Map<string, { id: string; discountPct: number; includedCredits: number; interval: string }>;
};

function statusForDay(day: string): "COMPLETED" | "NO_SHOW" | "CANCELLED" | "CONFIRMED" | "CHECKED_IN" | "CHECKED_OUT" {
  if (day < TODAY) {
    if (rng.chance(0.05)) return "NO_SHOW";
    if (rng.chance(0.05)) return "CANCELLED";
    return "COMPLETED";
  }
  if (day > TODAY) return rng.chance(0.04) ? "CANCELLED" : "CONFIRMED";

  const roll = rng.next();
  if (roll < 0.42) return "CHECKED_IN";
  if (roll < 0.62) return "CHECKED_OUT";
  if (roll < 0.95) return "CONFIRMED";
  return "NO_SHOW";
}

async function seedBookings(ctx: SeedCtx) {
  const { dogs, services, addOns, staff, memberships, plans } = ctx;

  const weights = new Map(dogs.map((d) => [d.id, rng.pick([0.8, 0.7, 0.6, 0.5, 0.4])]));
  const days = Array.from(
    { length: HISTORY_DAYS + FUTURE_DAYS + 1 },
    (_, i) => addDays(TODAY, i - HISTORY_DAYS),
  );

  const kennels = await prisma.kennel.findMany({ orderBy: { name: "asc" } });
  const groomers = STAFF_SEEDS.filter((s) => s.isGroomer);

  // Track occupancy locally so generated stays never overlap. Two separate
  // ledgers are needed: a run can't hold two dogs at once, and a dog can't be
  // in two runs at once. The `no_kennel_overlap` and `no_dog_overlap`
  // constraints reject either mistake, so the seed has to respect both.
  const kennelBusy = new Map<string, { start: number; end: number }[]>();
  const dogBusy = new Map<string, { start: number; end: number }[]>();

  const clashes = (
    ledger: Map<string, { start: number; end: number }[]>,
    key: string,
    start: number,
    end: number,
  ) => (ledger.get(key) ?? []).some((b) => start < b.end && b.start < end);

  const occupy = (
    ledger: Map<string, { start: number; end: number }[]>,
    key: string,
    start: number,
    end: number,
  ) => ledger.set(key, [...(ledger.get(key) ?? []), { start, end }]);

  // --- Boarding first: stays span days and claim runs ----------------------
  for (let i = 0; i < 26; i++) {
    const dog = rng.pick(dogs);
    const checkIn = addDays(TODAY, rng.int(-HISTORY_DAYS + 2, FUTURE_DAYS - 6));
    const nights = rng.int(2, 6);
    const checkOut = addDays(checkIn, nights);
    if (!isOpen(checkIn)) continue;

    const svc = services.get(rng.chance(0.75) ? "board-standard" : "board-suite")!;
    const { startsAt, endsAt } = boardingInterval(checkIn, checkOut);

    const start = startsAt.getTime();
    const end = endsAt.getTime();

    // The dog itself must be free for the whole stay.
    if (clashes(dogBusy, dog.id, start, end)) continue;

    const fit = kennels.filter((k) => sizeRankOf(k.sizeClass) >= sizeRankOf(dog.sizeGroup));
    const free = fit.find((k) => !clashes(kennelBusy, k.id, start, end));
    if (!free) continue;

    const price = priceFor(svc, dog.sizeGroup) * nightsBetween(checkIn, checkOut);
    const membership = memberships.get(dog.customerId);
    const discount = membership?.planKey ? plans.get(membership.planKey)!.discountPct : 0;

    await prisma.booking.create({
      data: {
        type: "BOARDING",
        customerId: dog.customerId,
        dogId: dog.id,
        serviceId: svc.id,
        kennelId: free.id,
        startsAt,
        endsAt,
        serviceDate: new Date(checkIn),
        status: statusForDay(checkIn),
        priceSnapshot: Math.round(price * (1 - discount / 100)),
        paymentSource: "CARD",
        source: rng.chance(0.6) ? "CUSTOMER_PORTAL" : "PHONE",
        createdAt: bookedOn(checkIn, rng.int(5, 30)),
      },
    });

    occupy(kennelBusy, free.id, start, end);
    occupy(dogBusy, dog.id, start, end);
  }

  // --- Daycare and grooming, day by day ------------------------------------
  for (const day of days) {
    if (!isOpen(day)) continue;
    if (day === addDays(TODAY, 24)) continue; // blackout

    const weekday = weekdayOf(day);
    const remaining: Record<PlayGroup, number> = {
      SMALL_DOGS: Math.floor((WEEKDAY_CAPACITY.SMALL + WEEKDAY_CAPACITY.MEDIUM) * 0.7),
      BIG_DOGS: Math.floor((WEEKDAY_CAPACITY.LARGE + WEEKDAY_CAPACITY.GIANT) * 0.7),
    };

    // Dogs already boarding that day are on site but not in the daycare yard.
    const boarding = new Set(
      (
        await prisma.booking.findMany({
          where: {
            type: "BOARDING",
            startsAt: { lte: new Date(`${day}T23:59:59Z`) },
            endsAt: { gte: new Date(`${day}T00:00:00Z`) },
          },
          select: { dogId: true },
        })
      ).map((b) => b.dogId),
    );

    for (const dog of ctx.dogs) {
      if (boarding.has(dog.id)) continue;
      if (!rng.chance(weights.get(dog.id)!)) continue;

      const group = PLAY_GROUP_OF[dog.sizeGroup];
      if (remaining[group] <= 0) continue;
      remaining[group] -= 1;

      const isHalf = rng.chance(0.18);
      const svcKey = isHalf ? "daycare-half" : "daycare-full";
      const svc = services.get(svcKey)!;
      const membership = memberships.get(dog.customerId);

      const paymentSource =
        membership?.planKey && rng.chance(0.85)
          ? "SUBSCRIPTION_CREDIT"
          : membership?.packIndex !== undefined && rng.chance(0.8)
            ? "PACK_CREDIT"
            : "CARD";

      const dropOff = atTime(day, rng.pick(["06:45", "07:15", "07:30", "08:00", "08:30"]));
      const pickUp = isHalf
        ? new Date(dropOff.getTime() + 300 * 60_000)
        : atTime(day, rng.pick(["15:30", "16:30", "17:15", "17:45"]));
      const status = statusForDay(day);

      const booking = await prisma.booking.create({
        data: {
          type: "DAYCARE",
          customerId: dog.customerId,
          dogId: dog.id,
          serviceId: svc.id,
          startsAt: dropOff,
          endsAt: pickUp,
          serviceDate: new Date(day),
          status,
          priceSnapshot: priceFor(svc, dog.sizeGroup),
          paymentSource,
          source: rng.chance(0.7) ? "CUSTOMER_PORTAL" : rng.pick(["ADMIN", "PHONE", "WALK_IN"] as const),
          createdAt: bookedOn(day, rng.int(1, 14)),
        },
      });

      if (paymentSource !== "CARD" && status !== "CANCELLED") {
        await prisma.creditLedgerEntry.create({
          data: {
            customerId: dog.customerId,
            delta: -(svc.creditCost ?? 1),
            reason: "BOOKING_CONSUMED",
            sourceType: "BOOKING",
            bookingId: booking.id,
            note: `${isHalf ? "Half Day" : "Full Day"} — ${day}`,
            createdAt: bookedOn(day, rng.int(1, 14)),
          },
        });
      }

      await maybeAttendance(booking.id, status, dropOff, pickUp);
    }

    // --- Grooming: pack each groomer's shift, capped at half of it ---------
    for (const groomer of groomers) {
      const shift = (SHIFT_SEEDS[groomer.key] ?? []).find(([w]) => w === weekday);
      if (!shift) continue;

      const [, startTime, endTime] = shift;
      const shiftStart = atTime(day, startTime).getTime();
      const shiftEnd = atTime(day, endTime).getTime();
      const budget = Math.floor(((shiftEnd - shiftStart) / 60_000) * 0.5);

      let cursor = shiftStart + rng.pick([0, 15, 30]) * 60_000;
      let booked = 0;
      let guard = 0;

      while (cursor < shiftEnd && guard++ < 20 && booked < budget) {
        const dog = rng.pick(ctx.dogs);
        if (boarding.has(dog.id)) {
          cursor += 30 * 60_000;
          continue;
        }

        const allowed = SERVICES.filter(
          (s) =>
            s.category === "GROOMING" &&
            (!s.requiredSkill || groomer.skills.includes(s.requiredSkill)),
        );
        const isPuppy = dog.ageMonths < 7;
        const preferred = isPuppy
          ? allowed.find((s) => s.key === "groom-puppy")
          : /Doodle|Poodle/.test(dog.breed)
            ? allowed.find((s) => s.key === "groom-doodle")
            : undefined;
        const chosen = preferred && rng.chance(0.75) ? preferred : rng.pick(allowed);
        if (!chosen) break;

        const picked = rng.chance(0.3) ? rng.sample([...addOns.values()], rng.int(1, 2)) : [];
        const duration = resolveServiceDuration(
          {
            id: "x",
            name: chosen.name,
            category: "GROOMING",
            description: "",
            durationBySize: chosen.durationBySize,
            priceBySize: chosen.priceBySize,
            requiresResource: true,
            isActive: true,
          },
          { sizeGroup: dog.sizeGroup } as never,
          picked.map((a) => ({ id: "x", name: "x", price: a.price, durationMin: a.durationMin })),
        );

        if (cursor + duration * 60_000 > shiftEnd) break;
        if (booked + duration > budget) break;

        const start = new Date(cursor);
        const end = new Date(cursor + duration * 60_000);

        // Groomers are generated independently, so the same dog can be picked
        // by two of them for overlapping times. A dog can only be on one table.
        if (clashes(dogBusy, dog.id, start.getTime(), end.getTime())) {
          cursor += 15 * 60_000;
          continue;
        }

        const svc = services.get(chosen.key)!;
        const status = statusForDay(day);

        const booking = await prisma.booking.create({
          data: {
            type: "GROOMING",
            customerId: dog.customerId,
            dogId: dog.id,
            serviceId: svc.id,
            groomerId: staff.get(groomer.key)!.id,
            startsAt: start,
            endsAt: end,
            serviceDate: new Date(day),
            status,
            priceSnapshot:
              priceFor(svc, dog.sizeGroup) + picked.reduce((s, a) => s + a.price, 0),
            paymentSource: "CARD",
            notes: rng.chance(0.2) ? rng.pick(GROOM_NOTES) : null,
            source: rng.chance(0.55) ? "CUSTOMER_PORTAL" : "PHONE",
            createdAt: bookedOn(day, rng.int(3, 25)),
            addOns: picked.length
              ? { create: picked.map((a) => ({ addOnId: a.id, priceSnapshot: a.price })) }
              : undefined,
          },
        });

        await maybeAttendance(booking.id, status, start, end);
        occupy(dogBusy, dog.id, start.getTime(), end.getTime());

        cursor = end.getTime() + (BUFFER_MIN + rng.pick([0, 0, 15, 30])) * 60_000;
        booked += duration;
      }
    }
  }

  // Invoices for card-paid past bookings.
  const cardBookings = await prisma.booking.findMany({
    where: {
      paymentSource: "CARD",
      status: { notIn: ["CANCELLED"] },
      serviceDate: { lte: new Date(TODAY) },
    },
    include: { service: true },
    take: 180,
  });

  let n = 0;
  for (const b of cardBookings) {
    const tax = Math.round(b.priceSnapshot * 0.0825);
    const paid = rng.chance(0.93);
    const invoice = await prisma.invoice.create({
      data: {
        customerId: b.customerId,
        number: `FB-${1000 + ++n}`,
        status: paid ? "PAID" : "OPEN",
        subtotal: b.priceSnapshot,
        tax,
        total: b.priceSnapshot + tax,
        issuedAt: b.startsAt,
        paidAt: paid ? b.startsAt : null,
        lines: {
          create: [
            {
              description: `${b.service.name} — ${toDateOnly(b.startsAt)}`,
              amount: b.priceSnapshot,
              bookingId: b.id,
            },
          ],
        },
      },
    });

    if (paid) {
      await prisma.payment.create({
        data: {
          invoiceId: invoice.id,
          customerId: b.customerId,
          amount: b.priceSnapshot + tax,
          method: rng.chance(0.85) ? "CARD" : "TERMINAL",
          stripePaymentIntentId: `pi_mock_${invoice.id.slice(-10)}`,
          status: "SUCCEEDED",
          createdAt: b.startsAt,
          cardLast4: rng.pick(["4242", "1881", "9002", "7745", "3310"]),
        },
      });
    }
  }
}

async function maybeAttendance(
  bookingId: string,
  status: string,
  start: Date,
  end: Date,
) {
  if (!["CHECKED_IN", "CHECKED_OUT", "COMPLETED"].includes(status)) return;

  const now = new Date();
  const checkedInAt = status === "CHECKED_IN" && start > now ? now : start;

  await prisma.attendance.create({
    data: {
      bookingId,
      checkedInAt: new Date(checkedInAt.getTime() + rng.int(-10, 12) * 60_000),
      checkedInBy: rng.pick(STAFF_SEEDS).name,
      checkedOutAt:
        status === "CHECKED_IN" ? null : new Date(end.getTime() + rng.int(-15, 25) * 60_000),
      checkedOutBy: status === "CHECKED_IN" ? null : rng.pick(STAFF_SEEDS).name,
      area: rng.pick(["Small yard", "Big yard", "Quiet room", "Grooming station 1", "Grooming station 2"]),
      belongings: rng.chance(0.4)
        ? rng.pick(["Red harness + leash", "Blue collar, name tag", "Bag of food, towel", "Kong toy"])
        : null,
      moodNotes: rng.chance(0.35) ? rng.pick(MOOD_NOTES) : null,
      incidentFlag: rng.chance(0.03),
    },
  });
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const SIZE_ORDER: SizeGroup[] = ["SMALL", "MEDIUM", "LARGE", "GIANT"];
const sizeRankOf = (s: SizeGroup) => SIZE_ORDER.indexOf(s);

function priceFor(
  service: { priceBySize: Record<SizeGroup, number> },
  size: SizeGroup,
): number {
  return service.priceBySize[size];
}

/** Truncate everything, respecting FK order. */
async function reset() {
  await prisma.$executeRawUnsafe(`
    TRUNCATE TABLE
      "payments", "invoice_lines", "invoices", "credit_ledger_entries",
      "attendance", "booking_add_ons", "bookings", "waitlist_entries",
      "subscriptions", "plans", "credit_packs",
      "vaccinations", "dogs", "customer_profiles",
      "shifts", "staff_profiles", "users",
      "services", "add_ons", "kennels", "capacity_rules", "business_hours", "blackouts"
    RESTART IDENTITY CASCADE;
  `);
}

async function tally() {
  const [customers, dogs, bookings, kennels, ledger, invoices] = await Promise.all([
    prisma.customerProfile.count(),
    prisma.dog.count(),
    prisma.booking.count(),
    prisma.kennel.count(),
    prisma.creditLedgerEntry.count(),
    prisma.invoice.count(),
  ]);
  const byType = await prisma.booking.groupBy({ by: ["type"], _count: true });
  return {
    customers,
    dogs,
    kennels,
    bookings,
    byType: Object.fromEntries(byType.map((r) => [r.type, r._count])),
    ledger,
    invoices,
  };
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
