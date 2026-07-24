/**
 * Seeded fixture data.
 *
 * Two rules that make the demo usable (`docs/PLAN.md` scaffold plan §3):
 *
 *  1. Every date is generated *relative to today*, so `/admin/today` always has
 *     dogs on the board and the calendar always has appointments — no matter
 *     when you open it.
 *  2. The PRNG is seeded, so the data is identical across reloads. You can tell
 *     a real UI change from noise.
 *
 * Generation deliberately respects the availability rules in
 * `src/lib/availability/*` — grooming appointments are packed sequentially per
 * groomer with buffers, and daycare days stop at configured capacity. Otherwise
 * the seeded data would contradict the engine reading it back.
 */

import type {
  AddOn,
  Attendance,
  Blackout,
  Booking,
  BookingStatus,
  BusinessHours,
  CapacityRule,
  CreditLedgerEntry,
  CreditPack,
  CustomerProfile,
  Dog,
  Invoice,
  Payment,
  Plan,
  Service,
  Shift,
  SizeGroup,
  StaffProfile,
  Subscription,
  Vaccination,
  Weekday,
} from "@/lib/types";
import { createRandom, type Random } from "./seed";
import {
  addDays,
  atTime,
  addMinutes,
  toDateOnly,
  toISO,
  todayDateOnly,
  weekdayOf,
} from "@/lib/domain/time";
import { resolveServiceDuration, resolveServicePrice } from "@/lib/domain/pricing";
import { PLAY_GROUP_OF } from "@/lib/availability/daycare";
import { BUFFER_MIN } from "@/lib/availability/grooming";

const TODAY = todayDateOnly();

/** How far the generated data reaches in each direction. */
const HISTORY_DAYS = 21;
const FUTURE_DAYS = 35;

// ---------------------------------------------------------------------------
// Shop configuration
// ---------------------------------------------------------------------------

export const businessHours: BusinessHours[] = [
  { weekday: 0, openTime: "00:00", closeTime: "00:00", isClosed: true },
  { weekday: 1, openTime: "06:30", closeTime: "19:00", isClosed: false },
  { weekday: 2, openTime: "06:30", closeTime: "19:00", isClosed: false },
  { weekday: 3, openTime: "06:30", closeTime: "19:00", isClosed: false },
  { weekday: 4, openTime: "06:30", closeTime: "19:00", isClosed: false },
  { weekday: 5, openTime: "06:30", closeTime: "19:00", isClosed: false },
  { weekday: 6, openTime: "08:00", closeTime: "17:00", isClosed: false },
];

export function closingTimeFor(date: string): string {
  return businessHours[weekdayOf(date)].closeTime;
}

export function isOpenOn(date: string): boolean {
  return !businessHours[weekdayOf(date)].isClosed;
}

/**
 * Capacity is configured per size group but constrained per play group:
 * small+medium share the small yard, large+giant share the big yard.
 */
const WEEKDAY_CAPACITY: Record<SizeGroup, number> = {
  SMALL: 6,
  MEDIUM: 6,
  LARGE: 6,
  GIANT: 2,
};
const SATURDAY_CAPACITY: Record<SizeGroup, number> = {
  SMALL: 4,
  MEDIUM: 4,
  LARGE: 4,
  GIANT: 1,
};

export const capacityRules: CapacityRule[] = ([1, 2, 3, 4, 5, 6] as Weekday[])
  .flatMap((weekday) =>
    (["SMALL", "MEDIUM", "LARGE", "GIANT"] as SizeGroup[]).map((sizeGroup) => ({
      id: `cap-${weekday}-${sizeGroup}`,
      weekday,
      sizeGroup,
      maxDogs: weekday === 6 ? SATURDAY_CAPACITY[sizeGroup] : WEEKDAY_CAPACITY[sizeGroup],
    })),
  );

export const blackouts: Blackout[] = [
  { id: "bo-1", date: addDays(TODAY, 24), reason: "Staff training day" },
];

// ---------------------------------------------------------------------------
// Services & add-ons
// ---------------------------------------------------------------------------

export const services: Service[] = [
  {
    id: "svc-daycare-full",
    name: "Full Day",
    category: "DAYCARE",
    description: "Drop off from 6:30am, pick up by 7pm. Supervised play, rest periods and lunch service.",
    priceBySize: { SMALL: 3800, MEDIUM: 4200, LARGE: 4500, GIANT: 4800 },
    requiresResource: false,
    creditCost: 1,
    isActive: true,
  },
  {
    id: "svc-daycare-half",
    name: "Half Day",
    category: "DAYCARE",
    description: "Up to five hours of play. Ideal for puppies and seniors who tire early.",
    priceBySize: { SMALL: 2400, MEDIUM: 2600, LARGE: 2800, GIANT: 3000 },
    requiresResource: false,
    creditCost: 0.5,
    isActive: true,
  },
  {
    id: "svc-groom-bath",
    name: "Bath & Brush",
    category: "GROOMING",
    description: "Wash, blow dry, brush out, ear clean and nail trim.",
    durationBySize: { SMALL: 45, MEDIUM: 60, LARGE: 75, GIANT: 90 },
    priceBySize: { SMALL: 4000, MEDIUM: 5000, LARGE: 6000, GIANT: 7500 },
    requiresResource: true,
    requiredSkill: "BATH",
    isActive: true,
  },
  {
    id: "svc-groom-full",
    name: "Full Groom",
    category: "GROOMING",
    description: "Bath, full haircut to breed standard or owner preference, nails and ears.",
    durationBySize: { SMALL: 75, MEDIUM: 95, LARGE: 120, GIANT: 150 },
    priceBySize: { SMALL: 6500, MEDIUM: 8000, LARGE: 9500, GIANT: 11500 },
    requiresResource: true,
    requiredSkill: "FULL_GROOM",
    isActive: true,
  },
  {
    id: "svc-groom-doodle",
    name: "Doodle & Curly Coat",
    category: "GROOMING",
    description: "Extended de-matting, full clip and finish for doodles and curly coats.",
    durationBySize: { SMALL: 105, MEDIUM: 130, LARGE: 160, GIANT: 190 },
    priceBySize: { SMALL: 9000, MEDIUM: 10500, LARGE: 12500, GIANT: 14500 },
    requiresResource: true,
    requiredSkill: "DOODLE_COAT",
    isActive: true,
  },
  {
    id: "svc-groom-puppy",
    name: "Puppy's First Groom",
    category: "GROOMING",
    description: "Gentle introduction for dogs under six months. Short, calm and confidence-building.",
    durationBySize: { SMALL: 40, MEDIUM: 45, LARGE: 55, GIANT: 60 },
    priceBySize: { SMALL: 3500, MEDIUM: 4000, LARGE: 4500, GIANT: 5000 },
    requiresResource: true,
    requiredSkill: "PUPPY",
    isActive: true,
  },
];

export const addOns: AddOn[] = [
  { id: "add-nails", name: "Nail trim & grind", price: 1800, durationMin: 10 },
  { id: "add-teeth", name: "Teeth brushing", price: 1500, durationMin: 10 },
  { id: "add-deshed", name: "De-shedding treatment", price: 2500, durationMin: 20 },
  { id: "add-facial", name: "Blueberry facial", price: 1200, durationMin: 5 },
];

export const daycareServices = services.filter((s) => s.category === "DAYCARE");
export const groomingServices = services.filter((s) => s.category === "GROOMING");

// ---------------------------------------------------------------------------
// Staff & shifts
// ---------------------------------------------------------------------------

export const staff: StaffProfile[] = [
  {
    id: "stf-maya",
    userId: "usr-maya",
    name: "Maya Okonkwo",
    title: "Lead Groomer",
    isGroomer: true,
    skills: ["BATH", "FULL_GROOM", "HAND_STRIP", "DOODLE_COAT", "NAILS", "PUPPY"],
    colorIndex: 1,
    active: true,
  },
  {
    id: "stf-ruben",
    userId: "usr-ruben",
    name: "Ruben Alvarez",
    title: "Groomer",
    isGroomer: true,
    skills: ["BATH", "FULL_GROOM", "NAILS", "PUPPY"],
    colorIndex: 2,
    active: true,
  },
  {
    id: "stf-priya",
    userId: "usr-priya",
    name: "Priya Raman",
    title: "Groomer",
    isGroomer: true,
    skills: ["BATH", "FULL_GROOM", "DOODLE_COAT", "NAILS"],
    colorIndex: 3,
    active: true,
  },
  {
    id: "stf-theo",
    userId: "usr-theo",
    name: "Theo Nakamura",
    title: "Daycare Lead",
    isGroomer: false,
    skills: [],
    colorIndex: 4,
    active: true,
  },
  {
    id: "stf-dana",
    userId: "usr-dana",
    name: "Dana Whitfield",
    title: "Owner",
    isGroomer: false,
    skills: [],
    colorIndex: 5,
    active: true,
  },
];

export const groomers = staff.filter((s) => s.isGroomer);

function shiftsFor(
  staffId: string,
  weekdays: Weekday[],
  startTime: string,
  endTime: string,
): Shift[] {
  return weekdays.map((weekday) => ({
    id: `sh-${staffId}-${weekday}`,
    staffId,
    weekday,
    startTime,
    endTime,
  }));
}

export const shifts: Shift[] = [
  ...shiftsFor("stf-maya", [1, 2, 3, 4, 5], "08:00", "16:00"),
  ...shiftsFor("stf-maya", [6], "09:00", "15:00"),
  ...shiftsFor("stf-ruben", [2, 3, 4, 5, 6], "09:00", "17:00"),
  ...shiftsFor("stf-priya", [1, 3, 4, 5], "08:30", "16:30"),
];

// ---------------------------------------------------------------------------
// Plans & packs
// ---------------------------------------------------------------------------

export const plans: Plan[] = [
  {
    id: "plan-weekday",
    name: "Weekday Regular",
    description: "Eight daycare days a month for the dog who comes twice a week.",
    interval: "MONTHLY",
    price: 34900,
    includedCredits: 8,
    rolloverPolicy: "CAPPED",
    rolloverCap: 4,
    discountPct: 10,
    perks: ["10% off all grooming", "Priority booking window", "Free nail trim monthly"],
    isActive: true,
  },
  {
    id: "plan-fulltime",
    name: "Full-Time",
    description: "Twenty days a month — for dogs who are here more than they're home.",
    interval: "MONTHLY",
    price: 59900,
    includedCredits: 20,
    rolloverPolicy: "NONE",
    discountPct: 15,
    perks: [
      "15% off all grooming",
      "Priority booking window",
      "Free monthly bath",
      "Late pickup grace to 7:30pm",
    ],
    isActive: true,
  },
  {
    id: "plan-annual",
    name: "Annual Pack",
    description: "240 days paid up front. The best per-day rate we offer.",
    interval: "ANNUAL",
    price: 349900,
    includedCredits: 240,
    rolloverPolicy: "UNLIMITED",
    discountPct: 20,
    perks: [
      "20% off all grooming",
      "Credits never expire",
      "Priority booking window",
      "Two free full grooms a year",
    ],
    isActive: true,
  },
];

export const creditPacks: CreditPack[] = [
  { id: "pack-5", name: "5-Day Pack", creditCount: 5, price: 19500, expiresAfterDays: 180 },
  { id: "pack-10", name: "10-Day Pack", creditCount: 10, price: 37000, expiresAfterDays: 365 },
  { id: "pack-20", name: "20-Day Pack", creditCount: 20, price: 70000, expiresAfterDays: 365 },
];

// ---------------------------------------------------------------------------
// Customers & dogs
// ---------------------------------------------------------------------------

interface DogSeed {
  name: string;
  breed: string;
  sizeGroup: SizeGroup;
  weightLb: number;
  ageMonths: number;
  sex: "MALE" | "FEMALE";
  curly?: boolean;
  temperament?: string;
}

interface CustomerSeed {
  name: string;
  email: string;
  phone: string;
  dogs: DogSeed[];
}

const CUSTOMER_SEEDS: CustomerSeed[] = [
  {
    name: "Sarah Whitfield",
    email: "sarah.whitfield@example.com",
    phone: "(503) 555-0142",
    dogs: [
      {
        name: "Biscuit",
        breed: "Golden Retriever",
        sizeGroup: "LARGE",
        weightLb: 68,
        ageMonths: 41,
        sex: "MALE",
        temperament: "Everybody's friend. Will body-slam smaller dogs out of pure enthusiasm — redirect rather than scold.",
      },
    ],
  },
  {
    name: "Marcus Chen",
    email: "marcus.chen@example.com",
    phone: "(503) 555-0187",
    dogs: [
      {
        name: "Nori",
        breed: "Shiba Inu",
        sizeGroup: "MEDIUM",
        weightLb: 23,
        ageMonths: 55,
        sex: "FEMALE",
        temperament: "Aloof but tolerant. Screams during nail trims — it is theatre, not pain.",
      },
      {
        name: "Yuzu",
        breed: "Shiba Inu",
        sizeGroup: "MEDIUM",
        weightLb: 21,
        ageMonths: 30,
        sex: "MALE",
        temperament: "Escape artist. Double-check the gate latch behind him.",
      },
    ],
  },
  {
    name: "Elena Rodriguez",
    email: "elena.rodriguez@example.com",
    phone: "(503) 555-0119",
    dogs: [
      {
        name: "Pepper",
        breed: "Miniature Schnauzer",
        sizeGroup: "SMALL",
        weightLb: 16,
        ageMonths: 74,
        sex: "FEMALE",
        temperament: "Vocal at drop-off, settles within five minutes.",
      },
    ],
  },
  {
    name: "Jamal Carter",
    email: "jamal.carter@example.com",
    phone: "(503) 555-0163",
    dogs: [
      {
        name: "Tank",
        breed: "English Bulldog",
        sizeGroup: "MEDIUM",
        weightLb: 44,
        ageMonths: 62,
        sex: "MALE",
        temperament: "Overheats fast. Indoor play only above 78°F, and watch his breathing.",
      },
    ],
  },
  {
    name: "Aisha Bello",
    email: "aisha.bello@example.com",
    phone: "(503) 555-0198",
    dogs: [
      {
        name: "Zuri",
        breed: "Standard Poodle",
        sizeGroup: "LARGE",
        weightLb: 52,
        ageMonths: 38,
        sex: "FEMALE",
        curly: true,
        temperament: "Sharp and sensitive. Learns routines instantly and gets anxious when they change.",
      },
      {
        name: "Kofi",
        breed: "Standard Poodle",
        sizeGroup: "LARGE",
        weightLb: 58,
        ageMonths: 26,
        sex: "MALE",
        curly: true,
      },
    ],
  },
  {
    name: "Tom Bradley",
    email: "tom.bradley@example.com",
    phone: "(503) 555-0155",
    dogs: [
      {
        name: "Waffles",
        breed: "Labradoodle",
        sizeGroup: "LARGE",
        weightLb: 61,
        ageMonths: 19,
        sex: "MALE",
        curly: true,
        temperament: "Mats badly behind the ears if he skips a groom.",
      },
    ],
  },
  {
    name: "Grace Kim",
    email: "grace.kim@example.com",
    phone: "(503) 555-0171",
    dogs: [
      {
        name: "Mochi",
        breed: "Pomeranian",
        sizeGroup: "SMALL",
        weightLb: 8,
        ageMonths: 47,
        sex: "FEMALE",
        temperament: "Prefers the small yard. Do not let her convince you she can hang with the big dogs.",
      },
    ],
  },
  {
    name: "Diego Santos",
    email: "diego.santos@example.com",
    phone: "(503) 555-0134",
    dogs: [
      {
        name: "Luna",
        breed: "Border Collie",
        sizeGroup: "MEDIUM",
        weightLb: 38,
        ageMonths: 33,
        sex: "FEMALE",
        temperament: "Needs a job. Herds other dogs if left unstructured — puzzle feeder helps.",
      },
      {
        name: "Sol",
        breed: "Border Collie",
        sizeGroup: "MEDIUM",
        weightLb: 41,
        ageMonths: 33,
        sex: "MALE",
      },
    ],
  },
  {
    name: "Hannah Fitzgerald",
    email: "hannah.fitzgerald@example.com",
    phone: "(503) 555-0126",
    dogs: [
      {
        name: "Bear",
        breed: "Newfoundland",
        sizeGroup: "GIANT",
        weightLb: 138,
        ageMonths: 51,
        sex: "MALE",
        temperament: "Gentle giant. Drools prodigiously — towel by the door.",
      },
    ],
  },
  {
    name: "Omar Haddad",
    email: "omar.haddad@example.com",
    phone: "(503) 555-0148",
    dogs: [
      {
        name: "Dune",
        breed: "Saluki",
        sizeGroup: "LARGE",
        weightLb: 49,
        ageMonths: 29,
        sex: "MALE",
        temperament: "Bolts if a gate is open. Thin skin — clipper burn risk, go gently.",
      },
    ],
  },
  {
    name: "Beth Nakamura",
    email: "beth.nakamura@example.com",
    phone: "(503) 555-0192",
    dogs: [
      {
        name: "Poppy",
        breed: "Cavalier King Charles Spaniel",
        sizeGroup: "SMALL",
        weightLb: 15,
        ageMonths: 44,
        sex: "FEMALE",
      },
      {
        name: "Fig",
        breed: "Cavalier King Charles Spaniel",
        sizeGroup: "SMALL",
        weightLb: 17,
        ageMonths: 5,
        sex: "MALE",
        temperament: "Puppy — still learning bite inhibition. Short sessions.",
      },
    ],
  },
  {
    name: "Chris Donnelly",
    email: "chris.donnelly@example.com",
    phone: "(503) 555-0117",
    dogs: [
      {
        name: "Rocket",
        breed: "Jack Russell Terrier",
        sizeGroup: "SMALL",
        weightLb: 14,
        ageMonths: 66,
        sex: "MALE",
        temperament: "Relentless. Will play until he drops — enforce rest periods.",
      },
    ],
  },
  {
    name: "Nina Petrova",
    email: "nina.petrova@example.com",
    phone: "(503) 555-0179",
    dogs: [
      {
        name: "Sable",
        breed: "German Shepherd",
        sizeGroup: "LARGE",
        weightLb: 74,
        ageMonths: 57,
        sex: "FEMALE",
        temperament: "Reactive to men in hats at drop-off. Fine once inside.",
      },
    ],
  },
  {
    name: "Wes Okafor",
    email: "wes.okafor@example.com",
    phone: "(503) 555-0104",
    dogs: [
      {
        name: "Mango",
        breed: "Cocker Spaniel",
        sizeGroup: "MEDIUM",
        weightLb: 27,
        ageMonths: 36,
        sex: "FEMALE",
        temperament: "Chronic ear infections — keep ears dry, flag anything that smells off.",
      },
    ],
  },
];

const FEEDING_OPTIONS = [
  "One cup of kibble at noon, in the blue container.",
  "No lunch — feeds at home before drop-off.",
  "Half cup at noon, soaked in warm water for two minutes.",
  "Brings own food. Portion is pre-measured in the bag.",
  "Two small meals: 11am and 3pm. Slow-feeder bowl please.",
];

const MEDICATION_OPTIONS = [
  undefined,
  undefined,
  undefined,
  "Apoquel, half tablet with lunch.",
  "Ear drops after any bath — both ears, two drops.",
  "Joint supplement chew at noon.",
];

const VET_PRACTICES = [
  ["Alberta Street Veterinary", "(503) 555-0210"],
  ["Riverside Animal Hospital", "(503) 555-0288"],
  ["Cedar Hills Veterinary Clinic", "(503) 555-0233"],
  ["Northwest Pet Care", "(503) 555-0261"],
];

/**
 * A handful of deliberately non-compliant records so the vaccination gate is
 * demonstrable rather than theoretical.
 */
const VACCINATION_OVERRIDES: Record<string, Partial<Record<Vaccination["type"], string>>> = {
  // Rabies lapses inside the booking window — fine next week, blocked after.
  Biscuit: { RABIES: addDays(TODAY, 9) },
  // Already expired: blocks booking and warns at check-in.
  Tank: { BORDETELLA: addDays(TODAY, -5) },
  // Expiring soon — warns without blocking.
  Mochi: { DHPP: addDays(TODAY, 21) },
};

function buildCustomersAndDogs(rng: Random) {
  const customers: CustomerProfile[] = [];
  const dogs: Dog[] = [];

  CUSTOMER_SEEDS.forEach((seed, ci) => {
    const customerId = `cus-${ci + 1}`;
    const [vetName, vetPhone] = rng.pick(VET_PRACTICES);

    customers.push({
      id: customerId,
      userId: `usr-${customerId}`,
      name: seed.name,
      email: seed.email,
      phone: seed.phone,
      address: `${rng.int(100, 9800)} NE ${rng.pick(["Alberta", "Fremont", "Killingsworth", "Prescott", "Skidmore"])} St, Portland, OR`,
      stripeCustomerId: `cus_mock_${ci + 1}`,
      waiverSignedAt: toISO(new Date(atTime(addDays(TODAY, -rng.int(40, 700)), "10:00"))),
      joinedAt: toISO(new Date(atTime(addDays(TODAY, -rng.int(40, 700)), "10:00"))),
    });

    seed.dogs.forEach((dogSeed, di) => {
      const dogId = `dog-${ci + 1}-${di + 1}`;
      const overrides = VACCINATION_OVERRIDES[dogSeed.name] ?? {};

      const vaccinations: Vaccination[] = (
        ["RABIES", "DHPP", "BORDETELLA", "CANINE_FLU"] as const
      )
        // Canine flu is optional; most dogs skip it.
        .filter((type) => type !== "CANINE_FLU" || rng.chance(0.45))
        .map((type, vi) => ({
          id: `vac-${dogId}-${vi}`,
          dogId,
          type,
          expiresOn: overrides[type] ?? addDays(TODAY, rng.int(60, 400)),
          documentUrl: `/mock/vaccinations/${dogId}-${type.toLowerCase()}.pdf`,
          verifiedBy: rng.pick(staff).name,
          verifiedAt: toISO(new Date(atTime(addDays(TODAY, -rng.int(10, 300)), "09:00"))),
        }));

      dogs.push({
        id: dogId,
        customerId,
        name: dogSeed.name,
        breed: dogSeed.breed,
        sizeGroup: dogSeed.sizeGroup,
        weightLb: dogSeed.weightLb,
        dateOfBirth: addDays(TODAY, -dogSeed.ageMonths * 30),
        sex: dogSeed.sex,
        isFixed: rng.chance(0.85),
        temperamentNotes: dogSeed.temperament,
        feedingInstructions: rng.pick(FEEDING_OPTIONS),
        medications: rng.pick(MEDICATION_OPTIONS),
        vetName,
        vetPhone,
        emergencyContact: {
          name: rng.pick([
            "Alex Moreau",
            "Jordan Blake",
            "Sam Ellery",
            "Riley Duncan",
            "Casey Vaughn",
          ]),
          phone: `(503) 555-0${rng.int(300, 399)}`,
          relationship: rng.pick(["Partner", "Neighbour", "Sibling", "Friend", "Parent"]),
        },
        vaccinations,
        isActive: true,
      });
    });
  });

  return { customers, dogs };
}

// ---------------------------------------------------------------------------
// Bookings
// ---------------------------------------------------------------------------

/**
 * Who holds a plan or a day pack. Decided *before* bookings are generated, so a
 * booking is only ever marked credit-paid for someone who actually has credits —
 * otherwise the ledger would show consumption against grants that never existed.
 */
export interface Membership {
  plan?: Plan;
  periodStart: string;
  periodEnd: string;
  subscriptionActive: boolean;
  pack?: CreditPack;
  packPurchasedOn?: string;
}

type MembershipMap = Record<string, Membership>;

function buildMemberships(rng: Random, customers: CustomerProfile[]): MembershipMap {
  const map: MembershipMap = {};

  for (const customer of customers) {
    /**
     * The demo customer is pinned rather than rolled: the portal logs in as her,
     * so she needs a healthy balance drawn from *both* a plan and a pack — that
     * is what makes the payment-source ordering (subscription → pack → card)
     * visible in the booking wizard.
     */
    const isDemo = customer.id === DEMO_CUSTOMER_ID;

    const plan = isDemo
      ? plans.find((p) => p.id === "plan-fulltime")!
      : rng.chance(0.66)
        ? rng.pick(plans)
        : undefined;

    const periodStart = isDemo ? addDays(TODAY, -6) : addDays(TODAY, -rng.int(2, 27));
    const periodEnd =
      plan?.interval === "ANNUAL" ? addDays(periodStart, 365) : addDays(periodStart, 30);

    const pack = isDemo
      ? creditPacks.find((p) => p.id === "pack-10")!
      : rng.chance(0.4)
        ? rng.pick(creditPacks)
        : undefined;

    map[customer.id] = {
      plan,
      periodStart,
      periodEnd,
      subscriptionActive: isDemo ? true : rng.chance(0.92),
      pack,
      packPurchasedOn: pack
        ? isDemo
          ? addDays(TODAY, -20)
          : addDays(TODAY, -rng.int(5, 90))
        : undefined,
    };
  }

  return map;
}

/** Daycare bookings draw on credits only when the customer holds some. */
function choosePaymentSource(membership: Membership | undefined, rng: Random) {
  if (membership?.plan && rng.chance(0.85)) return "SUBSCRIPTION_CREDIT" as const;
  if (membership?.pack && rng.chance(0.8)) return "PACK_CREDIT" as const;
  return "CARD" as const;
}

/** Which grooming service suits this dog — curly coats get the doodle service. */
function serviceForDog(dog: Dog, rng: Random, allowed: Service[]): Service | undefined {
  const isPuppy = ageInMonths(dog) < 7;
  const preferred = isPuppy
    ? allowed.find((s) => s.id === "svc-groom-puppy")
    : dog.breed.match(/Doodle|Poodle/)
      ? allowed.find((s) => s.id === "svc-groom-doodle")
      : undefined;

  if (preferred && rng.chance(0.75)) return preferred;
  return rng.pick(allowed);
}

function ageInMonths(dog: Dog): number {
  const dob = new Date(dog.dateOfBirth);
  const now = new Date();
  return (now.getFullYear() - dob.getFullYear()) * 12 + (now.getMonth() - dob.getMonth());
}

/**
 * When a booking was made: some days before it happens, but never in the
 * future. Without the clamp, a visit booked for late August carries a late
 * August `createdAt`, and the credit ledger then shows entries dated weeks from
 * now — which reads as a bug in the balance.
 */
function bookedOn(day: string, daysAhead: number): string {
  const booked = addDays(day, -daysAhead);
  return toISO(atTime(booked > TODAY ? TODAY : booked, "12:00"));
}

/** Status for a booking based on where its day sits relative to today. */
function statusForDay(day: string, rng: Random): BookingStatus {
  if (day < TODAY) {
    if (rng.chance(0.05)) return "NO_SHOW";
    if (rng.chance(0.05)) return "CANCELLED";
    return "COMPLETED";
  }
  if (day > TODAY) return rng.chance(0.04) ? "CANCELLED" : "CONFIRMED";

  // Today: a realistic spread across the working day.
  const roll = rng.next();
  if (roll < 0.42) return "CHECKED_IN";
  if (roll < 0.62) return "CHECKED_OUT";
  if (roll < 0.95) return "CONFIRMED";
  return "NO_SHOW";
}

function buildBookings(rng: Random, dogs: Dog[], memberships: MembershipMap) {
  const bookings: Booking[] = [];
  const attendance: Attendance[] = [];

  // Regulars come more often than occasional visitors.
  const attendanceWeight = new Map<string, number>(
    dogs.map((dog) => [dog.id, rng.pick([0.85, 0.75, 0.65, 0.55, 0.45])]),
  );

  const days = Array.from(
    { length: HISTORY_DAYS + FUTURE_DAYS + 1 },
    (_, i) => addDays(TODAY, i - HISTORY_DAYS),
  );

  let seq = 0;
  const nextId = () => `bkg-${String(++seq).padStart(4, "0")}`;

  for (const day of days) {
    if (!isOpenOn(day)) continue;
    if (blackouts.some((b) => b.date === day)) continue;

    const weekday = weekdayOf(day);

    // --- Daycare: fill toward, but not past, configured capacity -----------
    const remaining: Record<"SMALL_DOGS" | "BIG_DOGS", number> = {
      SMALL_DOGS: capacityRules
        .filter((r) => r.weekday === weekday && PLAY_GROUP_OF[r.sizeGroup] === "SMALL_DOGS")
        .reduce((s, r) => s + r.maxDogs, 0),
      BIG_DOGS: capacityRules
        .filter((r) => r.weekday === weekday && PLAY_GROUP_OF[r.sizeGroup] === "BIG_DOGS")
        .reduce((s, r) => s + r.maxDogs, 0),
    };
    // Leave genuine headroom so the booking flow has something to sell.
    const targetFill = weekday === 6 ? 0.5 : 0.7;
    remaining.SMALL_DOGS = Math.floor(remaining.SMALL_DOGS * targetFill);
    remaining.BIG_DOGS = Math.floor(remaining.BIG_DOGS * targetFill);

    for (const dog of dogs) {
      const weight = attendanceWeight.get(dog.id)!;
      if (!rng.chance(weight)) continue;

      const group = PLAY_GROUP_OF[dog.sizeGroup];
      if (remaining[group] <= 0) continue;
      remaining[group] -= 1;

      const isHalf = rng.chance(0.18);
      const service = isHalf
        ? services.find((s) => s.id === "svc-daycare-half")!
        : services.find((s) => s.id === "svc-daycare-full")!;

      const dropOff = atTime(day, rng.pick(["06:45", "07:15", "07:30", "08:00", "08:30", "09:00"]));
      const pickUp = isHalf
        ? addMinutes(dropOff, 300)
        : atTime(day, rng.pick(["15:30", "16:30", "17:15", "17:45", "18:30"]));

      const status = statusForDay(day, rng);
      const id = nextId();

      bookings.push({
        id,
        type: "DAYCARE",
        customerId: dog.customerId,
        dogId: dog.id,
        serviceId: service.id,
        startsAt: toISO(dropOff),
        endsAt: toISO(pickUp),
        status,
        priceSnapshot: resolveServicePrice(service, dog),
        paymentSource: choosePaymentSource(memberships[dog.customerId], rng),
        addOnIds: [],
        source: rng.chance(0.7) ? "CUSTOMER_PORTAL" : rng.pick(["ADMIN", "PHONE", "WALK_IN"]),
        createdAt: bookedOn(day, rng.int(1, 14)),
      });

      pushAttendance(attendance, id, status, dropOff, pickUp, rng);
    }

    // --- Grooming: pack each groomer's shift sequentially with buffers -----
    for (const groomer of groomers) {
      const shift = shifts.find((s) => s.staffId === groomer.id && s.weekday === weekday);
      if (!shift) continue;

      const shiftStart = atTime(day, shift.startTime).getTime();
      const shiftEnd = atTime(day, shift.endTime).getTime();
      const allowed = groomingServices.filter(
        (s) => !s.requiredSkill || groomer.skills.includes(s.requiredSkill),
      );

      /**
       * Appointments are packed from the start of the shift with small gaps,
       * and stop once half the shift is used.
       *
       * This matters more than it looks. A shift scattered with appointments
       * leaves no *contiguous* block long enough for a 160-minute doodle groom,
       * so the availability engine correctly reports zero slots and the demo
       * can't book the very service that motivates the size-based duration
       * model. Capping at half the shift guarantees a free tail that any
       * service fits into.
       */
      const shiftMinutes = (shiftEnd - shiftStart) / 60_000;
      const minutesBudget = Math.floor(shiftMinutes * 0.5);

      let cursor = shiftStart + rng.pick([0, 15, 30]) * 60_000;
      let bookedMinutes = 0;
      let guard = 0;

      while (cursor < shiftEnd && guard++ < 20 && bookedMinutes < minutesBudget) {
        const dog = rng.pick(dogs);
        const service = serviceForDog(dog, rng, allowed);
        if (!service) break;

        const chosenAddOns = rng.chance(0.3) ? rng.sample(addOns, rng.int(1, 2)) : [];
        const duration = resolveServiceDuration(service, dog, chosenAddOns);

        if (cursor + duration * 60_000 > shiftEnd) break;
        if (bookedMinutes + duration > minutesBudget) break;

        const start = new Date(cursor);
        const end = addMinutes(start, duration);
        const status = statusForDay(day, rng);
        const id = nextId();

        bookings.push({
          id,
          type: "GROOMING",
          customerId: dog.customerId,
          dogId: dog.id,
          serviceId: service.id,
          resourceId: groomer.id,
          startsAt: toISO(start),
          endsAt: toISO(end),
          status,
          priceSnapshot:
            resolveServicePrice(service, dog) +
            chosenAddOns.reduce((sum, a) => sum + a.price, 0),
          paymentSource: "CARD",
          addOnIds: chosenAddOns.map((a) => a.id),
          notes: rng.chance(0.2) ? rng.pick([
            "Owner asked for a shorter cut than last time.",
            "Leave the tail feathering long.",
            "Sensitive around the back feet.",
            "Puppy cut, tidy the face.",
          ]) : undefined,
          source: rng.chance(0.55) ? "CUSTOMER_PORTAL" : "PHONE",
          createdAt: bookedOn(day, rng.int(3, 25)),
        });

        pushAttendance(attendance, id, status, start, end, rng);

        // Buffer, plus an occasional breather between clients.
        cursor =
          end.getTime() + (BUFFER_MIN + rng.pick([0, 0, 15, 30])) * 60_000;
        bookedMinutes += duration;
      }
    }
  }

  return { bookings, attendance };
}

function pushAttendance(
  attendance: Attendance[],
  bookingId: string,
  status: BookingStatus,
  start: Date,
  end: Date,
  rng: Random,
) {
  const needsRecord =
    status === "CHECKED_IN" || status === "CHECKED_OUT" || status === "COMPLETED";
  if (!needsRecord) return;

  const now = new Date();
  // A dog checked in today arrived at its scheduled time, or already if past.
  const checkedInAt = status === "CHECKED_IN" && start > now ? now : start;

  attendance.push({
    id: `att-${bookingId}`,
    bookingId,
    checkedInAt: toISO(addMinutes(checkedInAt, rng.int(-10, 12))),
    checkedInBy: rng.pick(staff).name,
    checkedOutAt:
      status === "CHECKED_IN" ? undefined : toISO(addMinutes(end, rng.int(-15, 25))),
    checkedOutBy: status === "CHECKED_IN" ? undefined : rng.pick(staff).name,
    area: rng.pick(["Small yard", "Big yard", "Quiet room", "Grooming station 1", "Grooming station 2"]),
    belongings: rng.chance(0.4)
      ? rng.pick(["Red harness + leash", "Blue collar, name tag", "Bag of food, towel", "Kong toy"])
      : undefined,
    moodNotes: rng.chance(0.35)
      ? rng.pick([
          "Settled quickly, played well in the group.",
          "A bit clingy at drop-off, fine after ten minutes.",
          "High energy all day — will sleep well tonight.",
          "Napped through most of the afternoon.",
          "Chose to hang out with staff rather than the group.",
        ])
      : undefined,
    incidentFlag: rng.chance(0.03),
  });
}

// ---------------------------------------------------------------------------
// Subscriptions, credits, invoices
// ---------------------------------------------------------------------------

function buildBilling(
  rng: Random,
  customers: CustomerProfile[],
  bookings: Booking[],
  memberships: MembershipMap,
) {
  const subscriptions: Subscription[] = [];
  const ledger: CreditLedgerEntry[] = [];
  const invoices: Invoice[] = [];
  const payments: Payment[] = [];

  let ledgerSeq = 0;
  const ledgerId = () => `led-${String(++ledgerSeq).padStart(4, "0")}`;

  customers.forEach((customer, index) => {
    const membership = memberships[customer.id];
    const { plan, periodStart, periodEnd, pack, packPurchasedOn } = membership;

    if (plan) {
      subscriptions.push({
        id: `sub-${customer.id}`,
        customerId: customer.id,
        planId: plan.id,
        stripeSubscriptionId: `sub_mock_${index + 1}`,
        status: membership.subscriptionActive ? "ACTIVE" : "PAST_DUE",
        currentPeriodStart: toISO(atTime(periodStart, "00:05")),
        currentPeriodEnd: toISO(atTime(periodEnd, "00:05")),
      });

      // The previous period's grant too, so the ledger has some history to show
      // and consumption has something to drain from before the current period.
      const priorStart =
        plan.interval === "ANNUAL" ? addDays(periodStart, -365) : addDays(periodStart, -30);

      ledger.push(
        {
          id: ledgerId(),
          customerId: customer.id,
          delta: plan.includedCredits,
          reason: "PLAN_RENEWAL",
          sourceType: "SUBSCRIPTION",
          sourceId: `sub-${customer.id}`,
          expiresOn: periodStart,
          note: `${plan.name} — previous period`,
          createdAt: toISO(atTime(priorStart, "00:05")),
        },
        {
          id: ledgerId(),
          customerId: customer.id,
          delta: plan.includedCredits,
          reason: "PLAN_RENEWAL",
          sourceType: "SUBSCRIPTION",
          sourceId: `sub-${customer.id}`,
          expiresOn: periodEnd,
          note: `${plan.name} — ${plan.interval === "MONTHLY" ? "monthly" : "annual"} renewal`,
          createdAt: toISO(atTime(periodStart, "00:05")),
        },
      );
    }

    if (pack && packPurchasedOn) {
      ledger.push({
        id: ledgerId(),
        customerId: customer.id,
        delta: pack.creditCount,
        reason: "PACK_PURCHASE",
        sourceType: "PACK",
        sourceId: pack.id,
        expiresOn: addDays(packPurchasedOn, pack.expiresAfterDays),
        note: pack.name,
        createdAt: toISO(atTime(packPurchasedOn, "11:20")),
      });
    }
  });

  // Consumption entries, derived from bookings that actually used credits.
  for (const booking of bookings) {
    const usesCredit =
      booking.type === "DAYCARE" &&
      (booking.paymentSource === "SUBSCRIPTION_CREDIT" ||
        booking.paymentSource === "PACK_CREDIT") &&
      booking.status !== "CANCELLED";

    if (!usesCredit) continue;

    const service = services.find((s) => s.id === booking.serviceId)!;
    ledger.push({
      id: ledgerId(),
      customerId: booking.customerId,
      delta: -(service.creditCost ?? 1),
      reason: "BOOKING_CONSUMED",
      sourceType: "BOOKING",
      sourceId: booking.id,
      note: `${service.name} — ${toDateOnly(booking.startsAt)}`,
      createdAt: booking.createdAt,
    });
  }

  // Invoices for card-paid bookings in the past.
  let invSeq = 0;
  const cardBookings = bookings.filter(
    (b) =>
      b.paymentSource === "CARD" &&
      b.status !== "CANCELLED" &&
      toDateOnly(b.startsAt) <= TODAY,
  );

  for (const booking of cardBookings) {
    const service = services.find((s) => s.id === booking.serviceId)!;
    const subtotal = booking.priceSnapshot;
    const tax = Math.round(subtotal * 0.0825);
    const invoiceId = `inv-${String(++invSeq).padStart(4, "0")}`;
    const issuedAt = booking.startsAt;
    const isPaid = rng.chance(0.93);

    invoices.push({
      id: invoiceId,
      customerId: booking.customerId,
      number: `FB-${1000 + invSeq}`,
      status: isPaid ? "PAID" : "OPEN",
      subtotal,
      tax,
      total: subtotal + tax,
      lines: [
        {
          id: `invl-${invoiceId}`,
          description: `${service.name} — ${toDateOnly(booking.startsAt)}`,
          amount: subtotal,
        },
      ],
      issuedAt,
      paidAt: isPaid ? issuedAt : undefined,
    });

    if (isPaid) {
      payments.push({
        id: `pay-${invoiceId}`,
        invoiceId,
        customerId: booking.customerId,
        amount: subtotal + tax,
        method: rng.chance(0.85) ? "CARD" : "TERMINAL",
        stripePaymentIntentId: `pi_mock_${invSeq}`,
        status: "SUCCEEDED",
        createdAt: issuedAt,
        cardLast4: rng.pick(["4242", "1881", "9002", "7745", "3310"]),
      });
    }
  }

  return { subscriptions, ledger, invoices, payments };
}

// ---------------------------------------------------------------------------
// Assembly
// ---------------------------------------------------------------------------

export interface FixtureData {
  customers: CustomerProfile[];
  dogs: Dog[];
  bookings: Booking[];
  attendance: Attendance[];
  subscriptions: Subscription[];
  ledger: CreditLedgerEntry[];
  invoices: Invoice[];
  payments: Payment[];
}

export function buildFixtures(): FixtureData {
  const rng = createRandom();

  const { customers, dogs } = buildCustomersAndDogs(rng);
  const memberships = buildMemberships(rng, customers);
  const { bookings, attendance } = buildBookings(rng, dogs, memberships);
  const { subscriptions, ledger, invoices, payments } = buildBilling(
    rng,
    customers,
    bookings,
    memberships,
  );

  return {
    customers,
    dogs,
    bookings,
    attendance,
    subscriptions,
    ledger,
    invoices,
    payments,
  };
}

/**
 * The customer the portal is "logged in" as, until real auth exists.
 * Sarah Whitfield — she owns Biscuit, whose rabies lapses inside the booking
 * window, which makes the vaccination gate visible in the demo.
 */
export const DEMO_CUSTOMER_ID = "cus-1";
