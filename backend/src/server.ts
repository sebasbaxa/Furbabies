import Fastify, { type FastifyInstance } from "fastify";
import cors from "@fastify/cors";
import sensible from "@fastify/sensible";
import { ZodError } from "zod";

import { env } from "./env.js";
import { authPlugin } from "./plugins/auth.js";
import { registerRoutes } from "./routes/index.js";
import { BookingError } from "./services/bookingService.js";
import { isExclusionViolation } from "./db.js";

/**
 * Builds the app without listening, so tests can drive it through
 * `app.inject()` — no port, no teardown races, no flaky ports in CI.
 */
export async function buildServer(): Promise<FastifyInstance> {
  const app = Fastify({
    logger:
      env.NODE_ENV === "test"
        ? false
        : {
            level: env.NODE_ENV === "development" ? "info" : "warn",
            transport:
              env.NODE_ENV === "development"
                ? { target: "pino-pretty", options: { colorize: true } }
                : undefined,
          },
  });

  await app.register(sensible);
  await app.register(cors, { origin: env.WEB_ORIGIN, credentials: true });
  await app.register(authPlugin);

  /**
   * One place that decides what a failure looks like on the wire.
   *
   * The interesting case is the exclusion violation: it means another
   * transaction committed a conflicting booking microseconds earlier, so it is
   * a 409 the caller can retry — not a 500.
   */
  app.setErrorHandler((error, request, reply) => {
    if (error instanceof BookingError) {
      return reply.code(error.status).send({
        error: error.code,
        message: error.message,
        detail: error.detail,
      });
    }

    if (error instanceof ZodError) {
      return reply.code(400).send({
        error: "VALIDATION_FAILED",
        message: "Request did not match the expected shape.",
        issues: error.issues.map((i) => ({
          path: i.path.join("."),
          message: i.message,
        })),
      });
    }

    if (isExclusionViolation(error)) {
      return reply.code(409).send({
        error: "BOOKING_CONFLICT",
        message: "That slot was taken while you were booking. Please pick another.",
      });
    }

    const status =
      typeof error === "object" && error !== null && "statusCode" in error
        ? ((error as { statusCode?: number }).statusCode ?? 500)
        : 500;

    if (status >= 500) request.log.error({ err: error }, "unhandled error");

    return reply.code(status).send({
      error: status >= 500 ? "INTERNAL_ERROR" : "REQUEST_FAILED",
      // Never leak an internal message; 4xx messages are ours and safe to show.
      message:
        status >= 500
          ? "Something went wrong."
          : error instanceof Error
            ? error.message
            : "Request failed.",
    });
  });

  await app.register(registerRoutes);

  return app;
}
