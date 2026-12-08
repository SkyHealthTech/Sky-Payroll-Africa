import type {
  PayFrequency,
  PeriodCalcResult,
  ProvinceCode,
  TaxBracket,
  TaxTableVersion,
  YtdBeforePeriod,
} from "./types";
import { PERIODS_PER_YEAR } from "./types";

/**
 * Progressive marginal-bracket tax on an annual income figure.
 * `brackets` must be sorted ascending by `upTo`, with the final bracket's
 * `upTo` set to Infinity.
 */
export function bracketTax(annualIncome: number, brackets: TaxBracket[]): number {
  let tax = 0;
  let lower = 0;
  for (const b of brackets) {
    if (annualIncome > lower) {
      tax += (Math.min(annualIncome, b.upTo) - lower) * b.rate;
    }
    lower = b.upTo;
    if (annualIncome <= b.upTo) break;
  }
  return tax;
}

/**
 * Dollars of `periodGross` that fall within the cumulative annual band
 * [lo, hi), given how much gross the employee has already earned this year
 * (`ytdBefore`). Used for CPP2/QPP2 and EI, where the *cumulative* earnings
 * crossing a threshold — not the per-period amount — determines when the
 * band opens or closes.
 */
export function bandOverlap(periodGross: number, ytdBefore: number, lo: number, hi: number): number {
  const after = ytdBefore + periodGross;
  const l = Math.max(ytdBefore, lo);
  const h = Math.min(after, hi);
  return Math.max(0, h - l);
}

/**
 * Computes one pay period's statutory deductions for one employee.
 *
 * This is the single source of truth for "what does this person actually
 * take home" — it must only ever be called server-side for anything that
 * becomes a real payment. The frontend may call the same function (via an
 * API) to preview a number, but never computes it independently, so preview
 * and reality can't drift apart.
 */
export function calcPeriod(params: {
  periodGross: number;
  province: ProvinceCode;
  frequency: PayFrequency;
  ytdBefore: YtdBeforePeriod;
  taxTable: TaxTableVersion;
}): PeriodCalcResult {
  const { periodGross, province, frequency, ytdBefore, taxTable } = params;
  const periodsPerYear = PERIODS_PER_YEAR[frequency];
  const isQuebec = province === "QC";
  const { cpp, ei } = taxTable;

  // --- Base CPP/QPP: per-period basic exemption; the running total vs. the
  // annual max is what actually stops deductions once cumulative earnings
  // pass the YMPE, so we don't need a cumulative-band calc for the base tier.
  const baseRate = isQuebec ? cpp.baseRateQpp : cpp.baseRateCpp;
  const maxBase = isQuebec ? cpp.maxBaseQpp : cpp.maxBaseCpp;
  const perPeriodExempt = cpp.exempt / periodsPerYear;
  const contributory = Math.max(0, periodGross - perPeriodExempt);
  const cppBase = Math.min(contributory * baseRate, Math.max(0, maxBase - ytdBefore.cppBase));

  // --- CPP2/QPP2: a second band that only opens once cumulative gross
  // earnings pass the YMPE, so this one does need the cumulative band calc.
  const cpp2BandAmt = bandOverlap(periodGross, ytdBefore.gross, cpp.ympe, cpp.yampe);
  const cpp2 = Math.min(cpp2BandAmt * cpp.tier2Rate, Math.max(0, cpp.maxTier2 - ytdBefore.cpp2));

  // --- EI: no exemption, just the band up to the maximum insurable earnings.
  const empEiRate = isQuebec ? ei.empRateQc : ei.empRate;
  const erEiRate = isQuebec ? ei.erRateQc : ei.erRate;
  const eiBandAmt = bandOverlap(periodGross, ytdBefore.gross, 0, ei.mie);
  const maxEi = ei.mie * empEiRate;
  const eiAmount = Math.min(eiBandAmt * empEiRate, Math.max(0, maxEi - ytdBefore.ei));
  const employerEi = eiBandAmt * erEiRate;

  // --- Federal + provincial tax, via simplified periodic annualization:
  // treat this period's gross as representative of the whole year, compute
  // the annual tax, then divide back down to a per-period withholding.
  const annualIncome = periodGross * periodsPerYear;
  const prov = taxTable.provinces[province];

  let fedGross = bracketTax(annualIncome, taxTable.federalBrackets) - taxTable.federalBpa * taxTable.federalBrackets[0].rate;
  fedGross = Math.max(0, fedGross);
  if (isQuebec) fedGross *= 1 - taxTable.quebecFederalAbatementRate;

  let provGross = bracketTax(annualIncome, prov.brackets) - prov.bpa * prov.brackets[0].rate;
  provGross = Math.max(0, provGross);
  if (prov.surtax) {
    provGross +=
      Math.max(0, provGross - prov.surtax.t1) * prov.surtax.r1 +
      Math.max(0, provGross - prov.surtax.t2) * prov.surtax.r2;
  }

  const fedTax = fedGross / periodsPerYear;
  const provTax = provGross / periodsPerYear;

  const employerCpp = contributory * baseRate;
  const employerCpp2 = cpp2BandAmt * cpp.tier2Rate;

  const totalDeductions = cppBase + cpp2 + eiAmount + fedTax + provTax;
  const net = periodGross - totalDeductions;

  return {
    gross: periodGross,
    cppBase,
    cpp2,
    ei: eiAmount,
    fedTax,
    provTax,
    totalDeductions,
    net,
    employerCpp,
    employerCpp2,
    employerEi,
    isQuebec,
  };
}

export function employeePeriodGross(params: {
  payType: "hourly" | "salary";
  annualSalary?: number;
  hourlyRate?: number;
  hours?: number;
  overtimeHours?: number;
  overtimeMultiplier?: number;
  frequency: PayFrequency;
}): { gross: number; regularGross: number; overtimeGross: number } {
  const {
    payType,
    annualSalary = 0,
    hourlyRate = 0,
    hours = 0,
    overtimeHours = 0,
    overtimeMultiplier = 1.5,
    frequency,
  } = params;

  if (payType === "salary") {
    const gross = annualSalary / PERIODS_PER_YEAR[frequency];
    return { gross, regularGross: gross, overtimeGross: 0 };
  }

  const regularGross = hourlyRate * hours;
  const overtimeGross = hourlyRate * overtimeHours * overtimeMultiplier;
  return { gross: regularGross + overtimeGross, regularGross, overtimeGross };
}
