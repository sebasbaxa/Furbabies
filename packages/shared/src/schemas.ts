/**
 * Request validation schemas.
 *
 * Fastify validates every request body and query with these; the web app can
 * reuse the same objects for form validation. One definition means client and
 * server cannot disagree about what a valid booking looks like.
 */

import { z } from "zod";

// ---------------------------------------------------------------------------
// Primitives
// ---------------------------------------------------------------------------

/** `YYYY-MM-DD`, and a real date — "2026-02-31" is rejected. */
export const dateOnlySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD")
  .refine((value) => {
    const [y, m, d] = value.split("-").map(Number);
    const date = new Date(y!, m! - 1, d!);
    return (
      date.getFullYear() === y && date.getMonth() === m! - 1 && date.getDate() === d
    );
  }, "Not a real calendar date");

export const isoDateTimeSchema = z.iso.datetime();

export const timeOnlySchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Expected HH:MM");

export const sizeGroupSchema = z.enum(["SMALL", "MEDIUM", "LARGE", "GIANT"]);

export const bookingTypeSchema = z.enum(["DAYCARE", "GROOMING", "BOARDING"]);

export const serviceCategorySchema = z.enum(["DAYCARE", "GROOMING", "BOARDING"]);

export const bookingStatusSchema = z.enum([
  "REQUESTED",
  "CONFIRMED",
  "CHECKED_IN",
  "CHECKED_OUT",
  "COMPLETED",
  "CANCELLED",
  "NO_SHOW",
  "WAITLISTED",
]);

export const roleSchema = z.enum(["OWNER", "ADMIN", "STAFF", "CUSTOMER"]);

// ---------------------------------------------------------------------------
// Bookings
// ---------------------------------------------------------------------------

const baseBooking = {
  customerId: z.string().min(1),
  dogId: z.string().min(1),
  serviceId: z.string().min(1),
  addOnIds: z.array(z.string()).default([]),
  notes: z.string().max(2000).optional(),
};

/**
 * A discriminated union rather than one shape with everything optional: a
 * daycare booking has no groomer and a grooming booking has no check-out date,
 * and encoding that here means the service layer never has to re-check it.
 */
export const createBookingSchema = z.discriminatedUnion("type", [
  z.object({
    ...baseBooking,
    type: z.literal("DAYCARE"),
    date: dateOnlySchema,
  }),
  z.object({
    ...baseBooking,
    type: z.literal("GROOMING"),
    startsAt: isoDateTimeSchema,
    /** Optional: omit and the server assigns any eligible groomer. */
    groomerId: z.string().optional(),
  }),
  z
    .object({
      ...baseBooking,
      type: z.literal("BOARDING"),
      checkIn: dateOnlySchema,
      checkOut: dateOnlySchema,
      /** Optional: omit and the server assigns the smallest run that fits. */
      kennelId: z.string().optional(),
    })
    .refine((v) => v.checkOut > v.checkIn, {
      message: "checkOut must be after checkIn",
      path: ["checkOut"],
    }),
]);

export type CreateBookingInput = z.infer<typeof createBookingSchema>;

export const bookingFilterSchema = z.object({
  date: dateOnlySchema.optional(),
  from: dateOnlySchema.optional(),
  to: dateOnlySchema.optional(),
  customerId: z.string().optional(),
  dogId: z.string().optional(),
  groomerId: z.string().optional(),
  kennelId: z.string().optional(),
  type: bookingTypeSchema.optional(),
  statuses: z
    .union([bookingStatusSchema, z.array(bookingStatusSchema)])
    .transform((v) => (Array.isArray(v) ? v : [v]))
    .optional(),
});

export type BookingFilterInput = z.infer<typeof bookingFilterSchema>;

export const checkInSchema = z.object({
  area: z.string().max(120).optional(),
  belongings: z.string().max(500).optional(),
});

export const checkOutSchema = z.object({
  moodNotes: z.string().max(1000).optional(),
  incidentFlag: z.boolean().optional(),
});

// ---------------------------------------------------------------------------
// Availability
// ---------------------------------------------------------------------------

export const daycareAvailabilityQuerySchema = z.object({
  startDate: dateOnlySchema,
  days: z.coerce.number().int().min(1).max(90).default(21),
  sizeGroup: sizeGroupSchema,
});

export const groomingSlotsQuerySchema = z.object({
  date: dateOnlySchema,
  serviceId: z.string().min(1),
  dogId: z.string().min(1),
  addOnIds: z
    .union([z.string(), z.array(z.string())])
    .transform((v) => (Array.isArray(v) ? v : v ? [v] : []))
    .optional(),
  dedupe: z.coerce.boolean().default(false),
});

export const groomingDaysQuerySchema = groomingSlotsQuerySchema
  .omit({ date: true, dedupe: true })
  .extend({
    startDate: dateOnlySchema,
    days: z.coerce.number().int().min(1).max(90).default(21),
  });

export const boardingAvailabilityQuerySchema = z
  .object({
    checkIn: dateOnlySchema,
    checkOut: dateOnlySchema,
    dogId: z.string().min(1),
  })
  .refine((v) => v.checkOut > v.checkIn, {
    message: "checkOut must be after checkIn",
    path: ["checkOut"],
  });

// ---------------------------------------------------------------------------
// Dogs
// ---------------------------------------------------------------------------

export const updateDogSchema = z.object({
  name: z.string().min(1).max(80).optional(),
  breed: z.string().min(1).max(120).optional(),
  weightLb: z.number().positive().max(400).optional(),
  temperamentNotes: z.string().max(2000).optional(),
  feedingInstructions: z.string().max(2000).optional(),
  medications: z.string().max(2000).optional(),
  vetName: z.string().max(160).optional(),
  vetPhone: z.string().max(40).optional(),
  isActive: z.boolean().optional(),
});

export const idParamSchema = z.object({ id: z.string().min(1) });
