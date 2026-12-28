"use client";
import { useCallback, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

/**
 * Sends a change and refreshes the page behind it.
 *
 * `busy` stays on until the refreshed data is on screen, not just until the
 * server answers, so a button cannot be pressed again over the old state.
 */
export function useAdminAction(es: boolean) {
  const router = useRouter();
  const [sending, setSending] = useState<string | null>(null);
  const [refreshing, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(
    async (key: string, url: string, method: string, body?: unknown) => {
      setSending(key);
      setError(null);
      try {
        const res = await fetch(url, {
          method,
          headers: { "Content-Type": "application/json" },
          body: body === undefined ? undefined : JSON.stringify(body),
        });
        if (!res.ok) {
          const json = await res.json().catch(() => null);
          throw new Error(json?.error || `${res.status} ${res.statusText}`);
        }
        startTransition(() => router.refresh());
        return true;
      } catch (e) {
        const detail = e instanceof Error ? e.message : "";
        setError(es ? `No se guardó. ${detail}` : `Nothing was saved. ${detail}`);
        return false;
      } finally {
        setSending(null);
      }
    },
    [es, router]
  );

  return { run, busy: sending !== null || refreshing, sending, error, clearError: () => setError(null) };
}
