/**
 * Shared plumbing for the mock API.
 *
 * Everything here exists to make the mock behave like a network: results are
 * async, arrive after a beat (so loading states get exercised), and are cloned
 * rather than handed out by reference (so a screen can't accidentally mutate the
 * store). When this is replaced by real `fetch` calls, these semantics already
 * match.
 */

/** Enough delay to see a skeleton, not enough to be annoying. */
const LATENCY_MS = 90;

export async function respond<T>(value: T): Promise<T> {
  await new Promise((resolve) => setTimeout(resolve, LATENCY_MS));
  return structuredClone(value);
}

/** For mutations — same shape, shorter wait. */
export async function respondFast<T>(value: T): Promise<T> {
  await new Promise((resolve) => setTimeout(resolve, 40));
  return structuredClone(value);
}

export class NotFoundError extends Error {
  constructor(entity: string, id: string) {
    super(`${entity} not found: ${id}`);
    this.name = "NotFoundError";
  }
}
