"use client";
import { useEffect, useState } from "react";
import type { VehicleType } from "@/lib/utils";
import type { Free } from "@/lib/availability";
import type { PointKey } from "@/lib/points";

export type Availability = { closed: boolean; free: Record<VehicleType, Free> };
export type Ship = { ship: string; point: PointKey | null; eta: string | null };

/**
 * GET some JSON for the current key, ignoring answers that arrive late.
 *
 * Tapping through three dates in a row sends three requests, and the slowest
 * is not always the first: without the key check, Tuesday's availability could
 * land under Thursday. A failure returns null, and the form carries on without
 * that help — the server checks everything again on submit.
 */
function useJson<T>(url: string | null): { data: T | null; loading: boolean } {
  const [got, setGot] = useState<{ url: string; data: T | null } | null>(null);
  useEffect(() => {
    if (!url) return;
    const stop = new AbortController();
    fetch(url, { signal: stop.signal })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)
      .then((data) => {
        if (!stop.signal.aborted) setGot({ url, data });
      });
    return () => stop.abort();
  }, [url]);
  const current = got && got.url === url ? got : null;
  return { data: current?.data ?? null, loading: Boolean(url) && !current };
}

export function useAvailability(date: string, returnDate: string) {
  return useJson<Availability>(date ? `/api/availability?date=${date}${returnDate ? `&return=${returnDate}` : ""}` : null);
}

export function useShips(date: string) {
  return useJson<{ ships: Ship[] }>(date ? `/api/cruise-calls?date=${date}` : null);
}
