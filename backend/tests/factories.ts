/**
 * Minimal builders for integration tests.
 *
 * Deliberately not the dev seed: these create the smallest world that makes one
 * rule observable — a capacity of exactly two, one groomer, one run — so a test
 * that says "the last spot" really is the last spot.
 */

import { prisma } from "../src/db.js";
import { addDays, todayDateOnly, type SizeGroup } from "@furbabies/shared";

let counter = 0;
const uniq = () => `${Date.now().toString(36)}-${++counter}`;

export const TODAY = todayDateOnly();
export const future = (days: number) => addDays(TODAY, days);

export async function createBusinessHours(closedWeekdays: number[] = [0]) {
  await prisma.businessHours.createMany({
    data: Array.from({ length: 7 }, (_, weekday) => ({
      weekday,
      openTime: "07:00",
      closeTime: "19:00",
      isClosed: closedWeekdays.includes(weekday),
    })),
  });
}

/** Capacity applies per size group; play groups pool small+medium, large+giant. */
export async function createCapacity(perSize: Partial<Record<SizeGroup, number>>) {
  const sizes: SizeGroup[] = ["SMALL", "MEDIUM", "LARGE", "GIANT"];
  await prisma.capacityRule.createMany({
    data: [0, 1, 2, 3, 4, 5, 6].flatMap((weekday) =>
      sizes.map((sizeGroup) => ({
        weekday,
        sizeGroup,
        maxDogs: perSize[sizeGroup] ?? 0,
      })),
    ),
  });
}

export async function createCustomer(opts: { withCard?: boolean } = {}) {
  const id = uniq();
  const user = await prisma.user.create({
    data: { email: `owner-${id}@test.local`, name: `Owner ${id}`, role: "CUSTOMER" },
  });
  return prisma.customerProfile.create({
    data: {
      userId: user.id,
      name: `Owner ${id}`,
      email: user.email,
      phone: "555-0100",
      stripeCustomerId: opts.withCard === false ? null : `cus_test_${id}`,
    },
  });
}

/** Vaccinations default to comfortably valid; override to test the gate. */
export async function createDog(
  customerId: string,
  opts: {
    name?: string;
    sizeGroup?: SizeGroup;
    rabiesExpiresOn?: string;
    skipVaccinations?: boolean;
  } = {},
) {
  const id = uniq();
  const far = future(400);

  return prisma.dog.create({
    data: {
      customerId,
      name: opts.name ?? `Dog-${id}`,
      breed: "Test Breed",
      sizeGroup: opts.sizeGroup ?? "LARGE",
      weightLb: 50,
      dateOfBirth: new Date(future(-1000)),
      sex: "MALE",
      vaccinations: opts.skipVaccinations
        ? undefined
        : {
            create: [
              { type: "RABIES", expiresOn: new Date(opts.rabiesExpiresOn ?? far) },
              { type: "DHPP", expiresOn: new Date(far) },
              { type: "BORDETELLA", expiresOn: new Date(far) },
            ],
          },
    },
    include: { vaccinations: true },
  });
}

export async function createDaycareService(creditCost = 1) {
  return prisma.service.create({
    data: {
      name: creditCost < 1 ? "Half Day" : "Full Day",
      category: "DAYCARE",
      description: "test",
      priceBySize: { SMALL: 3000, MEDIUM: 3500, LARGE: 4000, GIANT: 4500 },
      requiresResource: false,
      creditCost,
    },
  });
}

export async function createGroomingService() {
  return prisma.service.create({
    data: {
      name: "Full Groom",
      category: "GROOMING",
      description: "test",
      durationBySize: { SMALL: 60, MEDIUM: 60, LARGE: 60, GIANT: 60 },
      priceBySize: { SMALL: 6000, MEDIUM: 7000, LARGE: 8000, GIANT: 9000 },
      requiresResource: true,
    },
  });
}

export async function createBoardingService() {
  return prisma.service.create({
    data: {
      name: "Overnight Boarding",
      category: "BOARDING",
      description: "test",
      // Per night.
      priceBySize: { SMALL: 5000, MEDIUM: 5500, LARGE: 6000, GIANT: 7000 },
      requiresResource: true,
    },
  });
}

export async function createGroomer(name = "Groomer") {
  const id = uniq();
  const user = await prisma.user.create({
    data: { email: `groomer-${id}@test.local`, name, role: "STAFF" },
  });
  const staff = await prisma.staffProfile.create({
    data: { userId: user.id, name, title: "Groomer", isGroomer: true, skills: [] },
  });
  await prisma.shift.createMany({
    data: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
      staffId: staff.id,
      weekday,
      startTime: "08:00",
      endTime: "18:00",
    })),
  });
  return staff;
}

export async function createKennel(sizeClass: SizeGroup = "LARGE", name?: string) {
  return prisma.kennel.create({
    data: { name: name ?? `Run-${uniq()}`, sizeClass },
  });
}

/** Grant credits by appending to the ledger — the only way a balance exists. */
export async function grantCredits(
  customerId: string,
  delta: number,
  opts: { expiresOn?: string; sourceType?: "SUBSCRIPTION" | "PACK" } = {},
) {
  return prisma.creditLedgerEntry.create({
    data: {
      customerId,
      delta,
      reason: opts.sourceType === "PACK" ? "PACK_PURCHASE" : "PLAN_RENEWAL",
      sourceType: opts.sourceType ?? "SUBSCRIPTION",
      expiresOn: opts.expiresOn ? new Date(opts.expiresOn) : null,
      createdAt: new Date(Date.now() - 86_400_000),
    },
  });
}
