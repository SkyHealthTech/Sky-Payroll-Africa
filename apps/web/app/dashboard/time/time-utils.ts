/**
 * Pure time formatting utilities — no "use client" so they can be imported
 * by both server components and client components.
 */

export function fmtDuration(minutes: number | null): string {
  if (!minutes) return "—";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}
