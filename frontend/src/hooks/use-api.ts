"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { store } from "@/lib/mock/store";

/**
 * Re-render when the mock store mutates. Returns a plain number so
 * `useSyncExternalStore` has a stable snapshot.
 */
export function useStoreVersion(): number {
  return useSyncExternalStore(store.subscribe, store.getVersion, () => 0);
}

export interface AsyncState<T> {
  data?: T;
  loading: boolean;
  error?: Error;
}

interface Resolved<T> {
  key: string;
  data?: T;
  error?: Error;
}

/**
 * Load data from `src/lib/api/*` and keep it fresh.
 *
 * Re-runs when `deps` change *or* when the store mutates, which is what makes a
 * check-in on the board immediately move the capacity meter beside it. When the
 * real API arrives this becomes a React Query / SWR call and screens keep the
 * same shape.
 *
 * `loading` is *derived* by comparing the key of the settled result against the
 * current key, rather than set at the top of the effect — calling setState
 * synchronously in an effect body causes cascading renders and React's lint
 * rules reject it.
 */
export function useApi<T>(loader: () => Promise<T>, deps: unknown[]): AsyncState<T> {
  const version = useStoreVersion();
  const key = JSON.stringify([deps, version]);

  const [resolved, setResolved] = useState<Resolved<T>>();

  useEffect(() => {
    let cancelled = false;

    loader()
      .then((data) => {
        if (!cancelled) setResolved({ key, data });
      })
      .catch((error: Error) => {
        if (!cancelled) setResolved({ key, error });
      });

    return () => {
      cancelled = true;
    };
    // `loader` is intentionally excluded — callers pass an inline closure, and
    // `key` already encodes the explicit dependency list plus the store version.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return {
    // Previous data stays visible while the next request is in flight, so
    // navigating between days doesn't flash an empty screen.
    data: resolved?.data,
    error: resolved?.key === key ? resolved.error : undefined,
    loading: resolved?.key !== key,
  };
}

const neverChanges = () => () => {};

/**
 * False during SSR and the first client render, true afterwards. The standard
 * primitive for "don't render this until hydration has happened" — avoids the
 * setState-in-effect that a `mounted` flag would need.
 */
export function useIsClient(): boolean {
  return useSyncExternalStore(
    neverChanges,
    () => true,
    () => false,
  );
}

/** A ticking clock, for on-site durations. Defaults to once a minute. */
export function useNow(intervalMs = 60_000): Date {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);

  return now;
}
