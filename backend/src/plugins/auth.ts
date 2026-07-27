import type { FastifyInstance, FastifyRequest } from "fastify";
import fp from "fastify-plugin";
import type { Role } from "@furbabies/shared";

declare module "fastify" {
  interface FastifyRequest {
    user: { id: string; role: Role; customerId?: string };
  }
}

/**
 * Development identity stub.
 *
 * Real authentication is the next branch. What ships here is the *seam* it will
 * occupy: an `onRequest` hook that populates `request.user`, and a
 * `requireRole` guard the routes already use. Swapping in real auth replaces
 * the body of this hook and nothing else — every route keeps its guard.
 *
 * Two headers stand in for a session:
 *   x-furbabies-role         OWNER | ADMIN | STAFF | CUSTOMER  (default STAFF)
 *   x-furbabies-customer-id  the customer a CUSTOMER request acts as
 */
const VALID_ROLES: Role[] = ["OWNER", "ADMIN", "STAFF", "CUSTOMER"];

export const authPlugin = fp(async (app: FastifyInstance) => {
  if (process.env.NODE_ENV === "production") {
    // Loud rather than silently insecure: this stub must never reach production.
    throw new Error(
      "The development auth stub is still installed. Implement real authentication before deploying.",
    );
  }

  app.addHook("onRequest", async (request) => {
    const headerRole = request.headers["x-furbabies-role"];
    const role = VALID_ROLES.includes(headerRole as Role)
      ? (headerRole as Role)
      : "STAFF";

    const customerId = request.headers["x-furbabies-customer-id"];

    request.user = {
      id: "dev-user",
      role,
      customerId: typeof customerId === "string" ? customerId : undefined,
    };
  });
});

/** Route guard. Usage: `{ preHandler: requireRole("ADMIN", "OWNER") }`. */
export function requireRole(...allowed: Role[]) {
  return async (request: FastifyRequest) => {
    if (!allowed.includes(request.user.role)) {
      const error = new Error("Insufficient role") as Error & { statusCode: number };
      error.statusCode = 403;
      throw error;
    }
  };
}

/** Staff and above — anyone working the front desk. */
export const requireStaff = requireRole("STAFF", "ADMIN", "OWNER");

/**
 * A customer may only act on their own records; staff may act on anyone's.
 * Returns the customer id the request is entitled to, or throws 403.
 */
export function assertCustomerAccess(
  request: FastifyRequest,
  customerId: string,
): void {
  if (request.user.role !== "CUSTOMER") return;
  if (request.user.customerId === customerId) return;

  const error = new Error("Not your record") as Error & { statusCode: number };
  error.statusCode = 403;
  throw error;
}
