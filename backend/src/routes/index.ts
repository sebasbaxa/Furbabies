/**
 * HTTP surface.
 *
 * Deliberately shaped to match `frontend/src/lib/api/*` one-for-one, so wiring
 * the web app to the API is a mechanical swap of the mock implementation for a
 * `fetch` — no screen changes.
 */

import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  boardingAvailabilityQuerySchema,
  bookingFilterSchema,
  checkInSchema,
  checkOutSchema,
  createBookingSchema,
  daycareAvailabilityQuerySchema,
  groomingSlotsQuerySchema,
  idParamSchema,
  updateDogSchema,
} from "@furbabies/shared";

import { prisma } from "../db.js";
import { assertCustomerAccess, requireStaff } from "../plugins/auth.js";
import * as bookingService from "../services/bookingService.js";
import * as lifecycle from "../services/lifecycleService.js";
import * as query from "../services/queryService.js";
import {
  toAddOn,
  toBlackout,
  toCapacityRule,
  toBusinessHours,
  toCreditPack,
  toCustomerProfile,
  toDog,
  toInvoice,
  toKennel,
  toPayment,
  toPlan,
  toService,
  toShift,
  toStaffProfile,
} from "../mappers.js";

export async function registerRoutes(app: FastifyInstance) {
  // -- health ---------------------------------------------------------------

  app.get("/health", async () => {
    await prisma.$queryRaw`SELECT 1`;
    return { status: "ok", time: new Date().toISOString() };
  });

  // -- services & shop config ----------------------------------------------

  app.get("/services", async (request) => {
    const { category } = z
      .object({ category: z.enum(["DAYCARE", "GROOMING", "BOARDING"]).optional() })
      .parse(request.query);

    const rows = await prisma.service.findMany({
      where: { isActive: true, ...(category ? { category } : {}) },
      orderBy: [{ category: "asc" }, { name: "asc" }],
    });
    return rows.map(toService);
  });

  app.get("/add-ons", async () => {
    const rows = await prisma.addOn.findMany({ where: { isActive: true } });
    return rows.map(toAddOn);
  });

  app.get("/shop-config", async () => {
    const [hours, capacity, blackouts, kennels] = await Promise.all([
      prisma.businessHours.findMany({ orderBy: { weekday: "asc" } }),
      prisma.capacityRule.findMany(),
      prisma.blackout.findMany({ orderBy: { date: "asc" } }),
      prisma.kennel.findMany({ orderBy: { name: "asc" } }),
    ]);
    return {
      businessHours: hours.map(toBusinessHours),
      capacityRules: capacity.map(toCapacityRule),
      blackouts: blackouts.map(toBlackout),
      kennels: kennels.map(toKennel),
    };
  });

  // -- staff ----------------------------------------------------------------

  app.get("/staff", async () => {
    const rows = await prisma.staffProfile.findMany({ orderBy: { name: "asc" } });
    return rows.map(toStaffProfile);
  });

  app.get("/staff/groomers", async () => {
    const rows = await prisma.staffProfile.findMany({
      where: { isGroomer: true, active: true },
      orderBy: { name: "asc" },
    });
    return rows.map(toStaffProfile);
  });

  app.get("/shifts", async (request) => {
    const { staffId } = z.object({ staffId: z.string().optional() }).parse(request.query);
    const rows = await prisma.shift.findMany({
      where: staffId ? { staffId } : undefined,
    });
    return rows.map(toShift);
  });

  // -- dogs -----------------------------------------------------------------

  app.get("/dogs", async (request) => {
    const { customerId, includeInactive } = z
      .object({
        customerId: z.string().optional(),
        includeInactive: z.coerce.boolean().default(false),
      })
      .parse(request.query);

    if (customerId) assertCustomerAccess(request, customerId);

    const rows = await prisma.dog.findMany({
      where: {
        ...(customerId ? { customerId } : {}),
        ...(includeInactive ? {} : { isActive: true }),
      },
      include: { vaccinations: true },
      orderBy: { name: "asc" },
    });
    return rows.map(toDog);
  });

  app.get("/dogs/:id", async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const row = await prisma.dog.findUnique({
      where: { id },
      include: { vaccinations: true },
    });
    if (!row) throw new bookingService.BookingError("Dog not found", 404, "DOG_NOT_FOUND");
    assertCustomerAccess(request, row.customerId);
    return toDog(row);
  });

  app.patch("/dogs/:id", async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const patch = updateDogSchema.parse(request.body);

    const existing = await prisma.dog.findUnique({ where: { id } });
    if (!existing) {
      throw new bookingService.BookingError("Dog not found", 404, "DOG_NOT_FOUND");
    }
    assertCustomerAccess(request, existing.customerId);

    const row = await prisma.dog.update({
      where: { id },
      data: patch,
      include: { vaccinations: true },
    });
    return toDog(row);
  });

  // -- customers ------------------------------------------------------------

  app.get("/customers", { preHandler: requireStaff }, async () => {
    const rows = await prisma.customerProfile.findMany({ orderBy: { name: "asc" } });
    return rows.map(toCustomerProfile);
  });

  app.get("/customers/:id", async (request) => {
    const { id } = idParamSchema.parse(request.params);
    assertCustomerAccess(request, id);
    return query.getCustomerSummary(id);
  });

  app.get("/customers/:id/credits", async (request) => {
    const { id } = idParamSchema.parse(request.params);
    assertCustomerAccess(request, id);
    return query.getCreditSummary(id);
  });

  // -- billing --------------------------------------------------------------

  app.get("/plans", async () => {
    const rows = await prisma.plan.findMany({ where: { isActive: true } });
    return rows.map(toPlan);
  });

  app.get("/credit-packs", async () => {
    const rows = await prisma.creditPack.findMany({ where: { isActive: true } });
    return rows.map(toCreditPack);
  });

  app.get("/invoices", async (request) => {
    const { customerId } = z.object({ customerId: z.string().optional() }).parse(request.query);
    if (customerId) assertCustomerAccess(request, customerId);
    else await requireStaff(request);

    const rows = await prisma.invoice.findMany({
      where: customerId ? { customerId } : undefined,
      include: { lines: true },
      orderBy: { issuedAt: "desc" },
    });
    return rows.map(toInvoice);
  });

  app.get("/payments", { preHandler: requireStaff }, async (request) => {
    const { customerId } = z.object({ customerId: z.string().optional() }).parse(request.query);
    const rows = await prisma.payment.findMany({
      where: customerId ? { customerId } : undefined,
      include: { customer: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
    });
    return rows.map((r) => ({ ...toPayment(r), customerName: r.customer.name }));
  });

  // -- availability ---------------------------------------------------------

  app.get("/availability/daycare", async (request) => {
    const q = daycareAvailabilityQuerySchema.parse(request.query);
    return query.daycareRange(q.startDate, q.days, q.sizeGroup);
  });

  app.get("/availability/grooming", async (request) => {
    const q = groomingSlotsQuerySchema.parse(request.query);
    return query.groomingSlots(q);
  });

  app.get("/availability/boarding", async (request) => {
    const q = boardingAvailabilityQuerySchema.parse(request.query);
    return query.boardingAvailability(q);
  });

  // -- bookings -------------------------------------------------------------

  app.get("/bookings", async (request) => {
    const filter = bookingFilterSchema.parse(request.query);
    if (filter.customerId) assertCustomerAccess(request, filter.customerId);
    else await requireStaff(request);
    return query.listBookingDetails(filter);
  });

  app.get("/bookings/:id", async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const detail = await query.getBookingDetail(id);
    assertCustomerAccess(request, detail.booking.customerId);
    return detail;
  });

  app.get("/board/today", { preHandler: requireStaff }, async (request) => {
    const { date } = z
      .object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() })
      .parse(request.query);
    return query.getTodayBoard(date);
  });

  app.post("/bookings", async (request, reply) => {
    const input = createBookingSchema.parse(request.body);
    assertCustomerAccess(request, input.customerId);

    const source = request.user.role === "CUSTOMER" ? "CUSTOMER_PORTAL" : "ADMIN";
    const booking = await bookingService.createBooking(input, source);

    reply.code(201);
    return booking;
  });

  app.post("/bookings/:id/check-in", { preHandler: requireStaff }, async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const body = checkInSchema.parse(request.body ?? {});
    return lifecycle.checkIn(id, staffName(request.user.role), body);
  });

  app.post("/bookings/:id/check-out", { preHandler: requireStaff }, async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const body = checkOutSchema.parse(request.body ?? {});
    return lifecycle.checkOut(id, staffName(request.user.role), body);
  });

  app.post("/bookings/:id/cancel", async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const detail = await query.getBookingDetail(id);
    assertCustomerAccess(request, detail.booking.customerId);
    return lifecycle.cancelBooking(id);
  });

  app.post("/bookings/:id/no-show", { preHandler: requireStaff }, async (request) => {
    const { id } = idParamSchema.parse(request.params);
    return lifecycle.markNoShow(id);
  });
}

/** Placeholder until real auth carries a name on the session. */
function staffName(role: string): string {
  return `${role[0]}${role.slice(1).toLowerCase()} (dev)`;
}
