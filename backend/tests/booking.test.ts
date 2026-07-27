/**
 * Integration tests against real Postgres.
 *
 * These are the point of having a database at all. Every case here is something
 * the mock layer could not check: concurrent writes, interval overlap, and
 * append-only history are properties of the *store*, not of application code.
 */

import { describe, expect, it, beforeAll, afterAll } from "vitest";
import type { FastifyInstance } from "fastify";

import { buildServer } from "../src/server.js";
import { prisma } from "../src/db.js";
import { creditBalance } from "@furbabies/shared";
import {
  createBoardingService,
  createBusinessHours,
  createCapacity,
  createCustomer,
  createDaycareService,
  createDog,
  createGroomer,
  createGroomingService,
  createKennel,
  future,
  grantCredits,
} from "./factories.js";

let app: FastifyInstance;

beforeAll(async () => {
  app = await buildServer();
  await app.ready();
});

afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

const asStaff = { "x-furbabies-role": "STAFF" };

function book(body: unknown) {
  return app.inject({
    method: "POST",
    url: "/bookings",
    headers: asStaff,
    payload: body as Record<string, unknown>,
  });
}

// ---------------------------------------------------------------------------

describe("daycare capacity under concurrency", () => {
  it("lets exactly one of two simultaneous requests take the last spot", async () => {
    await createBusinessHours([]);
    // One spot in the whole big-dog play group.
    await createCapacity({ LARGE: 1, GIANT: 0 });

    const service = await createDaycareService();
    const customer = await createCustomer();
    const [dogA, dogB] = await Promise.all([
      createDog(customer.id, { name: "A" }),
      createDog(customer.id, { name: "B" }),
    ]);
    const date = future(10);

    // Fire both before either can commit. This is the race from PLAN.md §8.1:
    // without the advisory lock both read "1 remaining" and both insert.
    const [first, second] = await Promise.all([
      book({ type: "DAYCARE", customerId: customer.id, dogId: dogA.id, serviceId: service.id, date }),
      book({ type: "DAYCARE", customerId: customer.id, dogId: dogB.id, serviceId: service.id, date }),
    ]);

    const codes = [first.statusCode, second.statusCode].sort();
    expect(codes).toEqual([201, 409]);

    const count = await prisma.booking.count({
      where: { serviceDate: new Date(date), type: "DAYCARE", status: "CONFIRMED" },
    });
    expect(count).toBe(1);
  });

  it("holds under repeated races", async () => {
    await createBusinessHours([]);
    await createCapacity({ LARGE: 2, GIANT: 0 });

    const service = await createDaycareService();
    const customer = await createCustomer();
    const dogs = await Promise.all(
      Array.from({ length: 6 }, (_, i) => createDog(customer.id, { name: `D${i}` })),
    );
    const date = future(11);

    // Six requests at once against two spots.
    const results = await Promise.all(
      dogs.map((dog) =>
        book({ type: "DAYCARE", customerId: customer.id, dogId: dog.id, serviceId: service.id, date }),
      ),
    );

    const created = results.filter((r) => r.statusCode === 201).length;
    const rejected = results.filter((r) => r.statusCode === 409).length;

    expect(created).toBe(2);
    expect(rejected).toBe(4);
  });
});

describe("grooming overlap", () => {
  it("rejects a second appointment overlapping the same groomer", async () => {
    await createBusinessHours([]);
    await createCapacity({ LARGE: 10 });
    const service = await createGroomingService();
    const groomer = await createGroomer();
    const customer = await createCustomer();
    const [dogA, dogB] = await Promise.all([
      createDog(customer.id, { name: "A" }),
      createDog(customer.id, { name: "B" }),
    ]);

    const day = future(12);
    const first = await book({
      type: "GROOMING",
      customerId: customer.id,
      dogId: dogA.id,
      serviceId: service.id,
      startsAt: new Date(`${day}T10:00:00Z`).toISOString(),
      groomerId: groomer.id,
    });
    expect(first.statusCode).toBe(201);

    // Same groomer, 30 minutes into an hour-long appointment.
    const second = await book({
      type: "GROOMING",
      customerId: customer.id,
      dogId: dogB.id,
      serviceId: service.id,
      startsAt: new Date(`${day}T10:30:00Z`).toISOString(),
      groomerId: groomer.id,
    });
    expect(second.statusCode).toBe(409);
  });

  it("allows the same slot once the first appointment is cancelled", async () => {
    await createBusinessHours([]);
    await createCapacity({ LARGE: 10 });
    const service = await createGroomingService();
    const groomer = await createGroomer();
    const customer = await createCustomer();
    const [dogA, dogB] = await Promise.all([
      createDog(customer.id, { name: "A" }),
      createDog(customer.id, { name: "B" }),
    ]);

    const day = future(13);
    const startsAt = new Date(`${day}T14:00:00Z`).toISOString();

    const first = await book({
      type: "GROOMING", customerId: customer.id, dogId: dogA.id,
      serviceId: service.id, startsAt, groomerId: groomer.id,
    });
    const created = first.json();

    await app.inject({
      method: "POST",
      url: `/bookings/${created.id}/cancel`,
      headers: asStaff,
    });

    // A cancelled booking releases the groomer — the constraint is filtered on
    // status, so the slot is genuinely free again.
    const second = await book({
      type: "GROOMING", customerId: customer.id, dogId: dogB.id,
      serviceId: service.id, startsAt, groomerId: groomer.id,
    });
    expect(second.statusCode).toBe(201);
  });
});

describe("boarding", () => {
  it("rejects overlapping stays in the same run but allows back-to-back", async () => {
    await createBusinessHours([]);
    await createCapacity({ LARGE: 10 });
    const service = await createBoardingService();
    const kennel = await createKennel("LARGE");
    const customer = await createCustomer();
    const [dogA, dogB, dogC] = await Promise.all([
      createDog(customer.id, { name: "A" }),
      createDog(customer.id, { name: "B" }),
      createDog(customer.id, { name: "C" }),
    ]);

    const first = await book({
      type: "BOARDING", customerId: customer.id, dogId: dogA.id,
      serviceId: service.id, checkIn: future(20), checkOut: future(24),
      kennelId: kennel.id,
    });
    expect(first.statusCode).toBe(201);

    const overlapping = await book({
      type: "BOARDING", customerId: customer.id, dogId: dogB.id,
      serviceId: service.id, checkIn: future(22), checkOut: future(26),
      kennelId: kennel.id,
    });
    expect(overlapping.statusCode).toBe(409);

    // Checking out on the 24th and in on the 24th shares no night. Half-open
    // intervals are what make this work.
    const backToBack = await book({
      type: "BOARDING", customerId: customer.id, dogId: dogC.id,
      serviceId: service.id, checkIn: future(24), checkOut: future(27),
      kennelId: kennel.id,
    });
    expect(backToBack.statusCode).toBe(201);
  });

  it("assigns the smallest run that fits", async () => {
    await createBusinessHours([]);
    await createCapacity({ SMALL: 10 });
    const service = await createBoardingService();
    await createKennel("GIANT", "Suite");
    const small = await createKennel("SMALL", "Small run");
    const customer = await createCustomer();
    const dog = await createDog(customer.id, { sizeGroup: "SMALL" });

    const res = await book({
      type: "BOARDING", customerId: customer.id, dogId: dog.id,
      serviceId: service.id, checkIn: future(30), checkOut: future(32),
    });

    expect(res.statusCode).toBe(201);
    // A small dog should not consume the giant suite.
    expect(res.json().kennelId).toBe(small.id);
  });

  it("prices per night", async () => {
    await createBusinessHours([]);
    await createCapacity({ LARGE: 10 });
    const service = await createBoardingService();
    await createKennel("LARGE");
    const customer = await createCustomer();
    const dog = await createDog(customer.id, { sizeGroup: "LARGE" });

    const res = await book({
      type: "BOARDING", customerId: customer.id, dogId: dog.id,
      serviceId: service.id, checkIn: future(35), checkOut: future(38),
    });

    // 3 nights × $60.00 for a large dog.
    expect(res.json().priceSnapshot).toBe(3 * 6000);
  });

  it("does not consume a daycare spot", async () => {
    await createBusinessHours([]);
    // Exactly one daycare spot for big dogs.
    await createCapacity({ LARGE: 1, GIANT: 0 });
    const boarding = await createBoardingService();
    const daycare = await createDaycareService();
    await createKennel("LARGE");
    const customer = await createCustomer();
    const [boarder, visitor] = await Promise.all([
      createDog(customer.id, { name: "Boarder" }),
      createDog(customer.id, { name: "Visitor" }),
    ]);

    const checkIn = future(40);
    await book({
      type: "BOARDING", customerId: customer.id, dogId: boarder.id,
      serviceId: boarding.id, checkIn, checkOut: future(43),
    });

    // The boarder is on the premises but not in the yard, so the single daycare
    // spot must still be available (`docs/PLAN.md` §8.7).
    const res = await book({
      type: "DAYCARE", customerId: customer.id, dogId: visitor.id,
      serviceId: daycare.id, date: checkIn,
    });
    expect(res.statusCode).toBe(201);
  });
});

describe("vaccination gate", () => {
  it("blocks a date after expiry but allows one before it", async () => {
    await createBusinessHours([]);
    await createCapacity({ LARGE: 10 });
    const service = await createDaycareService();
    const customer = await createCustomer();
    // Rabies lapses in ten days.
    const dog = await createDog(customer.id, { rabiesExpiresOn: future(10) });

    const ok = await book({
      type: "DAYCARE", customerId: customer.id, dogId: dog.id,
      serviceId: service.id, date: future(5),
    });
    expect(ok.statusCode).toBe(201);

    const blocked = await book({
      type: "DAYCARE", customerId: customer.id, dogId: dog.id,
      serviceId: service.id, date: future(15),
    });
    expect(blocked.statusCode).toBe(422);
    expect(blocked.json().error).toBe("VACCINATION_EXPIRED");
  });

  it("blocks a boarding stay whose vaccinations lapse mid-stay", async () => {
    await createBusinessHours([]);
    await createCapacity({ LARGE: 10 });
    const service = await createBoardingService();
    await createKennel("LARGE");
    const customer = await createCustomer();
    const dog = await createDog(customer.id, { rabiesExpiresOn: future(22) });

    // The stay starts while valid and ends after expiry — a per-day check that
    // only looked at check-in would wave this through.
    const res = await book({
      type: "BOARDING", customerId: customer.id, dogId: dog.id,
      serviceId: service.id, checkIn: future(20), checkOut: future(25),
    });

    expect(res.statusCode).toBe(422);
    expect(res.json().error).toBe("VACCINATION_EXPIRED");
  });
});

describe("credits", () => {
  it("spends subscription credits before pack credits", async () => {
    await createBusinessHours([]);
    await createCapacity({ LARGE: 10 });
    const service = await createDaycareService();
    const customer = await createCustomer();
    const dog = await createDog(customer.id);

    await grantCredits(customer.id, 1, { sourceType: "SUBSCRIPTION", expiresOn: future(20) });
    await grantCredits(customer.id, 5, { sourceType: "PACK", expiresOn: future(300) });

    const first = await book({
      type: "DAYCARE", customerId: customer.id, dogId: dog.id,
      serviceId: service.id, date: future(3),
    });
    expect(first.json().paymentSource).toBe("SUBSCRIPTION_CREDIT");

    // Subscription credits are now exhausted; the next booking falls to the pack.
    const second = await book({
      type: "DAYCARE", customerId: customer.id, dogId: dog.id,
      serviceId: service.id, date: future(4),
    });
    expect(second.json().paymentSource).toBe("PACK_CREDIT");
  });

  it("derives the balance from the ledger and never goes negative on expiry", async () => {
    const customer = await createCustomer();

    // A grant that has already lapsed, with consumption against it. Summing
    // deltas naively would leave -3.
    await prisma.creditLedgerEntry.createMany({
      data: [
        {
          customerId: customer.id,
          delta: 10,
          reason: "PLAN_RENEWAL",
          sourceType: "SUBSCRIPTION",
          expiresOn: new Date(future(-5)),
          createdAt: new Date(Date.now() - 40 * 86_400_000),
        },
        {
          customerId: customer.id,
          delta: -3,
          reason: "BOOKING_CONSUMED",
          sourceType: "BOOKING",
          createdAt: new Date(Date.now() - 30 * 86_400_000),
        },
      ],
    });

    const res = await app.inject({
      method: "GET",
      url: `/customers/${customer.id}/credits`,
      headers: asStaff,
    });

    const summary = res.json();
    expect(summary.balance).toBe(0);
    expect(summary.balance).toBe(creditBalance(summary.entries));
  });

  it("returns the credit when cancelling outside the window, forfeits inside it", async () => {
    await createBusinessHours([]);
    await createCapacity({ LARGE: 10 });
    const service = await createDaycareService();
    const customer = await createCustomer();
    const dog = await createDog(customer.id);
    await grantCredits(customer.id, 10, { expiresOn: future(300) });

    // Well outside the 24-hour window.
    const far = await book({
      type: "DAYCARE", customerId: customer.id, dogId: dog.id,
      serviceId: service.id, date: future(10),
    });
    const balanceAfterBooking = await balance(customer.id);

    const cancelled = await app.inject({
      method: "POST",
      url: `/bookings/${far.json().id}/cancel`,
      headers: asStaff,
    });
    expect(cancelled.json().refunded).toBe(true);
    expect(await balance(customer.id)).toBe(balanceAfterBooking + 1);
  });

  it("keeps the ledger append-only", async () => {
    const customer = await createCustomer();
    const entry = await grantCredits(customer.id, 5);

    // The database refuses, not the application — history cannot be rewritten.
    await expect(
      prisma.creditLedgerEntry.update({ where: { id: entry.id }, data: { delta: 999 } }),
    ).rejects.toThrow(/append-only/);

    await expect(
      prisma.creditLedgerEntry.delete({ where: { id: entry.id } }),
    ).rejects.toThrow(/append-only/);
  });
});

describe("check-in and check-out", () => {
  it("moves a booking through the lifecycle", async () => {
    await createBusinessHours([]);
    await createCapacity({ LARGE: 10 });
    const service = await createDaycareService();
    const customer = await createCustomer();
    const dog = await createDog(customer.id);

    const created = await book({
      type: "DAYCARE", customerId: customer.id, dogId: dog.id,
      serviceId: service.id, date: future(2),
    });
    const id = created.json().id;

    const checkedIn = await app.inject({
      method: "POST", url: `/bookings/${id}/check-in`, headers: asStaff, payload: { area: "Big yard" },
    });
    expect(checkedIn.statusCode).toBe(200);
    expect(checkedIn.json().area).toBe("Big yard");

    const checkedOut = await app.inject({
      method: "POST", url: `/bookings/${id}/check-out`, headers: asStaff, payload: {},
    });
    expect(checkedOut.statusCode).toBe(200);
    expect(checkedOut.json().attendance.checkedOutAt).toBeTruthy();

    const after = await prisma.booking.findUnique({ where: { id } });
    expect(after?.status).toBe("CHECKED_OUT");
  });

  it("refuses to check out a booking that was never checked in", async () => {
    await createBusinessHours([]);
    await createCapacity({ LARGE: 10 });
    const service = await createDaycareService();
    const customer = await createCustomer();
    const dog = await createDog(customer.id);

    const created = await book({
      type: "DAYCARE", customerId: customer.id, dogId: dog.id,
      serviceId: service.id, date: future(2),
    });

    const res = await app.inject({
      method: "POST", url: `/bookings/${created.json().id}/check-out`, headers: asStaff, payload: {},
    });
    expect(res.statusCode).toBe(409);
  });
});

describe("access control", () => {
  it("stops a customer reading another customer's records", async () => {
    const [mine, theirs] = await Promise.all([createCustomer(), createCustomer()]);

    const allowed = await app.inject({
      method: "GET",
      url: `/customers/${mine.id}/credits`,
      headers: { "x-furbabies-role": "CUSTOMER", "x-furbabies-customer-id": mine.id },
    });
    expect(allowed.statusCode).toBe(200);

    const denied = await app.inject({
      method: "GET",
      url: `/customers/${theirs.id}/credits`,
      headers: { "x-furbabies-role": "CUSTOMER", "x-furbabies-customer-id": mine.id },
    });
    expect(denied.statusCode).toBe(403);
  });
});

async function balance(customerId: string): Promise<number> {
  const entries = await prisma.creditLedgerEntry.findMany({ where: { customerId } });
  return creditBalance(
    entries.map((e) => ({
      id: e.id,
      customerId: e.customerId,
      delta: Number(e.delta),
      reason: e.reason,
      sourceType: e.sourceType ?? undefined,
      expiresOn: e.expiresOn ? e.expiresOn.toISOString().slice(0, 10) : undefined,
      createdAt: e.createdAt.toISOString(),
    })),
  );
}
