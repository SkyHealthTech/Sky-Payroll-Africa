import type { PayFrequency } from "@skycoin/payroll-calc";

function toIso(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return toIso(d);
}

function addOneMonthMinusADay(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + 1);
  d.setUTCDate(d.getUTCDate() - 1);
  return toIso(d);
}

/** End date for a period that starts on `startIso`, given the org's pay frequency. */
export function periodEndFor(startIso: string, frequency: PayFrequency): string {
  switch (frequency) {
    case "weekly":
      return addDays(startIso, 6);
    case "biweekly":
      return addDays(startIso, 13);
    case "semimonthly":
      return addDays(startIso, 14);
    case "monthly":
      return addOneMonthMinusADay(startIso);
  }
}

/**
 * A reasonable starting guess for the next pay period — the day after the
 * last known period ended, or today if this is the very first pay run.
 * Always just a suggestion: the form lets the user change either date.
 *
 * If the last period ended in the past (e.g. a gap of several periods), we
 * anchor the start to today rather than the historical gap date, so the
 * suggestion always stays close to the current date.
 */
export function suggestNextPeriod(
  frequency: PayFrequency,
  lastPeriodEnd?: string | null,
): { start: string; end: string } {
  const today = toIso(new Date());
  const nextAfterLast = lastPeriodEnd ? addDays(lastPeriodEnd, 1) : today;
  // If the next natural start is in the past, anchor to today; if it's in
  // the future (e.g. last run covered a future period), use it as-is.
  const start = nextAfterLast < today ? today : nextAfterLast;
  return { start, end: periodEndFor(start, frequency) };
}
