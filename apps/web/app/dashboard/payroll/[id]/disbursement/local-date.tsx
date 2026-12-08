"use client";

/**
 * Renders an ISO date/timestamp in the viewer's local timezone.
 * Must be a client component — server-rendered toLocaleString() uses UTC.
 */
export function LocalDate({ iso, fallback = "—" }: { iso?: string | null; fallback?: string }) {
  if (!iso) return <>{fallback}</>;
  return <>{new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</>;
}
